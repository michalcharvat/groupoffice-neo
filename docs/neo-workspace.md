# neo workspaces (design, 2026-11-24)

Status: design agreed with the owner in chat, reviewed by Codex (2026-11-24). Phase 1 implemented
(2026-11-24, see "Phase 1: as built"); phases 2 and 3 open. **Model v2 (owner decision 2026-11-25,
implemented the same day, see "Model v2: workspaces as top-bar tabs")** replaces the dock as the whole main
area and the one-workspace-per-window binding; where it differs, it wins over the sections before it.

**Where it lives (owner decision 2026-11-24):** everything workspace-specific is the module
**`sf/workspaces`** in the sf-mono repository, branch `neo` since 2026-11-25 (`docs/neo-upstream-sync.md`, "sf and amd modules for neo"; `go/modules/sf/workspaces`: entity, JMAP, tables, tests and
its neo frontend in `views/neo`). Workspaces are **off by default**: without the module installed, or for a
user without access to it (standard module permissions, the module is shared with "Internal" on install),
the neo `MainView` is today's one card per module and loads no dock code. neo core only has a generic
extension point (ModuleRegistry `mainViewExtension`, `docs/neo-small-modules.md` "Main view extensions") and the generic pieces (top-bar drag source, per-window
storage, container queries). neo adds no database updates to core (`docs/neo-upstream-sync.md`).

## Goal

The main area of the neo webclient becomes a dock (neo.mjs 14 `Neo.dashboard.dock.Workspace`) instead of
one card per module. A user splits the screen into panels like the tool windows of IntelliJ IDEA, keeps
several named workspaces (for example "Mail": e-mail + calendar, "Documents": notes + files) and shows each
in its own browser window, for example one per monitor.

## Behaviour

- **One panel = today.** A module opened from the menu or launcher fills the area, as now. Nothing changes
  for a user who never drags.
- **Split by dragging.** Dragging a module tab of the top bar, or a panel header, shows the dock's drop
  indicators: a five-position cross on the hovered panel (left, right, top, bottom, centre = as a tab) plus
  chips for the four edges of the whole area, with a transient preview (`interaction/DropIndicators.mjs`,
  `Preview.mjs`). The top-bar buttons (`MainView` topbar) need a drag source of our own; the dock only
  drags its own tabs.
- **Maximize.** A panel can fill the whole area and Esc restores it (`plugin/Maximize.mjs`). Presentation
  only: it is not saved in the layout.
- **Close.** Default: closing the last tab of a panel removes the panel and its two-child split collapses,
  so the neighbour takes the space (`Operations.closeItem`; closing one of several tabs keeps the panel).
  Option "keep an empty area": only for the centre of an edge-zone topology. `LayoutAdapter`
  `enableDockCenterWell` projects an already-empty centre as a well; it does not keep an arbitrary split
  child on close. With the option, the workspace uses an edge-zone layout (side bands + centre) and opening
  or dropping a module fills the empty centre first.
- **Operations to expose** (panel header context menu + our own key bindings): split, tab, move, resize,
  maximize/restore, close, lock (`setItemLocked`), pin (`setItemPinned`), auto-hide at an edge
  (`setItemAutoHidden`; the rail reveals on click, on hover only with `autoHideRevealOnHover`), tear out to a
  native window and back (`window/TearOut.mjs`). `interaction/KeyboardCommands.mjs` only covers detach and
  cross-window transfer; the other keys are ours.
- **Undo/redo** for model changes only (every change is a pure reducer step over the dock document,
  `model/Operations.mjs`): keep a history of documents. Tear-out and cross-window transfers are not undone.

## Workspaces

- **Several named workspaces per user**, from the first phase. The first one ("Default") is created
  server side on the first `SfWorkspacesWorkspace/query` that finds none (one transaction, unique per user, so two
  windows opening at once create one). The default workspace id is a user property (`sfWorkspacesSettings.defaultWorkspaceId`);
  deleting the default makes the first remaining one the default, deleting the last one is refused.
- **One workspace per browser window** (phase 1; model v2 opens several workspace tabs per window). Each window runs its own `Viewport` / `MainView`
  (`apps/go/app.mjs` `onStart`), so every window has its own module views. The same module can be open in
  two windows, each with its own view (e-mail in window 1 and window 2 is fine). Within one window a module
  is in at most one panel (`MainView.openModules` is keyed by module name). A module twice in one window
  (two note books side by side) needs module views that can exist more than once: phase 3 or later.
- **Window binding** (phase 1; model v2 keeps the open workspace tabs instead). The window keeps its workspace id in `sessionStorage` (per window, survives a reload;
  through the main thread, like `State.mjs` reaches `localStorage`; `State.mjs` itself is origin-wide and
  can't be used for this). Precedence on start: `#ws/<id>` in the URL > the id in `sessionStorage` > the
  default workspace. A module deep link (`#notes/note/5`) opens in the window's workspace, in the focused
  panel (or as a new panel when the module isn't open). The router (`MainView` route handling) gets a
  special first segment `ws`; Back moves between routes of the focused panel.
- **Continuous save** (debounced) of the current state; "Save" makes a checkpoint, "Revert to saved"
  restores it (see Saving below).
- **Management:** new, rename, duplicate, delete, set default, open in a new window, from the launcher (a
  row of workspaces above the module grid), a switcher in the top bar and `#ws/<id>`. Later: keyboard
  shortcuts (Ctrl+Alt+1…9), workspaces in global search, preference "after login open: last / a given
  workspace / a module".

## What is stored where

One authority per fact: the dock document already holds the item catalog, tab membership and the active
item, so those are not repeated elsewhere.

| Layer | Content | Where |
|---|---|---|
| Panels | the set of panels: stable panel id → module + route of that panel (`notes/note/5`, an e-mail folder) | server, `Workspace.panels`, shared by all profiles and devices |
| Layout | the dock document per profile: splits and their ratios, tab groups, active tab, edge zones, auto-hidden panels; items refer to panel ids | server, `Workspace.layouts[profile]` |
| This window | maximized panel, torn-out native windows, which workspace the window shows | browser only (`sessionStorage`) |

- Split sizes and edge extents are normalized ratios in the dock document, so one layout scales across
  resolutions of the same profile.
- The stored layout is the dock's raw document, schema `neo.dock.zone.v1` (`model/WorkspaceDocument.mjs`;
  not the `neo.dock.layout.v1` saved-layout wrapper of `model/Persistence.mjs`). Capture it with
  `Workspace.getPerspectiveDocument()`, which folds torn-out panels back into their home, so a tear-out
  never saves a missing panel.
- **Reconciling profiles.** Opening or closing a module changes `panels` and the layout of the current
  profile. Another profile's layout is reconciled when it is next shown: a panel it doesn't know is added
  as a tab of its first (or focused) tab group, an item whose panel is gone is removed, the split geometry
  stays.

### Screen profiles

- **Narrow** (`max-width: 576px`, the phone rule of `modules/ModulePanel.scss` / `MainView.scss`; 577px is
  already desktop): no workspace. Modules behave as today, one at a time. The dock is suspended, nothing is
  saved while narrow (the single-module state must not overwrite a layout). `#ws/<id>` on a narrow cold
  start shows the workspace's focused panel module (or its first panel) the narrow way. When the window
  shrinks, the focused panel's module stays visible; widening again restores the workspace from the
  server state, plus the module the user switched to as the focused panel.
  The width decides, not the device type: a large tablet or a phone in landscape above the limit gets
  workspaces.
- **Medium** and **wide**, split at GO's `$breakpointMedium` = 1200px (`goui/style/_config.scss`; the
  breakpoints GO already uses, owner 2026-11-24): each has its own layout. Two columns can get tight on
  some widths above that; revisit after phase 1. A profile without a saved layout opens the workspace's
  panels as tabs in one group.

## Saving and conflicts

- **Write queue per window:** autosave, Save and Revert go through one queue bound to the workspace id and
  profile the change was made in (a switch of workspace or profile flushes or drops the pending debounce,
  never sends it to the new one). Revert cancels a pending debounce first and is committed as a new state.
- **Conditional writes:** every layout autosave (`SfWorkspacesWorkspace/set` from the save queue) carries `ifInState`; New, Rename and Delete in the switcher don't (JMAP, `EntityController` checks it when
  supplied). The client sends only the changed properties: `panels` and the one changed
  `layouts.<profile>` (patch syntax), not the whole object.
- **Conflict** (another window saved the same workspace in between): re-read, then
  - a change to another profile, or to `panels` only adding/removing different panels: merge and retry;
  - the same profile changed in both: last write wins for the layout, and the other window shows a notice
    and reloads the workspace (push via the existing SSE/state changes).
- **Checkpoint:** "Save" copies `panels` and `layouts` to `savedPanels` / `savedLayouts`. "Revert" restores
  both together, so a reverted layout never refers to a panel that is gone.

## Backend: entity `Workspace` (module sf/workspaces)

- `go\modules\sf\workspaces\model\Workspace` (JMAP name `SfWorkspacesWorkspace`, the sf convention) with
  its controller in the module, table `sf_workspaces_workspace` (`id`, `aclId`, `createdBy`, `name`, `icon`,
  `sortOrder`, `panels`, `layouts`, `savedPanels`, `savedLayouts` as JSON text, `modifiedAt`) in the module's
  `install/install.sql`. The default workspace is `User.sfWorkspacesSettings.defaultWorkspaceId`, a
  `UserSettings` property hung on the core User by the module (table `sf_workspaces_user_settings`), not a
  core column.
- **Personal only:** `AclOwnerEntity`, but on create the server sets `createdBy` to the authenticated
  user and a private ACL (owner manage, nobody else; the entity type's default ACL is not copied). Writable
  properties are an allowlist (`name`, `icon`, `sortOrder`, `panels`, `layouts`, `savedPanels`,
  `savedLayouts`); `createdBy`, `aclId` and ACL entries from the client are ignored or refused (workspaces are
  never shared). Administrators get manage access through the ACL like on every entity; the
  UI lists only the user's own workspaces.
- Controller: ACL-filtered queries (`applyAclToQuery()`), permission-checked loads, write/manage checks on
  update and destroy; custom methods (if any) with `@apiPermission`, read-only ones with `@apiReadOnly`.
- **Tests** besides `ControllerPermissionTest`: two ordinary users; user B can't query, get, update or
  destroy user A's workspace; forged `createdBy` / `aclId` / ACL on create and update don't take effect.
- **Validation on save** (PHP 8.2): byte limit of the whole entity incl. checkpoints (e.g. 256 KB), max
  panels (e.g. 30) and node depth; profile keys from a fixed list; layout `schema` = `neo.dock.zone.v1`;
  node ids unique, references resolve, no cycles, split fractions positive and summing to 1; every item
  refers to a panel id; panel modules must be modules the user has access to (re-checked when a route is
  restored on the client, too); dock `metadata` / `blueprint` reduced to the fields GO uses.
- Strings (`Workspace`, `Default`, menu items, notices) in `www/go/core/language/en.php`, client side
  through `t()`.

## Work besides the dock

- `ModulePanel` switches its layout on the viewport width (`@media` in
  `resources/scss/src/apps/go/MainThreeColumnPanel.scss`). In a panel it must follow the panel width:
  container queries (`container-type: inline-size` on the panel, `@container` rules). This touches every
  module that uses it and is the biggest part outside the dock itself. Done: wide (three columns), medium
  577–1200px of the module's width (center and east, the west a drawer, like GOUI's `.main-3-col .west`)
  and narrow (one card); the medium step was missing until 2026-11-25.
- Badges, module popout, global keyboard shortcuts and dialogs relate to the focused panel. The module
  popout (`MainView` placeholder card + `GO.view.PopupView`, `src/Popup.mjs`, shared App worker only) is
  replaced by the dock tear-out in phase 3; until then it pops out a panel's module the same way.
- The dock API is new in neo 14 and still moving. Wrap it in one GO class, `GO.sf.workspaces.Workspace`
  (`sf/workspaces/views/neo/Workspace.mjs`), so a neo upgrade touches one place; note it in
  `docs/neo-core-components.md` → "neo.mjs upgrades".

## Phases

1. **Base:** entity `Workspace` (table, JMAP, ACL, validation, tests); `GO.view.Workspace` over the dock as
   the main area of `MainView`; drag from the top bar, maximize, close; write queue with conditional saves
   per workspace and profile; window ↔ workspace binding, `#ws/<id>`, a switcher; container queries for
   `ModulePanel`; no workspace below the narrow limit.
2. **Management and windows:** open in a new window, Save/Revert checkpoints, launcher row of workspaces
   and Shift+click "open beside" (the launcher card leaves an event for it), keyboard shortcuts, the
   after-login preference, the empty-centre option, undo/redo.
3. **Advanced:** tear-out of single panels instead of the module popout, auto-hide at edges, lock,
   export/import as JSON, a module more than once in one window.

## Phase 1: as built (2026-11-24)

Where it lives:

Module `sf/workspaces` (sf-mono, paths below `go/modules/sf/workspaces/`):

| Part | File |
|---|---|
| Entity, validation, default workspace | `model/Workspace.php`, `model/WorkspaceLayout.php` (mirror of neo's document validator), `model/UserSettings.php` |
| JMAP | `controller/Workspace.php` (`SfWorkspacesWorkspace/*`); `User.sfWorkspacesSettings.defaultWorkspaceId` (read-only) |
| Tables | `install/install.sql` (`sf_workspaces_workspace`, `sf_workspaces_user_settings`) |
| Tests | `tests/WorkspaceTest.php` (+ `tests/ensure-default.php`, a child process for the concurrent first open; `tests/setup-database.php` creates the `GO_TEST_DB`, see the go:tests skill) |
| Registration | `views/neo/Index.mjs` (no app; `mainArea`, model v2: `mainViewExtension`) |
| Main area, profiles, switcher | `views/neo/MainArea.mjs` (`GO.workspaces.MainView`, a subclass of `GO.view.MainView`; removed in model v2) |
| Dock wrapper | `views/neo/Workspace.mjs` (`GO.sf.workspaces.Workspace`) |
| Write queue | `views/neo/SaveQueue.mjs` |
| Styles | `views/neo/style.css` |

neo core (groupoffice26-neo), generic:

| Part | File |
|---|---|
| Extension point (phase 1, replaced in model v2) | `src/ModuleRegistry.mjs`: a module's `mainArea: () => import(...)` resolves to a subclass of `GO.view.MainView`; `loadMainView()` picks the first one the user has access to, `apps/go/view/Viewport.mjs` builds it. `MainView` hooks: `initModulesArea()` (set up the area below the top bar), `start(current)` (boot), plus the module methods a subclass overrides (`onHashChange`, `openModule`, `quickAdd`, `popOutModule`, `moveModuleToWindow`, `dockModule`, `closeModules`, `removeModules`). The top bar, launcher (`getReference('launcher')`, its `openBeside` event), badges and popout stay in `MainView`. |
| Window binding | `views/neo/src/windowStorage.mjs` + main-thread addon `src/main/addon/WindowStorage.mjs` (`sessionStorage`) |
| Drag from the launcher | main-thread addon `src/main/addon/DockDrag.mjs` (native drag and drop of the launcher tiles; the top-bar module tabs no longer drag (2026-12-15): a click that moved a few pixels became a drag and the tab did not open, so their right click menu has "Add to workspace ▸" (`moduleTabMenuItems`) instead; custom DOM events `goDockDragStart` / `goDockDragEnd` / `goDockDrop` to the App worker); loaded by the main area that wants it |
| Container queries | `modules/ModulePanel.scss`, calendar and bookmarks follow their panel width |

How it works:

- A panel is a module view in a host container (`go-module-host`); the panel id is the dock item id
  (`p<time><random>`). MainView owns the hosts, the dock keeps them alive through `getPreservedItemIds()`
  and shows them through `resolvePane()`. One panel per module per workspace (phase 3 lifts that).
- The focused panel is the last one clicked (pane or its tab). The address follows it with
  `replaceRoute` (`<module>/<route>`); a route change inside a panel is saved as that panel's route.
- Window binding precedence: `#ws/<id>` > the window's `sessionStorage` (`go-workspace-id`) > the user's
  default. `#ws/<id>` loads the workspace, then the address moves on to its focused panel.
- Profile from a `ResizeObserver` on MainView: ≤ 576px narrow, < 1200px medium, otherwise wide. Narrow
  shows the panels as one tab group (CSS `go-workspace-narrow`), nothing is saved. Its tab strip switches
  between the panels: the top bar shows only the pressed tab when narrow, so it can't (the strip was hidden
  until 2026-11-25 and the other panels were unreachable on a phone); tabs that don't fit go to its "More
  tabs" menu, the dock actions (panel menu, maximize, close) are hidden (`style.css`), and the right click
  menu and "move out" (a tab dropped on the top bar) do nothing (`OpenWorkspace` checks the profile); widening reloads the workspace from the server plus the module the
  user switched to. When that module was not a panel of the workspace yet, it is saved as a new panel
  right after widening (the first save after the narrow time; before 2026-11-25 only with the next
  change, so a reload lost it).
- Saving: every committed dock change (and a panel's route) is queued; 1.5 s debounce per workspace and
  profile; `SfWorkspacesWorkspace/set` with `ifInState` and a patch of `panels` plus `layouts/<profile>`. On
  `stateMismatch` the queue reads `Workspace/changes`: when this workspace didn't change it only moves on to
  the new state, otherwise it re-reads the workspace and applies only what this window changed against
  the copy it edited: panels it added, changed or closed (all other panels, their routes included, are
  the server's); the profile's layout only when this window changed it (then last write wins, items of
  panels gone are dropped; "changed" means a dock edit, not only a route). The same local edit is applied
  again to each fresh copy, and the type state is taken together with that copy. Up to 5 attempts; after a merge the window reloads the workspace to show
  the result. A save that fails otherwise (network) stays queued for the next flush.
- Another window's save arrives as a `SfWorkspacesWorkspace` state change: a window that shows the workspace reloads
  it when the panels or its own profile's layout changed (with the notice "This workspace was changed in
  another window."), otherwise it only takes the new base.
- Switcher (top bar, icon `dashboard`, hidden when narrow): the workspaces, New (name prompt), Rename,
  Delete (confirm; the last one can't be deleted, the server moves the default to the next one).

Deviations from the design above:

- Workspaces are a module, off by default (owner decision 2026-11-24, see the status above); the first
  version put them in core with a core database update, which breaks upstream merges.
- The module's strings are in its own `language/en.php` (and `cs.php`); the client uses
  `t(key, 'sf', 'workspaces')`.
- `ifInState` is compared with the global `SfWorkspacesWorkspace` state (JMAP has no per-entity state), so any save
  of another workspace of the user is a mismatch too; `SfWorkspacesWorkspace/changes` tells the two apart (above).
- Access is the owner's (and an administrator's) whatever the ACL holds (`internalGetPermissionLevel()`,
  `applyAclToQuery()`, `getChanges()`): a default grant of the entity type applied to all ACLs must not share a
  workspace, nor report its changes to another user.
- A bookmark opened as a module (`bookmarks-<id>`, bookmarks `views/neo/Index.mjs`) is a panel; the server
  checks access to the bookmarks module, the client opens only bookmarks the user can see.
- A malformed `panels` / `layouts` value (not an object) is a validation error of that record.
- `sfWorkspacesSettings.defaultWorkspaceId` is read-only for the client and shown only to its user and
  administrators. Its foreign key sets it to null when the workspace is deleted (the server moves the
  default to the next one first; a missing default falls back to the first workspace). Choosing a default
  in the UI is phase 2.
- The server validates only a profile layout that changed against the panels; a stale reference in
  another profile is reconciled by the client when that profile is shown ("Reconciling profiles").
  Module access is checked for new or changed panels only, and the client drops panels of modules the
  user can no longer open.
- PHP turns `{}` into `[]` on the JSON round trip; the client normalizes the document
  (`normalizeDocument()`).
- The maximized panel is not kept in `sessionStorage`: a reload restores the layout, not the maximize.
  The layout is captured with `getDocument()`, a copy of `getPerspectiveDocument()`.
- The dock's maximize button shows when the pointer is over the group header (neo's contextual actions);
  Esc restores.
- Known neo warning: "Neo.tab.header.Button: 'cls' / 'maxWidth' was set after destroy()" can show once when
  a profile change reloads the workspace (the tab Overflow plugin measures buttons the reconciler just
  replaced; neo ignores the write). Not an error; check again after a neo.mjs upgrade.
- The launcher's Shift+click "open beside" is left for phase 2 (the event is reachable from the main area
  through `getReference('launcher')`).
- Limits confirmed: 256 KB for `panels` + `layouts` + saved copies, 30 panels, 200 nodes, depth 16,
  route 1024 characters, item title 190.

### Fixes after the first browser check (2026-11-25)

- Focusing a panel replaces the address with the panel's route only while the window's hash is still the
  one the App worker last handled (`replaceRoute(windowId, value, {ifHash})`, `src/history.mjs`): the
  click that focused the panel may set the module's own route (a grid row), and that route wins.
- Tab groups, splits and tab bodies of the dock get `min-height: 0` / `min-width: 0` (module
  `style.css`): a group that is no split child kept `min-height: auto` and grew to its module's content.
- A native drag (a launcher tile, a top-bar tab before 2026-12-15) sends no mouseleave: the window's shared tooltip is hidden when the drag
  starts and ends (`hideTooltip()`, `src/tooltip.mjs`). A click on a dock header action hides it too, so a
  toggle (maximize ⇄ restore) shows its new text on the next hover; the actions use the core translations
  (`dockActionTooltips`).
- Header buttons are a pill (`border-radius: 999px`), round for an icon; the switcher and the other header
  buttons have `flex: 'none'` (the toolbar sets `flex` inline, CSS can't override it), the module tabs
  shrink and cut their titles with an ellipsis; below 1200px only the active tab shows its close icon.
- Not fixed here: a module deep link with an empty route (`#notes`) keeps the selection the panel's stored
  route made, so the address and the selected row can differ until the next click (module routing).
- Planned as its own card (owner, 2026-11-25): workspaces as their own tabs in the top bar next to the
  standalone module tabs, instead of the dock being the whole main area. Done: "Model v2" below.

## Model v2: workspaces as top-bar tabs (owner decision and implementation, 2026-11-25)

Why: with the dock as the whole main area, the open module tabs vanished when a workspace opened and a
launcher click landed in a dock tab. Now workspaces are tabs next to the module tabs.

Behaviour:

- The top bar keeps its module tabs exactly as without workspaces, plus a tab per open workspace (after the
  main menu button, then the "+"). The default workspace is called "Workspace" (translated; also a default
  still named "Default"/its translation is shown so), the others by their name, each with its icon
  (`fa fa-table-columns` when it has none). "+" lists the closed workspaces and "New workspace"; when
  narrow (where the core hides every tab that is not pressed) it lists all workspaces but the shown one. Right click on a workspace tab: Rename, Close, Delete (confirm; the last one can't
  be deleted).
- A workspace tab shows its dock; a module tab shows the module alone.
- A module view exists once per window: a standalone tab or a panel in one workspace. Opening a module
  (launcher, search, deep link, link, alert) that is live in a workspace activates that workspace and
  focuses its panel; a module that is a panel of the shown workspace (or of an open one) but live
  nowhere opens there. Otherwise it opens standalone. A panel whose module is live elsewhere in the
  window shows a placeholder: "{module} is open elsewhere in this window." with "Show here" (takes the
  view over; it leaves the other place).
- "Add to workspace" ▸ a workspace in the right click menu of a module's top-bar tab (the tabs don't drag since
  2026-12-15), or dragging a launcher tile onto a workspace (hover 600 ms activates it) or into the shown dock,
  adds it there; its top-bar tab disappears. Dragging a panel's dock tab onto the top bar, "Move out of the
  workspace" in the panel menu (the ⋮ header action or a right click on the panel's tab), makes it
  standalone again. The panel menu also has "Open in new window" (popout) and "Close".
  Moving out a panel with its module view routes once, itself (`moveOut()`; a placeholder just closes): `onPanelClose()` and the focus moving to the next
  panel (`onPanelActivate()`) leave the address alone meanwhile (`movingOut`), else their
  `replaceRoute()` could land after it and leave the workspace tab pressed. When the address is the
  panel's already, `moveOut()` calls `mainView.showModule()`: a `setRoute()` to the same hash fires no
  hashchange (fixed 2026-11-25).
- Several workspaces per window. `#ws/<id>` opens or activates a workspace tab (unknown id: reloads the
  list once, else "Not found"), then the address moves on to the focused panel. The window keeps
  `{open: [ids], active}` in `sessionStorage` (`go-workspaces`), so a reload restores the open tabs and the
  shown workspace. A window without stored state opens the default workspace's tab; a window bound by
  phase 1 (`go-workspace-id`) opens that workspace's tab once.
- Saving per workspace and screen profile, conflicts and the narrow behaviour stay. Narrow: a workspace tab
  shows its panels as tabs the narrow way and nothing is saved; leaving narrow reloads the open workspaces
  from the server (a panel route changed while narrow is not kept).

Where it lives:

| Part | File |
|---|---|
| Core extension point | `src/ModuleRegistry.mjs` (`mainViewExtension`, `loadMainViewExtensions()`), `apps/go/view/Viewport.mjs`, `apps/go/view/MainView.mjs` (hooks and API: `docs/neo-small-modules.md`, "Main view extensions") |
| Top-bar drag, drop on a tab | `src/main/addon/DockDrag.mjs` (`[data-go-dock-tab]`, `goDockDragHover`) |
| Extension (one per window) | module `views/neo/Extension.mjs` (`WorkspacesExtension`): the "+", tab context menu, routes `ws/<id>`, `showModule`, profile, `sessionStorage`, the shared `SaveQueue` |
| One open workspace tab | module `views/neo/OpenWorkspace.mjs`: its dock card and tab, load, layout per profile, panels and their module views (claimed from MainView), panel menu, move out, drop, popout, remote changes, badge (sum of its live modules) |
| Dock | module `views/neo/Workspace.mjs`: header action `go-panel-menu`, a panel dragged above the dock fires `panelDragOut` / `panelMoveOut` |

Notes and gotchas:

- `MainArea.mjs` and the `mainArea` hook are gone; MainView without an extension is the plain card per
  module and loads no dock code (a user without access, or the module disabled: only the module's
  `style.css` is requested, which Neo.php links for every installed module).
- Boot order: the extension's `start()` opens the stored tabs and loads the shown workspace first (it gets
  the module views it shares with another one), then MainView routes the address.
- Boot of a second window: the dock's first projection could stay pending in neo for good when it was set
  before or right at the dock's mount, so the load, `MainView.ready` and the window's routing never ended
  (about every third boot in headless Chromium; the stall point moved with timing, and logging hid it). Now
  `OpenWorkspace.dockMounted()` waits for the dock and its host to be mounted plus 100 ms, the first load
  skips clearing an empty dock, and the extension gets the `DockFlip` addon of the window first
  (`Neo.currentWorker.getAddon()`; `Neo.Main.importAddon({name: 'DockFlip'})` never resolved). 15 of 15
  boots after that. Diagnose such a stall with a state field read over CDP `Runtime.evaluate` in the
  shared worker, not with logs.
- The profile is measured on the main view; before it is mounted its rect is empty, so the window's
  `innerWidth` (`Neo.Main.getWindowData()`) counts until the ResizeObserver reports.
- The default workspace is created as "Workspace" (`go()->t("Workspace", "sf", "workspaces")`).
- Module tabs show only the modules open in the window (`docs/neo-small-modules.md`, "Module tabs"). A tab
  restored after a reload has no view until it is shown, so it counts as closed for `isFree()`: the first
  workspace that has the module and loads takes it and the tab goes, which keeps modules in a workspace off
  the top bar. A standalone tab with a live view keeps the old behaviour (the panel shows the placeholder).
- The dock's header actions show only while the group has the focus or the pointer; the right click on a
  panel tab is the stable way into the panel menu.
- Logout flushes the save queues of all windows of the worker first (`beforeLogout`; the session is
  theirs too), which fixes the open item "Logout destroys the main view after `client.logout()`" below.
- `SaveQueue` keeps `ifInState` per workspace (the state its copy was read or saved at): with several
  workspaces in a window, a newer state taken with one of them let a save of another skip the conflict
  check (Codex review 2026-11-25).
- Review fixes (Codex, 2026-11-25): a workspace whose first load failed loads again when shown and takes no
  drop meanwhile; a module dropped on an inactive workspace tab shows that workspace; a slow workspace open
  doesn't win over an address the window went to meanwhile; a remote change during a load is checked again
  after it; a delete saves a queued edit first instead of dropping it; MainView keeps the address before a
  classic link or an unknown hash, a hash that comes while the extensions start wins over the window's
  first hash, and a claimed standalone view leaves no open token (it read as "open elsewhere").
- Second Codex pass (2026-11-25): "loaded" means the whole load finished (`OpenWorkspace.loaded`), and a
  click on the tab of a failed one loads it again; a module shown in a workspace doesn't take the card
  back when the address moved on meanwhile; an unknown `#ws/<id>` doesn't replace a newer address; a
  quick resize back doesn't leave a dock in the wrong profile; leaving narrow also puts the saved route
  in the address; a push during the first load is checked after it; a closing window stays in the
  logout flush until its own flush ended; each boot load holds up the window's routing for at most
  20 s. Still open (from phase 1, below): `SaveQueue` has one pending slot, so a failed save of one
  workspace is lost when another workspace's edit is pending. The `WS/DockDrag` leak after logout is fixed too: tabs are draggable
  only while a drop target exists.

Browser check (2026-11-25, Playwright against a container with the module): neotest and neoadmin; 900,
1440, 1920 and 390 px; drag into the dock and onto a workspace tab, split, move out by menu and by drag,
new/rename/close/reopen/delete, two windows ("Show here" across windows), popout and back, reload restore,
without access and with the module disabled; no console errors. Harness notes: reloading the only page of
the shared worker comes back blank in headless Chromium, keep a second "anchor" page open; the App
worker's console is read over CDP (shared worker target); Playwright's `dragTo()` sends one dragover, the
dock needs a stepped mouse drag.

## Phase 2: as built (2026-11-25)

Phase 2 of "Phases" above, on model v2 (workspaces are top-bar tabs, several per window). The core keeps
only generic extension points (`docs/neo-small-modules.md`, "Main view extensions": hooks
`launcherItems`, `openBeside`, `searchResults`, `hotKeys`, `cardTitle`; `windowMenuItems()`,
`openWindow()`, `WS/HotKeys`); everything about workspaces is in the module.

Behaviour:

- **Windows.** Workspace tab menu: "Open in new window" (the tab moves to a new browser window of the same
  size; it closes here only when the browser opened the window, else "The browser blocked the new
  window.") and "Move to window N: <what it shows>" for every other window of the session (the tab closes
  here and opens there). A standalone module tab has "Move to window N" too (core), and so has a panel's
  menu (the panel leaves the workspace and the module opens in the other window). A window opened on
  `#ws/<id>` (new window, link) opens only that workspace. Closing a window opened by "Open in new
  window" brings its open workspaces back to the window that opened it (shown there), unless another
  window has them open (2026-11-25; before, they were only gone from both); a reload keeps them there.
  `Extension.returnToOpener()`: the App worker can't tell a closed window from a reloaded one (both
  leave with a "disconnect", a reload comes back under a new window id). So each window has a tag in
  its sessionStorage (`go-workspaces-window`, survives a reload) and the new window gets the opener's
  tag and a key (`go-workspaces-opener`, written into its sessionStorage by `WS/History`
  `openWindow({key, items})`). The opener's page keeps the window handle under the key;
  `isWindowClosed()` reads `window.closed` (checked a few times within 2.5 s, pagehide comes before
  `closed`); the handle goes first, since a duplicated browser tab shares the tag. When the opener
  reloaded since (no handle) or is reloading, the window counts as closed when no window with its tag
  is back within 8 s. Known limits of that fallback (Codex review 2026-11-25, left as they are): a
  reload of the new window slower than 8 s restores its tabs in both windows, and a reload whose tabs
  change and which is closed again within the 8 s brings back the tabs from before. A window closed
  while it starts returns the workspace it was opened for (`ws` in `go-workspaces-opener`).
- **Save / Revert.** "Save layout" copies the workspace's panels and layouts to `savedPanels` /
  `savedLayouts`; "Revert to saved layout" (disabled without a checkpoint) writes them back and reloads.
  Both go through the write queue (`SaveQueue.checkpoint()` / `revert()`, `exclusive()`: after the
  window's pending saves, with `ifInState` and up to 5 retries on a conflict), so another window's edit is
  never overwritten silently.
- **Undo / redo** of dock changes in this window (50 steps, per workspace): tab menu or Ctrl+Alt+Z, redo
  Ctrl+Alt+Shift+Z / Ctrl+Alt+Y. Focus changes are no steps. A load (another window's change, revert)
  clears the history. Undoing an added panel closes that module view; a snapshot's panel whose module is
  live elsewhere gets its placeholder. Multi-step edits (open beside, undo, redo) run after a running load
  and hold remote reloads until they end (`OpenWorkspace.editing()`); without that a Shift+click right
  after a close was overwritten by the close's own push about every other time.
- **Launcher.** A row above the module tiles: the workspaces (the shown one pressed) and "New workspace";
  in list mode they head the menu. Shift+click / Shift+Enter on a tile opens the module right of the
  focused panel of the shown workspace (else the one shown last, else the default one); into the empty
  centre when there is one. Narrow, or without the module: the tile opens as usual.
  A tile dragged onto a workspace of the row becomes a panel there (its tab opens and shows below, the
  launcher stays open for the next one); resting on it 600 ms shows that workspace and makes the
  launcher see-through (`go-drag-through`), so the drag goes on into its dock with the drop indicators,
  and the launcher closes when the drag ends. Not when narrow (the row items get no `onDrop`).
  Classic tiles can't be dragged. Each drag is its own object (`Extension.drag`, `AppLauncher.tileDrag`):
  a hover whose workspace finishes opening after the drag ended does nothing, and the launcher turns
  see-through only once the workspace shows (`showCard()` before the route), else a quick release
  landed in the workspace shown before. A drop waits for a tab that is still loading (`ws.editing()`),
  else a second quick drop onto a just opened workspace was lost.
- **Shortcuts.** Ctrl+Alt+1…9 show the workspace tabs in their order; undo/redo above. They match
  `KeyboardEvent.code`, so they work on every layout and macOS; AltGr never triggers them.
- **Search.** The header search lists workspaces whose name contains the text (entity "Workspace"),
  before the server results; a click opens the workspace.
- **After login** (My account → Workspaces, `User.sfWorkspacesSettings.startMode` / `startWorkspaceId`):
  "The workspaces open last" (default: the tabs and shown workspace of the window that changed them last
  in this browser, `localStorage` `go-workspaces-last-<userId>` via `src/State.mjs`), "A given workspace"
  (only that tab, shown), "The start module (Look & feel)" (the default workspace's tab, the start module
  shows). Logout clears the windows' stored tabs, so the next login applies the preference. Validation in
  `Module::onUserValidate()`: an unknown mode or another user's workspace is refused ("Invalid value");
  other users read null.
- **Empty centre** ("Keep an empty centre", per workspace, `keepCentre`): the dock projects an empty
  centre as a drop well (neo `enableDockCenterWell`), a drop at an edge makes a band around it
  (`Workspace.toBand()`, 25 %), and the first panel fills the centre. Existing layouts are not converted.
  Without the option an emptied edge zone is dropped (`dropEmptyZones()`).

Backend: `Workspace.keepCentre` (writable), `UserSettings.startMode` / `startWorkspaceId` (FK, `ON DELETE
SET NULL`), update `202611251200`; tests in `tests/WorkspaceTest.php` (start preference of the own
account, defaults hidden from other users, another user's workspace and an unknown mode refused,
keepCentre, checkpoint and revert with `ifInState`). The "another user's workspace" test fails with the
guard removed.

Gotchas:

- `window.open()` copies the opener's `sessionStorage`: the new window restored the old window's tabs.
  `WS/History.openWindow()` clears the copy (the new window is still `about:blank` of the same origin).
- The launcher closes without giving the focus back after Shift+click and after a row item, so the main
  menu button's tooltip is hidden by hand (`hideTooltip()`).
- After `openBeside` the address is set before the panel's own focus routes it, else the address stayed
  on a module closed later (`Extension.openBeside()` sets `routeModule` first).
- The neo theme has to be rebuilt (`npm run build-themes`) after the launcher SCSS change, or the row
  shows unstyled buttons.

Review fixes (Codex, 2026-11-25):

- Only the user (or an administrator) sets the start preference: a user manager may update other
  accounts through the core User controller (`Module::onUserValidate()`, test
  `testAnotherUserCantSetTheStartPreference`).
- A checkpoint or "Keep an empty centre" write doesn't move the window's base or `ifInState`: the next
  edit meets another window's unseen change as a conflict and merges it, instead of overwriting it.
- "Save layout" and "Revert" stop with "The layout could not be saved. Please try again." when a save
  before them failed (`SaveQueue.exclusive()`, type `unsaved`); revert saves a pending edit first
  instead of dropping it.
- Checkpoint layouts are trimmed to the saved panels (an unchanged profile may still name a closed
  panel, a new `savedLayouts` is validated); a saved empty workspace counts as a checkpoint
  (`hasCheckpoint()`: saved panels or saved layouts).
- A push updates the checkpoint marker and `keepCentre` of the other windows without a reload.
- An edit waits at most 10 s for a running load and is skipped when it still runs.
- Undo/redo bring a panel back with the route it had last (`lastRoutes`).
- "Move to window" of an inactive standalone module keeps its deep link (`openModules[name].route`).
- Logout also clears the phase 1 window key; the launcher unregisters its main-thread key
  registrations (field, tiles, row) on destroy.
- Second pass: a save the server refused also blocks Save/Revert (`SaveQueue.failed`, `isUnsaved()`);
  edits made while a revert runs are not saved (`OpenWorkspace.reverting`, the reload shows the
  checkpoint); "Move to window" of a panel stops when its removal wasn't saved and waits for the other
  window's copy to reload (`reloadNow()`); a checkpoint or keepCentre write still moves `ifInState` on
  when the window has seen the server copy (no needless merge, which would reload and clear undo);
  "Save layout" writes the layout too, so an untouched empty workspace gets a checkpoint; a push that
  comes while a save is pending is checked after it.

Browser check (2026-11-25, Playwright, container with the module): neotest and neoadmin; 900, 1440, 1920
and 390 px; launcher row and Shift+click, undo/redo, save/revert, search, Ctrl+Alt+1, new workspace from
the row, keep an empty centre (well, close all panels, refill), open in new window, move a module and a
workspace between windows, My account preference (saved, a new login opens the chosen workspace; module
and last modes), without access and with the module disabled (no row, Shift+click opens as usual, no
shortcuts); no console errors from this change.

## Phase 3: plan (owner, 2026-11-25)

Phase 3 is split in four parts, each with its own design and card, in this order: 1. auto-hide and lock,
2. export/import as JSON, 3. a module more than once in one window, 4. tear-out of single panels (after 3:
it moves a panel's own view to another window, so it needs the per-panel view identity of part 3).

### Part 1: auto-hide and lock (design)

Scenario: workspace with Address book left (a third) and E-mail right. ⋮ on Address book → "Auto-hide" →
"At the left edge": the panel leaves its split, a thin rail with its title stays at the left edge of the
workspace and E-mail takes the whole width. A click on the rail slides the panel out over E-mail (E-mail
keeps its size), a click elsewhere slides it back. The reveal pane's pin button keeps it open as a fixed
band at the left edge, not back in its old split place (owner, 2026-11-25). Lock: a locked panel can't be
dragged, closed, moved out or moved to another window, so a tuned layout isn't broken by accident; the
module in it stays fully usable.

What the dock already has: `setItemAutoHidden`, `setItemPinned`, `setItemLocked` (`model/Operations.mjs`),
the rail and its reveal pane with a pin button (`interaction/Rail.mjs`, `RevealOverlay.mjs`; the pin clears
`autoHidden` and keeps the band), lock refusing moves and closes. Reveal resolves our host through
`Workspace.resolvePane()` (`hosts[panelId]`), so the live module view shows in the reveal pane. The server
already accepts and validates `pinned`, `autoHidden`, `locked` per item and refuses `pinned` together with
`autoHidden` (`sf/workspaces/model/WorkspaceLayout.php`): **no backend change, no migration** (verified by
the Codex review, 2026-11-25). The limit: the dock auto-hides only an item owned by an edge band
(`WorkspaceDocument.findOwningEdge`); before this part, bands existed only with "Keep an empty centre",
ordinary layouts were splits in the root edge-zone's centre. An edge-zone root keeps its bands with keepCentre off
(`dropEmptyZones()` skips the root).

- **Profiles**: auto-hide and lock are edited and saved in the medium and wide profiles (each its own
  layout). The narrow profile (576 px and below) shows a transient tab group without layout saves
  (`OpenWorkspace.canChange()`), so the items are not offered there.
- **Panel menu** (⋮ or right click on the panel's tab), items added:
  - "Auto-hide" with a submenu "At the left edge / At the right edge / At the bottom edge" for a panel
    outside a band; a panel already in a band gets plain "Auto-hide" (it stays at its edge; disabled in a
    top band). No top edge: the workspace tab bar is there. A panel with `pinnable: false` can't be hidden.
  - "Lock" / "Unlock".
  - The ⋮ menu and its commands address the panel the tab group **shows**
    (`getActiveDockItemId(tabContainer)`), not the model's `activeItemId`: when the active tab of a band is
    railed, the dock shows the first remaining tab and the model's id would point at the hidden panel.
  - No "Pin" in our menu: a railed panel has no ⋮ (the reveal pane has the dock's own header); its pin
    button is the way back.
- **Lock** protects against this window's panel commands:
  - Close, Move out of the workspace, Move to window N, Open in new window and auto-hide at another edge are
    disabled for a locked panel; dragging and the dock's close are refused by the dock.
  - The commands themselves check the lock too, not only their menu items: `moveOut()`, `sendToWindow()`
    and `popOut()` read the current item by panelId first. `sendToWindow()` stops on a refused close;
    `moveOut()` detaches the view before the close and, when the panel is still in the document afterwards
    (refused or failed), puts it back into the live host; `popOut()` keeps the panel placed and checks the
    lock again when the popup adopts the view.
  - The panel host gets a `dockLock(locked)` hook (`HeaderActionPolicy.syncLockItemPresentation()`), so
    the dock's default lock presentation (an inert pane) doesn't apply: the module stays usable, docked and
    revealed.
  - A locked panel already in a band can still be hidden and pinned when it is otherwise eligible (it
    doesn't move; verified against the dock).
  - Not guarded, on purpose: closing the workspace tab, Undo/Redo, Revert and a reload after another
    window's change replace the whole document. A concurrent save of the same profile from another window
    can supersede a lock, and a close from another profile can remove a locked panel (the panel record is
    shared by the profiles).
- **Getting into a band**: a pure function `hideToEdge(doc, panelId, edge)` in its own file (no component
  imports, unit-tested with mocha), separate from the drop path:
  1. any root that is not an `edge-zone` (older layouts, also a multi-panel split) is wrapped: a new root
     `edge-zone` with a fresh node id whose `zones.center` is `{nodeId: <old root>}`;
  2. a locked panel is refused before anything moves (the detach bypasses the dock's own check);
  3. the panel moves into the band at that edge: a new band when there is none (the new-band part of
     `Workspace.toBand()` moves into a shared function), else as a tab of a deterministic tabs leaf of the
     band (the first in tree order; a band can be a split). Ordinary edge drops keep `toBand()` as it is
     (they split an occupied band);
  4. `pinned: false` when it was pinned, then `autoHidden: true`.
  All steps reduce on a candidate document, which is published once and only when every step succeeded,
  so one Undo puts the panel back where it was (the dock's own pin action publishes unpin and hide
  separately: two Undo steps; we don't use it).
  The result stays within the server's limits (200 nodes, depth 16).
- **Focus after hiding**: the focused panel becomes the shown tab of the group it left, else the shown
  tab of the centre first, else a shown band tab. Opening a module that sits in a rail (launcher, search,
  deep link, link) reveals its rail instead of focusing a hidden tab (before this part, `showPanel()` only
  activated the tab).
- **Centre**:
  - "Centre is empty" is structural (the root edge-zone has no centre zone, or it holds no placed item,
    inactive tabs included), independent of the visible well (`hasEmptyCentre()` required keepCentre
    before this part).
    Open and Open beside fill an empty centre first instead of a band's tabs node.
  - The last panel left in the centre can't be hidden (the menu item is disabled). As built it counts
    the centre's items, inactive tabs included, whose `autoHidden` isn't `true`.
  - When the centre's last panel closes and bands remain: with keepCentre the well stays (as today);
    without it a shown, unlocked panel of a band (the first in tree order) moves into the centre in the
    same change as the close; its railed band siblings stay at their edge. When none qualifies the centre
    stays empty and the next module opened fills it.
- **Saving**: the flags are item properties of the dock document, per profile, through the SaveQueue;
  undo/redo, Save/Revert and the other windows follow as for any document change.
- **Reveal** by the user: click only (the dock default), no `autoHideRevealOnHover`: moving the mouse to the
  window edge would open panels by accident. Opening a railed module (deep link, launcher) holds the reveal
  open until Escape, its own tab or a dismissal; an outside click doesn't end that one. A module routing
  inside a pane the user opened keeps the click reveal.
- **Tests**:
  - mocha for `hideToEdge` (split root, non-edge-zone root, an existing band as tabs and as a split,
    locked panel, pinned panel, last centre panel, server limits) and for the centre-after-close rule;
  - PHPUnit that a layout with `autoHidden` / `locked` saves and comes back;
  - browser check on :8027 in medium and wide (hide, reveal, pin, lock with the module usable docked and
    revealed, ⋮ in a band whose active tab is railed, a deep link to a railed module, a rail destroyed
    while its reveal is open keeps the module view, reload, second window, undo).
- **Translations**: en and cs.

### Part 1: as built (2026-11-25)

- **Code** (sf-mono, branch `neo`): the document work is in `workspaces/views/neo/bandOps.mjs`, pure
  functions without component imports (`hideToEdge`, `canHideToEdge`, `promoteToCentre`, the centre and
  band queries, `withinServerLimits`). `Workspace.mjs` uses them for the menu commands, the structural
  `hasEmptyCentre()`, the centre refill after a close and `toBand()`; `OpenWorkspace.mjs` has the menu,
  the lock guards and the hosts' `dockLock()`.
- **Module JS tests on the host**: `workspaces/tests/js/run.sh` (mocha in a temporary mirror of the
  mounted layout, because the module imports neo by relative paths that resolve only there).
- **PHPUnit** (`tests/WorkspaceTest.php`): a layout with `autoHidden` and `locked` saves and comes back;
  `pinned` together with `autoHidden` is refused with the validator's message.
- **Beyond the design**:
  - `hideToEdge()` refuses a band that has no tab group, and a layout over the server limits
    (200 nodes, depth 16; `commit()` checks only the shape). A band leaf is the first tabs node in tree
    order over all branches of the band.
  - The projection options pass `retainRevealPane` for our hosts (the dock does it only for declared
    panes): a rail rebuilt while its panel is revealed keeps the module view.
  - `revealPanel()` doesn't reveal a panel that is out already. A module routing inside its revealed
    pane (a contact clicked) goes through `showPanel()`; a second reveal would turn the user's reveal
    into a held one, which an outside click no longer closes (found in the browser check).
  - `popOut()` checks the lock again when the popup adopts the view; locked meanwhile, the empty popup
    closes (also when the adoption came before the window name was known) and `backFromWindow()` leaves
    the host alone, or destroys it when its panel closed meanwhile (`popup.refused` on that attempt).
  - The dock's `splitNode` doesn't check the lock (`moveItem` and `addTab` do): `applyDockZoneOperation()`
    refuses a split drop of a locked placed panel, `toBand()` included.
  - `moveOut()` decides by the document after the close (refused, or failed before it landed: the view
    goes back into the live host).
  - Focus when the focused panel goes (close, load, Revert, Undo/Redo): a shown centre tab first, else a
    shown band tab, never a railed one (`firstShownItem()`); after a hide, the shown tab of the group the
    panel left comes before that (also when that group is a band); `shownItem()` treats only band items as railed,
    as the projection does.
  - The menu offers only what can land: an edge whose candidate would be refused is disabled, and Lock
    is hidden for a panel with `lockable: false`.
  - The last-centre-panel rule counts centre items (inactive tabs included) whose `autoHidden` isn't
    `true`, so railed panels of a band nested in the centre don't count. A focused panel that a redo rails again loses the focus (`isShown()`).
  - A popup whose panel closes before the window has a name is closed once the name is known.
- **Codex review** of the implementation (2026-11-25): six findings, then three more at the commit gate,
  all fixed (the items above from "splitNode" on). Commit `ff3ccfba7` on sf-mono `neo`.
- **Browser check** (headless, :8027, neotest, wide and medium): hide into a new band (left, bottom), undo
  and redo in one step each, reveal by click with the module usable, pin from the reveal pane, lock
  (move, popup, window moves and close disabled, module usable, kept after reload), the last centre panel
  can't be hidden, closing the centre promotes a shown band panel, only rails left gives an empty centre
  that a dragged-in module fills, a deep link reveals a railed module, a rail rebuilt by undo during a
  reveal keeps the view, narrow has no ⋮. Not checked in the browser: ⋮ of a band whose active tab is
  railed (unit test of the rule), a lock set by another window between menu and click, a second window.
- **Test database**: the module's PHPUnit needs a database with the current schema; an older
  `workspaces_test_1` lacks the `202611251200` columns. Run against a fresh one:
  `~/.claude/scripts/neo-coord/run-module-db-tests.sh <module dir> workspaces_test_2` (go-db, user `gotest`; it
  creates the database with `tests/setup-database.php`; until 2026-12-17 db26 as root).

### Part 2: export/import as JSON (design, owner 2026-11-25)

Goal: a user saves the arrangement of a workspace to a file and creates workspaces from such a file later,
on the same or another GroupOffice installation, as themselves or as another user (who signs in and
imports). Through GO's standard export/import (owner: "import and export are a standard part of GO"),
not a format of our own.

- **What the file holds: the arrangement, not the open items.** A panel keeps only its module; the
  `route` is cut off on export (owner decision). A route holds record ids (`note/5`), which mean nothing
  to another user and a different record on another installation. For the same reason a bookmark opened
  as a module (`bookmarks-<id>`, a record id in the module name) is left out of the export, with its
  items. Selected records may come later through module state, and could then be put into the export
  too. Dialogs are never part of a workspace: they don't change the address and float over the page or in
  their own browser window. Window-only state (maximized panel, popups) is not on the server and not in
  the file.
- **Format**: the core JSON converter's file, an array of entities (`go\core\data\convert\Json`), one item
  per workspace:
  `[{"name", "icon", "keepCentre", "panels": {"<panelId>": {"module"}}, "layouts": {"medium"?, "wide"?}}]`.
  Left out: `id`, `acl`, `createdBy`, `sortOrder`, `isDefault`, `modifiedAt`, the checkpoints
  (`savedPanels`, `savedLayouts`), every panel's `route`, bookmark panels, and the items' `title` (the
  client sets titles from the module, `reconcile()`; a title could carry a bookmark's name).

Backend (sf/workspaces, no schema change, no migration):

- `go\modules\sf\workspaces\convert\WorkspaceJson extends Json`; `Workspace::converters()` returns
  `[WorkspaceJson::class]`.
  - `entityToArray()`: only the properties above. Every profile's layout is trimmed to the exported
    panels (`dropItems()`): a profile not shown since a panel closed may still name it, and a create
    validates every profile.
  - **Limits that every export meets**: at most 50 workspaces per file (`WorkspaceJson::MAX_RECORDS`) and
    50 × `Workspace::MAX_BYTES` bytes. The export writes compact JSON (`exportEntity()` overridden; core
    pretty-prints), so a stored workspace, which is within `MAX_BYTES` with its checkpoints, exports
    within it without them; an export of more than 50 ids is refused ("Export at most 50 workspaces at a
    time."). Import: the controller checks the byte limit before the job starts, `initImport()` refuses
    more than 50 records (through the job's alert), and each record's raw `panels` / `layouts` are
    checked against `Workspace::MAX_PANELS` / `MAX_BYTES` before module lookups and trimming.
  - `importEntity()` builds the new entity from **one explicit projection** of the record: `name`,
    `icon`, `keepCentre`, `panels` as `{module}` only, `layouts`. Everything else in the record
    (`createdBy`, `sortOrder`, checkpoints, routes, ids) is ignored, so a hand-edited file neither fails
    on a refused property nor sets one. The import's `values` parameter (core applies it after the record)
    is ignored. Then:
    1. the layouts' structure is validated against the record's own panel ids
       (`WorkspaceLayout::validate()`): a broken document is an error of that record, also when the trim
       below would hide the fault (an item listed twice);
    2. panels of modules the importing user can't use (`Workspace::mayUseModule()`, made reusable) and
       `bookmarks-*` panels are removed;
    3. every profile's layout is trimmed against the final panel map (`dropItems()`), also when nothing
       was removed (see above), and validated again against the surviving panels; a profile whose tab
       groups are all empty loses its layout (it opens as tabs in one group, like `reconcile()`). Emptied tab groups are kept, as the
       client's `dropItems()` keeps them (the server accepts `items: []`): removing them would change
       split geometry or an intended empty centre.
    A record that is not an object, a missing name or a layout the validator refuses is an import error of
    that record (the core converter counts it); the other records are imported.
  - `notifyEnd()` (overridden): the finished alert's data carry `workspaceIds` (created, in file order)
    and `leftOut` (the module names removed in step 2), and its body names them, so the client gets them
    from the alert `runBackgroundJob()` returns. `notifyError()` (overridden) keeps the alert pending
    (`persistent: true`) after an error of one record; core marks it finished there, and
    `runBackgroundJob()` could return before `notifyEnd()`. The core `/import` response has only `pid` and the
    process output; the converter's `{count, errors}` result is discarded by `core/System/import`.
  - The trim is `WorkspaceLayout::dropItems(array $document, array $panelIds): array`, the PHP twin of
    `SaveQueue.mjs` `dropItems()` (items without a panel go, also from the tab groups, an active item falls
    to the first remaining; tab groups stay). Server and client trim the same way.
  - Import always **creates** workspaces: nothing is replaced, the name stays as it is (names are not
    unique). The save goes through the create path as for any create: owner = the importing user, private
    ACL, writable allowlist, size and panel limits, layout structure, module access.
- Controller `SfWorkspacesWorkspace`:
  - `export()` (`defaultExport()`), `@apiPermission` checked per id in `AbstractConverter::exportToBlob()`
    (`LEVEL_READ`; `Workspace::internalGetPermissionLevel()` grants it to the owner and administrators). A
    foreign id is skipped, the file holds the rest.
  - `import()`: before starting the background job it checks synchronously that the blob exists, has the
    `json` extension and is within the byte limit (an error now, else the client waits for an alert that never
    comes: `core/System/import` fails before the converter creates its alert), and calls
    `Workspace::ensureDefault()` for the user, so an import before the first query doesn't make the
    imported workspace the default. Then `defaultImport()`. `@apiPermission` "Module access: creates only
    workspaces of the user". The background process runs as the importing user (`cli.php`, the user id is
    set server side), so `mayUseModule()` sees that user's rights. Access to sf/workspaces itself is
    checked when the import is submitted, not again when the job runs.

**Lost access** (owner 2026-11-25: trimming is needed anyway, e.g. when a user loses rights to a module):

- On load this exists already: `OpenWorkspace.doLoad()` keeps the server copy as the save base and leaves
  out panels whose module `ModuleRegistry.getAvailable()` doesn't offer; their items go in `reconcile()`.
  They are removed for good by the next successful save of `panels` (not while narrow, which saves
  nothing). Another profile's layout keeps its stale items until it is shown (as today).
- Missing: **Revert.** `SaveQueue.revert()` copies the checkpoint into `panels` / `layouts` as it is; the
  server refuses a checkpoint panel of a module the user can't use unless the same panel id holds that
  module live. Revert filters the panels it writes by `ModuleRegistry.getAvailable()` and trims the layouts
  with `dropItems()`, inside the existing conflict-retry callback. The checkpoint itself is not rewritten:
  when access comes back, Revert brings the panel back.

Client (neo, `views/neo`, the core helpers `exportEntities()`, `importFile()`, `runBackgroundJob()`):

- Workspace tab menu: "Export" (this workspace, `SfWorkspacesWorkspace/export`, `extension: 'json'`, its
  id); the finished alert's file is downloaded.
- "+" menu: "Import workspaces…" (file choice, `.json`) and "Export all workspaces". "Export all" passes
  the ids of the user's own workspaces (the list the window has, query `mine: true`), never an unfiltered
  query: an administrator would export other users' workspaces. Also when narrow: neither touches a layout.
- **Export flushes first**: the window's SaveQueue is flushed before the export (autosave is debounced),
  then `isUnsaved(id)` is checked for every exported id (`flush()` resolves also after a failed save, as
  in the checkpoint path); a failed save stops the export with "The layout could not be saved. Please try again."
- After an import: the finished alert reports count and errors; the client opens the first of
  `workspaceIds` as a tab (after the list has it: reload the list once when the push hasn't come yet) and
  shows "Left out: …" from `leftOut`. Known limit of `runBackgroundJob()` (core): it takes the oldest
  converter alert created after the job started, so a job another window starts at the same moment can
  be taken for this one.
- Translations en and cs.

Tests:

- PHPUnit (`tests/WorkspaceExportTest.php`):
  - export as a **non-admin** with an own and a foreign id: the file holds exactly the own workspace
    (fails with the read check removed);
  - round trip export → import: same name, icon, keepCentre, panels (module only) and layouts, new id,
    owned by the importer, private ACL, no checkpoints, no routes, no item titles;
  - a record with `createdBy`, `acl`, `id`, `sortOrder`, `savedPanels`, a panel `route` and an import
    `values` parameter: created, none of them taken;
  - a panel of a module the importer can't use and a `bookmarks-<id>` panel are left out, their items
    trimmed from both profiles, the rest of the layout kept, `leftOut` in the alert data; a profile with
    every tab group emptied has no layout; a profile naming a panel closed earlier is trimmed;
  - a broken record (not an object, no name, invalid layout) is an error of that record, the others are
    imported; a missing blob, a wrong extension and a file over the byte limit are refused by `import()` at once,
    a file with 51 records through the alert; an export of 51 ids is refused; a record listing an item
    twice is an error even when that item's panel is removed;
  - an import before the first query: the default workspace is not the imported one;
  - `WorkspaceLayout::dropItems()` against the same cases as the mocha test of `dropItems()`.
- mocha: revert drops panels of unavailable modules and trims the layouts.
- Browser check on :8027: export one and all (as neoadmin: only their own workspaces), export right after a dock edit, import as the same user and
  as another user (neotest, neoadmin) with a module the other doesn't have, import when narrow, a layout
  with an emptied tab group after the trim, revert after losing access to a module.

### Part 2: as built (2026-11-25)

- **Code** (sf-mono, branch `neo`, module `workspaces`): `convert/WorkspaceJson.php` (the converter),
  `WorkspaceLayout::dropItems()` and `hasNoItems()`, `Workspace::converters()` and the public
  `mayUseModule()`, `controller/Workspace.php` `export()` / `import()`; client: `views/neo/Extension.mjs`
  (menus, `exportWorkspaces()`, `exportAll()`, `openImport()`, `afterImport()`), `views/neo/ImportDialog.mjs`
  (a subclass of the core `ImportFileDialog`), `SaveQueue.mjs` `revertPatch()`.
- **As designed**, with these details:
  - The export limit of 50 ids is checked synchronously in `export()` (an `InvalidArguments` error) and again
    in `WorkspaceJson::initExport()`; the byte limit of an import file (`WorkspaceJson::MAX_FILE_BYTES`) in
    `import()` and again in `initImport()`.
  - Item titles are removed on import too, not only on export.
  - `leftOut` names only modules the user can't use. A `bookmarks-<id>` panel is dropped without a mention:
    its id means nothing to the importing user.
  - The finished alert's data also carry `errors` (one line per failed record); the body lists them and
    `leftOut`, HTML-escaped (the notification area renders the body as HTML).
  - Errors of single records are collected while the records run (`notifyError()` keeps the alert pending
    then); an error before or after them (invalid JSON, 51 records) goes to core's `notifyError()`, which
    finishes the alert as "Import error".
  - `json_decode()` makes empty JSON objects empty arrays; the converter writes `items`, every item and
    edge-zone `zones` as objects again (`jsonShape()`), on export and on import.
  - Client: `ImportDialog` uploads the file and calls `SfWorkspacesWorkspace/import` inside
    `runBackgroundJob()`; an error of the call (no blob, wrong extension, too large) stays in the dialog,
    otherwise the dialog closes and the extension waits for the finished alert (`afterImport()`). The
    imported workspace opens through its route `ws/<id>`; narrow, that route shows the workspace's module.
  - Revert: `revertPatch(remote, isAvailable)` (pure, mocha) builds what Revert writes; the layouts are
    always trimmed with `dropItems()`, as the checkpoint path does.
- **Codex review** (2026-11-25, seven findings), fixed:
  - an invalid JSON file put the whole file into the alert (core's `JSON::decode()` message) and could
    overflow `core_alert.data` (TEXT), leaving the client waiting: `initImport()` replaces the message, and
    fatal messages are escaped and cut to 300 characters;
  - the finished alert could outgrow `core_alert.data`: at most 20 left-out modules and 20 record errors of
    300 characters each (`MAX_DETAILS`, `MAX_DETAIL_LENGTH`); an error core counts without passing it on
    (an exception of a save) shows as "…";
  - the dialog stayed on "Uploading..." when the job failed before its start (`Alert/query`); a file that
    isn't `.json` (the chooser's filter is advisory) would have opened the CSV mapping: the dialog refuses it;
  - the client's `dropItems()` tested `id in panels`, so a panel id like `constructor` stayed in the layout
    while PHP removed it: `Object.hasOwn()`, and `revertPatch()` builds the map with `Object.fromEntries()`.
  Rejected: translating the record diagnostics ("name missing", the validator's messages); they stand
  beside core's English import messages ("Validation error in item …").
- **Tests**:
  - PHPUnit `tests/WorkspaceExportTest.php`, 14 tests: the cases of the design. The import runs the
    converter in the test process (`InProcessImportController` overrides `defaultImport()`; the real one
    starts `cli.php` in the background, which would use the installation's database). A module the importer
    can't use is a module name that doesn't exist there (`nosuchmodule`).
  - mocha `tests/js/saveQueue.test.mjs`: `dropItems()` (the cases of the PHP test) and `revertPatch()`.
  - Browser check (headless, :8027, 2026-11-25): "+" menu items; "Export all" as neotest and as neoadmin
    (only their own workspaces); "Export" of a tab (no routes, no titles); export right after closing a
    panel holds the edit; import as neotest of neoadmin's export with `news` (which neotest lacks): the first
    imported workspace opens, "Vynecháno: news", the news panel is gone; import at 500 px; a layout with a
    tab group emptied by the trim shows the remaining panel; Revert with `news` in the checkpoint (written
    into the database to simulate the lost access) applies the checkpoint without it and keeps the
    checkpoint. Not checked in the browser: an import with errors (PHPUnit only), 51 records.
- **Dev instance**: `cli.php core/System/clearCache` calls the URL of the database's settings, which is
  the classic instance (:8026) for `groupoffice_neo`; to flush the :8027 cache after a language change, call
  `install/clearcache.php` inside the container with a token from `Crypt::createInternalToken('clearcache')`.

### Part 3: a module more than once in one window (design, owner 2026-11-25)

Goal: two panels of the same module side by side in a workspace (two note books, two task lists), each
with its own open record. Part 4 (tear-out of a single panel) builds on the per-panel view identity made
here.

Owner decisions:

- **Only inside workspaces.** The standalone top-bar tab stays one per module; a second instance exists
  only as a workspace panel.
- **Created by "Duplicate"** in the panel menu (⋮ header action, right click on the panel's tab). Dragging
  a module into a workspace that has it already keeps focusing the existing panel, as today.
- **Every panel has its own view** (except `singleInstance` modules, below). The placeholder
  "{module} is open elsewhere in this window." with "Show here" goes for them: a standalone tab and every
  panel of every open workspace hold their own view of the module.
- **Routing: the last focused panel.** The address keeps today's form (`#notes/note/5`, no panel id). A
  hash for a module goes to the panel of that module that had the focus last in this window.
- **View state is shared for now.** Column widths and splitters (`State.mjs`, by `stateId`) and the
  "last selected" settings on the server (`lastNoteBookIds`, `lastTasklistIds`, `lastAddressBookId`) are
  per module, not per view: both panels read and write them, the last change wins. Each panel keeps only
  its own `route`. Per-panel state may come later through module state (see Part 2).
- **Opt-out for modules that are not safe twice**: `singleInstance: true` in the module's
  `ModuleRegistry` entry. Now: calendar (`CalendarItem.ui` and `clipboard` are module-wide, the item
  dialogs and errors go through the last created view; calendar visibility is shared live), email
  (`MessagePanel.getHost()` falls back to the first `GO.legacy.email.view.Main` of the window), summary (the start page's
  portlet layout is one state). They are fixed module by module later.

Identity (Codex review of the design):

- A panel id is unique only within its workspace (import keeps the file's ids, so two imported copies
  both have `notes/p1`). The **claim identity of a panel is `workspaceId + '/' + panelId`**; the
  standalone tab is `name` alone. Everything below that says "panel" means this pair.

`singleInstance` modules keep today's rule, enforced at view creation, not only by hiding Duplicate:

- One view per window for the module, as now: a standalone tab or one panel; any other panel of it (a
  second one in the same workspace, from an import, JMAP or another window's Duplicate before the flag
  existed, or a panel in another workspace tab) shows the placeholder with "Show here". The claim API
  refuses a second key for such a module and returns the existing claim as today.
- The server does not need to know the flag: it accepts duplicates of any module (see Server).

Core (`www/views/neo`, `MainView`):

- The claim API takes an instance key: `claimModuleView(name, owner, key)`,
  `releaseModuleView(name, key)`, `unclaimModuleView(name, key)`; `claimed` is keyed by `name + '|' + key`.
  A claim with a new key creates a new view, unless the module is `singleInstance` (then as today:
  it takes the one view over, `onModuleViewReleased` to the previous owner). Pending creations are tracked
  per key (`openTokens` by the same identity, the standalone one stays `openTokens[name]`), so two
  panels opening at once don't cancel each other; after the await the caller checks that its host still
  exists (closed, undone or reloaded meanwhile: the new view is destroyed).
- **Standalone actions activate the standalone view directly**, never through the hash resolver: a click
  on the module's top-bar tab, Move out of the workspace (after the release) and the end of a drag onto the
  top bar show `openModules[name]` and then set its route, also when the hash is unchanged. "Send to
  window" of the standalone tab uses that view's own route, not the active hash. "Move out" (and the drag
  onto the top bar) is disabled while the module has a standalone tab: there is one standalone view per
  module. The checks that hide or skip a module's top-bar tab because it is claimed (`addTab()`,
  `saveTabs()`, `claimModuleView()` removing the tab) apply only to `singleInstance` modules now; for the
  others a claimed panel and a standalone tab coexist.
- **Badges and the main menu dot** iterate all claims of a module (`updateBadge()`,
  `updateMainMenuDot()`); a workspace counts a module once per workspace however many panels it has,
  including panels whose view isn't created yet; every workspace holding the module is notified.
- Logout: unchanged, `beforeLogout()` already flushes each window's save queue.
- `ModuleRegistry` documents `singleInstance`.

sf/workspaces client:

- Panel hosts are bound by **panel id**, not module name: `hostOf()`, `doLoad()` / `applySnapshot()` (no
  `byModule` reuse), `attach()` / `detachView()`, `panelRoute()`, `focusedRoute()`, `routeToPanel()` and
  the saved `panel.route` go by the host.
- `isFree()`, `liveWorkspace()`, `takeView()`, the "open elsewhere" placeholder and "Show here" stay only
  for `singleInstance` modules. The popup placeholder ("open in another window") stays for all.
- **Lazy views**: load, undo/redo and remote reload no longer attach every panel before the layout is
  applied. After the projection, every panel shown in a split pane (the active tab of each group, a
  revealed rail panel) is attached; a tab shown later (tab click, reveal, focus by routing) is attached
  then. On its first attachment a view gets its panel's saved `route`.
- **Saving and conflicts**: `mergePanels()` merges by panel id only; the rule "one module in one panel:
  the one we opened wins" (`SaveQueue.mjs` `mergePanels()`) goes, so a route change of one Notes panel
  no longer deletes its sibling on a conflict.
- **Last focused panel**: per window, module name → claim identity of the panel focused last (window-wide
  recency, to choose across workspaces), and per open workspace, module name → its last focused panel
  id. The per-workspace map is kept in the window's `sessionStorage` state (`go-workspaces`) next to the
  open tabs, so a reload with the second Notes panel focused routes `#notes/…` there again; ids that are
  gone (closed, undone, reloaded from the server) are dropped when read. Widening and a remote reload
  keep the focus by panel id, not module name.
- **Navigation without races**: `showModule(name, route)` takes a navigation number before its first
  await; a focus it makes is programmatic and doesn't publish the panel's old route; it then applies the
  incoming route to that panel, unless a newer navigation started meanwhile. `onPanelActivate()` by the
  user publishes the focused panel's route also when the module is the same (`routeModule === name` no
  longer skips it), as a replace, not a new history entry. Back/forward replay `#module/path` and land in
  the last focused panel at that moment: the address alone cannot tell which panel it was.
- **Opening a module** (launcher, search, link, alert, deep link, quick add) goes to, in this order:
  1. the last focused panel of the module in the shown workspace (the first in layout order when none was
     focused);
  2. the module's standalone tab when it is open;
  3. the last focused panel of the module in another open workspace tab (that tab is activated);
  4. otherwise a new standalone tab, as today.
- **Popups**: a panel's view popped out into its own window routes there (`PopupView`); its route
  changes are sent to the owning panel by claim identity, so the panel's saved `route` follows; back in
  the page (redock), after an undo or with the workspace closed while a sibling stays open, the view goes
  to its own panel only.
- **Duplicate** (panel menu): a new panel id with the same module and the panel's current route, added as
  a tab next to the panel (same tab group), focused; one undo step. Not offered for a `singleInstance`
  module, disabled at `MAX_PANELS`, not offered when narrow (nothing is saved there). A locked panel can
  be duplicated: the lock blocks moving and closing that panel, not adding a tab to its group.
- The drop of a module that is in the workspace already focuses its last focused panel without
  `dropExternal()` (which could move it).

Edge cases (second Codex review of the design):

- **`showModule()` outcomes**: the extension's `showModule()` hook tells apart "no workspace handles this
  module" (only then the core falls back to a standalone tab), "handled but unavailable" (e.g. the
  `singleInstance` view is in a popup: the placeholder's panel is focused, no standalone view is made) and
  "superseded by a newer navigation" (nothing happens).
- **Rollback of a refused drop or add** (`removeNewPanel()`) unclaims and destroys a view created for the
  new panel; it releases a view to standalone only when the operation borrowed the standalone view
  (`singleInstance`). A release never overwrites an existing `openModules[name]`.
- **Host reuse** on load, undo/redo and remote reload needs the same panel id **and** module; a panel id
  whose module changed (allowed by JMAP) retires the old host, unclaims its view and invalidates its
  pending attachment before a new host is made.
- **Route of a reused view**: when a load, remote reload or widening brings a different saved `route` for a
  panel whose view exists, the view gets it (`route()`), without publishing the window's hash unless that
  panel is focused; lazy, not yet created views get it on first attachment.
- **Panel limit after a merge**: two windows each adding a panel (Duplicate) at `MAX_PANELS - 1` merge to
  one too many; the server refuses. The queue then takes the server copy as base, drops our added panels
  that don't fit (the newest first) with the message "A workspace can have at most {max} panels." and
  saves the rest, so later edits save again.
- **Standalone presence** is `tabs.has(name)` (a restored tab may have no view yet), for the opening order
  and for disabling Move out. Tab restore maps claims back to module names only for `singleInstance`
  modules when it filters restored tabs.
- **Quick add** is one navigation: it awaits the view that the routing chose and calls `onQuickAdd()` on it
  once (no separate `setRoute()` racing a second `showModule()`).

Server (`Workspace.php`): the rule "Module X is in more than one panel" goes, for live and checkpoint
panels; `MAX_PANELS`, the size limit, the layout structure and module access stay. The tests that expect
the refusal (`WorkspaceTest`, `WorkspaceExportTest`) change to expect acceptance. Export/import need no
change: a file with two panels of one module imports as such (routes are not exported anyway).

Tests:

- PHPUnit: a workspace with two panels of one module saves and comes back, live and as checkpoint; an
  import of such a file creates both panels.
- mocha: `mergePanels()` keeps a sibling of the same module (route change on one side, Duplicate on the
  other); the target choice of "opening a module" (the four steps); the last focused maps (per window, per
  workspace, pruning); Duplicate adds a panel with a new id, the same module and route, next to the
  source; two merged Duplicates over `MAX_PANELS` drop the newest and save the rest; a refused drop
  keeps an open standalone view; host reuse with a changed module makes a new host.
- Browser check on :8027 (neotest): Duplicate Notes, a different note in each panel, both kept after a
  reload, also with the second panel focused before the reload; a link, a search result and a typed
  `#notes/note/<id>` land in the last focused Notes panel; focusing the other panel changes the address;
  Back; a standalone Notes tab and a Notes panel open at once, clicking the standalone tab shows it (not
  the panel); Move out disabled while the standalone tab is open; two windows editing different Notes
  panels of one workspace (conflict merge keeps both); a popped out second Notes panel routes and its
  panel keeps the route; Calendar, Email and the start page have no Duplicate, and a workspace imported
  with two Calendar panels shows the placeholder in the second; export and import of a workspace with two
  Notes panels; the module badge and the main menu dot with two panels.

### Part 3: as built (2026-11-26)

- **Code**:
  - core (`www/views/neo`): `MainView.mjs` claim API with a key (`claimModuleView(name, owner, key)`,
    `releaseModuleView(name, key)`, `unclaimModuleView(name, key)`, `claimed` by `name|key`, `openTokens`
    by `name|key` for a claim being made and by the bare name for a standalone view being made), `claimsOf()`, `hasModuleView()`, `isSingleInstance()`, `standaloneRoute()`,
    `showStandalone()` (the tab button and Move out), `quickAdd()` as one navigation with `expectedHash`,
    `navCount`; `singleInstance: true` in the `Index.mjs` of calendar, email and summary. Hooks in
    `docs/neo-small-modules.md`.
  - sf-mono, branch `neo`, module `workspaces`: `views/neo/instances.mjs` (pure: `claimKey()`,
    `chooseTarget()`, `pruneFocus()`, `duplicatePanel()`, `fitPanels()`, `planHosts()`, `MAX_PANELS`),
    `OpenWorkspace.mjs` (hosts by panel id, lazy attach, Duplicate, popup routes), `Extension.mjs`
    (`showModule()` / `targetOf()`, `routeOf()`, `lastFocus`, `showsBadge()`), `SaveQueue.mjs` (merge by id,
    `fitPanels()`), `model/Workspace.php` (the one-panel-per-module rule removed).
- **As designed**, with these details:
  - A panel's view is attached when its tab is active (and for band panels) after the layout lands, and
    on `panelActivate`; `attachShown()` also runs after a profile switch.
  - The last focused panel is recorded on a user's focus and when the address takes a panel
    (`focusedRoute()`), not on the focus a load chooses: otherwise a reload with the second panel focused
    routed the next link to the first.
  - The first address after a reload routes as if the workspace the window showed (`stored.active`) were
    shown (`bootActiveId`), until a card or a standalone module shows.
  - Move out of a panel whose view isn't made yet attaches it first, so the module leaves with its route.
  - After a conflict merge over 30 panels, our added panels go first (newest first), then panels the
    other window closed that our route change brought back; the notice says the limit.
  - Badges go to every extension (`onBadge`); a workspace counts a module once however many panels it has
    (a `singleInstance` module only where its view is). `showsBadge()` keeps the main menu dot off for a
    count a workspace tab shows.
- **Codex review** (2026-11-26, gpt-6.2-astra, eight findings, and nine in a second pass over the fixes:
  more races of the same kinds, a standalone import that failed or lost to a claim, the main menu dot after
  closing a workspace), all fixed: Move out of a lazy panel lost
  the panel; the first address after a reload went to the standalone tab; a pending panel claim and a
  standalone open could make two views of a `singleInstance` module; a conflict could still send 31
  panels; a slow quick add or tab click could act after a newer navigation; a profile switch left a
  shown panel empty; a failed module import left a claim token; a workspace badge went stale when all
  panels of the module were lazy.
- **Tests**:
  - PHPUnit `tests/WorkspaceTest.php` (a module in two panels saved live and as checkpoint) and
    `tests/WorkspaceExportTest.php` (two panels import as two): 68 tests.
  - mocha `tests/js/instances.test.mjs`: claim keys, merge by id, `fitPanels()` (also the revived panel),
    `chooseTarget()` steps 1-4, `pruneFocus()`, `duplicatePanel()`, `planHosts()`; 53 passing in all.
  - Browser check (headless Playwright as neotest, a test container on its own port, 2026-11-26):
    Duplicate in the panel menu; two Notes panels with different notes, kept after a reload also with the
    second focused; focusing a panel changes the address; a typed `#notes/note/<id>` lands in the last
    focused panel; Back; Move out to a standalone tab, Move out disabled while it is open, the standalone
    tab shows its own view and route; the first address after a reload stays in the workspace; Move out of
    a never-shown panel; two windows each changing their panel and each duplicating: all kept; a popped-out
    panel routes there and keeps its route back docked; two Calendar panels: the second shows "Show here",
    which moves the view; no Duplicate for calendar or the start page; the Tasks badge counted once with
    three panels, one lazy; quick add of a note with two Notes panels.
    Not checked in the browser: export/import with two panels (PHPUnit only), a conflict at 30 panels
    (mocha only), a failed module import.

### Part 4: tear-out of a single panel (spike and design, 2026-12-06)

Question: can neo.mjs's own dock tear-out (neo.mjs 14.1.0, `src/dashboard/dock/window/`, switched on by
`enableDockTearOutLifecycle` on the dock `Workspace`) replace or sit beside the panel menu's "Open in new
window" (`OpenWorkspace.popOut()` → `src/Popup.mjs` / `GO.view.PopupView`)? Result: it works with three
small seams, but leaves nine gaps, two of which lose a panel from the saved layout, and the Codex review
added more cases the spike did not reach. Owner decisions at the end; no implementation card yet.

**How the two differ.** "Open in new window" moves only the module *view*: the panel stays in the
layout with the placeholder "open in another window", and a closed popup gives the view back to its
host. neo's tear-out moves the whole *pane* (our host with its view): `detachItem` takes the panel out
of the layout, the gap closes, and the engine records where it was (`placements`). Closing the vessel
window commits a return (`restoreTab`, the recorded tab group and index). `getPerspectiveDocument()`
gives the committed document with torn-out panels folded back home; nothing calls it on our save path
yet (gap 3).

#### Spike (headless Playwright as neotest, card container on :8031, 2026-12-06)

Changes, not merged: sf-mono branch `task/20261206-015049-workspaces-phase-3-part-4-spike-tear-out`
(`workspaces/views/neo/Workspace.mjs`). The core part (Neo.php, app.mjs, PopupView) is not committed:

- sf `Workspace.mjs`: `enableDockTearOutLifecycle: true`, `enableDockPopOutAction: true`;
  `resolveLivePane(itemId)` returns `resolveHost(itemId)` first (seam 2); a logging `reparentDockPane()`.
- core `Neo.php`: window config `goTearOut` from `?tearout=<itemId>` (same pattern as `goPopup`);
  `app.mjs` `onStart()`: with `goTearOut`, `Neo.app({mainView: {module: PopupView, tearOut: true}, name:
  'GOTearOut'})`; `PopupView` with `tearOut` adopts nothing and, in `destroy()`, removes its items silently
  before `super.destroy()` (seam 3).

What happened, step by step:

- **Action.** With the lifecycle on, the dock shows its own pop-out header action (`far fa-window-restore`,
  tooltip "Pop out into a window", English: not in our `dockActionTooltips`) on the focused panel, next to
  our ⋮ menu. The dock warns once: no `crossWindowSortGroup`, so a torn-out window can never be dragged
  back. Drag tear-out (a tab dragged out of the window) is on as well: with the lifecycle, the dock's
  `getDockProjectionOptions()` gives `enableDockTearOut: true` and its callbacks, and ours spreads it.
  It was not tried (headless). Keyboard detach (`KeyboardCommands.detachItem`) has no GO key binding.
- **Out of the box: refused.** The vessel opens the opener's own URL plus `tearout=<panelId>` and keeps
  its hash (`?webclient=neo&tearout=pmx51hsjm7s1o#notes/note/221`). Two problems: (1) GO boots a full
  `Viewport` there (`app.mjs` knows `goPopup` only), and the dock's `reparentDockPane()` adds the pane to
  `app.mainView`, so the panel would land in a second full GO UI; (2) `resolveLivePane()` found no
  pane: it looks up `dockItemId` below the dock, and our panes are MainView's hosts, given through
  `resolvePane()` without that stamp. The engine then retired the vessel and put the pane back
  ("could not enter its admitted vessel"): nothing was lost.
- **With seams 1 and 2** (vessel app, `resolveLivePane()`): the Notes panel moves into the vessel with
  its live view and open note; the claim (`workspaceId/panelId`) does not change, because the host moves
  with its view. The workspace closes the gap (Tasks takes the whole width).
- **Closing the vessel without seam 3**: the return is committed (the layout and the save have Notes at
  its old place again), but GO's `destroyApp()` on the window's disconnect destroys the vessel's
  viewport with our host in it; the projection then fails ("Component not found for id
  neo-container-23") and the window shows only Tasks until a reload. **With seam 3** the host survives
  and comes home with the note the user opened in the vessel.
- **Reloading the vessel** (F5 in it): the engine adopts the pane into the reloaded window again. Works.

Gaps (with all three seams):

1. **Save while torn out (data loss).** `onDocumentChange()` saves the committed document, in which the
   torn-out panel is in `items` but in no node. That is what the server gets (it accepts it), and a later
   load shows the workspace without the panel. It happened on the first try.
2. **Reload of the opener (data loss).** The vessel keeps its view; the new page loads the saved layout
   of gap 1 (Notes missing). Closing the vessel does not bring it back; the log shows "operation refused
   addItem ... already exists or is reserved" (`showPanel()` adding a panel it finds in no tab group: the
   detached item is still in `items`; the engine's own return uses `restoreTab`). The panel stays in
   `panels` and `items` but in no node, until a layout edit or a remote reload rebuilds the tab groups.
3. **Logout.** `beforeLogout()` flushes the queue (layout of gap 1); `reloadAllWindows()` then reloads the
   vessel too, which comes back as an empty `GOTearOut` window (no login screen, no message). The panel
   is lost from the layout as in gap 2.
4. **Undo.** The tear-out is an undo step. Ctrl+Alt+Z puts the panel back into the layout and
   `resolveHost()` hands the same host to the dock, which pulls it out of the vessel silently: the vessel
   stays open and empty, and the engine still thinks it owns the panel. The same applies to redo, a
   remote reload, a profile switch and any `applyDocument` with the panel in it (not tried separately).
5. **Routes.** A note opened in the vessel changes only the vessel's address (`#notes/note/222`); the
   panel's saved `route` stays `note/221`, the opener's address too. A link in the opener
   (`#notes/note/223`) for the torn-out panel's module tries to put the panel back into the layout
   (refused: "already exists or is reserved") and sets the panel's saved route; the vessel's address
   does not change. `popOut()` has both directions (`onPopupRoute()`, routing into the popup).
6. **Lock.** The pop-out action ignores our lock (`items[id].locked`): it shows on a locked panel. The
   reducer refuses `detachItem` of a locked item, so the panel stays, but the vessel window may already
   be open and is then retired (a window that flashes). `dockActionPolicy['pop-out']` is a
   workspace-wide boolean, so a per-panel veto needs our own `dockHeaderActionPolicy`, and the same
   check before a drag opens a window; the reducer's guard stays.
7. **Worker.** The vessel URL has no `neoBuild`: after a UI change since the opener loaded, the vessel
   starts a new worker and cannot adopt the pane (the lease runs out, the pane comes back). `openPopup()`
   passes `neoBuild` and `webclient=neo`. Both sides are needed: `openTearOutVessel()` (overridden)
   passes the opener's build, and `Neo.php` `workerBuild()` accepts it for a valid `tearout` as it does
   for `neoPopup`.
8. **Vessel chrome.** The vessel shows only the module view: no title (the browser shows "GroupOffice"),
   no dock header, no "put back" control; the only way back is closing the window (or a drag, after
   `crossWindowSortGroup`).
9. **Two mechanisms.** With the lifecycle on, a panel has the dock's pop-out action and our menu's "Open
   in new window" side by side, which move different things (pane vs view) and keep the layout
   differently.

#### What an implementation would need (if the owner wants tear-out)

- Core: the vessel app (seam 1) with the window setup `PopupView` does for a popup
  (`activityWatcher.register()`, `listenRouteLinks()`; the spike's early return skipped both) and "This
  window is no longer in use" only when adoption fails or ownership ends; the silent hand-back (seam 3);
  the vessel joining the opener's worker (gap 7); the panel title as window title; closing vessels
  instead of reloading them on logout and on `userChanged` (gap 3).
- sf/workspaces: `resolveLivePane()` (seam 2), but only for a live host whose view is in it: not a lazy
  host, not one showing the popup placeholder (the dock would tear out the placeholder while the view
  stays in its GO popup), not a `singleInstance` placeholder.
- Save and history folded (gaps 1, 4). Not `dock.getDocument()` in `onDocumentChange()`: that handler
  runs on `beforeDockZoneDocumentChange`, before the dock assigns `dockModel`, so it would save the
  previous layout. Fold the event's `document` with the current placements instead
  (`Operations.foldPlacements(document, placements, resolveDockReturnDescriptor)`). Folding is not always
  neutral: `restoreTab` activates the returning tab (the user may have chosen a sibling since), and when
  the home and its fallback are both gone the panel stays unplaced. So: keep the active tab of the
  committed document, check for an unplaced panel before saving, and record no history step for a
  detach or a return explicitly, not by comparing documents.
- Applying a document (undo, redo, remote reload, profile switch, load) while panels are torn out (gap 4,
  D7), routes both ways (gap 5, D4), the lock veto (gap 6), translated tooltips.
- Tests: mocha for the folded save (also an ordinary edit of a docked panel while another is away, two
  vessels, a deleted home) and the per-panel veto; a browser check of every gap above and of the list
  below.

Not covered by the spike (Codex review of this section, 2026-12-06; each needs a rule before an
implementation card):

- **Closing a workspace tab or deleting the workspace** while a panel is away: `closeWorkspace()` flushes,
  unclaims the hosts, closes GO popups by name and destroys the dock, whose `destroy()` unregisters the
  source and drops the pane state. Who retires the vessel before its host goes, and what if the browser
  refuses to close it or the opener disappears abruptly?
- **Another window of the same workspace** moves, deletes, replaces or (over `MAX_PANELS`) drops the away
  panel: a merge reloads, and a reload reuses a host only for the same id and module and destroys
  retired hosts. "Keep it in its vessel and move its home" (D7) covers only a panel that survives.
- **`singleInstance` modules** (calendar, email, summary): "Show here" guards only `host.popup`, so
  `claimModuleView()` can move the vessel's view to another panel; the badge follows `host.view`.
- **Narrow profile** (all panels in one tab group, no saves, the server state reloaded when widened),
  **maximize** (transient, cleared on a topology change) and **edge bands and rails** (a revealed rail
  panel has its own hand-off and keeps `autoHidden` on return): not tried.
- **Duplicate and Move out** while another panel is away: Duplicate reads the folded document and applies
  the whole result, so duplicating a sibling can put the away panel back into the layout under its
  vessel. Edits of docked panels must leave vessels alone.
- Tests: mocha for the folded save and history, the per-panel veto; a browser check of every gap above.

#### Decisions for the owner

- **D1. Replace or keep "Open in new window".** One mechanism, not both (gap 9). *Keep* (recommended
  now): Popup.mjs works, routes both ways, respects the lock, keeps the layout and is covered by the
  Part 3 checks; tear-out adds the drag gesture, drag back, keyboard detach and exact return, but needs
  the list above on an engine API that was still changing. *Replace*: the menu item calls the dock's
  detach; Popup.mjs stays for dialogs and standalone modules.
- **D2. Save.** A torn-out panel is saved at its home (`getPerspectiveDocument()`), as if it were docked.
  Recommended; the server has no "detached" state and needs none.
- **D3. Lock.** A locked panel cannot be torn out (as `popOut()` today). Recommended.
- **D4. Route propagation.** As popups today: a route in the vessel becomes the panel's saved route
  (a hash listener per host, as `moveToWindow()`); a link for that panel still picks the panel by
  identity (`chooseTarget()` already includes panels outside the tree), but then routes the vessel's
  view instead of `dock.showPanel()` (which tries to add it back) and does not switch the opener to the
  workspace. Focus the vessel window? Should the opener's address follow the vessel? Recommended: route
  the vessel and focus it; the opener's address does not follow, as with popups.
- **D5. Reload or close of the opener, closing the workspace tab, deleting the workspace.** Close its
  vessels first (panels go home, saved folded) or let the new page take a vessel over. Recommended:
  close, as the simpler and safe rule; the saved layout has the panel at home either way, so a vessel
  the browser refuses to close only shows a stale view.
- **D6. Logout and a user change.** Close vessels instead of reloading them. Recommended.
- **D7. Undo, redo and other document changes while torn out.** Recommended: tear-out and return are no
  undo steps; a document applied while a panel is torn out keeps the panel in its vessel and only moves
  its home. Alternative: bring every torn-out panel home first (closes windows the user opened).
- **D8. Drag out and drag back.** Drag out comes on with the lifecycle (untested); drag back needs a
  `crossWindowSortGroup`. Wanted? It is the main thing tear-out has that the popup has not. With it:
  which gesture wins above the top bar (our Move out on a drop there) and outside the window, and a GO
  key for the keyboard detach or none.
- **D9. A panel that is already away.** Duplicate, Move out and "Send to window" of a torn-out panel are
  not reachable (its header stays home); for a `singleInstance` module, does "Show here" in another
  panel take the view out of the vessel (and close it) or refuse? Recommended: refuse while torn out.

## Decisions taken (owner, 2026-11-24)

- Workspaces are generic, several per user, not one fixed layout.
- The workspace is the main area itself, not a separate module hosting other modules (that would need two
  hosts of the same views and drag and drop between them).
- No workspace on narrow screens.
- Layout differs per screen profile; the panels are shared.
- Personal workspaces only; no admin templates or sharing for now.
- Profile limits follow GO's breakpoints: 576px (narrow) and 1200px (medium / wide).

## Open

- Found by the review of the module move (2026-11-24), not fixed in phase 1:
  - Logout destroys the main view after `client.logout()`, so a layout edit made in the last 1.5 s before
    logging out is not saved. Fix: flush the save queue before the logout request. Fixed in model v2.
  - `SaveQueue` keeps one failed write per workspace; a failed save of one profile can be replaced by a
    newer edit of the other profile. Fix: keep failed writes per workspace and profile.
  - The core addon `WS/DockDrag` stays active in a tab after logout; a user without the module who logs in
    there gets draggable module tabs (dropping does nothing). Fix: register and unregister it with the
    workspace main view. Fixed in model v2 (draggable only while a drop target exists).
  - `SfWorkspacesWorkspace/changes` filters `changed` to the user's own workspaces, not `removed`: when an
    administrator grants another user rights on someone's workspace ACL by hand, that user can see the id
    of the workspace once it is deleted (an id only, no data).
- Otherwise see the phases above.
