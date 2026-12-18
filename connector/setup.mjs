// public/connector/setup.mjs — wires the connector into Claude, or takes it
// out again. Run by connect.sh; safe to run twice.
//
//   node setup.mjs install    → the Stop hook in ~/.claude/settings.json,
//                               the tools in Claude Code (user scope) and in
//                               the Claude desktop app's config
//   node setup.mjs uninstall  → all of that removed, the Keychain item and
//                               the device record too
//
// Every file it edits is backed up once, beside itself, before the first
// change (…json.task-monitor-backup), and edited by MERGING: only our own
// entry is added or removed; everything else in the file is left as it was.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DIR, client, deleteSecret, isMain, readConfig } from './tm.mjs';

const HOME = process.env.TASK_MONITOR_TEST_HOME || os.homedir();
export const CLAUDE_SETTINGS = path.join(HOME, '.claude', 'settings.json');
export const DESKTOP_CONFIG = path.join(HOME, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
const MARK = '.task-monitor/connector/hook.mjs';
const SERVER = 'task-monitor';

const readJsonFile = (f) => {
  if (!fs.existsSync(f)) return {};
  const raw = fs.readFileSync(f, 'utf8').trim();
  return raw ? JSON.parse(raw) : {};
};
function writeJsonFile(f, value) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const backup = `${f}.task-monitor-backup`;
  if (fs.existsSync(f) && !fs.existsSync(backup)) fs.copyFileSync(f, backup);
  fs.writeFileSync(f, `${JSON.stringify(value, null, 2)}\n`);
}

// Ours: the hook in ~/.task-monitor, or wherever TASK_MONITOR_HOME put it.
const isOurs = (h) => {
  const c = String(h?.command || '');
  return c.includes(MARK) || c.includes(path.join(DIR, 'hook.mjs'));
};

/** settings.json with our Stop hook in it exactly once. Pure. */
export function withHook(settings, command) {
  const s = { ...settings, hooks: { ...(settings.hooks || {}) } };
  const groups = (s.hooks.Stop || [])
    .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !isOurs(h)) }))
    .filter((g) => g.hooks.length);
  groups.push({ hooks: [{ type: 'command', command, timeout: 10 }] });
  s.hooks.Stop = groups;
  return s;
}
/** settings.json with our hook taken out (and an emptied Stop list dropped). Pure. */
export function withoutHook(settings) {
  if (!settings.hooks?.Stop) return settings;
  const s = { ...settings, hooks: { ...settings.hooks } };
  const groups = s.hooks.Stop
    .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !isOurs(h)) }))
    .filter((g) => g.hooks.length);
  if (groups.length) s.hooks.Stop = groups; else delete s.hooks.Stop;
  if (!Object.keys(s.hooks).length) delete s.hooks;
  return s;
}
/** The desktop app's config with (or without) our tools. Pure. */
export function withServer(config, entry) {
  const servers = { ...(config.mcpServers || {}) };
  if (entry) servers[SERVER] = entry; else delete servers[SERVER];
  return { ...config, mcpServers: servers };
}

const quote = (p) => (/[^A-Za-z0-9_./-]/.test(p) ? `"${p.replace(/"/g, '\\"')}"` : p);

function claudeCli(args) {
  try {
    execFileSync('claude', args, { stdio: 'ignore', env: { ...process.env, TASK_MONITOR_NO_DRAFT: '1' } });
    return true;
  } catch { return false; }
}

export function install(node = process.execPath) {
  const hookCmd = `${quote(node)} ${quote(path.join(DIR, 'hook.mjs'))}`;
  const mcpPath = path.join(DIR, 'mcp.mjs');
  const done = [];

  writeJsonFile(CLAUDE_SETTINGS, withHook(readJsonFile(CLAUDE_SETTINGS), hookCmd));
  done.push('Every Claude Code session now becomes a draft in Task Monitor');

  // Claude Code's own tool list: through its CLI, which owns ~/.claude.json
  // and rewrites it while it runs — editing that file by hand races it.
  if (!process.env.TASK_MONITOR_TEST_HOME) {
    claudeCli(['mcp', 'remove', '--scope', 'user', SERVER]);
    if (claudeCli(['mcp', 'add', '--scope', 'user', SERVER, '--', node, mcpPath])) done.push('Task Monitor tools added to Claude Code');
    else done.push('! Claude Code CLI not found — tools not added to it (the hook still works)');
  }

  if (fs.existsSync(path.dirname(DESKTOP_CONFIG))) {
    writeJsonFile(DESKTOP_CONFIG, withServer(readJsonFile(DESKTOP_CONFIG), { command: node, args: [mcpPath] }));
    done.push('Task Monitor tools added to the Claude desktop app (restart it once to load them)');
  }
  return done;
}

export async function uninstall() {
  const done = [];
  if (fs.existsSync(CLAUDE_SETTINGS)) { writeJsonFile(CLAUDE_SETTINGS, withoutHook(readJsonFile(CLAUDE_SETTINGS))); done.push('Session hook removed'); }
  if (!process.env.TASK_MONITOR_TEST_HOME && claudeCli(['mcp', 'remove', '--scope', 'user', SERVER])) done.push('Tools removed from Claude Code');
  if (fs.existsSync(DESKTOP_CONFIG)) { writeJsonFile(DESKTOP_CONFIG, withServer(readJsonFile(DESKTOP_CONFIG), null)); done.push('Tools removed from the Claude desktop app'); }
  const cfg = readConfig();
  if (cfg?.deviceId) {
    try { await client(cfg).patch(`connectorDevices/${cfg.deviceId}`, { revoked: true, lastSeenAt: new Date() }); done.push('This Mac marked disconnected in Task Monitor'); } catch { /* offline: the app can disconnect it */ }
  }
  deleteSecret();
  done.push('Sign-in removed from the Keychain');
  return done;
}

if (isMain(import.meta.url)) {
  const [cmd, node] = process.argv.slice(2);
  const run = cmd === 'uninstall' ? uninstall() : Promise.resolve(install(node || process.execPath));
  run.then(
    (lines) => lines.forEach((l) => console.log(l.startsWith('!') ? `  ${l}` : `  ✓ ${l}`)),
    (e) => { console.error(`  ✗ ${e.message}`); process.exit(1); },
  );
}
