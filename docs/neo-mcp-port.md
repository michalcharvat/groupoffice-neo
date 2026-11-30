# neo: sf/mcp port, analysis and card split (2026-11-30)

On 2026-11-30 the owner asked for the sf modules ntfy, openvpn, wireguard, mcp and chat to be ported to neo. This
page is the analysis for sf/mcp. The work itself is in the board cards listed in section 7. The models are
`docs/neo-portcall-port.md` and `docs/neo-crew-port.md`. Module code goes to the sf-mono branch `neo`
(`~/Projects/groupoffice26-neo-sf`), and core neo pieces go to `neo-ui` in this repository.

Sources read:

- `sf/mcp/views/extjs3`: 6 files, 1,503 lines: `Module.js` 105, `MainPanel.js` 302, `CallLogGrid.js` 354,
  `CallLogDetail.js` 358, `SystemSettingsPanel.js` 95, `UserSettingsPanel.js` 283, plus `themes/default/style.css`
- `sf/mcp/Module.php` (`getDependencies()`, `defineListeners()`), `model/CallLogEntry.php` (`defineFilters()`,
  `textFilterColumns()`), `model/Settings.php`, `model/UserSettings.php`, `controller/CallLogEntry.php`,
  `controller/ClientApproval.php`, `service/ConsentPage.php`
- `sf/aiassistant/views/extjs3/WorkspaceFieldset.js`, `controller/Workspace.php`, `Module.php`
- GO.neo: `ModuleRegistry.mjs`, `usersettings/UserSettingsDialog.mjs`, `systemsettings/fields.mjs`,
  `detail/Panel.mjs`, `detail/Card.mjs`, `grid/GridPanel.mjs` (header, column chooser), `view/OAuthConsentDialog.mjs`,
  and the community/history neo port (`HistoryMain.mjs`), which is the closest model: classic mcp was built after
  history's log screen

A Codex review (gpt-6.2-astra) checked this page against the sources, and its 8 findings are worked in. Nothing was run in a browser. Points marked "unverified" are for a card to prove first.

## 1. Inventory by behaviour

| # | Area | Behaviour (ExtJS source) | GO.neo | Class |
|---|---|---|---|---|
| 1 | Registration | `go.Modules.register('sf','mcp')` with entity `SfMcpCallLogEntry` (6 filters, no `links`, no `relations`), `userSettingsPanels`, `systemSettingsPanels`. **No `mainPanel` in the config.** `initModule()` adds `mainPanel` and the `#mcp` route only when `go.User.isAdmin`, after login (`Module.js`). Every MCP user holds the module right, so gating on the right would show the log to everyone | `ModuleRegistry.register({package:'sf', name:'mcp', capability:'go:sf:mcp', mainView, userSettings, systemSettings})`. **Gap:** `available` hides the whole module, its settings cards included (`#accessible()`). The main view needs a gate of its own, see core card G | port + core G |
| 2 | Routes | Only `#mcp`. A row has no deep link on purpose: a `links` registration would also offer audit rows in every "+ link" menu (`MainPanel.js` `createDetail`) | `mainView.route(path)` handles `''` only; no registry `routes`, no `linkTypes` | port |
| 3 | Layout | Responsive at 1000 px: west filter panel (300 dp), center log grid (default in narrow mode), east detail (400 dp). Narrow: ☰ in the grid toolbar shows the west, ← in the detail toolbar goes back. Grid `navigate` (click and arrow keys) loads the detail and shows it in narrow mode (`MainPanel.js`) | `ModulePanel` subclass with `createWest/Center/East()`, `activatePanel()`. History's `HistoryMain.mjs` is the model for west + center | port |
| 4 | West filters | Each control owns one filter key on the store: **Date** `godaterangefield` → `startedAt`; **User** `UserComboReset` with `showDisabledUsers: true` (a deleted or disabled user still appears in the audit) → `userId`; **Module** typeable combo of every module the user can see (`package/name`, `legacy` for a module without a package, "All modules") → `module`; **Outcome** fixed list of 11 values plus "All outcomes" → `outcome`; **Show only** checks "Unfinished requests" → `unfinished` and "Could have changed something" → `changedSomething` (`MainPanel.js` `createFilterPanel`) | `DateRangeField`, `PrincipalCombo` with `principalEntity: 'User'` and `jmapFilter: {showDisabledUsers: true}` (as history), `LocalCombo` over `client.session.installedModules` (`go:<pkg>:<name>`, converted to the stored `pkg/name`; it also lists modules the user can't read, so filter with `ModuleRegistry.isAvailable()`, as classic's `getAvailable()`), `SelectField` for outcome, `CheckBox` × 2 in a `fieldset()`. `JmapStore.setFilter()` merges keys; clear a key with `undefined` | port |
| 5 | Log grid | `go.grid.GridPanel` over `SfMcpCallLogEntry`, `stateId: 'sf-mcp-calllog-grid'`, sorted `startedAt DESC`, no multi select toolbar, **no delete** (`enableDelete: false`, `deleteSelected` no-op). Toolbar: ☰ (narrow), tbsearch (`text` over username, tool, module, method, outcome, client id and name, error message), Refresh. Empty text icon `history`, "No calls logged yet". Visible columns: When, User (username; `#id` without one; muted "Unauthenticated" without a user), Method, Tool (with a "destructive" or "read-only" badge from `toolDestructive` / `toolReadOnly`), Module (muted "per call" when a tool names no module), Outcome (coloured: ok / neutral / bad, "unfinished" without `finishedAt`), Duration (ms or s), Arguments (with the whole text as a tooltip), Error (`errorClass` or `errorMessage`), OAuth client (name, id as tooltip). Hidden, offered in the column menu: Finished, Tool declares, Response size, Remote IP, HTTP, Session, ID (`CallLogGrid.js`) | `GridPanel` with `stateId`, `hidden: true` columns (column chooser), `emptyIcon: 'history'`, no `entityActions` (no dialog, no delete); `ListToolbar` with search + Refresh; renderers with `escapeHtml()`, `formatUserDateTime()`; module CSS for the badges (copy of `style.css`, 9 rules) | port |
| 6 | Live rows | `runModule()` loads the store, and a loaded `go.data.Store` follows entity changes (new rows appear) | `JmapStore` reloads only on the entity's `stateChange`, but `service/CallLog.php` writes and closes rows with direct SQL (`insert()` / `update()`, lines 158 and 230-381), so probably no state change is pushed, in classic either. Refresh is the way to see new or finished calls. Automatic updates are unverified, and they are not a goal | port |
| 7 | Detail | `go.detail.Panel` over `SfMcpCallLogEntry`, empty toolbar besides ← (narrow): no edit, no links, no delete. Head: tool name (or method) as `h3` and the start time. Property cells (`s6`/`s12 pad` with `<label>`): User, Method, Module (only with a tool; "chosen per call — see Arguments"), Outcome ("unfinished — the request never completed"), Error, Error message, Started, Finished, Duration, Response size, Tool declares, Arguments, HTTP status, Remote IP, OAuth client (name + muted id), Session, ID. Missing values show "-" (`CallLogDetail.js`) | `detail/Panel` subclass, `hasLinks: false`. `canEdit()` / `canDelete()` only disable: Edit and ⋮ (with Print) stay, so hide `editButton` and `moreButton` to get classic's back-only toolbar. One `PropertyList` or `createBody()` HTML with the classic cells, every value through `escapeHtml()` | port |
| 8 | Full arguments | Collapsible panel, collapsed by default, that reads `sf/mcp/CallLogEntry/payload` the first time it is expanded for a row (and at once on the next row while it stays open). It drops a late answer for an older row, shows "Loading...", "Could not be loaded.", "Nothing was recorded for this call." or one `s12` cell per argument (line breaks kept), and a note when the server shortened values (`truncated`) | core `detail/Card` with `collapsible`, collapsed at first (classic kept no collapsed state). Override `setCollapsed()` to load on expand, and don't use `Card.setEntity()`, which calls `reload()` at once: a row picked while the card is collapsed must make no payload request. A token per row for late answers. Argument names and values are escaped, and line breaks become `<br>` only after escaping. The server answers a row the user may not read like an empty one (`controller/CallLogEntry.php` 80-94) | port |
| 9 | System settings | Card "MCP Server", `ic-lock`. Fieldset Endpoint: Public host (`host`, hint), Base path (`basePath`, hint), Connector URL preview (`https://<host>/<basePath>`, updated on keyup; "Set the public host above." while empty). Fieldset Audit log: Delete entries after (`callLogDeleteAfterDays`, integer, not negative, 0 = forever) (`SystemSettingsPanel.js`) | registry `systemSettings` panel with `textField()`, `numberField()` (`minValue: 0`; neo clamps on blur, classic marked it invalid), `hint()`, a display component updated on the fields' change and after the load, `icon: 'lock'`. A value set in `config.php` is read-only (`systemsettings/Panel.mjs` `readOnlyKeys`) and must still show in the URL preview | port |
| 10 | User settings: approvals | My account → MCP, `ic-cast-connected`. Fieldset "Approved connections": hint, a grid of `sf/mcp/ClientApproval/list` (Client = name or identifier, Approved, Last used or "never"), row ⋮ → Revoke (`ic-delete`) with a confirm naming the client, then `ClientApproval/revoke` and reload. When an admin opens **another** user's account the grid is hidden and a hint says only the account holder can list and revoke (`onLoadComplete(user)`) | `userSettings` panel with `onLoad(user)` (core calls it after every load; compare `user.id` with `client.session.userId`); a `GridPanel` over a plain store, `rowMenuColumn()`, `ConfirmDialog.ask()` with the client name escaped. `ClientApproval` and `Workspace` always act on the signed-in user: for another user's account the card must send none of their requests | port |
| 11 | User settings: ask before changes | Fieldset shown only for the own account: combo `mcpSettings.skipConfirmation` (0 "Always show the confirmation form", 1 "Not for safe changes"), two hints. Saved with the User form (`User.mcpSettings`, `Module::onMap`) | a `LocalCombo` named exactly `mcpSettings.skipConfirmation` with numeric values (not `systemsettings/fields.mjs` `selectField()`, which prefixes `settings.`), two hints, hidden for another user. Saving another user's account must not send it | port |
| 12 | User settings: AI workspace | `go.modules.sf.aiassistant.WorkspaceFieldset` (sf/aiassistant), shown only for the own account (`showFor(user)`): hint, usage line ("{files} file(s), {used} of {quota} used."), grid of `sf/aiassistant/Workspace/list` (File, Source, Size, Expires), row ⋮ → Delete (`Workspace/remove`), toolbar "Empty workspace" (`ic-delete-sweep`, disabled while empty) with a confirm → `Workspace/clear`. Reloads when its tab is activated. aiassistant's own My account card uses the same fieldset | a neo `WorkspaceFieldset` in **sf/aiassistant** `views/neo` (section 2), imported by mcp's panel | build (in aiassistant) |
| 13 | OAuth consent | The consent screen a client opens to get a token is a server page (`service/ConsentPage.php`, its own CSP, `script-src 'none'`), not GO UI. The `mcp` scope in the `oauthConsentPanels` example of `ModuleRegistry.mjs` / `OAuthConsentDialog.mjs` is only an example | nothing to port | — |
| 14 | Translations | Module strings in `mcp/language/*.php`; core strings `User`, `Date`, `Error`, `Query`, `Refresh`, `Loading...`, `Delete` | `translator('sf','mcp')`, same keys. No new strings expected | port |

No portlets, link windows, link detail cards, dialogs, custom fields, batch edit, export or import in classic mcp.

## 2. Dependencies

`Module.php` `getDependencies()`: `['sf/aiassistant']`. aiassistant itself depends on sf/airouter, sf/jobqueue,
sf/rtm, sf/fontawesome and sf/canvasjs; those are backend or library dependencies, and mcp's views use none of them.

Undeclared uses in mcp's views: only core (`go.users.UserComboReset`, `go.Modules.getAvailable()`,
`go.form.DateRangeField`). No other module's views refer to mcp (searched in sf and amd `views`).

**What mcp needs from sf/aiassistant in neo: only `WorkspaceFieldset`** (row 12). The MCP tools are aiassistant's
PHP `AiTool` classes and need no UI. aiassistant has no `views/neo` yet. Its own neo port (chat, floating panel,
conversations, settings) is a separate, larger piece of work and is not needed for mcp.

Decision: port the fieldset first, as card A1, into `aiassistant/views/neo/view/WorkspaceFieldset.mjs` **without
an `Index.mjs`**. A file in a module's `views/neo` is importable without registering the module, as amd/ports and
amd/fleet import amd/leaflet's `views/neo/tileLayers.mjs`. The later aiassistant port reuses it for its own My
account card. Leaving the fieldset out of mcp's card instead would take away a user's only way in neo to empty a
workspace that MCP uploads filled.

`Workspace` controller: `checkModulePermissions()` lets in a user with either module (aiassistant or mcp), and every
call acts on the signed-in user only. A user with mcp but without aiassistant may use it, so the neo fieldset must
not be gated on `go:sf:aiassistant`.

## 3. Generic pieces that belong in neo core

| Piece | Why | Card |
|---|---|---|
| Gate for the main view only | mcp shows its main view (the audit log) to admins only, but its My account card to every MCP user. `available` filters the whole module (`#accessible()`: main view, settings cards, hooks). Classic did it with `initModule()`. The route to `#<module>` already follows `getAvailable()` (`apps/go/view/MainView.mjs`), so filtering there is enough. A module-local workaround exists: `register()` stores the object as given, so a `get mainView()` returning the loader only for admins would work too. A named key is clearer, and other modules with an admin-only screen and user settings can use it | G |

Everything else exists: `ModulePanel`, `GridPanel` (column chooser, state, `emptyIcon`), `ListToolbar`,
`DateRangeField`, `PrincipalCombo`, `SelectField` / `LocalCombo`, `detail/Panel` (`hasLinks`, `canEdit`,
`canDelete`), `detail/Card` (collapsible), `ConfirmDialog`, user settings `onLoad(user)`, `systemsettings/fields.mjs`.

## 4. Cards

Every card stays at M or below. Each card's browser check compares with `?webclient=classic`, as a non-admin user
with mcp (and without aiassistant, for the workspace) and once as admin. Data rule: mcp adds no data; upstream
tables stay untouched and no `neo_*` table is needed.

**Core** (project groupoffice26-neo, base `neo-ui`):

| Card | Size | Scope | After |
|---|---|---|---|
| G. `neo-ui: ModuleRegistry gate for a module's main view only` | S | A registry key (e.g. `mainViewAvailable: () => client.isAdmin`) checked by `getAvailable()` (the route to `#<module>` follows it), so the header menu, the app launcher and `#<module>` leave the main view out while `userSettings`, `systemSettings` and hooks stay. Header comment in `ModuleRegistry.mjs`; mocha test for both lists | — |

**sf/aiassistant** (project `~/Projects/groupoffice26-neo-sf`, base `neo`, worktree):

| Card | Size | Scope | After |
|---|---|---|---|
| A1. `sf/aiassistant: neo WorkspaceFieldset (for sf/mcp)` | S | `views/neo/view/WorkspaceFieldset.mjs`, no `Index.mjs`: a fieldset with hint, usage line, file names escaped, `GridPanel` over a plain store (`Workspace/list`), row ⋮ Delete, "Empty workspace" with `ConfirmDialog` and disabled while empty; `showFor(user)` and a reload when its card is shown. Walked through the mcp card M4 (or a `Neo.config.goDebug` harness until then) | — |

**sf/mcp** (project `~/Projects/groupoffice26-neo-sf`, base `neo`, worktree):

| Card | Size | Scope | After |
|---|---|---|---|
| M1. `sf/mcp: neo skeleton and call log list` | M | `views/neo/Index.mjs` (capability `go:sf:mcp`, main view for admins through G, Material icon), `McpMain` `ModulePanel` with an empty west, the log grid (row 5: columns, hidden columns, `stateId`, badges CSS, search, Refresh, no delete, empty state), narrow ☰. Prove that a non-admin sees no MCP app and `#mcp` stays closed, and that the server returns no rows to them anyway. Note how neo's medium-width two-pane layout (`ModulePanel`) compares with classic's switch at 1000 px | G |
| M5. `sf/mcp: neo call log west filters` | S | Row 4: date range, user (disabled users included), module, outcome, the two checks; each its own filter key, cleared with `undefined` | M1 |
| M2. `sf/mcp: neo call log detail` | S | East detail (rows 7, 8): property cells, back-only toolbar (Edit and ⋮ hidden), "Full arguments" card loading `CallLogEntry/payload` on expand with a token per row and no request while collapsed; the grid's click and arrow-key navigation drive it; narrow ←. Prove that a non-admin asking `payload` for a known id gets the same answer as for a missing one | M1 |
| M3. `sf/mcp: neo system settings card` | S | Row 9: host, base path, Connector URL preview (also after load and for `config.php` values), retention (0 = forever) | M1 |
| M4. `sf/mcp: neo My account card` | M | Rows 10-12: approvals grid with Revoke, "Ask before changes" select, aiassistant's `WorkspaceFieldset`; the own account vs. an admin opening another user's account (`onLoad(user)`: no approval or workspace request, `mcpSettings` not saved) | M1, A1 |

M3 and M4 add their keys to `Index.mjs`, which M1 creates; M2 and M5 build on M1's main view. All four wait for M1 and none waits for another, except M4 for A1.

## 5. Open points for the owner and the coordinator

- Main menu icon: classic uses `icon.png`. The plan is Material `cast_connected`, the glyph of the classic My
  account card; `iconUrl` with the PNG is the other option.
- Settings card icons: `ic-cast-connected` → `cast_connected` (My account), `ic-lock` → `lock` (System settings).
  Other glyphs: empty state `history`, Refresh `refresh`, Revoke and Delete `delete`, Empty workspace `delete_sweep`.
- Card G's key name and its route handling are up to the core card; M1 adapts.

## 6. Additions for go:neo-port

- An admin-only main view of a module whose settings cards every user gets (classic: `mainPanel` set in
  `initModule()` only for `go.User.isAdmin`): registry `available` hides the settings cards too. Use the
  main-view gate of core card G. (sf/mcp)
- A shared fieldset of a module without a neo port (sf/aiassistant `WorkspaceFieldset`, used by mcp's My account
  card) goes into that module's `views/neo` without an `Index.mjs`; the user module imports it by path, as amd/leaflet
  `tileLayers.mjs`. (sf/mcp)
- A server-rendered page (sf/mcp OAuth consent `ConsentPage.php`) is not part of a neo port; the `oauthConsentPanels`
  example in `ModuleRegistry.mjs` is not mcp's code. (sf/mcp)

## 7. Board cards

Created 2026-11-30, all `--no-auto` (the coordinator starts them). `--after` follows the tables in section 4.

Core: G `20261130-023747-neo-ui-moduleregistry-gate-for-a-module`.

sf: A1 `20261130-023801-sf-aiassistant-neo-workspacefieldset-for`, M1 `20261130-023802-sf-mcp-neo-skeleton-and-call-log-list`
(after G), M2 `20261130-023816-sf-mcp-neo-call-log-detail` (after M1), M3 `20261130-023816-sf-mcp-neo-system-settings-card`
(after M1), M4 `20261130-023816-sf-mcp-neo-my-account-card` (after M1 and A1),
M5 `20261130-024252-sf-mcp-neo-call-log-west-filters` (after M1).
