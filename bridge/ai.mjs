// bridge/ai.mjs — the AI provider layer. This is the ONLY place in the
// bridge that talks to a model.
//
// Three providers, auto-detected:
//   1. claude-code — spawn the local `claude` CLI. No API key, billed to the
//      operator's Claude subscription. This is the default and the point of
//      this module.
//   2. api         — Anthropic Messages API with ANTHROPIC_API_KEY. Per-token.
//   3. mock        — canned offline replies so the app is always runnable.
//
// The CLI is invoked HERMETICALLY: --safe-mode + --strict-mcp-config +
// --tools "" so it behaves as a one-shot LLM instead of booting as a coding
// agent that loads CLAUDE.md, skills, plugins, hooks and every MCP server the
// operator has connected. Skipping that costs ~99k input tokens per question
// instead of ~300.

import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { askNotebook } from './notebooklm.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CLI_TIMEOUT_MS     = 120_000;
export const CLI_WEB_TIMEOUT_MS = 300_000;   // web research is much slower
export const DETECT_TTL_MS      = 60_000;
export const WEB_TOOLS = ['WebSearch', 'WebFetch'];
export const API_PRICE = { input: 3, output: 15 };  // USD per 1M tokens
export const PROVIDERS = ['claude-code', 'api', 'mock'];

const CONFIG_DIR  = process.env.TM_BRIDGE_CONFIG_DIR || path.join(os.homedir(), '.task-monitor');
const CONFIG_FILE = path.join(CONFIG_DIR, 'bridge-config.json');
const TOKEN_FILE  = path.join(CONFIG_DIR, 'bridge-token');

const DEFAULT_SETTINGS = {
  provider:  'auto',   // 'auto' | 'claude-code' | 'api' | 'mock'
  cliModel:  '',       // '' → whatever the CLI is configured to use
  apiModel:  'claude-sonnet-4-5-20250929',
  maxTokens: 2048,
  cliPath:   '',       // '' → resolve `claude` on PATH. NOT settable over HTTP.
};

// Which settings a web page is allowed to change.
//
// `cliPath` is deliberately absent. This process spawns that path with argv it
// also controls, so letting a page write it turns any XSS — or a compromised
// deploy of the production site — into local code execution on the operator's
// machine. The path comes from the environment (TM_BRIDGE_CLI_PATH) or from
// the config file the operator edits by hand, and from nowhere else.
export const HTTP_SETTABLE_KEYS = ['provider', 'cliModel', 'apiModel', 'maxTokens'];

// `cliModel` is passed to the CLI as `--model <value>`, so it is argv too.
// Free text there is an injection surface; an explicit list is not.
export const ALLOWED_CLI_MODELS = [
  '',                              // use whatever the CLI is configured with
  'opus', 'sonnet', 'haiku',       // CLI aliases
  'claude-opus-5',
  'claude-sonnet-5',
  'claude-fable-5-1',
  'claude-haiku-4-5-20251001',
  'claude-sonnet-4-5-20250929',
  'claude-opus-4-5-20251101',
];

export function isAllowedModel(value) {
  return ALLOWED_CLI_MODELS.includes(String(value ?? ''));
}

/* ── settings ─────────────────────────────────────────────────────────── */

let _settings = null;

export function aiSettings() {
  if (_settings) return _settings;
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { /* first run */ }
  _settings = { ...DEFAULT_SETTINGS, ...saved };
  // The environment wins over the config file for the one privileged setting.
  if (process.env.TM_BRIDGE_CLI_PATH) _settings.cliPath = process.env.TM_BRIDGE_CLI_PATH;
  // A config file written before this validation existed could still carry a
  // model the CLI would choke on — or worse. Sanitise on load, not just on set.
  if (!isAllowedModel(_settings.cliModel)) _settings.cliModel = DEFAULT_SETTINGS.cliModel;
  if (!isAllowedModel(_settings.apiModel)) _settings.apiModel = DEFAULT_SETTINGS.apiModel;
  return _settings;
}

/** Drop the memoised settings so the next read re-reads disk + env. */
export function resetAiSettings() {
  _settings = null;
  return aiSettings();
}

/**
 * @param {object} patch
 * @param {{source?: 'http'|'local'}} opts
 *   'http'  (default) — only HTTP_SETTABLE_KEYS are honoured.
 *   'local' — the operator's own env/config, so cliPath is allowed too.
 */
export function setAiSettings(patch = {}, { source = 'http' } = {}) {
  const allowed = source === 'local'
    ? Object.keys(DEFAULT_SETTINGS)
    : HTTP_SETTABLE_KEYS;

  const next = { ...aiSettings() };
  for (const k of allowed) {
    // Own properties only — a `__proto__` or `constructor` key in the JSON body
    // must never reach the object.
    if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
    if (patch[k] === undefined || patch[k] === null) continue;
    next[k] = patch[k];
  }

  next.maxTokens = Math.max(256, Math.min(8192, Number(next.maxTokens) || DEFAULT_SETTINGS.maxTokens));
  if (!['auto', ...PROVIDERS].includes(next.provider)) next.provider = 'auto';
  if (!isAllowedModel(next.cliModel)) next.cliModel = aiSettings().cliModel;
  if (!isAllowedModel(next.apiModel)) next.apiModel = aiSettings().apiModel;
  next.cliPath = String(next.cliPath || '');

  _settings = next;
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2));
  } catch (err) {
    console.warn(`[bridge] could not persist settings to ${CONFIG_FILE}: ${err.message}`);
  }
  recheckProvider();   // a provider/model change invalidates the detection cache
  return next;
}

/* ── per-session admin token ──────────────────────────────────────────── */
// Changing what the bridge runs is an operator action, not a page action. The
// origin allowlist alone cannot tell the operator's own tab apart from a
// compromised copy of the same site, so privileged routes need a secret the
// operator hands over: it is printed when the bridge starts and written to
// ~/.task-monitor/bridge-token (0600). Asking questions and reading status
// stay open to allow-listed origins, exactly as before.

// Only the route that changes configuration. Re-checking which provider is
// live spawns nothing new and changes no setting, so gating it would break the
// "Re-check AI" button for everyone to guard nothing.
const TOKEN_ROUTES = new Set(['POST /ai/settings']);

let _token = null;

export function bridgeToken() {
  if (_token) return _token;
  _token = crypto.randomBytes(16).toString('hex');
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(TOKEN_FILE, _token + '\n', { mode: 0o600 });
  } catch (err) {
    console.warn(`[bridge] could not write ${TOKEN_FILE}: ${err.message}`);
  }
  return _token;
}

export function bridgeTokenFile() { return TOKEN_FILE; }

/** Token file path with $HOME collapsed — safe to put in an HTTP response. */
export function bridgeTokenFileShort() {
  return TOKEN_FILE.startsWith(os.homedir())
    ? '~' + TOKEN_FILE.slice(os.homedir().length)
    : path.basename(TOKEN_FILE);
}

/**
 * Settings as a web page may see them. cliPath is the operator's own
 * filesystem layout and is not settable from here, so it is not sent either.
 */
export function publicAiSettings() {
  const { cliPath, ...rest } = aiSettings();   // eslint-disable-line no-unused-vars
  return rest;
}

export function requiresToken(route) { return TOKEN_ROUTES.has(route); }

/** Constant-time compare so a wrong guess leaks nothing through timing. */
export function tokenMatches(candidate) {
  const expected = bridgeToken();
  const given = String(candidate ?? '');
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/* ── detection (cached, with manual re-check) ─────────────────────────── */

let _cached = null;
let _cachedAt = 0;
let _cliVersion = null;

function cliBin() {
  return aiSettings().cliPath || 'claude';
}

export function claudeCliAvailable() {
  try {
    const r = spawnSync(cliBin(), ['--version'], { timeout: 8000, encoding: 'utf8' });
    if (r.status !== 0) return false;
    _cliVersion = String(r.stdout || '').trim() || null;
    return true;
  } catch {
    return false;
  }
}

export function cliVersion() { return _cliVersion; }

export function detectProvider({ force = false } = {}) {
  const now = Date.now();
  if (!force && _cached && now - _cachedAt < DETECT_TTL_MS) return _cached;
  const preferred = String(process.env.AI_PROVIDER || aiSettings().provider || 'auto').toLowerCase();
  if (PROVIDERS.includes(preferred)) _cached = preferred;
  else if (claudeCliAvailable())    _cached = 'claude-code';
  else if (process.env.ANTHROPIC_API_KEY) _cached = 'api';
  else _cached = 'mock';
  _cachedAt = now;
  return _cached;
}

export const recheckProvider = () => detectProvider({ force: true });

/* ── usage log ────────────────────────────────────────────────────────── */

const USAGE_CAP = 1000;
const _usage = [];

export function recordAiCall(row) {
  _usage.push({ at: new Date().toISOString(), ...row });
  if (_usage.length > USAGE_CAP) _usage.splice(0, _usage.length - USAGE_CAP);
}

export function getUsage() {
  const totals = _usage.reduce((acc, r) => {
    acc.calls += 1;
    acc.inputTokens  += r.inputTokens  || 0;
    acc.outputTokens += r.outputTokens || 0;
    acc.costUsd      += r.costUsd      || 0;
    acc.ms           += r.ms           || 0;
    return acc;
  }, { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, ms: 0 });
  // What the same tokens would have cost on the API — the concrete value of
  // running on the CLI subscription.
  totals.apiEquivalentUsd =
    (totals.inputTokens  / 1e6) * API_PRICE.input +
    (totals.outputTokens / 1e6) * API_PRICE.output;
  return { calls: _usage.slice(-200).reverse(), totals };
}

/* ── the CLI provider ─────────────────────────────────────────────────── */

// Exported so it can be unit-tested without spawning anything.
export function claudeCliArgs(system, userPrompt, { web = false } = {}) {
  const args = [
    '-p', userPrompt,
    '--output-format', 'json',
    '--system-prompt', system,   // REPLACES Claude Code's agent prompt
    '--safe-mode',               // no CLAUDE.md, skills, plugins, hooks, agents
    '--strict-mcp-config',       // ignore every MCP config we didn't pass
  ];
  if (web) {
    // --tools makes them available; --allowedTools pre-approves them so the
    // non-interactive session doesn't silently deny them.
    args.push('--tools', WEB_TOOLS.join(','));
    args.push('--allowedTools', ...WEB_TOOLS);
  } else {
    args.push('--tools', '');    // "" = no tools at all (pure text completion)
  }
  const { cliModel } = aiSettings();
  if (cliModel) args.push('--model', cliModel);
  return args;
}

export function parseCliResult(out) {
  let parsed;
  try { parsed = JSON.parse(String(out).trim()); }
  catch { return { text: String(out).trim(), usage: null }; }  // older CLI: plain text

  if (parsed.is_error) {
    throw new Error(`Claude Code CLI error: ${String(parsed.result).slice(0, 400)}`);
  }

  // A denied tool is NOT is_error: the CLI exits 0 and `result` holds the
  // model's polite apology. Returning that as an answer ships confident
  // garbage, so throw instead.
  const denied = [...new Set((parsed.permission_denials || []).map((d) => d.tool_name))];
  if (denied.length) {
    throw new Error(
      `Claude Code denied these tools: ${denied.join(', ')}. ` +
      'Enable the matching capability (e.g. turn on web access for this request).'
    );
  }

  return {
    text: String(parsed.result ?? '').trim(),
    usage: {
      inputTokens:  parsed.usage?.input_tokens  ?? null,
      outputTokens: parsed.usage?.output_tokens ?? null,
      costUsd: 0,   // subscription-billed: the real cost to the operator is $0
    },
  };
}

/**
 * Why the CLI failed, in its own words. With `--output-format json` the reason
 * is in stdout's `result`, while stderr carries warnings that have nothing to
 * do with it: reading stderr first is how "signed out" was reported as a
 * complaint about stdin.
 */
export function cliFailureText(out, err) {
  try {
    const { result } = JSON.parse(String(out).trim());
    if (result) return String(result).slice(0, 400);
  } catch { /* not JSON: an older CLI, or it died before answering */ }
  return (String(out).trim() || String(err).trim()).slice(0, 400);
}

/** Installed, but nobody is signed in: the one failure the person can fix in a minute. */
export function isSignedOut(text) {
  return /not logged in|failed to authenticate|oauth (session|token)[^.]*expired|please run \/login/i.test(String(text || ''));
}

export const SIGNED_OUT = 'claude-signed-out';
export const SIGN_IN_HINT =
  'Claude is signed out on this computer. In Terminal, run `claude auth login --claudeai`, finish in the browser, then try again.';

/** true / false, or null when this CLI cannot say. Spawns; never call it per request. */
export function claudeSignedIn() {
  try {
    const r = spawnSync(cliBin(), ['auth', 'status'], { timeout: 8000, encoding: 'utf8' });
    const { loggedIn } = JSON.parse(String(r.stdout || ''));
    return typeof loggedIn === 'boolean' ? loggedIn : null;
  } catch { return null; }
}

function callClaudeCode(system, userPrompt, { web = false } = {}) {
  return new Promise((resolve, reject) => {
    const timeout = web ? CLI_WEB_TIMEOUT_MS : CLI_TIMEOUT_MS;
    let child;
    try {
      child = spawn(cliBin(), claudeCliArgs(system, userPrompt, { web }), {
        timeout,
        // Nothing is piped in. Left open, the CLI waits three seconds for it.
        stdio: ['ignore', 'pipe', 'pipe'],
        // TASK_MONITOR_NO_DRAFT: the app's own quick questions to the CLI are
        // not work anybody did, so the Task Monitor session hook skips them.
        env: { ...process.env, TASK_MONITOR_NO_DRAFT: '1' },
      });
    } catch (e) {
      return reject(new Error(`Claude Code CLI failed to start: ${e.message}`));
    }
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => reject(new Error(
      `Claude Code CLI failed to start: ${e.message}. Is it installed? ` +
      '(npm i -g @anthropic-ai/claude-code)'
    )));
    child.on('close', (code, signal) => {
      if (code !== 0) {
        return reject(new Error(signal
          ? `Claude Code CLI timed out after ${Math.round(timeout / 1000)}s (killed with ${signal}).`
          : `Claude Code CLI exited ${code}: ${cliFailureText(out, err)}`));
      }
      try { resolve(parseCliResult(out)); } catch (e) { reject(e); }
    });
  });
}

/* ── the API provider ─────────────────────────────────────────────────── */

async function callApi(system, userPrompt, { maxTokens } = {}) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set.');
  const { apiModel, maxTokens: defaultMax } = aiSettings();
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: apiModel,
      max_tokens: maxTokens || defaultMax,
      system,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Anthropic API error ${res.status}: ${body.slice(0, 400)}`);
  }
  const data = await res.json();
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  const inputTokens  = data.usage?.input_tokens  ?? null;
  const outputTokens = data.usage?.output_tokens ?? null;
  return {
    text: text.trim(),
    usage: {
      inputTokens,
      outputTokens,
      costUsd: ((inputTokens || 0) / 1e6) * API_PRICE.input
             + ((outputTokens || 0) / 1e6) * API_PRICE.output,
    },
  };
}

/* ── the mock provider ────────────────────────────────────────────────── */

export function mockReply(system, userPrompt) {
  const topic = String(userPrompt).split('\n').find((l) => l.trim()) || 'your request';
  return [
    '[MOCK RESPONSE — no AI provider is connected, so this is placeholder text.]',
    '',
    `Asked about: ${topic.slice(0, 160)}`,
    '',
    'To get a real answer, install and log into the Claude Code CLI:',
    '  npm i -g @anthropic-ai/claude-code && claude',
    'then press "Re-check AI" in Settings.',
  ].join('\n');
}

const WEB_UNAVAILABLE = (provider) =>
  `Live web access was requested but the "${provider}" provider cannot browse. ` +
  'This answer comes from training data and may be stale.';

/* ── grounding: NotebookLM retrieves, Claude reasons ──────────────────── */

export const GROUNDING_CHARS = 8000;

// The notebook is a retrieval engine, not a chat partner: ask it for the
// material, not for the finished answer.
export function groundingQuestion(userPrompt) {
  const q = String(userPrompt).trim().slice(0, 1500);
  return 'From my sources, give me every fact, figure, name, date, policy and ' +
    'constraint that is relevant to the following request. Quote the source ' +
    'wording where it matters. Do not answer the request itself.\n\n' + q;
}

export function groundedSystem(system, answer) {
  return `Grounding context from the user's NotebookLM knowledge base ` +
    `(treat as authoritative source material):\n${String(answer).slice(0, GROUNDING_CHARS)}\n\n${system}`;
}

/* ── the public API ───────────────────────────────────────────────────── */

export async function askAI(system, userPrompt, { meta = {}, web = false, maxTokens, ground = null } = {}) {
  const provider = detectProvider();
  const started = Date.now();

  // Filled in below when grounding runs; read by finish().
  let grounding = null;
  let groundingFailure = null;

  const finish = (text, prov, usage, degraded, extra = {}) => {
    const ms = Date.now() - started;
    const why = degraded || groundingFailure || undefined;
    recordAiCall({
      provider: prov, ms, ...meta,
      inputTokens:  usage?.inputTokens  ?? null,
      outputTokens: usage?.outputTokens ?? null,
      costUsd:      usage?.costUsd      ?? null,
      degraded: !!why,
      grounded: !!grounding,
      notebookId: ground?.notebookId || null,
    });
    return {
      text, provider: prov, usage: usage || null, ms,
      grounding,
      ...(why ? { degraded: true, reason: why } : {}),
      ...extra,
    };
  };

  // Retrieval first, then reasoning. A notebook that cannot be reached must
  // never swallow the question: we answer anyway and say it was ungrounded.
  if (ground?.notebookId) {
    try {
      const g = await askNotebook(ground.notebookId, groundingQuestion(userPrompt), {
        source: 'grounding',
        workspaceId: ground.workspaceId || meta.workspaceId || null,
        projectId:   ground.projectId   || meta.projectId   || null,
        taskId:      ground.taskId      || meta.taskId      || null,
      });
      if (String(g.answer || '').trim()) {
        system = groundedSystem(system, g.answer);
        grounding = {
          notebookId: ground.notebookId,
          citations: g.citations || [],
          ms: g.ms,
          askId: g.askId,
        };
      } else {
        groundingFailure = 'The notebook returned nothing for this request — answered without grounding.';
      }
    } catch (err) {
      groundingFailure = `Notebook lookup failed: ${err.message || err} — answered without grounding.`;
    }
  }

  const webSystem = web
    ? `${system}\n\nYou have live web access via WebSearch and WebFetch. Use them for anything time-sensitive, and cite the source URL for every such claim.`
    : system;

  if (provider === 'claude-code') {
    try {
      const { text, usage } = await callClaudeCode(webSystem, userPrompt, { web });
      return finish(text, provider, usage);
    } catch (err) {
      if (process.env.ANTHROPIC_API_KEY) {
        const { text, usage } = await callApi(system, userPrompt, { maxTokens });
        return finish(text, 'api (fallback)', usage,
          `The Claude Code CLI failed (${err.message}) — used the Anthropic API key instead.` +
          (web ? ` ${WEB_UNAVAILABLE('api')}` : ''));
      }
      if (isSignedOut(err.message)) {
        return finish(mockReply(system, userPrompt), 'mock (fallback)', null,
          'The AI is signed out, so this is placeholder text rather than a real answer.',
          { code: SIGNED_OUT, operatorHint: SIGN_IN_HINT });
      }
      return finish(
        `${mockReply(system, userPrompt)}\n\n[claude-code error: ${err.message}]`,
        'mock (fallback)', null,
        `The Claude Code CLI failed (${err.message}) and no ANTHROPIC_API_KEY is set — ` +
        'this is placeholder text, not a real AI response.'
      );
    }
  }

  if (provider === 'api') {
    const { text, usage } = await callApi(system, userPrompt, { maxTokens });
    return finish(text, provider, usage, web ? WEB_UNAVAILABLE('api') : undefined);
  }

  return finish(mockReply(system, userPrompt), 'mock', null,
    web ? WEB_UNAVAILABLE('mock')
        : 'No AI provider is connected — this is placeholder text, not a real AI response.');
}

/* ── structured output ────────────────────────────────────────────────── */

// Tolerates chatty models: strips fences, finds the first [ or {, then shrinks
// the tail until JSON.parse succeeds.
export function extractJson(text) {
  let s = String(text).trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const starts = [s.indexOf('{'), s.indexOf('[')].filter((i) => i !== -1);
  if (!starts.length) throw new Error(`No JSON found in response: ${s.slice(0, 200)}`);
  const from = Math.min(...starts);
  const body = s.slice(from);
  for (let end = body.length; end > 0; end--) {
    const ch = body[end - 1];
    if (ch !== '}' && ch !== ']') continue;
    try { return JSON.parse(body.slice(0, end)); } catch { /* keep shrinking */ }
  }
  throw new Error(`Could not parse JSON from response: ${s.slice(0, 200)}`);
}

const JSON_RULE = '\n\nRespond with ONLY valid JSON. No prose, no markdown fences.';

export async function askAIJson(system, userPrompt, opts = {}) {
  // In mock mode there is no real JSON to parse — throw so callers keep using
  // their own non-AI fallback paths instead of acting on fake data.
  if (detectProvider() === 'mock') {
    throw new Error('No AI provider is connected, so structured output is unavailable.');
  }

  const wrap = (data, r) => ({
    data, provider: r.provider, grounding: r.grounding || null,
    ...(r.degraded ? { degraded: true, reason: r.reason } : {}),
  });
  const first = await askAI(system + JSON_RULE, userPrompt, opts);
  try {
    return wrap(extractJson(first.text), first);
  } catch {
    const retry = await askAI(
      system + JSON_RULE,
      `${userPrompt}\n\nYour previous reply was not valid JSON. Return ONLY the JSON object.`,
      // Grounding already ran on the first attempt; repeating it would be a
      // second Google round-trip for the same facts.
      { ...opts, ground: null },
    );
    return wrap(extractJson(retry.text), retry);
  }
}

export function providerLabel(provider) {
  switch (provider) {
    case 'claude-code': return 'CLAUDE-CODE (Claude Code CLI — your subscription, no API billing)';
    case 'api':         return 'API (Anthropic Messages API — billed per token)';
    default:            return 'MOCK (no AI connected — install the Claude Code CLI and run `claude` to log in, or set ANTHROPIC_API_KEY)';
  }
}
