---
name: blueinnov-professional-design
description: Blue Innovation's professional UI design discipline — the quiet, Microsoft Outlook / Word / Office style. A neutral black-white-grey interface, small restrained type (14px body, 20px page titles), space instead of borders, and colour spent only where it means something — one dark filled button for the most important action on screen, plus small status signals. Shows only the information that matters (explanations move behind an ⓘ info icon), groups commands by purpose, scrolls long rows of tiles instead of wrapping them, names things in one concise word, and separates groups with space and background shifts rather than lines (borders are kept for state and for input fields). Use this skill whenever you design, build, restyle, review or "make more professional" any Blue Innovation app, page, dashboard, admin panel, form or component (Task Monitor, BRIDGED tools, internal web apps), whenever the user says the UI looks loud, childish, too colourful, too big, too bold, cluttered, wordy, boxy, "too many lines/borders", "too much information" or "not enterprise", or asks for an Outlook / Microsoft / Office / Fluent look — even if they don't name this skill.
---

# Blue Innovation — Professional Design

Professional software looks *boring on purpose*. Outlook, Word and Teams are
almost entirely grey text on white, and that is why the one blue "New mail"
button is impossible to miss. When everything shouts, nothing is heard: a page
with saturated project bars, 28px bold headings and green-filled status pills
gives the eye ten things to look at and no way to know which one matters.

The whole discipline is one idea: **neutral by default, colour by exception,
and every exception has to earn its place by meaning something.** The same
goes for words and numbers: **show what the user came to do, and put
everything else one hover away.** Every label, count and sentence on screen
is something the eye has to read and the mind has to file; Outlook shows a
folder name and an unread count, not a paragraph about what folders are.

## The rules

1. **Neutral canvas.** Page background is a light grey, content sits on white
   panes. The pane stands off the canvas by its *background*, not by a
   border, a shadow or a colour block (rule 11).
   Text is near-black for content and mid-grey for everything secondary.
2. **One emphasis per view.** The single most important action on the screen
   (New mail, New task, Save, Send) is a *filled dark button* in the brand
   deep blue with white text. Everything else is a quiet button: transparent
   or white, grey text, an outline icon, a grey hover. If you find yourself
   making a second filled button, one of them is not the most important.
3. **Small, calm type.** Body 14px, secondary 13px, metadata 12px, page title
   20px. Weight 400 for reading, 600 for headings, the selected item and
   unread rows. Nothing at 700–800 except a rare number that IS the point.
   One sans-serif family (the system UI font). No display fonts.
4. **Colour is a signal, not decoration.** Allowed: the emphasis button, the
   selected/active indicator (a 2px underline or a pale tint), small status
   dots, red for danger/late, an unread count. Not allowed: coloured section
   bars, coloured card rails, coloured page heroes, gradient sidebars,
   category colours painted across rows. A category (project, label) gets at
   most an 8px dot beside its name.
5. **Dense and aligned.** 32px controls, 4px radius on controls and 8px on
   panes, 8/12/16px spacing inside a group and 24px between groups. Rows line up into columns you can scan. Information
   density is a feature: a professional user wants to see more, not bigger.
6. **Only what matters is on screen.** Before showing anything, ask: *will the
   user act on this, or decide something from it, on this visit?* If not, it
   goes — or moves behind an info icon. Remove in particular: statistic lines
   under page titles ("4 items · 1 project · 1 done"), member/project counts
   in headers and the rail, "N shown" counters above tables, duplicated
   controls, captions that restate the heading, and legends for things the
   item already says. Keep numbers that are the point of the view (a KPI, an
   unread count, how late something is).
7. **Explain with an ⓘ, not a paragraph.** Help text, "how this is
   calculated", what a field means, why a number is blank — all of it goes into
   an **info icon** beside the thing it explains. Hover or keyboard focus shows
   it; a click pins it open (so it works on touch); Escape or a click outside
   closes it. The page reads as labels and data; the explanation is there for
   the one person who wonders.
8. **Group commands by purpose.** Like Outlook's ribbon, commands sit in
   groups — *create* (New, Log), *view* (filters, Save view), *share/output*
   (Export, Report) — separated by a thin vertical divider, in that order, left
   to right. Rarely used commands go into a "⋯ More" menu rather than the bar.
   Never scatter buttons around a page; a command lives in the toolbar of the
   thing it acts on.
9. **Many tiles scroll; they don't wrap.** When a row holds more cards than
   fit (KPI tiles, suggestion cards, lessons), keep it one row that scrolls
   horizontally with scroll-snap, a hidden-until-hover scrollbar and a fade
   at the cut edge. Wrapping into a second and third row turns a strip into a
   wall. Long vertical lists scroll inside their pane, with the header pinned.
10. **One word where one word will do.** Microsoft labels are short and plain:
   *New, Reply, Delete, Archive, Move, Share, Export, Filter, Sort, View,
   Settings, Help.* Prefer a single verb for a command and a single noun for a
   tab or heading. Drop "My", "Your", "Manage", "View all", "Click to". When a
   short visible label loses context ("New" on a Projects page), keep the full
   phrase as the accessible name and tooltip (`aria-label="New project"`).
11. **Space before lines.** Every line on screen is something the eye has to
   cross, and a panel drawn in boxes reads as a form to fill in, not a page to
   read. Separate with the cheapest tool that works, in this order:
   - **Space.** 24px of gap separates groups better than a 1px border — the
     eye groups what sits close together (proximity), so the gap *is* the
     divider. Replace the line between two groups with space first.
   - **A background shift.** Put the group on a slightly different surface
     (a white pane on the grey canvas; in dark, `#292929` on `#1f1f1f`). It
     groups the rows without drawing a single line.
   - **One divider per level.** A card border *plus* a line under every row
     draws the bottom edge twice. Pick one: either the card has an edge, or
     its rows have dividers — and the last row never has one.
   - **When a line must stay, make it faint:** 6–8% opacity
     (`rgba(0,0,0,.07)` on light, `rgba(255,255,255,.08)` on dark). It guides
     the eye instead of shouting.
   - **Inset row dividers** so they start where the *text* starts, not under
     the icon or avatar. The icons then line up as one column and the list
     reads as one block.
   - **Data tables: horizontal lines only.** Drop the vertical ones; aligned
     columns already separate themselves.
   - **Save borders for state.** Focus, selection, an error, a drop target. A
     border then *means* something, because nothing else on the screen has
     one.
   - **Edge case — inputs keep their border.** A field without an edge looks
     like plain text, and nobody types into plain text. Its outline needs
     **3:1 contrast** against its background (WCAG 1.4.11 non-text contrast),
     not the 6–8% of a divider — `#8a8a8a` on white, `#7a7a7a` on the dark
     pane. The same goes for checkboxes, radios and toggles.

## Tokens

Use these as the source of truth (CSS variables or the equivalent in your
framework). `references/tokens.css` has the full light + dark set ready to
paste.

| Role | Light | Dark | Notes |
| --- | --- | --- | --- |
| Canvas (page bg) | `#f5f5f5` | `#1f1f1f` | behind panes |
| Pane / card | `#ffffff` | `#292929` | where content sits |
| Subtle fill (hover, header row) | `#f5f5f5` | `#333333` | |
| Selected fill | `#e8eef7` | `#2b3a4f` | pale brand tint, never saturated |
| Divider (when a line must stay) | `rgba(0,0,0,.07)` | `rgba(255,255,255,.08)` | 6–8%: row dividers, table rows, the one card edge |
| Hairline (floating surfaces) | `#e0e0e0` | `#3d3d3d` | popovers, menus, dialogs — things that sit *over* content |
| Control border | `#8a8a8a` | `#7a7a7a` | inputs, checkboxes, toggles — ≥3:1 against the pane |
| Text primary | `#242424` | `#f0f0f0` | content |
| Text secondary | `#616161` | `#c4c4c4` | labels, previews |
| Text tertiary | `#8a8a8a` | `#9e9e9e` | timestamps, hints |
| **Emphasis** (filled button, active tab line, focus ring, link) | `#0f4c8a` | `#4f8fd6` | Blue Innovation deep blue |
| Emphasis hover | `#0b3d70` | `#6aa3e0` | |
| Danger / late | `#c4314b` | `#e37d80` | text or dot, rarely a fill |
| Warning | `#8a5a00` | `#e0b45c` | |
| Success | `#107c41` | `#5fb87a` | |

Type scale (font: `"Segoe UI", -apple-system, BlinkMacSystemFont, system-ui, sans-serif`):

| Use | Size / weight |
| --- | --- |
| Page title | 20px / 600 |
| Section / pane heading | 16px / 600 |
| Group label ("Today", "PROJECTS") | 13–14px / 600, sentence case or small caps grey |
| Body, buttons, tabs, inputs | 14px / 400 |
| List secondary line, table cells | 13px / 400 |
| Metadata, timestamps, counts, chips | 12px / 400–600 |
| Never | above 24px, or weight 800 |

## Components

**Primary button** — 32px tall, 12–16px side padding, 4px radius, emphasis
fill, white 14px/600 text, optional white icon. One per view.

**Quiet button** (everything else) — same height, transparent background,
text-secondary colour, outline icon 16–20px; hover = subtle fill; pressed =
selected fill. Commands sit in a single toolbar row like Outlook's ribbon:
icon + label, grouped with thin vertical dividers.

**Tabs** — 14px text-secondary; the active tab is text-primary 600 with a 2px
emphasis underline. No boxes, no pills, no filled backgrounds.

**Navigation rail / sidebar** — light (pane or canvas colour), not a dark
gradient. Outline monochrome icons; the active item gets the selected fill
and a 3px emphasis bar on its edge. Labels 14px.

**Lists and tables** — white rows on one pane, 13–14px text. Rows are
separated by their height and padding; if they need a line, it is the faint
divider, **inset** to start at the text column (not under the icon/avatar),
and the last row has none. Tables keep horizontal row lines only — no
vertical rules, no outer box when the pane already is one; the header row is
told apart by 12–13px/600 text-secondary, not by a filled band and a border.
Selected row = selected fill (pale tint), not a border or a bold colour.
Unread / attention rows = weight 600, not colour. Group headers ("Today",
"Yesterday") are plain 14px/600 text with a chevron.

**Status** — a 8px dot in the status colour + the status word in
text-secondary, or a small chip with a *pale* tint and dark ink text, 12px.
Not a saturated fill with white text — that is a sticker, and a column of
stickers outweighs the task titles they describe. Red is reserved for
late/blocked/danger, so it still means something when it appears.

**Cards / panes** — white on the grey canvas, 8px radius, **no border**: the
background shift is the edge. Use the faint divider as an edge only when a
card sits on another white surface. No shadow, or at most
`0 1px 2px rgba(0,0,0,.06)`. Cards in a grid are separated by 16–24px of gap,
never by touching borders. A card's header is 16px/600 text, not a coloured
band, and it needs no line under it — the space after it is enough.

**Inputs** — 32px, 4px radius, 1px control-border at ≥3:1 contrast (the one
control that keeps a full outline), 14px text; focus = the emphasis colour on
the border plus a 2px emphasis line or ring; error = danger border + message.

**Info icon (ⓘ)** — a 16px outline circle-i in text-tertiary, placed right
after the label, heading or number it explains. Hover/focus shows a popover:
white, hairline, 8px radius, `0 4px 12px rgba(0,0,0,.12)`, max 280px wide,
13px text-primary, an optional 600-weight first line. A click pins it; Escape
or an outside click closes it. It is a real `<button>` with
`aria-label="About <thing>"` and `aria-expanded`, and the popover is linked
with `aria-describedby`/`aria-controls`, so a keyboard and a screen reader get
the same help a mouse does. Links inside the popover are allowed (it stays
open while pinned). Never use it for something the user must read to avoid a
mistake — that is a warning, and warnings stay on screen.

**Command groups** — a toolbar row of quiet buttons in groups, each group
separated by 8px of space and a faint 1px × 20px divider (the one vertical line allowed, because a toolbar has no room for a 24px gap). At most one
filled emphasis button, first in the first group.

**Scrolling tile row** — `display: grid; grid-auto-flow: column;
grid-auto-columns: minmax(200px, 1fr); overflow-x: auto; scroll-snap-type:
x mandatory;` each tile `scroll-snap-align: start`. Fits on a wide screen
without scrolling; scrolls instead of wrapping on a narrow one.

**Avatars** — small (24–32px) circles; the one place a person-derived colour
is acceptable, because it identifies a person, not decorates a row.

**Numbers / KPIs** — label 12px grey above, value 20–24px/600 text-primary.
Colour the value only when it is a warning (red when late).

**Charts** — greys and one brand blue by default; add a second hue only when
the chart compares series. Status colours only when the chart is literally
about status.

## Anti-patterns (what "not professional" looks like)

Each of these was in the Task Monitor before this skill, and each one is the
fix to look for first in any Blue Innovation screen:

- Full-width saturated bars per group (red, green, pink, blue project bands).
  → plain rows with an 8px dot, or no colour at all.
- Page titles at 28px+ in a heavy display font. → 20px/600 system font.
- Weights of 700–800 on labels, counts and chips. → 400–600.
- Status pills filled with saturated colour and white text. → dot + word, or
  pale tint + ink.
- A dark navy gradient sidebar and a navy breadcrumb strip. → light rail,
  plain grey breadcrumb text.
- Coloured left rails on every card. → none; the column/group already says it.
- Several equal-weight filled buttons. → one emphasis, the rest quiet.
- Big rounded radii (14–28px), floating soft shadows, pastel tinted tiles. →
  4px / 8px, white panes on grey, space between them.
- Emoji as icons in commands. → outline icons, or text.
- A count line under every page title ("4 items · 1 project · 1 done ·
  showing X"). → remove; if it explains a filter, put it in an ⓘ.
- Paragraphs of help, "how this works" footers and legends always on screen.
  → an ⓘ beside the heading.
- Long labels: "Log time · Migrate legacy loan records", "Status report ▾",
  "Plan my day", "From a template", "User management". → Log, Report, Plan,
  Template, Users.
- Tiles wrapping into a second row; ten suggestion cards in a 3-column wall.
  → one scrollable row.
- The same command twice on one page (a header "+ New project" and another in
  the table toolbar). → once, in the toolbar of the thing it acts on.
- Boxes in boxes: a bordered page section holding bordered cards holding
  rows each with a bottom line. → space between groups, one background
  shift, at most one divider per level.
- Full-strength grey lines (`#e0e0e0`, `#d1d1d1`) under every row, around
  every card and between every column. → faint 6–8% horizontal dividers,
  inset to the text, or none.
- Vertical rules in a data table, or a grid of cells like a spreadsheet. →
  horizontal lines only; let column alignment do the rest.
- A border used as decoration, so a focused or selected item has nothing
  left to stand out with. → borders only for state.
- Borderless or 8%-grey input fields that look like labels. → 3:1 outline.

## Concise terms

| Instead of | Say |
| --- | --- |
| Create new task / + Add item | New |
| Log time against… | Log |
| Status report / Generate report | Report |
| Save as view / Save this view | Save view |
| Export ▾ / Download as | Export |
| From a template | Template |
| User management / Manage members | Users / Members |
| How to use / Getting started guide | Guide |
| My Week | Week |
| Notifications settings | Notifications |
| AI & data | AI |
| Not started / To do | To do |
| View all / See more | All / More |

## How to apply it to an existing app

Work top-down, because tokens fix most of a screen for free and component
overrides fix the rest:

1. **Audit.** Screenshot the main pages. List every place colour is used and
   ask of each: *does this colour mean something the text doesn't already
   say?* If not, it goes.
2. **Tokens first.** Repoint the app's colour, font, radius and shadow
   variables to the table above, in light and dark. Most components follow.
3. **Typography sweep.** Search the stylesheet for `font-size` above 20px,
   `font-weight: 700/800`, and display-font families; bring them onto the scale.
4. **Chrome.** Sidebar, header, tabs, toolbars: light, set apart by background and space,
   one emphasis button.
5. **Colour sweep.** Search for category/project colours used as fills
   (backgrounds, rails, bars, progress fills) and reduce them to dots or
   neutral. Keep colour that carries status, danger or identity (avatars).
6. **Line sweep.** Search the stylesheet for `border` and `border-bottom`
   and ask of each (rule 11): could space do this? a background shift? is
   there already a divider at this level? Delete, fade to the divider token,
   or inset; drop vertical table rules; leave focus, selection, error and
   input outlines — and raise the input outlines to 3:1.
7. **Declutter.** On every page list each piece of text and number and apply
   rule 6: delete, move behind an ⓘ, or keep. Shorten every label (rule 10).
   Regroup the toolbar (rule 8). Turn wrapping tile grids into scrolling rows
   (rule 9). Never delete a *capability* while decluttering — a control that
   leaves the screen must still be reachable (a menu, an ⓘ, a shortcut).
8. **Verify.** Look at each page side by side with an Outlook screenshot.
   The test: squint at the page — the only thing that should stand out is the
   emphasis button and anything genuinely wrong (red). Squint again for
   lines: you should see blocks of content, not a grid.
9. Respect the app's own guard rails (tests, contrast rules, dark mode): a
   redesign that breaks dark mode or a test is not finished.

## Review checklist

- [ ] Exactly one filled emphasis button in view (or none, if nothing is primary)
- [ ] No text above 24px; page title 20px/600
- [ ] No weight above 600 outside a deliberate KPI number
- [ ] No saturated fills behind text except the emphasis button and danger
- [ ] Category colours appear only as ≤8px dots
- [ ] Groups separated by 24px of space or a background shift, not a border; radii 4px controls / 8px panes
- [ ] At most one divider per level (no card border + row line on the same edge; last row has none)
- [ ] Remaining dividers are 6–8% opacity and inset to the text column
- [ ] Tables have horizontal lines only — no vertical rules
- [ ] Borders appear only for state (focus, selection, error, drop target) and on inputs
- [ ] Every input, checkbox and toggle outline is ≥3:1 against its background
- [ ] Selected state = pale tint (+ thin emphasis edge), not a strong colour
- [ ] Works in dark mode with the same logic
- [ ] Text contrast ≥ 4.5:1 (secondary grey `#616161` on white is 6.0:1)
- [ ] No count/statistic line under the page title; no "N shown" counters
- [ ] Every explanation is behind an ⓘ (hover, focus and click all work)
- [ ] Commands grouped by purpose with dividers; nothing duplicated
- [ ] Tile rows scroll horizontally instead of wrapping
- [ ] Every label is one word where possible (full phrase in `aria-label`)
- [ ] Nothing the user could do before is unreachable now
