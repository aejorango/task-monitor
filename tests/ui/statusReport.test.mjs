// T-0063 / NEW-010 — the status report a manager asks for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const dash = fs.readFileSync(path.join(root, 'src', 'components', 'DashboardView.jsx'), 'utf8');

// The Dashboard's Report button was removed on request (it carries no
// commands now). The status report is not lost: Reports → Library builds it
// from the same digest.
const library = fs.readFileSync(path.join(root, 'src', 'components', 'LibraryView.jsx'), 'utf8');

test('the status report lives in Reports → Library, not on the Dashboard', () => {
  assert.doesNotMatch(dash, /<ExportButton/);
  assert.doesNotMatch(dash, /<PageActions>/);
  assert.match(library, /buildStatusReport\(/);
  assert.match(library, /statusReportFileBase\(/);
});

test('the report offers the document formats, PDF among them', async () => {
  const { formatsFor } = await import('../../src/services/exporters.js');
  const values = formatsFor('document').map((f) => f.value);
  assert.ok(values.includes('pdf'));
  assert.ok(values.includes('docx'));
});
