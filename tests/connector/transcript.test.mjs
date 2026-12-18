// The session hook's reading of a Claude Code transcript: what was asked,
// what was done, how long it really took — and what is NOT work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  IDLE_CAP_MS, activeMinutes, isHumanPrompt, parseTranscript, roundHours, summarizeSegment, worthDrafting,
} from '../../public/connector/transcript.mjs';

const at = (min) => new Date(Date.UTC(2026, 11, 16, 1, 0) + min * 60000).toISOString();
const user = (min, content, extra = {}) => ({ type: 'user', timestamp: at(min), message: { role: 'user', content }, origin: { kind: 'human' }, ...extra });
const said = (min, text) => ({ type: 'assistant', timestamp: at(min), message: { content: [{ type: 'text', text }] } });
const tool = (min, name, input) => ({ type: 'assistant', timestamp: at(min), message: { content: [{ type: 'tool_use', name, input }] } });
const result = (min) => ({ type: 'user', timestamp: at(min), message: { content: [{ type: 'tool_result', content: 'ok' }] } });

const CWD = '/Users/ace/dev/app';
const SESSION = [
  { type: 'custom-title', customTitle: 'Fix the login bug' },
  user(0, 'The login button does nothing on Safari'),
  tool(1, 'Edit', { file_path: `${CWD}/src/Login.jsx` }),
  result(2),
  tool(3, 'Write', { file_path: `${CWD}/src/Login.test.mjs` }),
  tool(3, 'Edit', { file_path: `${CWD}/src/Login.jsx` }),
  said(5, 'Fixed: the form submitted before the handler was attached.'),
  // Lunch: 45 minutes away. Counts as ten.
  user(50, 'Also check Firefox'),
  said(52, 'Firefox was fine already.'),
  tool(52, 'mcp__ccd_turn__wrap_up', { recap: 'The Safari login bug is fixed and tested; Firefox needed nothing.' }),
];

test('a transcript is JSONL, and a torn last line is skipped, not fatal', () => {
  const rows = parseTranscript(`${JSON.stringify(SESSION[1])}\n{"type":"assi`);
  assert.equal(rows.length, 1);
});

test('only what a person typed counts as a prompt', () => {
  assert.ok(isHumanPrompt(user(0, 'Do the thing')));
  assert.ok(!isHumanPrompt(result(0)), 'a tool result');
  assert.ok(!isHumanPrompt(user(0, '<command-name>/compact</command-name>')), 'a slash-command echo');
  assert.ok(!isHumanPrompt(user(0, 'This session is being continued from a previous conversation that ran out')), 'the compact summary');
  assert.ok(!isHumanPrompt(user(0, 'x', { isMeta: true })));
  assert.ok(!isHumanPrompt(user(0, 'x', { origin: { kind: 'system' } })));
  assert.ok(!isHumanPrompt(user(0, 'x', { isSidechain: true })), 'a subagent’s instructions');
});

test('time away from the desk is capped, not counted', () => {
  assert.equal(IDLE_CAP_MS, 10 * 60 * 1000);
  // 0 → 5 is five minutes; 5 → 50 is capped at ten; 50 → 52 is two.
  assert.equal(activeMinutes([0, 5, 50, 52].map((m) => Date.parse(at(m)))), 17);
  assert.equal(roundHours(17), 0.3);
  assert.equal(roundHours(2), 0.1, 'never rounds real work down to nothing');
  assert.equal(roundHours(0), 0);
});

test('a session becomes one draft: title, the ask, the recap, files, real time', () => {
  const s = summarizeSegment(SESSION, { cwd: CWD });
  assert.equal(s.title, 'Fix the login bug');
  assert.equal(s.prompt, 'The login button does nothing on Safari');
  assert.equal(s.humanCount, 2);
  assert.equal(s.summary, 'The Safari login bug is fixed and tested; Firefox needed nothing.', 'the end-of-turn recap beats the closing message');
  assert.deepEqual(s.files, ['src/Login.jsx', 'src/Login.test.mjs'], 'relative to the folder, each once');
  assert.equal(s.activeMinutes, 17);
  assert.equal(s.hours, 0.3);
  assert.equal(s.startedAt, at(0));
  assert.equal(s.endedAt, at(52));
  assert.ok(worthDrafting(s));
});

test('without a recap, the closing message is the summary, clipped', () => {
  const s = summarizeSegment([user(0, 'go'), said(3, 'x'.repeat(5000))]);
  assert.equal(s.summary.length, 1200);
  assert.ok(s.summary.endsWith('…'));
});

test('after an accepted draft, only the work since then is counted', () => {
  const s = summarizeSegment(SESSION, { fromTs: at(5), cwd: CWD });
  assert.equal(s.prompt, 'Also check Firefox');
  assert.equal(s.humanCount, 1);
  assert.deepEqual(s.files, [], 'the earlier edits belong to the earlier draft');
  assert.equal(s.activeMinutes, 2);
});

test('a session nobody typed into, or under a minute, is not worth a draft', () => {
  assert.ok(!worthDrafting(summarizeSegment([said(0, 'hi'), said(5, 'bye')])));
  assert.ok(!worthDrafting(summarizeSegment([user(0, 'quick'), { ...said(0, 'done'), timestamp: new Date(Date.parse(at(0)) + 20000).toISOString() }])));
});
