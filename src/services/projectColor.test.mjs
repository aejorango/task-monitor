import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextProjectColor, PROJECT_COLORS } from './projectColor.js';

test('an empty workspace gets the first colour', () => {
  assert.equal(nextProjectColor([]), PROJECT_COLORS[0]);
});

test('a new project takes a colour nobody uses yet', () => {
  const projects = [{ color: PROJECT_COLORS[0] }, { color: PROJECT_COLORS[1].toUpperCase() }];
  assert.equal(nextProjectColor(projects), PROJECT_COLORS[2]);
});

test('once every colour is taken, the least-used one comes round again', () => {
  const projects = PROJECT_COLORS.map((color) => ({ color })).concat([{ color: PROJECT_COLORS[0] }]);
  assert.equal(nextProjectColor(projects), PROJECT_COLORS[1]);
});

test('deleted projects and colours outside the palette do not count', () => {
  const projects = [{ color: PROJECT_COLORS[0], deleted: true }, { color: '#123456' }];
  assert.equal(nextProjectColor(projects), PROJECT_COLORS[0]);
});
