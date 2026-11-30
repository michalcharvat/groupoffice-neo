# neo: sf/ntfy port, analysis and card split (2026-11-30)

The owner decided on 2026-11-30 to port sf/ntfy, sf/openvpn, sf/wireguard, sf/mcp and sf/chat (each has its own
analysis). This page holds the ntfy analysis; the work is in the board cards under "Cards". The models are
`docs/neo-portcall-port.md` and `docs/neo-crew-port.md`. Module code goes to the sf-mono branch `neo`
(`~/Projects/groupoffice26-neo-sf`); core neo pieces go to `neo-ui` in this repository.

Sources read:

- `sf/ntfy/views/extjs3`: 8 files, about 35 KB (`Module.js`, `SystemSettingsPanel.js`, `UsersGrid.js`,
  `UserDialog.js`, `MapUserDialog.js`, `SendDialog.js`, `TopicField.js`, `UserSettingsPanel.js`)
- `sf/ntfy/Module.php` (no `getDependencies()`), `controller/Ntfy.php`, `controller/Account.php`,
  `model/Account.php`, `model/Settings.php`, `model/UserSettings.php`
- GO.neo: `ModuleRegistry.mjs` (settings keys, `available`), `systemsettings/cards.mjs` + `Dialog.mjs` + `Panel.mjs`,
  `form/PasswordGeneratorField.mjs`, `util.mjs` (`callto()`), `clipboard.mjs`, addressbook `view/ContactDetail.mjs`,
  community/notes and community/maildomains `views/neo` as settings-card models

A Codex review (gpt-6.2-astra) checked this page against the sources; its 8 findings are worked in (card C, a
per-card permission check, was dropped: ntfy needs none). Nothing was run in a browser. Points marked "unverified"
are for a card to prove first.

## 1. Inventory by behaviour

ntfy has no main view: it adds two settings cards and one item to the contact phone menu.

| # | Area | Behaviour (ExtJS source) | GO.neo | Class |
|---|---|---|---|---|
| 1 | Registration | `go.Modules.register('sf','ntfy')`: title, one system and one user settings panel, entity `SfNtfyAccount` with a `user` relation (`Module.js`). No main view, no routes, no portlets | `ModuleRegistry.register({package:'sf', name:'ntfy', capability:'go:sf:ntfy', userSettings, systemSettings})` without `mainView` (registry header: "a module without a mainView only adds settings cards") | port |
| 2 | User settings | Card "ntfy" (`ic-notifications`), fieldset "My channel" with `ntfySettings.topic` (a dotted User property, saved by `User/set`) and a hint (`UserSettingsPanel.js`) | `userSettings: {title, icon: 'notifications', panel}`; a Container with a `name: 'ntfySettings.topic'` field as community/notes `SettingsPanel.mjs` | port |
| 3 | Topic field | Text field with a refresh trigger: `sf/ntfy/Ntfy/generateTopic` returns a new topic (server-side prefix and uniqueness), set as the value and `change` fired so Save enables (`TopicField.js`). The server refuses a topic in use or with bad characters (`UserSettings::internalValidate`): the error must show on the field | module `TopicField` over neo TextField with a trigger, built as core `PasswordGeneratorField` (its trigger class pattern) but with the Material `refresh` glyph (core's trigger is `fa fa-rotate`) and classic's "no generate while disabled / read-only"; the value change must mark the form modified. The server error comes back nested (`ntfySettings` → `validationErrors.topic`, `Property.php` has-one save) and neo `EntityPanel.showServerErrors()` matches only the top-level key, so it would be an unmapped message | port + core card **N** |
| 4 | System settings visibility | `hasPermission: go.User.isAdmin`: every call in the card needs admin (`Ntfy::requireAdmin()`, `Account::getPermissionLevel()`) | neo shows a module's card to admins and `mayManage` holders (`systemsettings/cards.mjs` `mayManage()`); ntfy's `rights()` returns only `maySend` (it replaces core's `['mayManage']`), so nobody but an admin passes: the existing filter is enough. Check as a `maySend` holder | port |
| 5 | Server mode | Select "Server mode": public (ntfy.sh) / own. Public hides the Server fieldset and the Users tab and shows a note; own shows them; applied on load and on pick (`SystemSettingsPanel.js` `applyMode`) | `selectField()` of `systemsettings/fields.mjs` + show / hide on change and after load | port |
| 6 | Topic prefix | "User topics" fieldset with `userTopicPrefix` and a hint, always shown | `textField()` + `hint()` | port |
| 7 | Server fieldset | `url` (vtype url), `username`, `password`. The password loads blank (never sent to the browser); classic submits only dirty fields, so an untouched password keeps the stored one. **Trap:** `Settings::setPassword('')` stores null, so a save that sends an empty password wipes it | `textField()`s with a password input type and a URL check; core `systemsettings/Panel.mjs` `save()` sends only `getModified()` (unverified for a password field that loads blank: prove it in the card, starting from a SAVED own mode with working credentials, save once with only the URL changed and Test again) | port |
| 8 | Test connection | Button: `sf/ntfy/Ntfy/test` with the unsaved url / username / password; result label "Connection successful (n users)" or `result.error` / the JMAP message. The controller reads the SAVED mode: while public is saved it answers success without contacting a server (no `userCount`), and the user calls need saved own mode too (`requireOwnMode()`) | Button + a text component; the call through `client.call()` | port |
| 9 | Send message (button) | "Send message" in the first fieldset opens `SendDialog` (only place it opens; the card itself is admin-only) | Button → module `SendDialog` | port |
| 10 | Send dialog | Topic (required), title, message, priority (1-5, default 3), tags, tap action URL, attachment label; toolbar Attach file (`go.util.openFileDialog`, auto upload → `blobId`), Remove attachment, Send. Send needs a message or an attachment (marks message invalid), calls `sf/ntfy/Ntfy/send` with Send disabled while it runs, toast "Message sent", closes; error → error dialog. One file only: after the upload the label shows its name and Remove shows; Remove clears both (`SendDialog.js`) | `GO.Window` with fields, `SelectField` for priority, core `UploadButton` with `multiple: false` and `autoUpload` (`upload` event), `Notify.mjs` | port |
| 11 | Users grid | Tab "Users" (own mode only): `SfNtfyAccount` store sorted by `ntfyUsername`, columns Username, GO user (`user.displayName` through the relation), search (`text`: `Account::textFilterColumns()`), Add, ⋮ Change password / Map to GO user / Delete user (all off without a username), double click → map. DEL key delete is off on purpose (it would drop the mapping row and leave the server account) (`UsersGrid.js`) Rows exist only for accounts linked to a GO user: creating a server user without a GO user adds no row; deleting a linked server user keeps the row (GO user and topic stay) with the username cleared and the row actions and double click off (`Ntfy.php` `createUser` / `deleteUser`) | `GO.grid.GridPanel` + `JmapStore` + Model with the `user` relation (`Relations.mjs`), `GO.grid.ListToolbar` search, `rowMenuColumn()` with module menu items. **Trap:** core's row-menu wiring also binds the Delete key to `deleteRecords()` (`GridPanel.mjs` `deleteKey`): switch it off, it is exactly the destroy classic disables | port |
| 12 | Add user / Change password | One dialog, two modes: create (username, password, optional GO user combo "Not linked") → `Ntfy/createUser`; password (username fixed) → `Ntfy/setPassword`; Enter submits; Save disabled while the call runs; on success reload the grid and close, on failure the server message (`UserDialog.js`) | `GO.Window` + fields, core `PrincipalCombo` (users only) | port |
| 13 | Map to GO user | User combo prefilled with the current user (may be empty = unlink) → `Ntfy/mapUser`; Enter submits, Save disabled while it runs, success reloads and closes, failure shows the server message (`MapUserDialog.js`) | `GO.Window` + `PrincipalCombo` | port |
| 14 | Delete user | Confirm "Are you sure you want to delete this user from the ntfy server?" → `Ntfy/deleteUser` (removes the server account and the mapping) → reload | `ConfirmDialog.ask()` + call | port |
| 15 | Contact phone menu | `initModule` replaces `go.util.callto` for `entity: 'Contact'`: with the stock handler it shows its own menu Call / Copy to clipboard / Send to my phone; when another module (amd/voip, itandgeneral/voipurl) replaced `callto`, it injects "Send to my phone" into that module's menu by patching `Ext.menu.Menu.prototype.showAt` for one call. The item calls `Ntfy/sendCallToMe` with `{number, name}` and flies out "Sent to your phone" (`Module.js`). Classic addressbook passes the number with everything but digits and `+` stripped (`ContactDetail.js` 130), so Call, Copy and Send all use that form | neo addressbook `ContactDetail.mjs` calls `callto()` directly on a phone click (with the stored number), with no menu and no hook for modules | core card **H**, then module card 4 |
| 16 | Unused API | `Ntfy/grant`, `Ntfy/revoke` have no classic UI (used by the server side / AI tools only) | — | nothing to port |
| 17 | AI tools | `tool/NtfyNotifyTool`, `ContactSendToPhoneTool` (sf/aiassistant) | backend only | nothing to port |

Icons (classic glyphs; outlined Material Symbols in neo): both cards `ic-notifications` → `icon: 'notifications'`
(both settings dialogs take a Material `icon`), Add
`add`, ⋮ `more_vert` (core), Change password `vpn_key`, Map to GO user `person`, Delete `delete`, Attach file
`attach_file`, Remove attachment `close`, topic trigger `refresh`, phone menu Call `phone`, Copy `content_copy`,
Send to my phone `notifications`.

Permissions per action: the system card and everything in it (rows 5-14) need GO admin; Send in the dialog needs
admin or `maySend` (`requireSendPermission()`), but the dialog is only reachable from the admin card, as in classic.
The user card and the phone item are for every user with the module; `sendCallToMe` checks the user's own topic on
the server.

## 2. Dependencies

`Module.php` declares no `getDependencies()`. The views use:

| Module | What ntfy uses | In neo | Must be ported first? |
|---|---|---|---|
| core users | `go.users.UserCombo` (rows 12, 13), `User` relation for the grid | `PrincipalCombo.mjs`, `User/get` | No |
| community/addressbook (undeclared, guarded by `entity === 'Contact'`) | the contact phone menu (`go.util.callto`) | neo UI exists, but no phone menu hook | core card H |
| amd/voip, itandgeneral/voipurl (optional, other modules' `callto` overrides) | ntfy adds its item to their menu | no neo UI | No: core card H gives them the same hook when they are ported |
| sf/aiassistant (optional, backend) | AI tools | backend only | No |

Nobody else uses ntfy's views.

**Data rule.** Nothing new is stored: the topic is the existing `User.ntfySettings` property, the server
settings the module's `Settings`, the accounts the existing `SfNtfyAccount` entity, all through the JMAP calls the
classic client makes. No `neo_*` table is needed.

## 3. Generic pieces that belong in neo core

| Piece | Today | Core card |
|---|---|---|
| Server validation errors of a has-one / nested property reach the dotted field (row 3: `ntfySettings` → `validationErrors.topic` onto `ntfySettings.topic`) | `form/EntityPanel.mjs` `showServerErrors()` matches the top-level key only: the error is listed as unmapped | **N**: `neo-ui: nested server validation errors onto dotted fields` |
| A menu on contact phone numbers that modules add items to (classic: modules replace `go.util.callto`, row 15) | `ContactDetail.mjs` calls `callto()` on a click | **H**: `neo-ui: contact phone number menu with module actions` |

## 4. Cards

Every card stays at M or below; each card's browser check compares with `?webclient=classic`, as admin and as a
non-admin user with the module (and once as a `maySend` holder, who must not see the system card). ntfy server: the dev
container has none; a card that needs one uses public mode (ntfy.sh) for Send, and a local
`docker run binwiederhier/ntfy serve` for own mode only if the owner agrees (unverified).

**Core** (project groupoffice26-neo, base `neo-ui`):

| Card | Size | Scope | After |
|---|---|---|---|
| N. `neo-ui: nested server validation errors onto dotted fields` | S | `EntityPanel.showServerErrors()` walks a nested `validationErrors` (has-one / property save failure: `{ntfySettings: {validationErrors: {topic: …}}}`) and marks the field named `ntfySettings.topic`; anything not matched stays in the unmapped list. Mocha test with a nested error; check a user settings card in the browser (a dotted field of another module or ntfy card 1) | — |
| H. `neo-ui: contact phone number menu with module actions` | S | New registry key (e.g. `phoneActions: [{text, icon, handler: ({entity, id, number, name}) => …}]`, read from accessible modules). With module items, a phone click in addressbook `ContactDetail.mjs` opens a `GO.menu.List` at the link: Call (`callto()`), Copy to clipboard (`clipboard.mjs` `writeText()` + notify) and the module items; without any it calls as now. The phone link gets an id to anchor the menu; handlers get the number stripped to digits and `+` (as classic `ContactDetail.js` 130, `telUrl()` form). Keyboard (Enter) opens it too. Test with a demo action; document the key | — |

**sf** (project `~/Projects/groupoffice26-neo-sf`, base `neo`):

| # | Card | Size | Rows | After |
|---|---|---|---|---|
| 1 | `sf/ntfy: neo registration and user settings` | S | 1-3: `views/neo/Index.mjs`, user card with `TopicField` (generate trigger, server validation error shown on the field, Save after a generate), `views/neo/PORTING.md` from section 1 | N |
| 2 | `sf/ntfy: neo system settings card` | M | 4-10: card (admin only through the existing filter), mode select with show / hide, prefix, server fieldset (password kept when untouched: prove it), Test connection, Send message dialog with one attachment | 1 |
| 3 | `sf/ntfy: neo Users tab in system settings` | M | 11-14: Users grid in own mode (search, GO user names, Add, ⋮, double click, no Delete key, the unlinked / deleted row states), Add user / Change password dialog, Map to GO user, Delete user | 2 |
| 4 | `sf/ntfy: neo Send to my phone on contact phones` | S | 15: `phoneActions` item calling `Ntfy/sendCallToMe`, "Sent to your phone" notify, error notify (user without a topic) | H, 1 |

## 5. Open points for the owner and the coordinator

- **ntfy server for the walks** (section 4): own mode (Users tab, Test connection) needs a reachable ntfy server
  with an admin user. Options: a throwaway local container, or a test server the owner names.
- **Classic's menu injection into amd/voip / voipurl menus** (row 15): in neo both are classic-only; once ported
  they register their own items under the same core key instead of replacing `callto`.

## 6. Additions for go:neo-port

- **Mapping row:** classic `go.systemsettings.Panel` `hasPermission()`: neo has no per-card check; registry
  `available` gates the whole module (its user cards and hooks too). First check the module's `rights()`: one that
  drops `mayManage` (ntfy) is admin-only already through `systemsettings/cards.mjs` `mayManage()`.
- **Trap:** a has-one user property (`ntfySettings.topic`) answers a validation error nested under the property
  name; neo maps it only after core card N.
- **Trap:** `rowMenuColumn()` wiring also binds the Delete key to `deleteRecords()`: a grid whose classic delete
  was off (`enableDelete: false`) must switch it off.
- **Mapping row:** a module that replaces `go.util.callto` (or patches the menu another module shows) → core phone
  menu key (core card H), not a monkey patch.
- **Trap:** a settings property whose setter turns '' into null (ntfy `Settings::setPassword`) relies on classic's
  dirty-only submit; prove that the neo card sends only modified fields before calling it done.

## 7. Board cards

Created 2026-11-30, all `--no-auto` (the coordinator starts them); `--after` follows the tables in section 4.

Core: N `20261130-023907-neo-ui-nested-server-validation-errors-o`,
H `20261130-023907-neo-ui-contact-phone-number-menu-with-mo`.

sf: 1 `20261130-023928-sf-ntfy-neo-registration-and-user-settin`, 2 `20261130-023928-sf-ntfy-neo-system-settings-card`,
3 `20261130-023928-sf-ntfy-neo-users-tab-in-system-settings`, 4 `20261130-023929-sf-ntfy-neo-send-to-my-phone-on-contact`.
