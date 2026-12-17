# neo test coverage C05: core settings, the checklist

Card `20261217-135334-neo-coverage-c05-core-settings` (plan: `docs/neo-test-coverage.md`). Scope:
`www/views/neo/src/{systemsettings, usersettings, smtp, cron, defaultpermissions, license, oauth}`. The checklist is
the HERE / REPLACED / FIXED rows of `docs/neo-core-member-diff.md` for these classes plus the functions the baseline
coverage run left uncovered; each row names the test that asserts it.

Specs (`www/views/neo/e2e/`): `systemSettingsCore.spec.mjs` (dialog, Search, Notifications, invalid card, Register,
Appearance), `systemSettingsLists.spec.mjs` (Oauth 2.0, Manage system tasks, Authentication allowed groups, Default
permissions), `myAccountSettings.spec.mjs` (My account), `smtpAccounts.spec.mjs` (SMTP list and dialog), helpers in
`settingsHelpers.mjs`. Unit tests: `www/views/neo/tests/coreSettingsLogic.test.mjs`; earlier ones named below.

## System settings dialog and cards

| behaviour | test |
|---|---|
| Core cards in order for an administrator (Appearance, Notifications, ..., Oauth 2.0, Manage system tasks), before the modules' cards (REPLACED `permission` edge, cards.mjs) | systemSettingsCore: "the card list, the card in the address, ..." |
| Which cards a non-admin, a module manager, user/group/custom field managers see (cards.mjs `mayManage`, `maySeeSystemSettings`) | tests/systemSettingsAccess.test.mjs |
| The shown card in the address (`#systemsettings/<card>`, `cardChange`) and the address opening a card | systemSettingsCore: "the card list ..." |
| Cancel / Escape with a change asks "discard your changes?", No keeps the dialog, Yes closes without saving; unchanged it closes without asking | systemSettingsCore: "the card list ..." |
| Save with an invalid field: error text, the invalid card shown and marked in the list, nothing saved | systemSettingsCore: "Save with an invalid field ..." |
| Save: the changed card saved, the dialog closes (`save` event, REPLACED `submit`); several changed cards in one save is not tested | systemSettingsCore: "Search: ..."; systemSettingsLists: "Authentication ..." |
| A saved setting that needs it reloads the page (`reloadOnSave`, `needsReload`) | systemSettingsLists: "Authentication ..." (minimum password length) |
| Phone layout: card list first, card page with back button, invalid mark (REPLACED `phone` edge) | settingsCardsPhone.spec.mjs |
| Settings locked in config.php disabled with a note (`readOnlyKeys`, Panel `loadSettings` HERE) | coreSettingsLogic: "Settings locked in config.php" (a card instance locks no key), with the not-loaded save guard |
| General: PDF font, translation spreadsheet (FIXED) | settingsDetails.spec.mjs (card `20261217-110830-neo-core-settings-details-debug-warning`) |
| Search: an unchecked item lands in `searchExcludedEntities`, checked again it leaves it; the others stay (REPLACED entity `Module`) | systemSettingsCore: "Search: ..." |
| Notifications: "None" (stored null) turns off "Verify SSL certificate"; Send test message uses the typed server, reaches the system address (mailpit); a dead port reports "Failed to send message to ..." | systemSettingsCore: "Notifications: ..."; saving "None" as null: coreSettingsLogic "System settings → Notifications" |
| Appearance: a typed colour previews on the page, Cancel removes the preview; a logo upload takes images only, shows it, Reset removes it | systemSettingsCore: "Appearance: ..." |
| Authentication: allowed group added with its IP pattern, listed by group name, deleted after the standard confirmation (REPLACED "Confirm delete") | systemSettingsLists: "Authentication ..." |
| Lookup lists (amd modules' `systemSettings.lookups`): search, sort, permission gates, defaults, dialog title, reload of the other lists | tests/lookupSettings.test.mjs, actionTableGrid.spec.mjs (dev demo) |
| EntityListPanel: search and sort to the store, paging of 40, push changes, Edit / Delete row menu (HERE) | tests/entityListPanel.test.mjs, actionTableGrid.spec.mjs; systemSettingsLists: "Oauth 2.0 ..." (row menu Delete) |

## Oauth 2.0, system tasks, default permissions, license, SMTP

| behaviour | test |
|---|---|
| Oauth 2.0: add client, two redirect URIs as a list and one as a string, secret only and required for a new confidential client, kept on edit; list shows the URIs; ⋮ Delete | systemSettingsLists: "Oauth 2.0 ..."; coreSettingsLogic: "Oauth 2.0 client" |
| Manage system tasks: add a job (new job at every minute, job list from the server), a wrong time refused with the server's text (no HTML), edit by double click, enable, Delete in the toolbar with "Are you sure you want to delete '<name>'?"; a module schedule is not deleted by Delete (no question) and opens its own dialog with its expression | systemSettingsLists: "Manage system tasks ..."; coreSettingsLogic: "Manage system tasks" |
| Run times as user date/time, Enabled Yes/No, long errors cut with the whole text in the tooltip, the "cron not running" warning | coreSettingsLogic: "Manage system tasks" |
| Default permissions: intro text (HERE), one row per ACL entity sorted by title, "Set default permissions: <title>", a group added is saved in the entity's `defaultAcl`, opened again shows it, Cancel with a change asks, "Reset all" asks first and No changes nothing | systemSettingsLists: "Default permissions ..." |
| Default permissions of new groups from the Groups card | C11 (`coreGroups.spec.mjs` area) |
| Register (license): the saved key, "Get license now", empty key "Please enter the license key", an invalid key reported and nothing saved, Later closes; "No thanks" and the trial page are not tested (they change the card's license state or open an external site) | systemSettingsCore: "Register: ..." |
| SMTP accounts (used by sf/mailqueue): new account defaults (587, TLS, certificate checked), "None" null and no certificate check, test message to the sender (mailpit) with the unsaved values, "Failed to send message to ..." for a dead server, save, search, edit by double click, Delete; reload after its own save (REPLACED `entityStore`) | smtpAccounts.spec.mjs; tests/smtpGrid.test.mjs (search, sort, late answers) |
| FIXED here: the SMTP account dialog threw in `construct()` (form listeners before the form existed) and never opened; the listeners are set in `onConstructed()` | smtpAccounts.spec.mjs; coreSettingsLogic: "SMTP account dialog" |
| FIXED here: an option with the id '' ("None", "Automatic") of a GO.form.LocalCombo showed an empty field after load (neo `Text.reset('')` makes it null); `LocalCombo.reset()` keeps the option | coreSettingsLogic: "Options with the id ''"; systemSettingsCore "Notifications", smtpAccounts (the loaded "None") |
| SMTP account combo: label, "name: address" options, server text search (HERE, FIXED) | tests/formFieldDetails.test.mjs (card `20261217-110825-neo-core-small-form-field-details-blobfi`) |

## My account

| behaviour | test |
|---|---|
| Plain user: no "Login enabled", no disk quota; administrator: both, "Force password change", and the Visible to card on the personal group (HERE `permission` edge) | myAccountSettings: "Account: ...", "Account as an administrator ..." |
| Passwords must match ("The passwords didn't match"), Generate password fills both and shows it once, typing hides it | myAccountSettings: "Account: ..." |
| A plain user changing the password gives the current one; a wrong one: "The current password you entered was incorrect" (REPLACED "Invalid password"), nothing changed | myAccountSettings: "Account: ..." |
| App passwords: a protocol is required, the secret shown once (HERE) | appPasswordProtocol.spec.mjs (card `20261217-111325-neo-core-app-password-requires-a-protoco`) |
| Authorized clients: last seen first, only changed statuses sent, Logout all sends an empty map (HERE states New / Allowed / Denied); the sessions really ending is not tested (it would log out the test user) | coreSettingsLogic: "Authorized clients" |
| Notifications: "Mute all sounds" turns off the other two, saved, still so after loading (HERE "Mail reminders") | myAccountSettings: "Notifications: ..." |
| Look & feel: colour scheme previews at once, Cancel puts back the saved one; a regional setting reloads the page with it | myAccountSettings: "Look & feel: a new date format ..." |
| Look & feel: "Reset windows and grids" asks, No keeps all, Yes resets and reloads (REPLACED rpc `maintenance/resetState`) | myAccountSettings: "Look & feel: Reset ..." |
| "Show confirmation dialog on move" hint, "Capital after punctuation" (FIXED) | settingsDetails.spec.mjs, tests/settingsDetails.test.mjs |
| Main menu mode and phone bottom bar saved on Save, not on Cancel | phoneNavSettings.spec.mjs |
| Server field helpers of the authenticator modules (None as null, lower-case domains) and module / entity titles | coreSettingsLogic |
