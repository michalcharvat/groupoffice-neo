# neo: sf/wireguard port, analysis and card split (2026-11-30)

The owner decided on 2026-11-30 to port sf/ntfy, sf/openvpn, sf/wireguard, sf/mcp and sf/chat. This page holds the
analysis for sf/wireguard; the work is in the board cards under "Cards". The model is `docs/neo-portcall-port.md`.
Module code goes to the sf-mono branch `neo` (`~/Projects/groupoffice26-neo-sf`); the core neo piece goes to
`neo-ui` in this repository.

Sources read:

- `sf/wireguard/views/extjs3`: 7 files, 892 lines (`PeerGrid.js` 308, `MainPanel.js` 236, `ProgressDialog.js` 110,
  `SystemSettingsPanel.js` 83, `QrDialog.js` 78, `PeerDialog.js` 60, `Module.js` 17); `style.css` has a comment and no rules
- `Module.php` (`getDependencies()`, `rights()`), `controller/Peer.php`, `controller/Server.php`, `model/Peer.php`,
  `model/Settings.php`
- `sf/openvpn/views/extjs3`: the same progress states (wait, success tick, error), but its own `ProgressDialog.js` base
  class and CSS, an extra confirmed "Build new CA" action, and Start / Stop without a grid reload
- GO.neo: `grid/EntityList.mjs`, `grid/ListToolbar.mjs`, `form/CodeField.mjs` + `main/addon/CodeMirror.mjs`,
  `download.mjs`, `clipboard.mjs`, `Notify.mjs`, `ModuleRegistry.mjs`, community/otp `view/EnableAuthenticatorDialog.mjs` (QR image)

A Codex review (gpt-6.2-astra) checked this page against the sources; 11 findings are worked in (for #1 no core card: `multiSelect: false` limits every delete to one row). Nothing was run in a browser.

## 1. Inventory by behaviour

| # | Area | Behaviour (ExtJS source) | GO.neo | Class |
|---|---|---|---|---|
| 1 | Registration | `go.Modules.register('sf','wireguard')`, entity `SfWireguardPeer`, main panel, one system settings panel (`Module.js`) | `ModuleRegistry.register({package:'sf', name:'wireguard', capability:'go:sf:wireguard', mainView, systemSettings})`; no `routes` (no detail, as classic: `redirectOnSave: false`) | port |
| 2 | Layout | One fit panel: module toolbar (server lifecycle, row 8-10) over the peer grid; no west, no east, no detail (`MainPanel.js`) | a `ModulePanel` subclass with only a center, or the `EntityList` alone as the main view; the lifecycle buttons go into `EntityList.tbarStart` (EntityList overwrites `toolbar.startItems` with it); a standalone list loads its store on first activation | port |
| 3 | Peer list | `PeerGrid`: columns status dot, Name, Address, Last handshake, Created; `forceFit`; sort by name, client side (`remoteSort: false`); grid toolbar Add (only `mayManage`) and ⋮ Export (xlsx, the entity has the `Spreadsheet` converter); no multi delete (`enableDelete: false`) | `GO.grid.EntityList` with `grid.multiSelect: false` (so the Delete key, the row ⋮ Delete and any selection delete act on the one row, with core's confirm: no bulk delete, as classic), `toolbar.moreItems` returning only an xlsx Export item with the classic `file_download` glyph (the stock export item draws `cloud_download`; keep the active filter and sort, `exportEntities.mjs`), Add `mayAdd` from `ModuleRegistry` rights `mayManage`, `grid.forceFit: true` (classic proportional columns) | port |
| 4 | Search | none in classic; `Peer::textFilterColumns()` exists (name, address) | `ListToolbar` search works as is: a small addition, keep it | port |
| 5 | Status / handshakes | After each store load one `sf/wireguard/Peer/handshakes` call returns `{publicKey: iso}`; the grid overlays `lastHandshakeAt` on the rows and refreshes. Dot: grey when disabled ("Disabled") or no handshake within 3 min ("Offline"), green otherwise ("Online"); errors ignored (interface down) | `EntityList.loadNames(records, {fresh})`: on a fresh non-empty load read one map (`{handshakes: {publicKey: iso|null}}`), replace the old one (cleared on failure), apply it to the rows; on `loadMore` (pages of 50) apply the current map to the appended rows. Check with an online peer past row 50 | port |
| 6 | Sort on status / handshake | classic sorted the overlaid `lastHandshakeAt` in the client | not a server column: `JmapStore` sorts on the server. **gap**: status and Last handshake not sortable in neo (owner to approve; the list is short, a client sort is possible later) | gap |
| 7 | Row ⋮ | `RowActions` menu: Download config (`Peer/downloadConfig` → blobId → download), Show QR (`Peer/qr` → QR dialog), Disable / Enable (label and icon follow `enabled`; `Peer/set` update `{enabled}`), Delete (confirm, `Peer/set` destroy) | `GridPanel.rowMenuColumn()` with `entityActions` (Delete and its confirm are core) plus module items from `rowMenuItems(record)`; the toggle label and icon from that `record` (classic set them from the previously opened record: a bug, alternating rows showed the wrong action); reload after a toggle; errors of Download / QR shown with `notifyError()`; core `download(windowId, url)` (`download.mjs`) with `client.apiUrl + "download.php?blob=" + encodeURIComponent(blobId)` (as `AttachmentsField`); the toggle label set when the menu opens | port |
| 8 | Peer dialog | `go.form.Dialog` over `SfWireguardPeer`: Name (required), Address (empty text "Auto-allocated if blank"); `titleField: 'name'`; after a **create** it opens the QR dialog of the new peer (row 9); errors there are silent | `GO.form.Dialog` `entityName: 'SfWireguardPeer'`, `createFormItems()`, `save` event with "was new" flag. Classic opened the dialog only from Add (no edit on double click / Enter): `entityActions.dialog` for Add with `mayEdit: () => false` | port |
| 9 | QR dialog | `go.Window`: server-rendered PNG (`go.QRCodeComponent` from `qrBlobId`), the config text in a `<pre>`, buttons Copy (clipboard), Download .conf (`Peer/downloadConfig`), Close | `GO.Window` with `<img>` of `client.apiUrl + "download.php?blob=" + encodeURIComponent(qrBlobId)`, escaped (otp `EnableAuthenticatorDialog` pattern), `Format.escapeHtml()` for the text, core `writeText(windowId, text)` (`clipboard.mjs`), core `download()` | port |
| 10 | Server lifecycle | Toolbar Install (confirm "install/reinstall"), Start, Stop, Status; each runs a `sf/wireguard/Server/*` call inside `ProgressDialog` (modal, indeterminate bar, a success tick for 1.5 s then close, an error state with a close tool + error dialog). Install / Start / Stop: success tick 1.5 s, then reload the grid; Install then shows its output (an array of lines, joined with newlines). Status differs: the progress closes at once (no tick, no reload) and the output shows only when not empty. All hidden without `mayManage` | core **`GO.dialog.ProgressDialog`** (card C1, shared with sf/openvpn: a thin coordinator over `GO.Window` + neo `component/Progress` for the non-dismissible wait, immediate close, timed success and dismissible error; confirms, output and reloads stay in the modules) + a read-only `CodeField` window for the output (`mode: 'text'`) | build (core) + port |
| 11 | Server config | Server Config: `Server/getConfiguration` into a CodeMirror editor in a modal, maximizable window; Save reads the editor text, runs `Server/setConfiguration` in a ProgressDialog and closes on success (the editor stays on an error) | core `GO.form.CodeField` (done, card 20261128-014608) in a modal maximizable `GO.Window`, mode `properties` (ini-like `wg0.conf`; the mode is in sf/codemirror's `mode/meta.js` and `mode/properties`); Save sends `{configuration: await field.flush()}` | port |
| 12 | Server log | Server Log: `Server/getLog` into a read-only CodeMirror window (modal, maximizable) | read-only `CodeField` in a modal maximizable `GO.Window` | port |
| 13 | System settings | `go.systemsettings.Panel`, fieldset "Interface": Server address (CIDR), Listen port (integer), Endpoint host, DNS, Allowed IPs, Keepalive (integer), each with a hint; icon `ic-vpn-key` | registry `systemSettings` card with core `systemsettings/fields.mjs`; the panel needs `modulePackage: 'sf'`, `moduleName: 'wireguard'` (it defaults to `core/core`) and `itemId: 'wireguard'` (the registry default is `sf-wireguard`; keeps the classic settings link); port and keepalive with `numberField()` (integer step, a maximum above the native default of 100: the default port is 51820); `icon: 'vpn_key'` | port |
| 14 | Translations | module strings in `language/en.php` (+ cs; the title under `name`); `Close`, `Processing...`, `Please wait...` are core strings | `translator('sf', 'wireguard')` (falls back to core); keys unchanged | port |

## 2. Dependencies

- `getDependencies()`: `sf/codemirror`. In neo the editor is core `GO.form.CodeField`, which loads the CodeMirror
  build that sf/codemirror vendors (and falls back to a textarea without it). One shared core editor for openvpn and
  wireguard: it already exists, no new editor card.
- `go.QRCodeComponent` (core classic) has no neo class: a plain `<img>` of the blob, as community/otp does. Not worth a
  core class for two lines.
- No cross-module calls, no `Ext.override`, no portlets, no link windows, no custom fields.
- Data: no new tables, nothing neo-only to store.

## 3. Permissions

- The whole module is for managers: `Server` controller refuses without `mayManage`; `Peer::getPermissionLevel()`
  returns MANAGE only with `mayManage`. The neo UI hides the lifecycle toolbar and Add without `mayManage`
  (`ModuleRegistry` rights), like classic; the server stays the guard.
- System settings in neo opens for a user who manages any module with a registered settings card
  (`maySeeSystemSettings()`, `systemsettings/cards.mjs`; test `tests/systemSettingsAccess.test.mjs`): W1 checks the
  card as a non-admin `mayManage` user.
- Backend finding for 26.0.x (not for the port): the custom methods of `controller/Peer.php` (`handshakes`,
  `downloadConfig`, `qr`) and `controller/Server.php` carry no `@apiPermission` / `@apiReadOnly` tags
  (CLAUDE.md rule, `ControllerPermissionTest`).

## 4. Icons (classic glyph, place by place)

Install `app_registration`, Start `play_arrow`, Stop `stop`, Status `info`, Server Config `settings`, Server Log
`description`, Add `add`, Export `file_download`, row Download config `arrow_downward`, Show QR `qr_code`, Disable
`block`, Enable `check_circle`, Delete `delete`, settings card `vpn_key`. Progress: `hourglass_empty`, success
`check_circle`, error `error`. All Material Symbols, no Font Awesome.

## 5. Cards

In dependency order (all `--no-auto`):

| # | Card | Project / base | Size | After |
|---|---|---|---|---|
| C1 `20261130-024021-neo-ui-go-dialog-progressdialog-modal-wa` | neo-ui: GO.dialog.ProgressDialog (modal wait over a server call), shared by sf/wireguard and sf/openvpn | groupoffice26-neo / neo-ui | S | - |
| W1 `20261130-024041-sf-wireguard-neo-port-peers-and-settings` | sf/wireguard: neo port, peers (registration, list with handshake status, Peer dialog, row ⋮, QR dialog, system settings) | groupoffice26-neo-sf / neo | M | - |
| W2 `20261130-024041-sf-wireguard-neo-port-server-toolbar` | sf/wireguard: neo port, server toolbar (Install / Start / Stop / Status with ProgressDialog, output, Server Config and Server Log in CodeField) | groupoffice26-neo-sf / neo | S | C1, W1 |
