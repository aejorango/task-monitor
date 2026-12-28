# Task Monitor — Project Context

A personal **project-management suite** for Ace. Originally a task monitor; now
extended with projects + phases, drag-and-drop kanban, table view, Gantt chart,
and a professional, Outlook-style theme.

## The look: `/blueinnov-professional-design`

**Every UI change follows the skill in
`docs/skills/blueinnov-professional-design/`** (SKILL.md and
`references/tokens.css`). Read it before styling anything. The short version:
a plain grey-and-white interface, small calm type (14px body, 20px/600 page
titles, weights 400 and 600 only, one system face, `"Segoe UI"` first), and
colour spent only on **one** filled deep-blue button per view and on status
signals. A status is an 8px coloured dot beside a grey word (`.bx-st`,
`.sbadge`), never a saturated pill; a project's colour is a dot, never a
fill, a rail or a bar; selection is the
pale `--c-accent-soft` tint with ink text, never an inverted navy row.
Controls are 32px with 4px radii, panels 8px with a hairline and no shadow,
and destructive buttons are outlined red, except the confirm dialog's own
Delete (`.btn-danger-solid`), where it is the single emphasis. When a mockup
disagrees with the skill, the skill wins on look and the mockup on structure.

**Only what matters is on screen; the rest is one hover away.** An
explanation, a legend or a page's own statistics line sits behind an ⓘ —
`components/InfoTip.jsx`: hover or focus shows it, a click pins it (touch has
no hover), Escape or a click elsewhere closes it. Its content is always in the
DOM (`hidden` while shut), so a portal can target it and a test can find it.
The page header puts `<PageSubtitle>` **inside the title's ⓘ** — no view
changed, and the ⓘ hides itself when a page has nothing to say. The Projects
table's legend and the Workload's "How these numbers are worked out" are ⓘs
too, and the rail's switcher no longer prints a member count. **Commands are one word** ("New", "Log",
"Plan", "Report", "Template"), the full phrase in `aria-label` and `title`,
**grouped** create · plan · output with a `.cmd-sep` divider between groups.
`Log time · <task>` keeps the task on the face, as a muted, truncated
`.cmd-target` — see the "Naming a button's target" pitfall. Hub tabs are one
word where one word is clear (Guide, Activity, Work, Users, AI) — that is
`HUBS` only; `VIEW_REGISTRY`'s labels, which ⌘K searches, are unchanged.
**A row of tiles scrolls, it never wraps** (`.tiles`, the Ask AI
suggestions): one line, `overflow-x: auto`, snapping to a tile.

**The Dashboard is a reading page, not a workbench** (on request). Its
Overview has **no commands at all**: **New** (the quick-add) and **Log
time · <task>** were removed, because both act on a task and the Board is where
tasks are — the toolbar's "+ New item" and each card's Log; then **Plan** and
**Report** went too. The status report is built in **Reports → Library** (same
`buildStatusReport`), and the AI's "what to do next" is **Reports → Summary**'s
AI assist (same `suggestNextTask`), so neither was stranded. `LogTimeButton` is
still in the tree and still tested, but nothing mounts it. The Overview's
**Main board** was removed too (its `.mboard-*` CSS and harness twin with it),
and in its place is **My week** (`components/WeekPanel.jsx`): the seven day
columns that were the **Week** tab, whose page (`MyWeekView`) was deleted and
whose address forwards here through `MOVED_VIEWS`. The two rails beside the
week (No date yet, Still open from before) did not come: overdue work is in
the Overview's alerts, and an undated task is dragged onto a day on the
Calendar. **Guide and Tutorial are Settings tabs** now, after Trash — help
about the app sits with its settings. **The Overview opens straight onto My
week**: the four counter tiles (Items in flight · Blocked · Due this week ·
Throughput) and the brief line under them were removed on request; the brief
sentence is behind the title's ⓘ with the greeting. The panels below are
quiet too — no "N of 5 stages healthy" chip, a stage prints its state word
only when it is red or amber, and the capacity note is an ⓘ. `Tile` stays
exported: Projects and Reports still use it.

**Projects → Portfolio draws no icons** (on request): no icon before a
project's name, none on Group or New, none in the archive fold. The stored
`icon` field is untouched — the editor saves it back unchanged and Trash
still shows it. **The project editor has no Color or Icon field**: an
existing project keeps its colour, and a new one takes the colour the
workspace uses least (`nextProjectColor`, `services/projectColor.js`), so
two new projects are never the same dot.

**Ask AI reads as a chat** (on request). A question is a bubble on the right;
the answer is plain Markdown text on the left (`.askai-msg`) with Copy · Retry
as quiet words under it. The metric strip, the item table, "What I'd do next",
"Based on" and the follow-up chips were removed — boxes nobody asked for.
Two things stayed because they are about trusting the answer: a **search**
still lists its matches (that is the answer), and a **failed grounding** still
says "Not grounded in your notebook: …" rather than passing for a clean
answer. The question box has a real outline: `--c-input-border` (#8a8a8a light,
#7a7a7a dark — 3:1 against the panel), defined in all three theme blocks; it
was white-on-white with white text and could not be found.

Deployed via Firebase Hosting with a Firebase Firestore backend.

---

## Porting a design mockup

The Explorer mockups in `~/Downloads/task-monitor 3/*.dc.html` are being
brought into the app page by page. **`docs/PORTING-A-MOCKUP.md` is the
process** — render the mockup first, copy it panel for panel, wire the real
data, delete what it replaced in the same pass, guard it, verify in
`dev/shell.html`. Read it before opening a `.dc.html` file; it exists so the
instructions do not have to be given again for each page.

## Architecture

- **Frontend:** React 19 + Vite + plain CSS (no Tailwind, no UI library)
- **Backend:** Firebase Firestore + Firebase Auth (Anonymous + Google)
- **Hosting:** Firebase Hosting (site `task-monitor-cbaf2`, https://task-monitor-cbaf2.web.app) at `tasks.blueinnovation.ph`. Config in `firebase.json` → `hosting` (SPA rewrite, `sw.js`/`index.html` no-cache, hashed assets immutable). Deploy with the `aejorango888@gmail.com` Firebase CLI account — the other logged-in accounts have no access to the project. GitHub Pages (`npm run deploy:pages`) is legacy; it only serves while the repo is public.
- **Top-level container:** `workspaces` — every project/task/activity/template/comment/webhook belongs to exactly one workspace. Members of a workspace share its contents.
- **AI brain:** all generative features go through `src/services/ai.js`. Default provider is the **Claude Code CLI** on the operator's machine, reached via the local bridge in `bridge/` (`npm run bridge`, `127.0.0.1:4319`); falls back to the Anthropic API key, then to a visibly-degraded mock.
- **Drag-and-drop:** `@dnd-kit/core` + `@dnd-kit/sortable`
- **Routing:** URL hash (`#/<view>/<projectFilter>?ws=<workspaceId>&tag=…&status=…`). No react-router.
- **Counters on each task** (`activityCount`, `totalHoursLogged`, `attachmentCount`, `lastActivityAt`) kept in sync via batched writes with `FieldValue.increment()`

## Data Model

```
workspaces/{workspaceId}:                ← v10 top-level container
  createdByUserId, name, description, color, icon
  members: [uid, ...]                    ← array-contains query
  acl: { [uid]: 'owner'|'admin'|'editor'|'viewer' }
  memberProfiles: { [uid]: { displayName, email, photoURL } }
  pendingInvites:      [{ email, role, invitedBy, invitedAt }]  ← the record
  pendingInviteEmails: [email, ...]      ← flat, so array-contains can find it
  pendingInviteRoles:  { [email]: role } ← flat, so the security rule can check it
  lastClaimedInviteEmail: email          ← side channel for isClaimingWorkspaceInvite
  knowledge: { notebookId, notebookTitle, setAt } | null   ← NotebookLM default
  archived, deleted, createdAt, updatedAt

projects/{projectId}:
  userId, workspaceId, name, description, color
  phases: [{ id, name, order }]
  wipLimits: { todo?, doing?, done? }    ← v15: advisory column limits. A key is
                                           absent when there is no limit; 0 is
                                           never stored (see the pitfall below)
  wipAgeingDays: number | null           ← days in Doing before a card is flagged
  acl: { [uid]: role }                   ← per-project ACL inside the workspace
  members: [uid, ...]
  knowledge: { notebookId, notebookTitle, setAt } | null   ← null = inherit ws
  archived, deleted, createdAt, updatedAt

tasks/{taskId}:
  userId, title, description
  projectId, phaseId               ← PM suite
  category                         ← legacy back-compat
  priority, status, progress       ← status: todo | doing | review | done
  estimateHours                    ← v15: hours it was expected to take.
                                     null = nobody estimated it, which is NOT 0
  requestedBy
  plan: { startDate, endDate }
  actual: { startDate, endDate }
  tags: [string, ...]              ← v4: cross-cutting tags
  subtasks: [{ id, text, done }]   ← v4: checklist
  dependsOn: [taskId, ...]         ← v4: dependencies
  recurrence: { rule, interval, dayOfWeek?, dayOfMonth?, until? }  ← v5
  recurrenceParentId: taskId       ← v5: points to original recurring task
  activityCount, totalHoursLogged, attachmentCount, lastActivityAt
  archived, deleted, createdAt, updatedAt

automations/{ruleId}:                                              ← v13
  userId, workspaceId, name
  trigger                          ← one of TRIGGERS in functions/src/automations.js
  conditions: [{ field, operator, value }, ...]   ← ANDed
  action, actionValue              ← one of ACTIONS; the value is an id or a word
  enabled, deleted, createdAt, updatedAt

automationRuns/{runId}:            ← written by the function, read-only in a browser
  ruleId, ruleName, workspaceId, taskId, taskTitle
  description                      ← the same sentence the editor previews
  outcome: 'done' | 'skipped', message, at, expiresAt

sharedViews/{token}:               ← v14: the ONE world-readable document
  workspaceId, projectId, projectName
  kind: 'board' | 'gantt'
  createdByUserId, createdByName, createdAt, updatedAt
  revoked, expiresAt                 ← rules refuse a dead link, not just the UI
  snapshot: { generatedAt, projectName, phases, tasks: [...], counts }
                                     ← a SNAPSHOT, never a pointer: nothing in
                                       tasks/projects/workspaces opens up

notifications/{noticeId}:          ← the inbox: mentions, comments, assignments,
  userId, workspaceId                  and whatever an automation raised
  kind: 'mention'|'comment'|'assignment'|'automation'
  source: 'person' | 'automation', fromUserId
  text                               ← the whole sentence, built by mentions.js
  taskId, taskTitle, read, at

savedViews/{viewId}:                                               ← v12
  userId, workspaceId, name, icon
  view, projectFilter, tagFilter, statusFilter   ← the filters
  sortBy, sortDir                                ← still read
  columns: [...], groupBy                        ← INERT since T-0152 deleted
                                                   the task table; not written
  deleted, createdAt, updatedAt

templates/{templateId}:                                            ← v5
  userId, name, description
  kind: 'task' | 'project'
  payload: <task or project shape; no IDs, no dates, no counters>
  deleted, createdAt, updatedAt

activities/{activityId}:
  taskId, userId
  taskTitle, taskCategory          ← denormalized snapshots
  projectId, phaseId               ← new
  date, comment, hoursSpent, statusAtTime
  attachments: [{ name, url, type, size }]
  completionStatus                 ← new (not-started|in-progress|blocked|completed)
  bottleneckRemarks                ← new
  requestedBy                      ← new
  loggedAt
```

## Migration: legacy categories → projects

`migrateLegacyCategories(userId)` in firebase.js runs on first sign-in (via the
`useProjects` hook). It seeds three projects (BRIDGED / AIM / Personal) and
links existing tasks to them. **Idempotent** — safe to call repeatedly.

## Navigation: six hubs on an icon rail

The sidebar is a **196px labelled rail of six hubs** — Dashboard · Projects ·
Board · Reports · Messages · Settings — and, inside each page, a **tab strip**
naming the other pages of that hub. The Explorer mockups draw the rail at 64px
with icons only; six unlabelled glyphs is a memory test, so the names stayed
(T-0144). The **sidebar icon** at its top (36px, `sidebar-collapse` / `sidebar-expand` in
`Icon.jsx`; it was a 13px «) collapses it back to the mockups' 64px, remembered
per device in `task-monitor.rail.narrow.v1`; the mobile drawer is always
labelled whatever the desktop is set to. `HUBS` in `services/views.js` says which hub owns which page;
every entry in `VIEW_REGISTRY` belongs to **exactly one**, and
`tests/ui/hubs.test.mjs` fails the build otherwise — a page no hub owns is a page
only ⌘K can reach, which is where Trash and Artifacts were in BUG-029.

**A tab navigates.** Board → Gantt sets the route to `gantt`; it does not
mount a second copy of the Gantt inside the Board. So there is still one
implementation and one URL per page, and a sub-tab can be linked, bookmarked and
saved as a view. The mobile bottom bar is the same six hubs, derived from `HUBS`
rather than listed again, and it lights the hub you are *in* (on Calendar, Board
is lit). At ≤720px the rail becomes the off-canvas drawer, where the icons get
their labels back — **but no phone sees either any more**: at ≤720px `App.jsx`
renders the phone app instead of `AppShell` (see "The phone app" below). The
drawer and the bottom bar are still reachable on a narrow desktop window that
crosses the breakpoint the other way, and are kept for that.

**There is no top bar** (T-0146). Once its contents had moved there was
nothing left in it, so the row went too: the app now starts at the breadcrumb
strip, and `--topbar-h` is `0px` for the handful of `calc(100vh - …)` heights
that budgeted for it. What the bar still had to carry became slots on the
header — `tools` (the running timer, Save as view and the assistant's bell) sits
in the title block left of the page's own commands, and the phone's menu
button moved to the head of the crumb strip. Nothing was merely deleted; a
control taken off the chrome and not re-homed is not simpler, it is a feature
nobody can reach:

| Was in the top bar | Is now |
| --- | --- |
| Workspace switcher | the **rail**, under the wordmark (`.rail-ws`) — the navy skin it was drawn for, so the whole `.topbar .ws-*` override block went with it |
| Project picker | the **right-hand end of the tab strip** (`.chrome-tabtools`), drawn like the Find item box. It sat in the middle of the crumb strip, then in a toolbar strip under the tabs, before moving up into the tab row on request. It offers **active projects only, A–Z** (`pickerProjects` in `services/projectPicker.js`: case, accents and leading spaces ignored, "Phase 2" before "Phase 10"); an archived project stays only while it is the one chosen, tagged **Archived**, so the menu never hides what the page is filtered to. Projects → Portfolio is where archived ones are found and restored |
| Tutorials dropdown | **Settings → Tutorial** (Settings → Tutorial, then Dashboard → Tutorial from T-0158, and back under Settings on request). The tour itself is still mounted app-wide by `AppShell` with `showLauncher={false}`, because it navigates between pages and highlights elements on them; the page asks for one by firing `START_TUTORIAL_EVENT`, and reads the same `TUTORIALS` list — which lives in `services/tutorials.js` now, not in the component |
| Inbox bell 📥 | **Messages → Inbox**, the same `InboxPanel` over the same `useInbox` listener. Notices had to keep a home or `mentions.js` would go on writing things nobody could read |
| Due-alert bell | gone; the on/off switch is **Settings → Notifications**, which is why removing it does not strand the feature |
| Search box | gone; **⌘K opens a centred palette** instead. It renders *nothing at all* while closed — a hidden input is still something Tab and a screen reader find — so the shortcut opens first and focuses a frame later |
| "My tasks" chip | gone; `?mine=1` is still a route the palette, a link and the Board toolbar's **Mine** pill all set |
| AI helper popup | gone; AI is the **Ask AI** page |
| Tag chip strip (every page) | gone (T-0148); the **filter** stays — `?tag=` still applies, a saved view still carries it, and each page **names the active tag in its subtitle with a "show all"** beside it. Dropping the strip and the filter both would make one saved view mean two different things |
| Saved views chip (`.saved-views-btn`) | gone from every page on request; saved views are opened and removed in **Reports → Library**, which now also hides a view whose page was deleted (`isKnownView`, the menu's old guard). **Save view** stays in `tools`, and its toast says where the view went |
| Board's "+ Add item" per column | gone (T-0148); **"+ New item"** in the Board toolbar and ⌘K → New task both open the quick-add, which is no longer a strip standing open on every visit |

`AiHelper.jsx`, `InboxBell.jsx` and `DueAlertBell.jsx` are still in the tree
and still tested, but **nothing mounts them**. They are the previous homes of
three of those rows.

**"All workspaces" is a view, not a workspace.** The switcher's first item
shows every workspace you belong to at once — the Calendar, Kanban, Gantt,
Dashboard, Reports and the phone app all read every workspace's tasks,
projects, activities, goals and minutes. It is a **flag beside** the active
workspace (`setAllWorkspaces`, per device in `task-monitor.allWorkspaces.v1`),
never a value of it: the active workspace stays real, because dozens of write
paths read it, and a sentinel id would have been written into documents.
So writes keep a real home — an edit goes to the item's own workspace (it
always did), a new task goes to its **project's** workspace (shared projects
already required that), and anything else new lands in the active one, which
the switcher names ("new in BRIDGED Q3"; "new items go here" on its row).
Picking a workspace turns All off. The rules are pure, in
`services/activeWorkspace.js` (`scopeWorkspaceIds`, `mergedMemberProfiles`,
`viewWorkspace`); every data hook in `useTasks.js` reads through
`useScopeWorkspaceIds()`, one listener per workspace on the same shared cache
the single view uses, so no index or rule changed. Four things had to follow:
a task's own log is asked of **its** workspace (`useActivities(id,
task.workspaceId)` — under any other the query is refused); names come from
every workspace (`useMemberProfiles()`), so a card from another one is not a
uid; an existing task's Project list is limited to its own workspace's
projects, since moving it to another's would change its project but not its
workspace; and activity paging pages each workspace from its own oldest row.
Settings, Members, Automations, Webhooks, Trash and Chat still manage the
active workspace. `tests/ui/allWorkspaces.test.mjs` guards it.

**The page chrome** is `components/PageHeader.jsx`, drawn once by `AppShell`:
a breadcrumb strip (`Workspaces › workspace › hub › page`; white with a hairline since the professional redesign), a white title
block, and the tab strip. The **title is the hub's** and the **tab names the
page** — "Reports" over an underlined "Summary", never "Review" over "Summary".
No view writes a title of its own any more; it publishes its count line and its
buttons with `<PageSubtitle>` and `<PageActions>`, which are **portals** into
the header, not a context (a context would hand the shell a fresh object every
render — the `useModalDialog` trap, twice bitten). With no header above them
they render **in place** rather than returning null, so a view mounted in a
harness does not silently lose its Export button.

Commands are flat `.cmd` buttons, at most one `.cmd-primary` per page; a toggle
is `.cmd.is-on`. Numbers across the top of a page are `<Tile>` (from
`DashboardView`) in a `.tiles` grid — the Dashboard, Projects and Reports all
use the same one.

**A task past its plan date is CALLED stuck.** `displayStatus(task,
blockedIds, today)` in `services/boardScope.js` is the one rule: a logged
bottleneck, or open and past its own plan date, reads **Stuck** in red
whatever column the task is sitting in — a board that says "Working on it"
about something twelve days late is taking the task's word for it. It is
deliberately the same predicate as the Stuck pill and the breadcrumb's count,
so the chip, the filter and the number cannot disagree; the corollary is that
a not-yet-started item past its date also reads Stuck, which is the right word
for it. Two surfaces print a status — the Kanban card and the WBS — and both
ask this function. (It was five until T-0152 deleted the Table and the Item
page, and three until the Dashboard's Main board was removed on request.)
It changes nothing on the task: this is what to print, not what to write.

**The Board hub's six ported tabs are one CSS system, `.bx-*`** (T-0148).
`.bx-panel` is the card every tab is built from, `.bx-st` is a status —
an 8px status-coloured dot beside the word in body grey (Stuck is the one
word in red) since the professional redesign; it was the mockup's saturated
pill — and `.bx-prio`, `.bx-flag`,
`.bx-kc*`, `.bx-col*` and the Kanban's own `.kb-*` carry the rest. Every number in it is the
mockup's own, copied from the style objects in its
`<script type="text/x-dc">` block rather than measured off a screenshot;
`tests/ui/boardExplorer.test.mjs` fails the build if one drifts, or if a
class from the design it replaced comes back.

**The project editor leads with its name, its tabs directly under it, and
carries a Pace track** (T-0153, `Projects Explorer.dc.html`; header trimmed on
request). The 44px tile, the "Edit project" line and the row of pills
(health · Active · % complete · counts) were removed: the header is the
workspace in one grey line, the name, and the tab strip on the header's
bottom edge. **In Details, a fact is plain text and only a field is a box**:
Workspace, Status, Plan start / end, Logged hours, Tasks and Last edited are
worked out by the app and drawn with no border and no fill (`.pe-fld`), while
Segment, Description and Team keep the 3:1 `--c-input-border` outline —
editable fields first, facts below. Long help lines went with it (the
Markdown hint and the board-limits note are ⓘs). **Pace**
is the mockup's own panel and the one thing the editor could not say before:
the bar is how much of the WORK is done, the notch is how much of the
SCHEDULE has gone, and the gap between them is the point — which is why they
share one track instead of sitting in two tiles. It is drawn only when there
are planned dates; a notch with no schedule behind it is decoration. The four
KPI cards are tinted in their tone rather than white-with-a-coloured-edge,
so the red one is findable at four across — and because they are now a tint,
their text uses the **ink** tokens. **Since then, on request: the KPI cards and
the activity panel's Logged / Sessions / Blocked boxes are gone**, and the
editor's sections are **tabs** rather than one long scroll — Overview (Pace,
Structure) · Details · Goal & template · People & sharing (Members, Share;
hidden until the project is saved) · Board (limits, custom fields) · AI &
knowledge. An existing project opens on Overview, a new one on Details.
**Structure is a work breakdown** (on request, `ProjectStructure.jsx`): each
phase lists its tasks, numbered like the WBS, and each task has a progress bar,
its % (`rollup`, the task editor's own figure) and its logged hours. **+ Add
task** adds with no phase, a phase's **+** adds inside it, and dragging a row
onto a phase moves it, with Undo. Tasks save at once while phase edits wait for
Save, so a task going into an unsaved phase saves that phase first
(`phasesWith`). A phase's and the project's bars are still the share of tasks
**done**, the number Pace uses. Escape belongs to a drag or the add box while
one is open (`closeOnEscape`). The
strip is the task editor's own `.te-tabs` (`.pe-tabs`, in the header). The task editor's tabs are their **names alone** — Activity first, and open on an existing task — no icons, no
count pills — and its activity log has no count box either.
`tests/ui/projectsHub.test.mjs` and `tests/ui/taskEditorPort.test.mjs` guard
both.

**Text on a soft tint uses an ink token, never the fill colour.** `#c0392b` on
a red tint, `#8a5410` on amber, `#0f5f2a` on green — the mockups' own `T.fg`
values, because the fill is too light to read at 10px. They are
`--c-danger-ink` / `--c-warn-ink` / `--c-success-ink` / `--c-info-ink` /
`--c-purple-ink` / `--c-teal-ink`, separate from the fills so dark mode can
lift them without touching a chart bar. The `-soft` tints themselves finally
have dark values too; before that every chip built on one glowed as a pale
pastel on a dark card.

**A person is a circle.** `components/Avatar.jsx` is the one of them: the
Board Explorer draws the same coloured initial on a kanban card, in the
Table's Owner column, on a Gantt row, beside a WBS task, down the Workload
and against a subitem. The colour is **derived from the account id**, never
stored, so it needs no migration and the same person is the same circle on
every device. A "👤 Diana" pill is not the same thing: the mockup's card has
room for four facts and a pill spends the row on one of them.

**The chrome carries two more things from the mockups.** The breadcrumb's
right-hand end is, online, the maker's
line **"Powered by BLUE INNOVATION"** (on request, in place of the mockup's
word `live`); offline it still says `offline` in amber, because that is the
one state somebody has to act on. (The mockup's red **"N stuck"** count
before it was removed on request; Stuck is still an option of the Board's
Status menu.) And the tab strip ends in a **Find item** box: it writes `?q=` and every Board page already runs
its list through `scopeTasks`, so one input narrows every tab at once. It
commits on a pause rather than per keystroke, or the back button would walk
back through every letter.

**The Board hub is six tabs and one toolbar.** Calendar · Gantt · Kanban ·
WBS · Workload · Swimlane — schedule first, board second (T-0159, at Ace's request; the
Explorer draws Kanban first). The **rail opens the Calendar**, the first tab
(on request; it opened the Kanban, then the WBS): `landing` on the hub still
states it, because `hubLanding` otherwise returns `tabs[0]` and a
cosmetic reorder would silently move the hub's home. The Board Explorer draws eight; **Table, Flow and Item were
deleted in T-0152** at Ace's request, and their pages went with them rather
than being left unreachable — what that cost is in the "what happened to each
mockup tab" table below. The hub's filters are `BoardToolbar`: three
dropdowns at the right-hand end of the tab strip, left of the Find item box
and drawn like it (`.fbx`, the find box's own field and height) — **Project ▾ ·
Status ▾ · <person> ▾**. They were a strip of pills and faces under the tabs
until they moved up on request; `components/FilterMenu.jsx` is the dropdown.
**Status** replaced an All · Mine · Stuck menu on request: its options are the
board's own status words (`STATUS_OPTIONS` — Not started · Working on it · In
review · Done) plus **Stuck**, the derived status, so nothing the pills did was
lost — Stuck is an option and **Mine is picking yourself** in the person menu.
A status rides on `?status=`, which `scopeTasks` now applies on **all five**
tabs (only the Kanban read it before, and `tests/ui/boardHub.test.mjs` fails the
build if a page stops passing it); Stuck rides on `stuckOnly`, and
`statusPatch` never sets both. The person menu has **no visible label** on
request — "Everyone" or a face and a name — but keeps `name="Assigned to"` for a
screen reader. The Status trigger is **an icon, not the word** (a part-filled
ring), with `name="Status"` for the screen reader and the tooltip. It is the
**only** status filter on a Board page: the Calendar's All · To do · Ongoing ·
In review · Done buttons and the WBS card head's segments were removed. Three
things had to be true for it to work, and `tests/ui/statusFilterFlow.test.mjs`
drives all three through the real router, tab strip and menu: every page
passes `status: route.statusFilter` **and lists it in its `useMemo` deps** (the
Calendar, WBS, Gantt and Workload did not, so the menu did nothing there); a
**tab click keeps `?status=`** (it used to clear it, so Done on the Kanban
showed everything on the Gantt); and every page passes `blockedIds`, so Stuck
counts a logged bottleneck on the WBS, Gantt and Workload as it does on the
Kanban. `AppShell` draws the filters **once**, for
`hubForView(view)?.id === 'board'` — five copies is how the Kanban and the
Timeline come to disagree about how much work there is. The other hubs with
something to scope get the project picker alone, in the same place.

What the pills MEAN is `services/boardScope.js`, and only there. "Stuck" is
deliberately narrow: a bottleneck somebody wrote down, or an item that is open
and past its own plan date. Not "in progress for a while" — that is ageing,
which Flow measures separately and which is a different claim. Every page runs
its list through `scopeTasks` and `tests/ui/boardHub.test.mjs` fails the build
if one does not: a filter drawn on five pages and honoured by three is worse
than no filter, because the number that is wrong is the one you cannot see.
The route carries it — `?mine=1`, `?stuck=1`, `?who=<uid>` — so a filtered
board is a link.

The panels the mockups specify, and the modules behind them:

| Panel | Where | Built from |
| --- | --- | --- |
| My week: seven day columns of your tasks, drag to move a date | Dashboard | `services/myWeek.js`, `hooks/useMyWeek.js` |
| Delivery pipeline · alerts · utilization | Dashboard | the page's own numbers |
| Portfolio table, grouped by segment | Projects → Portfolio | `rateProjects` |
| Project spans against today (`.ptl-*`) | Projects → Timeline | `services/projectTimeline.js` |
| Pace: work done against schedule gone | Project editor | `projectHealth` |
| Structure as a work breakdown: phases, their tasks, drag between them | Project editor → Overview | `services/projectStructure.js` |
| Kanban: project list + status columns (`.kb-*`), cards | Board | `pickerProjects`, `dueChip`, `wipLimits` |
| Fluid Gantt: ruler, project bands, one filled bar | Board → Gantt | `services/ganttGeometry.js` |
| Hours by day, stacked (`.stack`) · status mix | Reports | activities, tasks |
| By project: planned vs logged (`.rtable`) | Reports | `services/effort.js` |
| Settings group card (`.sgroup` / `.srow`) | Settings | `useSettings` |
| Access tiles · role assignments · role definitions | Settings → Members | `services/accessControl.js` |
| Goal cards: ring, Target / Now / Logged, key results with % and hours | Dashboard → Goals | `services/goalProgress.js`; **Logged** is the hours on the goal's linked projects, each once, from the tasks' `totalHoursLogged`, and each key result prints its own projects' hours right of its % — a dash, not 0h, when nothing is linked. **Clicking a key result opens it** (a chevron that turns down; several can be open): its projects are listed under it, indented past the caret, each with its own % (the tone of that %) and its hours in the key result's own columns. **A project's name opens its project editor** over the Goals page (on request): `ProjectEditor` is exported from `ProjectsView.jsx` for it, opened in the project's own workspace and handed every workspace's tasks (`allTasks`), so its Overview is right whichever workspace is active; its activity panel still reads the active scope's log. One with no project has no caret and does not open. A card's edit control is **a pencil alone**, no word and no border, at the end of its title row (`.gl-edit`, on request); its name is in `aria-label` and `title`. The goal editor has **no Banner color or Card background** (the card drew neither); a stored value is kept, and deliverables are spaced 24px apart (`.goal-edit-item`). Under each deliverable are **+ Add existing project** and **+ Add new project** (on request). The first opens a **search** (`ProjectSearch.jsx`): type part of a project's or workspace's name (`searchProjects`: every word, any order, case and accents ignored), ↑ ↓ Enter or a click adds it, one already added is marked, and Escape closes the search before it closes the goal. The second opens the real `ProjectEditor` over the goal editor, in the goal's workspace, and `onCreated` links what it made to that deliverable. The project is saved at once; the link is part of the goal, so it lands on Save, and the toast says so |
| Metric tiles + alert rules | Dashboard → Monitoring | tasks + activities |
| Data model as nesting · the loop · status language · shortcuts | Settings → Guide | the reader's own newest activity, `STATUS_TEXT` |
| Lesson rail · the active lesson on a numbered spine · Try it here | Settings → Tutorial | `services/tutorials.js`, `services/tutorialProgress.js` |
| Utilization with a cap notch | Reports → People | activities + `assignedTo` |
| Diverging plan-vs-actual bars | Reports → Variance | `services/effort.js` |
| Report cards | Reports → Library | `savedViews` + the export builders |
| One week: planned vs actual hours per person, against a cap | Board → Workload | `weekWorkload` in `services/workload.js` |
| Numbered outline (WBS · 1 · 1.2 · dates · priority); a task sits at 92px in regular weight so it cannot be read as a phase | Board → WBS | projects › phases › tasks |
| Swimlane flowchart: a lane per person, top to bottom, status-coloured | Board → Swimlane | `services/nodeGraph.js` |
| Project list · minute card (two rows) · The Priority | Projects → Minutes | minutes, `tasks` for linked action items |

None of them invent a number. Where the mockup showed something this app does
not have, the panel was pointed at the nearest real thing rather than filled
with a plausible fiction — and where there was no real thing, the tab was not
built and the reason is written down:

| Mockup tab | What happened |
| --- | --- |
| Dashboard → Pipelines | No build pipelines exist. The run log they show is `automationRuns`, which is already on the Automations page. |
| Dashboard → Main board | Ported, then **removed** on request; My week took its place on the Overview. |
| Dashboard → Access control | The two mockups disagree — Dashboard Explorer draws "Access control", Settings Explorer draws "Members". **Settings won** (T-0155): one surface, at the address the team already knows. The Access-control *design* was ported onto it, so nothing was lost either way. |
| Library → Cadence / Recipients | Scheduling and email need a backend and SMTP, both out of scope. The page says so once, at the foot. |
| WBS (the day grid) | **Removed** in T-0149. The page was a Gantt in a table — a scrolling day grid with a zoom preset, plan bars and six data columns — sitting next to the Gantt tab it duplicated. The mockup's WBS is an outline, so that is what it is. The dates and the % live on **Gantt** and **Table**; the owner is still the row's face. |
| Workload (the weeks grid) | **Removed** in T-0150 on request. It was people × six weeks with drag-to-rebalance. Both halves are still reachable: move **when** on the **Calendar** or the Dashboard's **My week** (both drag), move **who** with the **Table's bulk bar** or the task editor. `services/workload.js` keeps the arithmetic and its tests — `buildWorkload`, `planningWeeks`, `moveTaskPlan`, `describeCell` are unrendered but not deleted, and the file says so at the top. `moveTaskToDay` from the same module is still live. |
| Board → Table | **Deleted** in T-0152 on request. It was the configurable task report *and* the app's only bulk editor. Gone with it: `TasksTableView.jsx`, `services/tableViews.js`, `services/bulkTasks.js`, `hooks/useBulkTasks.js`, `firebase.bulkUpdateTasks` and `taskTree.asTree`. **Reassigning many tasks at once is no longer possible** — the task editor does one at a time. `savedViews` documents keep their inert `columns` / `groupBy` fields; a saved view pointing at the deleted page is filtered out of the menu rather than opening Not Found. `chunkWrites` was rescued into `services/writeBatches.js` because `duplicateProject` batches through it. |
| Board → Flow | **Deleted** in T-0152 on request. Stage counts, time-in-stage and the status mix went with it; the Dashboard's tiles and Reports → Variance are the nearest remaining numbers. |
| Board → Item | The **page** was deleted in T-0152 on request; `?item=<id>` no longer resolves. Its **design** is not lost: T-0160 ported the Explorer's task-editor modal onto `TaskEditor`, which was always the one write path — the navy nav strip, the orange-railed primary block with five hover-editable fields, description + comments on the left and Activity · Details · AI · Subitems · Files on the right. **Activity is first and an existing task opens on it** (on request); a new task, which has no log yet, opens on Details. On the Activity tab the **log box is attached right under the title**, then a **Next** line — the open tasks this one comes before on the Swimlane (`nextTasks` in `services/nodeGraph.js`: `dependsOn` and `blocks` links only, never the dotted by-date guesses), each a link that opens it — then the entries; the All · Work logs · Blocked chips were removed (all on request). **The editor moves between tasks in place**: ↑ ↓, a promoted subitem and Next remount the panel on the other task (`TaskEditor` holds which task, `TaskEditorPanel` is the form). They used to close it and fire `OPEN_TASK_EVENT`, which only the Kanban hears, so from any other page the editor just closed. |
| Projects → Portfolio (the old one) | **Deleted** in T-0153 on request. It was a cross-workspace roll-up; the Dashboard carries the same rating, and every service it used (`buildPortfolio`, `buildStatusReport`, `useAllWorkspaceProjects`) has other callers. The **Projects page took the name** — it is the portfolio now. |
| Projects → Archive | **Deleted** in T-0153 on request, and it stranded nothing: Projects → Portfolio already folds archived projects away at its own foot, so the tab was a second door to one room. |
| How to use (four panels) | **Ported in full** (T-0156), with two deliberate divergences, both honesty ones — see the row below and the Shortcuts pitfall. |
| How to use → Shortcuts | The mockup lists **N**, **L**, **G then B**, **G then R** and **?**. This app handles none of them: the only global keys are ⌘K, Escape, the palette's ↑↓/↵, and D / S inside the due-task alert. The panel prints **those six**. A shortcut card is read as a promise; every key on it that does nothing costs the reader their trust in the rest of the page. |
| Tutorial → the "2/6" done count | There was no such fact, so one was **recorded** rather than faked: a lesson counts as finished when somebody presses **Done** on the tour's last step — not when they open it, and emphatically not when they press "Skip tour". Per device in `localStorage`, keyed by uid, for the same reason the due-alert snooze is: it is a personal fact about one reader, and writing it to a shared document would tell a teammate they had finished a lesson they have never seen. |
| Tutorial → "3 min" per lesson | Nothing in this app measures how long a tour takes. The rail prints the **step count**, which is real and answers the same question. |
| Tutorial → "TRY IT HERE · sandbox" | There is no sandbox, and a form with a Save button that saves nothing is worse than no panel. The card keeps the mockup's exact geometry and carries the lesson's **real** facts — how many steps, which pages it walks you through, how many controls it points at — with a CTA that opens that page for real. The chip says **"your real data"**, because that is what the tour runs on. |
| Goals (the SP3 one-pager) | **Replaced** in T-0154. Each goal was a full-width card — coloured banner, INITIATIVES, KPI, then three aligned columns (CHANGE AGENDA's FROM→TO pairs, numbered DELIVERABLES, TARGET DATE). The mockup's card has no room for the change agenda, so **none of that data was dropped**: it is still edited in the modal and still written out in full by `buildGoalsDocument`, which is the version people actually send. The mockup also prints a measured "Now" reading; this app has no current-value field, so **Now is the count of deliverables finished** — a real number rather than a plausible one. |

**Settings → Members is the Access-control card** (T-0155). Four tiles, a
Role-assignments table (member · role · scope · last logged), what each role
can actually do, and the invitations nobody has claimed. Three things in it
are deliberately NOT the mockup's:

| The mockup says | Why it could not be copied |
| --- | --- |
| Guests · Role changes tiles | No guest access exists and no audit trail is kept. Those two slots carry **Can change access** and **Read-only** instead — numbers `acl` can actually support. |
| "invite expires in 6 days" | An invitation carries no expiry field. The card says "waiting to be claimed" and nothing about time. |
| "Full control — billing…", "run pipelines" | Neither exists. The role text is written from `firestore.rules` — `isWorkspaceOwner` / `isWorkspaceAdmin` / `canEditWorkspace` — because a permissions table that lists a power nobody has is worse than no table: somebody will rely on it. |

**Last logged** is read from the activity entries the workspace listener is
holding, which is one page — so a dash means *nothing of theirs is in that
window*, not *never*. The table says so at its foot rather than letting the
dash imply the stronger claim. `projects` and `activities` are passed in from
the Settings page, which already subscribes to both; the Workspaces modal
renders the same component without them and degrades to "Workspace" and a
dash, which is the truth when nothing is known.

**Projects → Minutes is the Minutes Redesign's card** (`.minute-*`,
`Minutes Redesign.dc.html`). The project list is the mockup's panel, and the
selected row is `--c-te-nav`, not `--c-text`, so it stays navy in dark mode.
Opened, a card is **two rows**: Attendees · Notes · Decisions beside the
card's commands, then Action items beside The Priority. An empty field keeps
its column as a dash, so the columns line up from card to card. The card
keeps more than the mockup shows: the tools column has **Copy as text · Print
· Export** under the mockup's lone Edit, and a linked action item keeps its
**delete** square next to the open-task square. The "+ add as task" square is
always visible, not hover-only. The "2/4 actions" chip prints in `--c-accent-ink`
rather than the mockup's orange, because the fill colour is unreadable at 11px
on its own tint. An open action item's due date turns red only once it is
past, never on a done item. Guarded by `tests/ui/minutesExplorer.test.mjs`.

**Settings → Notifications has a 3D picture per kind** (on request): a bell for
browser notifications, a robot head for the assistant, an envelope with a
morning sun for the daily email, a calendar with a clock for due-task alerts.
They are `public/notifications/*.webp` (144px, transparent, made in Higgsfield
as one set: matte clay, the app's deep blue and off-white, one accent each) and
stand where the heading's dot was, at 48px, `alt=""`. A block added to that tab
needs one too: `NOTIFICATION_ICONS` in `SettingsView.jsx`, guarded by
`tests/ui/notificationIcons.test.mjs`. This is the one place the app draws 3D
pictures; commands and the rail keep their outline icons.

**Settings is five routes over one component** (six until T-0158 moved Tutorial to the Dashboard hub). `SETTINGS_SECTIONS` in
`SettingsView.jsx` maps each route to the blocks it draws, and the blocks are
only **mounted** when their tab is open — several subscribe or probe the local
bridge, and paying for all six to open Preferences is how a settings page comes
to spam a CLI. The "On this page" rail is gone; the tab strip is that list.
`WorkspaceMembers` is exported so the Members page and the Workspaces modal
render one implementation, not two.

**A workspace can be archived** (on request). Settings → Workspaces has an
**Active (n) · Archived (n)** switch — always there, so the archived ones have
an address even when there are none — and the workspace editor has an **Archive
this workspace** tick box; an archived row has **Make active**. All three write
`archived` on the workspace document, with Undo. It is one fact for every
member, so only an owner or admin may change it, and the last active workspace
cannot be archived (`archiveBlockedReason`). The rules are in
`services/activeWorkspace.js`: `openWorkspaces` is what the switcher, "All
workspaces", My week and the assistant read; archiving the one you are in moves
you to another (`nextActiveWorkspaceId`), and an old `?ws=` link does not bring
you back into it (`isPutAway`). **Goals still count its projects** — finished
work was still done — they are only not offered in the goal's search. The daily
email's filter is in `functions/dailyDigest.js` and needs a functions deploy.
Guarded by `tests/ui/archiveWorkspace.test.mjs`.

## The phone app (≤720px)

`src/mobile/*` is "Mobile App v7.dc.html", built as **its own shell**, not the
desktop one narrowed: the mockup is a different shape — five tabs (Home ·
Tasks · **+** · Ask AI · More), screens pushed over them, a full-screen task,
and bottom sheets on top. `App.jsx` forks on `useIsPhone()` (720px, the
breakpoint the rail already broke at) **under** the one set of providers and
the one `DueTaskAlertModal`, and the phone app is a lazy chunk a desktop never
downloads. Nothing on it has its own data path: it writes through `addTask`,
`setTaskStatus`, `addActivity`, `uploadFile`, `addTaskComment`, `updateMinute`,
`updateWorkspaceMemberRole`, `notifyAssignment` — so a task changed on a phone
is changed everywhere, notices and automations included.

```
mobile/MobileApp.jsx      ← the shell: tabs, push/task/sheet stack, toast,
                             celebrate, every write and the bulk bar
mobile/mobileUi.jsx       ← MobileCtx, the mockup's icon paths, Face, StatusPill
mobile/MobileRows.jsx     ← a task as a row (lists) and as a railed card
mobile/MobileHome.jsx · MobileTasks.jsx · MobileAskAi.jsx · MobileMore.jsx
mobile/MobilePush.jsx     ← Minutes, Projects, one project, Alerts, Goals,
                             Settings, How to use, Reports, and `embed`
mobile/MobileTaskDetail.jsx ← the task: Log · Chat · Sub-items · Files · Links · AI
mobile/MobileMinuteEditor.jsx ← new / edit minutes, for a thumb (see below)
mobile/MobileProjectEditor.jsx ← a new project, or an existing one's basics:
                             name, colour, segment, lead, phases
mobile/MobileSheets.jsx   ← Status, Log time, Create, New task, pickers, Filter
services/mobileModel.js   ← every rule the screens apply (pure, tested)
hooks/useIsPhone.js       ← the fork
```

What it counts is shared with the desktop on purpose: Stuck is
`displayStatus`, a project's RAG is `rateProjects`, a goal is `goalProgress`
(and "How it's calculated" is worked back from it, so the rows add up to the
goal), the task code is the editor's, and Ask AI is the desktop engine
(`buildDigest` → `buildAnswer` → `narrate`). The CSS is one `.m-*` section at
the foot of `App.css`, every number copied from the mockup's markup and style
objects, every colour an `--m-*` token defined in all three theme blocks.

Where the mockup and the app part company — every row an honesty one:

| The mockup draws | The phone app does |
| --- | --- |
| Photos of people (`diana.png` …) | The person's own photo or their `Avatar` initial. A stranger's face on somebody's task is a lie about who owns it. Only the two scene images (`ai-robo.jpg`, `celebrate.jpg`) ship, in `public/mobile/`. |
| "Daily digest" switch | **Dark mode**. There is no digest — no backend, no SMTP (Out of Scope) — and a switch that changes nothing is read as a promise. |
| Stuck as a status you can set | Stuck is derived (a logged bottleneck, or open and late), so choosing it **opens Log time with "Blocked" chosen** — the act that makes a task stuck. Nothing writes `status: 'stuck'`. |
| Four statuses | **Five**: In review is real here (T-0147). |
| "3 min" per lesson | The **step count**; nothing times a tour. Done is the same per-device record the Tutorial page keeps. |
| AI & DATA toggles, "Share usage data" | Rows that open the real Settings sections (`embed`) — knowledge base, AI access, webhooks, the data export. No toggle for a thing nobody collects. |
| "+ Link projects" | Opens the real Goals page (`embed`); the deliverable editor is not rebuilt for a phone. |
| "No projects linked — progress is 0%" | "nothing to measure yet" and a dash: an unwired goal is not a failed one (same rule as Dashboard → Goals). |
| The Team view's 35h bars from estimates | The same, plus "**N not estimated**" on the row — unestimated work adds nothing and is counted, never assumed. |
| Minutes, read-only | A **project dropdown** (only projects that have minutes, plus All and No project; it rides on the push so it survives the editor), **+ New** in the header, **Edit minutes** on an open card, and **+ Task** on an action item — the desktop card's "make it a task", except a member's name becomes a real assignment (and a notice), not a typed name. The editor is its own screen: title as the heading, tiles for date · project · where · boss, attendees as member faces plus typed guests, The Priority as add-a-line rows, action items with owner and due chips, Back asks before discarding. Same fields and save rules as the desktop's (`minuteDraft` / `minutePayload`), so either editor opens what the other wrote. |
| Projects, one flat list | **Divided by segment** (the workspace's segments plus any a project still carries, Uncategorized last — the desktop Portfolio's order), with **search** (name, description, segment), **sort** (health — the default, and the desktop's ranking — name, progress, finish date; a chip says when it is not health) and **+** for a new project. Search and sort ride on the push, so opening a project and coming Back keeps them. **Edit** on a project's own screen opens the same screen on that project; it writes only those five fields through `updateProject` (the desktop's limits, custom fields and links are left alone), offers the project's own colour first when it is not one of the swatches, and asks before removing a phase that still has tasks — the desktop removes one silently and leaves them with no phase. The new-project screen is the five things a project needs to start — name, colour (the desktop's swatches), segment (a new one is added to the workspace, as the desktop does), lead, phases — through `addProject`; the other desktop sections are set later, on the desktop. |
| Task groups open | **Every group starts folded** (on request): the heads are the overview — a count and the hours left — and a tap opens one. Home's tiles still open exactly the group they name. |
| A fixed seven-day strip | The strip **scrolls**: five weeks back and thirteen on, seven days to the width, today centred on open, the month printed on the 1st, past days dimmed, and a **Today** link once you have moved off it. |
| "Files & links" uploads a file | It takes **links only** (`linkAttachment`): the desktop logger's `{ name, url, type: 'drive' \| 'external' }`, a missing `https://` added, anything that is not a web address refused, the name taken from a file-like path or else the site. The Files tab's dashed **+ Add file link** saves the link as a 0-hour log entry carrying it — where the desktop keeps every file — so it shows in Log, Files and Reports alike. The task screen's button reads **Mark done**. |
| A task screen you can only read | **The title and description edit in place**: tap, type, saved on leaving the field (Enter ends a title; Escape discards, and a flag stops the blur that follows from saving it anyway; an emptied title is refused and kept). A **delete** button sits right of the hours chip: the desktop editor's way — soft delete to Trash, then **Undo** in the toast, no dialog. **A log entry opens the Log sheet on itself** ("Edit log", `logDraftFrom`): the task stays fixed (moving an entry would have to move hours between two tasks' counters), an older date is carried as a picked date (the **Other** chip, also on new entries), and a blocker written in words of its own is kept as written. Save goes through `editActivity`, never `updateActivity`, so the task's hours move by the difference; **Delete** asks first, because `deleteActivity` is permanent — entries have no Trash. Every control follows `firestore.rules` via `taskRights` / `activityRights`: edit = author or editor, delete an entry = author or admin, so nobody is shown a button the server refuses. |
| Invite link copied | Invite **by email** (`inviteToWorkspaceByEmail`), editor role; claimed at next sign-in. Only an owner/admin sees + Invite or can change a role. |

`embed` renders a desktop page inside a push screen behind its own
`ErrorBoundary`, so a page that fails costs that screen, not the app.
`tests/ui/mobileApp.test.mjs` guards the fork, the tokens in both dark blocks,
that every `m-*` class the JSX writes has a rule, the stock-photo and digest
rows above, and that writes go through `services/firebase.js`.
`dev/mobile.html` renders the **real** `MobileApp` over an in-memory store:
`dev/mobile.vite.config.js` swaps only the Firestore-touching modules
(`firebase.js`, `aiProxyClient.js`, `useTasks`, `useWorkspace`, `useInbox`,
`useAiStatus`) for generated stubs that answer from `dev/mobileStore.js`.

## Views

Which hub each one belongs to, and in what order its tab strip lists them, is
`HUBS` in `services/views.js` — not this list, whose numbering is historical.

1. **Board** — Kanban with drag-drop, **four columns**: To Do · In Progress ·
   In Review · Done. `review` is a real status (T-0147), not a fourth-coloured
   label — work its owner has finished that is waiting on somebody else. Its
   `statusStamps` give it a start date and **no end date** (the thing that
   ends it is acceptance) and floor its progress at 90 rather than 100, so a
   review queue does not read as delivered. The columns are **derived from
   `TASK_STATUSES`**, as is the drag cycle, so a fifth status would need
   remembering nowhere. Existing tasks were not migrated — there was nothing
   to migrate them to.

   **The four status columns, full width, and no project list** (on
   request; the T-0148 bands went first, with `services/boardBands.js`, and
   then the column of projects that replaced them, because the toolbar's
   **Project** menu beside the tabs already makes that choice). The columns
   are **EMPTY until a project is picked** there: no cards, no count pills,
   one line saying to pick a project in the Project menu above. The board
   reads `?project=` and never sets it, so the menu and every Board tab
   always agree and a picked board is a link. **Projects are not drawn in
   their colours** anywhere on the Kanban (on request): no project rail on a
   card (`.bx-kc-rail` is gone) and the progress bar in `--c-accent`.
   Because the columns only ever show one project, WIP limits always apply
   when there are cards, and a drop changes the **status and nothing else**
   — phases are no longer bands, so there is nothing sideways to drop into.
   Guarded by `tests/ui/boardExplorer.test.mjs`.

   A card is the Board Explorer's four rows: title + priority dot; the status
   chip and whatever is wrong with it; a footer ruled off above it with the
   owner's face, the due date (mono, bold red once it has passed) and whose
   it is — a tick when it is done; and a 5px progress bar (neutral, not the
   project's colour). The column head is four things too: the dot, the name, a plain
   white **count** pill and — only where the project set a limit — a **WIP**
   chip at the far right. One pill reading "4 / 3" made the count and the
   policy the same number. Amber at the limit, red past it; a card that has
   sat In Progress longer than the project allows carries an ageing badge.
   Both are advisory; see `services/wipLimits.js`. Cards show status badges,
   **🔗 deps**, **↔ links**, **🔁 recurrence**, **⏱ tracking** and the
   project's own custom fields. **There are no tag chips and no "+ Add item"**
   — see the chrome table. **"+ From template"** is in the quick-add when task
   templates exist.

2. **Activity Log** (`TableView.jsx`, Reports hub) — flat activity log with bulk actions (delete / set completion / export). Sortable columns. Not to be confused with the Board's Table tab, which was deleted in T-0152.
3. **Gantt** — the Board Explorer's chart, rebuilt to it (T-0145): a 220px
   label column (title · owner's face — **no coloured dots** anywhere on
   the chart, on request, and the title in regular weight), a proportional ruler
   across the top, 44px rows **segmented by project** — a band per project
   carrying its item count and its own span — and **one** bar per row: a
   tinted bed in the project's colour filled from the left by progress,
   green when finished, with a 2px red Today line and a ▲ at the end of a
   bar whose date has gone. Three things in the legend, and no more.
   **It fits the card**: there is no pixels-per-day preset, the track column
   is measured and `dayWidth = trackW / range.total` falls out of it, so
   bars, the Today line, the dependency arrows and the drag arithmetic all
   still work in pixels off that one number. The ruler's granularity is
   **derived** from the window (weeks up to 11, months beyond), not asked
   for. The card head holds the **period switch** — All · This week ·
   This month · This quarter · Next 30 days (This week added T-0159, and it
   asks `weekDays` for where a week starts so it cannot disagree with the
   Timesheet or My Week) — which is what the chart is OF, so it belongs on
   the chart rather than in a filter bar above it; `PERIODS` is the one
   vocabulary and `periodOf` reads the current dates back through it, so a
   window that arrived on a link still lights the right segment, and one
   picked by hand says "Custom" instead of lighting nothing. Plan bars are
   still draggable (resize + move) and the SVG dependency arrows are still
   drawn, over the track column only. There is **no tag chip strip** on this
   page; a tag from a saved view is still applied and named in the subtitle
   with a way to clear it. What went: the sideways-scrolling day grid, the
   weekend columns, the per-day header row, the second "actual" bar under
   the plan, the sticky phase column, and the five-chip period filter bar.
4b. **Swimlane** (Board → Swimlane; it was Board → **Node**, a left-to-right
   graph, and `#/node` forwards here through `MOVED_VIEWS`) — the work as a
   flowchart in the reference's swimlane shape: **one lane (column) per person
   accountable** — the task's first assignee, else the first external name,
   else **Unassigned**, always last — with the lane's face, name and count at
   its head, and the work read **top to bottom**. Lanes are ordered by where
   their work first appears in the flow, so the chart reads left to right as
   the hand-offs do. Each task is **coloured by its own status** (on request:
   Not started · Working on it · In review · Done — a tint of the status
   behind the text and **no border** at rest (on request; hover and focus still
   outline it), keyed in the legend the same way), and
   a node shows **its title and nothing else** (on request): no status chip,
   no owner, no date. Those are in the node's tooltip and its editor, and the
   lane already says whose it is. A task's row
   is one past the furthest thing it waits on (longest path in); a task with
   **nothing before it** sits one row above the earliest task it leads to,
   beside what it feeds rather than stranded at the top. Tasks of one lane in
   one row are stacked. Lines are **right angles with soft corners**
   (`laneEdgePath`): straight down a lane only where it is clear, across
   between lanes in the gap above a row, and otherwise down the **gutter
   between lanes** — never through a task — nudged apart so two never share a
   run. Separate connected groups are stacked as bands with a dashed rule
   between them. The edges are **only what the tasks say**
   — `dependsOn` and the editor's Dependencies & relations: *comes before*
   (`dependsOn`, and a `blocks` link — the same claim, so a pair stated both
   ways is one edge), *part of* (`child-of` / `parent-of`), and, dashed and
   without ordering anything, *related* and *duplicate of*. A node is a
   **fixed 220 units wide** and its title wraps — at most three lines of
   ~28 characters, then "…" — so a long title can never stretch the graph
   (`wrapLabel`). There is **no card around it** (on request): the legend,
   the zoom and the graph sit straight on the page, and **+ New task** sits
   beside the Auto-connect switch, opening the editor on a new task as the
   WBS and Gantt do. Separate groups stack as blocks. **Every task is on the
   page by default**, connected or not: the page is for planning what to do
   next, and a graph that quietly drops two-thirds of the work cannot be
   planned from. The lanes hold **only connected work**; every task with
   no connection waits in a separate **NOT CONNECTED tray to the right of the
   lanes** (on request), open work first by due date and finished work last,
   a column per ten tasks up to three, so it can be dragged onto the flow —
   connect it and it moves into its owner's lane. There is **no way to hide
   them**: the "Unconnected" toggle and its per-device key were removed on
   request. A node is **12px type with about 11px above and below it** (on request:
   `NODE_TOP` / `NODE_FOOT` / `LINE_H` in `nodeGraph.js`, 30 characters a
   line). **Hovering a task also shows a + at its right edge**: it opens a
   small pop-up — "What comes after …?" — with a search box (case and
   accents ignored; empty, it lists the project's open tasks). Picking a
   task connects it as coming after the hovered one, the same `dependsOn`
   write a drag makes; when the search finds **nothing**, the one blue
   **Add** button (Enter does the same) creates the task in the hovered
   one's project, phase **and lane** — the same person accountable, told by
   an assignment notice — already waiting on it, with Undo (`nextTaskDraft`
   in `nodeGraph.js` is that payload). **Add task**, an outlined button
   beside the search box, is always there: it opens the **task editor** on
   that same draft (typed text as the title) instead, for a task that needs
   more than a name — nothing is written until Create task, and the editor
   sends the assignment notice. The + is
   drawn only for a task this person may change, and is `aria-hidden` like
   the connect dots — the editor's Dependencies & relations is the
   keyboard path. `AddMenu` is exported so `tests/ui/swimlaneAdd.test.mjs`
   can drive it. How to read and wire the chart is in the ⓘ at the head of the
   legend, not a paragraph over the graph.
   **Auto-connect by date** is a **switch, off by default** (on request: the
   graph is the connections the user chose, and the date order is a guide to
   wiring the ones that matter, not the main picture); turning it on is
   remembered per device in `task-monitor.node.autoConnect.v1`. It adds a
   fifth kind, `sequence`: inside
   one project, each task follows the ones planned at the date before it
   (`plan.startDate`, else the due date). It is the only **inferred** line —
   thinner, dotted, in info blue, "(auto)" in the legend, and **never
   stored**. Tasks on one date share a column instead of being chained in an
   order nobody chose; a busy date pair (more than four pairs) is joined
   through its first task; a pair already connected, or already in order
   through other tasks, gets no extra line; and a line that would make a loop
   with a stated dependency is not drawn. A task with no date is not guessed
   in. **Connecting by hand**: hover a task and a dot appears at its top and
   bottom; drag the bottom one onto the task that comes next (the top one onto
   the task that comes first) and a menu offers comes before (either way round) ·
   part of · related · duplicate of. It writes **the same fields the task
   editor writes** (`connectionUpdate` in `nodeGraph.js`), so the line is real
   on the Gantt and in the editor too; an option it cannot write says why —
   already connected, a loop, two workspaces, a task you may only view
   (`taskRights`) — instead of failing after the click. Clicking a line
   removes it (`disconnectUpdates` drops every statement behind it, from
   both ends) or, for a dotted one, **saves it as "comes before"** — the
   only way an inferred line is ever written. Every write has an Undo. It is a Board page: the
   toolbar's Project · Status · person · Find narrow it through `scopeTasks`
   like every tab, and a task the filter left out that a shown task connects
   to is drawn **faded** rather than dropped — hiding the other end of a
   dependency hides the reason a task is waiting. A **loop** in the data (A
   waits on B waits on A) must not hang the page: the edge closing it is left
   out of the ranking, still drawn, in red. Hover or focus a node to light its
   neighbours; click (or Enter/Space — `activateProps`) to open its editor;
   zoom − / + / Fit / 100%. All the geometry is the pure
   `services/nodeGraph.js` (`buildGraph` → `layoutSwimlanes`), tested by
   `nodeGraph.test.mjs`. The per-device keys kept their `task-monitor.node.*`
   names through the rename, so nobody's choices were reset.
4c. **Workload** (Board → Workload, T-0161) — about **one week the user
   picks** (← Previous week · the week · Next week → · This week, honouring
   the week-start preference). It used to be one bar per person of every open
   task's remaining estimate, dated or not — a number with no week behind it
   that nobody could check, so it was rebuilt on request. Four tiles —
   Planned, Actual (logged), Capacity, Planned vs capacity — then a row per
   person with **two bars on one scale**: PLAN (segmented by project) and
   ACTUAL, the cap notch through both, and the gap in words (`+3h over plan`,
   `4h under plan`, `on plan`, `2h unplanned`). The arithmetic is the pure
   `weekWorkload` (tested): **planned** = every task whose plan touches the
   week, finished or not, its estimate spread evenly over the **weekdays** of
   its plan (`planDays`; an all-weekend plan uses its own days; a due date
   alone is a one-day plan, as the Gantt reads it), the week taking its share
   of those days, split evenly between a shared task's assignees, no estimate
   → `HOURS_PER_TASK` and marked **assumed**; **actual** = hours logged with a
   date in the week, for whoever logged them, on the tasks the view shows (so
   the Board's filters apply to both halves); **capacity** = 40h a person,
   holidays not known. Clicking a row opens its **working** — every task's
   share as a sum a reader can redo ("12h estimate × 4 of 8 workdays"), every
   logged task with its entries, and how many of theirs have no dates (they
   belong to no week). Work nobody owns is a "Not assigned" row, last, not
   counted against anyone's capacity; people with nothing that week are
   named in one line, not drawn as empty rows. The activity listener holds
   only the newest page, so a week older than it says so and offers **Load
   older logs** rather than reading short. "How these numbers are worked out"
   is always on the page.
4. **Calendar** — Month grid, and the page the Board rail opens. **Tasks are draggable between days to reschedule** — drops update `plan.endDate` and shift `plan.startDate` to preserve duration. Click a task to edit. A day chip is **tinted in its status** — the Swimlane's own tints: grey Not started, light orange Working on it, light blue In review, light green Done — with no coloured edge, and a done task is **never struck through or faded** (on request).
9. **Review** (the Reports hub's "Summary" tab) — five `<Tile>`s, a **period band**
   (`.period-bar`) that is deliberately not among the commands because it decides what
   every number below it means, hours-by-project, daily-hours strip, and the
   overdue/completed/bottleneck lists.
5. **My week** (a panel on the Dashboard's Overview; it was its own **Week** tab
   until that was removed on request) — everything assigned to *you*, from
   **every workspace you belong to**, in seven day columns honouring the
   week-start preference. Each card names its workspace, because the point is
   that they are mixed. Bucketing is the pure `services/myWeek.js`; a drop goes
   through `moveTaskToDay` in `services/workload.js`. Reads through
   `subscribeToMyTasksAcrossWorkspaces` — filtered at the server. The week and
   the drop sequence are `hooks/useMyWeek.js` (with an injectable `commit`), so
   a test can perform a drop.
7. **Projects → Portfolio** — health tiles (Active / At risk / Due ≤ 14d /
   Delivered, rated by `services/portfolio.js`, so the Dashboard, the Portfolio
   and the Timeline cannot disagree about what amber means), then the project
   table and phase CRUD. It **opens grouped by segment** (T-0153): a segment is
   what somebody decided the project *is*, while health is a derived judgement
   that moves week to week — opening on the stable grouping means the page looks
   the same tomorrow. `Group: Health` is one click away. **Projects are indented
   under their segment's name** (`.ptable-name-cell`, on request).
   **Archived projects fold away at the foot of the page** rather than sitting in
   the grid behind a small badge, where a finished project looked live at a
   glance — which is also why the separate Archive tab could go. **The
   editor's footer button says the other state** (on request — an archived
   project had no way back): **Archive** on an active project, **Active** on
   an archived one (`unarchiveProject` in firebase.js), each closing the
   editor with an Undo. Open an archived card from the fold to find it. Each saved
   project gets an **Ask about this project** panel: the digest is that project's
   tasks and activity only, grounded in the project's own NotebookLM notebook
   (falling back to the workspace's), with the cited sources beside the answer.
   **Templates section** lists all saved task/project templates with delete + use
   actions.

7b. **Projects → Timeline** — one row per PROJECT: its span as a tinted bar
   filled by completion, a red Today line, and a ◆ where each phase ends. It is
   **not** the Board's Gantt zoomed out — that chart is one row per task and
   answers a different question. Geometry is the pure
   `services/projectTimeline.js`: the window is every project's own extent and
   **always contains today** (a timeline whose "now" is off the edge is a picture
   of somebody else's project), bars are clamped into it, and the ruler is
   labelled from the window's real dates rather than a fixed list. The mockup
   draws a "milestone"; this app has no such field, so the diamond marks the last
   dated task in each **phase** — a real date — and the legend says "Phase end".
   A project nothing in which has a date gets no bar and says so.

8. **Settings** — Five routes now, not six: Tutorial moved out in T-0158 and is a Settings **tab** of its own again (its own route, not a section). Per-device prefs: theme override, default project, week start. **Automations** section: rules as dropdowns, the run log, and the notices they raised for you. **Account section** with Google sign-in / sign-out. **Notifications section** with permission status + enable button. **Knowledge base (NotebookLM)** with setup / sign-in / empty / ready states, Re-check, notebook table, source add and per-notebook usage. Data export.

## v5 Cross-cutting features

- **Code-splitting** — Board is eager; every other view is `React.lazy()` + Suspense.
- **Time tracker** — Single-track timer in localStorage. Topbar widget shows live elapsed time. ▶ button on each Board card starts tracking. Stop → modal pre-filled with elapsed hours → log activity in one click.
- **Recurring tasks** — Two paths, both idempotent on `recurrenceParentId` + the due date. (1) On marking done, `spawnNextRecurrence` creates the next instance with shifted plan dates (daily/weekly/monthly + interval); subtasks reset. (2) On schedule: `useRecurrenceCatchUp` runs on load and hourly, and `catchUpPlan` (pure, `services/recurrenceSchedule.js`) works out every occurrence that has become due and is missing — so a series nobody ever ticks off still comes round. Bounded: due today or earlier (`HORIZON_DAYS = 0`), nothing older than `STALE_DAYS`, at most `MAX_PER_RUN` per series per run. **The note in the recurrence editor must describe both paths and the limit on the second** — it named only the on-completion path for as long as there were two, which reads as "a ritual nobody ticks off stops", the opposite of what a schedule is for. The catch-up runs in the app, not on a cloud schedule, so "the next time somebody opens the app" is part of the sentence, not a footnote. `tests/ui/copy.test.mjs` fails the build if either half goes missing.
- **Templates** — Two kinds: `task` and `project`. Save-as-template button in editors. Picker in TaskForm (task) and as click-to-use cards in Projects view (project).
- **Notifications** — Service worker at `public/sw.js`. Browser notifications fired for newly-overdue tasks (deduped by `localStorage`-tracked "shown" set). Permission requested from Settings. Scan runs on load + every 5 min.
- **Google sign-in** — `signInWithGoogle()` does `linkWithPopup` if anonymous (keeps existing data), `signInWithPopup` otherwise. `signOutUser()` signs out then re-anonymous-signs-in so the app stays usable. Sidebar footer shows avatar + name when signed in.
- **Due-task alerts** — `DueTaskAlertModal` is mounted once in `ApprovedApp` (App.jsx) and shows **one task at a time**. Eligibility lives in the pure module `src/services/dueAlerts.js` (`isDueForAlert`, `buildAlertQueue`): not done, has `plan.endDate`, and `plan.endDate <= today + leadDays`. Queue order: most overdue → priority → title. `useDueAlertQueue` recomputes every 60 s and on task changes, keeps the on-screen task pinned, and hides (without dequeuing) during quiet hours, while another `.modal-backdrop` / the celebration is open, or while the timer runs for that task. **Snooze / skip are per-device localStorage** (`task-monitor.dueAlerts.{snooze,skip}.v1.<uid>`) — tasks are shared, so never persist them on the task doc. The prompt block calls `generateClaudePrompt` once per task and caches it in `task-monitor.dueAlerts.prompt.v1.<taskId>` keyed by `updatedAt` (user edits are kept); **Run** goes through `askAI` (`meta.kind = 'due-alert-run'`). The browser notification scan (`useOverdueScan`) uses the same `buildAlertQueue`, so both surfaces agree. Settings → *Due-task alerts* stores `settings.dueAlerts` `{ enabled, leadDays, defaultSnoozeMin, quietFrom, quietTo }`. **`enabled` defaults to `false`** — it interrupts and it spends AI budget, so it is opt-in. Devices that saved the old default-on value are cleared once by `applyDueAlertOptIn` in `useSettings.js` (flagged by `task-monitor.dueAlerts.optIn.v1`, so a deliberate opt-in is never undone). `enabled` gates **both** surfaces: the modal and `useOverdueScan`'s browser notifications. It used to gate only the modal, so a user who switched alerts off kept getting desktop banners every five minutes and read that as broken (T-0107). Keyboard: Esc = default snooze, D = done, S = skip. The × in the dialog header is **close all**: it mutes every alert for the rest of the day on this device (`task-monitor.dueAlerts.mutedOn.v1.<uid>`, nothing is skipped); `DueAlertBell` was the topbar's on/off **switch** for the whole feature; the top bar was cleared in T-0146 and it is no longer mounted, so **Settings → Notifications** is the switch. That is the only reason removing it was safe: a feature whose only control is hidden while it is off has no way back on.
- **Automations** — "when this happens, do that", authored in Settings → Automations as dropdowns and run by `onTaskAutomations` (`functions/automations.js`). The vocabularies, the matching, the plan, the one-sentence description and the refusals all live in the pure `functions/src/automations.js`, which the **editor imports directly** — one vocabulary, so the form and the runner can never mean different things. Admin-only to write, member-readable. Every run is logged to `automationRuns`; "Tell someone" writes a `notifications` doc that the same panel shows the person it was for. Loop guards: `wouldLoop()` refuses a rule that would set off its own trigger, and every write the runner makes carries `lastAutomationRunId` so the next `onDocumentWritten` ignores it.
- **Daily reminder email** (T-0164) — the app stopped only taking dictation: at
  **07:00 Asia/Manila** `dailyTaskDigest` (`functions/dailyDigest.js`) sends one
  message carrying **what is due today, what is due tomorrow, and the top five
  still open from the last seven days** — the three buckets as asked for. Which
  tasks and what it says are the pure, tested `functions/src/digest.js`; the
  function only reads, de-duplicates and sends. Six things about it are load-bearing:
  **It is opt-in per ACCOUNT.** `users/{uid}.dailyDigest.enabled`, set in
  Settings → Notifications, default false, and the sender also requires
  `status == 'approved'`. Not `useSettings` — that is per-device localStorage
  and a Cloud Function has no device to read it from. Emailing a teammate who
  never asked is how a Gmail sender gets filtered.
  **Once a day is enforced, not hoped for.** Cloud Scheduler delivers *at least*
  once, so `digestSends/{uid}_{date}` is created with `create()` — which fails
  if it exists — and the claim is taken **before** the send. A failure that
  costs somebody one morning is the better way to be wrong than an inbox that
  gets the same digest twice; the outcome is merged back onto the claim so a
  silent failure is still visible. `retryCount: 0` for the same reason.
  **One query, not one per person.** A single range on `plan.endDate` across the
  nine-day window (no composite index — a range on one field), grouped by
  `assignedTo` in memory. Twenty recipients would otherwise be twenty passes
  over mostly the same rows.
  **Manila days, not UTC days.** `isoInZone()` formats against the zone;
  `toISOString()` files the whole Manila morning under yesterday and the digest
  comes out a day wrong.
  **"Top 5" says what it cut from** — "top 5 of 12" — and a morning with nothing
  in any bucket is **skipped, not sent empty**: a daily email that arrives blank
  is a daily email people stop opening, and then the one that matters is missed.
  **The credential is never in the repo.** `GMAIL_APP_PASSWORD` is a Google App
  Password for `blueinnovation.ph@gmail.com` in Secret Manager
  (`npx firebase functions:secrets:set GMAIL_APP_PASSWORD`), read with
  `defineSecret().value()` **inside** the handler — reading it at module scope
  fails the deploy rather than the call. Sending needs Blaze (outbound SMTP).
  `sendDigestNow` is a callable that runs the identical path to the caller's own
  address without spending the day's claim, because otherwise the first proof
  the whole chain works is an email that does or does not arrive tomorrow.

## AI provider layer

```
functions/webhooks.js ← onTaskWritten / onActivityWritten: signs and POSTs
                        webhooks, logs every attempt to `webhookDeliveries`
functions/src/webhookEvents.js ← which events fire and what the body is (pure)
functions/index.js    ← aiProxy: holds the COMPANY key server-side. The browser
                        sends a prompt; the function checks the caller
                        (approved + company + aiEnabled) and calls Anthropic.
functions/src/authorize.js ← that check, as a pure tested function
bridge/ai.mjs         ← the only place that spawns `claude`; also API + mock
bridge/notebooklm.mjs ← the only place that spawns `notebooklm` (knowledge base)
bridge/server.mjs     ← localhost HTTP: /health /ai/complete /ai/json /ai/recheck
                        /ai/settings /ai/usage /knowledge/*.
                        127.0.0.1 only, origin allowlist.
src/services/ai.js        ← the only place the frontend picks a brain.
                            askAI / askAIJson / detectProvider / aiSettings
src/services/knowledge.js ← the only door to /knowledge/*; shared probe + cache
```

`/knowledge/*` routes (all on the same origin allowlist; a CLI failure is a
**502** carrying the CLI's own message):

| Route | Does |
| --- | --- |
| `GET /knowledge/status` | cliFound / authenticated / hint / notebooks (cached 60 s) |
| `POST /knowledge/status/refresh` | Re-check: clear caches and re-probe |
| `GET /knowledge/notebooks` | `[{ id, title, sourceCount }]` (cached 5 min) |
| `GET /knowledge/sources?notebook=` | `[{ id, title, kind }]` |
| `POST /knowledge/sources` | `{ notebook, kind:'url'\|'text', url \| title+text }` |
| `POST /knowledge/ask` | `{ notebook, question, conversationId?, source? }` → answer + citations |
| `GET /knowledge/usage?notebook=` | `{ stats, recent }` from the local ask log |
| `PATCH /knowledge/asks/<id>` | `{ helpful }` — local log only |

**Grounding.** `askAI(system, user, { ground: { notebookId } })` asks the
notebook first and prepends its answer to the system prompt as authoritative
source material (truncated to 8 000 chars). Only `claude-code` can ground; the
other providers return `degraded` with the reason. A failed lookup still
answers — with `degraded` + `grounding: null` — never a swallowed question.
Surfaces: Ask AI ("Ground with my notebook"), the due-task alert prompt block,
and `generateClaudePromptFull`.

- **A company's API key never reaches a browser.** It lives in
  `companies/{id}/secrets/anthropic`, readable only by a superadmin and by the
  `aiProxy` function (admin credentials). The company document carries a
  `hasApiKey` boolean, not the key. `getEffectiveApiKey()` returns ONLY a
  superadmin's own device key. Members' AI goes through provider `'proxy'`.
- **One chokepoint.** New AI features call `askAI` / `askAIJson` (or the
  `callClaude` / `callClaudeJson` wrappers in `anthropic.js`). Never `fetch`
  a model directly, and never spawn the CLI from anywhere but `bridge/ai.mjs`.
- **Hermetic CLI invocation.** `--safe-mode --strict-mcp-config --tools ""`
  and the role in `--system-prompt` (not prefixed to the user prompt). Dropping
  any of these turns a 280-token question into a 99,000-token one and lets the
  operator's own MCP servers editorialise in the answer.
- **Installed is not signed in.** `claude --version` succeeds either way, so the
  bridge says at startup when nobody is signed in, and a call that fails for
  that reason carries `code: 'claude-signed-out'` and the command that fixes it
  as `operatorHint`. The reason is in stdout's JSON; stderr is only warnings
  (`cliFailureText`). The CLI is spawned with stdin **ignored**, or it waits
  three seconds for input on every call.
- **A denied tool exits 0.** `parseCliResult` throws on non-empty
  `permission_denials` — the model's apology must never be stored as an answer.
- **Web access** is a provider capability: pass `{ web: true }` to `askAI`. Only
  `claude-code` can browse; other providers return the answer marked `degraded`.
- **Provider ≠ transport.** `claude-code` means the bridge is running the CLI
  (subscription, can browse, can ground). `bridge-api` means the same bridge is
  running on an `ANTHROPIC_API_KEY` — billed per token, and it can do neither.
  Both route through the bridge (`isBridgeProvider`); capability checks use
  `canBrowse(provider)` / `canGround(provider)`. `bridge-api` is never offered
  as a choice in Settings; it is what the bridge turns out to be.
- **Why AI is OFF comes from `aiUnavailableCopy(status, { isOperator })`.**
  `available` goes false for two unrelated reasons — the company gate, and
  nothing being connected — and an empty state that writes its own sentence
  describes only one of them. The AI helper blamed a missing company key
  whatever the cause and pointed at Settings → User Management, a superadmin-only
  screen, at a reader who cannot open it (T-0125). It returns
  `headline` + `detail` for anybody and `operatorHint` for `<AiOperatorHint>`,
  the same split `knowledgeCopy` makes.
- **The AI brain panel's wording comes from `providerLabel` / `providerHeadline`**
  in `services/ai.js`. Components must not write their own — that is how a
  bridge billing API tokens ended up advertising "no API billing".
- **Degraded ≠ success.** Every fallback sets `degraded` + `reason`. Propagate
  it; don't render a fallback as a clean result.
- **Gate UI with `useAiStatus()`**, not with `getEffectiveApiKey()` — the CLI
  needs no key, so a key check would hide AI from CLI users.
- `npm test` runs `bridge/ai.test.mjs` (`node --test`). Never spawn the CLI in
  a unit test.

## Claude logs the work — the connector (Phase 1)

Work happens in Claude now; re-typing it into the activity log was the
hassle. **One line pasted into Terminal** connects a Mac, and from then on
every Claude Code session — Terminal or the desktop app's Code tab — becomes
a **draft** activity entry on the Dashboard, waiting for **Accept**. Drafts
first, on request: nothing reaches the activity log, Reports or a task's hours
until somebody accepts it. Only an operator sees it for now ("just me first").

```
public/connect.sh            ← the one paste: downloads the connector, pairs, wires Claude
public/connector/tm.mjs      ← Keychain, sign-in, Firestore REST (zero dependencies)
public/connector/pair.mjs    ← pairing code → a sign-in as the person, once
public/connector/hook.mjs    ← Claude Code Stop hook: the session → a draft
public/connector/transcript.mjs ← what a session did, read off its transcript (pure)
public/connector/mcp.mjs     ← Task Monitor as tools in Claude (my_tasks, find_tasks,
                               get_task, link_folder, log_work); reads tasks, writes drafts only
public/connector/setup.mjs   ← merges the hook / tools into Claude's settings, and back out
services/claudeConnector.js  ← the app's half: the code, the command, draft → activity (pure)
components/ClaudeConnectSection.jsx ← Settings → AI → "Claude on this Mac": Connect, devices
components/ClaudeDraftsPanel.jsx    ← Dashboard → "From Claude", above My week, only when non-empty
```

Six things about it are load-bearing:

**No server.** It was going to be a cloud function trading a personal key for
a custom token; the billing account is closed, so a new function cannot be
deployed (see the functions memory), and the design moved to one that needs
none. **Connect** encrypts the person's Firebase refresh token (AES-GCM, a
fresh key), stores the ciphertext at `connectorPairings/<id>` for 15 minutes,
and puts the id and the key in the code. `firestore.rules` let anyone `get` a
LIVE pairing by id (the Mac has no sign-in yet — that is what it is reading),
never `list`, and accept only those five fields. The Mac decrypts, signs in
with `securetoken`, keeps the token in the **macOS Keychain**, and deletes
the pairing, so the code left in the shell history is dead. From then on it is
the person, through Firestore's REST API, and the rules decide as they do for
the browser — it works with the app closed.

**Its own folder: `~/.task-monitor/connector`.** `~/.task-monitor` itself
belongs to the AI bridge (`bridge-config.json`, `bridge-token`); the first
draft of `--uninstall` ran `rm -rf` on it. Uninstall now removes only a path
ending in `/connector`, and `tests/ui/claudeConnector.test.mjs` fails the
build if that changes.

**Merged, never overwritten.** `setup.mjs` adds one Stop hook to
`~/.claude/settings.json` and one server to the desktop app's
`claude_desktop_config.json`, backing each file up once beside itself; a
second install changes nothing and uninstall restores the file exactly
(tested). Claude Code's own tool list goes through `claude mcp add --scope
user`, never by editing `~/.claude.json`, which the running CLI rewrites.

**One draft per session, growing.** The Stop hook fires every turn, hands
off to a detached worker and exits at once (a hook that makes Claude wait is a
hook people remove). The worker rewrites `activityDrafts/<sessionId>` while it
is pending; once accepted or discarded, the next turn starts `<id>~2`,
counting only work after that point. Hours are the transcript's own timestamps
with every pause capped at **ten minutes** — real time, not a guess, and not
lunch. The summary is the desktop app's end-of-turn recap when there is one,
else Claude's closing message; the heading is what the person asked.

**Which task.** Started with `TASK_MONITOR_TASK_ID` set (Phase 2's Run
button) → that task. Else the longest `claudeFolders` link containing the
session's folder (`link_folder`, or the "Always log work in <folder>" box on
Accept). Else none, and the draft asks when accepted. **The card's Task dropdown
offers only the open tasks of the workspace chosen in the left sidebar** (on
request; every one under "All workspaces"): `pickableTasks` takes
`useScopeWorkspaceIds()`. The task a draft came with stays on its list wherever
it lives, marked "(in <workspace>)", and a task picked by hand is let go when a
switch of workspace takes it off the list, so Accept never logs to a task the
picker does not show.

**Accept is one commit**: `acceptActivityDraft` stages the activity and its
counter bump (`stageActivity`, which `addActivity` now uses too) and closes
the draft in the same batch. **A refused listener is opened again**
(`subscribeWithRetry`: 5 s, 15 s, 30 s, then every minute): Firestore closes a
listener for good on its first error, and the first Connect ever pressed sat on
a page opened just before the rules were published — the Mac paired, its
device record was written, and the page never noticed. The bridge's own CLI calls carry
`TASK_MONITOR_NO_DRAFT=1`, so the app's quick AI questions are not drafted as
work. The phone app has no drafts panel yet.

**Not yet:** Phase 2 (Ask AI as a workbench — today's queue with **Run**,
which opens Claude in the project's folder with a brief) and Phase 3 (Claude
working in the background, streamed into the app).

## The assistant — prepared work, waiting for a yes (Stage 1)

A chief of staff for the tasks in the bell. **Click a task and it reads
everything on it, then opens the next step, written out, to decide on:
Approve · Modify · Later · Decline.** **Plan** does that for every task in the
bell and goes through them one by one, and runs by itself once a day. Desktop
only and operator only for now ("just me first"); a phone has no bell yet.

```
services/assistant.js      ← every rule (pure): what may be proposed, when, the links
services/assistantAi.js    ← its two questions (prepare, change), through services/ai.js
hooks/useAssistant.js      ← the list, prepare(task), and the plan that calls it for each
components/AssistantBell.jsx   ← bell + list + what each decision does; in the
                                 header's `tools`, so it is on every page
components/AssistantDialog.jsx ← the pop-up (and AssistantPreparing, while it reads): writes nothing
assistantItems/{id}            ← { userId, kind, status, remindAt, title, why, taskId, … }
assistantDays/{uid}_{date}     ← "today is planned", claimed in a transaction
```

**The bell's list starts with the person's unfinished tasks** (on request), in
three groups, always in this order: **Due today · Not finished yesterday · Due
tomorrow** (`dueWork`; empty groups are left out). Nothing older, later or
undated is listed. It first showed one group at a time, which read as
yesterday's being missing. Any status but Done counts; the due date is
`plan.endDate`; whose it is, is `isMyWork`. They are live from every workspace
(`subscribeToDueTasks`: an equality and an `in`, no index). **A click opens the
prepared work, never the task editor** (on request: the editor is a form, and
this is meant to hand over something to approve); the editor is one link away in
the pop-up. A row says what is ready for it, or that it is being prepared. The badge counts today's and yesterday's tasks plus
prepared work for anything else — never tomorrow's.
**One task, one question** (`prepareWork`). `getTaskHistory` reads the task's
whole activity log, every comment, its linked tasks and the goals;
`taskDossier` adds the description, the checklist, the project and what was
proposed before, declined reasons included; and one answer comes back with
where it stands, the next step and the finished draft. It was one question over
a list of titles and then a draft from the description alone, which is why the
drafts did not know the work. What is too long is cut from the oldest end and
counted, and the pop-up prints how many entries and comments were read. An
uploaded file is given by name only: its address opens it for anyone.
**The plan works on exactly those tasks**, in that order, two side by side, and
with none it prepares nothing. A task with something waiting or started, or
decided on today, is left alone (`tasksToPrepare`); a click prepares it all the
same. `nextToReview` never lets the second come up while the first is still
being prepared. One task that fails does not cost the others.
**Prepared work is shown only while its task
is in the three groups** (`itemStands`), or when the person set its reminder
themself (`postponed`); the next plan closes the rest as `expired`.

| Kind | Approve does |
| --- | --- |
| `email` | opens Gmail's compose window filled in; the person presses Send |
| `document` (a prompt) | opens Claude in Terminal (`claude-cli://open?q=`) with the prompt typed in; the person presses Enter |
| `report` | builds `buildStatusReport` from live data and saves a .docx |
| `schedule` | writes the task's plan dates, with Undo; done at once |

The other three then sit under **Started** until **Log** (an activity entry,
in one commit with the item) or **Close**. Things that are load-bearing:

- **Nothing leaves by itself.** There is no send and no run in the code, and a
  test fails the build on one. Gmail and Claude are opened, never driven.
- **An address is never invented.** The AI is given names, never addresses;
  `resolveEmail` answers only with a member's own address or one written in the
  task. Two members of one name is a blank, not a guess.
- **`MAX_ITEMS` caps one plan** at ten tasks; a day fuller than that is prepared
  by clicking.
- **The day is claimed before the AI is asked** and marked `released` if it fails
  (never deleted); a
  claim older than ten minutes was a closed tab and may be taken over.
  `assistantDays` is readable by ID, because the first read is of a document
  that does not exist and so has no owner for a rule to check.
- **Nothing reminds at night.** A moment from 8 PM until 6 AM moves to nine the
  next morning (`remindAtFor`), half an hour apart; a plan made late used to
  remind at 12:11 AM.
- **The bell gives a failure with its fix** (`describeAiFailure(…, { isOperator:
  true })`), because only an operator has one.
- **Focus opens on ×, never on Approve**, and the pop-up never opens over
  another dialog, over somebody typing, or in quiet hours.
- `window.open` and the link click happen **inside the click**, before any
  `await`, or the browser blocks them. Text too long for a link is copied
  instead (`GMAIL_URL_MAX`, `CLAUDE_PROMPT_MAX`).

**Not yet:** Stage 2 (Claude doing approved work in the background) and
Stage 3 (approving on a phone, repeating work).

## Exports — getting work out of the app

One module builds them all: `src/services/exporters.js`. Content is described
once as a list of blocks (`heading`, `paragraph`, `bullets`, `table`,
`keyValues`) and rendered to **.xlsx · .docx · .pdf · .md · .html · .txt · .csv**.

```
services/exporters.js      ← the document model + all seven writers
services/taskExport.js     ← a task list as a document (Board, Gantt, Projects)
services/activityExport.js ← buildActivityLogDocument() (Activity Log, its bulk
                             bar, the WBS activity modal, Projects) and
                             buildWbsDocument() (the WBS modal)
services/minutesExport.js  ← one set of minutes
components/ExportButton.jsx← "Export ▾" — the menu, the spinner, the filename
```

- **The libraries are dynamic imports.** `exceljs` (908 kB), `jspdf` (390 kB)
  and `docx` (394 kB) are code-split and never in the eager bundle; a user who
  never exports never downloads them. Keep it that way — a top-level import of
  any of them lands on every page load.
- **Every file goes through `downloadFile()`**, so every name is
  `<name>-YYYY-MM-DD.<ext>` in the user's own day.
- **`build()` runs only when a format is picked**, so a page never prepares an
  export nobody asked for.
- **Only `exportError()` messages reach the user.** Anything else that escapes
  an export is a library's internal complaint; `ExportButton` shows a generic
  sentence instead.
- A document with a `sheets: [...]` array gets proper worksheets in Excel;
  without one, the first `table` block is used.

## Telling the user something

```
hooks/useActivate.js   ← activateProps(onActivate, { disabled, label }): every
                          prop a div needs to really be a button — Enter AND
                          Space, preventDefault so Space does not scroll
hooks/useModalDialog.js ← turns an EXISTING modal into a real dialog: spread
                          backdropProps + dialogProps, give the heading
                          `id={modal.titleId}` (or pass `title:` when there is
                          no heading). role=dialog, aria-modal, focus trap,
                          Escape, focus restore, backdrop click. Pass
                          `open:` when the component owns the modal's
                          open/closed state — see the pitfall below.
                          Modals stack: only the top one answers Escape and
                          Tab (`enterModalStack` / `isTopModal`, shared with
                          Dialog.jsx's Modal)
components/Toast.jsx   ← useToast(): a message, optionally with Undo
components/Dialog.jsx  ← useDialog(): await ask.confirm(…) / ask.prompt(…)
                         plus the Modal shell (role=dialog, focus trap, Escape)
services/access.js     ← friendlyError(err, fallback): one plain sentence
services/errorMessages.js ← describeCrash() for a crash; describeAiFailure(err,
                         fallback, { isOperator }) for an AI failure → one
                         sentence for the screen + the operator's version for
                         the console; isPlainUserMessage() is the guard
hooks/useUserProfile.js ← isOperatorProfile() / useIsOperator(): who may be
                          shown operator copy (an approved superadmin)
```

Both providers are mounted once, in `App.jsx`. A component calls the hook; a
module-level helper cannot, so it returns a result and the component speaks.

## Conventions

- **Dates as YYYY-MM-DD strings** in user's local timezone (Asia/Manila). Helper: `todayLocal()` — defined in `services/recurrence.js`, re-exported from firebase.js.
- **Logic goes in a pure service, not in a component or in firebase.js.** `services/recurrence.js`, `services/csv.js`, `services/askAiCore.js`, `services/access.js`, `services/dueAlerts.js`, `services/errorMessages.js` and `services/nlpQuickAdd.js` import no Firebase and no network — that is what makes them testable with `node --test`. Components render what those modules return.
- **Every downloadable file is date-stamped**: `<name>-YYYY-MM-DD.<ext>` from `downloadFile()` in `services/download.js`, using `todayLocal()` — never `new Date().toISOString()`, which is UTC and stamps Manila mornings with yesterday. Nothing outside that module may set `a.download`.
- **Timestamps** (`createdAt`, `updatedAt`, `loggedAt`, `lastActivityAt`) use `serverTimestamp()`.
- **A custom field is described in one place.** `services/customFields.js` turns a project's `customFields` into labels and chips (`taskChips`); the board card shows them and `taskExport.js` adds them as export columns. The table-column helpers (`customFieldColumns`, `columnIdFor`, `fieldIdOf`) went with the task table in T-0152.
- **An attachment belongs to the workspace.** Uploads go to `workspaces/{workspaceId}/{taskId|general|logo}/…` — `uploadPath()` in the pure `services/uploadPaths.js` builds every one and refuses a path with no workspace. `storage.rules` reads that workspace document to decide access, so any member can open, replace or delete the file. `users/{uid}/…` is frozen legacy: readable and deletable by its uploader, never written again.
- **Soft delete** via `deleted: false` flag; **archive** via `archived: false`. Never hard-delete tasks because activities reference them.
- **`userId` on every document** — keeps security rules trivial.
- **Palette: grey and white, one deep blue** (`/blueinnov-professional-design`;
  before it, light blue on cloud, and before that navy and orange on cream).
  `--c-accent` is `#0f4c8a` (`#3a7bc8` in dark) and is spent on the one primary
  button, the active tab's underline, the selection tint and progress fills.
  The neutrals are `--c-bg #f5f5f5`, white surfaces, `#e0e0e0`/`#d1d1d1`
  hairlines and `#242424` text; the rail, the crumb strip and every former
  navy hero (Settings, How to use, Tutorial, Ask AI, the project editor, the
  task editor's nav strip, The Priority) are light panels now. The phone app
  has its own `--m-accent` family on the same blue; its dark Priority card is
  kept as Home's single emphasis. **Orange survives only where it means something**: the "Working
  on it" status (`--c-st-doing`, `--m-orange` on `.m-rail-doing`), amber
  warnings ("offline", the warn chip, Ask AI's amber tone, an amber load), and
  project and avatar colours, which are data. `tests/ui/theme.test.mjs` fails
  the build if the accent stops being that blue in any of the three theme
  blocks, if an old canvas (cloud or cream) comes back, if a desktop rule goes
  above weight 600, if `index.html` loads the old web fonts again, or if the
  old brand orange is written by hand anywhere else.
- **Theme:** CSS variables in `:root` and `@media (prefers-color-scheme: dark)`. All tokens prefixed `--c-` (colors), `--s-` (spacing), `--r-` (radii). **The default is `'system'`** (T-0126) — it was `'light'` from before the System option existed, so a new user on a dark-mode Mac got a bright white app. No migration was written and none is wanted: a stored value always beats a default, so a device that chose Light keeps Light. **`color-scheme` is declared beside the tokens in all three states**, because native chrome — date pickers, number spinners, select popups, scrollbars — is painted by the browser and stays light without it, which is a white date picker inside a dark task editor.
- **Mobile** — at ≤720px the app is the **phone app** (`src/mobile`), not the desktop shell squeezed; see "The phone app". A desktop page that the phone embeds (Settings, Goals) must still work at that width.

## File Layout

```
src/
├── components/
│   ├── AppShell.jsx          ← icon rail + topbar + view router + global search + ⌘K
│   ├── PageHeader.jsx        ← breadcrumb + title + tabs; PageSubtitle / PageActions
│   ├── Avatar.jsx            ← a person as a coloured circle; colour derived from the id
│   ├── BoardToolbar.jsx      ← the Board hub's filters in the tab row: Project · Status · person
│   ├── FilterMenu.jsx        ← a tab-row filter as a dropdown, drawn like the find box (`.fbx`)
│   ├── FindItem.jsx          ← the tab strip's find box; writes ?q=, debounced
│   ├── TutorialView.jsx      ← Settings → Tutorial: the lesson rail, the active
│   │                            lesson, Try it here; the tour runs in the shell
│   ├── Board.jsx             ← kanban with drag-drop + swim-lanes + tag filter
│   ├── TaskForm.jsx          ← quick-add (top of Board)
│   ├── TaskEditor.jsx        ← the ported modal (T-0160): navy nav strip, the
│   │                            five editable meta fields, description +
│   │                            comments left, five tabs right (`.te-*`)
│   ├── DueTaskAlertModal.jsx ← two-column due alert: task + actions left, GenAI prompt right
│   ├── KnowledgeSection.jsx  ← Settings: NotebookLM setup states, notebooks, sources, usage
│   ├── AutomationsSection.jsx ← Settings: rule list, the dropdown editor, run log, notices
│   ├── WorkloadView.jsx     ← Board → Workload: one picked week, planned vs actual per person
│   ├── WBSView.jsx          ← Board → WBS: project › phase › item outline
│   ├── SwimlaneView.jsx     ← Board → Swimlane: the tasks as a flowchart, a lane per person
│   ├── WeekPanel.jsx        ← Dashboard's My week: my tasks from every workspace, by day
│   ├── AssistantBell.jsx    ← the bell on every page: prepared work, and what a decision does
│   ├── AssistantDialog.jsx  ← its pop-up: Approve · Modify · Later · Decline
│   ├── ClaudeDraftsPanel.jsx ← Dashboard's From Claude: sessions waiting for Accept
│   ├── ClaudeConnectSection.jsx ← Settings → AI: connect a Mac's Claude with one paste
│   ├── ShareLinksPanel.jsx  ← project editor: publish / refresh / turn off a link
│   ├── SharedViewPage.jsx   ← the public route: fetches one snapshot, no sign-in
│   ├── SharedSnapshot.jsx   ← renders it (board or timeline), fetches nothing
│   ├── InboxView.jsx         ← Messages → Inbox: the notices, as a page
│   ├── InboxBell.jsx         ← legacy 📥 bell; not mounted (see the chrome table)
│   ├── InboxPanel.jsx        ← the list of notices (presentational, harness-friendly)
│   ├── NotebookPicker.jsx    ← cache-only notebook select (never spawns the CLI)
│   ├── AddToNotebookButton.jsx ← ＋ Notebook on a task/artifact URL
│   ├── DueAlertBell.jsx      ← topbar switch: turns due alerts on/off, shows waiting count
│   ├── ActivityLogger.jsx    ← modal: log new activity (inline task switcher)
│   ├── LogActivityPicker.jsx ← "which task did you work on?" — the one copy
│   ├── LogTimeButton.jsx     ← pick → form → change task; not mounted (was the Dashboard's)
│   ├── ActivityEditor.jsx    ← modal: edit existing activity (atomic counter sync)
│   ├── TableView.jsx         ← activity table + bulk actions + CSV
│   ├── GanttView.jsx         ← timeline + draggable bars + dependency arrows
│   ├── CalendarView.jsx      ← month grid by plan.endDate
│   ├── ReviewView.jsx        ← Reports → Summary: tiles, stacked hours, by-project
│   ├── AutomationsView.jsx   ← Dashboard → Automations: a page for AutomationsSection
│   ├── PeopleView.jsx        ← Reports → People: utilization against a real cap
│   ├── VarianceView.jsx      ← Reports → Variance: plan vs actual, diverging
│   ├── LibraryView.jsx       ← Reports → Library: standing + saved reports
│   ├── ProjectsView.jsx      ← Projects → Portfolio: health, table, phase CRUD,
│   │                            and the project editor modal (`.pe-*`)
│   ├── ProjectSearch.jsx    ← find a project by typing; the goal editor's Add existing
│   ├── ProjectStructure.jsx ← the editor's Structure panel: phases, tasks, drag
│   ├── TimelineView.jsx      ← Projects → Timeline: one row per project
│   ├── GoalsView.jsx         ← Dashboard → Goals: ring, Target/Now, key results
│   ├── ProjectAskPanel.jsx   ← Ask about THIS project, grounded in its notebook
│   ├── HowToUseView.jsx      ← Settings → Guide: the data model as nesting,
│   │                            the loop, the status language and the REAL keys
│   ├── MonitoringView.jsx    ← Reports → Analytics (it was Dashboard → Monitoring
│   │                            until T-0157; the file kept its name, the route did not)
│   └── SettingsView.jsx      ← per-device prefs + data export
├── hooks/
│   ├── useTasks.js           ← useAuth, useProjects, useTasks, useActivities, useAllActivities
│   ├── useDueAlertQueue.js   ← one current due task + snooze / skip / markDone
│   ├── useInbox.js           ← one notices listener, however many components ask
│   ├── useRecurrenceCatchUp.js ← makes a due occurrence appear without a tick-off
│   ├── useMyWeek.js          ← the week you are looking at, and what a drop does
│   ├── useKnowledgeStatus.js ← is the knowledge base usable + which notebooks
│   ├── useNotifications.js   ← service worker, permission, browser-notification scan
│   └── useSettings.js        ← localStorage-backed settings + theme application
├── services/
│   ├── ai.js                 ← THE AI module: provider detection + askAI/askAIJson
│   ├── aiCredentials.js      ← company / personal API-key resolution
│   ├── anthropic.js          ← AI features (task drafts, summaries…) on top of ai.js
│   ├── askAi.js              ← Ask AI digest + narration
│   ├── dueAlerts.js          ← pure due-alert rules (tested by dueAlerts.test.mjs)
│   ├── logTime.js            ← which task "Log time" means, and what it says
│   ├── dueChip.js            ← the due date as a board card shows it
│   ├── myWeek.js             ← my week across workspaces: day columns and two rails
│   ├── effort.js             ← estimated hours vs logged hours, and the variance
│   ├── boardScope.js         ← what Stuck, a status, a person and Mine mean, for every Board tab
│   ├── activeWorkspace.js    ← which workspace is active after a snapshot, and
│   │                            why an EMPTY one must never clear it
│   ├── tutorials.js          ← the tours, as data: lessons, steps, selectors
│   ├── tutorialProgress.js   ← which lessons are finished, and what the rail says
│   ├── wipLimits.js          ← what a column may hold, and how long a card may sit
│   ├── duplicate.js          ← "do that again": what a copy carries and what it drops
│   ├── projectAsk.js         ← one project's digest, its notebook, its grounding badge
│   ├── taskTree.js           ← a promoted subtask that is still part of its parent
│   ├── knowledge.js          ← THE knowledge module: bridge client + shared cache
│   ├── mentions.js           ← who a message is for, and the notice they get
│   ├── nodeGraph.js          ← Board → Swimlane: edges, rows, lanes, routing, loops (pure)
│   ├── claudeConnector.js    ← the connector's code, command, and draft → activity (pure)
│   ├── workload.js           ← load per person; the weeks-grid arithmetic is
│   │                            kept but unrendered (see WorkloadView's header)
│   ├── writeBatches.js       ← chunkWrites: splitting a write into commits
│   ├── shareLinks.js         ← the read-only snapshot a client outside can open
│   ├── recurrenceSchedule.js ← which occurrences are due, and which are missing
│   ├── customFields.js       ← a project's own fields as chips, columns and labels
│   ├── ganttGeometry.js      ← where a plan bar sits, and what a drag on it writes
│   ├── taskStatus.js         ← what a status implies: progress and the actual dates
│   ├── tagFilter.js          ← "only #client", and where an activity's tags come from
│   ├── views.js              ← THE list of pages + HUBS: rail, tabs, ⌘K, not-found
│   ├── projectStructure.js   ← a project's phases and tasks as a tree, and what a drop writes
│   ├── projectTimeline.js    ← a project's span, the window, the ruler, the ◆
│   ├── goalProgress.js       ← how far a goal has got, and what it may claim
│   ├── accessControl.js      ← who has access, what it lets them do, last seen
│   ├── uploadPaths.js        ← where a file is stored, and what a delete orphans
│   └── firebase.js           ← init, CRUD, subscriptions, migration helper (dedup-cached)
├── mobile/                   ← the phone app (≤720px); see "The phone app"
├── App.jsx                   ← root: routes view based on URL hash; forks to
│                                the phone app on useIsPhone()
└── App.css                   ← single stylesheet, design tokens + components
```

## When Making Changes

1. **Preserve denormalized fields.** When an activity is created, snapshot `taskTitle`, `taskCategory`, `projectId`, `phaseId` onto it.
2. **Atomic counter updates.** Any new counter on `tasks` must be updated in the same `writeBatch` as the activity write.
3. **No hard deletes.** Set `deleted: true`.
4. **Composite indexes.** Every filtered+ordered query needs one. They live in `firestore.indexes.json` (deploy with `npm run deploy:indexes`) — add the entry there, not just by clicking the link Firestore prints in the console, or the next environment breaks. **And then actually deploy it**: the file and the project drifted completely apart once (BUG-033) and five pages went blank. `npx firebase firestore:indexes --project task-monitor-cbaf2` prints what is really deployed.
5. **Bound every query at the server.** `orderBy` + `limit` in the query, never `.sort().slice()` on the result: slicing after the download does not save a single read. Activity history pages with `loadMoreActivities(workspaceId, beforeDate)`; the live listener holds `ACTIVITY_PAGE_SIZE` entries.
6. **Mobile-first.** At ≤720px a phone gets `src/mobile`, so a feature a phone user needs has to reach the phone app too — a desktop-only page is a page a phone cannot open. The board still collapses under 960px.
7. **No build-time secrets** beyond `.env.example`. The config is checked before Firebase is imported: `main.jsx` calls `readFirebaseConfig(import.meta.env)` and renders `SetupRequiredView` when anything is missing, so `services/firebase.js` and `App.jsx` must stay dynamic imports there — `initializeApp()` runs at module scope.
8. **No general backend.** Static frontend + Firestore, plus the single-purpose `functions/aiProxy` (see AI provider layer).
9. **Theme tokens.** Use CSS variables (`var(--c-text)`) not hardcoded colors. Dark mode is automatic via `prefers-color-scheme`.

## What Each Hook Returns

- `useAuth()` → `{ userId, ready }`
- `useProjects()` → `{ projects, byId, loading, userId }` — runs migration on first call
- `useTasks()` → `{ tasks, loading, todo, doing, done, overdue, userId }`
- `useActivities(taskId)` → `{ activities, loading }`
- `useAllActivities()` → `{ activities, loading }` — cross-task, for Table view
- `useRecentActivities(days)` → `{ activities, byDay, totalHours, loading }`

## Key Firebase Functions

- `addTask`, `updateTask`, `setTaskStatus(task, nextStatus)`, `moveTaskStatus(task)` (cycle), `archiveTask`, `softDeleteTask`, `subscribeToTasks`
- `addActivity`, `editActivity(oldActivity, updates)` ← **syncs task counters atomically**, `updateActivity` (raw, no counter sync), `deleteActivity`
- `bulkDeleteActivities(activities)`, `bulkUpdateActivityCompletion(activities, status)` ← used by Table bulk bar
- `subscribeToActivities(workspaceId, taskId, cb)` ← **both** ids (see pitfalls), `subscribeToAllActivities`, `subscribeToRecentActivities`
- `addProject`, `updateProject`, `archiveProject`, `softDeleteProject`, `subscribeToProjects`
- `migrateLegacyCategories(userId)` — idempotent
- `todayLocal()` — YYYY-MM-DD in local timezone
- `uid()` — short random id (used for phase IDs)

## Out of Scope (Don't Build Unless Asked)

**Shipped since this list was first written — these are NOT scope violations:**

- **Multi-user workspaces and sharing** — `workspaces/{id}` with `members[]` + `acl{}`,
  and roles owner / admin / editor / viewer enforced in `firestore.rules`.
- **Invite by email** — an admin records an invitation on the workspace; the invited
  person joins themselves at next sign-in (`claimPendingWorkspaceInvites`), validated by
  `isClaimingWorkspaceInvite()` in the rules. No backend, no UID ever changes hands.
  Rules for it live in `services/invites.js`.
- **Google sign-in** — `signInWithGoogle()` in firebase.js (`linkWithPopup` when anonymous, so
  existing data survives). Anonymous auth is still the default way in, not the only one.
- **File upload bytes** — `FileUpload.jsx` → `uploadFile()` pushes to Firebase Storage under
  `storage.rules`. Plain attachment URLs (Drive, any external store) still work alongside it.

**Still out of scope:**

- A general server-side backend — Firestore is still the backend and the app is
  still a static SPA. The **one** exception is `functions/`, which exists solely
  so a company's Anthropic key can be held server-side (T-0034 / IMP-001): a
  shared secret cannot be kept in a browser. Deploying it needs the Blaze plan
  (`npm run deploy:functions`). Do not grow it into a general API.
- Server-side rendering.
- Running the AI bridge anywhere but `127.0.0.1` behind its origin allowlist.
- Real-time collaborative text editing.
- Server-sent push (FCM or similar). The service worker in `public/sw.js` only fires **local**
  notifications from a client-side overdue scan; nothing is pushed from a server.
- Email **beyond the daily reminder** (T-0164, below). One schedule, one
  template, to the person's own address, opt-in. No transactional mail, no
  invitations by email, no approval email, and nothing triggered by a write —
  `functions/dailyDigest.js` has one `onSchedule` and one callable, and that
  is the whole surface. **The approval email in particular stays impossible**:
  approval is not a thing this sends, which is why
  `services/approvalCopy.js` still says no email is sent and
  `tests/ui/approvalScreens.test.mjs` still fails the build on any screen that
  promises one.

**Also shipped since the list was written:**

- **Webhook delivery** — `functions/webhooks.js` signs each body with the webhook's own
  secret (HMAC-SHA256, `x-taskmonitor-signature`), retries transient failures on a
  0/30/300 s backoff, and logs every attempt to `webhookDeliveries` for Settings to show.
  https only; loopback and private-network addresses are refused.

## Development Workflow

```bash
npm install          # one install
npm start            # one run: vite + the AI bridge together (scripts/start.mjs,
                     # zero-dep launcher; Ctrl-C stops both; --no-ai skips the bridge)
npm run bridge       # AI bridge alone on 127.0.0.1:4319 (Claude Code CLI brain)
npm test             # bridge/*.test.mjs + src/**/*.test.mjs + tests/ui/*.test.mjs
                     # (node --test; jsdom + a rolldown JSX loader for components)
                     # never spawns `claude` or `notebooklm` — fixtures only
npm run test:rules   # firestore.rules against the Firestore emulator (needs Java)
npm run test:all     # both — run this before a deploy
notebooklm login     # optional: connect the NotebookLM knowledge base (see README)
npm run dev          # local at http://localhost:5173/  (vite base is "/",
                     # so the harnesses are /dev/<name>.html — NOT /task-monitor/…)
                     # dev/due-alert.html — harness that renders the due-task
                     # AlertDialog with sample tasks (no sign-in needed); ?ai=0 forces the offline template,
                     # &nb=1 pretends a notebook is configured
                     # dev/log-time.html — every state of the Dashboard's
                     # "Log time" button and the form it opens
                     # dev/due-chip.html — a board card at every due state
                     # dev/shell.html — the rail, the page chrome and every
                     # Board tab as a static sample (no sign-in); also the
                     # four How-to-use panels and the Tutorial page
                     # (NEW_SAMPLES['how-to-use'], NEW_SAMPLES.tutorial)
                     # dev/knowledge.html — harness for Settings → Knowledge base +
                     # NotebookPicker against the live bridge (no sign-in needed)
npx vite --config dev/mobile.vite.config.js --port 5176
                     # dev/mobile.html — the REAL phone app over sample data,
                     # every write applied in memory and logged. Its own server
                     # because its Firestore stubs must not leak into the app
                     # (launch.json: "mobile-harness"). View it at 375px.
HARNESS=desktop npx vite --config dev/mobile.vite.config.js --port 5178
                     # dev/desktop.html — the REAL desktop app over the same
                     # store, with ONLY services/firebase.js swapped, so every
                     # hook runs for real; two sample workspaces, signed in as
                     # a superadmin (launch.json: "desktop-harness").
npm run build        # produces dist/
npm run deploy       # builds + deploys dist/ to Firebase Hosting
npm run deploy:rules # Firestore + Storage rules. FAILS until somebody presses
                     # "Get started" on Storage in the console: the two halves
                     # go in one command, so the missing bucket aborts both and
                     # a Firestore rules change cannot ship at all.
npm run deploy:rules:firestore
                     # Firestore rules alone — the one that works today.
npm run deploy:pages # legacy: push dist/ to the gh-pages branch
```

## Common Pitfalls

- ❌ Storing dates as JS `Date` objects in Firestore — use string `YYYY-MM-DD` for date-only fields
- ❌ Building a CSV by hand in a component. Every export goes through `services/exporters.js`, so a page offers all the formats at once and every file is date-stamped by `downloadFile()`. Four pages kept their own writer and could only produce a CSV — the Activity Log, its bulk bar, the WBS and the per-project log, which are exactly the pages somebody sends to a client. `tests/ui/activityExportUi.test.mjs` fails the build if a component grows a CSV escaper again. Note the round-trip: a column this app **exports** must be an alias the import wizard **recognises**, or the app cannot read its own file back.
- ❌ Importing `exceljs` / `jspdf` / `docx` at the top of a module — they are megabytes, and `await import()` inside the writer keeps them out of the eager bundle.
- ❌ Naming a download with `new Date().toISOString().slice(0,10)` — that is the UTC day. Use `downloadFile(base, ext, content)` from `services/download.js`.
- ❌ Reading the activities collection just for a count — use the denormalized counter
- ❌ Getting one task's activity log from either half of the query alone. It needs **`workspaceId` AND `taskId`**, and this has broken twice in opposite directions. `where('taskId','==',id)` on its own is refused outright — rules are not filters, and that query could match a workspace the caller is not in, so the log came back empty everywhere. Filtering the workspace-wide listener down to one task instead is *silently* worse: that listener stops at the newest `ACTIVITY_PAGE_SIZE` rows **across the whole workspace**, so any task whose entries had scrolled past the cap showed "No activities logged yet." while Table and WBS still listed them. `subscribeToActivities(workspaceId, taskId)` passes both, needs no composite index (two equality clauses, sorted client-side over one task's own history) and no cap. `tests/rules/activities.rules.test.mjs` fails the build if either clause is dropped.
- ❌ `query(ref, where(...))` then `.sort().slice()` in the callback — the whole collection was already downloaded. Put `orderBy` and `limit` in the query and add the composite index to `firestore.indexes.json`.
- ❌ Using `arrayUnion` to push activities into a task document — they go in the root `activities` collection
- ❌ Renaming `userId` — it's referenced by security rules
- ❌ Adding new collections without adding security rules
- ❌ Hardcoding colors instead of using CSS variables — breaks dark mode
- ❌ Promising something the app cannot do — an approval email above all. There is no backend and no SMTP (see Out of Scope), so `services/approvalCopy.js` says "no email is sent, the page lets you in the moment someone approves" instead. `tests/ui/approvalScreens.test.mjs` fails the build if any screen promises one.
- ❌ Calling the session "anonymous". Anonymous auth was removed; use `sessionLine(profile, auth.currentUser)`.
- ❌ `alert()`, `confirm()` or `prompt()`. They block the page, cannot be themed, and give a screen-reader user no title and no focus management. Use `useToast()` (`toast.success/error/info`, with `{ undo }` where something can be taken back) and `useDialog()` (`await ask.confirm({ title, message, confirmLabel, danger })` / `ask.prompt(...)`). `tests/ui/noNativeDialogs.test.mjs` fails the build otherwise.
- ❌ Putting anything a call site re-creates each render into `useModalDialog`'s effect deps. The effect moves focus into the dialog, so it must run **once per open**. It was keyed on `onClose`, and almost every call site passes a fresh arrow (`onClose={() => setLoggingTask(null)}`) — so every render of the parent stole the caret back to the first field. Board re-renders whenever the workspace tasks listener fires: a teammate's edit, a counter bump, the user's own timer. `onClose`, `closeOnEscape` and `autoFocus` live in a ref the handler reads when it fires; the deps are `[open]` and nothing else.
- ❌ Calling `useModalDialog` above the early return of a component that is always mounted. The hook installs a **document-capture** `keydown` listener whose Escape branch calls `stopPropagation()`, which kills the key before anything else in the app sees it — so one such call site made Escape dead for the ⌘K dropdown, the Export ▾ menu, the inbox panel, the Task-table column picker, the tutorial tour and the due-task alert all at once. A component that owns its modal's open/closed state passes `open: <that state>`; the hook then does nothing at all while closed — no listener, no focus moved in, no focus restored. The Escape branch also returns early unless the panel is really in the document, so a forgotten flag cannot resurrect the bug, and `tests/ui/escapeKey.test.mjs` fails the build if a new call site needs the flag and does not pass it.
- ❌ A modal that is only a styled `div`. It needs `useModalDialog` (or the `Modal` component for a new one): without it there is no announcement, no Escape, and Tab walks straight out into the page behind. `tests/ui/modalSemantics.test.mjs` fails the build otherwise. `DueTaskAlertModal` is the one exception — it is `role="alertdialog"` with its own focus handling.
- ❌ A `div` with `role="button"` that handles only Enter. The ARIA button pattern is a contract: Enter **and** Space both activate, and Space must `preventDefault` or the page scrolls instead. Every such row was made keyboard-reachable by hand and most got it half-right. Spread `activateProps()` from `hooks/useActivate.js` — it supplies `role`, `tabIndex`, `onClick` and `onKeyDown` as one set, so they cannot drift. Enter-only is still correct on a **text input**, where Enter submits and Space types a space; `tests/ui/activateProps.test.mjs` tells the two apart and fails the build on the second.
- ❌ Losing the hierarchy when a subtask is promoted. `promoteSubtask` writes
  `type: CHILD_OF` on the new task — it used to write `'related-to'`, which threw
  the parent away at exactly the moment a checklist item started needing dates,
  an owner or its own log. `services/taskTree.js` reads that back: `rollup()`
  counts the checklist AND the promoted children as units of equal weight, so
  promoting one does not move the parent's percentage, and a parent explicitly
  marked done stays done whatever is underneath it. **Every walk is cycle-guarded**
  — `seen` plus `MAX_DEPTH` — because A child-of B child-of A is data that should
  not exist but must not take the editor down. (`asTree`, which indented the task table's rows, was deleted with that table in T-0152.)
- ❌ Rendering a project answer as workspace-wide, or a failed grounding as a
  clean one. `services/projectAsk.js` scopes the digest to ONE project (its
  tasks, and the activities that reach it by project id *or* through one of its
  tasks), resolves the notebook project-first with the workspace as the
  documented fallback, and returns three grounding states that are not
  interchangeable: grounded (with what it read and whose notebook), degraded
  (answered anyway, and marked with the reason), and never asked. The panel goes
  through `narrate` → `askAI` — no new provider path, no direct model call — and
  gates on `useAiStatus()`, never on a key.
- ❌ Duplicating by spreading the original. A copy carries the PLAN and drops the
  HISTORY: `services/duplicate.js` builds the payload, and the things that must
  never travel are listed in `NEVER_COPIED` (ids, counters, `lastActivityAt`,
  `recurrenceParentId`, the actual dates). Subtasks come back unticked with fresh
  ids — two tasks sharing a subtask id tick together — and a copied project gets
  NEW phase ids, or moving a task in one project moves it in the other. A
  dependency inside the copy is remapped to the copy; one pointing outside it is
  dropped, because a copy that waits on the thing it was copied from is wrong.
  `duplicateProject` writes the tasks in batches (twelve tasks is twelve round
  trips otherwise) and returns the ids, because `undoDuplicateProject` needs them.
- ❌ Writing from the ⌘K box. "Duplicate <project>" OPENS the project so its
  editor can say what is about to be copied and how far the dates move; copying
  twelve documents from a search box with no preview is not a thing a palette
  should do. The matching lives in `services/commandPalette.js`, not in AppShell.
- ❌ Blocking a drop that breaks a WIP limit. A hard stop on a personal board is
  an annoyance, not a discipline: `setTaskStatus` runs first and `warnOnDrop`'s
  sentence follows as an **info** toast — nothing went wrong, you were told
  something. A limit of 0 is not a limit either (a column you may put nothing in
  is a column you should delete), so it reads as "no limit" rather than "always
  breached", and limits only apply when the board is filtered to ONE project —
  across all of them, "5 / 3" compares a count to a limit it does not belong to.
  The ageing badge takes its threshold from the CARD's own project, not the
  board's, for the same reason.
- ❌ Treating "not estimated" as an estimate of zero. `estimateHours` is `null`
  when nobody has said, and `services/effort.js` is the only module that reads
  it: `estimateOf` returns null rather than 0, `variance()` gives `state: 'none'`
  so the table shows a dash instead of "−12h (−100%)", and `normalizeEstimate`
  turns a blank form field into null. A percentage against a ZERO estimate is
  also refused — "+Infinity%" and "+0%" are both lies, so the hours are shown
  and the percentage is not. `totalVariance` carries `unestimated` so a roll-up
  can say that some of its logged hours are against nothing.
- ❌ Letting the workload grid quietly assume four hours a task. It still falls
  back to `HOURS_PER_TASK` when there is no estimate, but `describeCell` now says
  which tasks were counted that way — a manager trusting a full-week bar deserves
  to know it was an assumption all the way down.
- ❌ Adding an export column without an import alias. A column the app EXPORTS
  must be one the wizard RECOGNISES, or the app cannot read its own file back:
  `Estimate (hours)` is spelled identically in `taskExport.js` and
  `IMPORT_KINDS.tasks`, and `tests/ui/importStatus.test.mjs` fails the build if a
  new importable field has no home in `importedTaskPayload`.
- ❌ A second copy of what a drop means. `services/workload.js` owns both:
  `moveTaskPlan` (a different WEEK, keeping the weekday) and `moveTaskToDay` (a
  day column, keeping the duration). The Calendar had its own inline version and
  it returned early on `!oldEnd` — so a task with no date could not be dropped on
  a day, which is precisely the task that needs one. Dropping on `DAY_UNSCHEDULED`
  clears the date, and the start date with it: a start with no end is a plan that
  began and will never finish.
- ❌ Keeping a second list of page NAMES either. `VIEW_NAMES` in App.jsx — what the
  error boundary calls the page it caught — was hand-kept and had already drifted
  (Task table and others were missing, so a crash there was reported on ""). It is
  derived from `RENDERABLE_VIEWS` now; only `shared`, which renders outside the
  shell, is named by hand.
- ❌ Drawing a timeline whose window does not contain today. `timelineRange`
  always folds `today` into the extent, because the Today line is the only
  thing on a project timeline that says *when you are* — a chart that crops it
  is a picture of somebody else's project. The same function clamps every bar
  into the window; without that a project starting before the window opens gets
  a negative `left` and paints over the label column, which is exactly what the
  Gantt did in T-0145.
- ❌ Copying a permissions table out of a mockup. The Dashboard Explorer's
  Access-control card promises "Full control — billing, deletion, role
  assignment" and "run pipelines"; this app has no billing and no pipelines.
  A table that lists a power nobody has is worse than no table, because
  somebody will rely on it — `services/accessControl.js` writes its role text
  from `firestore.rules` and cites it, and a test fails the build if the
  mockup's words come back.
- ❌ Letting a dash imply "never". "Last logged" on Settings → Members is read
  from the activity entries the workspace listener is holding, which is ONE
  page — somebody active last month can be absent from it. The cell shows a
  dash, the title says "not necessarily never", and the table repeats it at
  the foot. The same trap as reading a task's whole history off the
  workspace-wide listener (see the activities pitfall above).
- ❌ Counting "nobody linked this" as 0%. On Dashboard → Goals a deliverable
  with no project behind it has **no** percentage — `null`, shown as a dash,
  with no bar drawn — because 0% means "started, got nowhere" and reads as
  failure for work nobody has wired up. The ring averages only the deliverables
  that HAVE a number, and the card says how many it left out; a goal reading
  20% because half of it is unwired is a goal people stop believing. Same
  family as "not estimated is not zero" in `services/effort.js`.
- ❌ Inventing a milestone. The Projects Explorer draws a ◆ and calls it one;
  this app has no milestone field, so the diamond marks the **last dated task
  in each phase** — a real date off real tasks — and the legend says "Phase
  end" rather than borrowing the mockup's word for something the data cannot
  support. A phase nobody has dated gets no diamond, not one at zero.
- ❌ Adding a column to the WBS row without a fixed-width slot. `.wbs-ititle`
  is the only thing that flexes; the planned window, the priority and the
  status each sit in a slot of their own width (`132px` / `46px` / `92px`), so
  every chip lines up into a column you can scan down. A chip sized by its own
  content puts a different edge on every row — the same mistake the Workload's
  cap notch made in T-0150.
- ❌ Answering a page that MOVED with Not Found. A page whose content was
  deleted is a 404; a page whose content moved is a redirect, and the two make
  different claims. T-0157 deleted the Analytics charts on request and put
  Monitoring's panels at that address, so `#/monitoring` forwards through
  `MOVED_VIEWS` / `resolveView` in `services/views.js` rather than erroring —
  bookmarks and saved views keep working, and the Analytics registry entry
  carries Monitoring's search words so ⌘K for "cycle time" still finds it.
  Keep that table SMALL and keep it honest: an entry must forward to a page
  that really exists and must NOT itself be in the registry, and
  `tests/ui/hubs.test.mjs` fails the build on either. Our own links point at
  the real id — forwarding is for links we do not control.
- ❌ Deleting a page and leaving its saved views pointing at it. `savedViews`
  outlive the page they name: after T-0152 a view saved on the task table
  would have opened Not Found, which reads as a bug rather than as "that page
  is gone". `AppShell` filters the menu with `isKnownView(v.view)`. The
  documents are **not** rewritten — deleting somebody's saved view because we
  removed a page is not ours to do.
- ❌ Bringing bulk editing back without its guards. The bulk bar was deleted in
  T-0152 along with the Table. If it ever returns, the rules it was built on
  still apply and are worth re-reading in git history: one vocabulary shared by
  the picker and the writer, an **inverse patch captured from each task before
  the write** (an Undo derived from the action alone cannot know what the tasks
  were), commits in 400s **in series** (`Promise.all` over batches cannot say
  how far it got — the error carries `committed`), and no client-side
  permission check, because `firestore.rules` rejects a mixed batch whole and a
  partial bulk edit driven by a guess is worse. `services/writeBatches.js` is
  what survived: `duplicateProject` batches through it.
- ❌ Leaving a density decision in place after the thing got denser. The board
  card hid its plan dates on purpose — a comment said so — from before it gained
  assignees, custom fields, counters and a subtask bar, and all it kept was a bare
  "Overdue" badge: true of a task one day late and one due last quarter alike, and
  silent about the one due tomorrow. `dueChip(task, today)` in the pure
  `services/dueChip.js` is the one rule ("Due today", "Due Fri" inside a week,
  "Due Oct 12" beyond it, "3d late" when it has passed, and nothing at all on a
  done card, where early-or-late is the fact that matters). Dates print
  month-first, matching `fmtDay` — two date orders across two surfaces reads as
  two different dates.
- ❌ Naming a button's target only in its `title`. A touch device has no hover, so
  the Dashboard's "Log time" told nobody which task it had chosen until the modal
  was already open — and when nothing was overdue it fell through to `filtered[0]`,
  logging hours against whichever task happened to sort first. `logTimeTarget()` in
  the pure `services/logTime.js` picks only when there is a reason to (late, due
  today, in progress) and returns `null` otherwise, which is the signal to ASK;
  `logTimeLabel()` puts the title on the button face. A button that says "Log time"
  must also open a form: it used to open `TaskActivitiesModal`, a read-only table.
- ❌ Opening a second modal over a half-filled form to change one of its fields.
  It unmounts the form and takes the entry with it, and it stacks a second focus
  trap and a second Escape handler. `ActivityLogger`'s "Change task" is an inline
  `select` that replaces the task name in place, so the hours already typed
  survive both the change and the cancel. `LogActivityPicker` stays a modal
  because there it is the ENTRY point — there is no form behind it yet.
- ❌ An icon-only button (`✕ ✎ ▶ ↑ ↓ ⎘`) with no `aria-label`. It means nothing to a screen reader, and nothing on a touch device where there is no hover to reveal a `title`. Make the two match.
- ❌ A confirm button that says "OK". Say what will happen — Delete, Remove, Revoke — and pass `danger: true` when it destroys something.
- ❌ Showing a repo filename, a config key or "check the console" to a user. Error copy goes through `friendlyError(err, '<plain sentence>')` in `services/access.js`; `tests/ui/copy.test.mjs` fails the build otherwise.
- ❌ Drag-and-drop: if a card click triggers a drag, wrap inner buttons with `onPointerDown={(e) => e.stopPropagation()}` and `onClick={(e) => e.stopPropagation()}` so dnd-kit doesn't capture the gesture
- ❌ Editing an activity's hoursSpent or attachments with `updateActivity` directly — that won't sync the parent task's denormalized counters. Use `editActivity(oldActivity, updates)` instead.
- ❌ Swim-lanes when projectFilter is "all" — phase IDs differ across projects so the toggle is hidden in that case. The page header chip only shows when a single project is selected.
- ❌ Calling the Anthropic API directly from a component — go through `askAI`
- ❌ Gating an AI surface on `getEffectiveApiKey()` — CLI users have no key
- ❌ Reading `company.anthropicApiKey` in the client. It is not there any more — check `company.hasApiKey`.
- ❌ Gating an AI surface on `profile.companyId` — a user with no company still has AI when the bridge is up. Use `useAiStatus().available`.
- ❌ Treating `bridge-api` as `claude-code` — it cannot browse or ground, and it is billed per token
- ❌ Returning a mock or API fallback without setting `degraded` + `reason`
- ❌ Omitting `--tools ""` when spawning the CLI (that leaves every built-in tool live)
- ❌ Firing `task.updated` for a counter the app bumped. `taskEventsFor` ignores `updatedAt`, `lastActivityAt`, `activityCount`, `totalHoursLogged` and `attachmentCount` — otherwise every activity write doubles an integration's traffic.
- ❌ Asking anyone for a Firebase UID. Invite by email (`inviteToWorkspaceByEmail`); show `memberLabel(uid, memberProfiles)`, never the uid. The Account ID box is superadmin-only and behind an Advanced toggle.
- ❌ Adding an invite field without its flat twin. `pendingInvites` is an array of maps: rules cannot search it, so `pendingInviteEmails` (array-contains) and `pendingInviteRoles` (role lookup) must be written in the same update. `inviteFields()` / `revokeInviteFields()` do all three.
- ❌ Persisting due-alert snooze/skip on the task document — tasks are shared across workspace members; one person's snooze must not silence a teammate. Keep it in per-device localStorage via `dueAlerts.js`.
- ❌ Gating the due-alert prompt block on an API key — use `useAiStatus().available`; CLI users have no key. When AI is unavailable the block falls back to `buildFallbackPrompt` and labels it as a template.
- ❌ Keeping a second list of the app's pages. `services/views.js` is the registry the rail, the tab strips, the bottom bar, the page title, the not-found check and the ⌘K palette all read. This has now drifted three times from three different copies: `NAV_TARGETS` (Workload, Trash and Artifacts unreachable from search — Trash above all, which is where somebody goes the moment they delete something by accident), `VIEW_NAMES` (a crash on Task table reported as a crash on `""`), and `BOTTOM_TABS` (five destinations on a phone against a sidebar of twenty-two, with Messages on neither). `tests/ui/commandPalette.test.mjs` and `tests/ui/hubs.test.mjs` fail the build if a registry entry is unreachable from the palette, or owned by no hub or by two.
- ❌ Drawing the Board hub's toolbar inside a page, or reading its filter
  without `scopeTasks`. It is one strip above eight tabs: `AppShell` renders it
  once for the whole hub, and every page runs its list through
  `services/boardScope.js`. A page that draws its own copy, or that quietly
  ignores the filter, shows a different number from its neighbours and gives
  the reader no way of telling which one is wrong — the same failure as
  `NAV_TARGETS`, `VIEW_NAMES` and `BOTTOM_TABS`. `tests/ui/boardHub.test.mjs`
  fails the build on either.
- ❌ Giving a grid column `1fr` when something inside it scrolls. The Board
  hub's eight-tab strip has `overflow-x: auto`, but a `1fr` track's floor is
  its own min-content, so the strip widened the entire app shell and put a
  horizontal scrollbar on every page at phone width. The shell's content column
  is `minmax(0, 1fr)`, and so are `.board` and `.tiles`.
- ❌ Hand-rolling a circle with somebody's initial in it. There is one
  `Avatar`, and its colour comes from `avatarColor(id)` — derive it, never
  store it, or the same person is a different colour on every device and you
  own a migration. Guarded by `tests/ui/boardHub.test.mjs`.
- ❌ Reusing `.tone-red` / `.tone-amber` for coloured TEXT. Those classes carry
  a **fill** as well, so every workload figure came out wearing a pill. The
  text-only set is `.tone-ink-*`.
- ❌ Measuring "time in stage" or an age from `createdAt`. That is when somebody typed the title; it says nothing about whether the work is stuck. `FlowView` measures from `actual.startDate` for work in progress and from the plan's start otherwise, and a task with neither is left out rather than shown as nought days old.
- ❌ Printing a rate off an empty denominator. "100% on-time" from nobody finishing anything, and "+4000% over" against an estimate of zero, are the two most misleading numbers a report can carry. `PeopleView` shows `—` when no dated task was finished, and `services/effort.js` refuses a percentage against a zero estimate; `VarianceView` excludes unestimated tasks and says how many it excluded.
- ❌ Writing a page's title inside the page. The chrome draws it (see **Navigation**); a view that also renders `.page-header` / `.page-title` puts the same name on screen twice, and `tests/ui/hubs.test.mjs` fails the build on either class. Use `<PageSubtitle>` for the count line and `<PageActions>` for the buttons — and import them, because an undefined `<PageActions>` is a ReferenceError that only shows up when the page is *mounted*: `npx vite build` will not catch it.
- ❌ Passing a filter prop the receiving view never declares. `App.jsx` handed `initialTagFilter` to four views; three of them declared nothing, so a saved view filtered to `#client` showed everything while the sidebar tooltip still advertised the tag — and nothing fails when a prop is merely unused. Filtering goes through `services/tagFilter.js` and the shared `TagFilterBar`; `tests/ui/tagFilterViews.test.mjs` reads `App.jsx` and fails the build if a view is handed the prop without declaring it. Note that an **activity has no tags of its own** — it borrows its task's, so the Activity Log passes `{ taskById }`.
- ❌ Declaring a `useQuickCreate` listener that ignores its argument. The palette shows the name in its hint — *New project · “Website revamp”* — so a zero-argument `useCallback(() => setEditing('new'), [])` makes that hint a lie and the user retypes what they just typed. Take the text, wrap it with `newSeed()` and apply it with `useSeededField()` (both in `hooks/useQuickCreate.js`); seed only a NEW one, never an existing one being edited, and clear the seed on close. `tests/ui/quickCreateSeed.test.mjs` fails the build on a zero-argument listener.
- ❌ Putting a caught error's own message on the screen — `setError(err.message)`, or `{error.message}` in JSX. An AI error is written for whoever has to fix it ("Start it with `npm run bridge`", "AI API error 429: {…raw body…}"), and inline error rendering is copy just as much as a toast is; the toast guard only ever inspected toasts, so nine surfaces were showing SDK text. Every AI failure goes through `describeAiFailure(err, fallback, { isOperator })` in `services/errorMessages.js`: one plain sentence on screen, the operator's version to `console.error`, and the real thing shown only to an operator (`useIsOperator()`). `tests/ui/copy.test.mjs` fails the build on either pattern.
- ❌ Writing the operator test out by hand. `profile.role === 'superadmin' && profile.status === 'approved'` lived in two components and was about to appear in a third — use `isOperatorProfile()` / `useIsOperator()` from `hooks/useUserProfile.js`. Guarded by `tests/ui/copy.test.mjs`.
- ❌ Offering a field in the import wizard and not writing it. The mapping step, the preview and the write all read from `IMPORT_KINDS` — but the write used to be a hand-built object in `ImportWizard.jsx`, so Status was mapped, guessed from the heading, shown in the preview and then silently dropped, and every imported task landed in To Do. The payload is built by `importedTaskPayload()` in `services/csv.js`, **beside the field list**, and `tests/ui/importStatus.test.mjs` fails the build if a field is added to `IMPORT_KINDS.tasks` without a home in it.
- ❌ Adding a status without the runner's copy of the list. The automations
  editor imports `functions/src/automations.js` directly so the form and the
  runner share one vocabulary — but that file is deployed as a **Cloud
  Function**. Adding `review` to it in the repo is not enough:
  `npm run deploy:functions` has to follow, or a rule authored in the browser
  is rejected by a runner that has never heard of the status.
- ❌ Hardcoding a field in `addTask` and overwriting what the caller handed it. It is the single create path for nine call sites (quick-add, the editor's subtask promotion, templates, the gallery, the AI generator, minutes, the CSV importer, the import wizard, the recurrence spawn), and it used to force `status: 'todo'`, `progress: 0` and empty actual dates **in silence** — a caller that asked for anything else got no error and no effect. `status`, `progress` and `actual` are all optional now: whatever the caller states wins, `statusStamps()` fills only the gaps, an unknown status is coerced to `'todo'` and a percentage is clamped to 0–100 rather than rejected. Note `clampProgress` returns `null` for "no statement" so an explicit `0` is not mistaken for silence.
- ❌ Deriving progress and the actual dates from a status by hand. `statusStamps()` in the pure `services/taskStatus.js` is the one rule, used by `addTask` and `setTaskStatus` alike — otherwise a task reaches "done" with different stamps depending on how it got there. `addTask` takes an optional `status` that defaults to `'todo'`, so quick-add and the recurrence spawn are unaffected.
- ❌ Requiring both plan dates to draw a Gantt bar. The row filter admits a task with **any** one of its four dates, and the app's dominant create path — quick-add, and the natural-language parser behind it — writes only an end date, so the commonest task in the app used to get a row with a title and a blank track that dragging could not fix. `effectivePlan()` in `services/ganttGeometry.js` makes a one-date plan a **one-day milestone** on that date; `dragOrigin()` gives it a real origin, so dragging its left edge is how it gains the `plan.startDate` it never had. Geometry and drag arithmetic live in that pure module — not inline in the component, where they were untestable.
- ❌ Measuring a node with `useRef` + `useEffect(…, [])` on a component that
  returns early while it loads. On mount the Gantt is still a spinner, so the
  ruler does not exist, the ref is null, the observer is never attached and
  the measured width stays 0 — which made `dayWidth` 0 and skipped **every
  bar**, drawing a chart of empty rows with nothing in the console. A
  callback ref fires when the node arrives, whenever that is.
- ❌ Giving the Gantt a fixed pixels-per-day again. The chart fits its card:
  the track column is measured with a `ResizeObserver` and every coordinate —
  bars, the Today line, the dependency arrows, the drag's days-per-pixel —
  is derived from `dayWidth = trackW / range.total`. A zoom preset would
  bring back the horizontal scroll the Explorer does not have. Note the
  corollary: one day can be two pixels on a six-month window, so a bar's
  floor is `min-width` in CSS (12px for a one-day milestone), in one place,
  not a `Math.max` at the call site.
- ❌ Gantt drag persistence: pointer events have to be on `window` for `pointermove`/`pointerup` (not just the bar element) — otherwise releases outside the bar leave the drag state stuck. But the effect that installs them must be keyed on the drag's **mode**, not on the drag: `onMove` replaces the drag state on every pointermove, so an effect depending on it tore both listeners down and put them back dozens of times a second, on the one interaction that has to hold 60fps — and the write at pointerup came from whichever closure was installed at that instant, over a possibly stale `task`. The live geometry and the task are read from refs (`dragRef`, `taskRef`); `setBothDrag` writes the ref and the state together so they cannot drift. `tests/ui/ganttDragListeners.test.mjs` spies on `window.addEventListener` and fails the build if a 40-move drag installs more than once (it used to install 41 times).
- ❌ Writing one AI message for two audiences. An `askAI` result carries `reason` (shown to anybody — plain, no CLI name, no provider id, no bridge URL) and `operatorHint` (the commands and the Settings section), and `<AiOperatorHint hint={…} />` renders the second only where `useIsOperator()` is true. `mockReply`'s body used to print `npm i -g @anthropic-ai/claude-code` straight into the answer for every user. `tests/ui/aiOperatorCopy.test.mjs` fails the build if a component outside an operator gate writes an npm command, and checks that the gates it exempts are still there.
- ❌ Showing a shell command, a bridge URL or a CLI name to anyone but the operator. `KnowledgeSection` takes `isOperator` (approved superadmin only); the wording for both audiences comes from `knowledgeCopy(status, { isOperator })` in `services/knowledgeCopy.js`, tested by `knowledgeCopy.test.mjs` and `tests/ui/KnowledgeSection.test.mjs`.
- ❌ Spawning `notebooklm` anywhere but `bridge/notebooklm.mjs` — same rule as `claude` in `bridge/ai.mjs`. A component, a hook and `src/services/*` all reach it through `/knowledge/*`.
- ❌ Putting a long body in argv. `source add --type text` takes the text as a positional argument, so anything past ~256 KB fails with E2BIG. `sourceAddPlan()` switches to a temp file and `--type file` above `STDIN_THRESHOLD`; `askNotebook` already hands long questions over on stdin.
- ❌ Passing `ask --new`. It **deletes** the notebook's server-side conversation and the turns are not recoverable. Continue with `-c <conversationId>` instead.
- ❌ Using `payload.error` as an error message. In this CLI `error` is a **boolean** flag — read `payload.message`, or the user is told the problem is "true". Covered by `bridge/notebooklm.test.mjs`.
- ❌ Letting a picker or a validator call the CLI. `NotebookPicker` and `validateNotebookChoice` read `cachedNotebooks()` only; a `null` cache means "don't know", never "it's gone" — a saved `notebookId` is kept with a warning, never cleared.
- ❌ Writing a second copy of the automation vocabulary in the UI. `AutomationsSection` imports `TRIGGERS` / `CONDITION_FIELDS` / `OPERATORS` / `ACTIONS` / `describeRule` / `validateRule` from `functions/src/automations.js` — the module the runner uses. A parallel list in a component is how a form comes to offer a rule the runner will never run.
- ❌ Showing an id in an automation. Every value in a rule is a project, a person, a phase or a connection: render it through the section's `nameFor`, and pick it from a dropdown. Nobody types an id.
- ❌ Taking a control off the chrome without re-homing it. "Simpler" and
  "unreachable" look identical in a screenshot. Every one of the eight things
  removed from the top bar in T-0146 has a row in the chrome table above
  saying where it went, and `tests/ui/chrome.test.mjs` fails the build if one
  of those homes disappears — the inbox above all, because `mentions.js` goes
  on writing notices whether or not anything renders them.
- ❌ An action with nowhere to land. "Tell someone" writes a `notifications` doc — if nothing renders those, the action is dead UI. Settings → Automations shows the signed-in person's unread notices.
- ❌ Relying on the on-completion path alone for a recurring task. It dies at the first missed occurrence, which is the opposite of what a schedule is for. `useRecurrenceCatchUp` is the second path; both key on `recurrenceParentId` + the due date, which is what makes them safe to run at the same time.
- ❌ Creating a recurring occurrence early. `HORIZON_DAYS = 0`: it appears on the day it is due. A horizon of a week puts next week's copy on the board beside this week's.
- ❌ Putting the shared page behind the auth gate. `#/shared/<token>` renders in App.jsx **before** the `!ready` check — asking a client to sign in is the one thing it must never do. It imports `SharedSnapshot` and `getSharedView` and nothing else from the app.
- ❌ Making a share link a window instead of a snapshot. `sharedViews/{token}` holds the rows it shows, so a leaked token leaks one project's headline state and never grows into more; opening `tasks` to an unauthenticated reader would have been a hole the size of the workspace. What may leave is the written-down list in `SHARED_TASK_FIELDS` — no people, no hours, no comments, no attachments.
- ❌ Enforcing a link's expiry in the page. `allow list: if false` plus `shareIsLive()` in `firestore.rules` is what makes a revoked or expired link stop working; a UI check would be bypassed by the SDK in a console.
- ❌ Inserting a short @handle from a picker. `preferredHandle()` picks the shortest handle **nobody else answers to** — offering "@mia" when there are two Mias would notify the first one whatever you clicked. `mentionedUids` resolves by first claim, so the picker has to hand back something unambiguous.
- ❌ Navigating to a task by hand. `goToTask(task, navigate)` in `services/openTask.js` does the two steps (filter the Board to its project, then fire `OPEN_TASK_EVENT`); search results and the inbox both use it, so they behave identically.
- ❌ Writing a notice by hand. `mentions.js` builds the whole sentence (`buildNotice`) so an old notice still reads correctly after the wording changes, and the rules only accept `kind` in mention/comment/assignment from a browser — `automation` is the function's, written with admin credentials. Raise them with `raiseNotices`, **after** the message itself is written: a notice that fails must never cost somebody their comment.
- ❌ Storing an upload under the uploader. `users/{uid}/…` made the uploader the only person who could ever delete the file, so an admin who deleted somebody else's activity left the bytes behind for ever. Every upload goes through `uploadFile({ workspaceId, … })`.
- ❌ Deleting an activity without its files. `deleteActivity` / `bulkDeleteActivities` call `deleteUploads(attachmentPaths(...))` and `editActivity` calls `deleteUploads(orphanedPaths(...))` — **after** the batch commits, so a file the bucket refuses to drop can never block the record from going.
- ❌ Letting a variable-width element share a row with a `flex: 1` track. The
  Workload's "N assumed" chip appears on some rows and not others; because the
  bar is `flex: 1`, the rows that had one got a narrower track and the **cap
  notch landed in a different place on every row** — and a cap you cannot
  compare against is the one job that chart has. The chip lives in a
  fixed-width `.wl-assumed-slot` that is always rendered, empty or not.
- ❌ Truncating the one fact that stops a chart being believed. The mockup's
  Workload name column is 104px and ellipsises; "3 assumed" ended up as "3…",
  which is precisely the number that keeps a full-looking bar honest. Copy the
  mockup's geometry, then put the honesty signal somewhere it cannot be cut.
- ❌ Leaving a harness twin on the old markup after a port. `dev/shell.jsx`
  draws a static copy of each panel; if the component moves to new classes and
  the twin does not, the harness is verifying a design that no longer ships —
  which is worse than having no harness, because it looks like a check.
  `tests/ui/boardExplorer.test.mjs` asserts the twin moved too.
- ❌ Sweeping "dead" CSS with a plain grep. Half of `.pe-*` is addressed
  **dynamically** — `pe-tone-${g.tone}` in ActivityTimeline, `pe-pill-${health.tone}`
  and `pe-kpi pe-tone-${k.tone}` in ProjectsView — so a static search for the
  literal class name reports `pe-pill-amber`, `pe-pill-red`, `pe-tone-muted` and
  friends as orphans when every one of them is live. T-0160's sweep would have
  deleted five such rules. Grep for the **prefix with a `${`** before deleting
  anything, and remember `.pe-*` is shared three ways: the task editor, the
  project editor and ActivityTimeline. Only `.pe-child*`, `.pe-children*` and
  `.pe-kind-task` were genuinely orphaned by that port, and only those went.
- ❌ Porting a mockup and leaving the old markup behind. Two designs shipping
  at once looks fine in a screenshot of either one. T-0148 replaced the
  Kanban, so `.board`, `.column*`, `.task-card` (bar `-actions`), `.tc-rail`,
  `.tc-prog`, `.swim-lane*`, `.board-segment*`, `.droppable`, `.kchip*`,
  `.kflag*` and `.tag-filter-bar*` were deleted **in the same pass** — and
  `TutorialGuide`'s step selectors pointed at `.task-card`, so the tour would
  have highlighted nothing on three of its steps. `grep` the old class names
  across `src/`, `dev/` **and** `tests/` before calling a port done;
  `tests/ui/boardExplorer.test.mjs` fails the build if one returns.
- ❌ Revealing a card's controls on hover alone. `.task-card-actions` was
  `opacity: 0` until `:hover`, which on a touch device is an **invisible but
  still tappable** row — worse than hidden, because the target is there and
  nobody can see it. It is quiet by default, lifts on hover, and
  `@media (hover: none)` gives it full strength.
- ❌ Hiding a control and calling the feature removed. The board's quick-add
  strip no longer stands open, but the toolbar's "+ New item" and ⌘K → New
  task are the only ways a task gets created from the Board — so the form is
  rendered on request rather than deleted, and the tour now starts at the
  button instead of pointing at a form that is not on screen.
- ❌ Telling somebody who IS the admin to "ask an admin". The Automations page
  offers its write buttons only when `workspace.acl[uid]` is owner or admin,
  and `firestore.rules` tests the very same fact — so a refusal there means the
  page and the server have come apart, and the commonest reason is deployed
  rules lagging the repo. `friendlyError`'s generic sentence sent the admin
  looking for a person who does not exist; `deniedDespiteRole(err, {
  believedAllowed })` in `services/access.js` says the true thing instead and
  hands the operator the one command that fixes it, on the console rather than
  the screen. Whenever a control is gated on a role, the denial copy has to
  know that the gate said yes.
- ❌ Reordering a hub's tabs and moving its home by accident. `hubLanding`
  returns `tabs[0]` unless the hub says otherwise, so putting Kanban third
  would have made the rail's Board icon open the Calendar — invisible in a
  screenshot, noticed only by whoever clicks the rail. A hub whose strip order
  and home differ states `landing`, and `tests/ui/hubs.test.mjs` checks it
  names one of that hub's own tabs.
- ❌ Assuming `firestore.indexes.json` is DEPLOYED. It is a file, not a state:
  the live project had only two legacy indexes and **none** of the twelve in
  the file, so `subscribeToAllActivities` — the listener behind the Activity
  log, Work performed, Timesheet, Review and the Dashboard — answered
  `failed-precondition` on every load and every one of those pages was empty
  (BUG-033). That is a *different* bug from the workspace-clearing one below
  and it was the proximate cause. `failed-precondition` on a listener means
  **missing index**, every time; `npm run deploy:indexes` is the fix, and
  adding an entry to the file without running it changes nothing. Check with
  `npx firebase firestore:indexes --project task-monitor-cbaf2`, which prints
  what is really there.
- ❌ Writing a query on a different axis from the rule that guards it. **Rules
  are not filters**: Firestore evaluates the read rule against every document
  a query could return and refuses the WHOLE query if one fails, so a query
  that omits the clause the rule tests does not return less — it returns
  nothing, for ever. Three of them shipped at once (BUG-033):
  `savedViews` was queried `where('workspaceId','==',ws)` under a rule of
  `isOwner(resource)` — a comment even explained that it avoided a composite
  index, which it did, by asking a question that can never be answered; and
  `subscribeTo{Tasks,Activities}ByProjects` asked `where('projectId','in',[…])`
  with nothing the rule could use. All three were `permission-denied` in the
  console and silently empty on screen. The by-project pair was **deleted** —
  every caller had already scoped the ids to the active workspace, which the
  workspace-wide listeners cover in full. Note the emulator does **not**
  enforce production's per-query document-access budget, so a query like that
  passes `npm run test:rules` and fails in the browser; the guard in
  `tests/rules/consoleErrors.rules.test.mjs` says so rather than pretending.
- ❌ Requiring membership to READ the workspace that is inviting you. The
  invitee is by definition not in `members` yet — that is what claiming is
  for — so `allow read: if uid in resource.data.members` made
  `claimPendingWorkspaceInvites`'s `array-contains` query permission-denied and
  **invite-by-email could never complete for anybody**. `pendingInviteEmails`
  is the flat array that exists precisely so a rule can check it, and the read
  rule simply never did. `isInvitedToWorkspace()` grants read on that one
  workspace while the invitation is outstanding, and claiming consumes the
  email so the branch closes behind them.
- ❌ Treating an empty snapshot as proof. `listenerError` in firebase.js answers
  ANY listener failure with `callback([])` — a token refresh losing a race with
  a rules evaluation, a network blip — so "I could not read your workspaces"
  and "you are in no workspaces" arrive as the same value. `useWorkspaces` used
  to act on that: `if (!data.some(w => w.id === active)) setActiveWorkspaceId(data[0]?.id || null)`
  cleared the active workspace on an empty snapshot **and cleared the
  localStorage key with it**, so the damage outlived the reload. Every
  `useActiveWorkspaceId()` then returned null, every workspace-scoped listener
  took its `if (!workspaceId)` branch and set its list to `[]`, and the two
  pages that are nothing but a list — **Activity log** and **Work performed** —
  rendered an empty table with no error and no spinner. That is what "the data
  always disappears" was. The rule is `nextActiveWorkspaceId` in
  `services/activeWorkspace.js` and nowhere else: an empty snapshot changes
  nothing, and the active workspace is re-pointed only when there is something
  real to re-point it at.
- ❌ Letting "still resolving" render as "there is nothing". Signed in with no
  workspace yet is a LOADING state — the query has not been asked, so its
  answer cannot be "none". Nine hooks in `useTasks.js` said
  `setLoading(workspaceId ? true : false)`, which showed an empty Activity log
  instead of a spinner; they ask `isResolvingWorkspace()` now. Same family as
  "no rate off an empty denominator": say you do not know, rather than
  answering zero.
- ❌ Swallowing `permission-denied` in a listener. It was logged for every code
  except that one — the single most likely code for a transient failure — so
  the page went blank with nothing in the console to say why, and there was no
  thread to pull. Every code is warned now.
- ❌ Printing a shortcut, a status or a path the app does not have, because the
  mockup drew one. A how-to page is read as a promise: the Dashboard
  Explorer's Shortcuts card lists **N**, **L**, **G then B**, **G then R** and
  **?**, and this app handles none of them — press one, nothing happens, and
  the reader stops believing the other three panels too. `SHORTCUTS` in
  `HowToUseView.jsx` is the app's own key handling with the file that
  implements each one beside it, and `tests/ui/howToUse.test.mjs` reads
  `AppShell.jsx` and `DueTaskAlertModal.jsx` to check each key is really
  handled — and fails the build if one of the mockup's five comes back. Same
  rule as "never invent a number", one step further: never invent a
  *capability*.
- ❌ Drawing a made-up row in a panel whose whole claim is "this is your
  data". The How-to-use data model nests WORKSPACE › PROJECT › ITEM ›
  ACTIVITY, and it draws the reader's **own newest activity** — the fastest
  way to believe the shape is to see your row in it. When there is nothing to
  draw it still draws the shape, and the panel head says which it is (`your
  most recent entry` against `nothing logged yet — the activity row is an
  example`). A fabrication passed off as a reading is the failure; a labelled
  example is not.
- ❌ Deleting a page's content because the mockup that replaced its LOOK had
  no room for it. T-0156 ported four panels over a ten-section playbook; the
  decision guide, the concepts, the scenarios, the rhythms, the page list, the
  principles, the anti-patterns and the glossary were **re-homed** into the
  mockup's own card idiom as `<details>` folds, shut by default, not dropped.
  `tests/ui/howToUse.test.mjs` fails the build if one of those eight constants
  is defined and never rendered — which is how content dies quietly.
- ❌ Rendering a failed grounding as a clean answer. Propagate `degraded` + `reason` and show the "not grounded" badge; `grounding` is `null` when the lookup failed.
