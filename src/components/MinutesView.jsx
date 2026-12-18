// src/components/MinutesView.jsx — meeting minutes. A list of meeting records,
// each with attendees, notes, decisions and trackable action items. Create /
// edit / delete via a modal.

import { useState, useMemo, useCallback } from 'react';
import { useMinutes, useProjects, useAuth, useTasks } from '../hooks/useTasks';
import { useActiveWorkspaceId, useWorkspaces } from '../hooks/useWorkspace';
import {
  addMinute, updateMinute, softDeleteMinute, addTask, softDeleteTask, uid, todayLocal,
  restoreDeleted,
} from '../services/firebase';
import Icon from './Icon';
import TaskEditor from './TaskEditor';
import { friendlyError } from '../services/access';
import ExportButton from './ExportButton';
import { buildMinutesDocument, minutesFileBase } from '../services/minutesExport';
import { toMarkdown } from '../services/exporters';
import { useToast } from './Toast';
import { useQuickCreate, newSeed, useSeededField } from '../hooks/useQuickCreate';
import { useDialog } from './Dialog';
import { useModalDialog } from '../hooks/useModalDialog';
import { PageActions, PageSubtitle } from './PageHeader';

function PriorityIcon() {
  // Clean monochrome flag/pin — inherits currentColor.
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 22V4" />
      <path d="M4 4h12l-2.5 4L16 12H4" />
    </svg>
  );
}

function fmtDate(s) {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  if (!y) return s;
  return new Date(y, m - 1, d).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

// An action item's due date as the mockup prints it: "Jul 19", month first,
// the same order as every other date chip in the app.
function fmtDue(s) {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  if (!y) return s;
  return new Date(y, m - 1, d).toLocaleDateString('en', { month: 'short', day: 'numeric' });
}

// One labelled column of the expanded card. An empty field keeps its column
// (a dash) so Attendees · Notes · Decisions stay lined up card to card.
function MinuteSection({ label, text, pre }) {
  return (
    <div className="minute-section">
      <div className="minute-section-label">{label}</div>
      {text?.trim()
        ? <div className={`minute-section-text${pre ? ' pre' : ''}`}>{text}</div>
        : <div className="minute-section-text minute-section-empty">—</div>}
    </div>
  );
}

const emptyMinute = () => ({
  title: '',
  date: todayLocal(),
  attendees: '',
  location: '',
  projectId: '',
  notes: '',
  decisions: '',
  actionItems: [{ id: uid(), text: '', owner: '', due: '', done: false }],
  bossName: '',
  bossMentions: [{ id: uid(), text: '' }],
  bossPushbacks: [{ id: uid(), text: '' }],
});

export default function MinutesView({ projectFilter = 'all' }) {
  const { minutes, loading } = useMinutes();
  const { projects, byId: projectById } = useProjects();
  const { tasks } = useTasks();
  const { userId } = useAuth();
  const { workspaces } = useWorkspaces();
  const activeWsId = useActiveWorkspaceId();
  const workspace = workspaces.find((w) => w.id === activeWsId);
  const [editing, setEditing] = useState(null); // minute object or 'new'

  // ⌘K → "New minute": open the editor with what they typed.
  // ⌘K → "new minutes Weekly stand-up" opens the editor with that title in it.
  const [titleSeed, setTitleSeed] = useState(null);
  useQuickCreate('minute', useCallback((text) => {
    setTitleSeed(text ? newSeed(text) : null);
    setEditing('new');
  }, []));

  const tasksById = useMemo(() => {
    const m = {};
    tasks.forEach((t) => { m[t.id] = t; });
    return m;
  }, [tasks]);

  // Left-panel selection — seeded from the topbar project filter, then driven
  // by the project list. '__all__' | '__none__' | <projectId>.
  const [selectedId, setSelectedId] = useState(projectFilter !== 'all' ? projectFilter : '__all__');

  const countByProject = useMemo(() => {
    const m = {};
    minutes.forEach((x) => { const k = x.projectId || '__none__'; m[k] = (m[k] || 0) + 1; });
    return m;
  }, [minutes]);
  const hasNoProject = (countByProject['__none__'] || 0) > 0;

  // Group projects by segment
  const projectsBySegment = useMemo(() => {
    const grouped = {};

    // First, add all workspace-defined segments (even if empty)
    const wsSegments = workspace?.segments || [];
    wsSegments.forEach((seg) => {
      grouped[seg.name] = [];
    });

    // Add Uncategorized if not present
    if (!grouped['Uncategorized']) {
      grouped['Uncategorized'] = [];
    }

    // Now add projects to their segments
    projects.forEach((p) => {
      const seg = p.segment || 'Uncategorized';
      if (!grouped[seg]) grouped[seg] = [];
      grouped[seg].push(p);
    });

    // Sort segments: Uncategorized last, others alphabetically
    const keys = Object.keys(grouped).sort((a, b) => {
      if (a === 'Uncategorized') return 1;
      if (b === 'Uncategorized') return -1;
      return a.localeCompare(b);
    });
    const sorted = {};
    keys.forEach((k) => { sorted[k] = grouped[k]; });
    return sorted;
  }, [projects, workspace?.segments]);

  const visibleMinutes =
    selectedId === '__all__'  ? minutes
    : selectedId === '__none__' ? minutes.filter((m) => !m.projectId)
    : minutes.filter((m) => m.projectId === selectedId);

  return (
    <>
      <PageSubtitle>Attendees, notes, decisions and action items</PageSubtitle>
      <PageActions>
<button className="cmd cmd-primary" onClick={() => setEditing('new')} aria-label="New minutes" title="New minutes">
          <span className="cmd-icon">+</span>New
        </button>
      </PageActions>

      <div className="minutes-layout">
        {/* Project panel */}
        <aside className="minutes-nav">
          <div className="minutes-nav-label">Projects</div>
          <button
            className={`minutes-nav-link ${selectedId === '__all__' ? 'active' : ''}`}
            onClick={() => setSelectedId('__all__')}
          >
            <span className="minutes-nav-name">All projects</span>
            <span className="minutes-nav-count">{minutes.length}</span>
          </button>
          {Object.entries(projectsBySegment).map(([segmentName, segmentProjects]) => (
            segmentProjects.length > 0 && (
              <div key={segmentName} className="minutes-nav-segment">
                <div className="minutes-nav-segment-title">{segmentName}</div>
                {segmentProjects.map((p) => (
                  <button
                    key={p.id}
                    className={`minutes-nav-link ${selectedId === p.id ? 'active' : ''}`}
                    onClick={() => setSelectedId(p.id)}
                  >
                    <span className="proj-dot" style={{ background: p.color }} />
                    <span className="minutes-nav-name">{p.name}</span>
                    {countByProject[p.id] ? <span className="minutes-nav-count">{countByProject[p.id]}</span> : null}
                  </button>
                ))}
              </div>
            )
          ))}
          {hasNoProject && (
            <button
              className={`minutes-nav-link ${selectedId === '__none__' ? 'active' : ''}`}
              onClick={() => setSelectedId('__none__')}
            >
              <span className="minutes-nav-name muted">No project</span>
              <span className="minutes-nav-count">{countByProject['__none__']}</span>
            </button>
          )}
        </aside>

        {/* Minutes for the selected project */}
        <div className="minutes-content">
          {loading ? (
            <p className="muted">Loading minutes…</p>
          ) : visibleMinutes.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">📝</div>
              {minutes.length === 0 ? (
                <>
                  <p>No meeting minutes yet.</p>
                  <p className="small">Click <strong>New</strong> to record your first meeting.</p>
                </>
              ) : (
                <>
                  <p>No minutes for this project.</p>
                  <p className="small">Pick <strong>All projects</strong> on the left, or add minutes for this project.</p>
                </>
              )}
            </div>
          ) : (
            <div className="minutes-list">
              {visibleMinutes.map((m) => (
                <MinuteCard
                  key={m.id}
                  minute={m}
                  project={projectById[m.projectId]}
                  tasksById={tasksById}
                  projects={projects}
                  userId={userId}
                  onEdit={() => setEditing(m)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Clicking a task opens the EDITOR, not the read-only activity list.
          One click, one destination — the activity log is that editor's
          Activity tab now, so the list is not lost, it just stopped being
          a second modal in front of the thing you actually wanted. */}
      {editing && (
        <MinuteEditor
          minute={editing === 'new' ? null : editing}
          defaultProjectId={selectedId !== '__all__' && selectedId !== '__none__' ? selectedId : ''}
          projects={projects}
          titleSeed={editing === 'new' ? titleSeed : null}
          onClose={() => { setEditing(null); setTitleSeed(null); }}
        />
      )}
    </>
  );
}

function MinuteCard({ minute, project, tasksById = {}, projects = [], userId, onEdit }) {
  const toast = useToast();
  const ask = useDialog();
  const [copied, setCopied] = useState(false);

  // Paste-ready text for Slack, email or a doc — the same document the export
  // produces, rendered as Markdown.
  const copyMarkdown = async (e) => {
    e.stopPropagation();
    try {
      const md = toMarkdown(buildMinutesDocument(minute, { projectName: project?.name }));
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      console.error(err);
      toast.error(friendlyError(err, 'Could not copy. Use Export instead.'));
    }
  };

  // Print just this card: the print stylesheet hides everything else on the
  // page, so the paper (or the PDF the print dialog makes) is only the minutes.
  const printMinute = (e) => {
    e.stopPropagation();
    document.body.classList.add('printing-minute');
    const card = e.currentTarget.closest('.minute-card');
    card?.classList.add('print-target');
    const cleanup = () => {
      document.body.classList.remove('printing-minute');
      card?.classList.remove('print-target');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    // Safari does not always fire afterprint.
    setTimeout(cleanup, 2000);
  };

  const workspaceId = useActiveWorkspaceId();
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState(null); // action-item id currently syncing to a task
  const [editingTask, setEditingTask] = useState(null); // → TaskEditor
  const items = minute.actionItems || [];
  const doneCount = items.filter((i) => i.done).length;

  // Persist a patched action-items array back to the minute.
  const patchItems = (nextItems) => updateMinute(minute.id, { actionItems: nextItems });

  // Create a task from an action item and remember its id on the item so the
  // card can later show "linked" state and offer to delete it again.
  const createTaskFromItem = async (it) => {
    if (!it.text?.trim() || busyId) return;
    setBusyId(it.id);
    try {
      const ref = await addTask(userId, {
        // The minute's own workspace: with All workspaces on, it need not be the active one.
        workspaceId: minute.workspaceId || workspaceId,
        title: it.text.trim(),
        projectId: minute.projectId || null,
        description: `From minutes: ${minute.title || 'Untitled meeting'}`,
        plan: { endDate: it.due || null },
        assignedToExternal: it.owner?.trim() ? [it.owner.trim()] : [],
      });
      await patchItems(items.map((x) => (x.id === it.id ? { ...x, taskId: ref.id } : x)));
    } catch (err) {
      console.error(err);
      toast.error(friendlyError(err, 'Could not create task. Please try again.'));
    } finally {
      setBusyId(null);
    }
  };

  // Soft-delete the linked task and clear the link on the action item.
  const deleteTaskForItem = async (it) => {
    if (!it.taskId || busyId) return;
    if (!await ask.confirm({ title: 'Delete the task created from this action item?', confirmLabel: 'Delete', danger: true })) return;
    setBusyId(it.id);
    try {
      await softDeleteTask(it.taskId);
      await patchItems(items.map((x) => (x.id === it.id ? { ...x, taskId: null } : x)));
    } catch (err) {
      console.error(err);
      toast.error(friendlyError(err, 'Could not delete task. Please try again.'));
    } finally {
      setBusyId(null);
    }
  };
  const mentions = (minute.bossMentions || []).filter((x) => x.text?.trim());
  const pushbacks = (minute.bossPushbacks || []).filter((x) => x.text?.trim());
  const hasPriority = minute.bossName || mentions.length || pushbacks.length;
  const boss = minute.bossName?.trim();

  // Tone of the "2/4 actions" chip: green once every item is done; otherwise
  // the open card's chip is lit and a folded card's is quiet — the mockup's
  // way of saying which card you are reading.
  const chipTone = items.length && doneCount === items.length ? 'done' : open ? 'open' : 'quiet';
  const today = todayLocal();

  return (
    <div
      className={`minute-card${open ? ' is-open' : ''}`}
      style={project ? { '--minute-accent': project.color } : undefined}
    >
      <button className="minute-card-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <div className="minute-card-main">
          <span className="minute-card-title">{minute.title || 'Untitled meeting'}</span>
          <span className="minute-card-meta">
            {fmtDate(minute.date)}
            {minute.location && <> · {minute.location}</>}
            {project && (
              <> · <span className="minute-card-proj"><span className="proj-dot" style={{ background: project.color }} />{project.name}</span></>
            )}
          </span>
        </div>
        {items.length > 0 && (
          <span className={`minute-chip minute-chip-${chipTone}`}>{doneCount}/{items.length} actions</span>
        )}
        <span className="minute-card-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>

      {open && (
        <div className="minute-card-body">
          {/* Top row: what was said — and the card's own commands. */}
          <div className="minute-top">
            <MinuteSection label="Attendees" text={minute.attendees} />
            <MinuteSection label="Notes" text={minute.notes} pre />
            <MinuteSection label="Decisions" text={minute.decisions} pre />
            <div className="minute-tools no-print">
              <button type="button" className="minute-pill" onClick={onEdit}>✎ Edit</button>
              <button
                type="button"
                className="minute-pill"
                onClick={copyMarkdown}
                title="Copy these minutes as Markdown, ready to paste into Slack, email or a doc"
              >
                {copied ? '✓ Copied' : '⎘ Copy as text'}
              </button>
              <button
                type="button"
                className="minute-pill"
                onClick={printMinute}
                title="Print or save as PDF from the print dialog"
              >
                ⎙ Print
              </button>
              <ExportButton
                build={() => buildMinutesDocument(minute, { projectName: project?.name })}
                baseName={minutesFileBase(minute)}
                kind="document"
                className="minute-pill"
                label="Export"
                title="Save these minutes as Word, PDF, Markdown or a web page"
              />
            </div>
          </div>

          {/* Bottom row: who does what next, and The Priority beside it. */}
          {(items.length > 0 || hasPriority) && (
            <div className={`minute-bottom${items.length > 0 && hasPriority ? ' has-both' : ''}`}>
              {items.length > 0 && (
                <div className="minute-items">
                  <div className="minute-section-label">Action items</div>
                  <ul className="minute-actions">
                    {items.map((it) => {
                      const late = !it.done && it.due && it.due < today;
                      const linked = it.taskId ? tasksById[it.taskId] : null;
                      return (
                        <li key={it.id} className={`minute-action${it.done ? ' done' : ''}`}>
                          <span className="minute-action-check" aria-label={it.done ? 'Done' : 'Open'}>{it.done ? '✓' : ''}</span>
                          <span className="minute-action-text">{it.text || <span className="muted">—</span>}</span>
                          {it.owner && <span className="minute-action-owner">{it.owner}</span>}
                          {it.due && (
                            <span className={`minute-action-due${late ? ' is-late' : ''}`} title={late ? `Past due · ${it.due}` : it.due}>
                              {fmtDue(it.due)}
                            </span>
                          )}
                          {it.taskId ? (
                            <span className="minute-action-task">
                              <button
                                type="button"
                                className="minute-sq minute-sq-open"
                                title={linked ? 'Open task — log activity / edit' : 'Linked task not found in this workspace'}
                                aria-label="Open the linked task"
                                disabled={!linked}
                                onClick={() => { if (linked) setEditingTask(linked); }}
                              ><Icon name="board" size={14} /></button>
                              <button
                                type="button"
                                className="minute-sq minute-sq-del no-print"
                                disabled={busyId === it.id}
                                onClick={() => deleteTaskForItem(it)}
                                title="Delete the linked task"
                                aria-label="Delete the linked task"
                              ><Icon name="trash" size={13} /></button>
                            </span>
                          ) : (
                            it.text?.trim() && (
                              <button
                                type="button"
                                className="minute-sq minute-sq-add no-print"
                                disabled={busyId === it.id}
                                onClick={() => createTaskFromItem(it)}
                                title="Add as task"
                                aria-label="Add as task"
                              ><Icon name="plus" size={15} /></button>
                            )
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {hasPriority && (
                <aside className="minute-priority">
                  <div className="minute-priority-head">
                    <span className="minute-priority-icon"><PriorityIcon /></span>
                    <span className="minute-priority-title">The Priority</span>
                    {boss && <span className="minute-priority-boss">{boss}</span>}
                  </div>
                  <div className="minute-priority-block">
                    <div className="minute-priority-label">Things {boss || 'the boss'} keeps mentioning</div>
                    <div className="minute-priority-hint">important to him</div>
                    {mentions.length > 0 ? (
                      <ol className="minute-priority-list">
                        {mentions.map((x) => <li key={x.id}>{x.text}</li>)}
                      </ol>
                    ) : <div className="minute-priority-empty">—</div>}
                  </div>
                  <div className="minute-priority-rule" />
                  <div className="minute-priority-block">
                    <div className="minute-priority-label">Things {boss ? 'he' : 'the boss'} pushed back</div>
                    <div className="minute-priority-hint">ideas/items he shot down</div>
                    {pushbacks.length > 0 ? (
                      <ol className="minute-priority-list">
                        {pushbacks.map((x) => <li key={x.id}>{x.text}</li>)}
                      </ol>
                    ) : <div className="minute-priority-empty">—</div>}
                  </div>
                </aside>
              )}
            </div>
          )}
        </div>
      )}

      {/* Clicking a task opens the EDITOR, not the read-only activity list.
          One click, one destination — the activity log is that editor's
          Activity tab now, so the list is not lost, it just stopped being
          a second modal in front of the thing you actually wanted. */}
      {editingTask && (
        <TaskEditor
          task={editingTask}
          projects={projects}
          onClose={() => setEditingTask(null)}
        />
      )}
    </div>
  );
}

function MinuteEditor({ minute, projects = [], defaultProjectId = '', titleSeed, onClose }) {
  const modal = useModalDialog({ onClose });
  const toast = useToast();
  const { userId } = useAuth();
  const workspaceId = useActiveWorkspaceId();
  const [form, setForm] = useState(() =>
    minute
      ? {
          title: minute.title || '',
          date: minute.date || todayLocal(),
          attendees: minute.attendees || '',
          location: minute.location || '',
          projectId: minute.projectId || '',
          notes: minute.notes || '',
          decisions: minute.decisions || '',
          actionItems: (minute.actionItems?.length ? minute.actionItems : [{ id: uid(), text: '', owner: '', due: '', done: false }])
            .map((it) => ({ id: it.id || uid(), text: it.text || '', owner: it.owner || '', due: it.due || '', done: !!it.done, taskId: it.taskId || null })),
          bossName: minute.bossName || '',
          bossMentions: (minute.bossMentions?.length ? minute.bossMentions : [{ id: uid(), text: '' }])
            .map((x) => ({ id: x.id || uid(), text: x.text || '' })),
          bossPushbacks: (minute.bossPushbacks?.length ? minute.bossPushbacks : [{ id: uid(), text: '' }])
            .map((x) => ({ id: x.id || uid(), text: x.text || '' })),
        }
      : { ...emptyMinute(), projectId: defaultProjectId || '' }
  );
  const [saving, setSaving] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  // What the user typed after "new minutes" in ⌘K.
  useSeededField(titleSeed, (text) => setForm((f) => ({ ...f, title: text })));

  const addItem = () => set({ actionItems: [...form.actionItems, { id: uid(), text: '', owner: '', due: '', done: false }] });
  const setItem = (id, patch) => set({ actionItems: form.actionItems.map((it) => (it.id === id ? { ...it, ...patch } : it)) });
  const delItem = (id) => set({ actionItems: form.actionItems.filter((it) => it.id !== id) });

  // Priority list helpers (key = 'bossMentions' | 'bossPushbacks')
  const addPri = (key) => set({ [key]: [...form[key], { id: uid(), text: '' }] });
  const setPri = (key, id, text) => set({ [key]: form[key].map((x) => (x.id === id ? { ...x, text } : x)) });
  const delPri = (key, id) => set({ [key]: form[key].filter((x) => x.id !== id) });

  const save = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    const payload = {
      ...form,
      title: form.title.trim(),
      projectId: form.projectId || null,
      actionItems: form.actionItems.filter((it) => it.text.trim() || it.owner.trim() || it.due || it.taskId),
      bossName: form.bossName.trim(),
      bossMentions: form.bossMentions.filter((x) => x.text.trim()),
      bossPushbacks: form.bossPushbacks.filter((x) => x.text.trim()),
    };
    try {
      if (minute) await updateMinute(minute.id, payload);
      else await addMinute(userId, { ...payload, workspaceId });
      onClose();
    } catch (err) {
      console.error(err);
      toast.error(friendlyError(err, 'Could not save minutes. Please try again.'));
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!minute) return;
    setSaving(true);
    try {
      await softDeleteMinute(minute.id);
      onClose();
      toast.success(`“${minute.title || 'Meeting'}” deleted.`, {
        undo: () => restoreDeleted('minute', minute.id),
      });
    }
    catch (err) {
      console.error(err);
      toast.error(friendlyError(err, 'Could not delete those minutes.'));
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" {...modal.backdropProps}>
      <div className="modal" style={{ maxWidth: 640, width: '95vw' }} {...modal.dialogProps}>
        <h3 className="modal-title" id={modal.titleId}>{minute ? 'Edit minutes' : 'New minutes'}</h3>
        <p className="modal-sub">Record what happened and who does what next.</p>

        <div className="modal-scroll" style={{ maxHeight: '68vh', overflowY: 'auto', paddingRight: 4 }}>
          <div className="field">
            <label className="label">Meeting title</label>
            <input className="input" value={form.title} autoFocus placeholder="e.g. Weekly sync — Data Governance"
              onChange={(e) => set({ title: e.target.value })} />
          </div>

          <div className="field-row">
            <div className="field">
              <label className="label">Date</label>
              <input type="date" className="input" value={form.date} onChange={(e) => set({ date: e.target.value })} />
            </div>
            <div className="field">
              <label className="label">Location</label>
              <input className="input" value={form.location} placeholder="Room / link" onChange={(e) => set({ location: e.target.value })} />
            </div>
          </div>

          <div className="field">
            <label className="label">Project (optional)</label>
            <select className="select" value={form.projectId} onChange={(e) => set({ projectId: e.target.value })}>
              <option value="">— None —</option>
              {[...projects].sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                .map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>

          <div className="field">
            <label className="label">Attendees</label>
            <input className="input" value={form.attendees} placeholder="Comma-separated names" onChange={(e) => set({ attendees: e.target.value })} />
          </div>

          <div className="field">
            <label className="label">Notes</label>
            <textarea className="input" rows={5} value={form.notes} placeholder="Discussion, updates, context…" onChange={(e) => set({ notes: e.target.value })} />
          </div>

          <div className="field">
            <label className="label">Decisions</label>
            <textarea className="input" rows={3} value={form.decisions} placeholder="What was decided" onChange={(e) => set({ decisions: e.target.value })} />
          </div>

          {/* THE PRIORITY — boss-focused */}
          <div className="field minute-priority-edit">
            <label className="label">The Priority</label>
            <input className="input" value={form.bossName} placeholder="Boss's name (e.g. Mr. Reyes)"
              onChange={(e) => set({ bossName: e.target.value })} />

            <div className="minute-pri-group">
              <div className="minute-pri-group-label">Things the boss keeps mentioning <span className="muted">(important for him)</span></div>
              {form.bossMentions.map((x, i) => (
                <div key={x.id} className="minute-edit-row">
                  <span className="minute-pri-num">{i + 1}</span>
                  <input className="input input-sm" value={x.text} placeholder="What he keeps bringing up"
                    onChange={(e) => setPri('bossMentions', x.id, e.target.value)} />
                  <button className="btn btn-sm btn-ghost" title="Remove" onClick={() => delPri('bossMentions', x.id)} aria-label="Remove">✕</button>
                </div>
              ))}
              <button className="btn btn-sm" onClick={() => addPri('bossMentions')}>+ Add</button>
            </div>

            <div className="minute-pri-group">
              <div className="minute-pri-group-label">Things he pushed back <span className="muted">(ideas/items he shot down)</span></div>
              {form.bossPushbacks.map((x, i) => (
                <div key={x.id} className="minute-edit-row">
                  <span className="minute-pri-num">{i + 1}</span>
                  <input className="input input-sm" value={x.text} placeholder="What he rejected / resisted"
                    onChange={(e) => setPri('bossPushbacks', x.id, e.target.value)} />
                  <button className="btn btn-sm btn-ghost" title="Remove" onClick={() => delPri('bossPushbacks', x.id)} aria-label="Remove">✕</button>
                </div>
              ))}
              <button className="btn btn-sm" onClick={() => addPri('bossPushbacks')}>+ Add</button>
            </div>
          </div>

          <div className="field">
            <label className="label">Action items</label>
            {form.actionItems.map((it, i) => (
              <div key={it.id} className="minute-edit-row">
                <button
                  type="button"
                  className={`minute-edit-check ${it.done ? 'done' : ''}`}
                  onClick={() => setItem(it.id, { done: !it.done })}
                  title={it.done ? 'Mark not done' : 'Mark done'}
                >{it.done ? '✓' : ''}</button>
                <div className="minute-edit-fields">
                  <input className="input input-sm" value={it.text} placeholder={`Action ${i + 1}`}
                    onChange={(e) => setItem(it.id, { text: e.target.value })} />
                  <div className="field-row" style={{ gap: 8, margin: 0 }}>
                    <input className="input input-sm" value={it.owner} placeholder="Owner" onChange={(e) => setItem(it.id, { owner: e.target.value })} />
                    <input type="date" className="input input-sm" value={it.due} onChange={(e) => setItem(it.id, { due: e.target.value })} />
                  </div>
                </div>
                <button className="btn btn-sm btn-ghost" title="Remove" onClick={() => delItem(it.id)} aria-label="Remove">✕</button>
              </div>
            ))}
            <button className="btn btn-sm" onClick={addItem}>+ Add action item</button>
          </div>
        </div>

        <div className="modal-actions">
          {minute && (
            <button className="btn btn-sm btn-ghost link-danger" onClick={remove} disabled={saving}>🗑 Delete</button>
          )}
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving || !form.title.trim()}>
            {saving ? 'Saving…' : minute ? 'Save changes' : 'Create minutes'}
          </button>
        </div>
      </div>
    </div>
  );
}
