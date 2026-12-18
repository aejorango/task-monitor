// The theme: deep blue and light blue, on cloud and white (on request — it was
// navy and orange on warm cream). Guards the tokens rather than every rule,
// because every rule reads the tokens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const css = fs.readFileSync(path.join(root, 'src', 'App.css'), 'utf8');
const all = (re) => [...css.matchAll(re)].map((m) => m[1].toLowerCase());

test('the accent is the one deep blue, in all three theme blocks', () => {
  // /blueinnov-professional-design: a neutral app with ONE emphasis colour.
  const accents = all(/--c-accent:\s*(#[0-9a-f]{6})/gi);
  assert.equal(accents.length, 3, 'light, the automatic dark and the forced dark');
  assert.deepEqual(accents, ['#0f4c8a', '#3a7bc8', '#3a7bc8']);
  assert.equal(all(/--m-accent:\s*(#[0-9a-f]{6})/gi).length, 3, 'and the phone app has its own, in all three');
});

test('the neutrals are grey and white, not cloud, cream or navy', () => {
  assert.match(css, /--c-bg:\s+#f5f5f5/);
  assert.match(css, /--c-surface:\s+#ffffff/);
  assert.match(css, /--c-text:\s+#242424/);
  ['#f4ece1', '#faf5ec', '#e6dbc9', '#efe5d5', '#fdfaf4', '#f7f2ea', '#f2f5f9'].forEach((old) => {
    assert.ok(!css.toLowerCase().includes(old), `${old} (an old canvas) is back`);
  });
});

test('the type is the system face, small and calm', () => {
  assert.match(css, /--font-sans:\s+"Segoe UI"/);
  assert.match(css, /--font-display:\s+var\(--font-sans\)/, 'no second, decorative face');
  const heavy = css.split('\n').filter((l) => /font-weight:\s*(7|8|9)00/.test(l) && !/^\s*\.m-/.test(l));
  assert.deepEqual(heavy, [], 'weights stop at 600 on the desktop');
  for (const html of ['index.html']) {
    assert.ok(!fs.readFileSync(path.join(root, html), 'utf8').includes('fonts.googleapis'),
      `${html} still downloads the old web fonts`);
  }
});

test('orange survives only where it means something', () => {
  // "Working on it" is orange on every board; amber is a warning. Neither is
  // the brand, so the redesign must not have touched them.
  assert.match(css, /--c-st-doing:\s+#e2892e/);
  assert.match(css, /\.m-rail-doing\s+\{ background: var\(--m-orange\); \}/);
  assert.match(css, /\.crumb-live\.is-off \{ color: var\(--c-warn-ink\)/, 'offline is still amber');
  const stray = css.split('\n').filter((l) => /#f0a94f|#ef9a43/i.test(l)
    && !/crumb-chip\.warn|--m-orange|--c-warn/.test(l));
  assert.deepEqual(stray, []);
});
