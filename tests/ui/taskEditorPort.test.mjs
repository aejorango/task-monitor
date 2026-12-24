// T-0160 — the task editor, ported from Board Explorer.dc.html.
//
// The numbers here are the mockup's own, copied from the style objects in its
// <script type="text/x-dc"> block. They are pinned because a port drifts one
// padding at a time, and because the features the mockup does NOT draw
// (duplicate, templates, recurrence, custom fields, links, promote) are the
// ones a redesign quietly drops — "the mockup wins on look; the app wins on
// coverage" (docs/PORTING-A-MOCKUP.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const editor = () => read('src', 'components', 'TaskEditor.jsx');
const css = () => read('src', 'App.css');

/* ── the mockup's own geometry ──────────────────────────────────────────── */

test('the shell keeps the mockup’s measurements', () => {
  const c = css();
  assert.match(c, /\.te-modal \{[\s\S]*?max-width: 1020px/, 'the modal is 1020px wide');
  assert.match(c, /\.te-backdrop \{[\s\S]*?background: rgba\(0, 0, 0, 0\.4\)/);
  assert.match(c, /\.te-backdrop \{[\s\S]*?padding: 40px 44px/);
  assert.match(c, /\.te-nav \{[\s\S]*?padding: 11px 20px/);
  assert.match(c, /\.te-primary \{[\s\S]*?border-left: 4px solid var\(--c-accent\)/,
    'the orange rail down the primary block');
  assert.match(c, /\.te-body \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1\.05fr\)/,
    'the right column is the slightly wider one');
  assert.match(c, /\.te-title \{[\s\S]*?font-size: 20px/);
  assert.match(c, /\.te-tab\.is-on \{[\s\S]*?border-bottom-color: var\(--c-accent\)/);
});

test('the title is the display face, like every other ported heading', () => {
  assert.match(css(), /\.te-title \{[\s\S]*?font-family: var\(--font-display\)/);
});

/* ── the five tabs: Activity first, then the mockup's order ─────────────── */

test('the right column carries the five tabs, Activity first (on request)', () => {
  const src = editor();
  const block = src.slice(src.indexOf('const mtabs = ['), src.indexOf('];', src.indexOf('const mtabs = [')));
  const keys = [...block.matchAll(/\{ key: '([a-z]+)',\s+label:/g)].map((m) => m[1]);
  assert.deepEqual(keys, ['activity', 'details', 'ai', 'subitems', 'files']);
});

test('an existing task opens on Activity; a new one, which has no log yet, on Details', () => {
  assert.match(editor(), /const \[mtab, setMtab\] = useState\(\(\) => \(task\.id \? 'activity' : 'details'\)\);/);
});

test('the tabs are their names alone: no icons, no counters (on request)', () => {
  const src = editor();
  assert.doesNotMatch(src, /te-tab-icon|te-tab-count|className="te-count"/);
  assert.doesNotMatch(src, /\{ key: '[a-z]+',\s+icon:/);
});

/* ── the trap this port actually hit ────────────────────────────────────── */

test('the nav strip never inverts to white-on-white in dark', () => {
  const c = css();
  // `background: var(--c-text)` with `color: #fff` is navy-on-white in light
  // and white-on-white in dark — the pitfall CLAUDE.md lists. The strip is a
  // light surface with ink text now (/blueinnov-professional-design); both
  // tokens flip together, so it reads in every theme.
  const nav = c.match(/^\.te-nav \{[^}]*\}/m)[0];
  assert.match(nav, /background: var\(--c-surface-2\)/);
  assert.match(nav, /color: var\(--c-text\)/);
  assert.doesNotMatch(nav, /background: var\(--c-text\)/);
  const navDecls = [...c.matchAll(/--c-te-nav:\s*#16324d/g)];
  assert.equal(navDecls.length, 3, 'declared in :root and BOTH dark blocks');
});

test('every token this port added is in all three theme blocks', () => {
  const c = css();
  for (const tok of ['--c-check-ring', '--c-panel-warm', '--c-te-nav']) {
    const n = [...c.matchAll(new RegExp(`${tok}:`, 'g'))].length;
    assert.equal(n, 3, `${tok} must be declared three times — :root, the media query and [data-theme="dark"]`);
  }
});

/* ── features the mockup does not draw, which must survive anyway ───────── */

test('nothing the old editor could do was dropped to match a screenshot', () => {
  const src = editor();
  for (const [what, re] of [
    ['duplicate',      /onClick=\{duplicate\}/],
    ['delete',         /onClick=\{remove\}/],
    ['save template',  /onClick=\{saveAsTemplate\}/],
    ['promote subtask',/promoteSubtask\(s\)/],
    ['reorder subtask',/moveSubtask\(i, -1\)/],
    ['recurrence',     /<RecurrenceEditor/],
    ['custom fields',  /<CustomFieldsForm/],
    ['links',          /<LinksEditor/],
    ['dependencies',   /<DepPicker/],
    ['assignees',      /<TaskAssigneeSection/],
    ['comments',       /<CommentsThread/],
    ['AI',             /<TaskAiPanel/],
    ['activity log',   /<ActivityTimeline/],
    ['log composer',   /<LogComposer/],
    ['tags',           /addTag\(tagInput\)/],
    ['presence',       /<PresenceStack/],
  ]) {
    assert.match(src, re, `${what} must survive the port`);
  }
});

test('the status the editor PRINTS is the board’s own function', () => {
  const src = editor();
  // Not a fourth private label map: the mockup's status field reads "Stuck",
  // which is exactly what displayStatus computes, and the editor must not be
  // able to disagree with the Kanban card about it.
  assert.match(src, /import \{ displayStatus, STATUS_TEXT \} from '\.\.\/services\/boardScope'/);
  assert.match(src, /const shown = displayStatus\(/);
  assert.match(src, /TASK_STATUSES\.map/, 'all four statuses, from the one vocabulary');
});

/* ── what it replaced is gone ───────────────────────────────────────────── */

test('the old children block went with the design it belonged to', () => {
  const c = css();
  for (const dead of ['.pe-children', '.pe-child-dot', '.pe-child-title', '.pe-kind-task']) {
    assert.ok(!c.includes(dead + ' '), `${dead} should have been removed`);
    assert.ok(!c.includes(dead + ' {'), `${dead} should have been removed`);
  }
  // …but the rest of the family stays: ProjectsView and ActivityTimeline are
  // built from it, and some of it is addressed dynamically (`pe-tone-${tone}`).
  assert.match(c, /\.pe-tone-muted/, 'still reachable as pe-tone-${tone}');
  // The project editor's health pills were removed on request, so the whole
  // `pe-pill-${tone}` family went with them.
  assert.doesNotMatch(c, /\.pe-pill/);
});

test('the editor no longer draws the old hero', () => {
  const src = editor();
  assert.doesNotMatch(src, /className="pe-hero/);
  assert.doesNotMatch(src, /className="pe-modal"/);
  assert.match(src, /className="te-modal"/);
});

/* ── the Activity tab: the log box first, no chips, and what comes next ─── */

test('the log box sits right under the Activity log title, before the next step and the history', () => {
  const src = editor();
  const tab = src.slice(src.indexOf("if (mtab === 'activity')"), src.indexOf('// Details'));
  const at = (needle) => { const i = tab.indexOf(needle); assert.ok(i > 0, needle); return i; };
  assert.ok(at('te-log-head') < at('<LogComposer') && at('<LogComposer') < at('className="te-next"')
    && at('className="te-next"') < at('te-log-list'), 'title → log box → next → entries');
  assert.match(src, /<div className="te-logbox">/);
});

test('the All · Work logs · Blocked chips are gone (on request)', () => {
  const src = editor();
  assert.doesNotMatch(src, /ACT_FILTERS|actFilter|te-chip|te-filters|Nothing matches this filter/);
  assert.doesNotMatch(css(), /\.te-chip|\.te-filters/);
});

test('the next step is read off the Swimlane’s own connections, and each one opens', () => {
  const src = editor();
  assert.match(src, /nextTasks\(task\.id, allTasks\.map\(\(t\) => \(t\.id === task\.id \? \{ \.\.\.t, links \} : t\)\)\)/);
  assert.match(src, /className="te-next-task"\s+onClick=\{\(\) => onOpenTask\(t\.id\)\}/);
  assert.match(src, /if \(next\) onOpenTask\(next\.id\);/, '↑ ↓ move in place too');
  assert.match(src, /nothing is connected after this task/);
});

test('every page that opens the editor hands it the projects', () => {
  // The editor looks its project up on the first render, so a page that forgets
  // them does not draw an empty menu: the whole app stops. My week did.
  const dir = path.join(root, 'src');
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.jsx'));
  let seen = 0;
  for (const f of files) {
    for (const [tag] of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/<TaskEditor\b[\s\S]*?\/>/g)) {
      seen += 1;
      assert.match(tag, /projects=/, `${f} opens the task editor without its projects`);
    }
  }
  assert.ok(seen > 10, 'the search still finds the pages');
});
