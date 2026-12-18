// src/components/AskAiView.jsx — "Ask AI": ask questions about your workspaces,
// projects and tasks in plain language, then keep the thread going.
//
// Every number, list row and metric is computed locally from live Firestore
// data by services/askAi.js — Claude only writes the prose summary, the
// "what I'd do next" list and the follow-up questions. That means the page
// still answers (with a locally written summary) when a company has no AI key.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTasks, useProjects, useAllActivities, useAllWorkspaceProjects, useAllWorkspaceTasks } from '../hooks/useTasks';
import { useWorkspaces, useActiveWorkspaceId, useViewWorkspace } from '../hooks/useWorkspace';
import Markdown from './Markdown';
import NotebookPicker from './NotebookPicker';
import { useKnowledgeStatus } from '../hooks/useKnowledgeStatus';
import {
  askNotebook as askMyNotebook, rateAsk, resolveNotebookFor, addSource,
} from '../services/knowledge';
import {
  SCOPES, THINKING, buildDigest, buildSuggestions, routeIntent, buildAnswer,
  narrate, isAiAvailable,
  looksLikeAction, parseAction, applyAction,
} from '../services/askAi';
import { PageActions, PageSubtitle } from './PageHeader';

const SCOPE_DEFAULT_INTENT = {
  Workspaces: { key: 'workspaces' },
  Projects:   { key: 'risk' },
  Tasks:      { key: 'people' },
};

export default function AskAiView() {
  const { tasks, loading: tasksLoading, userId, workspaceId } = useTasks();
  const { projects } = useProjects();
  const { activities } = useAllActivities();
  const { workspaces } = useWorkspaces();
  const { projects: allWorkspaceProjects } = useAllWorkspaceProjects();
  const { tasks: allWorkspaceTasks } = useAllWorkspaceTasks();
  const activeWorkspaceId = useActiveWorkspaceId();

  const [draft, setDraft]   = useState('');
  const [turns, setTurns]   = useState([]);
  const [scope, setScope]   = useState('Everything');
  // 'data' = the local digest + Claude narration; 'notebook' = ask the user's
  // own NotebookLM sources through the bridge.
  const [mode, setMode]     = useState('data');
  const seqRef  = useRef(0);
  const tailRef = useRef(null);
  const knowledge = useKnowledgeStatus();
  // One conversation per notebook, so a follow-up continues the same thread
  // instead of starting a fresh one (which would also DELETE the old one).
  const convoRef = useRef({});

  const activeWorkspace = useViewWorkspace();
  // Memoised: it feeds the digest's dependency array, and a fresh {} every
  // render would rebuild the whole digest on every keystroke.
  const memberProfiles = useMemo(
    () => activeWorkspace?.memberProfiles || {},
    [activeWorkspace],
  );

  const [notebookId, setNotebookId] = useState(null);
  const [notebookTitle, setNotebookTitle] = useState(null);
  // In "My data" mode the notebook can still be used as a retrieval step:
  // NotebookLM finds the material, Claude reasons over it together with the
  // live task data. On by default once a notebook is configured.
  const [groundOn, setGroundOn] = useState(true);
  // Default to the workspace's notebook, but never overwrite a manual pick.
  useEffect(() => {
    if (notebookId) return;
    const fromWs = resolveNotebookFor({ workspace: activeWorkspace });
    if (fromWs) {
      setNotebookId(fromWs);
      setNotebookTitle(activeWorkspace?.knowledge?.notebookTitle || null);
    }
  }, [activeWorkspace, notebookId]);

  // The notebook mode cannot be the active one if the bridge is not there.
  useEffect(() => {
    if (mode === 'notebook' && knowledge.probed && !knowledge.available) setMode('data');
  }, [mode, knowledge.probed, knowledge.available]);

  const digest = useMemo(() => buildDigest({
    tasks, projects, activities, workspaces,
    allWorkspaceProjects, allWorkspaceTasks,
    memberProfiles, activeWorkspaceId,
  }), [tasks, projects, activities, workspaces, allWorkspaceProjects, allWorkspaceTasks, memberProfiles, activeWorkspaceId]);

  // Keep a ref so `ask` always reads the freshest facts without re-binding.
  const digestRef = useRef(digest);
  useEffect(() => { digestRef.current = digest; }, [digest]);

  const suggestions = useMemo(() => buildSuggestions(digest), [digest]);
  const aiOn = isAiAvailable();

  // Scroll the newest turn into view as it lands.
  useEffect(() => {
    if (turns.length) tailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [turns.length]);

  const ask = async (question, intentOverride) => {
    const q = (question || '').trim();
    if (!q) return;
    const id = ++seqRef.current;
    const askedScope = scope;
    setTurns((prev) => [...prev, {
      id, q, scope: askedScope, thinking: true, mode,
      thinkingLabel: mode === 'notebook'
        // NotebookLM round-trips through a real browser session; a few
        // seconds of silence here is normal, so say so up front.
        ? 'Reading your notebook… this can take a minute'
        : THINKING[id % THINKING.length],
    }]);
    setDraft('');

    const started = Date.now();
    try {
      // ── Notebook mode: the answer comes from the user's own documents.
      if (mode === 'notebook') {
        if (!notebookId) {
          setTurns((prev) => prev.map((t) => (t.id === id
            ? { ...t, thinking: false, error: 'Pick a notebook first — see the picker above the question box.' }
            : t)));
          return;
        }
        const nbId = notebookId;
        const out = await askMyNotebook({
          notebook: nbId,
          question: q,
          conversationId: convoRef.current[nbId] || null,
          source: 'ask-ai',
          workspaceId,
        });
        if (out.conversationId) convoRef.current[nbId] = out.conversationId;
        setTurns((prev) => prev.map((t) => (t.id === id
          ? { ...t, thinking: false, ms: Date.now() - started, nb: { ...out, notebookId: nbId, notebookTitle } }
          : t)));
        return;
      }

      const d = digestRef.current;

      // A typed request to change something takes the write path: it comes
      // back as a proposal to confirm, never as a write. Suggestion cards and
      // follow-up chips always carry an intent, so they stay read-only.
      if (!intentOverride && looksLikeAction(q, d)) {
        const [out] = await Promise.all([
          parseAction({ question: q, digest: d, workspaceId, userId }),
          new Promise((r) => setTimeout(r, 400)),
        ]);
        setTurns((prev) => prev.map((t) => (t.id === id
          ? { ...t, thinking: false, proposal: out.proposal || null, clarify: out.clarify || null }
          : t)));
        return;
      }

      const intent = intentOverride || routeIntent(q, d) || SCOPE_DEFAULT_INTENT[askedScope] || null;
      const base = buildAnswer(intent, d, q);
      const grounding = (groundOn && knowledge.available && notebookId)
        ? { notebookId, workspaceId }
        : null;
      const [answer] = await Promise.all([
        narrate({ question: q, answer: base, digest: d, scope: askedScope, ground: grounding }),
        // Floor the "thinking" state so it never flashes when AI is off.
        new Promise((r) => setTimeout(r, 500)),
      ]);
      const ms = Date.now() - started;
      setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, thinking: false, answer, ms, intent } : t)));
    } catch (err) {
      console.error('[ask-ai]', err);
      setTurns((prev) => prev.map((t) => (t.id === id
        ? { ...t, thinking: false, error: err?.message || 'Something went wrong building that answer.' }
        : t)));
    }
  };

  const patchTurn = (id, patch) => setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  // Only reached from the Confirm button on a proposal card.
  const confirmAction = async (turn) => {
    patchTurn(turn.id, { applying: true, error: null });
    try {
      const receipt = await applyAction(turn.proposal, { userId, digest: digestRef.current });
      patchTurn(turn.id, { applying: false, applied: receipt });
    } catch (err) {
      console.error('[ask-ai] write failed', err);
      patchTurn(turn.id, { applying: false, error: err?.message || 'The write failed. Nothing was changed.' });
    }
  };
  const cancelAction = (turn) => patchTurn(turn.id, { cancelled: true });

  const submit = () => ask(draft);
  const onKey = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } };
  const hasThread = turns.length > 0;

  // The mode switch + notebook picker, shared by the hero and the sticky
  // composer so both surfaces stay in step.
  const modeBar = (tone) => (
    <>
      <div className="askai-mode-row">
        <span className={`askai-scope-label${tone === 'dark' ? '' : ' light'}`}>Ask</span>
        <button
          className={`askai-chip ${tone} ${mode === 'data' ? 'active' : ''}`}
          onClick={() => setMode('data')}
        >My data</button>
        {knowledge.available ? (
          <button
            className={`askai-chip ${tone} ${mode === 'notebook' ? 'active' : ''}`}
            onClick={() => setMode('notebook')}
            title="Answer from the sources in your NotebookLM notebook"
          >My notebook</button>
        ) : (
          <span className="askai-composer-hint" title={knowledge.hint || ''}>
            Notebook answers need the knowledge base —{' '}
            <a className="link" href="#/settings">set it up in Settings</a>
          </span>
        )}
      </div>
      {mode === 'data' && knowledge.available && notebookId && (
        <label className="askai-ground-toggle" title={`Retrieve from “${notebookTitle || notebookId}” before answering`}>
          <input type="checkbox" checked={groundOn} onChange={(e) => setGroundOn(e.target.checked)} />
          <span>Ground with my notebook{notebookTitle ? ` (${notebookTitle})` : ''}</span>
        </label>
      )}
      {mode === 'notebook' && (
        <div className="askai-notebook-pick">
          <NotebookPicker
            label="Notebook"
            value={notebookId}
            title={notebookTitle}
            required
            onChange={(id, title) => { setNotebookId(id); setNotebookTitle(title); }}
          />
        </div>
      )}
    </>
  );

  return (
    <div className="askai">
      <PageSubtitle>
        <span className="askai-beta">BETA</span>
        {hasThread
          ? `${turns.length} ${turns.length === 1 ? 'question' : 'questions'} in this thread · scope: ${scope.toLowerCase()}`
          : 'Ask in plain language about your workspaces, projects and tasks.'}
      </PageSubtitle>
      {hasThread && (
        <PageActions>
          <button className="cmd" onClick={() => { setTurns([]); setDraft(''); seqRef.current = 0; }} aria-label="New thread" title="New thread">
            New
          </button>
        </PageActions>
      )}

      {/* ── Empty state: hero prompt + suggestions ─────────── */}
      {!hasThread && (
        <>
          <div className="askai-hero">
            <div className="askai-hero-glow" aria-hidden="true" />
            <div className="askai-hero-inner">
              <span className="askai-hero-eyebrow"><SparkIcon size={13} /> Ask anything</span>
              <h2 className="askai-hero-title">What do you want to know about your work?</h2>
              <p className="askai-hero-sub">
                Ask in plain language about your workspaces, projects and tasks — then keep the
                conversation going with follow-up messages.
              </p>

              {modeBar('dark')}

              <div className="askai-scope-row" hidden={mode === 'notebook'}>
                <span className="askai-scope-label">Scope</span>
                {SCOPES.map((s) => (
                  <button
                    key={s}
                    className={`askai-chip dark ${s === scope ? 'active' : ''}`}
                    onClick={() => setScope(s)}
                  >{s}</button>
                ))}
              </div>

              <div className="askai-prompt">
                <SearchIcon />
                <input
                  className="askai-prompt-input"
                  type="text"
                  placeholder={mode === 'notebook'
                    ? 'e.g. What does the SBLAF policy say about co-borrowers?'
                    : 'e.g. Which projects are at risk and why?'}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={onKey}
                  aria-label="Ask a question about your work"
                />
                <button className="askai-ask-btn" onClick={submit} disabled={!draft.trim()}>
                  Ask <ArrowIcon />
                </button>
              </div>

              <div className="askai-hero-foot">
                <span>↵ to ask</span>
                <span>
                  {aiOn ? 'Reads live data across ' : 'Computed from live data across '}
                  {digest.counts.workspaces} {digest.counts.workspaces === 1 ? 'workspace' : 'workspaces'} ·{' '}
                  {digest.counts.projects} {digest.counts.projects === 1 ? 'project' : 'projects'} ·{' '}
                  {digest.counts.tasks} {digest.counts.tasks === 1 ? 'task' : 'tasks'}
                  {tasksLoading ? ' · loading…' : ''}
                </span>
              </div>
            </div>
          </div>

          {!aiOn && (
            <p className="askai-note">
              AI narration is off for your account, so answers are written from your data locally.
              An admin can connect one in Settings.
            </p>
          )}

          <div className="askai-section-head">
            <span>Try one of these</span>
            <div className="askai-rule" />
          </div>
          <div className="askai-suggestions">
            {suggestions.map((s, i) => (
              <button key={s.q} className="askai-sugg" onClick={() => ask(s.q, s.intent)}>
                <span className={`askai-sugg-icon ${i % 2 ? 'accent' : ''}`}>{s.icon}</span>
                <span className="askai-sugg-body">
                  <span className="askai-sugg-q">{s.q}</span>
                  <span className="askai-sugg-tag">{s.tag}</span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      {/* ── Conversation transcript ─────────────────────────── */}
      {hasThread && (
        <div className="askai-thread">
          {turns.map((t, i) => (
            <Turn
              key={t.id}
              turn={t}
              aiOn={aiOn}
              onAsk={ask}
              onConfirm={confirmAction}
              onCancel={cancelAction}
              tailRef={i === turns.length - 1 ? tailRef : null}
            />
          ))}
        </div>
      )}

      {/* ── Sticky composer (thread mode) ───────────────────── */}
      {hasThread && (
        <div className="askai-composer">
          <div className="askai-composer-top">
            {modeBar('light')}
            {mode === 'data' && (
              <>
                <span className="askai-scope-label light">Scope</span>
                {SCOPES.map((s) => (
                  <button
                    key={s}
                    className={`askai-chip light ${s === scope ? 'active' : ''}`}
                    onClick={() => setScope(s)}
                  >{s}</button>
                ))}
              </>
            )}
            <span className="askai-composer-hint">
              {mode === 'notebook'
                ? 'Follow-ups continue the same notebook conversation'
                : "Follow-ups keep the thread's context"}
            </span>
          </div>
          <div className="askai-composer-bar">
            <ChatIcon />
            <input
              className="askai-composer-input"
              type="text"
              placeholder="Ask a follow-up…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKey}
              aria-label="Ask a follow-up"
            />
            <button className="askai-send" onClick={submit} disabled={!draft.trim()} aria-label="Send">
              <SendIcon />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── an answer from the user's own NotebookLM sources ────── */

// Read like a chat message: the answer as text, its sources as one quiet list
// under it (an answer from documents is only as good as being able to check
// them), and the tools as a row of plain words.
function NotebookAnswer({ nb, question }) {
  const [rated, setRated] = useState(null);       // true | false | null
  const [copied, setCopied] = useState(false);
  const [saveState, setSaveState] = useState(null); // null | 'saving' | 'saved' | error string

  const rate = async (helpful) => {
    const next = rated === helpful ? null : helpful;
    setRated(next);
    // The rating lives in the bridge's local log. It is never sent to Google.
    if (nb.askId) { try { await rateAsk(nb.askId, next); } catch (err) { console.error(err); } }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(nb.answer || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (err) { console.error(err); }
  };

  // Push the answer back into the notebook it came from, so the next question
  // can cite it. One add at a time — Google processes each source.
  const saveAsSource = async () => {
    if (saveState === 'saving') return;
    setSaveState('saving');
    try {
      await addSource(nb.notebookId, {
        kind: 'text',
        title: `${question.slice(0, 80)} — ${new Date().toISOString().slice(0, 10)}`,
        text: nb.answer,
      });
      setSaveState('saved');
    } catch (err) {
      setSaveState(err.message || String(err));
    }
  };

  return (
    <>
      <Markdown src={nb.answer || '_The notebook returned an empty answer._'} className="askai-msg markdown" />

      {nb.citations?.length > 0 && (
        <ol className="askai-cites" aria-label="Sources">
          {nb.citations.map((c, i) => (
            <li key={c.sourceId || `${c.title}-${i}`}>
              {c.url
                ? <a className="link" href={c.url} target="_blank" rel="noreferrer noopener">{c.title}</a>
                : <span>{c.title}</span>}
            </li>
          ))}
        </ol>
      )}

      <div className="askai-tools">
        <span className="askai-tools-note">From {nb.notebookTitle || 'your notebook'}</span>
        <button className={`askai-tool${rated === true ? ' on' : ''}`} onClick={() => rate(true)}>Helpful</button>
        <button className={`askai-tool${rated === false ? ' on' : ''}`} onClick={() => rate(false)}>Not helpful</button>
        <button className="askai-tool" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        <button className="askai-tool" onClick={saveAsSource} disabled={saveState === 'saving'}>
          {saveState === 'saving' ? 'Adding…' : saveState === 'saved' ? 'In notebook' : 'Save to notebook'}
        </button>
      </div>
      {saveState && saveState !== 'saving' && saveState !== 'saved' && (
        <p className="field-note is-error" role="alert">{saveState}</p>
      )}
    </>
  );
}

/* ── one question + its answer, as a chat ────────────────── */

// A question is a bubble on the right; the answer is plain text on the left —
// what was asked, answered, and nothing else. The metric strip, the item
// table, "What I'd do next", "Based on" and the follow-up chips were removed on
// request: they filled the thread with boxes nobody had asked for. Two things
// stay because they are about whether to trust the answer — a search still
// lists what it found (that IS the answer), and a failed grounding still says
// so rather than passing for a clean one.
function Turn({ turn, aiOn, onAsk, onConfirm, onCancel, tailRef }) {
  const a = turn.answer;
  const isSearch = typeof a?.key === 'string' && a.key.startsWith('search:');
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(a?.summary || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (err) { console.error('copy failed', err); }
  };

  return (
    <div className="askai-turn" ref={tailRef}>
      <div className="askai-q-row">
        <div className="askai-q">{turn.q}</div>
      </div>

      <div className="askai-a-row">
        {turn.thinking && (
          <div className="askai-thinking" role="status">
            <span className="askai-dots" aria-hidden="true"><i /><i /><i /></span>
            <span>{turn.thinkingLabel}</span>
          </div>
        )}

        {turn.error && (
          <p className="askai-msg askai-msg-error" role="alert">Could not answer that. {turn.error}</p>
        )}

        {turn.clarify && <p className="askai-msg">{turn.clarify}</p>}

        {turn.proposal && !turn.applied && !turn.cancelled && (
          <ProposalCard
            proposal={turn.proposal}
            applying={turn.applying}
            onConfirm={() => onConfirm(turn)}
            onCancel={() => onCancel(turn)}
          />
        )}

        {turn.cancelled && !turn.applied && (
          <p className="askai-msg">Cancelled — nothing was written.</p>
        )}

        {turn.applied && <ReceiptCard proposal={turn.proposal} receipt={turn.applied} />}

        {turn.nb && <NotebookAnswer nb={turn.nb} question={turn.q} />}

        {a && (
          <>
            <Markdown src={a.summary} className="askai-msg markdown" />

            {isSearch && a.items?.length > 0 && (
              <ul className="askai-matches">
                {a.items.map((it, i) => (
                  <li key={`${it.title}-${i}`}>
                    {it.taskId ? (
                      // A real <a> so it can be middle-clicked or copied.
                      <a
                        className="link"
                        href={`#/board/${it.projectId || 'all'}`}
                        onClick={(e) => { e.preventDefault(); openTask(it); }}
                      >{it.title}</a>
                    ) : it.title}
                    {it.meta && <span className="askai-match-meta"> · {it.meta}</span>}
                  </li>
                ))}
              </ul>
            )}

            {a.groundDegraded && (
              <p className="field-note is-warning">Not grounded in your notebook: {a.groundDegraded}</p>
            )}

            <div className="askai-tools">
              {a.grounding && (
                <span
                  className="askai-tools-note"
                  title="Answered with material retrieved from your NotebookLM notebook"
                >
                  Grounded · {a.grounding.citations?.length || 0} source{(a.grounding.citations?.length || 0) === 1 ? '' : 's'}
                </span>
              )}
              {!aiOn && <span className="askai-tools-note">Written from your data — AI is off</span>}
              <button className="askai-tool" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
              <button className="askai-tool" onClick={() => onAsk(turn.q, turn.intent)}>Retry</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ── write actions: confirm, then receipt ────────────────── */

const OP_TONE = { create: 'green', update: 'amber', delete: 'red' };

function ProposalCard({ proposal, applying, onConfirm, onCancel }) {
  return (
    <div className="askai-card askai-proposal" data-op={proposal.op}>
      <div className="askai-proposal-head">
        <span className="askai-badge" data-tone={OP_TONE[proposal.op] || 'amber'}>{proposal.title}</span>
        <span className="askai-answer-meta">Review it — nothing is written until you confirm.</span>
      </div>

      <dl className="askai-proposal-fields">
        {proposal.fields.map((f) => (
          <div key={f.label} className="askai-proposal-field">
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>

      {proposal.warnings?.map((w) => (
        <p key={w} className="askai-proposal-warn">⚠ {w}</p>
      ))}

      <div className="askai-proposal-actions">
        <button className="askai-confirm" onClick={onConfirm} disabled={applying}>
          {applying ? 'Writing…' : '✓ Confirm'}
        </button>
        <button className="askai-cancel" onClick={onCancel} disabled={applying}>Cancel</button>
      </div>
    </div>
  );
}

const OP_DONE = { create: 'Created', update: 'Updated', delete: 'Deleted' };

function ReceiptCard({ proposal, receipt }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(receipt.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (err) { console.error('copy failed', err); }
  };
  // In-app navigation: set the hash, then ask the Board to open the task —
  // the same handshake global search uses.
  const open = (e) => {
    e.preventDefault();
    window.location.hash = receipt.hash;
    if (receipt.taskId && receipt.hash.startsWith('#/board')) {
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('task-monitor:open-task', { detail: { taskId: receipt.taskId } }));
      }, 60);
    }
  };
  return (
    <div className="askai-card askai-receipt">
      <div className="askai-receipt-head">
        <span className="askai-badge" data-tone={proposal.op === 'delete' ? 'red' : 'green'}>
          {OP_DONE[proposal.op]} {proposal.entity}
        </span>
        <strong className="askai-receipt-label">{receipt.label}</strong>
      </div>
      <div className="askai-receipt-link">
        <a href={receipt.url} onClick={open}>{receipt.url}</a>
        <button className="askai-fb" onClick={copy}>{copied ? '✓ Copied' : '⧉ Copy link'}</button>
      </div>
    </div>
  );
}

// Opens a result row's task: switch the Board to its project, then ask the
// Board to open the editor. Same handshake the global search uses.
function openTask(it) {
  window.location.hash = `#/board/${it.projectId || 'all'}`;
  setTimeout(() => {
    window.dispatchEvent(new CustomEvent('task-monitor:open-task', { detail: { taskId: it.taskId } }));
  }, 60);
}

/* ── icons ───────────────────────────────────────────────── */

function SparkIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3 13.6 8.4 19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6z" />
      <path d="M18 16.5 18.7 18.8 21 19.5l-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7z" />
    </svg>
  );
}
function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.5" y2="16.5" />
    </svg>
  );
}
function ArrowIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h13" /><path d="M13 6l6 6-6 6" />
    </svg>
  );
}
function ChatIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}
function SendIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4z" />
    </svg>
  );
}
