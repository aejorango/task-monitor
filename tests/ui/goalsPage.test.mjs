// T-0154 — Dashboard → Goals, rebuilt to `Dashboard Explorer.dc.html`.
//
// Three cards across: a conic ring, a Target / Now band, the key results as
// named bars and the projects as chips. What it replaced was a full-width SP3
// one-pager per goal.
//
// The guard that matters most here is the honesty one. This page averages
// numbers, and the tempting bug — counting a deliverable nobody has linked as
// 0% — makes a goal read as failing when the truth is that nobody has wired it
// up. The arithmetic tests live beside the module; these hold the SURFACE to
// it, and hold the port to the mockup's own metrics.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const css = read('src', 'App.css');
const view = read('src', 'components', 'GoalsView.jsx');

/* ── the mockup's metrics ───────────────────────────────────────────────── */

test('the card is the mockup’s card, to the pixel', () => {
  assert.match(css, /\.gl-card \{[\s\S]*?border-radius: 8px/);
  assert.match(css, /\.gl-card \{[\s\S]*?padding: 18px 20px/);
  assert.doesNotMatch(css.match(/^\.gl-card \{[^}]*\}/m)[0], /border-top: 3px/, 'the ring carries the tone; the card has no coloured edge');
  assert.match(css, /\.gl-grid \{[\s\S]*?repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.gl-grid \{[\s\S]*?gap: 14px/);
});

test('the ring is 62 over 46, in the display face', () => {
  assert.match(css, /\.gl-ring \{[\s\S]*?width: 62px;\s*height: 62px/);
  assert.match(css, /\.gl-ring-in \{[\s\S]*?width: 46px;\s*height: 46px/);
  assert.match(css, /\.gl-ring-in \{[\s\S]*?font-family: var\(--font-display\)/);
  assert.match(css, /\.gl-ring-in \{[\s\S]*?font-size: 13px;\s*font-weight: 600/);
});

test('the ring is a conic gradient, not a charting dependency', () => {
  assert.match(css, /conic-gradient\(var\(--gl-dot\) var\(--gl-deg, 0deg\), var\(--c-surface-2\) 0\)/);
  assert.match(view, /'--gl-deg': `\$\{\(g\.pct \?\? 0\) \* 3\.6\}deg`/);
});

test('the Target / Now band and the key-result rows keep their sizes', () => {
  assert.match(css, /\.gl-band \{[\s\S]*?padding: 10px 12px/);
  assert.match(css, /\.gl-band \{[\s\S]*?border-radius: 4px/);
  assert.match(css, /\.gl-lbl \{[\s\S]*?font-size: 9\.5px;\s*font-weight: 600/);
  assert.match(css, /\.gl-now \{ font-family: var\(--font-display\); font-size: 15px/);
  assert.match(css, /\.gl-kr-name \{[\s\S]*?font-size: 11\.5px/);
  assert.match(css, /\.gl-kr-pct \{[\s\S]*?width: 34px/);
  assert.match(css, /\.gl-kr-track \{ height: 6px/);
  assert.match(css, /\.gl-proj \{[\s\S]*?font-size: 10\.5px/);
});

test('one tone drives the edge, the ring and the percentage together', () => {
  for (const t of ['red', 'amber', 'green', 'navy']) {
    assert.match(css, new RegExp(`\\.gl-card\\.tone-${t}\\s+\\{[^}]*--gl-dot`), t);
    assert.match(css, new RegExp(`\\.gl-card\\.tone-${t}\\s+\\{[^}]*--gl-ink`), `${t} ink`);
  }
  // Ink on a card, never the fill — the same rule every other tinted surface
  // in this app follows.
  assert.match(css, /\.gl-card\.tone-red\s+\{[^}]*--gl-ink: var\(--c-danger-ink\)/);
  assert.match(css, /\.gl-card\.tone-green \{[^}]*--gl-ink: var\(--c-success-ink\)/);
});

/* ── honesty ────────────────────────────────────────────────────────────── */

test('a deliverable with no number gets NO bar, not a zero-width one', () => {
  assert.match(view, /\{d\.pct == null \? '—' : `\$\{d\.pct\}%`\}/);
  assert.match(view, /\{d\.pct != null && \(/,
    'a 0%-wide track reads as "started, got nowhere" for something nobody wired up');
});

test('the card says when part of it is not in the ring', () => {
  assert.match(view, /\{g\.unmeasured\} of \{g\.total\} not linked to a project/);
  assert.match(css, /\.gl-unmeasured \{ font-style: italic/);
});

test('Now is a measured count, not an invented reading', () => {
  // The mockup prints a current value ("31h") against the target. This app has
  // no such field, so Now is the deliverables actually finished.
  assert.match(view, /\{g\.total \? `\$\{g\.done\}\/\$\{g\.total\}` : '—'\}/);
  assert.match(view, /this app has no "current reading" field/,
    'and the reason has to be written where the next reader will find it');
});

test('the arithmetic is the pure module, not inlined in the page', () => {
  assert.match(view, /from '\.\.\/services\/goalProgress'/);
  assert.doesNotMatch(view, /function deliverableProjectIds/,
    'a second copy is how the card and the export come to disagree');
  assert.ok(fs.existsSync(path.join(root, 'src', 'services', 'goalProgress.test.mjs')));
});

test('the ring and "at risk" ask the same function', () => {
  assert.match(view, /atRiskCount\(goals, projectStats\)/);
  assert.match(view, /goalProgress\(goal, projectStats\)/);
});

/* ── the old design is gone, and took nothing with it ───────────────────── */

const RETIRED = [
  '.goal-card', '.goal-banner', '.goal-body', '.goals-list', '.goal-panel',
  '.goal-srow', '.goal-chip', '.goal-cols-head', '.goal-cols-body', '.goal-col',
  '.goal-ft-label', '.goal-ft-text', '.goal-muted', '.goal-deliv-row',
  '.goal-deliv-pill', '.goal-code-badge', '.goal-edit-btn', '.goal-divider',
];

test('the SP3 one-pager’s stylesheet is gone', () => {
  const alive = RETIRED.filter((cls) => new RegExp(`^\\${cls}(\\s|\\{|,|\\.|:)`, 'm').test(css));
  assert.deepEqual(alive, [], 'two designs shipping at once looks fine in a screenshot of either');
});

test('…and nothing renders it', () => {
  for (const cls of RETIRED) {
    assert.doesNotMatch(view, new RegExp(`className="[^"]*\\${cls.slice(1)}\\b`), cls);
  }
});

test('but the data it showed still has a home', () => {
  // The change agenda and each deliverable's own date and status are edited in
  // the modal and written out by the exporter. Dropping the layout must not
  // drop the fields.
  assert.match(view, /changeAgenda/, 'the change agenda is still edited');
  assert.match(view, /targetDate/);
  assert.match(view, /buildGoalsDocument/, 'and Export still writes the full one-pager');
  assert.match(read('src', 'services', 'exporters.js'), /changeAgenda/,
    'the exporter is what people actually send — it must still carry it');
});

test('the editor’s own controls survived the sweep', () => {
  // These share the `goal-` prefix but belong to the modal, not the one-pager.
  for (const cls of ['.goal-proj-chip', '.goal-edit-row', '.goal-edit-item']) {
    assert.match(css, new RegExp(`^\\${cls}`, 'm'), `${cls} is still rendered by the editor`);
  }
});

test('the goal editor has no colour pickers, and deliverables have room', () => {
  // Banner colour and card background were removed on request: the card has
  // drawn neither since the port. Deliverables are spaced apart, not ruled.
  assert.doesNotMatch(view, /Banner color|Card background/);
  assert.doesNotMatch(css, /\.goal-swatch/);
  assert.match(view, /className="goal-edit-row goal-edit-item"/);
  assert.match(css, /\.goal-edit-item \{ margin-bottom: 24px; \}/);
});

test('each key result shows its projects’ hours right of its %', () => {
  const kr = view.slice(view.indexOf('gl-kr-pct'), view.indexOf('gl-kr-track'));
  assert.ok(kr.indexOf('gl-kr-hours') > 0, 'the hours sit after the percentage');
  assert.match(kr, /d\.hours == null \? '—' : fmtHours\(d\.hours\)/);
});

test('a key result opens to its projects, indented, each with its own % and hours', () => {
  // On request: click a key result and the projects behind it are listed
  // under it, indented from its name, with % and hours in its own columns.
  assert.match(view, /className="gl-kr-name gl-kr-toggle" onClick=\{\(\) => toggle\(key\)\}\s+aria-expanded=\{isOpen\}/);
  assert.match(view, /const canOpen = d\.projects\.length > 0;/, 'a key result with no project has nothing to open');
  const list = view.slice(view.indexOf('<ul className="gl-kr-projects"'), view.indexOf('</ul>'));
  assert.match(list, /className="gl-kr-proj-name"[\s\S]*?>\{p\.name\}<\/button>/);
  assert.match(list, /className=\{`gl-kr-pct tone-ink-\$\{toneOf\(p\.pct\)\}`\}/);
  assert.match(list, /className="gl-kr-hours">\{fmtHours\(p\.hours\)\}/);
  assert.match(css, /\.gl-kr-projects \{[^}]*padding: 0 0 0 30px/, 'indented past the caret, under the name');
  const shell = read('dev', 'shell.jsx');
  assert.match(shell, /className="gl-kr-projects"/, 'the twin draws an opened key result too');
});

test('a project under an opened key result opens the project editor', () => {
  // On request: clicking the project opens its editor over the Goals page.
  const list = view.slice(view.indexOf('<ul className="gl-kr-projects"'), view.indexOf('</ul>'));
  assert.match(list, /<button type="button" className="gl-kr-proj-name" onClick=\{\(\) => onOpenProject\?\.\(p\.id\)\}/);
  assert.match(list, /aria-label=\{`Open project \$\{p\.name\}`\}/);
  assert.match(view, /import \{ ProjectEditor \} from '\.\/ProjectsView';/);
  assert.match(view, /onOpenProject=\{setOpenProjectId\}/);
  // In the project's own workspace, with every workspace's tasks, so its
  // numbers are right whichever workspace is active.
  assert.match(view, /<ProjectEditor\s+project=\{projectById\[openProjectId\]\}/);
  assert.match(view, /workspace=\{workspaces\.find\(\(w\) => w\.id === projectById\[openProjectId\]\.workspaceId\)/);
  assert.match(view, /allTasks=\{tasks\}/);
  const projects = read('src', 'components', 'ProjectsView.jsx');
  assert.match(projects, /export function ProjectEditor\(\{[^}]*allTasks = null \}\)/);
  assert.match(projects, /const tasks = allTasks \|\| scopeTasks;/);
  assert.match(css, /button\.gl-kr-proj-name \{[^}]*cursor: pointer/);
  assert.match(read('dev', 'shell.jsx'), /<button type="button" className="gl-kr-proj-name"/, 'the twin draws it as a button too');
});

test('the harness twin was rebuilt with the page', () => {
  const shell = read('dev', 'shell.jsx');
  assert.match(shell, /gl-card tone-/, 'a stale twin verifies the design that went');
  assert.match(shell, /goals:\s+\(\) => <GoalsSample \/>/);
  assert.doesNotMatch(shell, /ArchiveSample \/>/, 'that page went in T-0153');
});

test('a goal card says how many hours its projects have logged', () => {
  // On request. From the tasks' own counters, each linked project once.
  assert.match(view, /<div className="gl-lbl">Logged<\/div>/);
  assert.match(view, /g\.hours == null \? '—' : fmtHours\(g\.hours\)/, 'a dash, not 0h, when nothing is linked');
  assert.match(view, /t\.totalHoursLogged/, 'read from the counter, never by reading activities');
});

test('a goal card’s edit control is the pencil alone, with no border (on request)', () => {
  const button = view.match(/<button\s+type="button"\s+className="gl-edit"[\s\S]*?<\/button>/)[0];
  assert.match(button, /<GoalIcon name="pencil" size=\{15\} \/>/);
  assert.doesNotMatch(button, /✎|>\s*Edit\s*</, 'no word on its face');
  // An icon means nothing to a screen reader, so the name stays in the label.
  assert.match(button, /aria-label=\{`Edit \$\{goal\.title/);
  assert.match(button, /title=\{`Edit \$\{goal\.title/);
  const rule = css.match(/^\.gl-edit \{[^}]*\}/m)[0];
  assert.match(rule, /border: 0; background: none/);
  assert.match(css, /\.gl-edit:focus-visible \{[^}]*outline/, 'the keyboard still sees where it is');
  assert.match(read('dev', 'shell.jsx'), /className="gl-edit"/, 'the twin has it too');
});

test('a deliverable takes an existing project or a new one (on request)', () => {
  assert.match(view, /onClick=\{\(\) => setSearchFor\([\s\S]{0,160}\+ Add existing project\n/);
  assert.match(view, /<ProjectSearch[\s\S]{0,160}groups=\{projectsByWorkspace\}/, 'it opens a search, not a bare list');
  assert.match(view, /onClose: \(\) => \(searchFor \? closeSearch\(\) : onClose\(\)\)/, 'Escape closes the search before the goal');
  assert.doesNotMatch(view, /\+ Add project…/, 'the old wording did not say which');
  assert.match(view, /onClick=\{\(\) => setNewProjectFor\(d\.id\)\}[\s\S]{0,120}\+ Add new project/);
  // The real project editor, in the goal's own workspace, over the goal editor.
  assert.match(view, /<ProjectEditor\s+project=\{null\}[\s\S]*?goal\?\.workspaceId \|\| workspaceId/);
  assert.match(view, /onCreated=\{\(project\) => linkNewProject\(newProjectFor, project\)\}/);
  assert.match(view, /addProjectToDeliv\(delivId, project\.id\)/, 'it lands on the deliverable that asked');
  assert.match(view, /Save the goal to keep the link/, 'the project is saved, the link is not yet');
  const projects = read('src', 'components', 'ProjectsView.jsx');
  assert.match(projects, /const made = await addProject\(/);
  assert.match(projects, /onCreated\?\.\(\{ id: made\.id, name: name\.trim\(\) \}\)/);
});
