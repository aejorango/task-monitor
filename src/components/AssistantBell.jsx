// src/components/AssistantBell.jsx — the bell at the top of every page, the
// list behind it, and what happens when something on it is approved.
//
// The list is the person's unfinished tasks: today's, then yesterday's, then
// tomorrow's (`dueWork`), each with the work prepared for it. A click on a task
// opens that work for a decision, and prepares it first when there is none.
// Plan prepares them all and then goes through them one by one.
//
// The pop-up (AssistantDialog) opens by itself when an item reaches its time,
// one at a time, but never over another dialog, never while somebody is
// typing, and never in quiet hours. Closing it leaves everything in the bell and
// keeps the pop-up away for half an hour.
//
// For the operator only for now, as asked: everybody else gets nothing at all,
// not even the listener.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useIsOperator } from '../hooks/useUserProfile';
import { useSettings } from '../hooks/useSettings';
import { useAssistant } from '../hooks/useAssistant';
import { useAllActivities } from '../hooks/useTasks';
import { getNotificationPermission } from '../hooks/useNotifications';
import {
  applyAssistantSchedule, getReportData, getTaskOnce, logAssistantItem, todayLocal, updateAssistantItem,
} from '../services/firebase';
import {
  DEFAULT_ASSISTANT, KINDS, claudeLink, gmailLink, isoDay, nextToReview, schedulePlan, splitItems, whenLabel, withWork,
} from '../services/assistant';
import { buildDigest } from '../services/askAiCore';
import { buildStatusReport, statusReportFileBase } from '../services/statusReport';
import { exportDocument } from '../services/exporters';
import { addDaysISO } from '../services/recurrence';
import { isQuietNow } from '../services/dueAlerts';
import { friendlyError, isPermissionDenied, plainError, plainText } from '../services/access';
import { describeAiFailure } from '../services/errorMessages';
import { blockedTaskIds, displayStatus } from '../services/boardScope';
import AssistantDialog, { AssistantPreparing } from './AssistantDialog';
import TaskEditor from './TaskEditor';
import { useDialog } from './Dialog';
import { useToast } from './Toast';
import Icon from './Icon';
import InfoTip from './InfoTip';

const DISMISS_MS = 30 * 60_000;
const NOT_ENABLED = 'The server is not accepting the assistant yet: its security rules have not been updated for this feature. It starts working once they are published.';

export default function AssistantBell({ userId }) {
  const { isOperator } = useIsOperator(userId);
  const { settings } = useSettings();
  const prefs = { ...DEFAULT_ASSISTANT, ...(settings.assistant || {}) };
  if (!isOperator || !prefs.enabled) return null;
  return <Bell planTime={prefs.planTime} quiet={settings.dueAlerts} />;
}

/** Is this a bad moment to put a dialog in front of somebody? */
function interrupting() {
  if (document.querySelector('.modal-backdrop, .celebrate-backdrop')) return true;
  const el = document.activeElement;
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
}

// A refusal on the person's OWN list can only mean the server does not know the
// feature yet. A refusal on a task is about that task, and keeps its own words.
const ownError = (err, fallback) => plainError(isPermissionDenied(err) ? NOT_ENABLED : friendlyError(err, fallback), err);
const taskError = (err, fallback) => plainError(friendlyError(err, fallback), err);
/** Why nothing was prepared. Only an operator is ever here, so it comes with its fix. */
const whyNot = (err) => (isPermissionDenied(err) ? NOT_ENABLED : describeAiFailure(err, 'The work could not be prepared just now.', { isOperator: true }).message);

function Bell({ planTime, quiet }) {
  const toast = useToast();
  const ask = useDialog();
  const a = useAssistant({ planTime });
  const { items, now, userId, due } = a;
  const { activities } = useAllActivities();
  const blocked = useMemo(() => blockedTaskIds(activities), [activities]);
  const [editing, setEditing] = useState(null);   // a task opened from the list
  const { waiting } = splitItems(items, now);
  const { byTask, others } = withWork(due.tasks, items);
  const { waiting: ready, later, started } = splitItems(others, now);

  const [open, setOpen] = useState(false);
  // What the pop-up is on: { itemId }, { taskId } after a click on a task, or
  // { review: true } while going through a plan one by one.
  const [shown, setShown] = useState(null);
  const dismissed = useRef({});
  const notified = useRef(new Set());
  const root = useRef(null);
  let item = null;
  if (shown?.itemId) item = items.find((i) => i.id === shown.itemId && i.status === 'pending');
  else if (shown?.taskId) item = byTask[shown.taskId];
  else if (shown?.review) item = nextToReview(due.tasks, byTask, a.preparing, now);
  const working = a.planning || a.preparing.size > 0;

  // Everything in the plan has been decided on: the review is over.
  if (shown?.review && !item && !working) setShown(null);

  // The pop-up, by itself. Checked on every tick and every change to the list.
  const firstId = waiting[0]?.id;
  useEffect(() => {
    if (item || open || !firstId || isQuietNow(quiet || {}, new Date(now))) return;
    const next = waiting.find((i) => ![i.id, i.taskId].some((k) => dismissed.current[k] > Date.now()));
    if (!next) return;
    if (document.hidden) {
      if (getNotificationPermission() === 'granted' && !notified.current.has(next.id)) {
        notified.current.add(next.id);
        try {
          const n = new Notification('Ready for your OK', { body: next.title, tag: `assistant-${next.id}` });
          n.onclick = () => { window.focus(); n.close(); };
        } catch { /* some browsers only allow these from a service worker */ }
      }
      return;
    }
    if (!interrupting()) setShown({ itemId: next.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, firstId, items, open, !item]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const write = (id, patch, fallback) => updateAssistantItem(id, patch).catch((err) => { console.error('[assistant]', err); throw ownError(err, fallback); });
  const show = (what) => { setOpen(false); setShown(what); };
  /** Decided: going through a plan, the next one comes up; otherwise it closes. */
  const next = () => { if (!shown?.review) setShown(null); };
  const openTask = (t) => { setShown(null); setEditing(t); };
  const prepare = (t) => { a.prepare(t).catch((err) => console.error('[assistant]', err)); };
  /** A click on a task: its work, now. Prepared on the spot when there is none. */
  const clickTask = (t) => {
    show({ taskId: t.id });
    if (!byTask[t.id] && a.aiReady) prepare(t);
  };

  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  };

  /** Open the email or the prompt. The window is opened in the click itself, or the browser blocks it. */
  const launch = async (it) => {
    if (it.kind === 'email') {
      const { url, bodyLeftOut } = gmailLink(it);
      const copying = bodyLeftOut ? copy(it.body) : null;
      const w = window.open(url, '_blank');
      if (!w) throw plainError('Your browser blocked the Gmail window. Allow pop-ups for this site, then approve again.');
      try { w.opener = null; } catch { /* already another site */ }
      if (!bodyLeftOut) return 'Gmail is open with your message. Check it and press Send.';
      return (await copying)
        ? 'Gmail is open. The message is long, so it was copied: paste it in, then press Send.'
        : 'Gmail is open, but the message is too long to fill in. Copy it from the bell.';
    }
    const { url, promptLeftOut } = claudeLink(it.body);
    const copying = promptLeftOut ? copy(it.body) : null;
    const link = document.createElement('a');
    link.href = url;
    link.click();
    if (promptLeftOut && await copying) return 'Claude is opening. The prompt is long, so it was copied: paste it in and press Enter.';
    return 'Claude is opening with the prompt. Press Enter there to start. If nothing opened, use Copy in the bell.';
  };

  const saveReport = async (it) => {
    const data = await getReportData(it.workspaceId, addDaysISO(todayLocal(), -30));
    const inIt = (x) => !it.projectId || x.projectId === it.projectId;
    const tasks = data.tasks.filter(inIt);
    const ids = new Set(tasks.map((t) => t.id));
    const doc = buildStatusReport(buildDigest({
      tasks, projects: data.projects.filter((p) => !it.projectId || p.id === it.projectId),
      activities: data.activities.filter((x) => inIt(x) || ids.has(x.taskId)), activeWorkspaceId: it.workspaceId,
    }), {
      workspaceName: it.projectName || undefined,
      periodLabel: new Date().toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' }),
    });
    const name = await exportDocument('docx', statusReportFileBase(it.projectName), doc);
    return `Saved ${name}.`;
  };

  const approve = async (changes) => {
    const it = { ...item, ...changes };
    if (it.kind === 'schedule') {
      try {
        const task = await getTaskOnce(it.taskId);
        if (!task) throw new Error('gone');
        const before = task.plan || {};
        await applyAssistantSchedule(it, schedulePlan(task, it));
        next();
        toast.success(`“${task.title}” is now due ${it.planEnd}.`, { undo: () => applyAssistantSchedule(it, before, 'pending') });
      } catch (err) {
        if (err.message === 'gone') throw plainError('That task is no longer there. Decline this one.', err);
        console.error('[assistant]', err);
        throw taskError(err, 'Could not change the dates. Please try again.');
      }
      return;
    }
    let said;
    if (it.kind === 'report') {
      try { said = await saveReport(it); }
      catch (err) { console.error('[assistant]', err); throw taskError(err, 'Could not build the report. Please try again.'); }
    } else said = await launch(it);
    await write(it.id, { ...changes, status: 'approved', decidedAt: Date.now() }, 'It opened, but could not be marked approved.');
    next();
    toast.success(said);
  };

  const decline = async () => {
    const reason = await ask.prompt({
      title: 'Decline this?', label: 'Why, or what you want instead (optional). Click the task again and it prepares something else.', confirmLabel: 'Decline', required: false,
    });
    if (reason === null) return;
    const { id } = item;
    await write(id, { status: 'declined', declineReason: reason, decidedAt: Date.now() }, 'Could not decline it. Please try again.');
    next();
    toast.success('Declined.', { undo: () => updateAssistantItem(id, { status: 'pending', declineReason: '' }) });
  };

  // A time the person chose is theirs: it is kept however old the task gets.
  const chosen = (c) => (c?.remindAt > Date.now() ? { ...c, postponed: true } : c);

  const close = (id, changes) => {
    // × is "not now", said once: without the others it would open the next one.
    for (const key of [id, ...waiting.map((i) => i.id), ...due.tasks.map((t) => t.id)]) if (key) dismissed.current[key] = Date.now() + DISMISS_MS;
    setShown(null);
    if (changes && Object.keys(changes).length) {
      updateAssistantItem(id, chosen(changes)).catch((err) => { console.error('[assistant]', err); toast.error('Your changes could not be saved.'); });
    }
  };

  const planNow = async () => {
    const already = due.tasks.some((t) => byTask[t.id]);
    show(due.tasks.length ? { review: true } : null);
    if (a.planning) return;
    try {
      const done = await a.plan({ asked: true });
      if (!due.tasks.length) toast.info('Nothing unfinished is due today, yesterday or tomorrow.');
      else if (done?.missed) toast.error(`${done.missed} task${done.missed === 1 ? '' : 's'} could not be prepared. Click it in the bell to try again.`);
      else if (done && !done.added && !already) toast.info('You have decided on everything for today. Click a task in the bell to prepare its next step.');
    } catch (err) { toast.error(whyNot(err)); }
  };

  const count = waiting.length;
  // The badge is what needs attention now: tomorrow's tasks do not, yet.
  const inGroup = (id) => due.groups.find((g) => g.id === id)?.tasks || [];
  const counted = [...inGroup('today'), ...inGroup('yesterday')];
  const badge = counted.length + waiting.filter((i) => !counted.some((t) => t.id === i.taskId)).length;
  const badgeLabel = [
    inGroup('today').length && `${inGroup('today').length} due today`,
    inGroup('yesterday').length && `${inGroup('yesterday').length} not finished yesterday`,
    count && `${count} prepared for you`,
  ].filter(Boolean).join(', ');
  const taskRow = (t) => {
    const st = displayStatus(t, blocked, isoDay(new Date(now)));
    const work = byTask[t.id];
    let says = '';
    if (work) says = `${KINDS[work.kind].label} ready: ${work.title}`;
    else if (a.preparing.has(t.id)) says = 'Preparing…';
    else if (a.failed[t.id]) says = 'Could not be prepared. Click to try again.';
    return (
      <li key={t.id}>
        <button type="button" className="as-row" onClick={() => clickTask(t)}>
          <span className="as-row-title">{t.title}</span>
          <span className="as-row-meta as-task-meta">
            <span className={`bx-st st-${st.id}`}>{st.label}</span>
            {a.projectNames[t.projectId] && <span>{a.projectNames[t.projectId]}</span>}
          </span>
          {says && <span className={`as-row-work${work ? ' is-ready' : ''}`}>{says}</span>}
        </button>
      </li>
    );
  };
  const row = (it, when) => (
    <li key={it.id}>
      <button type="button" className="as-row" onClick={() => show({ itemId: it.id })}>
        <span className="as-row-title">{it.title}</span>
        <span className="as-row-meta">{[KINDS[it.kind]?.label, it.projectName, when].filter(Boolean).join(' · ')}</span>
      </button>
    </li>
  );

  // Between the click and the work: what is being read, or why it did not come.
  const asked = shown?.taskId ? due.tasks.find((t) => t.id === shown.taskId) : null;
  const asking = !item && (shown?.review ? working : !!asked && (!a.aiReady || a.preparing.has(asked.id) || !!a.failed[asked.id]));

  let problem = '';
  if (a.listError) problem = isPermissionDenied(a.listError) ? NOT_ENABLED : 'Could not load your list. Trying again.';
  else if (a.planError) problem = whyNot(a.planError);
  else if (!a.aiReady) problem = 'The AI is not connected, so nothing new can be prepared.';

  return (
    <div className="as-bell" ref={root}>
      <button type="button" className="as-bell-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        aria-label={badgeLabel ? `Assistant: ${badgeLabel}` : 'Assistant'} title="Assistant">
        <Icon name="bell" size={20} />
        {badge > 0 && <span className="as-badge" aria-hidden="true">{badge}</span>}
      </button>

      {open && (
        <div className="as-panel" role="dialog" aria-label="Assistant">
          <div className="as-panel-head">
            <h2 className="as-panel-title">Assistant</h2>
            <InfoTip label="About the assistant">
              <p>Your unfinished tasks, in order: due today, left from yesterday, due tomorrow.</p>
              <p>Click one and the assistant reads everything on it, then hands you the next step to approve: an email, a prompt for Claude, a report or new dates.</p>
              <p>Plan prepares all of them and goes through them with you one by one. It also runs by itself once a day.</p>
              <p>Nothing is sent or started by itself. You approve each one, then press Send in Gmail or Enter in Claude.</p>
            </InfoTip>
            <button type="button" className="btn btn-sm as-plan" onClick={planNow} disabled={!a.aiReady || !a.answered || !a.dueAnswered}
              aria-label="Plan my day now" title="Plan my day now">{a.planning ? 'Planning…' : 'Plan'}</button>
          </div>
          {a.dueAnswered && due.note && <p className="as-empty">{due.note}{due.groups.length ? '' : ' Nothing is left from yesterday or due tomorrow.'}</p>}
          {due.groups.map((g) => <Fragment key={g.id}><h3 className="as-group">{g.title}</h3><ul className="as-list">{g.tasks.map(taskRow)}</ul></Fragment>)}
          {problem && <p className="as-problem" role="status">{problem}</p>}
          {ready.length > 0 && <><h3 className="as-group">Prepared for you</h3><ul className="as-list">{ready.map((i) => row(i))}</ul></>}
          {later.length > 0 && <><h3 className="as-group">Prepared for later</h3><ul className="as-list">{later.map((i) => row(i, whenLabel(i.remindAt, new Date(now))))}</ul></>}
          {started.length > 0 && <><h3 className="as-group">Started</h3>
            <ul className="as-list">{started.map((i) => (
              <StartedRow key={i.id} item={i} userId={userId} write={write} copy={copy} />
            ))}</ul></>}
        </div>
      )}

      {editing && createPortal(<TaskEditor task={editing} projects={a.projects} onClose={() => setEditing(null)} />, document.body)}

      {asking && (
        <AssistantPreparing
          task={asked} left={a.preparing.size || 1} problem={asked && !a.aiReady ? 'The AI is not connected, so this could not be prepared. You can still open the task.' : asked && !a.preparing.has(asked.id) && a.failed[asked.id] ? whyNot(a.failed[asked.id]) : ''}
          onRetry={a.aiReady && asked ? () => prepare(asked) : null}
          onOpenTask={() => openTask(asked)} onClose={() => close(null)}
        />
      )}

      {item && (
        <AssistantDialog
          key={item.id} item={item} waiting={count} now={now} aiReady={a.aiReady}
          onApprove={approve}
          onSave={async (c) => { if (Object.keys(c).length) await write(item.id, chosen(c), 'Could not save that. Please try again.'); if (c.remindAt > Date.now()) { next(); toast.success(`Reminder set: ${whenLabel(c.remindAt)}.`); } }}
          onDecline={decline}
          onLater={async (at, c) => { await write(item.id, chosen({ ...c, remindAt: at }), 'Could not move it. Please try again.'); next(); toast.success(`Reminder set: ${whenLabel(at)}.`); }}
          onRewrite={async (it, how) => {
            try { return await a.rewrite(it, how); }
            catch (err) { console.error('[assistant]', err); throw plainError(describeAiFailure(err, 'The AI could not change it just now. Your text is as it was.', { isOperator: true }).message, err); }
          }}
          onOpenTask={async (c) => {
            const task = due.tasks.find((t) => t.id === item.taskId) || await getTaskOnce(item.taskId).catch(() => null);
            close(item.id, c);
            if (task) setEditing(task); else toast.error('That task is no longer there.');
          }}
          onClose={(c) => close(item.id, c)}
        />
      )}
    </div>
  );
}

/** Approved, and not logged yet: say how long it took, or just close it. */
export function StartedRow({ item, userId, write, copy }) {
  const toast = useToast();
  const [hours, setHours] = useState('');
  const [busy, setBusy] = useState(false);
  const n = Number(hours);
  const run = async (fn) => {
    setBusy(true);
    try { await fn(); } catch (err) { toast.error(plainText(err, 'That did not work. Please try again.')); setBusy(false); }
  };
  const log = () => run(async () => {
    try {
      const task = await getTaskOnce(item.taskId);
      if (!task) throw new Error('gone');
      await logAssistantItem(userId, task, item, n);
      toast.success(`Logged ${n}h on “${task.title}”.`);
    } catch (err) {
      if (err.message === 'gone') throw plainError('That task is no longer there. Press Close instead.', err);
      console.error('[assistant]', err);
      throw taskError(err, 'Could not log that. Please try again.');
    }
  });
  const finish = () => run(async () => {
    await write(item.id, { status: 'done' }, 'Could not close it. Please try again.');
    toast.success('Closed without logging time.', { undo: () => updateAssistantItem(item.id, { status: 'approved' }) });
  });
  const copyText = async () => (await copy(item.body) ? toast.success('Copied.') : toast.error('Could not copy it.'));
  return (
    <li className="as-started">
      <span className="as-row-title">{item.title}</span>
      <span className="as-row-meta">{[KINDS[item.kind]?.label, item.projectName].filter(Boolean).join(' · ')}</span>
      <span className="as-started-tools">
        {item.taskId && <>
          <input className="input as-hours" type="number" min="0" step="0.25" value={hours} onChange={(e) => setHours(e.target.value)}
            placeholder="Hours" aria-label={`Hours spent on “${item.title}”`} />
          <button type="button" className="btn btn-sm" onClick={log} disabled={busy || !(n > 0)} aria-label={`Log the time for “${item.title}”`}>Log</button>
        </>}
        <button type="button" className="btn btn-sm btn-ghost" onClick={finish} disabled={busy} title="Finished, without logging time" aria-label={`Close “${item.title}” without logging time`}>Close</button>
        {item.body && <button type="button" className="btn btn-sm btn-ghost" onClick={copyText} aria-label={`Copy the text of “${item.title}”`}>Copy</button>}
      </span>
    </li>
  );
}
