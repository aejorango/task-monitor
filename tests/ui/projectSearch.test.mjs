// The goal editor's "+ Add existing project" (on request):
//
//   1. Given a deliverable in the goal editor
//   2. When the user presses + Add existing project and types a keyword
//   3. Then only the projects that match are listed, and picking one adds it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { setupDom, teardownDom, mount, typeInto, muteConsoleError, text } from './dom.mjs';

const window = setupDom();
const { default: ProjectSearch } = await import('../../src/components/ProjectSearch.jsx');
const { searchProjects } = await import('../../src/services/projectPicker.js');

let quiet;
before(() => { quiet = muteConsoleError(); });
after(() => { quiet?.restore(); teardownDom(); });

const GROUPS = [
  ['BRIDGED Q3', [{ id: 'm', name: 'Marketplace' }, { id: 'p', name: 'Partner API' }]],
  ['Personal', [{ id: 'r', name: 'Résumé refresh' }]],
];
const names = (groups) => groups.flatMap(([, list]) => list.map((p) => p.name));

test('a keyword matches any part of the name, in any order, whatever the case or accents', () => {
  assert.deepEqual(names(searchProjects(GROUPS, 'API part')), ['Partner API']);
  assert.deepEqual(names(searchProjects(GROUPS, 'resume')), ['Résumé refresh']);
  assert.deepEqual(names(searchProjects(GROUPS, 'bridged market')), ['Marketplace'], 'the workspace counts too');
  assert.deepEqual(searchProjects(GROUPS, 'zzz'), []);
  assert.deepEqual(names(searchProjects(GROUPS, '  ')), ['Marketplace', 'Partner API', 'Résumé refresh']);
});

async function open(linked = []) {
  const picked = [];
  const view = await mount(React.createElement(ProjectSearch, { id: 's', groups: GROUPS, linked, onPick: (id) => picked.push(id) }));
  const c = view.container;
  const options = () => [...c.querySelectorAll('[role="option"]')];
  const press = (key) => act(async () => {
    c.querySelector('input').dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
  return { view, c, picked, options, press, input: c.querySelector('input') };
}

test('it opens on the search box with every project, and typing narrows it', async () => {
  const { view, c, picked, options, input } = await open();
  assert.equal(document.activeElement, input);
  assert.equal(options().length, 3);
  await typeInto(input, 'partner');
  assert.deepEqual(options().map(text), ['Partner API']);
  assert.doesNotMatch(text(c), /Personal/, 'a workspace with no match is not listed');
  await act(async () => { options()[0].click(); });
  assert.deepEqual(picked, ['p']);
  await typeInto(input, 'nothing like it');
  assert.match(text(c.querySelector('[role="status"]')), /No project matches “nothing like it”/);
  view.unmount();
});

test('the arrows and Enter pick, passing over one already added', async () => {
  const { view, c, picked, options, press, input } = await open(['p']);
  const added = options().find((o) => /Partner API/.test(text(o)));
  assert.equal(added.disabled, true);
  assert.match(text(added), /Added/);
  await press('ArrowDown');
  const active = c.querySelector('[aria-selected="true"]');
  assert.match(text(active), /Résumé refresh/);
  assert.equal(input.getAttribute('aria-activedescendant'), active.id);
  await press('Enter');
  assert.deepEqual(picked, ['r']);
  await typeInto(input, 'partner');
  await press('Enter');
  assert.deepEqual(picked, ['r'], 'an added project cannot be added twice');
  view.unmount();
});
