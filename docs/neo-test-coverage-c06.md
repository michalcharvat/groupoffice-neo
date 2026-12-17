# neo test coverage C06: core view, component, dialog, tab, plugin

Card `20261217-135334-neo-coverage-c06-core-view-component-dia`, part of `docs/neo-test-coverage.md`. Scope:
`www/views/neo/src/{view,component,dialog,tab,plugin}` (33 files). The checklist is the HERE / REPLACED / DONE rows
of `docs/neo-core-member-diff.md` whose neo side is a file of the scope, plus the functions the coverage report listed
as uncovered. Each row names the test that asserts the behaviour (unit tests in `www/views/neo/tests/`, e2e specs in
`www/views/neo/e2e/` and the modules' `views/neo/e2e/`).

New in this card: unit `periodPicker`, `descriptionListUploadPanel`, `oauthConsentOverwrite`, `dragDropFileInput`,
`dialogDragZone`, more cases in `textPrompt` and `tabbedFormDialogPermissions`; e2e `aboutDialog`,
`oauthConsentExpired`, `splitterState`, `appLauncherKeys`, `recipientPickerSelect`, the Copy step of
`appPasswordProtocol`, the "Escape during a resize" test of `windowTools` (left open by C01).

## Member diff rows

| class → scope file | behaviour | test |
|---|---|---|
| go.Uploader → component/UploadPanel | upload progress: total %, "{finished} of {total} files", a row per file, "Failed", abort one / Abort all | tests/descriptionListUploadPanel |
| go.systemsettings.Dialog, go.usersettings.UserSettingsDialog → tab/SettingsCards | phone: the card list first, a card page with a back button; an invalid card marked in the list | e2e/settingsCardsPhone |
| go.users.SelectDialogPanel, go.users.UserGrid, go.util.SelectDialog → view/RecipientPicker | Users tab searched (`query` → `searchText`), a group narrows it, "Add selected", "Add all results" with the count, a contact from the Contacts tab; `select` {recipients} fills the field | e2e/recipientPickerSelect; community/addressbook e2e/recipientPicker (address book tree, group, type, saved filters) |
| go.users.SelectDialogPanel → view/RecipientPicker | `selectsingle` → double click in a `singleSelect` picker | no carrier in the core e2e (email UnknownRecipientsDialog, M05) |
| go.usersettings.AppPasswordsPanel → view/SecretDialog | the secret read-only and selected, "Copy" puts it on the clipboard and says "Copied!", "Close" | e2e/appPasswordProtocol |
| MainLayout.js → view/AppLauncher | "Module name" search + Enter opens the first module; arrow keys, Home / End, Tab inside, Escape and a click outside close it, focus back on the button | e2e/appLauncherKeys; e2e/mainLayoutShortcutsOffline (Ctrl+Shift+M) |
| form/PlainField.js → component/DescriptionList | `htmlEncode`: text escaped by default, `{html}` trusted; e-mail values open the composer by click, Enter or Space; empty lines left out | tests/descriptionListUploadPanel |
| legacy:form/UploadFile.js → component/UploadButton | `Browse` text, `max` → `multiple: false`, one `files` event per choice, `setDisabled` | tests/folderUpload, menuList; e2e/realComponentControls; tests/dragDropFileInput (FileInput attributes and `files`) |
| legacy:windows/TabbedFormDialog.js → dialog/TabbedFormDialog | `addPermissionsPanel` (card 20261217-110826), `submit` → `save` event, closeOnSave, legacy `validationErrors` marked with the message, invalid form not saved | tests/tabbedFormDialogPermissions; legacy/summary e2e/summary |
| goui DatePicker → component/DatePicker | month and year lists, week numbers (card 20261217-111936), `selectRange` | tests/datePicker; e2e/datePickerLists |
| GOUI Window.alert/confirm/prompt → view/ConfirmDialog, view/TextPrompt | `ConfirmDialog.alert/ask/choose`, Enter / Escape; `TextPrompt.ask`: Ok, Enter, Cancel, required, validator, multiline | tests/confirmDialog, textPrompt; e2e/confirmDialogKeys |
| go.Window `resizable` → plugin/DialogResizable | a corner drag resizes, remembered under `stateId`; Escape during a resize cancels it without closing the window, the next Escape closes it | e2e/windowTools; tests/windowBase |
| go.Window header drag → view/DialogDragZone | a dialog moves without a jump; a dialog with "Open in new window" dragged out past half becomes a browser window following the pointer, back over 60 % it returns, a blocked popup stops at the edge, released while opening it stays | e2e/window; tests/dialogDragZone |
| GOUI Image.showWindow() → view/ImageWindow | a click on an image of a note opens it large | community/notes e2e/notesDetailDialog |
| GOUI splitter() → component/Splitter | a drag resizes the panel live, the size is saved per user and restored after a reload | e2e/splitterState |
| GOUI OAuthConsent → view/OAuthConsentDialog | the application, its scopes and the return host (escaped), the localhost warning, module panels (data, validate, a failing panel leaves only Deny), Deny / Allow post the decision once, a failed post enables the buttons again; an expired request says so | tests/oauthConsentOverwrite; e2e/oauthConsentExpired |
| legacy files overwrite question → view/OverwriteDialog | Yes / Yes to all / No / No to all / Cancel answers; the files not stored listed as text | tests/oauthConsentOverwrite; tests/filesPanel (storeInFolder) |
| core drag and drop → component/dragDrop | drop root attributes, only its own drag events, desktop folders as `subfolder`, `dropInGroups()` | tests/dragDropFileInput; tests/folderUpload |
| GO.MainLayout "About {product_name}" → dialog/AboutDialog | version and copyright for everyone, the usage of the instance only for an administrator, Close | e2e/aboutDialog |
| GOUI picker/MonthPicker, WeekPicker → component/MonthPicker, WeekPicker | 12 months / 52-53 ISO weeks of the shown year, ‹ › change the year, a pick fires `select` with the first day | tests/periodPicker |

Cards with their own tests in this scope: `20261217-110826-neo-core-permissions-tab-helper-for-lega`
(TabbedFormDialog permissions), `20261217-111936` (DatePicker lists, week numbers).

## Uncovered functions (step 1) and what asserts them now

After this card (unit + the scope specs, see `docs/neo-test-coverage.md`), still uncovered and why:

| file: function | why | where it is (or will be) asserted |
|---|---|---|
| AppLauncher: launchRowItem, onRowDrop, onRowDragHover, onTileDragStart/End, seeThrough, setMainMenuMode | the row above the tiles and dragging a tile onto it exist only with a main view extension (sf/workspaces); the "list" main menu mode is My account → Look & feel | sf S03 (workspaces); C05 (Look & feel) |
| RecipientPicker: members, list tabs, address book search / check, saved filter | the contact and user list tabs need the business newsletters module (not in the neo package); the address book side is the addressbook spec's | community/addressbook e2e/recipientPicker; the run of `recipientPickerSelect` in the measurement stopped after its first Add selected found no selected row (fixed after, it passes now), so `finish` and `addAll` count as uncovered in the numbers |
| CanvasJS, ChartJs wrappers: updateChart, events, load errors | the CanvasJS library comes from sf/canvasjs; chart updates are BasicChart / Chart behaviour | C12 (chart) |
| DatePicker onLeave, Video, FileInput / UploadButton anonymous handlers | a pointer leaving the picker during a range drag; camera switching (dev WebRtc demo); main-thread addon promises | logic in tests/datePicker, webRtc; no user path in a carrier screen |

