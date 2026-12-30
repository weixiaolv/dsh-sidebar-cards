# dsh-sidebar-cards

**English** · [简体中文](README.zh.md)

Turns the DeepSeek Harness left sidebar into cards: workspace and session management,
plugin management, and project file management — all in one column.

![The app window with the card sidebar on the left: a Workspaces card with categories, gold favorite stars, sessions with last-activity times and status dots, a Plugins card and a Files card listing the project tree](assets/preview.png)

## New

- **Favorites** — click the star beside a workspace name to favorite it (gold when
  starred). The star button in the Workspaces card header switches to *favorites only*,
  hiding everything that is not starred; creating a workspace while filtering turns the
  filter off and opens the new project.
- **Last-activity time** — session rows now show how long ago a session last changed
  (`5 min`, `3 h`, `23 d`) instead of a session count.
- **Keyboard navigation** — in the Files card, ↑/↓ move between rows, → expands a folder
  or enters it, ← closes it or goes to the parent folder, and Enter opens the preview.
- **Usage card (optional, off by default)** — switch it on in Workspaces → view options →
  *Cards*. Pick 1 / 3 / 7 / 30 calendar days (today included) and see token totals plus an estimated cost (DeepSeek Flash
  list price, peak full price / off-peak half price) for all projects, this project, this
  session, and this session's last exchange. Hover tooltips show how many top-level
  sessions contributed in the range; the all-projects row also shows the project count.
  Session counts are top-level only; token and cost totals include subagent sessions.
  History inherited by forks is excluded. Currency follows the card language: Chinese shows
  ¥; other languages show $ converted from the CNY estimate at the live USD/CNY rate
  (open.er-api.com, cached 12 h; falls back to 7.2 when unavailable).
  The **All history** chip next to the day chips asks for confirmation first, because
  scanning every session log from the beginning can take a long time.
- **Optional cards & card groups** — the Plugins and Project files cards can be turned off
  from the same *Cards* section (both default on). Drag a card's grip (or a tab) onto
  another card's **header** to put them in one shared tab group; drop it on a tab to place
  it before or after that tab. Drop it on a card **body** (anywhere below the header)
  instead to split the dragged card out into its own card right after the target group;
  a standalone card moved that way is simply repositioned. Any arrangement works, for
  example all four cards in one group, or Workspaces alone with the other three in
  another group. While dragging, the header you are over is highlighted. When cards merge,
  the group keeps the receiving group's height: switching tabs does not resize it, and
  content that no longer fits scrolls inside the card. Groups, heights and the active tab
  are remembered.

## Install

```sh
# from GitHub
dsh plugin --profile web add github:weixiaolv/dsh-sidebar-cards

# or from npm
dsh plugin --profile web add dsh-sidebar-cards
```

Then add the bundle to the profile's `dsh.profile.bundles` list (or enable it on the
Plugins page) and restart `dsh web`. Requires DSH `0.2.2-rc.5` or newer: that release moved the sidebar into a
scrolling area, which this layout follows.

## What you get

- **Workspaces** — your projects in categories you create, with the session actions you
  expect: rename, pin, fork, archive, and a native context menu on every row. Sessions
  show when they last changed, categories show how many workspaces they hold, and
  *Move to category* is a searchable picker that can create the category for you.
  The star beside a workspace name marks it as a favorite (gold when starred); the
  star button in the Workspaces header shows only favorites, so the rest stay out
  of the way.
- **Plugins** — every panel and shortcut entry in one place, grouped however you like,
  hidden when you do not need them.
- **Files** — the current project's tree, one level at a time, with preview following,
  arrow-key navigation (↑/↓ select, → opens or enters a folder, ← closes a folder and
  then goes to its parent), and copy/open actions.
- **Usage** — an optional fourth card with token usage and an estimated cost (all projects,
  this project, this session, last exchange) over a 1/3/7/30-day window. Tooltips include
  the contributing top-level session count, plus the project count for all projects. Token
  and cost totals include subagent sessions; inherited fork history is excluded. Currency
  follows the card language (Chinese → ¥; other languages → $ at the live USD/CNY rate,
  cached for 12 h). An **All history** chip shows everything from the earliest record;
  it asks for confirmation before the full scan. Cards in a tab group stay mounted, so
  switching tabs does not refetch the Usage data or reset a card's internal state; use
  the reload button to refresh on demand.
- **One switch** at the bottom right flips between these cards and the shipped sidebar at
  any time. Everything is reversible: the brand row, the new-session button and the settings
  entry stay native, and switching back leaves no trace.
- **Resizable cards** — drag the divider between two cards to give one more room; a
  double click hands the height back to the layout. Sizes are remembered.
- **Collapses with the sidebar** — when you fold the sidebar into its icon rail, this
  plugin leaves one icon behind; clicking it brings the cards back.
- Follows your DSH theme — light and dark need no separate configuration.

## Capabilities

| Card | What it does |
| --- | --- |
| Workspaces | Create / rename / delete / collapse categories; drag workspaces between them or use *Move to category* (a combobox that filters existing categories and creates a new one from the typed name); rename, delete, start a session in one; star a workspace with the star beside its name (gold when starred), or toggle favorites-only from the star in the card header or the view options; open, rename, pin, fork or archive sessions (archiving a running session asks first), copy the session id; session rows show their last activity (just now / N min / N h / N d / N mo / N y); five sessions per workspace by default, with "show more" adding ten at a time; blank sessions behave like the shipped browser (only the one being viewed is listed); the open session and the workspace that holds it are marked |
| Workspaces, view options | Three-way archived filter; sort workspaces by name or by their latest session, each in either direction (re-picking the active mode flips it); expand or collapse everything |
| Search | Matches a workspace's name and folder name (never the whole path, whose shared prefix would match everything) and keeps a workspace when one of its sessions matches by title; an "expand all hits" switch unfolds the results without changing your saved fold state |
| Language | Every label ships in nine languages: English, Simplified and Traditional Chinese, Japanese, French, German, Spanish, Portuguese and Russian. The default follows the browser — zh-CN/SG to Simplified, zh-TW/HK/MO to Traditional, ja/fr/de/es/pt/ru to their own, anything else to English. In the Workspaces card's view options a Language row shows the language in force and opens a menu beside it holding “follow browser” and the nine languages |
| Plugins | Collects every panel and shortcut entry; your own groups, drag to regroup, hide / restore, click to open; its menu also opens the plugin list and starts a Creator session with a sidebar-plugin draft; collapsed by default |
| Files | The current project's tree, root taken from the session you are looking at. Folders load on demand and sort before files, each file with a type-coloured icon. A click selects a file and opens its preview; ⌘/Ctrl-click toggles and Shift-click extends the selection. Keyboard: ↑/↓ move the cursor over every visible row (folders and files), → expands a closed folder or enters an open one, ← closes an open folder (press again to go to its parent), Enter opens the file. The tree follows the file being previewed — highlighted row, closed folders opening — and the options menu turns that following off. The tree refreshes on its own while the card is open — a file removed in Finder disappears without folding anything you had open. Right-click (or the row's ⋯) offers rename, delete and copy path for any file or folder, opens a file in the system's default application, and makes a new file or folder inside any folder (it opens straight in rename); delete moves the entry to the system trash (Trash on macOS, Recycle Bin on Windows), never unlinks it. The header copies the selected paths; the options menu offers reveal in Finder / File Explorer, open with the system default (labelled with the application's own name and icon when the system reports them), copy file paths or the project path, and expand / collapse all |
| Usage (optional) | Off by default; enable it from Workspaces → view options → Cards. Range chips 1 / 3 / 7 / 30 days; shows tokens and an estimated cost for all projects, this project, this session and this session's last exchange. |

## Settings

Everything you change — categories, groups, fold state, sorting, language — is saved in
`~/.dsh/sidebar-cards/state.json` and comes back on every start, in any browser. Deleting
that file restores the defaults.

## Known limitations

- Collapsing the native rows relies on the shell's own style hooks. If a DSH upgrade
  renames them, those native rows simply reappear; nothing breaks.
- Overlaps some sidebar tools; when they conflict, keep only one of them.
