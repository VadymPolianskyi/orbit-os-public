# Goals — Roadmap + Habit Tracker SPA

## Quick start
```bash
PORT=5179 npm run dev   # → http://localhost:5179
npm run build            # production build check (tsc -b && vite build)
```

This app is one piece of a larger suite — see
`/Users/vpolianskyi/Projects/claude/CLAUDE.md` for the full multi-app map, port list,
and cross-app `postMessage` protocol before touching anything that talks to `hub`.

Replaces the old `tracker/` (Express + vanilla-JS habit tracker, archived to
`tracker.retired/`) — habit tracking is fully preserved here as one section
(`/habits`), alongside a new visual roadmap (`/`) of Goals → Sub-goals (nestable to any depth) → Tasks. Habits
can optionally link to a Goal they reinforce.

## Stack
Vite + React 19 + TypeScript + Tailwind CSS v3 + Zustand v5 + Recharts + date-fns +
React Router v7. No backend — pure `localStorage` via Zustand `persist`, same as
finance/investment/fitness-tracker. `nanoid` is a real, direct dependency here
(fitness-tracker only has it as an undeclared transitive one — a known fragility, not
repeated in this app).

**Accent: violet** — the one color family free across the suite (finance=blue,
investment=emerald, fitness=orange, hub/event-scout chrome=indigo). Applied
consistently everywhere (`violet-500` solid buttons, `violet-600/400` text,
`violet-50/400-10` tinted surfaces) — no per-file inconsistency like finance-tracker's
`'finance-tracker'` vs `'orbit-finance'` source-string split.

---

## Pages (`src/App.tsx`)

| Route | Page | What it shows |
|---|---|---|
| `/` (index) | `pages/Roadmap.tsx` | The roadmap, with a **Map | List** toggle (remembered in `localStorage['goals-roadmap-view']`) — see § The Roadmap. Map: the path of goals; opening a goal shows its sub-goals as a flow that leads into it as the final step (and so on, any depth). List: every goal/sub-goal/task as one collapsible tree. No separate goal-detail route; the focused node is page state. |
| `/habits` | `pages/Habits.tsx` | Starts with a **Today check-in** (`TodayCheckIn.tsx`: every habit, one tap for Done/Missed — "Resisted/Slipped" for avoid-habits — with a progress bar), then the month grid below, which is for looking back. The rest is **1:1 preserved** from the old app: month grid (sticky name column, avoid/do section headers, colored success/fail/empty day dots, dimmed non-clickable future days), per-habit stat cards (current streak/best streak/this-month %/progress bar), 3 charts (weekly completion, streak leaderboard, day-of-week success rate), add/edit modal (name, avoid/do type, 30-emoji picker, 12-color swatch picker), delete-with-confirm. Adds a "Link to goal" select and a linked-goal badge on stat cards. |
| `/hobbies` | `pages/Hobbies.tsx` | Hobbies: what the person does now, wants to return to, wants to try or tried before; the room they take; what to take up next; the week. See § Hobbies. |
| `/progress` | `pages/Progress.tsx` | The 3 habit charts again + an active-goals progress overview, same `ChartCard`-grid composition style as `fitness-tracker/src/pages/Progress.tsx`. |
| `/settings` | `pages/Settings.tsx` | Data counts (goals/sub-goals/tasks/habits/tracked days/attached files) + full-backup JSON export and import — see § Backup (export/import). |

---

## Key data model (`src/types/index.ts`)

```typescript
Status           'not-started' | 'in-progress' | 'completed'
Importance       'low' | 'medium' | 'high' | 'urgent'   // the "Priority" label in the edit popup

GoalPath         id/name/icon? (emoji)/order (tab position)/createdAt — a named roadmap
                 ("Work", "Sport", "Lifestyle"…); paths are independent of each other

Goal             id/title/description?/pathId? + priority? (the path it's on and its manual
                 position there, NOT date-based — both set together; both undefined =
                 "unplaced", see § Paths and placing goals; `priority` is NOT the same thing
                 as `importance`)/dependsOn? (ids of other goals — on any path — it waits on;
                 see § Dependencies)/importance?/tags?/attachments?/statusOverride?
                 /targetDate? (informational only)/icon?/color?/createdAt/completedAt?

Measure          done/total (> 0)/unit? — a hand-kept counter ("150/300 pages") for a sub-goal with nothing beneath it
TimeEntry        id/kind('subgoal'|'task')/targetId/date (YYYY-MM-DD, the day it was spent)
                 /minutes (> 0)/note?/createdAt

Attachment       id/name/kind('link'|'file')/url? (link)/mimeType?/size? (file)
                 /fileId? (file)/addedAt — the bytes are a file on sync-server, see § Tags & attachments

SubGoal          id/goalId (the ROOT goal, however deep)/parentId? (another SubGoal's id;
                 undefined = direct child of the goal)/title/order (among siblings: same
                 goalId + parentId)/description?/tags?/importance?/statusOverride?
                 /dependsOn? (sibling sub-goal ids that lead into it)/measure?
                 /targetDate?/icon?/color?/createdAt
                 // no stored status — derived from tasks + nested sub-goals unless
                 // statusOverride is set. No attachments (goals only).

Task             id/subGoalId/title/status (manual — it's a leaf)/dueDate?/note?
                 /createdAt/completedAt?   // tasks hang off sub-goals only, never a goal

Habit            id/name/type('avoid'|'do')/emoji/color/created
                 /linkedGoalId?  // field-compatible with the legacy tracker/data.json

HabitLogs        Record<date, Record<habitId, 'success'|'fail'>>  // absent = untracked
```

The store keeps **flat** arrays (`paths`, `goals`, `subGoals`, `tasks`, `timeEntries`); the nesting is
`parentId` links. `utils/roadmapTree.ts` → `buildRoadmap()` turns them into the nested,
progress-enriched `RoadmapGoal[]` every view consumes (placed goals ordered by path tab, then position; a goal whose path no longer exists, or that has only half a placement, reads as unplaced) (`useRoadmapData()` memoizes it).
Goals and sub-goals share one node surface (`kind: 'goal' | 'subgoal'`, title, tags,
`status`, `progress`, nested `subGoals`, `taskCount`, `descendantCount`, `minutes` — time
logged on the whole subtree — and `dependencies` / `dependents` / `waitingOn`; a sub-goal
also has `ownMinutes`, its tasks carry `minutes`), so views treat
them uniformly. A sub-goal whose parent is missing is re-homed under its goal rather than
vanishing; a `parentId` loop is unreachable (and `validateImport` rejects it).

### Progress & status rules (`src/utils/progress.ts` → `rollup()`)

- **Task status is manual** (3-state cycle, same interaction as the legacy habit-log
  cycle: `not-started → in-progress → completed → not-started`).
- **Goal and sub-goal status are derived** from their own tasks plus their child
  sub-goals' statuses: `completed` iff all of those are completed, `in-progress` iff any
  isn't `not-started`, else `not-started`. It recurses through every nesting level.
- **Progress is task-count-weighted** over the whole subtree, not an average of child
  percentages — a sub-goal with 12 tasks moves the number more than one with 1 task.
  Untouched empty sub-goals (no tasks, no override) are excluded from both numerator and
  denominator and from the status (`Rollup.counts`), so they don't hold a parent at 0%
  just for existing.
- **Progress is automatic wherever there is structure.** A node with tasks or sub-goals beneath it
  is measured from them — completing a task moves its bar, its counter text ("11/17 tasks") and its
  parents' immediately; there's nothing to keep up by hand. The hand-kept **`measure` counter**
  ("150/300 pages") exists only for a *bare leaf* — a sub-goal with no tasks and no sub-goals that count:
  there it is the progress (one unit worth its fraction, so it mixes fairly with siblings) and it feeds
  the status (0 → not started, between → in progress, full → completed). The moment tasks or sub-goals
  appear it is **ignored** (kept in the data, inert; it comes back if they're all removed) —
  `rollup()`'s `hasStructure` check, `usesMeasure(node)` in `roadmapTree.ts`. `measureFraction` /
  `measureStatus` / `formatMeasure`. Every node also carries `tasksDone`, and **`counterText(node)`** is
  the one counter shown anywhere: "11/17 tasks" when it has tasks, its hand-kept counter on a bare leaf.
- **`statusOverride`** (on goals *and* sub-goals; "Status" in the edit popup, "Mark
  complete"/"Reopen" on the detail card) wins over derivation. It's the only way to close
  an *empty* leaf, which then counts as one finished unit (1/1) toward its parent's
  progress. A non-`completed` override on an empty node sets its status but adds no units.
- **A linked habit's streak is informational only** — shown as a badge next to a
  Goal's progress bar, never blended into the progress number itself (a habit's
  rolling-window consistency drifting daily would make the roadmap number feel
  arbitrary; not every goal even has a linked habit).

### Habit↔Goal linking

`linkedGoalId` lives on `Habit`, pointing at a `Goal` — single, optional, Goal-level
only (not SubGoal/Task, which are transient and would need constant re-linking as they
close). One link stays meaningful across a habit's whole life, and is the natural place
to *display* it (one badge on the Goal, not scattered across every sub-item).

### Habit stats (`src/utils/habitStats.ts`)

Faithful, parameterized port of the legacy `tracker/index.html`'s exact
`streak()`/`bestStreak()`/`monthPct()` algorithms — same behavior, just taking
`logs`/`habitId` as arguments instead of reading module globals. Don't "improve" these;
they're already correct and were cross-verified against the old app's real numbers
before it was retired.

---

## Zustand stores (`src/store/`)

| localStorage key | File | Owns |
|---|---|---|
| `goals-roadmap` | `goalStore.ts` | `GoalPath[]`, `Goal[]`, `SubGoal[]`, `Task[]` — add/update/delete/reorder for all of them, `cycleTaskStatus`, `setGoalStatusOverride`, `addPath`/`updatePath`/`deletePath` (deleting a path keeps its goals — they go back to unplaced), `placeOnPath(goalId, pathId)` (last on that path; also moves a goal between paths) / `removeFromPath` (clear `pathId` + `priority`), `addAttachment`/`removeAttachment`, `addTimeEntry`/`deleteTimeEntry`. `addGoal` returns the new id. `addSubGoal(goalId, {parentId?, …})` returns the new id and numbers siblings per parent. `deleteSubGoal` cascades to every nested sub-goal and all their tasks (and the time logged on any of them), and drops the id from its siblings' `dependsOn`; `reorderSubGoals(orderedIds)` renumbers just those siblings (nested ones untouched). `deleteGoal` cascades the whole tree, calls `useHabitStore.getState().unlinkFromGoal(id)`, and purges any file-kind attachment blobs from IndexedDB |
| `goals-hobbies` | `hobbyStore.ts` | `Hobby[]`, `HobbySession[]` (each "Did it"), `limits` (hours a week, budget a month), `weights` (what matters when ranking). `deleteHobby` takes its sessions along and returns the function that undoes it; `unlinkFromGoal` / `relinkGoal` are called by `goalStore`, as for habits |
| `goals-habits` | `habitStore.ts` | `Habit[]`, `HabitLogs` — add/update/delete, `cycleLog` (null→success→fail→null), `linkHabitToGoal`/`unlinkFromGoal` |

### Persist versions & `migrate`

`goals-roadmap` is `version: 2` (`GOAL_STORE_VERSION`), `goals-habits` is `version: 1`
(`HABIT_STORE_VERSION`); each has an exported `migrateGoalStore` / `migrateHabitStore`
wired in as the persist `migrate` option, so a schema change bumps the constant and adds
an `if (version < N) …` step instead of silently loading an old-shaped blob. Zustand only
calls `migrate` when the stored version differs from the current one.
**v1 → v2 (paths):** before paths there was one implicit roadmap (a goal was placed iff it
had a `priority`). The migration (`utils/paths.ts` → `adoptLegacyPlacedGoals`) creates an
explicit path named "Main" (id `main`) and puts those goals on it; unplaced goals stay
unplaced, and nothing is created if nothing was placed. Backup import runs the same
function for files without `paths`.
(Sub-goal nesting and the extra goal/sub-goal fields didn't need a bump: they're all
optional, so an old blob loads as "every sub-goal is a direct child".)

### Migration — seeding from the legacy `tracker/data.json`

No prior seeding precedent existed in the suite (fitness-tracker has none), so this app
introduced the pattern: `src/data/legacyHabitsSeed.ts` hand-transcribes the real
7-habit, 65-tracked-day history (verified byte-for-byte against the original
`tracker/data.json` before archiving it) as `LEGACY_HABITS`/`LEGACY_LOGS` constants.
`habitStore.ts`'s creator returns these as its literal initial state — Zustand
`persist` only uses that on the very first load (no `goals-habits` key in `localStorage`
yet); after the first real edit, the persisted copy takes over completely and the seed
is never consulted again. This also makes the app self-healing: if `localStorage` is
ever cleared, it reseeds back to the legacy baseline instead of ending up empty.

---

## Backup (export/import)

- **`src/utils/exportImport.ts`** — pure, no store/IndexedDB imports (modeled on
  `finance-tracker/src/utils/exportImport.ts`). Payload `{app: 'goals-tracker',
  version: EXPORT_VERSION (3), exportedAt, paths, goals, subGoals, tasks, timeEntries, habits, logs, hobbies,
  attachmentFiles: {id, name, mimeType, size, data (base64)}[]}`.
  `buildBackupPayload(state, getBlob)` takes the blob getter injected (file
  attachments whose blob is missing are skipped and counted). `validateImport(json)`
  → `{ok: true, data} | {ok: false, error}` — strict: required fields/enums per item,
  duplicate ids, bad optional goal fields (priority/statusOverride/tags/attachments),
  malformed `logs`, orphaned sub-goals/tasks, broken nesting (missing parent, parent in
  another goal, a `parentId` loop), bad `importance`/`statusOverride`/`tags` on goals or
  sub-goals, attachment files not referenced by any goal or with non-base64 data, newer
  `version`, other `app`; a goal pointing at a missing path, malformed paths. A file with no
  `paths` (v1, or v2 from before paths) gets its already-placed goals adopted onto "Main".
  `EXPORT_VERSION` is **3**: v2 added nesting, v3 the hobbies (checked by `utils/hobbyBackup.ts`; a file
  without them leaves the current hobbies alone). Older files still import, but
  an older build refuses a newer file instead of silently flattening it. The old pre-v1 Settings
  export (no `version`/`app`/`attachmentFiles`) is still accepted — it just restores
  no file bytes, and `describeImport` warns about that. `downloadJSON` appends the
  anchor and revokes the object URL on a later tick (a synchronous revoke right after
  `click()` can cancel the download).
- **`src/utils/backupActions.ts`** — the side-effectful glue: `exportBackup()` and
  `restoreBackup(data)`. Restore uploads every file **first**, and only then
  `setState`s the stores (with the new `fileId`s) and trashes the replaced files — a failed
  upload leaves the app completely untouched.
- Settings shows a `ConfirmDialog` (counts + "overwrites all current data") before
  restoring, and inline success/error lines under each card.

---

## Hobbies (`src/pages/Hobbies.tsx` + `src/components/hobbies/`)

A `Hobby` has a status (`active` doing now / `return` / `try` / `past`), what it takes (`energy` = % of the
person's hobby energy, `effort` and `cost` 1–5, `costs`: the real ones), what it gives (`health`: 5 areas, level 1–3;
`together`: no / could / yes), a schedule (`rhythm`, replaced by fixed weekly `slots` once there are any), what was
already done (`experience`: "10 lessons, 2024"), what is in the way (`blockers`, each with an optional price) and an
optional `linkedGoalId` and `school` (name, program, link, contact). Five views:
- **My hobbies**: `BalanceCard` (energy out of 100%, hours and cost against the optional limits, health coverage), then
  the cards by status, filtered by "good for two" / "nothing in the way".
- **What next** (`WhatNext.tsx`): `return` and `try` hobbies ranked by `rankHobbies()`; ticking some adds them,
  striped, to the balance. The weights (0–3 per factor) are the person's. The backlog is left out.
- **Plan** (`PlanBoard.tsx`): a column per stage, moved by dragging or by the select on the card. The stage is derived
  (`utils/hobbyPlan.ts` `stageOf`): `later` = backlog, no date = up next, `startsOn` = planned, then now / past. `status`
  still says whether it is a return or a first try. Every move goes through `useMoveHobby` (undo; stopping a hobby
  whose payment in Finança goes on offers to end it, never does it by itself).
- **Week** (`WeekPlan.tsx` + `SlotModal.tsx`): Monday to Sunday, edited in place: add on a day, tap or drag a slot.
  Planned hobbies can be shown too.
- **Costs** (`CostsView.tsx`, `CostModal.tsx`): `utils/hobbyCosts.ts`. A `HobbyCost` is an amount paid once, each time, every
  month / 3 / 6 months / year, from `firstOn` (its day is the day to pay by) to `lastOn`. The old single `monthlyCost`
  is read as one by `costsOf()`; always go through it.

**Finança** (root CLAUDE.md § Hobbies ↔ Finance): `utils/hobbyBills.ts` builds the orders. Every change of a hobby in the
store passes `stampBills()`, which marks a payment to be sent when its order reads differently (price, name, fixed days
of a cost paid each time). Finança's payments and categories are kept in `goals-finance-bills`
(`store/financeBillsStore.ts`, this browser only, not synced). `billRemovals` in `hobbyStore` are payments still to be removed.

`mcp-server/hobbiesWrites.js`, `hobbyCosts.js` and `hobbyCatalog.js` port the arithmetic and the catalog for ChatGPT: change both.

`utils/hobbies.ts` is the arithmetic, pure and tested:
- Health coverage of an area = Σ level × sessions a week ÷ 6, at most 100%. A rule of thumb for comparing hobbies.
- Score = weighted average of six factors, each 0–1: wish, health (how much of the areas the *active* hobbies leave
  uncovered it helps), together, low effort, cheap, ready (1 ÷ (1 + open blockers)).
- Blockers and broken limits are information, never a lock: any hobby can be started.

`data/hobbyPresets.ts` is the catalog behind **Add several** and the form's suggestions, with typical numbers. There is
no seed: everyone starts empty, and the repo is public, so nobody's real hobbies belong in it. `utils/hobbyForm.ts` turns
the form's typed text into a hobby and back. A hobby is opened from elsewhere (search palette, the badge on a linked goal)
with `navigate('/hobbies', { state: { hobbyId } })`.

---

## The Roadmap (`src/pages/Roadmap.tsx` + `src/components/roadmap/`)

`Roadmap.tsx` owns three pieces of state: `view` (`'map' | 'list'`, persisted), the active
path tab (`localStorage['goals-roadmap-path']`; falls back to the first path if the stored
one was deleted) and
`focusId` (the goal/sub-goal whose flow is currently open, or `null`). The Map
view is either the **path** (no focus) or the **bubble view** (a focused node); the List
view is the **tree**. `findNodePath(roadmap, focusId)` resolves the focus to a
root-to-node chain; a focus id whose node was deleted resolves to `null` and falls back
to the path.

### The panel (`NodePanel.tsx` + `NodeDetails.tsx`)

One panel for the path and the flow, about the *selected* node. **It must never cover the map unasked:**
- Opening a goal selects nothing, so the map comes up clear. Tapping a bubble brings up a slim bar (title,
  status, progress, the next task). Its chevron or a swipe up shows everything (`navStore.panelExpanded`,
  forgotten when the panel goes); a swipe down, ✕, Esc (`useMapEscape`) or a tap on the empty map closes it.
- `useRevealSelected` scrolls the page just enough that the panel doesn't sit on the bubble it's about
  (it looks for `data-map-node`, `data-map-label` and `data-map-panel`).
- `NodeDetails` shows only sections with something in them; the empty ones (dependencies, attachments, counter,
  time) are small "add" chips. The node's own sub-goals are listed only when they aren't on the map above.
- A step with nothing beneath it has no map to cover: its panel is a fixed, open part of the page, above the stage.
- Toasts are top-centre (`ToastHost`), because the bottom belongs to this panel.

### Tidy up, guides and motion

- **Tidy up** (`utils/tidy.ts`) lines up what was dragged and *keeps the arrangement*; **Reset layout** drops it.
  Both offer Undo. `tidyFlow` sends each hand-placed sub-goal to the nearest column that's still after what it
  depends on and before what waits on it, and the nearest row, with no overlaps; untouched ones stay on their automatic spot
  unless something needs the room. `tidyPath` puts goals back on their own step in the nearest of three lanes.
- While dragging, `snapToOthers` pulls a node level with another one and `AlignmentGuides` draws the line.
- `useGlide` animates every change of position **in JS**, so the lines move with the bubbles: Safari can't
  transition an SVG path's `d`. The dragged node follows the finger; opening another goal or a resize jumps.
- `stageSize` grows the stage when bubbles are placed beyond its automatic size.
- Selecting a sub-goal lights up its chain (`connectedIds`) and dims the rest; `nextUp` marks the step to do next.
- **Connect** (in the panel): tap it, then the step that comes after, to add `dependsOn` (again to remove it; loops refused).

### Which path opens (`utils/paths.ts`)

`resolveActivePath`: the remembered path, unless it's empty and another has goals. A path picked in this session
(`navStore.pathChosen`) stays even when empty. `visiblePaths` (use it through `useVisiblePaths()`) hides the
automatic "Main" path (id `main`, still named "Main") once it's empty and there's another path; the data is untouched.
"Roadmap" in the menu leaves an open goal (`leaveOpenGoal`); the flow's toolbar has previous / next among siblings.

### Map: the path (no focus)

`PathTabs.tsx` sits above it: one tab per path (the active one has a pencil → rename /
delete via `PathFormModal`) and "+ New path". Each tab shows only that path's goals, as
its own S-curve; the "Unplaced goals" list below is shared. With no paths yet the map shows
a "Create your first path" panel. The path's ghost "Add goal" node pre-selects that path.

Vertical scroll, S-curve spine, hybrid rendering: one `<svg>` layer for the connecting
curve, ordinary positioned `<div>`/`<button>` DOM nodes for the goal nodes themselves
(SVG `foreignObject` is a known pain for rich interactive content). **Two-step click:**
the first click on a goal *selects* it (violet ring) and brings up the slim panel (§ The panel);
clicking the selected goal again, or the panel's **Open** button, *focuses* it (opens the bubble view). The same select-then-open applies to rows
in the Unplaced list. A small violet count badge on a node says how many sub-goals it
will split into. Leaving the bubble view re-selects the goal you came out of.

- **`src/hooks/useRoadmapLayout.ts`** — pure layout math, no component:
  `computeNodePositions()` alternates nodes left/right of center with a small
  deterministic wobble (`Math.sin`, not `Math.random()` — stable across re-renders),
  collapsing toward a near-straight column below a 480px measured container width.
  `buildSegmentD()`/`buildPathD()` draw cubic-bezier connectors with vertical tangents
  at each node, which is what makes the path read as one smooth flowing S.
  `frontierIndex()` finds the first `in-progress` goal (or first `not-started`, or the
  goal count if all completed) — the node the progress-fill/glow visual is oriented around.
- **`src/hooks/useContainerWidth.ts`** — generic `ResizeObserver` hook. Uses a
  **callback ref**, not a plain `useRef`, deliberately: the measured container only
  exists in the DOM once there's something to show, so a plain ref + `useEffect(..., [])`
  finds `ref.current` still null on first mount and never gets another chance to attach.
- **`components/roadmap/RoadmapPath.tsx`** / **`GoalNode.tsx`** / **`AddGoalGhostNode.tsx`**
  — the SVG edge layer (solid violet before the frontier, a gradient into it, dashed-muted
  beyond), the per-status node visuals (completed: filled + check; in-progress: bordered +
  `GoalProgressRing`; not-started: muted icon, no lock, since nothing is locked; frontier: bigger, with a blurred-circle
  glow and `roadmap-pulse-ring` animation — never a `box-shadow`, per the suite's
  border/bg-contrast-only depth convention), and the ghost "add" node.
- **Dependencies set the path's order.** There are no extra arrows: the path's own dotted line
  is the order, and `buildRoadmap()` lists each path's goals **after the goals they depend on**
  (`orderByDependencies()` in `utils/dependencies.ts`: the manual order is kept except where a
  goal would come before one of its dependencies, which then waits for them). It's derived, never
  stored — `priority` is untouched — so adding, removing or completing-through a dependency
  re-sorts the path immediately, and removing it brings the manual order back. Only dependencies
  *within the same path* count; one on another path's goal moves nothing there (it shows as the
  amber link badge on the node and in the detail panel). The Reorder dialog applies the same
  rule: a move that would put a goal ahead of its dependencies snaps back, and each row says
  "after …". Sub-goals are listed after their sibling dependencies the same way (list view and
  flow).
- **Drag to rearrange.** Goals are draggable on the path, with the same press-and-drag as the
  flow view (`hooks/useNodeDrag.ts`, shared by both: mouse after 4px, finger after a ~260ms
  hold; the click that ends a drag is swallowed). The spot is saved on the goal as
  `pathOffset {fx, dy}` — `fx` is a *fraction of the map's width*, so it survives resizing —
  applied on top of the automatic layout (`applyPathOffset`, `offsetFromDrop`, `clampToMap`).
  The path's S-curve follows the nodes. "Reset layout" (shown while any goal on the tab is
  hand-placed) clears them (`goalStore.setPathOffsets`).
- **`ReorderGoalsModal.tsx`** — a flat drag-and-drop list (native HTML5 DnD + up/down
  chevron fallback) over *placed* goals only, **not** dragging nodes along the curve.
  Deliberate simplification: reordering is a rare action; the polish budget goes to viewing.

### Map: the flow view (a focused node)

Opening a goal (or sub-goal) shows it as the **final step of a small flow**: its sub-goals
are laid out in layers by what they depend on, and every one of them leads — through the
others — into the node itself, drawn big at the end with a "Final step" caption. Sub-goals
that depend on nothing start the flow; an arrow runs from each dependency to what depends
on it, and from every sub-goal that nothing waits on into the final node. A dashed "+"
bubble (add a sub-goal) sits at the top of the first layer, and an **Add sub-goal** button
in the toolbar above the flow does the same. Arrows are solid violet once their
source is completed, dashed-muted until then. Wide stages run left → right, narrow ones
(< 520px) top → bottom.

Click a sub-goal **once to select it, again to open it** (it becomes the final step of its
own flow), to any depth; **Back**, Esc or a breadcrumb climbs out, re-selecting the bubble you
left. The final bubble, or **Details** in the toolbar, opens the panel about the focused node.
**Fit to screen** appears when the flow is wider than the page. Each level re-mounts its stage (`key={focus.id}`), which replays the entrance: bubbles
fly out from the final node into place (`bubble-split` keyframes in `index.css`, driven by
`--sx/--sy/--delay`; disabled under `prefers-reduced-motion`).

- **`utils/flowLayout.ts`** — pure: `computeFlowLayout(items, width, {finalLabelLines})` and `flowEdgePath()`.
  Layer = longest dependency chain (loop-safe); order within a layer follows where the
  dependencies sit (fewer crossings); on the cross axis a node sits level with the middle of
  its dependencies, so a chain stays on one straight line and unrelated steps drop out of
  its way, and the final node sits level with the middle of the steps that lead into it.
  If the layers don't fit the container, `layout.width` grows past it and the stage scrolls
  sideways (`overflow-x-auto` in `BubbleView`) — though a flow only a little too wide is
  scaled down to fit instead (`MIN_FIT_SCALE` 0.75), so the final step is never off-screen.
  Tests assert no overlaps and everything inside the stage at any width/shape.
- **Titles are never cut off.** Labels are 144px wide (`LABEL_WIDTH`) and wrap fully; each
  item passes `labelLines` (`estimateLabelLines`: ~17 characters a line) and the layout
  spaces bubbles apart by the longest title — vertically in the horizontal flow, between
  layers in the vertical one — and pads the bottom of the stage for the last labels. (Don't
  put `block` next to `line-clamp-*`: it overrides the clamp's `display`.)
- **Drag to rearrange.** Press and drag a sub-goal bubble: a mouse picks it up after 4px, a
  finger after resting on it for ~260ms (a quick swipe is a scroll). The position is saved on
  the sub-goal as `flowOffset {dx, dy, o}` — the offset from the automatic spot, so it stays
  sensible when the layout shifts, and it only applies in the orientation it was made in
  (`applyFlowOffset`). Edges follow live; `clampToStage` keeps bubbles on the stage; the click
  that ends a drag is swallowed. "Reset layout" (shown while any bubble is hand-placed) clears
  them (`goalStore.setFlowOffsets`). Dragging goes through the shared `useNodeDrag` hook; pointer deltas are divided by the fit scale. The final
  node isn't draggable.
- **`BubbleView.tsx`** — breadcrumb + back, the stage (arrows with heads, then the
  `Bubble`s), then the panel.
- **`Bubble.tsx`** — one bubble (status visual like `GoalNode`, plus a child-count badge,
  a flag for high/urgent priority, the due-date dot, an amber link badge while it waits on
  unfinished siblings, and under the title its counter — "150/300 pages" — and logged time)
  and the dashed `AddBubble`.

### Making a goal a sub-goal

A goal can be moved *inside* another goal, or inside one of that goal's sub-goals: **Make
sub-goal** on the goal's detail card (full card in the flow view, and a ↳ button in the path dock),
or the ↳ row action in the list view → `MoveGoalModal.tsx` (a searchable tree of every other goal and
its sub-goals; the moving goal itself isn't offered; the footer button reads "Pick a parent" until one
is chosen). The dialog lists what the move costs before you confirm. `goalStore.convertGoalToSubGoal(
goalId, {goalId, subGoalId?})` does it, returning false and changing nothing for an impossible move
(into itself, an unknown goal, or a sub-goal that isn't inside the chosen goal):
- the goal **keeps its id** and becomes a sub-goal appended after the target's children; title,
  description, tags, priority label, status override, target date, icon and color carry over;
- its own sub-goals (any depth) and their tasks and logged time come along — top-level ones get
  `parentId = goal id`, all get the new root `goalId`;
- what a sub-goal can't hold is dropped: its **path placement** (`pathId`/`priority`/`pathOffset`), its
  **dependencies on other goals**, its **attached files** (blobs purged), and other goals' dependencies on
  it; habits linked to it re-link to the goal it moved into (`habitStore.relinkGoal`).
There's no undo toast (the move rewrites ids across several lists); the reverse — turning a sub-goal back
into a goal — isn't built.

### Time tracking

Time is logged on **sub-goals and tasks** (`TimeEntry`: which day, how many minutes, an
optional note) and rolled up — a sub-goal's `minutes` includes its tasks and every nested
sub-goal, a goal's the whole tree; `ownMinutes` is the sub-goal plus its own tasks.
`TimeLogModal.tsx` (day defaulting to today and not allowed in the future, hours + minutes,
quick 15m/30m/1h/2h chips, note; `useTimeLog()` hosts it) opens from a task's clock button,
a sub-goal's "Log time", or the list view's clock action. `TimeSection.tsx` on a sub-goal's
detail card shows the total and the days it was spent (own entries + its tasks', newest
first, delete per entry). Totals also show on bubbles, list rows, the preview card and the
goal's stats line. The Progress page's **Time logged** card (`TimeSpentChart.tsx`) charts the
last 14 days and the goals the time went into. `utils/timeStats.ts`: `formatMinutes`,
`parseDuration`, `dailyTotals`, `newestFirst`. Deleting a task/sub-goal/goal removes its
entries; backups carry `timeEntries` (validated: positive minutes, `YYYY-MM-DD`, target exists).

### List view

**`ListView.tsx`** — every goal, sub-goal and task as one collapsible tree (collapse
state is a set of ids, so new nodes start open). Per row: expand chevron, status dot
(clickable only on a leaf with nothing underneath — it toggles the manual "completed"
override; everything else follows its children), icon, title (click = edit popup),
tags / priority / due badges, progress bar, and hover actions (up/down among siblings,
**+ sub-goal**, **+ task**, **open in bubble map**, edit, delete). The + buttons open an
inline add row that stays open for rapid entry (Enter adds, Esc closes). Header: Expand
/ Collapse all, Hide completed. Goal rows carry the path selector (`PathMenu`): "Add to path" when unplaced, the path chip once placed.

### Add / edit popup

**`NodeFormModal.tsx`** is the one form for adding or editing a goal *or* sub-goal
(`target`: `add-goal` | `add-subgoal` with a parent | `edit` with a node): title,
description, **Priority** (None/Low/Medium/High/Urgent → `importance`), **Path** (goals only:
Not on a path yet / one of the paths), **Status** (Auto /
Not started / In progress / Completed → `statusOverride`), target date, tags, icon (49
options), color. **`useNodeDialogs.tsx`** owns that popup plus the delete confirmation
(which states how many nested sub-goals and tasks go with it) so every view wires them
identically — render its `dialogs`, call `openAddGoal` / `openAddSubGoal` / `openEdit` /
`requestDelete`. **`ImportanceBadge.tsx`** is the priority pill; labels live in
`utils/importance.ts`.

### Paths and placing goals — `pathId`/`priority` are optional

Goals on different paths aren't connected to each other; a goal is on exactly one path or
on none. New goals from the header's "+ Add goal" are created **unplaced** (`pathId` and
`priority` undefined) — they show up in a separate **"Unplaced goals"** section below the
path (`UnplacedGoalsSection.tsx` → `UnplacedGoalRow.tsx`, one compact row per goal;
clicking a row opens it in the bubble view), not connected to anything. The user
explicitly puts a goal on a path (`goalStore.placeOnPath`, last on that path) when
they're ready to prioritize it — this was a deliberate product decision (create
everything first, decide order later), not a fallback for missing data.

**`PathMenu.tsx`** is the "Add to path" selector, used on unplaced rows, list-view rows
and the detail card: a dropdown of the paths (check on the current one), "Remove from
path" when placed, and "New path…" (creates one and places the goal on it). Once placed it
shows the current path and works as a "move to another path" control. It flips upward
near the bottom of the page.

`buildRoadmap()` sorts placed goals by path tab order, then `priority`, then appends
unplaced goals by `createdAt` — this keeps `activeGoals[0]`-style consumers (the Progress
page, the hub's `topGoal` summary field) resolving to a real path frontier, not an
unconnected goal that happens to sort first. `Roadmap.tsx` filters that single array into
the active path's goals (rendered via `RoadmapPath`) and `unplacedGoals` (rendered via
`UnplacedGoalsSection`). Empty states: no goals and no paths → the original big
`EmptyState`; goals but no paths → the "create your first path" panel; an empty path → a
hint plus its ghost "Add goal" node.

### Editing & deleting

Add/edit is the popup described in § Add / edit popup. Deleting a **goal** is a two-step confirm
(`components/shared/ConfirmDialog.tsx`) that says how many nested sub-goals and tasks go
with it, since deletion cascades the whole subtree and purges attached files; deleting a
**sub-goal or task** happens at once with an Undo toast (§ App shell & UX layer). Deleting the *focused* bubble
climbs to its parent (or back to the path for a goal).

### Dependencies

`dependsOn` is a list of ids a node waits on — "can't really start until those are done".
- **Goals** depend on other goals, on **any path** (Work can wait on Lifestyle).
- **Sub-goals** depend on their **siblings** (same parent). That is what shapes the flow
  view: dependencies become arrows into the node.

- **`utils/dependencies.ts`** (pure): `candidateDependencies()` — everything except the node
  itself and what already (transitively) waits on it, so the UI can't offer a pick that would
  close a loop; `dependencyOptions()` (picker rows); `dependentsClosure()`;
  `findDependencyCycle()` (used by `validateImport`, which also rejects ids that don't exist,
  non-siblings for sub-goals, and non-array values).
- **`buildRoadmap()`** resolves it in `linkSiblings()` once a sibling group is built (it
  needs final statuses): `dependencies` (existing ones only), `dependents`, and
  **`waitingOn`** — the unfinished dependencies, empty once the node itself is completed.
- **`goalStore`** strips a deleted goal / sub-goal id from the others' `dependsOn`.
- **Editing:** `DependencyPicker.tsx` (chips + checklist, fed by `useDependencyOptions()`)
  lives in the add/edit popup for goals *and* sub-goals, and alone in `DependenciesModal.tsx`
  — the quick editor behind the "Edit/Add" link in `DependencySection.tsx` (in both cards:
  amber chips while unfinished, plus "Needed by"; a chip jumps to that node). Goals' options
  carry their path as a hint.
- **Order:** a node is always listed after what it depends on — the goals on a path, and sub-goals among
  their siblings — see § Map: the path.
- **Signals:** amber link badge on path nodes and flow bubbles (tooltip lists what they wait
  on), a "Waiting on N" chip on list rows. They never change status or progress —
  information, not a lock.

### Tags & attachments

Tags are a flat `string[]` on goals *and* sub-goals, edited via
`components/roadmap/TagInput.tsx` (type + Enter/comma to add a chip, click × or
Backspace-on-empty to remove) inside `NodeFormModal`; displayed as small pills on the
detail card and (first two only) on list rows and `UnplacedGoalRow`.

Attachments are goal-level only (sub-goals have none) and are `kind: 'link' | 'file'`. A link is just `{name, url}` — cheap, lives
entirely in the `goals-roadmap` localStorage entry. A file goes through
**`src/utils/attachmentStorage.ts`** to sync-server (`/__sync/files/goals/<fileId>`, any type, ≤ 25 MB,
its owner only); `Goal.attachments` keeps `{id, name, mimeType, size, fileId, addedAt}`.
`AttachmentList.tsx` fetches the bytes when the user clicks to open it (object URL, revoked after 60s).
`goalStore.deleteGoal` removes its files itself, so rows and files can't drift apart.

Until 2026-12 files lived in one browser's IndexedDB (`attachmentFiles.ts`, `goals-attachments`). An
attachment **without `fileId`** is still only there, and the list says so. `moveAttachmentsToServer()`
(from `main.tsx`) uploads them when Goals opens in the browser that has them: safe without asking, since
the attachment is in this person's own document. It keeps the browser's original, which also opens the
file offline. A file deleted while offline, or through ChatGPT, stays on the server unlisted.

### Sub-goal order

`SubGoal.order` is the manual position among siblings (same `goalId` + `parentId`) and
doubles as their sequence: it decides the clockwise position of a bubble and the row
order in the list. Reorder with the up/down chevrons on a list row (`reorderSubGoals`).
Don't confuse it with `importance` (the "Priority" label), which is just a badge.

---

## App shell & UX layer

- **Responsive shell** (`components/layout/`): ≥1024px a full sidebar (`w-56`), 768–1023px a slim
  icon rail (`w-16`, titles as tooltips), below 768px a sticky top bar (`MobileBar`: page name,
  search, theme) plus a bottom tab bar (`MobileTabs`, safe-area aware). The same breakpoints
  matter inside the hub's iframe, which can be any width. `Layout.tsx` re-keys the page on route
  change (`animate-page-in`), sets the tab title (`Roadmap · Goals`), and has a skip-to-content
  link. Page `<h1>`s are `sr-only` on phones (the top bar already names the page). Docks that
  stick to the window bottom use `bottom-24 md:bottom-4` to clear the tab bar. `nav.ts` holds the
  nav items, `isEmbedded`, `goToOrbit()` and the search shortcut label.
- **Navigation state** — `store/navStore.ts` (zustand, not persisted by zustand): `view`
  (map/list) and `pathId` (still remembered in `localStorage` under the same keys as before),
  plus `focusId` / `selectedId` and `paletteOpen`. It lives outside `Roadmap.tsx` so other parts
  of the app can send the user somewhere in the roadmap.
- **Search palette** — `shared/CommandPalette.tsx`: ⌘K / Ctrl+K from anywhere, or `/` when not
  typing, or the sidebar/top-bar button. Finds goals, sub-goals (any depth), tasks, habits, hobbies and
  pages. `utils/search.ts` builds the flat index (`buildSearchIndex`) and ranks matches
  (`scoreMatch`: exact > prefix > word start > contains > letters in order; context — the
  `Goal › Sub-goal` trail — matches too). Choosing a goal selects it on its path tab (the dock
  opens); a sub-goal or task opens the sub-goal's flow. Keyboard: ↑↓, Enter, Esc.
- **Toasts & undo** — `store/toastStore.ts` + `shared/ToastHost.tsx` (`toast(msg, {tone, action})`).
  **Deleting no longer asks first** for tasks, sub-goals and time entries: it happens at once and
  a toast offers **Undo** (`utils/undo.ts` → `withUndo()`). Undo re-inserts exactly what the
  delete removed — including the dependency links it stripped from other nodes — and keeps any
  edits made since (`restoreDeleted()`, tested). **Goals and paths still confirm**: a goal can
  carry attached files, whose blobs are purged and can't be brought back. Other toasts: time
  logged, goal moved to a path, and `shared/CompletionWatcher.tsx` celebrates a goal/sub-goal
  flipping to completed (skipped when 3+ flip at once, e.g. a backup restore).
- **Dialogs** — every dialog goes through `shared/Modal.tsx` / `ConfirmDialog.tsx`, which use
  `shared/useDialog.ts`: `role="dialog"`/`alertdialog` + `aria-modal`, Escape closes only the
  topmost dialog, Tab is trapped, the page behind stops scrolling, focus returns to the opener.
  They portal to `<body>`, are a **bottom sheet on phones** and a centred, animated dialog from
  `sm`; `Modal` takes a `footer` that stays pinned under a long, scrolling form. The confirm
  dialog focuses **Cancel**, so a stray Enter never deletes. `NodeFormModal` opens short
  (title, description, priority, path, dependencies, counter) with the rarely-used fields
  (status, date, tags, icon, color) behind a "More options" toggle — open from the start when
  the node already uses any of them.
- **Motion** — keyframes/animations live in `tailwind.config.js` (`animate-page-in`,
  `dialog-in`, `sheet-in`, `dock-in`, `toast-in`, `fade-in`, `pop`); the roadmap bubble ones are
  in `index.css`. `.collapsible` + `data-open` animates height via grid rows (the due-this-week
  card, list-view folds, "More options") — pair it with `inert` on the inner block so folded
  content leaves the tab order. A global `prefers-reduced-motion` rule collapses every animation
  and transition to ~0ms.
- **Keyboard focus** — one violet `:focus-visible` outline for everything focusable (inputs draw
  their own ring). Don't add `focus:outline-none` to buttons.
- **Contrast** — small text uses the paired classes `text-slate-600 dark:text-slate-300`
  (secondary) and `text-slate-500 dark:text-slate-450` (tertiary). `slate-450` (#7b8aa3) is a
  custom tailwind colour: `slate-500` is only 3.7:1 on `slate-900`. Avoid `text-slate-400` in
  light mode for anything readable (2.6:1 on white).
- **Other** — list view has a **filter box** (keeps the branches that lead to a match); the
  habit grid scrolls to today, uses the whole 32px cell as the tap target and shrinks its name
  column on phones; `utils/color.ts` `readableOn()` picks black/white text for a habit-coloured
  button.

---

## Notable files

| File | Purpose |
|---|---|
| `src/data/legacyHabitsSeed.ts` | One-time bootstrap seed — the real transcribed legacy habit/log data |
| `src/utils/habitStats.ts` | Ported streak/best-streak/month-% algorithms |
| `src/utils/progress.ts` | `rollup()` / `deriveStatus()` — progress % and derived-status rules, applied bottom-up through the tree |
| `src/utils/habitCharts.ts` | Chart data shaping for the 3 habit charts (weekly completion, day-of-week) |
| `src/utils/chartTheme.ts` | Shared light/dark hex pairs for Recharts (grid/tick/tooltip) — Tailwind classes don't reach SVG |
| `src/components/habits/HabitGrid.tsx` | The month grid — sticky column, avoid/do headers, day-dot cycling |
| `src/components/habits/HabitFormModal.tsx` | Add/edit habit — emoji/color pickers + link-to-goal select |
| `src/components/habits/StreakLeaderboardChart.tsx` | Plain CSS bars, not Recharts — see Known gotchas |
| `src/utils/roadmapTree.ts` | `buildRoadmap()` (flat store arrays → nested, progress-enriched `RoadmapGoal[]`, placed-then-unplaced), `findNodePath()`, `descendantSubGoalIds()` — see § Key data model |
| `src/components/layout/*`, `src/components/shared/{Modal,ConfirmDialog,useDialog,ToastHost,CommandPalette,CompletionWatcher}`, `src/store/{navStore,toastStore}.ts`, `src/utils/{search,undo,color}.ts` | The app shell and UX layer — see § App shell & UX layer |
| `src/hooks/useRoadmapData.ts` | Memoized `buildRoadmap()` over the store; also re-exports the `Roadmap*` types |
| `src/utils/flowLayout.ts` | Layered flow layout + arrow paths for the flow view — see § Map: the flow view |
| `src/utils/timeStats.ts` / `src/components/roadmap/TimeLogModal.tsx` / `TimeSection.tsx` / `TimeSpentChart.tsx` | Time tracking — see § Time tracking |
| `src/components/roadmap/MeasureEditor.tsx` | The progress counter editor (done / total / unit) |
| `src/components/roadmap/DependencyPicker.tsx` / `DependenciesModal.tsx` / `DependencySection.tsx` / `useDependencyOptions.ts` | Dependency editing and display — see § Dependencies |
| `src/components/roadmap/BubbleView.tsx` / `Bubble.tsx` / `NodeDetailCard.tsx` | The flow-view drill-down, one bubble, and the focused node's detail card |
| `src/components/roadmap/ListView.tsx` | The collapsible goal → sub-goal → task tree |
| `src/components/roadmap/NodeFormModal.tsx` / `useNodeDialogs.tsx` / `ImportanceBadge.tsx` | The shared add/edit popup + delete confirm, and the priority pill |
| `src/hooks/useGoalsSummary.ts` | Builds the `GoalsSummary` payload pushed to the hub |
| `src/bridge/GoalsBridge.tsx` / `RouteBridge.tsx` | Outbound-only: push `summary` / `orbit:route` to the hub when embedded |
| `src/bridge/FinanceBridge.tsx` | Hobby costs ↔ Finança's recurring payments (receives `finance-bills`, sends `hobby-bill`) |
| `src/utils/attachmentStorage.ts` | Attached files: save/read/remove on sync-server, moving old ones there — see § Tags & attachments |
| `src/utils/attachmentFiles.ts` | This browser's old file storage (IndexedDB); used only by `attachmentStorage.ts` and with sync off |
| `src/components/roadmap/UnplacedGoalsSection.tsx` / `UnplacedGoalRow.tsx` | The off-path goal list — compact rows (click = open in the bubble view) with the "Add to path" selector |
| `src/components/roadmap/PathTabs.tsx` / `PathFormModal.tsx` / `PathMenu.tsx` | The path tab bar, create/rename/delete-path dialog, and the "Add to path" selector — see § Paths and placing goals |
| `src/utils/paths.ts` | `adoptLegacyPlacedGoals()` — the v1 → v2 migration / old-backup adoption onto a "Main" path |
| `src/components/roadmap/AttachmentList.tsx` | Per-goal attachment list — add link / upload file, open, remove |
| `src/components/roadmap/TagInput.tsx` | Chip-style tag editor used inside `NodeFormModal` |
| `src/components/shared/ConfirmDialog.tsx` | Shared destructive-action confirm modal — goal/sub-goal delete (via `useNodeDialogs`; states how many nested sub-goals and tasks go with it), task delete (in `NodeDetails` / `ListView`), backup import; same pattern as the Habits page's delete-confirm |
| `src/utils/exportImport.ts` / `backupActions.ts` | Full backup — pure payload/validation/base64 vs. store+files glue, see § Backup |

---

## Known gotchas

- **Animating a node that is centred with `translate(-50%, -50%)`?** The keyframes must
  carry that translate themselves. A `fill-mode: both` animation keeps its last keyframe's
  `transform` and *replaces* the inline one, so a keyframe like `translateY(0) scale(1)`
  silently shifts the node by half its size — it stops sitting on the line that connects it
  (this was a real bug in `roadmap-node-in`). `src/index.css.test.ts` guards the three
  keyframes that apply to centred nodes.
- **Popovers inside the pinned panels must be portalled.** The path/bubble quick-look panels are
  `sticky` + `overflow-y-auto`, which clips an absolutely-positioned dropdown and traps a
  `fixed` modal in a z-20 stacking context *under* the sidebar. `PathMenu`'s list renders in a
  portal with `position: fixed` (flipping upward near the window bottom), and `Modal` /
  `ConfirmDialog` portal to `<body>`.
- **`StreakLeaderboardChart` uses plain CSS bars, not a Recharts `BarChart`.** A
  `layout="vertical"` Recharts bar chart with two ungrouped number series computed a
  wildly wrong value-axis scale in this setup — bars rendered a fraction of a pixel
  wide regardless of an explicit `domain`. Rather than fight the library, it was
  rewritten as plain divs with `width: X%`, matching the pattern this app's own
  progress bars (`NodeDetails`, `ListView`, `HabitStatCard`) already use
  reliably. If you see a similar "Recharts renders nothing/wrong-scale" symptom
  elsewhere, suspect the same `layout="vertical"` + multi-series combination before
  assuming your data is wrong.
- **Chart legends are custom (`HabitLegend.tsx`), not Recharts' `<Legend>`.** With 6-7
  habit names, the built-in legend wraps into many rows and eats into the chart's fixed
  height budget, squeezing the actual plot area down to almost nothing in anything
  narrower than a full-width panel. A plain flex-wrap row rendered *outside* the
  `ResponsiveContainer` sidesteps this entirely.
- **`Line`/`Bar` animations are disabled (`isAnimationActive={false}`)** on the
  remaining two Recharts charts (weekly completion, day-of-week) — a data dashboard
  should read correctly the instant it renders, not after a fade-in completes.

See root `/Users/vpolianskyi/Projects/claude/CLAUDE.md` for this app's cross-app
`postMessage` role (sends `orbit:theme`/`orbit:route`/`orbit:navigate`/`summary`,
receives `orbit:theme`) and the hub-side integration details.

## Accounts: separate per person

Each person has their own document in `sync-server` (`goals/<person>`, keys `goals-roadmap`
and `goals-habits`; attached files next to it on the server). Nobody can open the other's: the server
answers 403. A new document starts from `GOALS_EMPTY_DOC` (no habits), because the habit
store's built-in default is the owner's legacy history (`data/legacyHabitsSeed.ts`).
`HABIT_STORE_VERSION` lives in `store/habitStoreVersion.ts` so `appSync.ts` can use it
without loading the store before the boot. Tests: `src/sync/goalsAccounts.test.ts`.

## Language (i18n)

English and Brazilian Portuguese; see the suite CLAUDE.md § Language for the shared parts (`src/i18n/lang.ts`, `LangSwitch`, the hard-coded-text test).

- Text lives in `src/i18n/dict/*.ts` (`defineDict(en, pt)`), one file per area (`roadmap`, `habits`, `layout`, `shared`, `utils`, `backup`, `pages`), registered in `DICT_PARTS` in `src/i18n/index.ts`. Add a key in both languages and call `t('key', {vars})` at render time (`_one`/`_other` for counts).
- `main.tsx` calls `initLang({ source: 'orbit-goals', … })` and renders `LangRoot` (re-mounts the tree per language). The EN | PT switch is in the sidebar and the phone bar.
- Stored values (statuses, importance) stay as they are and are labelled on screen (`utils/importance.ts`, `roadmap.status.*`). Goal, habit and path names are user data and never translated. Dates use `dfLocale()` (`utils/dateLocale.ts`) for date-fns.
