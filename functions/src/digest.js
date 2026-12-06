// functions/src/digest.js — what goes in the daily reminder email, and how it
// reads. Pure: no firebase-admin, no nodemailer, no network, so `node --test`
// can drive every rule in it (digest.test.mjs).
//
// The request was three buckets, in this order: everything due TODAY, what is
// due TOMORROW, and the top five still-pending items from LAST WEEK. The
// scheduled function in ../dailyDigest.js does the reading and the sending;
// everything about *which* tasks and *what the email says* is here.
//
// Two honesty rules carry over from the app and are the reason several of the
// decisions below look fussier than they need to:
//
//   · Never invent a number. "Top 5" is a cut, so the email says what it cut
//     from — "5 of 12" — rather than letting five look like all of them.
//   · Never send an empty one. A daily email that arrives with nothing in it
//     is a daily email people stop opening, and then the one that matters is
//     missed too. `digestIsEmpty` is what the sender checks.

/** The "top N" of the last-week bucket, as asked for. */
export const DIGEST_SIZE = 5;

/** How far back "last week" reaches, in days before today. */
export const LAST_WEEK_DAYS = 7;

// The status words are the app's own (`STATUS_TEXT` in services/boardScope.js).
// They are repeated rather than imported because only `functions/` is uploaded
// to Cloud Functions — `src/` is not there at runtime. If the board's wording
// changes, this has to change with it: an email that calls a task something
// the board does not is a sixth surface disagreeing with the other five.
export const STATUS_TEXT = {
  todo: 'Not started',
  doing: 'Working on it',
  review: 'In review',
  done: 'Done',
};

const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };

/* ── dates: YYYY-MM-DD strings on a named calendar ─────────────────────── */

/**
 * `date` as YYYY-MM-DD in `timeZone`.
 *
 * The function runs in UTC but the app's dates are Manila calendar days
 * (`todayLocal()` in the client). Formatting against the zone is what keeps
 * "due today" meaning the same day in both places — `toISOString()` would
 * hand back yesterday for the whole Manila morning.
 */
export function isoInZone(date, timeZone = 'Asia/Manila') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function parseISO(s) {
  if (!s || typeof s !== 'string') return null;
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(iso, n) {
  const d = parseISO(iso);
  if (!d) return null;
  d.setUTCDate(d.getUTCDate() + n);
  return isoInZone(d, 'UTC');
}

/** Whole days from `a` to `b`; positive when `b` is later. */
export function daysBetween(a, b) {
  const da = parseISO(a);
  const db = parseISO(b);
  if (!da || !db) return 0;
  return Math.round((db - da) / 86_400_000);
}

/** The four dates the three buckets are cut on. */
export function digestWindow(today) {
  return {
    today,
    tomorrow: addDays(today, 1),
    weekStart: addDays(today, -LAST_WEEK_DAYS),
    weekEnd: addDays(today, -1),
  };
}

/* ── which tasks ───────────────────────────────────────────────────────── */

/** Still work: not finished, not in the bin, not filed away. */
export function isOpen(task) {
  if (!task) return false;
  if (task.status === 'done') return false;
  return !task.deleted && !task.archived;
}

/**
 * Is this task one of mine?
 *
 * Two ways, and the second is the one that matters in practice. **Assigned to
 * me** is obvious. **Unassigned and created by me** is the common case this
 * originally missed: nobody assigns a task to themselves in a tool they mostly
 * use alone, so most tasks here carry `assignedTo: []` — on the day this was
 * written, five of the eight open tasks in the window did, and every one of
 * them reached nobody. The board shows them, so an email that claims to
 * remind you about your work has to as well.
 *
 * A task assigned to somebody ELSE is not mine even if I created it: handing
 * work over is exactly what assigning means. And an unassigned task somebody
 * else created is theirs, not everyone's — otherwise one person's note to self
 * lands in twenty inboxes.
 */
export function isMine(task, uid) {
  if (!task || !uid) return false;
  const assignees = Array.isArray(task.assignedTo) ? task.assignedTo : [];
  if (assignees.length > 0) return assignees.includes(uid);
  const external = Array.isArray(task.assignedToExternal) ? task.assignedToExternal : [];
  // Given to a name that is not an account yet — somebody has taken it on,
  // and it is not the creator's any more.
  if (external.length > 0) return false;
  return task.userId === uid;
}

function priorityRank(p) {
  const r = PRIORITY_RANK[String(p || '').toLowerCase()];
  return r === undefined ? PRIORITY_RANK.medium : r;
}

function byPriorityThenTitle(a, b) {
  return priorityRank(a.priority) - priorityRank(b.priority)
      || String(a.title || '').localeCompare(String(b.title || ''));
}

/**
 * Order for the last-week bucket: most overdue first, then priority, then
 * title. The same order the in-app alert queue uses (`buildAlertQueue` in
 * services/dueAlerts.js) — "top 5" has to mean the same five whichever
 * surface a person looks at.
 */
export function byMostOverdue(today) {
  return (a, b) => {
    const late = daysBetween(b.plan?.endDate, today) - daysBetween(a.plan?.endDate, today);
    return late || byPriorityThenTitle(a, b);
  };
}

/**
 * The three buckets, from one person's tasks.
 *
 * `tasks` is already this person's — the sender groups by assignee before
 * calling, so nothing here needs to know about users or workspaces.
 */
export function buildDigest(tasks = [], { today } = {}) {
  const w = digestWindow(today);
  const dated = tasks.filter((t) => isOpen(t) && t.plan?.endDate);

  const lastWeek = dated
    .filter((t) => t.plan.endDate >= w.weekStart && t.plan.endDate <= w.weekEnd)
    .sort(byMostOverdue(today));

  return {
    today: w.today,
    tomorrow: w.tomorrow,
    weekStart: w.weekStart,
    weekEnd: w.weekEnd,
    dueToday: dated.filter((t) => t.plan.endDate === w.today).sort(byPriorityThenTitle),
    dueTomorrow: dated.filter((t) => t.plan.endDate === w.tomorrow).sort(byPriorityThenTitle),
    pendingLastWeek: lastWeek.slice(0, DIGEST_SIZE),
    // What the "top 5" was cut from. The email prints it whenever it is more
    // than five, so the cut is visible rather than implied.
    pendingLastWeekTotal: lastWeek.length,
  };
}

/** Nothing in any bucket — the sender skips these rather than mailing a blank. */
export function digestIsEmpty(d) {
  return !d
    || (d.dueToday.length === 0
     && d.dueTomorrow.length === 0
     && d.pendingLastWeek.length === 0);
}

/* ── how it reads ──────────────────────────────────────────────────────── */

/** "Mon 8 Dec" — short, unambiguous, and not a number that reads as a count. */
export function prettyDate(iso) {
  const d = parseISO(iso);
  if (!d) return iso || '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short',
  }).format(d);
}

/** "3 days late" / "due today" — said once, in words, never as a bare date. */
export function lateness(task, today) {
  const late = daysBetween(task.plan?.endDate, today);
  if (late > 0) return `${late} day${late === 1 ? '' : 's'} late`;
  if (late === 0) return 'due today';
  return `due ${prettyDate(task.plan?.endDate)}`;
}

export function statusLabel(task) {
  return STATUS_TEXT[task?.status] || STATUS_TEXT.todo;
}

export function subjectFor(d) {
  const n = d.dueToday.length;
  if (n > 0) return `${n} task${n === 1 ? '' : 's'} due today — ${prettyDate(d.today)}`;
  if (d.pendingLastWeek.length > 0) return `Nothing due today, ${d.pendingLastWeek.length} still open — ${prettyDate(d.today)}`;
  return `Your day — ${prettyDate(d.today)}`;
}

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function line(task, today, { projectName }) {
  const bits = [statusLabel(task), lateness(task, today)];
  if (projectName) bits.unshift(projectName);
  return { title: task.title || 'Untitled task', meta: bits.join(' · ') };
}

/**
 * The email, as both text and HTML.
 *
 * Plain text is not a courtesy here — a Gmail digest that renders as a blank
 * card in some client still has to be readable, and `text` is what a screen
 * reader and a watch notification show.
 *
 * `projectName(task)` is injected so this module stays free of Firestore: the
 * sender resolves ids to names and hands over a lookup.
 */
export function renderDigest(d, {
  name = '', appUrl = '', projectName = () => null,
} = {}) {
  const sections = [
    { key: 'today', heading: 'Due today', rows: d.dueToday,
      empty: 'Nothing is due today.' },
    { key: 'tomorrow', heading: 'Due tomorrow', rows: d.dueTomorrow,
      empty: 'Nothing is due tomorrow.' },
    {
      key: 'week',
      heading: d.pendingLastWeekTotal > DIGEST_SIZE
        // The cut, said out loud.
        ? `Still open from last week — top ${DIGEST_SIZE} of ${d.pendingLastWeekTotal}`
        : 'Still open from last week',
      rows: d.pendingLastWeek,
      empty: 'Nothing left over from last week.',
    },
  ];

  const greeting = name ? `Good morning, ${name}.` : 'Good morning.';

  const text = [
    greeting,
    '',
    ...sections.flatMap((s) => {
      const rows = s.rows.length
        ? s.rows.map((t) => {
          const l = line(t, d.today, { projectName: projectName(t) });
          return `  • ${l.title}  (${l.meta})`;
        })
        : [`  ${s.empty}`];
      return [s.heading.toUpperCase(), ...rows, ''];
    }),
    appUrl ? `Open the board: ${appUrl}` : '',
    '',
    'You are getting this because daily reminders are switched on for your',
    'account. Settings → Notifications turns them off.',
  ].filter((l) => l !== null).join('\n');

  const html = `<!DOCTYPE html>
<html><body style="margin:0;padding:24px;background:#f2f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#16324d;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;padding:24px 26px;">
<p style="margin:0 0 18px;font-size:15px;">${esc(greeting)}</p>
${sections.map((s) => `
<h2 style="margin:22px 0 8px;font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#6b7f95;">${esc(s.heading)}</h2>
${s.rows.length ? `<ul style="margin:0;padding:0;list-style:none;">${s.rows.map((t) => {
    const l = line(t, d.today, { projectName: projectName(t) });
    const late = daysBetween(t.plan?.endDate, d.today) > 0;
    return `<li style="padding:9px 0;border-top:1px solid #e6ecf3;">
<span style="font-size:14px;font-weight:600;">${esc(l.title)}</span><br>
<span style="font-size:12px;color:${late ? '#c0392b' : '#6b7f95'};">${esc(l.meta)}</span>
</li>`;
  }).join('')}</ul>` : `<p style="margin:0;font-size:13px;color:#6b7f95;">${esc(s.empty)}</p>`}`).join('')}
${appUrl ? `<p style="margin:26px 0 0;"><a href="${esc(appUrl)}" style="display:inline-block;background:#2b8bdb;color:#fff;text-decoration:none;font-size:13px;font-weight:600;padding:10px 18px;border-radius:9px;">Open the board</a></p>` : ''}
<p style="margin:22px 0 0;font-size:11px;color:#8aa0b6;line-height:1.5;">
Daily reminders are switched on for your account. Settings &rarr; Notifications turns them off.
</p>
</div></body></html>`;

  return { subject: subjectFor(d), text, html };
}
