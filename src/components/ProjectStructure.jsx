// src/components/ProjectStructure.jsx — the Structure panel on the project
// editor's Overview, as a work breakdown (on request): workspace › project ›
// phase › task. Each task shows how far it has got and the hours logged on it;
// + Add task puts one in, and dragging a row onto a phase moves it there.
//
// It writes nothing itself. The editor owns the saves; what a drop MEANS is
// services/projectStructure.js.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor,
  useDraggable, useDroppable, useSensor, useSensors,
} from '@dnd-kit/core';
import InfoTip from './InfoTip';
import { fmtDay } from './ActivityTimeline';
import { NO_PHASE, hoursLabel, structureGroups } from '../services/projectStructure';

export default function ProjectStructure({
  isNew, workspaceName, projectName, health, phases, phaseStats,
  onAddPhase, onRenamePhase, onMovePhase, onRemovePhase,
  onAddTask, onMoveTask, onOpenTask, canMove = () => true,
  // True while a drag or the add box is using Escape for itself, so the editor
  // around it does not take that key to mean "close".
  onBusyChange,
}) {
  const [dragging, setDragging] = useState(null);
  const [adding, setAdding] = useState(null);        // the group id being added to
  const busy = !!dragging || adding !== null;
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

  const groups = structureGroups(phases, health.tasks);
  const loose = groups.at(-1);
  // Tasks in no phase are listed when there are any, and offered as a place to
  // drop while something is being dragged out of a phase.
  const showLoose = loose.rows.length > 0 || adding === NO_PHASE || (!!dragging && phases.length > 0);

  const sensors = useSensors(
    // A row is also a button: a drag has to travel before it counts as one.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );
  const rowOf = (id) => groups.flatMap((g) => g.rows).find((r) => r.task.id === id) || null;

  const addBox = (id) => adding === id && (
    <AddTaskRow onAdd={(title) => onAddTask(title, id === NO_PHASE ? null : id)} onClose={() => setAdding(null)} />
  );
  const taskRows = (group) => group.rows.map((r) => (
    <TaskRow key={r.task.id} row={r} onOpen={onOpenTask} disabled={!canMove(r.task)} />
  ));

  return (
    <section className="pe-card">
      <h4 className="pe-sect">
        Structure
        {!isNew && (
          <InfoTip label="About the structure">
            <p>Drag a task onto a phase to move it there. Click a task to open it.</p>
            <p>
              A task&rsquo;s bar is how far it has got; the hours are what has been logged on it.
              A phase&rsquo;s and the project&rsquo;s bars are the share of their tasks that are done.
            </p>
            <p>Moving or adding a task saves at once. Phase names and order save with the project.</p>
          </InfoTip>
        )}
      </h4>

      <div className="pe-tree-row">
        <span className="pe-kind pe-kind-ws">WS</span>
        <div className="pe-tree-body">
          <div className="pe-tree-name">{workspaceName}</div>
        </div>
      </div>

      <div className="pe-tree-row pe-tree-proj pe-tree-current">
        <span className="pe-kind pe-kind-proj">PROJ</span>
        <div className="pe-tree-body">
          <div className="pe-tree-name">{projectName}</div>
          <div className="pe-tree-meta">
            this project · {health.total} task{health.total === 1 ? '' : 's'}
            {health.start && ` · ${fmtDay(health.start)} – ${fmtDay(health.end)}`}
          </div>
        </div>
        <div className="pe-bar"><span style={{ width: `${health.completePct}%` }} /></div>
        <span className="pe-pct">{health.completePct}%</span>
      </div>

      <DndContext
        sensors={sensors}
        onDragStart={({ active }) => setDragging(rowOf(active.id))}
        onDragCancel={() => setDragging(null)}
        onDragEnd={({ active, over }) => {
          setDragging(null);
          const row = rowOf(active.id);
          if (row && over) onMoveTask(row.task, over.id);
        }}
      >
        {phases.map((p, i) => {
          const st = phaseStats(p.id);
          return (
            <PhaseGroup key={p.id} id={p.id} label={p.name || 'Phase'}>
              <div className="pe-tree-row pe-tree-phase">
                <span className="pe-kind pe-kind-phase">PHASE</span>
                <div className="pe-tree-body">
                  <input
                    className="pe-phase-input"
                    value={p.name}
                    onChange={(e) => onRenamePhase(p.id, e.target.value)}
                    placeholder="Phase name"
                    aria-label={`Phase ${i + 1} name`}
                  />
                  <div className="pe-tree-meta">
                    {st.total} task{st.total === 1 ? '' : 's'} · {st.done} done
                    {st.overdue > 0 && ` · ${st.overdue} overdue`}
                  </div>
                </div>
                <div className="pe-bar">
                  <span style={{
                    width: `${st.total ? Math.max(st.pct, 2) : 0}%`,
                    background: st.overdue ? 'var(--c-danger)' : st.pct === 100 ? 'var(--c-emerald)' : 'var(--c-accent)',
                  }} />
                </div>
                <span className="pe-pct">{st.total ? `${st.pct}%` : '—'}</span>
                <div className="pe-phase-ctl">
                  {!isNew && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAdding(p.id)}
                      title="Add a task to this phase" aria-label={`Add a task to ${p.name || 'this phase'}`}>+</button>
                  )}
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => onMovePhase(i, -1)} disabled={i === 0} title="Move up" aria-label="Move up">↑</button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => onMovePhase(i, 1)} disabled={i === phases.length - 1} title="Move down" aria-label="Move down">↓</button>
                  {/* No "you must keep one" any more: a project with no
                      phases is a legal project — that is what a new one
                      starts as — so the last phase can go the same way
                      the others do. Its tasks move to "No phase" below. */}
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => onRemovePhase(p.id)} title="Remove phase" aria-label="Remove phase">✕</button>
                </div>
              </div>
              {taskRows(groups[i])}
              {addBox(p.id)}
            </PhaseGroup>
          );
        })}

        {phases.length === 0 && (
          <div className="pe-tree-row pe-tree-phase pe-tree-nophase">
            <span className="pe-kind pe-kind-phase">PHASE</span>
            <div className="pe-tree-body">
              <div className="pe-tree-name muted">No phases yet</div>
            </div>
          </div>
        )}

        {showLoose && (
          <PhaseGroup id={NO_PHASE} label="No phase">
            <div className="pe-tree-phase pe-loose-head">No phase</div>
            {taskRows(loose)}
            {addBox(NO_PHASE)}
          </PhaseGroup>
        )}

        {/* On the body: the editor's panel clips and blurs, and a fixed layer
            inside it would be drawn against the panel, not the pointer. */}
        {createPortal(
          <DragOverlay zIndex={1000} dropAnimation={null}>
            {dragging && <div className="pe-task is-overlay"><TaskFace row={dragging} /></div>}
          </DragOverlay>,
          document.body,
        )}
      </DndContext>

      <div className="pe-struct-add">
        {!isNew && (
          <button type="button" className="btn btn-sm" onClick={() => setAdding(NO_PHASE)}>+ Add task</button>
        )}
        <button type="button" className="btn btn-sm" onClick={onAddPhase}>+ Add phase</button>
        {isNew && <span className="pe-tree-meta">Create the project first, then add its tasks here.</span>}
      </div>
    </section>
  );
}

/** A phase and everything in it: the whole block takes a drop, not just its head. */
function PhaseGroup({ id, label, children }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} role="group" aria-label={label} className={`pe-group${isOver ? ' is-over' : ''}`}>
      {children}
    </div>
  );
}

function TaskRow({ row, onOpen, disabled }) {
  const { task } = row;
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging } = useDraggable({ id: task.id, disabled });
  return (
    // A mouse can take the row anywhere. The keyboard and touch use the grip,
    // so Enter still opens the task and a finger still scrolls the list.
    <div ref={setNodeRef} className={`pe-task${isDragging ? ' is-dragging' : ''}`} onPointerDown={disabled ? undefined : listeners?.onPointerDown}>
      {!disabled && (
        <button type="button" ref={setActivatorNodeRef} className="pe-task-grip" {...attributes}
          onKeyDown={listeners?.onKeyDown}
          aria-label={`Move ${task.title} to another phase`} title="Drag to another phase">⠿</button>
      )}
      <button type="button" className="pe-task-open" onClick={() => onOpen(task)} title={`Open ${task.title}`}>
        <TaskFace row={row} />
      </button>
    </div>
  );
}

function TaskFace({ row: { task, code, pct, hours } }) {
  return (
    <>
      <span className="pe-task-code">{code}</span>
      <span className="pe-task-title">{task.title || 'Untitled task'}</span>
      <span className="pe-bar" role="img" aria-label={`${pct}% complete`}>
        <span style={{ width: `${pct}%`, background: pct === 100 ? 'var(--c-emerald)' : 'var(--c-accent)' }} />
      </span>
      <span className="pe-pct" aria-hidden="true">{pct}%</span>
      <span className="pe-task-hours" title="Hours logged on this task">{hoursLabel(hours)}</span>
    </>
  );
}

/** One line: type a title, Enter adds it and stays for the next, Escape ends. */
function AddTaskRow({ onAdd, onClose }) {
  const [title, setTitle] = useState('');
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); }, []);

  const add = async () => {
    const text = title.trim();
    if (!text) return;
    setTitle('');
    input.current?.focus();
    // A refused save gives the words back, unless the next one is being typed.
    if (await onAdd(text) === false) setTitle((now) => now || text);
  };

  return (
    <div className="pe-task-add">
      <input
        ref={input}
        className="input input-sm"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); add(); }
          if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
        }}
        placeholder="Task name"
        aria-label="New task name"
      />
      <button type="button" className="btn btn-sm" onClick={add} disabled={!title.trim()}>Add</button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>Close</button>
    </div>
  );
}
