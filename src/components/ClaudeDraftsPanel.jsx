// src/components/ClaudeDraftsPanel.jsx — Dashboard: the work Claude did,
// waiting to be logged.
//
// Each Claude Code session on a connected Mac leaves a DRAFT (written by the
// connector's session hook, or by Claude's log_work tool in a chat). Here it
// is one click: Accept files it as a real activity entry on its task — hours,
// summary and date already filled in, all editable — and Discard drops it,
// with Undo. A draft that does not know its task asks for one, and can
// remember the answer for its folder so the next session in it does not ask.
// The tasks it offers are the ones in the workspace chosen in the left sidebar.
//
// The panel draws nothing at all when there is nothing waiting.
import { useMemo, useState } from 'react';
import { useAuth, useAllWorkspaceProjects, useAllWorkspaceTasks } from '../hooks/useTasks';
import { useScopeWorkspaceIds, useWorkspaces } from '../hooks/useWorkspace';
import { useActivityDrafts } from '../hooks/useClaudeConnector';
import {
  acceptActivityDraft, discardActivityDraft, linkClaudeFolder, restoreActivityDraft,
} from '../services/firebase';
import { connectorError, draftSource, fmtMinutes, pickableTasks } from '../services/claudeConnector';
import { useToast } from './Toast';
import InfoTip from './InfoTip';

export default function ClaudeDraftsPanel() {
  const drafts = useActivityDrafts();
  // Every workspace's tasks, because a draft can arrive already linked to a
  // task in one you are not looking at; only the shown one's are OFFERED.
  const { tasks, loading } = useAllWorkspaceTasks();
  const { ids: shownIds } = useScopeWorkspaceIds();
  const { workspaces } = useWorkspaces();
  const { projects } = useAllWorkspaceProjects();
  const taskById = useMemo(() => Object.fromEntries(tasks.map((t) => [t.id, t])), [tasks]);
  const options = useMemo(() => {
    const byId = Object.fromEntries(projects.map((p) => [p.id, p]));
    return pickableTasks(tasks, byId, shownIds);
  }, [tasks, projects, shownIds]);
  const elsewhere = (t) => (t && !shownIds.includes(t.workspaceId)
    ? workspaces.find((w) => w.id === t.workspaceId)?.name || 'another workspace' : '');

  if (!drafts.length) return null;
  return (
    <section className="dcard cd-panel" aria-label="Work from Claude, waiting to be logged">
      <div className="dcard-head">
        <h2 className="dcard-title">From Claude</h2>
        <span className="cd-count">{drafts.length} waiting</span>
        <InfoTip label="About these drafts">
          <p>Each Claude session on your connected Mac becomes a draft here: the time it really took (pauses over ten minutes are left out), what was asked, and what was done.</p>
          <p>Nothing is in your activity log until you press <strong>Accept</strong>. Change the hours or the words first if you like.</p>
        </InfoTip>
      </div>
      <ul className="cd-list">
        {drafts.map((d) => {
          const linked = d.taskId ? taskById[d.taskId] : null;
          return (
            <DraftRow key={d.id} draft={d} task={linked} linkedFrom={elsewhere(linked)}
              options={options} taskById={taskById} loading={loading} />
          );
        })}
      </ul>
    </section>
  );
}

export function DraftRow({ draft, task: linkedTask, linkedFrom = '', options, taskById, loading = false }) {
  const { userId } = useAuth();
  const toast = useToast();
  const [choice, setChoice] = useState(null); // null: nobody has touched the picker
  const [hours, setHours] = useState(String(draft.hours ?? ''));
  const [summary, setSummary] = useState(draft.summary || '');
  const [date, setDate] = useState(draft.date || '');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);

  // The draft's own task is always on the list, wherever it lives. A task
  // picked by hand counts only while the list still offers it: after a switch
  // of workspace, Accept must not log to a task the picker no longer shows.
  const linked = linkedTask && !linkedTask.deleted ? linkedTask : null;
  const wanted = choice ?? (linked?.id || '');
  const linkedOffered = !!linked && options.some((o) => o.id === linked.id);
  const taskId = wanted === linked?.id || options.some((o) => o.id === wanted) ? wanted : '';
  const task = taskId ? taskById[taskId] : null;
  const picked = !!task && task.id !== draft.taskId;
  // What was asked heads it: a session's title is set once and can be about
  // something else by the time this part of it happened.
  const heading = draft.prompt || draft.title || 'Claude session';
  const hoursNum = Number(hours);
  const canAccept = !!task && hoursNum > 0 && !busy;

  const accept = async () => {
    setBusy(true);
    try {
      await acceptActivityDraft(userId, task, draft, {
        hours: hoursNum, summary: summary === draft.summary ? undefined : summary, date,
      });
      if (picked && remember && draft.cwd) await linkClaudeFolder(userId, draft.cwd, task).catch(() => {});
      toast.success(`Logged ${hoursNum}h on “${task.title}”.`);
    } catch (err) {
      toast.error(connectorError(err, 'Could not log that. Try again.'));
      setBusy(false);
    }
  };

  const discard = async () => {
    setBusy(true);
    try {
      await discardActivityDraft(draft.id);
      toast.success('Draft discarded.', { undo: () => restoreActivityDraft(draft.id) });
    } catch (err) {
      toast.error(connectorError(err, 'Could not discard it.'));
      setBusy(false);
    }
  };

  const fid = `cd-${draft.id}`;
  return (
    <li className="cd-item">
      <div className="cd-meta">
        <span className="cd-source">{draftSource(draft)}</span>
        {draft.activeMinutes > 0 && <span className="cd-time">{fmtMinutes(draft.activeMinutes)} active</span>}
        {draft.title && draft.prompt && <span className="cd-session" title={draft.title}>{draft.title}</span>}
      </div>
      <div className="cd-heading" title={draft.prompt || heading}>{heading}</div>

      <div className="cd-fields">
        <label className="cd-field cd-field-task" htmlFor={`${fid}-task`}>
          <span className="cd-label">Task</span>
          <select id={`${fid}-task`} className="select cd-input" value={taskId} onChange={(e) => setChoice(e.target.value)}>
            <option value="">{options.length || loading ? 'Choose a task…' : 'No open tasks in this workspace'}</option>
            {linked && !linkedOffered && <option value={linked.id}>{linked.title}{linkedFrom ? ` (in ${linkedFrom})` : ''}</option>}
            {options.map((o) => <option key={o.id} value={o.id}>{o.project} · {o.title}</option>)}
          </select>
        </label>
        <label className="cd-field cd-field-num" htmlFor={`${fid}-hours`}>
          <span className="cd-label">Hours</span>
          <input id={`${fid}-hours`} className="input cd-input" type="number" min="0" step="0.1" value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
        <label className="cd-field cd-field-date" htmlFor={`${fid}-date`}>
          <span className="cd-label">Date</span>
          <input id={`${fid}-date`} className="input cd-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>

      <label className="cd-field" htmlFor={`${fid}-sum`}>
        <span className="cd-label">What was done</span>
        <textarea id={`${fid}-sum`} className="input cd-summary" rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </label>
      {draft.files?.length > 0 && (
        <div className="cd-files" title={draft.files.join('\n')}>
          {draft.files.length} file{draft.files.length === 1 ? '' : 's'} changed: {draft.files.slice(0, 3).join(', ')}{draft.files.length > 3 ? ' …' : ''}
        </div>
      )}

      <div className="cd-actions">
        {picked && draft.cwd && (
          <label className="cd-remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Always log work in {draft.folder || 'this folder'} to this task
          </label>
        )}
        <button type="button" className="btn btn-sm" onClick={discard} disabled={busy}
          aria-label={`Discard the draft “${heading}”`} title="Discard this draft">Discard</button>
        <button type="button" className="btn btn-sm cd-accept" onClick={accept} disabled={!canAccept}
          aria-label={`Accept and log the draft “${heading}”`}
          title={task ? `Log it on “${task.title}”` : 'Choose a task first'}>Accept</button>
      </div>
    </li>
  );
}
