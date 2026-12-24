// src/hooks/useAssistant.js — the assistant's list, and the once-a-day plan
// that fills it.
//
// The plan runs in the app, the first time it is open at or after the chosen
// time. `claimAssistantDay` is what makes it once: two tabs, or a laptop and a
// desktop, both ask for the day and one of them gets it. Tasks, projects and
// goals are read ONCE for it rather than held open all day.
//
// Mounted once, by components/AssistantBell.jsx.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './useTasks';
import { getActiveWorkspaceId, useWorkspaces } from './useWorkspace';
import { useAiStatus } from './useAiStatus';
import {
  addAssistantItem, claimAssistantDay, finishAssistantDay, getAssistantContext, getAssistantItems,
  releaseAssistantDay, subscribeToAssistantItems, todayLocal,
} from '../services/firebase';
import { addDaysISO } from '../services/recurrence';
import { subscribeWithRetry } from '../services/claudeConnector';
import { MAX_ITEMS, isMyWork, isPlanTime } from '../services/assistant';
import { pickWork, writeDraft } from '../services/assistantAi';

const TICK_MS = 30_000;

export function useAssistant({ planTime }) {
  const { userId } = useAuth();
  const { workspaces } = useWorkspaces();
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

  // Everybody I share a workspace with. Names go to the AI; addresses stay here.
  const { people, me } = useMemo(() => {
    const byUid = {};
    for (const w of workspaces) for (const [uid, p] of Object.entries(w.memberProfiles || {})) byUid[uid] ||= p;
    return {
      me: byUid[userId]?.displayName || '',
      people: Object.entries(byUid).filter(([uid, p]) => uid !== userId && p?.displayName)
        .map(([, p]) => ({ name: p.displayName, email: p.email || '' })),
    };
  }, [workspaces, userId]);

  const running = useRef(false);
  const live = useRef({});
  useEffect(() => { live.current = { items, workspaces, people, me }; });

  /** → how many items were added, or null when another tab has the day. Throws when it fails. */
  const plan = useCallback(async ({ asked = false } = {}) => {
    if (running.current || !userId) return null;
    running.current = true;
    const date = todayLocal();
    let claimed = false;
    try {
      claimed = await claimAssistantDay(userId, date);
      if (!claimed && !asked) return null;
      setPlanning(true);
      setPlanError(null);
      const cur = live.current;
      const room = MAX_ITEMS - (cur.items || []).filter((i) => i.status === 'pending').length;
      let added = 0;
      if (room > 0) {
        const at = new Date();
        const week = Array.from({ length: 7 }, (_, i) => addDaysISO(date, -i));
        const [ctx, recent] = await Promise.all([
          getAssistantContext(cur.workspaces.map((w) => w.id)), getAssistantItems(userId, week),
        ]);
        const tasks = ctx.tasks.filter((t) => isMyWork(t, userId));
        const projectsById = Object.fromEntries(ctx.projects.map((p) => [p.id, p]));
        const picks = tasks.length || ctx.goals.length ? await pickWork({
          tasks, projectsById, goals: ctx.goals, recent, now: at, room, me: cur.me,
          people: cur.people.map((p) => p.name), directory: cur.people, fallbackWorkspaceId: getActiveWorkspaceId(),
        }) : [];
        for (const item of picks) {
          const task = tasks.find((t) => t.id === item.taskId) || null;
          let draft = {};
          // One draft that could not be written must not lose the other four:
          // the item is kept blank, and the pop-up asks for the words.
          try { draft = await writeDraft(item, { task, project: projectsById[item.projectId], me: cur.me }); }
          catch (err) { console.warn('[assistant] draft failed:', err); }
          await addAssistantItem(userId, { subject: '', body: '', ...item, ...draft });
          added += 1;
        }
      }
      await finishAssistantDay(userId, date, added);
      return added;
    } catch (err) {
      setPlanError(err);
      if (claimed) await releaseAssistantDay(userId, date).catch(() => {});
      throw err;
    } finally {
      running.current = false;
      setPlanning(false);
    }
  }, [userId]);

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

  return { userId, items: items || [], answered, listError, planning, planError, plan, aiReady, now, people };
}
