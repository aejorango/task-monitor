// src/hooks/useAssistant.js — the assistant's list, and how its work gets made.
//
// `prepare(task)` is the one way: read everything written on the task, ask for
// its next step written out, and keep the answer in the bell. A click on a task
// calls it for that task; the plan calls it for every task in the bell.
//
// The plan runs by itself the first time the app is open at or after the chosen
// time. `claimAssistantDay` is what makes that once: two tabs, or a laptop and
// a desktop, both ask for the day and one of them gets it.
//
// Mounted once, by components/AssistantBell.jsx.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAllWorkspaceProjects, useAuth } from './useTasks';
import { useWorkspaces } from './useWorkspace';
import { openWorkspaces } from '../services/activeWorkspace';
import { useAiStatus } from './useAiStatus';
import {
  addAssistantItem, claimAssistantDay, finishAssistantDay, getAllTasksOnce, getAssistantItems, getAssistantItemsForTask,
  getTaskHistory, getTaskOnce, releaseAssistantDay, subscribeToAssistantItems, subscribeToDueTasks, todayLocal, updateAssistantItem,
} from '../services/firebase';
import { subscribeWithRetry } from '../services/claudeConnector';
import {
  MAX_ITEMS, dueDates, dueWork, isPlanTime, isoDay, itemStands, remindAtFor, staleItems, taskDossier, tasksToPrepare,
} from '../services/assistant';
import { prepareWork, rewriteDraft } from '../services/assistantAi';

const TICK_MS = 30_000;
/** Tasks prepared side by side, so a full list takes half as long. */
const AT_ONCE = 2;

export function useAssistant({ planTime }) {
  const { userId } = useAuth();
  // Not the archived ones: nothing in them is due any more.
  const { workspaces: joined } = useWorkspaces();
  const workspaces = useMemo(() => openWorkspaces(joined), [joined]);
  const { available, provider } = useAiStatus();
  const aiReady = available && !!provider && provider !== 'mock';

  const [items, setItems] = useState(null);      // null = not answered yet
  const [listError, setListError] = useState(null);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!userId) return undefined;
    return subscribeWithRetry(
      (onData, onError) => subscribeToAssistantItems(userId, (d) => { setListError(null); onData(d); }, (e) => { setListError(e); onError(e); }),
      (d) => { setItems(d); setNow(Date.now()); },
    );
  }, [userId]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  // The tasks due today, yesterday and tomorrow, live: one ticked off anywhere
  // leaves the bell by itself. Keyed on the day, so midnight turns the page.
  const today = isoDay(new Date(now));
  const wsKey = workspaces.map((w) => w.id).sort().join(',');
  const [dueRows, setDueRows] = useState(null);  // null = not answered yet
  const [dueError, setDueError] = useState(null);
  useEffect(() => {
    if (!userId || !wsKey) return undefined;
    return subscribeWithRetry(
      (onData, onError) => subscribeToDueTasks(wsKey.split(','), dueDates(today), (d) => { setDueError(null); onData(d); }, (e) => { setDueError(e); onError(e); }),
      setDueRows,
    );
  }, [userId, wsKey, today]);
  const due = useMemo(() => dueWork(dueRows || [], userId, today), [dueRows, userId, today]);
  const { projects } = useAllWorkspaceProjects();
  const projectNames = useMemo(() => Object.fromEntries(projects.map((p) => [p.id, p.name])), [projects]);
  // Prepared work for a task that is finished, or not due in these three days, is
  // not shown; the next plan closes it. Until the tasks have answered, none is.
  const shownItems = useMemo(() => {
    if (!dueRows) return (items || []).filter((i) => i.status !== 'pending');
    const done = new Set(dueRows.filter((t) => t.status === 'done').map((t) => t.id));
    return (items || []).filter((i) => itemStands(i, { due, isOpen: (id) => !done.has(id) }));
  }, [items, dueRows, due]);

  // Everybody I share a workspace with. Names go to the AI; addresses stay here.
  const { people, me, nameOf } = useMemo(() => {
    const byUid = {};
    for (const w of workspaces) for (const [uid, p] of Object.entries(w.memberProfiles || {})) byUid[uid] ||= p;
    return {
      me: byUid[userId]?.displayName || '',
      nameOf: (uid) => byUid[uid]?.displayName || '',
      people: Object.entries(byUid).filter(([uid, p]) => uid !== userId && p?.displayName)
        .map(([, p]) => ({ name: p.displayName, email: p.email || '' })),
    };
  }, [workspaces, userId]);

  const live = useRef({});
  useEffect(() => { live.current = { items, workspaces, people, me, nameOf, projects }; });

  // Tasks being prepared: 'queued' by the plan, or the promise of the one at work.
  const jobs = useRef(new Map());
  const [preparing, setPreparing] = useState(() => new Set());
  const [failed, setFailed] = useState({});      // taskId → why
  const sync = () => setPreparing(new Set(jobs.current.keys()));

  /** A task with everything ever written on it. */
  const readTask = useCallback(async (task) => {
    const cur = live.current;
    const [history, past] = await Promise.all([
      getTaskHistory(task, cur.workspaces.map((w) => w.id)), getAssistantItemsForTask(userId, task.id),
    ]);
    const project = cur.projects.find((p) => p.id === task.projectId) || null;
    const decided = past.filter((i) => i.status !== 'expired').sort((x, y) => String(x.date).localeCompare(String(y.date))).slice(-12);
    return { history, project, dossier: taskDossier({ task, project, history, past: decided, nameOf: cur.nameOf }) };
  }, [userId]);

  /** Read one task and put its next step in the bell. Asked twice, it is done once. */
  const prepare = useCallback((task, { slot = 0 } = {}) => {
    const going = jobs.current.get(task.id);
    if (going && going !== 'queued') return going;
    const job = (async () => {
      try {
        const known = await readTask(task);
        const { people: directory, me: name } = live.current;
        const item = await prepareWork({ task, ...known, directory, me: name });
        return await addAssistantItem(userId, { ...item, remindAt: remindAtFor(new Date(), slot) });
      } catch (err) {
        setFailed((f) => ({ ...f, [task.id]: err }));
        throw err;
      } finally {
        jobs.current.delete(task.id);
        sync();
      }
    })();
    jobs.current.set(task.id, job);
    setFailed((f) => ({ ...f, [task.id]: null }));
    sync();
    return job;
  }, [userId, readTask]);

  /** Change a draft as asked, knowing the task it is about. */
  const rewrite = useCallback(async (item, how) => {
    const task = await getTaskOnce(item.taskId).catch(() => null);
    const known = task ? await readTask(task).catch(() => null) : null;
    return await rewriteDraft(item, how, known?.dossier);
  }, [readTask]);

  const running = useRef(false);
  /** Prepare every task in the bell → { added, missed }, or null when another tab has the day. Throws when nothing worked. */
  const plan = useCallback(async ({ asked = false } = {}) => {
    if (running.current || !userId) return null;
    running.current = true;
    if (asked) setPlanning(true);
    const date = todayLocal();
    let claimed = false;
    try {
      claimed = await claimAssistantDay(userId, date);
      if (!claimed && !asked) return null;
      setPlanning(true);
      setPlanError(null);
      const cur = live.current;
      const [all, todays] = await Promise.all([getAllTasksOnce(cur.workspaces.map((w) => w.id)), getAssistantItems(userId, [date])]);
      const stale = staleItems(cur.items || [], all, userId, date);
      await Promise.all(stale.map((i) => updateAssistantItem(i.id, { status: 'expired' })));
      const kept = [...(cur.items || []), ...todays].filter((i) => !stale.some((x) => x.id === i.id));
      // Exactly the tasks the bell lists, in its order, and nothing else.
      const queue = tasksToPrepare(dueWork(all, userId, date).tasks, kept, date).slice(0, MAX_ITEMS);
      for (const t of queue) if (!jobs.current.has(t.id)) jobs.current.set(t.id, 'queued');
      sync();
      let added = 0;
      let missed = 0;
      let lastError = null;
      let next = 0;
      const worker = async () => {
        while (next < queue.length) {
          // Two failures and no success is the AI being away, not two hard tasks.
          if (missed >= AT_ONCE && !added) return;
          const slot = next;
          next += 1;
          const task = queue[slot];
          // Clicked in the meantime: that click prepared it.
          if (!jobs.current.has(task.id)) continue;
          try { await prepare(task, { slot }); added += 1; } catch (err) { console.warn('[assistant] could not prepare:', err); missed += 1; lastError = err; }
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, worker));
      if (lastError && !added) throw lastError;
      await finishAssistantDay(userId, date, added);
      return { added, missed };
    } catch (err) {
      setPlanError(err);
      if (claimed) await releaseAssistantDay(userId, date).catch(() => {});
      throw err;
    } finally {
      for (const [id, job] of jobs.current) if (job === 'queued') jobs.current.delete(id);
      sync();
      running.current = false;
      setPlanning(false);
    }
  }, [userId, prepare]);

  // The morning run. One try per day per tab: a failure says so in the panel
  // and waits for "Plan", rather than asking the AI again every half minute.
  const tried = useRef(null);
  const answered = items !== null;
  useEffect(() => {
    const today = todayLocal();
    if (!aiReady || !answered || !workspaces.length || tried.current === today) return;
    if (!isPlanTime(planTime, new Date(now))) return;
    tried.current = today;
    Promise.resolve().then(() => plan()).catch((err) => console.warn('[assistant] plan failed:', err));
  }, [aiReady, answered, workspaces.length, planTime, now, plan]);

  return { userId, items: shownItems, due, dueAnswered: dueRows !== null, projects, projectNames, answered, listError: listError || dueError, planning, planError, plan, prepare, preparing, failed, rewrite, aiReady, now };
}
