# neo: sf/openvpn port, analysis and card split (2026-11-30)

The owner decided on 2026-11-30 to port sf/ntfy, sf/openvpn, sf/wireguard, sf/mcp and sf/chat. This page holds the
analysis of sf/openvpn; the work is in the board cards under "Cards". The models are `docs/neo-portcall-port.md` and
`docs/neo-crew-port.md`. Module code goes to the sf-mono branch `neo` (`~/Projects/groupoffice26-neo-sf`); core neo
pieces go to `neo-ui` in this repository.

Sources read:

- `sf/openvpn/views/extjs3`: 6 files, 1,023 lines (`CertificateGrid.js` 374, `MainPanel.js` 269,
  `SystemSettingsPanel.js` 187, `ProgressDialog.js` 110, `CertificateDialog.js` 83, `Module.js` 13; the theme
  `style.css` is empty)
- `openvpn/Module.php` (`getDependencies()`), `controller/Server.php`, `controller/Certificate.php`,
  `model/Settings.php`, `docs/journal.md`
- sf/codemirror `views/extjs3/CodeMirrorEditor.js`; sf/wireguard `views/extjs3` (it has the same server toolbar)
- GO.neo: `form/CodeField.mjs` + `main/addon/CodeMirror.mjs`, `grid/GridPanel.mjs` (`entityActions`,
  `rowMenuColumn()`, `showRowMenu()`), `PasswordPrompt.mjs`, `download.mjs`, `systemsettings/fields.mjs`,
  `ModuleRegistry.mjs`, `data/JsonStore.mjs`, `data/backgroundJob.mjs`

Nothing was run in a browser. Points marked "unverified" are for a card to prove first.

## 1. Inventory by behaviour

The module has no JMAP entity: everything goes through custom methods of two `go\core\jmap\Controller`s
(`sf/openvpn/Server/*`, `sf/openvpn/Certificate/*`), and **every method requires `mayManage`** on the module
(`requireManage()`). A user with module access but without manage sees the classic panel and gets "Forbidden" on
every call.

| # | Area | Behaviour (ExtJS source) | GO.neo | Class |
|---|---|---|---|---|
| 1 | Registration | `go.Modules.register('sf','openvpn', {mainPanel, systemSettingsPanels})`, no entities, no routes, no portlets, no link windows (`Module.js`) | `ModuleRegistry.register({package:'sf', name:'openvpn', capability:'go:sf:openvpn', mainView, systemSettings})` | port |
| 2 | Layout | `go.modules.ModulePanel` with `layout: 'fit'`: one toolbar and the certificate grid, no west, no east, no detail (`MainPanel.js`) | a plain container (toolbar + grid) as `mainView`, not `GO.modules.ModulePanel`: its `createItems()` always builds west, east and both splitters (`modules/ModulePanel.mjs` 215-240); `route(path)` ignores the path | port |
| 3 | Server toolbar | 7 buttons. Behind the wait dialog (row 4) with its success state: **Install** (confirm "install/reinstall", then `install`; reloads the grid; after the success state, when the answer has `output` (an array of lines), "Installation output" in a 600×400 text window), **Build CA** (confirm, `buildCA`, reloads the grid), **Start** / **Stop** (no confirm). **Status**: wait dialog without a success state (it closes as soon as `status` answers), then its `output` (a string or null; `systemctl` stderr comes back as ordinary output, `service/OpenVpn.php` 252) in a 600×400 "Server status" text window. **Server Config** (row 5) and **Server Log** (row 6) use no wait dialog for reading: the window opens at once and fills when the answer arrives (`MainPanel.js` 95-170, 241); a failed read shows nothing in classic (no wait dialog, no error dialog): neo shows the error with `notifyError()`. Errors of the wait-dialog actions: the wait dialog turns red and the error message is shown (`GO.errorDialog`) | neo `toolbar/Base.mjs` items (as `PasswordPrompt.mjs`), `ConfirmDialog.ask()`, core card W (wait dialog + text window) | port + core |
| 4 | Wait dialog | `ProgressDialog`: modal, not closable, an icon (the button's glyph) and an animated indeterminate bar with the status text; `showSuccess(text, callback)` shows a green check and closes after 1.5 s, then runs the callback; `showError(text)` shows a red error icon and becomes closable. sf/wireguard has its own copy (`wireguard/views/extjs3/ProgressDialog.js`) | none in core (`data/backgroundJob.mjs` waits for an Alert of an export/import job, not for one call) | **core card W** |
| 5 | Server config | A maximizable 800×600 window with sf/codemirror's editor; the text comes from `getConfiguration` (`output`), Save sends `setConfiguration({configuration})` behind the wait dialog and closes the window on success. The server refuses directives outside its allowlist (`service/ServerConfigurationGuard.php`) with an error the user must see. Classic gives the editor no `language`, so it inherits CodeMirrorEditor's default `json` mode (highlighting, and lint for text starting with `{`; Save sends the text without looking at the lint, `CodeMirrorEditor.js` 3, 27, 68); neo's `mode: 'json'` would also validate the text as JSON (`form/CodeField.mjs` 447), so the port uses plain text on purpose (a port decision, say so in PORTING.md) | core `GO.form.CodeField` (`mode: 'txt'` → `text/plain` through the extension lookup, `main/addon/CodeMirror.mjs` 126) in core card W's text window (editable, with a save callback) | port + core |
| 6 | Server log | The same window, editor `readOnly`, text from `getLog` (`output`) | core card W's text window, read-only | port + core |
| 7 | Certificate list | `CertificateGrid` over `sf/openvpn/Certificate/get` (answer `{list: [...]}`, every issued certificate at once, **sorted in the client**: initially by name, `remoteSort: false`; every data column sorts, the status dot by `validTo`, the three `certificateInfo` fields too); the body is masked while it loads. Columns: status dot (`validTo`: red expired, orange ≤ 7 days, orange ≤ 30 days, green; tooltip "Expired" / "Expiring soon" / "Expiring" / "Valid"), Name, Valid From (date), Valid To (the user's date format; red bold when expired, orange bold ≤ 7 days, orange ≤ 30 days, the normal text colour beyond (only the dot is green); with "(Expired)", "(Today)", "(1 day)", "(n days)" up to 30 days), Serial Number, Signature Type SN, Issuer (`certificateInfo.serialNumber` / `.signatureTypeSN` / `.issuer.CN`). `forceFit`. The 7 / 30 day thresholds are fixed in the grid (the settings' `expirationWarningDays` / `expirationCriticalDays` only drive the cron mail) | `GO.grid.GridPanel` over a plain neo `Store` (`remoteSort: false`, `sorters` on name); the module's load sets the grid's loading state before `client.call('sf/openvpn/Certificate/get')`, sets `isLoaded = true` and fills the rows with core `setDataAndFireLoad()` as `JsonStore` does (`data/JsonStore.mjs` 213; a bare `store.data = list` can skip `load` for an empty or equal list); a failure fires the store's `loadError` so the grid's `onEmptyLoadError()` ends the loading state and notifies (`grid/GridPanel.mjs` 515); module renderers | port |
| 8 | Add certificate | `+` (top right, tooltip Add) opens `CertificateDialog`: Certificate (name, required), Password (password input, optional); Save calls `Certificate/addCertificate` with the form values (no entity, no links, no redirect); the grid reloads on submit | subclass of core `dialog/TabbedFormDialog.mjs` overriding `save(modified, values)` with the custom call: core validates, focuses the first invalid field, blocks a double submit, shows the error and fires `save` (the grid reloads) (`TabbedFormDialog.mjs` 75-110) | port |
| 9 | Row ⋮ | `RowActions` ⋮ menu. **Renew** (confirm; for the row `server` the text says the server restarts and it calls `Server/renewCertificate`, else `Certificate/renewCertificate({certificate: id})`; reloads), **Download certificate** (password prompt "Enter password if required"; OK with an empty field sends `''`, only Cancel stops (`CertificateGrid.js` 196, 246); `downloadCertificate` → blob download of the PKCS#12), **Download profile** (`downloadProfile` → blob download of the `.ovpn`), **Download profile (decrypted key)** (a warning confirm, then the password prompt, then `downloadProfileDecrypted`), separator, **Revoke** (confirm, `revokeCertificate`, reloads). For the `server` row only Renew is shown. No delete, no edit, no double click action | `GridPanel.rowMenuColumn()` + `entityActions: {mayEdit: () => false, mayDelete: () => false, rowMenuItems: record => [...]}` (works without an entity store: no `dialog` turns off double click / Enter, `mayDelete: () => false` makes Delete a no-op before any request, `rowMenuItems` replaces the default items: `grid/GridPanel.mjs` 1355, 2032, 2083, 2159, 2196), `ConfirmDialog.ask()`, `PasswordPrompt.ask()` **with a new `allowEmpty` option** (today `onOk()` refuses an empty value, `PasswordPrompt.mjs` 93; core `TextPrompt` trims, so it does not fit a password: core card W), core `download(windowId, url)` with the blob's `download.php?blob=` URL | port |
| 10 | System settings | `SystemSettingsPanel` (`go.systemsettings.Panel`, iconCls `ic-vpn-key`): an untitled fieldset of 13 EasyRSA fields (DN, Country, Province, City, Organization, Email (`emailAddress` vtype), OU, CN, Key Size, Algo, CA Expire, Certificate Expire, Digest; the numbers are integers ≥ 0), "Client profile" (Remote host, Remote port (default 1194), Remote protocol (default `udp`)), "Notifications" (Notification Email, Warning Days (30), Critical Days (7)); every field has a hint. Settings model: `model/Settings.php` | registry `systemSettings` card with `systemsettings/fields.mjs` (`textField`, `numberField`, `hint()`), Material `icon: 'vpn_key'` only (with an `iconCls` as well the FA class wins, `tab/HeaderButton.mjs` 32) | port |
| 11 | Cron mail | `cron/CheckExpiration.php` mails expiring certificates (backend only) | — | none |

**Icons** (classic glyph per place, from the core Paper theme): Install `app_registration`, Build CA `build`, Server
Config `settings`, Server Log `description`, Start `play_arrow`, Stop `stop`, Status `info`, Add `add`, Renew `edit`,
the two Download items `arrow_downward`, decrypted profile `lock_open`, Revoke `delete`, wait dialog
`hourglass_empty` / `check_circle` / `error`.

**Translations:** the module's `language/en.php` (123 strings) stays; several classic calls use core strings
(`t('Save')`, `t('Add')`, `t('Today')`): in neo `translator('sf', 'openvpn')` falls back to core the same way
(check one per card).

## 2. Dependencies

`getDependencies()` lists only `sf/codemirror`. The views use nothing else.

| Module | What openvpn's views use | In neo | Must be ported first? |
|---|---|---|---|
| sf/codemirror | `go.modules.sf.codemirror.CodeMirrorEditor` (rows 5, 6) | **Covered by core.** `GO.form.CodeField` (`form/CodeField.mjs`) with the main-thread addon `main/addon/CodeMirror.mjs` loads CodeMirror 5 from `views/neo/node_modules` (not from sf/codemirror's vendored copy), modes on demand, `readOnly`, dark theme, a monospace textarea when the library does not load (`docs/neo-core-components.md`) | No. sf/codemirror needs no neo UI: it has no screens of its own. No core editor card is needed; a plain TextArea is not enough either (the classic editor has line numbers and a monospace view that a server config wants) |

**Other modules that use openvpn:** none (grep over sf-mono, amd-mono and core `views/`).

**Data rule.** No schema at all: the module keeps its state in files (`/var/lib/groupoffice/openvpn`, `/etc/openvpn`)
and in core settings. Nothing in neo needs a `neo_*` table.

**Permissions.** Every server call needs `mayManage`. In neo the main view checks
`ModuleRegistry.isAvailable('sf', 'openvpn', 'mayManage')` and shows a
"you need manage permission" empty state instead of a toolbar that only fails. That is stricter than classic (which
showed the panel and failed per call); say so in `PORTING.md`. The System settings card is reached in neo by admins
and by a user who manages a module with a registered settings card (`systemsettings/cards.mjs`
`maySeeSystemSettings()`): card 3 tests it as a non-admin OpenVPN manager too.

## 3. Generic pieces that belong in neo core

Owner rule (2026-11-27, 2026-11-28): generic logic and shared libraries go to neo core. sf/wireguard
(`docs/neo-wireguard-port.md`, analysed in parallel) has the same server toolbar, the same `ProgressDialog`
(its own copy), the same config / log windows and status output.

A Codex review (gpt-6.2-astra) checked this page against the sources; its 9 findings are worked in (blank
password, read flows, json default of classic, no center-only ModulePanel, store lifecycle, settings access,
row menu settled, settings icon, card ids).

| Piece | Today | Core card |
|---|---|---|
| Code editor (rows 5, 6) | core `GO.form.CodeField` exists | none |
| Modal wait dialog around one long server call: icon, indeterminate progress, success state that closes itself (or no success state: close at once, Status), error state that becomes closable (row 4; classic `Ext.MessageBox.wait` / the modules' `ProgressDialog`) | openvpn and wireguard each have a copy | **W** |
| Text window: a maximizable window showing server text, either preformatted (`<pre>`, wraps; install output, status) or in a `CodeField` (`mode`, read-only for the log, editable with a save callback and the wait dialog for the config; the window closes after a successful save, stays open with the server's message after a refused one) (rows 3, 5, 6) | both modules build it inline 4 times | **W** (same card) |
| Password prompt that accepts an empty password (row 9; classic `Ext.MessageBox.prompt` sent `''`) | `PasswordPrompt.onOk()` refuses an empty value; `TextPrompt` trims | **W** (same card): `PasswordPrompt.ask({allowEmpty: true})` |

Not core: the store over `Certificate/get` (a plain neo `Store` filled from one `client.call()` with
`setDataAndFireLoad()`; core `JsonStore` is for legacy routes), the expiry renderers (openvpn only).

## 4. Cards

Every card stays at S or M; each card's browser check compares with `?webclient=classic`, as admin and as a
non-admin user with module access (expect the manage empty state) and, if one exists on the dev db, a non-admin with
manage. The dev container has no OpenVPN server: Install / Start / Stop may fail with the server's message there
(Status answers with `systemctl`'s text in the output window instead); the card proves the flow (confirm → wait →
error state with the message) and, where the container allows it
(`easyrsa` init in `/var/lib/groupoffice/openvpn`), the certificate actions.

**Core** (project groupoffice26-neo, base `neo-ui`):

| Card | Size | Scope | After |
|---|---|---|---|
| W. `neo-ui: wait dialog, text window and empty password prompt for server actions` | M | `GO.WaitDialog.run({appName, windowId, title, text, icon, successText}, () => promise)`: modal, not closable and Escape ignored while running, indeterminate bar; success: check icon, closes itself after ~1.5 s (`successText: null`: closes at once), resolves with the call's result; error: error icon, closable, the error message shown, rejects. `GO.TextWindow.show({appName, windowId, title, width, height, text \| load: () => Promise<String>, mode, save: async text => {}})`: opens at once and fills when `load` answers; `<pre>` (escaped, wrapping) without `mode`, a `CodeField` with it; read-only without `save`; Save runs `save` inside `WaitDialog` and closes on success, stays open on an error; core `Window` maximize tool. `PasswordPrompt.ask({allowEmpty: true})` resolves `''` on OK with an empty field, `null` on Cancel, the value untrimmed. A dev demo page and mocha tests. First users: sf/openvpn, sf/wireguard | — |

**sf** (project `~/Projects/groupoffice26-neo-sf`, base `neo`):

| # | Card | Size | Rows | After |
|---|---|---|---|---|
| 1 | `sf/openvpn: neo main view and certificates` | M | 1, 2, 7, 8, 9: registration, plain-container main view, manage empty state, certificate grid (store lifecycle, client sort of every column, status dot, coloured Valid To), Add certificate dialog (`TabbedFormDialog`), row ⋮ (Renew incl. the `server` row, 3 downloads with password prompt (empty password, Cancel, spaces kept) / warning, Revoke; Delete key and double click do nothing), `views/neo/PORTING.md` from section 1 | W |
| 2 | `sf/openvpn: neo server toolbar` | S | 3, 5, 6: Install (confirm, wait, output window after the success state, grid reload), Build CA, Server Config (opens at once, editable `CodeField`, `txt` mode, refused directive shows the server message), Server Log (opens at once, read-only), Start, Stop, Status (wait closes at once, output window) | W, 1 |
| 3 | `sf/openvpn: neo system settings` | S | 10: the settings card added to card 1's registration (3 fieldsets, hints, integer fields ≥ 0, defaults, e-mail check, `icon: 'vpn_key'`); reached as admin and as a non-admin OpenVPN manager | 1 |

Board card ids: section 7.

## 5. Open points for the owner and the coordinator

- **Manage empty state** (section 2): neo hides the toolbar and grid without `mayManage`; classic showed them and
  failed per call. Expected to be fine (nobody without manage can use the module at all).
- **Expiry thresholds**: the grid keeps classic's fixed 7 / 30 days, not the settings' Warning / Critical Days
  (classic behaviour; changing it is a module decision, not the port's).

## 6. Additions for go:neo-port

These go into the skill (`~/Projects/go-skills/skills/neo-port/SKILL.md`); this task works only in its worktree.

- **Mapping row:** `go.modules.sf.codemirror.CodeMirrorEditor` (`sfcodemirroreditor`) → core `GO.form.CodeField`
  (`mode`, `readOnly`, `editorHeight`); classic without `language` defaults to `json` (highlighting and lint, Save ignores the lint), neo's `json` validates: a
  non-JSON text (a server config) takes `mode: 'txt'`. sf/codemirror needs
  no neo port.
- **Mapping row:** a grid over a custom JMAP method that answers a whole list (`{list: [...]}`, no entity) → a plain
  neo `Store` filled from `client.call()` with `remoteSort: false`; row ⋮ through `entityActions` with
  no `dialog`, `mayDelete: () => false` and `rowMenuItems` (read in `GridPanel.mjs`; proved in openvpn card 1), loaded
  with `setDataAndFireLoad()`.
- **Mapping row:** `ProgressDialog` / `Ext.MessageBox.wait` around one server call and a `<pre>` output window →
  core `GO.WaitDialog` / `GO.TextWindow` (core card W). `Ext.MessageBox.prompt` for a password that may be empty →
  `PasswordPrompt.ask({allowEmpty: true})` (core card W); `TextPrompt` trims.
- **Mapping row:** a `go.modules.ModulePanel` with `layout: 'fit'` and one grid → a plain container as `mainView`:
  core `ModulePanel` always builds west and east.
- **Inventory:** a module whose controllers all require `mayManage` gets a manage empty state in neo, not a toolbar
  that fails per click.

## 7. Board cards

Created 2026-11-30, all `--no-auto` (the coordinator starts them); `--after` follows section 4.

Core: W `20261130-024028-neo-ui-wait-dialog-text-window-and-empty`.

sf: 1 `20261130-024035-sf-openvpn-neo-main-view-and-certificate` (after W),
2 `20261130-024035-sf-openvpn-neo-server-toolbar` (after 1, so after W too),
3 `20261130-024035-sf-openvpn-neo-system-settings` (after 1).
