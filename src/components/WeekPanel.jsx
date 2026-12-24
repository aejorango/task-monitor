// src/components/WeekPanel.jsx — the Dashboard's week: seven day columns of
// the tasks assigned to you, from every workspace you are in.
//
// This was the My Week page (T-0131). Its tab was removed on request and the
// day columns moved onto the Overview, where the rest of "what is my day" is.
// The two rails beside the week (No date yet, Still open from before) did not
// come with it: the Overview's alerts already name what is overdue, and the
// Calendar is where an undated task is dragged onto a day.
//
// The bucketing is still `services/myWeek.js`, and what a drop writes is still
// `moveTaskToDay` in `services/workload.js`, reached through `useMyWeek` — so
// a drop means one thing in this app, and a test can drive it.

import { useState } from 'react';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor,
  useDraggable, useDroppable, useSensor, useSensors,
} from '@dnd-kit/core';
import { useAllWorkspaceProjects, useMyTasksAcrossWorkspaces } from '../hooks/useTasks';
import { useMyWeek } from '../hooks/useMyWeek';
import { useSettings } from '../hooks/useSettings';
import { todayLocal } from '../services/firebase';
import { weekTitle } from '../services/myWeek';
import { useToast } from './Toast';
import TaskEditor from './TaskEditor';
import InfoTip from './InfoTip';
import Icon from './Icon';

const PRIORITY_DOT = { high: 'var(--c-danger)', medium: 'var(--c-amber)', low: 'var(--c-emerald)' };

export default function WeekPanel() {
  const { tasks, loading, userId, workspaces } = useMyTasksAcrossWorkspaces();
  const { settings } = useSettings();
  const toast = useToast();
  const { projects } = useAllWorkspaceProjects(); // the week mixes workspaces, so the editor needs them all
  const [editing, setEditing] = useState(null);

  const { week, offset, goToWeek, dragging, onDragStart, onDragEnd, onDragCancel } =
    useMyWeek({ tasks, userId, workspaces, weekStart: settings.weekStart, toast });

  const sensors = useSensors(
    // A card is also a button — a drag has to travel before it counts as one,
    // or opening a task becomes impossible.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  return (
    <section className="dcard myweek" aria-label="My week">
      <div className="dcard-head myweek-head">
        <h2 className="dcard-title">My week</h2>
        <InfoTip label="About my week">
          <p>
            Tasks assigned to you, from every workspace you are in, on the day
            they are due. Drag a task onto another day to move its date.
          </p>
        </InfoTip>
        <span className="myweek-nav">
          <button
            className="cmd"
            onClick={() => goToWeek((o) => o - 1)}
            title="The week before this one"
            aria-label="The week before this one"
          >←</button>
          <span className="myweek-title">{weekTitle(week.week, todayLocal())}</span>
          <button
            className="cmd"
            onClick={() => goToWeek((o) => o + 1)}
            title="The week after this one"
            aria-label="The week after this one"
          >→</button>
          {offset !== 0 && (
            <button className="cmd" onClick={() => goToWeek(0)} aria-label="Back to this week" title="Back to this week">
              Today
            </button>
          )}
        </span>
      </div>

      {loading ? (
        <p className="db-empty">Loading your week…</p>
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          <div className="myweek-grid">
            {week.days.map((day) => (
              <DayColumn key={day.date} day={day} onOpen={setEditing} />
            ))}
          </div>
          <DragOverlay>
            {dragging && <TaskCard task={dragging} overlay />}
          </DragOverlay>
        </DndContext>
      )}

      {editing && <TaskEditor task={editing} projects={projects} onClose={() => setEditing(null)} />}
    </section>
  );
}

/* ── A day ─────────────────────────────────────────────────────────────── */

function DayColumn({ day, onOpen }) {
  const { setNodeRef, isOver } = useDroppable({ id: day.date });
  const { weekday, date } = day.label;
  return (
    <section
      ref={setNodeRef}
      className={[
        'myweek-day',
        day.isToday ? 'is-today' : '',
        day.isWeekend ? 'is-weekend' : '',
        isOver ? 'is-drop-target' : '',
      ].filter(Boolean).join(' ')}
      aria-label={`${weekday} ${date}${day.isToday ? ', today' : ''}, ${day.tasks.length} ${day.tasks.length === 1 ? 'task' : 'tasks'}`}
    >
      <header className="myweek-day-head">
        <span className="myweek-day-name">{weekday}</span>
        <span className="myweek-day-date">{date}</span>
        {day.tasks.length > 0 && (
          <span className="myweek-day-count">
            {day.done > 0 ? `${day.done}/${day.tasks.length}` : day.tasks.length}
          </span>
        )}
      </header>
      <div className="myweek-day-body">
        {day.tasks.length === 0
          ? <p className="myweek-day-empty" aria-hidden="true">—</p>
          : day.tasks.map((task) => <TaskCard key={task.id} task={task} onOpen={onOpen} />)}
      </div>
    </section>
  );
}

/* ── A card ────────────────────────────────────────────────────────────── */

function TaskCard({ task, onOpen, overlay = false }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: task.id, disabled: overlay,
  });
  const dragged = isDragging || overlay;

  return (
    <article
      ref={overlay ? undefined : setNodeRef}
      className={`myweek-card${dragged ? ' is-dragging' : ''}${task.status === 'done' ? ' is-done' : ''}`}
      {...(overlay ? {} : attributes)}
      {...(overlay ? {} : listeners)}
      // The card IS the drag handle and the button: an inner button small
      // enough to sit on a card this size makes it undraggable.
      onClick={() => { if (!overlay && !isDragging) onOpen?.(task); }}
    >
      <div className="myweek-card-top">
        <span
          className="myweek-card-dot"
          style={{ background: PRIORITY_DOT[task.priority] || PRIORITY_DOT.medium }}
          aria-hidden="true"
        />
        <span className="myweek-card-title">{task.title}</span>
      </div>
      <div className="myweek-card-meta">
        <span className="myweek-card-ws">
          <Icon name="projects" size={11} /> {task.workspaceName}
        </span>
        {task.status === 'done' && <span className="badge badge-soft-success">Done</span>}
      </div>
    </article>
  );
}
