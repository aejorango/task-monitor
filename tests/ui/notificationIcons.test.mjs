// Settings → Notifications: every block has its own picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const settings = readFileSync(path.join(root, 'src', 'components', 'SettingsView.jsx'), 'utf8');

const blocks = [...settings.match(/^\s*notifications:\s*\[([^\]]*)\]/m)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const table = settings.match(/const NOTIFICATION_ICONS = \{([\s\S]*?)\};/)[1];
const icons = Object.fromEntries(
  [...table.matchAll(/'?([\w-]+)'?:\s*'(\/notifications\/[^']+)'/g)].map((m) => [m[1], m[2]]),
);

test('every block on the Notifications tab has a picture of its own', () => {
  assert.ok(blocks.length >= 4);
  assert.deepEqual(Object.keys(icons).sort(), [...blocks].sort());
  assert.equal(new Set(Object.values(icons)).size, blocks.length, 'two blocks share a picture');
  for (const id of blocks) {
    assert.ok(settings.includes(`<NotificationHeading id="${id}">`), `${id} does not draw its picture`);
  }
});

test('the pictures ship with the app, and are small', () => {
  for (const src of Object.values(icons)) {
    const file = path.join(root, 'public', src);
    assert.ok(existsSync(file), `${src} is missing`);
    assert.ok(statSync(file).size < 20_000, `${src} is too big for a 48px picture`);
  }
});

test('a screen reader hears the heading once, not the picture too', () => {
  assert.match(settings, /className="notif-icon"[^>]*alt=""/);
});
