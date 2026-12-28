// Archiving a workspace, and finding it again.
//
//   1. Given Settings → Workspaces
//   2. When a workspace is archived (the tick box in its editor)
//   3. Then it leaves the sidebar and every "what is there to do" list, waits
//      under Archived, and comes back with one click — nothing is deleted.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { setupDom, teardownDom, mount, text } from './dom.mjs';
import {
  archiveBlockedReason, archivedWorkspaces, isPutAway, nextActiveWorkspaceId, openWorkspaces, scopeWorkspaceIds,
} from '../../src/services/activeWorkspace.js';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const acl = { me: 'owner', mia: 'editor' };
const WS = [
  { id: 'old', name: 'Client pilot', archived: true, acl },
  { id: 'a', name: 'BRIDGED', acl },
  { id: 'b', name: 'Personal', acl },
];

setupDom();
const { default: WorkspaceSwitcher } = await import('../../src/components/WorkspaceSwitcher.jsx');
after(() => teardownDom());

test('a workspace is either in use or put away', () => {
  assert.deepEqual(openWorkspaces(WS).map((w) => w.id), ['a', 'b']);
  assert.deepEqual(archivedWorkspaces(WS).map((w) => w.id), ['old']);
  assert.deepEqual(archivedWorkspaces([{ id: 'x', archived: true, deleted: true }]), []);
  assert.deepEqual(scopeWorkspaceIds({ all: true, activeId: 'a', workspaces: WS }), ['a', 'b']);
});

test('archiving the one you are in moves you to one in use', () => {
  assert.equal(nextActiveWorkspaceId(WS, 'old'), 'a');
  assert.equal(nextActiveWorkspaceId(WS, null), 'a', 'and a first visit does not open an archived one');
  assert.equal(nextActiveWorkspaceId(WS, 'b'), 'b');
  assert.equal(nextActiveWorkspaceId([WS[0]], 'old'), 'old', 'with nowhere else to go, it stays');
  assert.equal(isPutAway(WS, 'old'), true);
  assert.equal(isPutAway([WS[0]], 'old'), false);
  assert.equal(isPutAway([], 'old'), false, 'not loaded yet is not archived');
  assert.match(read('src', 'components', 'AppShell.jsx'), /if \(!routePutAway\) setActiveWorkspaceId\(route\.workspaceId\);/);
});

test('who may archive, and not the last one', () => {
  assert.equal(archiveBlockedReason(WS[1], { uid: 'me', workspaces: WS }), '');
  assert.match(archiveBlockedReason(WS[1], { uid: 'mia', workspaces: WS }), /owner or admin/);
  assert.match(archiveBlockedReason(WS[1], { uid: 'me', workspaces: [WS[0], WS[1]] }), /only active workspace/);
  assert.equal(archiveBlockedReason(WS[0], { uid: 'me', workspaces: [WS[0]] }), '', 'one can always come back');
});

test('the sidebar menu does not list an archived workspace', async () => {
  const { container } = await mount(React.createElement(WorkspaceSwitcher, {
    workspaces: WS, activeId: 'a', onSwitch() {}, onManage() {}, onAll() {},
  }));
  await React.act(async () => { container.querySelector('.ws-switcher-trigger').click(); });
  assert.match(text(container), /Personal/);
  assert.doesNotMatch(text(container), /Client pilot/);
});

test('the week and the assistant leave archived workspaces out; goals keep their numbers', () => {
  assert.match(read('src', 'hooks', 'useTasks.js'), /const wsKey = openWorkspaces\(workspaces\)/);
  assert.match(read('src', 'hooks', 'useAssistant.js'), /openWorkspaces\(joined\)/);
  assert.match(read('src', 'components', 'GoalsView.jsx'), /const \{ projects \} = useAllWorkspaceProjects\(\);/);
  assert.match(read('functions', 'dailyDigest.js'), /!archivedWs\.has\(task\?\.workspaceId\)/);
});

test('Settings has the Archived list and the editor has the tick box', () => {
  const settings = read('src', 'components', 'SettingsView.jsx');
  assert.match(settings, /\['archived', 'Archived', archived\.length\]/);
  assert.match(settings, /updateWorkspace\(w\.id, \{ archived: false \}\)/);
  assert.match(settings, /No archived workspaces\./);
  const editor = read('src', 'components', 'WorkspaceEditor.jsx');
  assert.match(editor, /Archive this workspace/);
  assert.match(editor, /moved \? \{ \.\.\.payload, archived \} : payload/, 'sent only when changed here');
  assert.match(editor, /undo: \(\) => updateWorkspace\(workspace\.id, \{ archived: !archived \}\)/);
});
