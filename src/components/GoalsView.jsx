// src/components/GoalsView.jsx — Dashboard → Goals, rebuilt to
// `Dashboard Explorer.dc.html` (T-0154).
//
// Three cards across: a conic ring carrying the goal's completion, the title,
// its owner and its date, a Target / Now band, the key results as named bars,
// and the projects it touches as chips.
//
// What this replaced: a full-width SP3 one-pager per goal — a coloured banner
// over INITIATIVES, KPI, and three aligned columns (CHANGE AGENDA's FROM→TO
// pairs, numbered DELIVERABLES, TARGET DATE). None of that data was deleted:
// the change agenda and each deliverable's own target date and status are
// still edited in the modal, and **Export ▾** still writes the full one-pager
// out through `buildGoalsDocument` — which is what people actually send.
//
// The arithmetic, and the honesty rule it turns on, is the pure
// `services/goalProgress.js`: a deliverable nobody linked to a project has NO
// percentage rather than 0%.

import { useState, useMemo, useCallback } from 'react';
import { useGoals, useAllWorkspaceProjects, useAllWorkspaceTasks, useAuth } from '../hooks/useTasks';
import { useActiveWorkspaceId, useWorkspaces } from '../hooks/useWorkspace';
import { addGoal, updateGoal, softDeleteGoal, archiveGoal, uid } from '../services/firebase';
import WbsModal from './WbsModal';
import { ProjectEditor } from './ProjectsView';
import ProjectSearch from './ProjectSearch';
import { friendlyError } from '../services/access';
import { archivedWorkspaces } from '../services/activeWorkspace';
import ExportButton from './ExportButton';
import { buildGoalsDocument } from '../services/exporters';
import { useQuickCreate, newSeed, useSeededField } from '../hooks/useQuickCreate';
import { useToast } from './Toast';
import { useDialog } from './Dialog';
import { useModalDialog } from '../hooks/useModalDialog';
import { PageActions, PageSubtitle } from './PageHeader';
import Avatar from './Avatar';
import { atRiskCount, goalProgress, deliverableProjectIds, taskPct, toneOf } from '../services/goalProgress';

// Banner colour and card background were removed from the editor on request
// — the goal card has drawn neither since T-0154. A goal that has them keeps
// them; a new one gets this default, which the save path expects.
const DEFAULT_GOAL_COLOR = '#1e2a52';

// "12.5h", "3h" — one decimal only when there is one to show.
const fmtHours = (h) => `${Math.round((Number(h) || 0) * 10) / 10}h`;

const emptyGoal = () => ({
  code: '',
  title: '',
  initiative: '',
  kpi: '',
  color: DEFAULT_GOAL_COLOR,
  bgColor: DEFAULT_GOAL_COLOR,
  changeAgenda: [{ id: uid(), from: '', to: '' }],
  deliverables: [{ id: uid(), text: '', targetDate: '', status: '', projectIds: [] }],
});

// Per-task completion (mirrors the WBS): done → 100, else subtask ratio, else
// manual progress, else a token 50% for "doing".

export default function GoalsView() {
  const { goals, loading } = useGoals();
  const { projects } = useAllWorkspaceProjects();   // across every member workspace
  const { tasks } = useAllWorkspaceTasks();
  const { workspaces } = useWorkspaces();
  const [editing, setEditing] = useState(null); // goal object or 'new'

  // ⌘K → "New goal": open the editor with what they typed.
  // ⌘K → "new goal Ship v1" opens the editor with that title in it.
  const [titleSeed, setTitleSeed] = useState(null);
  useQuickCreate('goal', useCallback((text) => {
    setTitleSeed(text ? newSeed(text) : null);
    setEditing('new');
  }, []));
  const [wbsProjectId, setWbsProjectId] = useState(null); // project to show WBS for
  // A project clicked under an opened key result: its editor opens over the
  // page (on request), in that project's own workspace.
  const [openProjectId, setOpenProjectId] = useState(null);
  const { userId } = useAuth();

  const projectById = useMemo(() => {
    const m = {};
    projects.forEach((p) => { m[p.id] = p; });
    return m;
  }, [projects]);

  const wsNameById = useMemo(() => {
    const m = {};
    workspaces.forEach((w) => { m[w.id] = w.name || 'Workspace'; });
    return m;
  }, [workspaces]);

  // Who owns a goal is its `userId`. Goals span workspaces, so the profiles of
  // every workspace this person is in are merged — a goal in one workspace can
  // be owned by somebody you only share another with.
  const memberProfiles = useMemo(() => {
    const m = {};
    workspaces.forEach((w) => Object.assign(m, w.memberProfiles || {}));
    return m;
  }, [workspaces]);

  // Completion per project: average of its tasks' % complete. Keyed by project
  // id (globally unique), so cross-workspace links resolve too.
  const projectStats = useMemo(() => {
    const m = {};
    projects.forEach((p) => {
      const pts = tasks.filter((t) => t.projectId === p.id);
      const pct = pts.length ? Math.round(pts.reduce((s, t) => s + taskPct(t), 0) / pts.length) : 0;
      // Hours from each task's denormalized counter — no activity reads.
      const hours = pts.reduce((s, t) => s + (Number(t.totalHoursLogged) || 0), 0);
      m[p.id] = {
        id: p.id, name: p.name, color: p.color, pct, hours, taskCount: pts.length,
        workspaceId: p.workspaceId, workspaceName: wsNameById[p.workspaceId] || 'Workspace',
      };
    });
    return m;
  }, [projects, tasks, wsNameById]);

  // Project options grouped by workspace for the editor picker. An archived
  // workspace's projects still count where they are linked; they are not offered.
  const projectsByWorkspace = useMemo(() => {
    const groups = {};
    const putAway = new Set(archivedWorkspaces(workspaces).map((w) => w.id));
    projects.filter((p) => !putAway.has(p.workspaceId)).forEach((p) => {
      const wsName = wsNameById[p.workspaceId] || 'Workspace';
      (groups[wsName] = groups[wsName] || []).push(p);
    });
    Object.values(groups).forEach((arr) => arr.sort((a, b) => (a.name || '').localeCompare(b.name || '')));
    return Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
  }, [projects, wsNameById, workspaces]);

  // "3 goals · 1 at risk" — the mockup's own count line. At risk is the red
  // tone, and a goal nothing in which is measured is NOT red: see
  // services/goalProgress.js.
  const atRisk = useMemo(() => atRiskCount(goals, projectStats), [goals, projectStats]);

  return (
    <>
      <PageSubtitle>
        <strong>{goals.length}</strong> goal{goals.length === 1 ? '' : 's'}
        {atRisk > 0 && <> · {atRisk} at risk</>}
      </PageSubtitle>
      <PageActions>
<button className="cmd cmd-primary" onClick={() => setEditing('new')} aria-label="New goal" title="New goal">
          <span className="cmd-icon">+</span>New
        </button>
        <span className="cmd-sep" aria-hidden="true" />
        <ExportButton
          build={() => buildGoalsDocument(goals, { projectStats, deliverableProjectIds })}
          baseName="goals"
          kind="document"
          className="cmd"
          title="Save these goals as a PDF, Word document or web page"
        />
      </PageActions>

      {loading ? (
        <p className="muted">Loading goals…</p>
      ) : goals.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><GoalIcon name="target" size={40} /></div>
          <p>No goals yet.</p>
          <p className="small">Click <strong>New</strong> to build your first strategic-plan card.</p>
        </div>
      ) : (
        <div className="gl-grid">
          {goals.map((g) => (
            <GoalCard
              key={g.id}
              goal={g}
              projectStats={projectStats}
              memberProfiles={memberProfiles}
              onEdit={() => setEditing(g)}
              onOpenWbs={setWbsProjectId}
              onOpenProject={setOpenProjectId}
            />
          ))}
        </div>
      )}

      {editing && (
        <GoalEditor
          goal={editing === 'new' ? null : editing}
          projectsByWorkspace={projectsByWorkspace}
          projectStats={projectStats}
          titleSeed={editing === 'new' ? titleSeed : null}
          onClose={() => { setEditing(null); setTitleSeed(null); }}
        />
      )}

      {openProjectId && projectById[openProjectId] && (
        <ProjectEditor
          project={projectById[openProjectId]}
          userId={userId}
          workspace={workspaces.find((w) => w.id === projectById[openProjectId].workspaceId) || null}
          allTasks={tasks}
          onClose={() => setOpenProjectId(null)}
        />
      )}

      {wbsProjectId && projectById[wbsProjectId] && (
        <WbsModal
          project={projectById[wbsProjectId]}
          tasks={tasks}
          projects={projects}
          onClose={() => setWbsProjectId(null)}
        />
      )}
    </>
  );
}

// ─── Display card (matches the SP3 template) ────────────────────────────────

function GoalCard({ goal, projectStats = {}, onEdit, onOpenWbs, onOpenProject, memberProfiles = {} }) {
  const g = goalProgress(goal, projectStats);
  const owner = memberProfiles[goal.userId];
  // Which key results are opened out to their projects (on request). Several
  // can be open at once; a key result with no project has nothing to open.
  const [open, setOpen] = useState(() => new Set());
  const toggle = (key) => setOpen((cur) => {
    const next = new Set(cur);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  return (
    <div className={`gl-card tone-${g.tone}`}>
      {/* The head: a conic ring carrying the goal's own completion, its name,
          its owner and the date it is due by. The ring is a gradient rather
          than an SVG because it is one value — an arc library for a single
          number is a dependency you maintain for ever. */}
      <div className="gl-head">
        <span
          className="gl-ring"
          style={{ '--gl-deg': `${(g.pct ?? 0) * 3.6}deg` }}
          role="img"
          aria-label={g.pct == null ? 'Nothing measured yet' : `${g.pct}% complete`}
        >
          <span className="gl-ring-in">{g.pct == null ? '—' : `${g.pct}%`}</span>
        </span>
        <div className="gl-id">
          <button type="button" className="gl-name" onClick={onEdit} title="Edit this goal">
            {goal.title || 'Untitled goal'}
          </button>
          <div className="gl-who">
            {owner
              ? <Avatar id={goal.userId} name={owner.displayName || owner.email} photo={owner.photoURL} size={24} />
              : <Avatar id={goal.userId || goal.id} name={goal.code || 'Goal'} size={24} />}
            <span className="gl-due">{g.due || 'no date'}</span>
          </div>
        </div>
        {/* The title opens the editor too, which nobody could be expected to
            guess, so the pencil says so: the icon alone, no word and no
            border (on request). */}
        <button
          type="button"
          className="gl-edit"
          onClick={onEdit}
          aria-label={`Edit ${goal.title || 'this goal'}`}
          title={`Edit ${goal.title || 'this goal'}`}
        >
          <GoalIcon name="pencil" size={15} />
        </button>
      </div>

      {/* Target is what the goal is AIMING at — the KPI somebody wrote down.
          Now is what is true today. The mockup prints a measured value there;
          this app has no "current reading" field, so Now is the count of
          deliverables actually finished, which is a real number rather than a
          plausible one. */}
      <div className="gl-band">
        <div className="gl-band-cell">
          <div className="gl-lbl">Target</div>
          <div className="gl-target">{goal.kpi || '—'}</div>
        </div>
        <div className="gl-band-cell gl-band-now">
          <div className="gl-lbl">Now</div>
          <div className="gl-now">{g.total ? `${g.done}/${g.total}` : '—'}</div>
        </div>
        {/* Hours logged on the goal's linked projects (on request). A dash,
            not 0h, when no project is linked. */}
        <div
          className="gl-band-cell gl-band-now"
          title={g.projects.length
            ? g.projects.map((p) => `${p.name}: ${fmtHours(p.hours)}`).join('\n')
            : 'No project linked yet'}
        >
          <div className="gl-lbl">Logged</div>
          <div className="gl-now">{g.hours == null ? '—' : fmtHours(g.hours)}</div>
        </div>
      </div>

      <div className="gl-lbl gl-krs-lbl">Key results</div>
      {g.deliverables.length === 0 ? (
        <p className="gl-empty">Nothing listed yet — open the goal to add a deliverable.</p>
      ) : (
        <div className="gl-krs">
          {g.deliverables.map((d, i) => {
            const key = d.id || String(i);
            const canOpen = d.projects.length > 0;
            const isOpen = canOpen && open.has(key);
            const listId = `gl-kr-${goal.id}-${key}`;
            return (
            <div key={key} className={`gl-kr${isOpen ? ' is-open' : ''}`}>
              <div className="gl-kr-top">
                {/* Click a key result to see the projects behind its numbers.
                    Only one with projects opens; the caret says which do. */}
                {canOpen ? (
                  <button type="button" className="gl-kr-name gl-kr-toggle" onClick={() => toggle(key)}
                    aria-expanded={isOpen} aria-controls={listId}
                    title={`${d.text || 'Untitled'} — ${isOpen ? 'hide' : 'show'} its ${d.projects.length === 1 ? 'project' : 'projects'}`}>
                    <span className="gl-kr-caret" aria-hidden="true"><svg width="10" height="10" viewBox="0 0 10 10"><path d="M3.5 2 L6.5 5 L3.5 8" /></svg></span>
                    <span className="gl-kr-text">{d.text || 'Untitled'}</span>
                  </button>
                ) : (
                  <span className="gl-kr-name" title={`${d.text || 'Untitled'} — no project linked`}>
                    <span className="gl-kr-caret is-none" aria-hidden="true" />
                    <span className="gl-kr-text">{d.text || 'Untitled'}</span>
                  </span>
                )}
                <span className={`gl-kr-pct tone-ink-${d.tone}`}>
                  {d.pct == null ? '—' : `${d.pct}%`}
                </span>
                {/* Hours logged on its projects, right of the % (on request). */}
                <span
                  className="gl-kr-hours"
                  title={d.projects.length
                    ? d.projects.map((p) => `${p.name}: ${fmtHours(p.hours)}`).join('\n')
                    : 'No project linked'}
                >
                  {d.hours == null ? '—' : fmtHours(d.hours)}
                </span>
              </div>
              {/* No bar where there is no number. A 0%-wide track reads as
                  "started, got nowhere" for something nobody has wired up. */}
              <div className="gl-kr-track">
                {d.pct != null && (
                  <span className={`gl-kr-bar tone-fill-${d.tone}`} style={{ width: `${d.pct}%` }} />
                )}
              </div>
              {/* Opened: each project indented under the key result, with its
                  own % and hours in the same columns as the key result's. */}
              {isOpen && (
                <ul className="gl-kr-projects" id={listId} aria-label={`Projects behind ${d.text || 'this key result'}`}>
                  {d.projects.map((p) => (
                    <li key={p.id} className="gl-kr-proj">
                      {/* The name opens the project's editor (on request). */}
                      <button type="button" className="gl-kr-proj-name" onClick={() => onOpenProject?.(p.id)}
                        aria-label={`Open project ${p.name}`} title={`Open ${p.name} · ${p.workspaceName}`}>{p.name}</button>
                      <span className={`gl-kr-pct tone-ink-${toneOf(p.pct)}`}>{`${p.pct}%`}</span>
                      <span className="gl-kr-hours">{fmtHours(p.hours)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            );
          })}
        </div>
      )}

      {g.unmeasured > 0 && (
        <p className="gl-unmeasured">
          {g.unmeasured} of {g.total} not linked to a project, so {g.unmeasured === 1 ? 'it is' : 'they are'} not
          in the ring.
        </p>
      )}

      {/* The project chips under the card were hidden on request. The link
          between a goal and its projects is not lost — it is still what the
          ring is computed from, it is still edited in the goal editor, and
          the unmeasured line above still says when some of it is unlinked. */}
    </div>
  );
}

function GoalEditor({ goal, projectsByWorkspace = [], projectStats = {}, titleSeed, onClose }) {
  // Which deliverable's project search is open. Escape, or a click outside the
  // editor, closes the search first: the goal being typed is not lost to it.
  const [searchFor, setSearchFor] = useState(null);
  const closeSearch = () => {
    document.getElementById(`goal-find-${searchFor}`)?.focus();
    setSearchFor(null);
  };
  const modal = useModalDialog({ onClose: () => (searchFor ? closeSearch() : onClose()) });
  const toast = useToast();
  const ask = useDialog();
  const { userId } = useAuth();
  const workspaceId = useActiveWorkspaceId();
  const { workspaces } = useWorkspaces();
  // Which deliverable a new project is being made for: the project editor is
  // open over this one, and what has been typed here stays as it is.
  const [newProjectFor, setNewProjectFor] = useState(null);
  const [form, setForm] = useState(() =>
    goal
      ? {
          code: goal.code || '',
          title: goal.title || '',
          initiative: goal.initiative || '',
          kpi: goal.kpi || '',
          color: goal.color || DEFAULT_GOAL_COLOR,
          bgColor: goal.bgColor || goal.color || DEFAULT_GOAL_COLOR,
          changeAgenda: (goal.changeAgenda?.length ? goal.changeAgenda : [{ id: uid(), from: '', to: '' }])
            .map((a) => ({ id: a.id || uid(), from: a.from || '', to: a.to || '' })),
          deliverables: (goal.deliverables?.length ? goal.deliverables : [{ id: uid(), text: '', targetDate: '', status: '', projectIds: [] }])
            .map((d) => ({ id: d.id || uid(), text: d.text || '', targetDate: d.targetDate || '', status: d.status || '', projectIds: deliverableProjectIds(d) })),
        }
      : emptyGoal()
  );
  const [saving, setSaving] = useState(false);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  // What the user typed after "new goal" in ⌘K.
  useSeededField(titleSeed, (text) => setForm((f) => ({ ...f, title: text })));

  // Change-agenda row helpers
  const addAgenda = () => set({ changeAgenda: [...form.changeAgenda, { id: uid(), from: '', to: '' }] });
  const setAgenda = (id, patch) =>
    set({ changeAgenda: form.changeAgenda.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const delAgenda = (id) =>
    set({ changeAgenda: form.changeAgenda.filter((a) => a.id !== id) });

  // Deliverable row helpers
  const addDeliv = () => set({ deliverables: [...form.deliverables, { id: uid(), text: '', targetDate: '', status: '', projectIds: [] }] });
  const setDeliv = (id, patch) =>
    set({ deliverables: form.deliverables.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
  const delDeliv = (id) =>
    set({ deliverables: form.deliverables.filter((d) => d.id !== id) });
  const addProjectToDeliv = (id, projectId) => {
    if (!projectId) return;
    setForm((f) => ({
      ...f,
      deliverables: f.deliverables.map((d) =>
        d.id === id && !d.projectIds.includes(projectId)
          ? { ...d, projectIds: [...d.projectIds, projectId] }
          : d),
    }));
  };
  const removeProjectFromDeliv = (id, projectId) =>
    setForm((f) => ({
      ...f,
      deliverables: f.deliverables.map((d) =>
        d.id === id ? { ...d, projectIds: d.projectIds.filter((p) => p !== projectId) } : d),
    }));

  // The project is saved by its own editor; the LINK is part of the goal, so
  // it lands when the goal is saved, and the message says so.
  const linkNewProject = (delivId, project) => {
    addProjectToDeliv(delivId, project.id);
    toast.success(`“${project.name}” created and added here. Save the goal to keep the link.`);
  };

  const save = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    // Drop empty rows so the card stays clean.
    const payload = {
      ...form,
      title: form.title.trim(),
      code: form.code.trim(),
      changeAgenda: form.changeAgenda.filter((a) => a.from.trim() || a.to.trim()),
      deliverables: form.deliverables
        .filter((d) => d.text.trim() || d.targetDate.trim() || d.status.trim() || d.projectIds.length)
        .map((d) => ({ ...d, projectIds: d.projectIds })),
    };
    try {
      if (goal) await updateGoal(goal.id, payload);
      else await addGoal(userId, { ...payload, workspaceId });
      onClose();
    } catch (err) {
      console.error(err);
      toast.error(friendlyError(err, 'Could not save goal. Please try again.'));
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!goal) return;
    if (!await ask.confirm({ title: `Delete goal "${goal.code ? goal.code + ': ' : ''}${goal.title}"?`, confirmLabel: 'Delete', danger: true })) return;
    setSaving(true);
    try { await softDeleteGoal(goal.id); onClose(); }
    catch (err) { console.error(err); toast.error(friendlyError(err, 'Could not delete. Please try again.')); setSaving(false); }
  };

  return (
    <>
    <div className="modal-backdrop" {...modal.backdropProps}>
      <div className="modal" style={{ maxWidth: 760, width: '95vw' }} {...modal.dialogProps}>
        <h3 className="modal-title" id={modal.titleId}>{goal ? 'Edit goal' : 'New goal'}</h3>
        <p className="modal-sub">Build a strategic-plan one-pager.</p>

        <div className="modal-scroll" style={{ maxHeight: '68vh', overflowY: 'auto', paddingRight: 4 }}>
          <div className="field-row">
            <div className="field" style={{ maxWidth: 140 }}>
              <label className="label">Code</label>
              <input className="input" value={form.code} placeholder="SP3"
                onChange={(e) => set({ code: e.target.value })} />
            </div>
            <div className="field">
              <label className="label">Title</label>
              <input className="input" value={form.title} placeholder="Enabling Data Driven Decisions" autoFocus
                onChange={(e) => set({ title: e.target.value })} />
            </div>
          </div>

          <div className="field">
            <label className="label">Initiatives</label>
            <textarea className="input" rows={2} value={form.initiative}
              placeholder="SP3.1  Enhancement of Data Governance to improve data sharing"
              onChange={(e) => set({ initiative: e.target.value })} />
          </div>

          <div className="field">
            <label className="label">KPI</label>
            <textarea className="input" rows={2} value={form.kpi}
              placeholder="5% reduction in Processing Time per use case…"
              onChange={(e) => set({ kpi: e.target.value })} />
          </div>

          {/* Change agenda */}
          <div className="field">
            <label className="label">Change agenda (FROM → TO)</label>
            {form.changeAgenda.map((a, i) => (
              <div key={a.id} className="goal-edit-row">
                <span className="goal-edit-num">{i + 1}</span>
                <div className="goal-edit-fields">
                  <input className="input input-sm" value={a.from} placeholder="FROM — current state"
                    onChange={(e) => setAgenda(a.id, { from: e.target.value })} />
                  <input className="input input-sm" value={a.to} placeholder="TO — desired state"
                    onChange={(e) => setAgenda(a.id, { to: e.target.value })} />
                </div>
                <button className="btn btn-sm btn-ghost" title="Remove" onClick={() => delAgenda(a.id)}>
                  <GoalIcon name="x" size={14} />
                </button>
              </div>
            ))}
            <button className="btn btn-sm" onClick={addAgenda}>+ Add change</button>
          </div>

          {/* Deliverables */}
          <div className="field">
            <label className="label">Deliverables (target date, status &amp; one or more projects)</label>
            {form.deliverables.map((d, i) => (
              <div key={d.id} className="goal-edit-row goal-edit-item">
                <span className="goal-edit-num">{i + 1}</span>
                <div className="goal-edit-fields">
                  <input className="input input-sm" value={d.text} placeholder="Deliverable"
                    onChange={(e) => setDeliv(d.id, { text: e.target.value })} />
                  <div className="field-row" style={{ gap: 8, margin: 0 }}>
                    <input className="input input-sm" value={d.targetDate} placeholder="Target: 31 March 2024"
                      onChange={(e) => setDeliv(d.id, { targetDate: e.target.value })} />
                    <input className="input input-sm" value={d.status} placeholder="Status: completed as scheduled"
                      onChange={(e) => setDeliv(d.id, { status: e.target.value })} />
                  </div>

                  {/* Linked-project chips */}
                  {d.projectIds.length > 0 && (
                    <div className="goal-proj-chips">
                      {d.projectIds.map((pid) => {
                        const proj = projectStats[pid];
                        return (
                          <span key={pid} className="goal-proj-chip">
                            <span className="goal-proj-chip-dot" style={{ background: proj?.color || '#888' }} />
                            {proj ? `${proj.name} · ${proj.workspaceName}` : 'Unknown project'}
                            <button type="button" className="goal-proj-chip-x" title="Remove project"
                              onClick={() => removeProjectFromDeliv(d.id, pid)}>
                              <GoalIcon name="x" size={11} />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* An existing project, found by typing, or a new one */}
                  <div className="goal-proj-add">
                  <button type="button" className="btn btn-sm" id={`goal-find-${d.id}`}
                    aria-expanded={searchFor === d.id} aria-controls={`goal-search-${d.id}`}
                    onClick={() => setSearchFor(searchFor === d.id ? null : d.id)}
                    title="Search for a project in any workspace and add it">
                    + Add existing project
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setNewProjectFor(d.id)}
                    title="Create a new project and add it to this deliverable">
                    + Add new project
                  </button>
                  </div>
                  {searchFor === d.id && (
                    <ProjectSearch
                      id={`goal-search-${d.id}`}
                      groups={projectsByWorkspace}
                      linked={d.projectIds}
                      onPick={(pid) => { addProjectToDeliv(d.id, pid); closeSearch(); }}
                    />
                  )}
                </div>
                <button className="btn btn-sm btn-ghost" title="Remove deliverable" onClick={() => delDeliv(d.id)}>
                  <GoalIcon name="x" size={14} />
                </button>
              </div>
            ))}
            <button className="btn btn-sm" onClick={addDeliv}>+ Add deliverable</button>
          </div>
        </div>

        <div className="modal-actions">
          {goal && (
            <button className="btn btn-sm btn-ghost goal-del" onClick={remove} disabled={saving}>
              <GoalIcon name="trash" size={14} /> Delete
            </button>
          )}
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving || !form.title.trim()}>
            {saving ? 'Saving…' : goal ? 'Save changes' : 'Create goal'}
          </button>
        </div>
      </div>
    </div>

    {newProjectFor && (
      <ProjectEditor
        project={null}
        userId={userId}
        workspace={workspaces.find((w) => w.id === (goal?.workspaceId || workspaceId)) || null}
        onCreated={(project) => linkNewProject(newProjectFor, project)}
        onClose={() => setNewProjectFor(null)}
      />
    )}
    </>
  );
}

// ─── Inline icons for the yellow chips (match the template motifs) ──────────

function GoalIcon({ name, size = 18 }) {
  const common = {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': true, style: { flexShrink: 0, display: 'inline-block', verticalAlign: 'middle' },
  };
  switch (name) {
    // Clipboard with a check — initiatives
    case 'initiatives':
      return (<svg {...common}><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="m9 14 2 2 4-4" /></svg>);
    // Speedometer / gauge — KPI
    case 'kpi':
      return (<svg {...common}><path d="M4 19a8 8 0 1 1 16 0" /><path d="M12 19l5-5" /><circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none" /></svg>);
    // Swap arrows — change agenda
    case 'change':
      return (<svg {...common}><path d="M16 3l4 4-4 4" /><path d="M20 7H8a4 4 0 0 0-4 4" /><path d="M8 21l-4-4 4-4" /><path d="M4 17h12a4 4 0 0 0 4-4" /></svg>);
    // Delivery truck — deliverables
    case 'deliver':
      return (<svg {...common}><path d="M2 6.5A1.5 1.5 0 0 1 3.5 5H14a1 1 0 0 1 1 1v9H3.5A1.5 1.5 0 0 1 2 13.5z" /><path d="M15 8h3.4a1 1 0 0 1 .9.55L21 12v3h-6z" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></svg>);
    // Calendar — target date
    case 'calendar':
      return (<svg {...common}><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></svg>);
    // Target / bullseye — goals empty state
    case 'target':
      return (<svg {...common}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /></svg>);
    // Pencil — edit
    case 'pencil':
      return (<svg {...common}><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>);
    // Trash — delete
    case 'trash':
      return (<svg {...common}><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M10 11v6M14 11v6" /></svg>);
    // X — remove row
    case 'x':
      return (<svg {...common}><path d="M18 6 6 18M6 6l12 12" /></svg>);
    default:
      return null;
  }
}
