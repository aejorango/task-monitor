// T-0148 — the Board hub rebuilt to `Board Explorer.dc.html`.
//
// Six tabs were ported in one pass: Kanban, Table, WBS, Workload, Flow, Item.
// These guards exist because the three things that go wrong with a port all
// look fine in a screenshot:
//
//   1. the old markup is left behind and two designs ship at once;
//   2. a metric drifts — 13px becomes 13.5px — and the page stops being the
//      mockup while still looking roughly like it;
//   3. a control is "removed" without being re-homed, and a feature quietly
//      becomes unreachable.
//
// The numbers asserted here are the mockup's OWN, copied from the style
// objects in its <script type="text/x-dc"> block, not measured off a picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const css = read('src', 'App.css');
const board = read('src', 'components', 'Board.jsx');

/* ── 1. the old Kanban is gone ─────────────────────────────────────────── */

const RETIRED = [
  '.board', '.column', '.column-head', '.column-add', '.column-fill',
  '.task-card', '.tc-rail', '.tc-prog', '.swim-lane', '.swim-lanes',
  '.board-segment', '.droppable', '.tag-filter-bar', '.kchip', '.kflag',
  // T-0149 — the WBS's Gantt-in-a-table went the same way.
  '.wbsx', '.wbs-card', '.wbs-code', '.flow-node', '.flow-row', '.age-row', '.age-list',
];

test('the classes the old board was built from are gone from the stylesheet', () => {
  const alive = RETIRED.filter((cls) => {
    // a rule START, not a mention inside a comment or a longer class
    const re = new RegExp(`^\\${cls}(\\s|\\{|,|\\.|:)`, 'm');
    return re.test(css);
  });
  assert.deepEqual(alive, [],
    'two designs shipping at once is the failure this whole file is about');
});

test('…and nothing renders them either', () => {
  const dir = path.join(root, 'src', 'components');
  const offenders = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsx'))) {
    const src = read('src', 'components', f);
    for (const cls of ['task-card"', 'kchip', 'kflag', 'tc-rail', 'column-add', 'TagFilterBar', 'wbsx-']) {
      if (src.includes(cls)) offenders.push(`${f}: ${cls}`);
    }
  }
  assert.deepEqual(offenders, []);
});

/* ── 2. the mockup's own metrics ───────────────────────────────────────── */

test('the card is the mockup’s card, in the professional idiom', () => {
  // Radius 8 and a hairline instead of a lifted shadow (/blueinnov-professional-design).
  assert.match(css, /\.bx-kc\s*\{[\s\S]*?border-radius:\s*8px/,   'radius 8px');
  assert.doesNotMatch(css.match(/^\.bx-kc \{[^}]*\}/m)[0], /box-shadow/, 'no lift');
  assert.match(css, /\.bx-kc\s*\{[\s\S]*?padding:\s*13px 14px 13px 16px/, 'the mockup’s asymmetric padding');
  assert.match(css, /\.bx-kc-title\s*\{[\s\S]*?font-size:\s*13px[\s\S]*?font-weight:\s*600/);
  assert.match(css, /\.bx-kc-title\s*\{[\s\S]*?line-height:\s*1\.35/);
  assert.match(css, /\.bx-kc-prog\s*\{[\s\S]*?height:\s*5px/);
  assert.match(css, /\.bx-kc-due\s*\{[\s\S]*?font-size:\s*10\.5px/);
});

test('a status is a coloured DOT and a grey word, never a saturated pill', () => {
  // /blueinnov-professional-design: colour is a signal, so it is spent on an
  // 8px dot; the word stays in the text colour where it is easy to read.
  const st = css.match(/^\.bx-st \{[^}]*\}/m)[0];
  assert.match(st, /font-size:\s*12px/);
  assert.match(st, /font-weight:\s*400/);
  assert.match(st, /padding:\s*0/, 'no pill');
  assert.match(css, /\.bx-st::before \{[^}]*var\(--st-c/, 'the dot takes the status colour');
  for (const [cls, token] of [
    ['st-done', '--c-st-done'], ['st-doing', '--c-st-doing'],
    ['st-stuck', '--c-st-stuck'], ['st-review', '--c-st-review'],
  ]) {
    assert.match(css, new RegExp(`\\.bx-st\\.${cls}\\s*\\{[^}]*var\\(${token}\\)`), cls);
  }
  assert.match(css, /\.bx-st\.st-stuck\s*\{[^}]*var\(--c-danger-ink\)/, 'Stuck is the one word in red');
});

test('the solid chip colours are the mockup’s ST map, and have dark values', () => {
  assert.match(css, /--c-st-done:\s*#137a36/);
  assert.match(css, /--c-st-doing:\s*#e2892e/);
  assert.match(css, /--c-st-stuck:\s*#e2445c/);
  assert.match(css, /--c-st-review:\s*#1D7CC7/);
  assert.match(css, /--c-st-idle:\s*#e0e0e0/);
  // Both dark blocks, every time — editing one is the commonest mistake here.
  const media = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'));
  assert.match(media, /--c-st-done:/, 'the @media dark block');
  const attr = css.slice(css.indexOf(':root[data-theme="dark"]'));
  assert.match(attr, /--c-st-done:/, 'the [data-theme="dark"] block');
});

test('the column head is the mockup’s four things in a row', () => {
  assert.match(css, /\.bx-col-name\s*\{[\s\S]*?font-size:\s*14px[\s\S]*?font-weight:\s*600/);
  assert.match(css, /\.bx-col-count\s*\{[\s\S]*?font-size:\s*11px[\s\S]*?font-weight:\s*600/);
  assert.match(css, /\.bx-col-dot\s*\{[\s\S]*?width:\s*10px/);
  assert.match(board, /className="bx-col-count"/);
  assert.match(board, /\{count != null && wip\.limit != null && \(/,
    'no limit, no chip — a count with nothing to compare it to is not a policy');
});

/* ── 3. the structure Ace asked for ────────────────────────────────────── */

test('one board: the four statuses across the width, no project list beside them', () => {
  // The column of projects down the left was removed on request: the
  // toolbar's Project menu beside the tabs is the one place a project is picked.
  assert.doesNotMatch(board, /kb-projects|kb-proj\b|className="kb-proj/);
  assert.doesNotMatch(css, /\.kb-proj/, 'its styles went with it');
  assert.match(css, /\.kb \{ min-width: 0; \}/, 'min-width 0, so the columns cannot widen the shell');
  // One head per status, inside its own column, derived from COLUMNS.
  assert.match(board, /COLUMNS\.map\(\(col\) => \(\s*<div key=\{col\.id\} className="kb-col">\s*<ColumnHead/);
});

test('the columns are EMPTY until a project is picked', () => {
  assert.match(board, /const shown = selectedProject \? filtered : \[\];/,
    'nothing picked means nothing shown — not every task of every project');
  assert.match(board, /className="kb-lane is-blank"/);
  assert.match(board, /Pick a project in the Project menu above to see its tasks\./,
    'a blank board has to say why it is blank');
  // …and with nothing picked there is nothing to count either.
  assert.match(board, /count=\{selectedProject \? shown\.filter/);
});

test('the picked project is the route’s, so the toolbar and every tab agree', () => {
  // The board reads ?project and never sets it: the toolbar's menu does.
  assert.match(board, /const selectedProject = projectFilter !== 'all' \? projectById\[projectFilter\] \|\| null : null;/);
  assert.doesNotMatch(board, /navigate\(/, 'no second picker on the board');
  assert.match(read('src', 'components', 'BoardToolbar.jsx'), /data-tutorial="project-picker"/,
    'the tour points at the menu that does the picking');
});

test('projects are not drawn in their colours', () => {
  assert.doesNotMatch(board, /project\?\.color|\.color \|\||background: band|proj-dot/,
    'no project colour on the list, the card rail or the progress bar (on request)');
  assert.doesNotMatch(board, /bx-kc-rail/);
  const kbCss = css.slice(css.indexOf('.kb {'), css.indexOf('.kb-col {'));
  assert.doesNotMatch(kbCss, /--c-proj|color: #|background: #/, 'the list is neutral tokens only');
});

test('the bands are gone with their module', () => {
  assert.ok(!fs.existsSync(path.join(root, 'src', 'services', 'boardBands.js')),
    'nothing renders a band any more');
  assert.doesNotMatch(board, /from '\.\.\/services\/boardBands'|className="bx-band|expandedSegments/);
  assert.doesNotMatch(css, /^\.bx-band/m);
});

test('a drop changes the status and nothing else', () => {
  assert.match(board, /const targetStatus = e\.over\?\.id;/);
  assert.doesNotMatch(board, /updateTask\(/, 'no phase or project moves on a drop');
});

test('there is no "+ Add item" and no permanently-open quick-add', () => {
  assert.doesNotMatch(board, /\+ Add item/, 'removed on request');
  assert.match(board, /\{quickAddSeed && \(/, 'the form appears when asked for');
  assert.match(board, /useQuickCreate\('task'/, 'and both callers still reach it');
});

test('no card, table row or outline row carries a tag chip any more', () => {
  for (const f of ['Board.jsx', 'WBSView.jsx']) {
    assert.doesNotMatch(read('src', 'components', f), /tag-pill/, `${f} still draws tags`);
  }
});

/* ── 4. the other five tabs were ported too ────────────────────────────── */

test('every ported tab uses the shared panel, not its own card', () => {
  assert.match(css, /\.bx-panel\s*\{[\s\S]*?border-radius:\s*8px/);
  assert.match(css, /\.bx-panel\s*\{[\s\S]*?box-shadow:\s*var\(--c-panel-shadow\)/);
});

test('the WBS and the Item page print the same status the board does', () => {
  assert.match(read('src', 'components', 'WBSView.jsx'), /className=\{`bx-st st-\$\{shownStatus\.id\}/);
  assert.match(read('src', 'components', 'WBSView.jsx'), /displayStatus\(t, blockedIds/);
});

test('Workload keeps the cap notch and says the cap in the legend', () => {
  const wl = read('src', 'components', 'WorkloadView.jsx');
  assert.match(wl, /className="wl-notch"/);
  assert.match(wl, /wl-leg-line/);
  assert.match(css, /\.wl-name \{ width: 104px/, 'the mockup’s own 104px');
  assert.match(wl, /title=\{`\$\{p\.name\}/, 'so a truncated name is still readable');
});

/* ── 5. the tour still points at something that exists ─────────────────── */

test('the tutorial was re-pointed with the markup', () => {
  // The lessons moved to services/tutorials.js in T-0158; the selectors they
  // aim at did not change, so this guard just follows them.
  const tour = read('src', 'services', 'tutorials.js');
  assert.doesNotMatch(tour, /selector: '\.task-card'/, 'that class no longer exists');
  assert.match(tour, /selector: '\.bx-kc'/);
  // "+ New item" was removed from the toolbar in T-0161 (the project picker
  // took its place), so the lesson aims at the columns and names the keys.
  assert.doesNotMatch(tour, /selector: '\.bt-new'/, 'that button no longer exists');
  assert.match(tour, /Press \*\*⌘K\*\*/, 'the tour has to say how a task is created now');
  assert.doesNotMatch(tour, /Three columns/, 'there are four');
});

/* ── 6. T-0149: the WBS is an outline, not a timeline ──────────────────── */

const wbs = read('src', 'components', 'WBSView.jsx');

test('the WBS keeps the mockup\u2019s three levels, with the task set further in', () => {
  assert.match(css, /\.wbs-proj\s*\{[\s\S]*?padding:\s*12px 16px/);
  assert.match(css, /\.wbs-phase\s*\{[\s\S]*?padding:\s*9px 16px 9px 40px/);
  assert.match(css, /\.wbs-item\s*\{[\s\S]*?padding:\s*8px 16px 8px 92px/,
    'further in than the mockup\u2019s 70px, so a task cannot be read as a phase (on request)');
  assert.match(css, /\.wbs-proj-name\s*\{[\s\S]*?font-size:\s*13\.5px[\s\S]*?font-weight:\s*600/);
  assert.match(css, /\.wbs-pname\s*\{[\s\S]*?font-size:\s*12\.5px[\s\S]*?font-weight:\s*600/);
  assert.match(css, /\.wbs-ititle\s*\{[\s\S]*?font-size:\s*12\.5px[\s\S]*?font-weight:\s*400/,
    'a task title is regular weight; the phase above it stays 600');
  assert.match(css, /\.wbs-icode\s*\{[\s\S]*?width:\s*26px/);
  assert.match(css, /\.wbs-badge\s*\{[\s\S]*?font-size:\s*9\.5px[\s\S]*?font-weight:\s*600/);
});

test('the timeline the WBS used to carry is gone, with its zoom', () => {
  assert.doesNotMatch(wbs, /ZOOMS/,        'the day-grid zoom preset went with the grid');
  assert.doesNotMatch(wbs, /wbsx-/,        'the old grid classes');
  assert.doesNotMatch(wbs, /barGeom|todayLeft|dayHeaders|gridCols/, 'and its geometry');
  assert.doesNotMatch(wbs, /wbsx-summary|ring-pct/, 'and the progress-ring band');
});

test('\u2026and what it carried that exists nowhere else survived', () => {
  assert.match(wbs, /activeTodayIds/,      'the "logged activity today" tick');
  assert.match(wbs, /className="wbs-today"/);
  assert.match(wbs, /className="wbs-sub"/, 'subtasks, as a fourth indent');
  // Clicking a row opened a read-only activity table until T-0162; it opens
  // the TASK EDITOR now, whose Activity tab is that same log — and which took
  // the table's Export ▾ with it, so the modal could go rather than leaving
  // two doors onto one thing.
  assert.match(wbs, /onOpen=\{\(\) => setEditingTask\(t\)\}/, 'clicking a row opens the task');
  assert.ok(!wbs.includes('ScopedActivityLogModal'), 'and the modal it replaced is gone');
  assert.match(wbs, /<TaskEditor/);
  assert.match(wbs, /newTaskDraft\(/,      '+ New task opens the same editor, on an unsaved task');
  // Its own status segments went when the tab row's Status menu arrived:
  // one status filter per page. The status still filters — from the route.
  assert.ok(!wbs.includes('STATUS_FILTERS'), 'the card head\'s status segments are gone');
  assert.match(wbs, /status: route\.statusFilter/, 'the Status menu filters the WBS');
});

test('a project name is plain ink: the project is not painted on the outline', () => {
  // /blueinnov-professional-design: colour is for meaning, and a project's
  // colour means nothing on its own. The name, the badge and the phase number
  // are all neutral; the status dots are the only colour in a row.
  assert.match(wbs, /<span className="wbs-proj-name">/);
  assert.match(wbs, /<span className="wbs-badge">WBS<\/span>/);
  assert.doesNotMatch(wbs, /inkOf|project\.color/);
});

test('the WBS still prints the same status word as the board', () => {
  assert.match(wbs, /displayStatus\(t, blockedIds, fmtDate\(today\)\)/);
  assert.match(wbs, /className=\{`bx-st st-\$\{shownStatus\.id\}`\}/);
});

test('the harness twin was rebuilt with it', () => {
  const shell = read('dev', 'shell.jsx');
  assert.doesNotMatch(shell, /wbsx-/, 'a stale twin is worse than none — it verifies the old design');
  assert.match(shell, /className="wbs-item"/);
});

test('a Swimlane node has no border at rest; a calendar chip is its status tint, never struck through', () => {

  // On request: the node is its tint alone. Hover/focus still outline it.
  assert.match(css, /\.nd-box\[class\*="fill-"\] \{ stroke: none; \}/);
  assert.match(css, /\.nd-node:hover \.nd-box, \.nd-node\.is-focus \.nd-box \{ stroke: var\(--c-accent\)/);
  // The calendar uses the same tints, so Done reads light green on both.
  assert.match(css, /\.cal-task-done\s+\{ background: color-mix\(in srgb, var\(--c-st-done\) 15%, var\(--c-surface\)\)/);
  assert.match(css, /\.cal-task-doing\s+\{ background: color-mix\(in srgb, var\(--c-st-doing\) 16%/);
  assert.match(css, /\.cal-task-review\s+\{ background: color-mix\(in srgb, var\(--c-st-review\) 15%/);
  assert.doesNotMatch(css, /\.cal-task\.done/);
  assert.doesNotMatch(css, /text-decoration: line-through;\s*opacity: 0\.6/);
  const cal = fs.readFileSync(path.join(root, 'src', 'components', 'CalendarView.jsx'), 'utf8');
  assert.doesNotMatch(cal, /'done' \? 'done'/);
});
