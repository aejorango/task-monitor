// src/components/Board.jsx — Kanban with drag-and-drop: the four status
// columns across the whole width. They stay EMPTY until a project is picked
// in the toolbar's Project menu (beside the tabs); picking one fills them
// with every task of that project that the toolbar's filters let through.
//
// There was a column of projects down the left; it was removed on request,
// because the Project menu above already says the same thing — two pickers
// for one choice. It replaced the T-0148 bands, and `services/boardBands.js`
// went with them.

import { useState, useEffect, useCallback } from 'react';
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDroppable,
  useDraggable,
  DragOverlay,
} from '@dnd-kit/core';
import { useTasks, useProjects, useActivities, useAllActivities } from '../hooks/useTasks';
import { useViewWorkspace, useMemberProfiles } from '../hooks/useWorkspace';
import { useTimer } from '../hooks/useTimer';
import { auth } from '../services/firebase';
import { taskChips } from '../services/customFields';
import { dueChip } from '../services/dueChip';
import { useToast } from './Toast';
import { ageing, ageingDaysFor, columnState, warnOnDrop } from '../services/wipLimits';
import { PageActions, PageSubtitle } from './PageHeader';
import { AvatarStack } from './Avatar';
import { OPEN_TASK_EVENT } from '../services/openTask';
import { scopeTasks, scopeOf, blockedTaskIds, displayStatus } from '../services/boardScope';
import { pickerProjects } from '../services/projectPicker';
import { TASK_STATUSES } from '../services/taskStatus';
import {
  setTaskStatus,
  deleteActivity,
  todayLocal,
} from '../services/firebase';
import TaskForm from './TaskForm';
import TaskEditor from './TaskEditor';
import ActivityLogger from './ActivityLogger';
import ActivityEditor from './ActivityEditor';
import ExportButton from './ExportButton';
import { buildTaskListDocument } from '../services/taskExport';
import { useQuickCreate, newSeed } from '../hooks/useQuickCreate';
import { filterByTag, tagFilterState } from '../services/tagFilter';
import { useDialog } from './Dialog';

// The Board Explorer's four columns. Derived from TASK_STATUSES rather than
// listed again, so a status added to the model appears here and nowhere has
// to be remembered — the mistake NAV_TARGETS, VIEW_NAMES and BOTTOM_TABS all
// made in turn.
const COLUMN_LABEL = { todo: 'To Do', doing: 'In Progress', review: 'In Review', done: 'Done' };
const COLUMNS = TASK_STATUSES.map((id) => ({ id, label: COLUMN_LABEL[id] || id }));

export default function Board({ projectFilter, initialTagFilter, initialStatusFilter, route = {} }) {
  const toast = useToast();
  const { tasks, loading, userId } = useTasks();
  const { activities: allActivities } = useAllActivities();
  const { projects, byId: projectById } = useProjects();
  // The workspace in view — the active one, or all of them combined.
  const activeWorkspace = useViewWorkspace();
  const [editingTask, setEditingTask]   = useState(null);
  const [editingActivity, setEditingActivity] = useState(null);
  const [loggingTask, setLoggingTask]   = useState(null);
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [activeDrag, setActiveDrag]     = useState(null);
  const [tagFilter, setTagFilter] = useState(initialTagFilter || null);

  // Sync local tag filter when URL-level filter changes (e.g. saved view loaded)
  useEffect(() => { setTagFilter(initialTagFilter || null); }, [initialTagFilter]);

  // Open a task editor when the global search dispatches the event.
  // This makes search results feel responsive — clicking a result opens
  // the task instead of just navigating to the project filter.
  useEffect(() => {
    const onOpen = (e) => {
      const id = e.detail?.taskId;
      if (!id) return;
      const t = tasks.find((x) => x.id === id);
      if (t) setEditingTask(t);
    };
    window.addEventListener(OPEN_TASK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_TASK_EVENT, onOpen);
  }, [tasks]);

  // ⌘K → "New task": put the typed text into the quick-add box and focus it,
  // so the natural-language parsing the palette previewed actually happens.
  const [quickAddSeed, setQuickAddSeed] = useState(null);
  useQuickCreate('task', useCallback((text) => {
    setQuickAddSeed(newSeed(text));
  }, []));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  // The Board hub's filters — Status, Assigned to, Find item — are applied
  // through the one module that defines what those words mean, so the Kanban,
  // the Calendar and the Gantt cannot disagree about the count.
  const blockedIds = blockedTaskIds(allActivities);
  const scopedAll = scopeTasks(filterByTag(tasks, tagFilter), {
    scope: scopeOf(route), who: route.who, q: route.q, status: route.statusFilter, userId, blockedIds, today: todayLocal(),
  });
  const filtered = projectFilter === 'all'
    ? scopedAll
    : scopedAll.filter((t) => t.projectId === projectFilter);

  // Tags across the project-filtered tasks, so the subtitle can name an
  // applied one. Shared with the Gantt and the Activity Log, so a saved view
  // means the same thing wherever it points (BUG-018).
  const projectFiltered = projectFilter === 'all'
    ? tasks
    : tasks.filter((t) => t.projectId === projectFilter);
  const tagState = tagFilterState(projectFiltered, tagFilter);

  // Export exactly what the filters allow — the same filters, the same order.
  const buildTaskExport = () => buildTaskListDocument(filtered, {
    title: 'Task list',
    projectById,
    projects,
    memberProfiles: activeWorkspace?.memberProfiles || {},
    projectName: projectById[projectFilter]?.name || null,
    statusFilter: initialStatusFilter || 'all',
    tagFilter,
  });

  if (loading) return <p className="muted">Loading tasks…</p>;
  if (!userId) return <p className="muted">Signing you in…</p>;

  // The project picked is the route's project — the same one the toolbar's
  // Project menu sets — so the list, the menu and every other Board tab agree,
  // and a picked board is a link. Nothing picked: the columns stay empty.
  const selectedProject = projectFilter !== 'all' ? projectById[projectFilter] || null : null;
  const shown = selectedProject ? filtered : [];

  // Is there any project to pick? It decides what the blank board says.
  const anyProject = pickerProjects(projects, projectFilter).length > 0;

  const handleDragStart = (e) => {
    const task = shown.find((t) => t.id === e.active.id);
    setActiveDrag(task);
  };

  // Whose limits apply: the picked project's. A WIP limit belongs to a
  // project, and the columns only ever show one.
  const wipProject = selectedProject;

  const handleDragEnd = async (e) => {
    setActiveDrag(null);
    const taskId = e.active.id;
    const targetStatus = e.over?.id;
    if (!targetStatus) return;
    const task = shown.find((t) => t.id === taskId);
    if (!task) return;
    if (!COLUMNS.find((c) => c.id === targetStatus)) return;
    if (targetStatus === task.status) return;

    // The drop always happens. A hard block on a personal board is an
    // annoyance, not a discipline — so this warns and gets out of the way
    // (T-0138).
    const before = shown.filter((t) => t.status === targetStatus).length;
    const warning = warnOnDrop(wipProject, targetStatus, before, {
      columnLabel: COLUMNS.find((c) => c.id === targetStatus)?.label,
    });
    await setTaskStatus(task, targetStatus);
    if (warning) toast.info(warning);
  };

  // "23 items · 3 projects · 11 done" — what the board is showing, after every
  // filter. Counting `filtered` rather than `tasks` matters: a count that
  // ignores the filter describes a board nobody is looking at.
  const boardCounts = (() => {
    const done = filtered.filter((t) => t.status === 'done').length;
    const projectCount = new Set(filtered.map((t) => t.projectId).filter(Boolean)).size;
    const bits = [`${filtered.length} ${filtered.length === 1 ? 'item' : 'items'}`];
    if (projectCount) bits.push(`${projectCount} ${projectCount === 1 ? 'project' : 'projects'}`);
    if (done) bits.push(`${done} done`);
    return bits.join(' · ');
  })();

  return (
    <>
      {/* The subtitle counts what is on screen rather than explaining how to
          drag a card. The instruction was true of every board ever built, and
          it cost a line above the fold on every visit; the tour still teaches
          it to somebody who has never seen one (T-0143). */}
      <PageSubtitle>
        {tagState?.active && (
          <>
            Filtered to <strong>#{tagState.active}</strong> ·{' '}
            <button className="table-link" onClick={() => setTagFilter(null)}
              style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit' }}
            >show all</button> ·{' '}
          </>
        )}
        {boardCounts}
        {selectedProject
          ? <> · showing <strong>{selectedProject.name}</strong></>
          : <> · pick a project to see its tasks</>}
      </PageSubtitle>

      <PageActions>
        <ExportButton
          build={buildTaskExport}
          baseName={projectById[projectFilter]?.name
            ? `${projectById[projectFilter].name}-tasks`
            : 'tasks'}
          kind="table"
          label="Export"
          className="cmd"
          title="Save these tasks as a spreadsheet, PDF or CSV"
        />
      </PageActions>

      {/* The quick-add is no longer a strip standing open on every visit —
          the mockup draws no form on the board. It appears when something
          asks for it: ⌘K → New task (T-0148). */}
      {quickAddSeed && (
        <div className="bx-quickadd">
          <TaskForm projects={projects} projectFilter={projectFilter} seed={quickAddSeed} status="todo" />
          <button
            className="cmd"
            onClick={() => setQuickAddSeed(null)}
            title="Close the quick-add form"
          >Done</button>
        </div>
      )}

      <div className="kb">

        {/* The four statuses, empty until a project is picked. */}
        <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <section className="bcard kanban" aria-label="Tasks by status">
            <div className="kanban-head">
              <span className="bx-h">{selectedProject ? selectedProject.name : 'Board'}</span>
            </div>

            <div className="bx-board" data-tutorial="board-columns">
              <div className="bx-cols kb-cols" style={{ '--bx-n': COLUMNS.length }}>
                {COLUMNS.map((col) => (
                  <div key={col.id} className="kb-col">
                    <ColumnHead
                      column={col}
                      count={selectedProject ? shown.filter((t) => t.status === col.id).length : null}
                      project={wipProject}
                    />
                    <div className={`bx-col-bed c-${col.id}`}>
                      {selectedProject ? (
                        <DroppableArea id={col.id}>
                          {shown
                            .filter((t) => t.status === col.id)
                            .map((task) => (
                              <DraggableCard
                                key={task.id}
                                task={task}
                                project={projectById[task.projectId] || null}
                                expanded={expandedTaskId === task.id}
                                onToggleExpand={() => setExpandedTaskId(expandedTaskId === task.id ? null : task.id)}
                                onLog={() => setLoggingTask(task)}
                                onEdit={() => setEditingTask(task)}
                                onEditActivity={(a) => setEditingActivity(a)}
                                blockedIds={blockedIds}
                              />
                            ))}
                        </DroppableArea>
                      ) : (
                        // Blank on purpose: nothing is shown until somebody
                        // says which project they mean.
                        <div className="kb-lane is-blank" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {!selectedProject && (
                <p className="kb-pick">
                  {anyProject
                    ? 'Pick a project in the Project menu above to see its tasks.'
                    : 'Create a project to start a board.'}
                </p>
              )}
            </div>
          </section>

          <DragOverlay>
            {activeDrag ? <CardBody task={activeDrag} project={projectById[activeDrag.projectId]} dragging /> : null}
          </DragOverlay>
        </DndContext>
      </div>

      {loggingTask && (
        <ActivityLogger task={loggingTask} userId={userId} onClose={() => setLoggingTask(null)} />
      )}
      {editingTask && (
        <TaskEditor task={editingTask} projects={projects} onClose={() => setEditingTask(null)} />
      )}
      {editingActivity && (
        <ActivityEditor activity={editingActivity} onClose={() => setEditingActivity(null)} />
      )}
    </>
  );
}

// ─── Column head ──────────────────────────────────────────────────────────
//
// The Board Explorer's head is four things in a row: the dot, the name, a
// plain white count pill and — only where the project sets one — a WIP chip
// pushed to the far right. They used to be a single pill reading "4 / 3",
// which made the count and the policy the same number. With no project
// picked there is nothing to count, so there is no pill.

function ColumnHead({ column, count, project }) {
  const wip = columnState(project, column.id, count || 0);
  // The fill rail only appears where it can mean something: with a limit it
  // is how full the column is, and with none there is no denominator, so
  // drawing a bar would be inventing one.
  const fill = count != null && wip.limit ? Math.min(100, Math.round((wip.count / wip.limit) * 100)) : null;
  return (
    <div>
      <div className={`bx-col-head c-${column.id}`} style={{ background: `var(--c-col-${column.id})` }}>
        <span className="bx-col-dot" style={{ background: `var(--c-st-${column.id === 'todo' ? 'idle' : column.id === 'doing' ? 'doing' : column.id})` }} aria-hidden="true" />
        <span className="bx-col-name">{column.label}</span>
        {count != null && (
          <span className="bx-col-count" title={`${count} ${count === 1 ? 'item' : 'items'}`}>{count}</span>
        )}
        {count != null && wip.limit != null && (
          <span
            className={`bx-col-wip${wip.over ? ' over' : wip.at ? ' at' : ''}`}
            title={wip.title}
            aria-label={`${column.label}: ${wip.title}`}
          >WIP {wip.count}/{wip.limit}</span>
        )}
      </div>
      {fill != null && (
        <div className="bx-col-rule" aria-hidden="true">
          <span style={{
            width: `${fill}%`,
            background: wip.over ? 'var(--c-st-stuck)' : wip.at ? 'var(--c-st-doing)' : 'var(--c-st-done)',
          }} />
        </div>
      )}
    </div>
  );
}

// ─── Droppable area ───────────────────────────────────────────────────────

function DroppableArea({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const count = Array.isArray(children) ? children.filter(Boolean).length : (children ? 1 : 0);
  return (
    <div ref={setNodeRef} className={`kb-lane ${isOver ? 'drag-over' : ''}`}>
      {children}
      {count === 0 && <div className="bx-empty-lane">—</div>}
    </div>
  );
}


// ─── Draggable card ────────────────────────────────────────────────────────

function DraggableCard({ task, project, expanded, onToggleExpand, onLog, onEdit, onEditActivity, blockedIds }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} style={{ touchAction: 'none' }}>
      <CardBody
        task={task}
        project={project}
        expanded={expanded}
        onToggleExpand={onToggleExpand}
        onLog={onLog}
        onEdit={onEdit}
        onEditActivity={onEditActivity}
        blockedIds={blockedIds}
        dragging={isDragging}
      />
    </div>
  );
}

// ─── Card body ────────────────────────────────────────────────────────────
//
// Exported so a test can render a real card rather than a stand-in: what the
// card shows about dates is exactly the thing POL-013 was about (T-0123).

export function CardBody({ task, project, expanded, onToggleExpand, onLog, onEdit, onEditActivity, dragging, blockedIds }) {
  const today = todayLocal();
  const { running, state: timerState, start: startTimer } = useTimer();
  // The due date as the card shows it: "Due today", "Due Fri", "Due Oct 12",
  // "3d late" — the rule is in services/dueChip.js. It replaces the bare
  // "Overdue" badge, which said a task was late but never by how much, and it
  // is the only thing on the card that distinguished today from next month.
  const due = dueChip(task, today);
  const isOverdue = Boolean(due?.late);
  // How long this has been in progress. Only a task in Doing ages, and only one
  // that has sat there longer than the project allows earns a badge — a dot on
  // everything says nothing (T-0138).
  // Per-card, from the card's OWN project: threading a board-wide threshold
  // down would be wrong on a board showing several projects at once.
  const age = ageing(task, { today, days: ageingDaysFor(project) });
  const finishedEarly =
    task.status === 'done' && task.actual?.endDate && task.plan?.endDate &&
    task.actual.endDate < task.plan.endDate;
  const finishedLate =
    task.status === 'done' && task.actual?.endDate && task.plan?.endDate &&
    task.actual.endDate > task.plan.endDate;
  const subtaskCount = task.subtasks?.length || 0;
  const subtasksDone = task.subtasks?.filter((s) => s.done).length || 0;
  // The project's own fields — "Client: Acme" — so a field you filled in is
  // visible where the work is, not only inside the editor.
  const customChips = taskChips(task, project);
  const depsCount = task.dependsOn?.length || 0;
  const isRecurring = !!task.recurrence;
  const isTrackingThis = running && timerState?.taskId === task.id;
  const people = useAssignees(task.assignedTo || [], task.assignedToExternal || []);
  // What the card CALLS this task. Past its plan date it reads Stuck whatever
  // column it is in — see displayStatus in services/boardScope.js.
  const shownStatus = displayStatus(task, blockedIds, today);

  // The mockup's card is four rows and no more: title + priority dot; the
  // status chip and whatever is wrong with it; a footer ruled off above it
  // with the owner's face, the due date and whose it is; and a 5px progress
  // bar. Tags were removed from every surface in T-0148 — `?tag=` still
  // filters, and the subtitle still names an applied tag, but the chips no
  // longer spend a row of the card on something the filter already says.
  const prioClass = task.priority === 'high' ? 'p-high' : task.priority === 'low' ? 'p-low' : 'p-med';

  return (
    <div className={`bx-kc ${dragging ? 'dragging' : ''} ${task.status === 'done' ? 'is-done' : ''}`}>
      <div className="bx-kc-top">
        <span className="bx-kc-title">{task.title}</span>
        <span
          className={`bx-kc-prio ${prioClass}`}
          title={`Priority: ${task.priority || 'medium'}`}
          aria-label={`Priority: ${task.priority || 'medium'}`}
        />
      </div>

      {/* Row two: where the work is, then what is wrong with it. The status
          chip is always there; every flag beside it appears only when it has
          something to say. */}
      <div className="bx-kc-chips">
        <span
          className={`bx-st st-${shownStatus.id}`}
          title={shownStatus.stuck ? 'In progress or waiting, and past its plan date' : undefined}
        >{shownStatus.label}</span>
        {age.stale && (
          <span className="bx-flag f-red card-ageing" title={age.title}>{age.days}d idle</span>
        )}
        {finishedEarly && <span className="bx-flag f-green">Done early</span>}
        {finishedLate  && <span className="bx-flag f-amber">Done late</span>}
        {depsCount > 0 && (
          <span className="bx-flag f-navy" title={`${depsCount} dependenc${depsCount === 1 ? 'y' : 'ies'}`}>
            🔗 {depsCount}
          </span>
        )}
        {task.links?.length > 0 && (
          <span className="bx-flag f-navy" title={`${task.links.length} related task${task.links.length === 1 ? '' : 's'}`}>
            ↔ {task.links.length}
          </span>
        )}
        {isRecurring && (
          <span className="bx-flag f-navy" title={`Recurring: ${task.recurrence.rule}`}>🔁 {task.recurrence.rule}</span>
        )}
        {isTrackingThis && <span className="bx-flag f-green" title="Timer running">⏱ tracking</span>}
        {/* The project's own fields keep their chips — they are facts about
            this task that live nowhere else on the board. */}
        {customChips.slice(0, 2).map((chip) => (
          <span key={chip.id} className="field-chip" title={`${chip.label}: ${chip.text}`}>
            <span className="field-chip-label">{chip.label}</span>
            <span className="field-chip-value">{chip.text}</span>
          </span>
        ))}
        {customChips.length > 2 && <span className="bx-flag f-navy">+{customChips.length - 2}</span>}
      </div>

      {/* The footer: who has it, when it is due, and whose it is — a tick
          when it is finished. The due date is the one place a late card says
          so in words. */}
      <div className="bx-kc-foot">
        <AvatarStack people={people} size={22} max={2} />
        {due && (
          <span className={`bx-kc-due${due.late ? ' late' : ''}`} title={due.title}>{due.text}</span>
        )}
        <span className="bx-kc-meta">
          {task.status === 'done'
            ? <span className="tc-tick" title="Finished">✓</span>
            : people[0]?.name || (subtaskCount > 0 ? `${subtasksDone}/${subtaskCount}` : 'Unassigned')}
        </span>
      </div>

      {/* The 5px bar the mockup ends every in-flight card with — in one
          neutral colour, not the project's (on request) — drawn only when there is progress to draw,
          because a 0% bar on every card is furniture. */}
      {task.status !== 'done' && (task.progress || 0) > 0 && (
        <div className="bx-kc-prog" aria-hidden="true">
          <span style={{ width: `${Math.min(100, task.progress)}%`, background: 'var(--c-accent)' }} />
        </div>
      )}

      {/* The mockup draws no controls; the app has four that have nowhere
          else to live, so they keep their own row rather than crowding the
          footer. A hover-only row would be unreachable on a touch device. */}
      <div className="task-card-actions">
        {!isTrackingThis && (
          <button
            className="btn btn-sm btn-ghost"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); startTimer(task); }}
            title="Start time tracking on this task"
            aria-label={`Start timer on ${task.title}`}
          >▶</button>
        )}
        <button
          className="btn btn-sm btn-ghost"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onLog && onLog(); }}
          aria-label={`Log activity on ${task.title}`}
          title="Record time or a note against this task"
        >+ Log</button>
        <button
          className="btn btn-sm btn-ghost"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onToggleExpand && onToggleExpand(); }}
          aria-expanded={!!expanded}
          aria-label={expanded
            ? `Hide activity history for ${task.title}`
            : `Show activity history for ${task.title}${task.activityCount ? ` (${task.activityCount} entries)` : ''}`}
          title={expanded ? 'Hide what has been logged against this task' : 'Show what has been logged against this task'}
        >
          {expanded ? 'Hide history' : `History${task.activityCount ? ` · ${task.activityCount}` : ''}`}
        </button>
        <button
          className="btn btn-sm btn-ghost"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onEdit && onEdit(); }}
        >Edit</button>
      </div>

      {expanded && <ActivityListInline taskId={task.id} workspaceId={task.workspaceId} onEditActivity={onEditActivity} />}
    </div>
  );
}

function ActivityListInline({ taskId, workspaceId, onEditActivity }) {
  const ask = useDialog();
  const { activities, loading } = useActivities(taskId, workspaceId);
  if (loading) return <p className="muted small">Loading log…</p>;
  if (activities.length === 0)
    return <p className="muted small" style={{ marginTop: 8 }}>No activity logged yet.</p>;
  return (
    <ul className="activity-list" style={{ listStyle: 'none', paddingLeft: 0 }}>
      {activities.map((a) => (
        <li key={a.id} className="activity-item">
          <div className="activity-item-head">
            <strong className="mono small">{a.date}</strong>
            <span className="muted small">{a.hoursSpent || 0}h</span>
            {a.completionStatus && (
              <span className={`badge badge-soft-${
                a.completionStatus === 'completed' ? 'success' :
                a.completionStatus === 'blocked'   ? 'danger'  :
                a.completionStatus === 'in-progress' ? 'info'  : 'muted'
              }`}>{a.completionStatus}</span>
            )}
            <button
              className="link-danger"
              title="Edit entry"
              style={{ color: 'var(--c-text-3)', marginLeft: 'auto' }}
              onClick={() => onEditActivity && onEditActivity(a)} aria-label="Edit entry">✎</button>
            <button
              className="link-danger"
              title="Delete entry"
              onClick={async () => { if (await ask.confirm({ title: 'Delete this log entry?', confirmLabel: 'Delete', danger: true })) deleteActivity(a); }}
            >✕</button>
          </div>
          {a.comment && <p className="activity-comment">{a.comment}</p>}
          {a.bottleneckRemarks && (
            <p className="activity-comment" style={{ color: 'var(--c-warn)', marginTop: 4 }}>
              ⚠ {a.bottleneckRemarks}
            </p>
          )}
          {a.requestedBy && (
            <p className="muted small" style={{ marginTop: 4 }}>
              Requested by: {a.requestedBy}
            </p>
          )}
          {a.attachments?.length > 0 && (
            <ul className="attachments">
              {a.attachments.map((att, i) => (
                <li key={i}>
                  <a href={att.url} target="_blank" rel="noreferrer">📎 {att.name || att.url}</a>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

// Inline assignee badges for the task card. Shows up to two readable names
// (system users' displayNames via memberProfiles, plus external freeform
// names), then collapses the rest into a "+N" pill.
// Who has this card, as the Board Explorer draws them: a coloured circle with
// an initial, and the name once in the footer's right-hand slot. Not a
// "👤 Diana" pill — the mockup's card has room for four facts and a pill
// spends the whole row on one of them.
//
// A hook rather than a component because the footer needs the NAMES too, at
// the other end of the row: one lookup, two places.
function useAssignees(assignedTo = [], assignedToExternal = []) {
  // Every workspace's names: a card from another workspace (All workspaces,
  // a shared project) must still show its owner's name, not a uid.
  const memberProfiles = useMemberProfiles();
  const me = auth.currentUser;

  const labelFor = (uid) => {
    const p = memberProfiles[uid];
    if (p?.displayName) return p.displayName;
    if (p?.email) return p.email;
    if (uid === me?.uid) return me.displayName || me.email || `${uid.slice(0, 6)}…`;
    return `${uid.slice(0, 6)}…`;
  };

  return [
    ...assignedTo.map((uid) => ({
      id: uid, name: labelFor(uid), photo: memberProfiles[uid]?.photoURL || null,
    })),
    // Somebody who is not in the system still gets a face; it is just not
    // linked to an account, so the title says so rather than implying one.
    ...assignedToExternal.map((name) => ({
      id: `ext:${name}`, name, photo: null, external: true,
    })),
  ];
}
