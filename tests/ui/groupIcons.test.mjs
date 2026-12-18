// T-0056 / MISS-007 — a project is recognisable by more than a coloured dot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const projects = fs.readFileSync(path.join(root, 'src', 'components', 'ProjectsView.jsx'), 'utf8');
const firebase = fs.readFileSync(path.join(root, 'src', 'services', 'firebase.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src', 'App.css'), 'utf8');

// The editor's icon picker and the icons on the Portfolio rows were removed
// on request (minimalism): the name identifies a project. A project that
// already HAS an icon keeps it — the editor still saves it back unchanged,
// and Trash still shows it.
test('the project editor no longer offers an icon or a colour', () => {
  assert.doesNotMatch(projects, /<span className="pe-lbl">Icon<\/span>/);
  assert.doesNotMatch(projects, /<span className="pe-lbl">Color<\/span>/);
  assert.doesNotMatch(projects, /GROUP_ICONS\.map/);
  assert.doesNotMatch(css, /\.pe-icon-btn/);
  assert.doesNotMatch(css, /\.pe-swatch/);
});

test('the icon is saved with the project', () => {
  assert.match(projects, /await addProject\(userId, \{[^}]*icon,/s);
  assert.match(projects, /await updateProject\(project\.id, \{[^}]*icon,/s);
});

test('only an icon from the set is ever stored', () => {
  assert.match(firebase, /icon: normalizeIcon\(project\.icon\)/);
  assert.match(firebase, /import \{ normalizeIcon \} from '\.\/icons'/);
});

test('a segment can carry one too', () => {
  assert.match(firebase, /addSegmentToWorkspace\(workspaceId, segmentName, icon = null\)/);
  assert.match(firebase, /name: segmentName\.trim\(\), icon: normalizeIcon\(icon\)/);
});

test('the Portfolio draws no icons', () => {
  assert.doesNotMatch(projects, /className="proj-icon"/);
  assert.doesNotMatch(projects, /className="ptable-icon"/);
  assert.doesNotMatch(projects, /◫ Group/);
});

test('a new project still gets a colour of its own', () => {
  assert.match(projects, /nextProjectColor\(/);
});
