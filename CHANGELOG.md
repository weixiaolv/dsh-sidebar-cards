# Changelog

All notable changes to this plugin. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.9.13] — 2026-12-31

### Fixed

- Style injection refreshes the existing `<style id="dsh-sidebar-cards/styles">` when a
  client bundle is hot-reloaded: if its text differs from the current CSS, the text is
  replaced instead of returning early. Hot-updating in the running desktop app from an
  older version to a version that adds new CSS classes (such as the 0.9.11/0.9.12 grouped
  card tab buttons and collapse caret) now applies the new rules immediately instead of
  leaving those buttons with the shell's bordered `<button>` style until the app restarts.

## [0.9.12] — 2026-12-31

### Added

- The receiving card header is highlighted while dragging a card over it (only when
  the target is another tab group), making the merge target obvious.

### Changed

- Header drops merge cards into a tab group; drops on a card **body** now split the
  dragged card out into its own card right after the target group (or move a standalone
  card there). The bottom dashed detach strip is gone.
- Merged groups keep a stable height based on the receiving group at merge time, stored
  as `cardGroups[].height`. Switching tabs no longer changes the group height; overflowing
  content scrolls inside the card. The vertical splitter resizes a merged group's height,
  and double-click resets both card pins and group heights.

### Fixed

- Tabs in a group stay mounted (hidden with `display:none` instead of being unmounted),
  so switching tabs no longer remounts the Usage card or refetches its data. Card-local
  state is preserved; hidden cards are skipped by the content-height measurement.
- Usage still refreshes on first mount, when days/session/project changes, or on explicit
  reload; Host cache hits are reused.

## [0.9.11] — 2026-12-31

### Added

- Card tab groups: drag a card's grip or tab onto another card to put them into one shared
  tab group. Any combination works (all four cards together, or Workspaces alone with the
  other three in one group). Tabs keep drag-and-drop between groups; dropping on a tab
  inserts before/after it, dropping on a card body appends, dropping on a sibling tab
  reorders inside the group, and dropping on the dashed strip at the bottom (shown while
  dragging from a multi-tab group) splits the dragged card out into its own card. Groups
  and each group's active tab persist in `cardGroups`; `cardOrder` is now the flattened
  compatibility view. The Host whitelist accepts `cardGroups`.
- A group containing Workspaces stays the flexible block (whichever tab is active); a tab
  header carries the collapse caret, the tab list and the active card's action buttons.
  Card-local state in an inactive tab is dropped on switch (the card unmounts).
- The Workspaces card's `data-card` attribute is now `workspaces` (was `workspace`), so
  card targeting, splitting and drop lookups are consistent.

### Changed

- Card drag now merges into the target card's group instead of reordering by the drop's
  vertical position; use tabs/split to arrange groups. `card.drag` and the new
  `card.detachZone` labels are translated in all nine locales.

## [0.9.10] — 2026-12-30

### Changed

- Removed the truncated price footnote from the Usage card (`usage.priceNote`). The USD
  exchange-rate footnote remains only when the card is showing dollars.
- Added an **All history** chip after the 1/3/7/30-day chips. It first opens a confirmation
  dialog warning that scanning every session log from the beginning can take a long time;
  confirming requests `days: 0` and shows totals from the earliest recorded usage to now.
  Choosing a day chip leaves all-history mode; the choice is not persisted across reloads.
- `usage-cache.json` is now version 4 and keeps all hourly buckets (the old 40-day prune is
  gone), so the all-history totals can be aggregated from the same cache. The first usage
  request after upgrading rebuilds the cache once.

## [0.9.9] — 2026-12-30

### Added

- Currency follows the Usage card language: Chinese (zh-Hans / zh-Hant) shows ¥; the
  other languages show $ converted from the CNY estimate at a live USD/CNY rate.
- The Host fetches `rates.CNY` from `open.er-api.com` (4 s timeout) and caches it in
  `~/.dsh/sidebar-cards/usage-fx.json` for 12 hours. If the fetch fails the last cached
  rate stays in use, and with no cache at all the fallback is 7.2 CNY per USD. The USD
  footnote shows the rate actually used, or says the default rate is in use. This avoids
  dsh-context's fixed 0.15 mapping; prices remain DeepSeek Flash's official CNY list
  prices, with USD only a display conversion.

## [0.9.8] — 2026-12-30

### Changed

- Cost formatting keeps the cents for amounts of 1 yuan or more (`¥154.32`) while
  small amounts (below ¥1, such as a single exchange) keep four decimals
  (`¥0.2568`, `¥0.0050`); zero stays `¥0`. This restores the useful precision for
  the "last exchange" row after 0.9.7 rounded it to cents.

## [0.9.7] — 2026-12-30

### Changed

- Usage costs are always shown with two decimals (to the cent), e.g. 全部项目
  `¥154.32` instead of `¥154`. Values of 100 yuan or more no longer drop their cents,
  and tiny rows are rounded to the cent too (`¥0.26`, zero `¥0.00`).

## [0.9.6] — 2026-12-30

### Fixed

- Usage totals include **subagent sessions' own usage** again (their inherited seed
  prefix is still skipped). `本会话` now sums the active session with all its descendant
  subagents via the header `parentSession` chain, the same "family" merge dsh-context
  does. This closes the remaining gap against dsh-context: on this machine its 7-day
  totals were 3.8B tokens / ¥154.17, while our 3.73B / ¥146.72 had left out 58.2M tokens
  / ¥7.45 of subagent usage. Session and project counts still count top-level sessions
  only (11 sessions), matching dsh-context's 全部会话 count.
- Cache version 3 stores each session's parentSession so the active session's family can
  be assembled. Tooltip scope text, README and spec now state that subagent usage is
  included.

## [0.9.5] — 2026-12-29

### Added

- Usage-row tooltips show how many top-level sessions contributed usage in the selected
  range; the 全部项目 row also shows the number of projects. Counts respect the time
  window, subagent, fork-inheritance and scope rules, and two labels (`usage.tipSessions`,
  `usage.tipProjects`) are translated in all nine locales.

### Changed

- The Usage time chips now select **calendar days** (Beijing time), not rolling
  24-hour windows. 1 day starts at today 00:00; 7 days covers today and the six
  previous calendar dates (and likewise for 3 and 30 days). The host compares
  the hour buckets against the day's 00:00 boundary, so the range starts exactly
  at midnight.

## [0.9.4] — 2026-12-28

### Changed

- The usage-row hover tooltip is now a structured mini table instead of a wrapped
  text block: 高峰 and 闲时 each list uncached input, cache hit, cache write, output
  and subtotal with aligned **Tokens** and **Cost** columns, a divider between the two
  halves and a bold subtotal. It still opens after 0.8 s. Two new labels
  (`usage.tipTokens`, `usage.tipCost`) are translated in all nine locales.

## [0.9.3] — 2026-12-28

### Fixed

- Usage no longer double-counts **inherited fork history**. A seeded session's log begins
  with a copy of its parent's events; DSH marks their end with
  `session/end-seed { inherited: true }`. The scanner now skips usage up to that seq
  (it previously counted the parent's tokens again in every fork) and rebuilds a session's
  cache if a new inherited marker appears.
- The Usage card now counts **top-level sessions only**: subagent session logs are recorded
  but excluded from 全部项目 / 本项目, matching the sessions the workspace sidebar lists.
  On this machine the 7-day estimate went from ≈¥388 to ≈¥204, aligning with dsh-context
  (≈¥204.83 for its 12 top-level sessions).

## [0.9.2] — 2026-12-28

### Added

- Hovering a usage row for 0.8 s opens a detailed tooltip: peak and off-peak each list
  uncached input, cache hit, cache write, output and subtotal tokens and cost.

## [0.9.1] — 2026-12-28

### Changed

- The Usage card now computes from the durable session logs on the Host and keeps an
  incremental cache at `~/.dsh/sidebar-cards/usage-cache.json` (per session: size, mtime,
  lastSeq, hourly buckets, current turn). Only changed files are read, and only events
  newer than the last seq are added. The first scan shows progress (计算中… done/total);
  later queries hit the cache (~10 ms instead of ~6 s).
- Cost separates DeepSeek Flash **peak** and **off-peak** prices: each
  `assistant/message` usage is classified by its own timestamp in Beijing time (Mon–Fri
  09–12 / 14–18 peak, everything else half price). The time window is a real rolling
  N-day window (hour buckets); "this project" matches the workspace cwd, subagents included.
- Usage rows carry a tooltip with the 高峰/闲时 cost split; a reload button (and clicking the
  active day chip again) refreshes the scan.

## [0.9.0] — 2026-12-28

### Added

- **Usage card (optional)** — enable it from Workspaces → view options → Cards. A 1 / 3 / 7 /
  30-day range shows token usage and an estimated cost (DeepSeek Flash list price) for all
  projects, the current project, the current session, and the current session's last turn.
- **Optional cards** — Plugins and Files can be switched off from the same Cards section
  (both on by default); Usage is off by default.
- **Card reordering** — drag the grip at the left of a card header onto another card to move
  it before or after that card; the order persists (`cardOrder`).

### Changed

- Layout sizing is order-agnostic: the Workspaces card still flex-fills and absorbs height,
  any other visible card can be resized via the splitter below it.
- State adds `cardOrder`, `cardsShow`, `usageDays`, `usageCollapsed` and a fourth pin slot.

## [0.8.6] — 2026-12-28

### Documentation

- Both READMEs open with a **New** section: favorites (star beside the name, favorites-only
  from the card header), last-activity times on session rows, keyboard navigation.
- Preview image refreshed for the current sidebar: two workspaces with gold favorite stars,
  session rows with relative times (no counts), category counts beside their labels.

## [0.8.5] — 2026-12-28

### Fixed

- Opening a file preview showed "read failed: path must be an absolute path":
  DSH 0.4.0 changed `dsh-resource://file/session/<sessionId>/<path>` to carry an
  **absolute** path (previously workspace-relative). The Files card now builds the
  address from the absolute path; the preview follower already normalises it back
  to a relative path.

## [0.8.4] — 2026-12-28

### Fixed

- Peer dependency range now covers DSH 0.4.0 (`>=0.2.2-rc.5 <0.5.0-0`). The
  0.8.3 metadata still stopped at `<0.4.0-0`, which makes the plugin manager
  treat the package as incompatible with the running 0.4.0 DSH.

## [0.8.3] — 2026-12-28

### Fixed

- DSH 0.4.0 moved `workspaceFiles.list` / `changes` to a `WorkspaceLocation`
  object argument: "read folder failed — wire field location failed boundary
  validation". The Files card now calls
  `list(sessionId, { path }, signal)` and `changes(sessionId, { path }, signal)`,
  with a retry using the old string shape when an older build refuses it.

## [0.8.2] — 2026-12-27

### Fixed

- Creating a workspace while "Favorites only" is on no longer loses it: the filter
  turns off automatically, and the new workspace is opened right away
  (`uiWorkspace.openWorkspace`; falls back to `startSession` on older builds).

## [0.8.1] — 2026-12-27

### Fixed

- Enter / Space in the files tree are left to the focused row button: arrow keys
  move DOM focus with the cursor, so plain button activation opens the right file
  (or toggles the right folder) even after tabbing. Intercepting them could act
  on a cursor row that no longer matched the focus.

## [0.8.0] — 2026-12-27

### Added

- Keyboard navigation in the project files tree:
  - ↑/↓ move the cursor over every visible row (folders and files) and select it;
  - → expands a closed folder, or steps into an open folder's first child;
  - ← closes an open folder, or jumps to its parent (pressing ← again after closing);
  - Enter / Space opens the file or toggles the folder;
  - the cursor row is highlighted, scrolled into view and focused; rename inputs and
    modified key combinations are left alone.

## [0.7.11] — 2026-12-26

### Changed

- npm release metadata: peer range now covers DSH 0.3.0 (`>=0.2.2-rc.5 <0.4.0-0`),
  `engines.dsh` is `>=0.2.2-rc.5`, and `publishConfig.registry` pins the official
  npm registry (the local npmrc uses a mirror).

## [0.7.10] — 2026-12-26

### Fixed

- `desktopFiles.open` wire validation rejected `action: "open"`: the schema only
  knows `action: "reveal"`, and an omitted action means "open with the system
  default". Default-open calls now send just `{path}` (and
  `{path, application}` for "open with…"), matching the shipped client.

## [0.7.9] — 2026-12-26

### Fixed

- `remote.desktopFiles` is a Cordis service and cannot be read from a context
  that did not declare it: the Files card showed `Card failed: cannot get
  property "remote.desktopFiles" without inject`. It is now reached through an
  optional `ctx.inject(['remote.desktopFiles'], …)` child context, so builds
  with the service get it and 0.2.2 builds simply keep the old fallback.

## [0.7.8] — 2026-12-26

### Fixed

- DSH 0.3.0 removed `remote.session.openWorkspacePath` and
  `remote.session.workspacePathApplications`, so "Open with the default
  application" reported "No project folder" and the open-with list disappeared.
  The Files card now uses the new `remote.desktopFiles` service
  (`applications({path})`, `open({path, action})`, with a handler's id for
  "open with…") and keeps the old session calls as a fallback for 0.2.2 builds.

## [0.7.7] — 2026-12-26

### Fixed

- `revealPath` / preview following could be handed an absolute path (a preview
  address carries one) and concatenated it under the workspace root
  (`<root>//Users/…`, ENOENT). Paths coming from a preview address or the
  selection are now normalised to workspace-relative before use.

## [0.7.6] — 2026-12-26

### Fixed

- "Reveal in Finder" returned 404 because the open-in-app route only accepts a
  directory and a selected file was sent. Revealing now goes through a new Host
  method `revealPath`: macOS `open -R` (selects the item in Finder), Windows
  `explorer /select,<path>`, Linux opens the containing folder.

## [0.7.5] — 2026-12-26

### Fixed

- Reveal in Finder / Explorer failed with HTTP 404: the open-in-app requests were
  relative (`open-in-app/apps`) and resolved against a nested page URL. They now
  use the absolute `/open-in-app/…` paths, matching the shipped client.
- A failed file action (open, reveal, rename…) no longer empties the Files card:
  the error is shown as a dismissible banner above the tree.

## [0.7.4] — 2026-12-20

### Added

- A star button in the Workspaces card header toggles "Favorites only" without
  opening the view options menu. Gold when active, outline when off; the same
  switch stays in the options menu.

## [0.7.3] — 2026-12-20

### Fixed

- The favorite star is vertically centred against the workspace name (the label is
  a flex row now, with the text itself keeping the ellipsis).

## [0.7.2] — 2026-12-20

### Fixed

- The favorite star is one control again: a gold filled star next to the name
  (click it to unfavorite), and an outline star that appears on hover for a row
  that is not a favorite (click to favorite). The duplicate ★ plus outline ☆
  on hover is gone.

## [0.7.1] — 2026-12-20

### Added

- **Favorites**: star any workspace from its context menu or the hover actions; a
  ★ marks it in the list.
- Workspaces view options gain **Favorites only**: hides every workspace that is
  not starred, drops categories left empty, and shows a hint when nothing is
  starred yet. Works together with search, sorting and the archived filter.

## [0.7.0] — 2026-11-21

Requires **DSH 0.2.2-rc.5** or newer: that release moved the sidebar into a
scrolling grid (`scrollRegion > scrollArea`), which changes how the column may
size itself. The 0.6.0 layout relies on `height: 100%` and no longer works there.

### Added

- **Project files card** (new): the current project's tree, one level at a time.
  - Preview following: the previewed file is highlighted, its folders unfold, the
    row is scrolled into view and selected. Switchable via *Follow the preview*.
  - Inline rename (Enter commits, Escape cancels, blur commits).
  - Delete moves the entry to the **system trash** (macOS Trash, Windows Recycle
    Bin, Linux `gio trash`); the confirmation dialog accepts Escape and Enter.
  - New file / new folder inside any folder, created and then opened straight in
    the inline rename.
  - Open with the real application (Cursor, VS Code, Zed…): the editor is listed
    first, the OS default second; both show the application's own name and icon.
  - Copy the selected paths, one file's path, or the project path.
  - Auto refresh driven by the Host's file watch; folders that disappear are
    pruned, expanded folders stay open. A 3 s poll is kept as a fallback.
- **Resizable cards**: a divider between two cards, drag to resize, double click
  to return to automatic sizes. Sizes are versioned (`layoutVersion`) so heights
  saved under an older layout are ignored.
- **Collapsed sidebar rail**: the plugin shrinks to a single icon (its own
  artwork) that expands the sidebar again.
- **Workspaces**
  - Categories: create, rename, delete, collapse, drag a workspace onto one.
  - *Move to category* is a combobox: filter the list, or type a new name to
    create the category on the spot.
  - Sessions show their **last activity** (`刚刚 / N分钟 / N小时 / N天 / N个月 / N年`).
  - The workspace row no longer shows a session count; the category label shows
    how many workspaces it holds.

### Changed

- The column measures the innermost bounded wrapper (the sidebar's scroll area)
  and is given that height, capped by the viewport; the workspaces card takes the
  remainder with a zero flex basis, the other two size from their content.
- Search matches workspace **names and folder names**, not the full path — every
  project sharing a common prefix previously matched every query.
- Plugin card entry scanning stops once the plugin is disposed (no more
  `cannot get required service "slots" in inactive context`).

### Fixed

- Dialogs pass their picker options and combobox suggestions through to the
  component, so *Move to category* shows the list instead of an empty input.
- Escape now closes confirm-only dialogs (delete), Enter confirms them.
- A card that throws renders `Card failed: …` in place instead of emptying the
  whole column.
- Unreachable duplicate RPC branches removed from the Host half.

- Blank sessions are listed like the shipped browser: only the one the main view
  is showing; a fresh session disappears once you switch away.
- Search no longer matches the whole path, so a shared folder prefix cannot make
  every workspace match.

### Engineering

- `scripts/smoke.mjs` (`npm run smoke` / `node scripts/smoke.mjs`): loads the
  client bundle the way the module loader does, checks the slot registrations,
  renders every card with a stub React, verifies that all nine locale files carry
  the same keys as English, and exercises the pure UI rules (search matching,
  relative-time buckets, blank-session visibility, pin migration).
- Windows: *open with editor* uses the shell's registered `Edit` verb and falls
  back to the default handler.
- Folder listings are cached for 30 s, so a preview that expands a deep path a
  second time is instant.
- The collapsed rail and the native panel list are detected through the shell's
  `data-sidebar-*` attributes first, with class-name scans as the fallback.
- Requirements live in `sidebar-cards-dev/spec.md`; changes start there.

## [0.6.0] — 2026-11-15

- Card sidebar with Workspaces, Plugins and Files cards; resizable cards;
  nine UI languages shipped as `locale/ui/*.json`; bilingual README.

## [0.5.0] — 2026-11-13

- Nine UI languages, plugin discovery entries, drag-to-group plugins.

## [0.4.0] — 2026-11-11

- Traditional Chinese, Japanese and French.

## [0.3.0] — 2026-11-10

- Bilingual UI with a language switch.

## [0.2.0] — 2026-11-08

- Workspace sorting and session-aware search.

## [0.1.0] — 2026-11-05

- First release: card-style sidebar for DSH.
