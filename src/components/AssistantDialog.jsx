// src/components/AssistantDialog.jsx — one piece of prepared work, and the
// decision about it: Approve, Modify, Later or Decline. AssistantPreparing is
// the same window a moment earlier, while the task is still being read.
//
// It draws and it asks; it writes nothing. Every decision is handed back, and
// components/AssistantBell.jsx does it. The first thing focus lands on is the
// close button, never Approve: this opens by itself, and a key pressed for
// something else must not send work on its way.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from './Dialog';
import { plainText } from '../services/access';
import { KINDS, LATER, blockedBecause, fromLocalInput, laterAt, toLocalInput, whenLabel } from '../services/assistant';

const FIELDS = ['to', 'subject', 'body', 'planStart', 'planEnd', 'remindAt'];
const pickFields = (item) => Object.fromEntries(FIELDS.map((k) => [k, item[k] ?? '']));

/** What it was prepared from, so the person knows how far to trust it. */
function readLine({ readLogs, readComments }) {
  if (readLogs === undefined) return '';
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  if (!readLogs && !readComments) return ' Prepared from the task itself: nothing has been logged or said on it yet.';
  return ` Prepared after reading ${n(readLogs, 'log entry', 'log entries')} and ${n(readComments || 0, 'comment', 'comments')} on the task.`;
}

export default function AssistantDialog({
  item, waiting = 1, now, aiReady = false,
  onApprove, onSave, onDecline, onLater, onRewrite, onOpenTask, onClose,
}) {
  const [form, setForm] = useState(() => pickFields(item));
  const [editing, setEditing] = useState(false);
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(null);       // which button is working
  const [error, setError] = useState('');
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(''); };

  const changes = () => {
    const before = pickFields(item);
    return Object.fromEntries(FIELDS.filter((k) => form[k] !== before[k]).map((k) => [k, form[k]]));
  };

  const run = async (name, fn) => {
    setBusy(name); setError('');
    try { await fn(); } catch (err) { setError(plainText(err, 'That did not work. Please try again.')); }
    finally { setBusy(null); }
  };

  // Closing keeps what was typed: it goes back to the bell as it now reads.
  // Read through a ref, because the shell moves focus whenever onClose changes.
  const latest = useRef(null);
  useEffect(() => { latest.current = () => onClose(changes()); });
  const close = useCallback(() => latest.current?.(), []);

  const kind = KINDS[item.kind];
  const written = item.kind === 'email' || item.kind === 'document';
  const blocked = blockedBecause({ ...item, ...form });
  const id = `as-${item.id}`;

  const approve = () => (blocked ? setError(blocked) : run('approve', () => onApprove(changes())));
  const save = () => run('save', async () => { await onSave(changes()); setEditing(false); });
  const rewrite = () => run('rewrite', async () => {
    const next = await onRewrite({ ...item, ...form }, ask.trim());
    setForm((f) => ({ ...f, ...next }));
    setAsk('');
  });

  return createPortal(
    <Modal title={item.title} wide className="as-dialog" onClose={close}
      footer={<>
        <button type="button" className="btn btn-danger" onClick={() => run('decline', onDecline)} disabled={!!busy}>Decline</button>
        <label className="as-later">
          <span className="sr-only">Remind me later</span>
          <select className="select" value="" disabled={!!busy}
            onChange={(e) => { const at = laterAt(e.target.value); run('later', () => onLater(at, changes())); }}>
            <option value="" disabled>Later…</option>
            {LATER.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
        <span className="as-spring" />
        {editing
          ? <button type="button" className="btn" onClick={save} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
          : <button type="button" className="btn" onClick={() => setEditing(true)} disabled={!!busy}>Modify</button>}
        <button type="button" className="btn btn-primary" onClick={approve} disabled={!!busy}>
          {busy === 'approve' ? 'Working…' : kind.approve}
        </button>
      </>}
    >
      <button type="button" className="as-close" onClick={close} aria-label="Close. It stays in the bell." title="Close. It stays in the bell.">×</button>
      <p className="as-meta">
        <span className="as-kind">{kind.label}</span>
        {item.projectName && <span>{item.projectName}</span>}
        <span>{item.postponed && item.remindAt > now ? `Set for ${whenLabel(item.remindAt, new Date(now))}` : 'Ready now'}</span>
        {waiting > 1 && <span>{waiting - 1} more waiting</span>}
      </p>
      {item.taskId && item.taskTitle && (
        <p className="as-task">For <button type="button" className="as-link" onClick={() => onOpenTask(changes())}>{item.taskTitle}</button></p>
      )}
      {item.stands && <p className="as-why">{item.stands}</p>}
      {item.why && <p className="as-why">{item.why}</p>}

      {!editing && (
        <div className="as-work">
          {item.kind === 'email' && (
            <dl className="as-head">
              <dt>To</dt><dd>{form.to || (item.toName ? `${item.toName} (no address yet; add it here or in Gmail)` : 'Nobody yet. Add the address here or in Gmail.')}</dd>
              <dt>Subject</dt><dd>{form.subject || 'No subject yet'}</dd>
            </dl>
          )}
          {written && (form.body
            ? <div className="as-body">{form.body}</div>
            : <p className="as-blank">The draft could not be written. Press Modify to write it, or to ask the AI again.</p>)}
          {item.kind === 'schedule' && (
            <dl className="as-head">
              {form.planStart && <><dt>Start</dt><dd>{form.planStart}</dd></>}
              <dt>Due</dt><dd>{form.planEnd}</dd>
            </dl>
          )}
          {item.kind === 'report' && <p className="as-body">Status report for {item.projectName || 'this workspace'}: where the work stands, what is late, and the hours logged.</p>}
        </div>
      )}

      {editing && (
        <div className="as-form">
          {item.kind === 'email' && <>
            <label className="as-field" htmlFor={`${id}-to`}><span>To</span>
              <input id={`${id}-to`} className="input" value={form.to} onChange={set('to')} placeholder={item.toName ? `${item.toName}’s email address` : 'Email address'} autoComplete="off" />
            </label>
            <label className="as-field" htmlFor={`${id}-subject`}><span>Subject</span>
              <input id={`${id}-subject`} className="input" value={form.subject} onChange={set('subject')} />
            </label>
          </>}
          {written && (
            <label className="as-field" htmlFor={`${id}-body`}><span>{item.kind === 'email' ? 'Message' : 'Prompt for Claude'}</span>
              <textarea id={`${id}-body`} className="textarea" rows={10} value={form.body} onChange={set('body')} />
            </label>
          )}
          {written && aiReady && (
            <div className="as-ask">
              <input className="input" value={ask} onChange={(e) => setAsk(e.target.value)} disabled={!!busy}
                aria-label="Tell the AI what to change" placeholder="Tell the AI what to change, e.g. make it shorter"
                onKeyDown={(e) => { if (e.key === 'Enter' && ask.trim()) { e.preventDefault(); rewrite(); } }} />
              <button type="button" className="btn" onClick={rewrite} disabled={!!busy || !ask.trim()}>{busy === 'rewrite' ? 'Changing…' : 'Change'}</button>
            </div>
          )}
          {item.kind === 'schedule' && (
            <div className="as-pair">
              <label className="as-field" htmlFor={`${id}-start`}><span>Start</span>
                <input id={`${id}-start`} type="date" className="input" value={form.planStart} onChange={set('planStart')} />
              </label>
              <label className="as-field" htmlFor={`${id}-end`}><span>Due</span>
                <input id={`${id}-end`} type="date" className="input" value={form.planEnd} onChange={set('planEnd')} />
              </label>
            </div>
          )}
          <label className="as-field as-field-when" htmlFor={`${id}-when`}><span>Remind me at</span>
            <input id={`${id}-when`} type="datetime-local" className="input" value={toLocalInput(form.remindAt || now)}
              onChange={(e) => { const at = fromLocalInput(e.target.value); if (at) setForm((f) => ({ ...f, remindAt: at })); }} />
          </label>
        </div>
      )}

      <p className="as-hint">{kind.hint}{readLine(item)}</p>
      {error && <p className="as-error" role="alert">{error}</p>}
    </Modal>,
    document.body,
  );
}

/** The window while the work is being made, or why it could not be. */
export function AssistantPreparing({ task, left = 1, problem = '', onRetry, onOpenTask, onClose }) {
  const latest = useRef(onClose);
  useEffect(() => { latest.current = onClose; });
  const close = useCallback(() => latest.current?.(), []);
  return createPortal(
    <Modal title={task ? task.title : 'Preparing your work'} wide className="as-dialog" onClose={close}
      footer={<>
        {task && <button type="button" className="btn" onClick={onOpenTask}>Open task</button>}
        <span className="as-spring" />
        {problem && onRetry && <button type="button" className="btn btn-primary" onClick={onRetry}>Try again</button>}
      </>}
    >
      <button type="button" className="as-close" onClick={close} aria-label="Close. It goes on in the bell." title="Close. It goes on in the bell.">×</button>
      {problem
        ? <p className="as-error" role="alert">{problem}</p>
        : <div role="status">
          <p className="as-why">{task
            ? 'Reading everything on this task: its description, activity log, comments and linked tasks.'
            : `Reading the history of ${left === 1 ? 'your task' : `${left} tasks`} and preparing the next step for each.`}</p>
          <p className="as-why">The work opens here for you to approve, modify or decline. This usually takes under a minute. You can close this and carry on.</p>
          <div className="as-progress" aria-hidden="true"><span /></div>
        </div>}
    </Modal>,
    document.body,
  );
}
