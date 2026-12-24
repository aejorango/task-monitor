// src/services/projectStructure.js — a project as a work breakdown, inside the
// project editor's Overview: its phases, the tasks in each, and what dragging
// a task onto a phase writes.
//
// Pure: no Firebase. The panel is components/ProjectStructure.jsx.

import { rollup } from './taskTree.js';

/** The droppable id of the group for tasks in no phase. Never stored. */
export const NO_PHASE = '__none__';

const startOf = (t) => t.plan?.startDate || t.actual?.startDate || t.plan?.endDate || '9999';

/**
 * The phases in their own order, each with its tasks, then the tasks in no
 * phase. A task whose phase no longer exists counts as having none, the way
 * the WBS page reads it, so removing a phase never hides its work.
 *
 * Tasks sort by when they start, then by title, and are numbered like the
 * WBS: phase 1's second task is 1.2.
 */
export function structureGroups(phases = [], tasks = []) {
  const known = new Set(phases.map((p) => p.id));
  const by = new Map([...phases.map((p) => [p.id, []]), [NO_PHASE, []]]);
  tasks.forEach((t) => by.get(known.has(t.phaseId) ? t.phaseId : NO_PHASE).push(t));
  return [...phases, null].map((phase, i) => {
    const id = phase?.id || NO_PHASE;
    const rows = by.get(id)
      .sort((a, b) => startOf(a).localeCompare(startOf(b)) || String(a.title || '').localeCompare(String(b.title || '')))
      .map((task, n) => ({ task, code: `${i + 1}.${n + 1}`, ...taskFigures(task, tasks) }));
    return { id, phase, rows };
  });
}

/**
 * The two numbers on a task's row. `pct` is the task editor's own figure
 * (done is 100, a checklist counts its ticks, else the stated progress), so
 * opening the task never shows a different one. `hours` is the task's own
 * counter; a promoted child has its own row and its own hours.
 */
export function taskFigures(task, tasks = []) {
  const raw = Number(rollup(task, tasks).progress) || 0;
  return {
    pct: Math.min(100, Math.max(0, Math.round(raw))),
    hours: Number(task?.totalHoursLogged) || 0,
  };
}

/** "3h", "1.5h", "0h". */
export const hoursLabel = (h) => `${Math.round((Number(h) || 0) * 10) / 10}h`;

/** What dropping `task` on a group writes, or null when nothing changes. */
export function phaseMove(task, groupId, phases = []) {
  if (!task || !groupId) return null;
  const known = (id) => phases.some((p) => p.id === id);
  if (groupId !== NO_PHASE && !known(groupId)) return null;
  const next = groupId === NO_PHASE ? null : groupId;
  const current = known(task.phaseId) ? task.phaseId : null;
  return next === current ? null : { phaseId: next };
}

/**
 * The phases to write so that `phaseId` exists on the project, or null when it
 * already does. A phase typed in the editor is not saved until Save changes,
 * and a task must not be put in a phase the project does not have. Only that
 * phase is added: every other unsaved edit still waits for Save.
 */
export function phasesWith(phaseId, saved = [], edited = []) {
  if (!phaseId || saved.some((p) => p.id === phaseId)) return null;
  const phase = edited.find((p) => p.id === phaseId);
  return phase ? [...saved, { ...phase, order: saved.length }] : null;
}
