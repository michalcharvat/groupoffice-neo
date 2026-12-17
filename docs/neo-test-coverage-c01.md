# neo test coverage C01: core root files (`www/views/neo/src/*.mjs`)

Card `20261217-135334-neo-coverage-c01-core-core-root-files`, part of `docs/neo-test-coverage.md`. The checklist is
the HERE / REPLACED / FIXED rows of `docs/neo-core-member-diff.md` whose neo side is a root file, plus the functions
the coverage report listed as uncovered. Each row names the test that asserts the behaviour (unit tests in
`www/views/neo/tests/`, e2e specs in `www/views/neo/e2e/` and the modules' `views/neo/e2e/`).

New in this card: unit `mailComposer`, `badges`, `popup`, `formatRootGaps`, `moduleRegistryLogin`; e2e
`lookAndFeelTheme`, `windowTools`, `principalCombo`, `navGridSearch`.

## Member diff rows

| class → root file | behaviour | test |
|---|---|---|
| go.Modules → ModuleRegistry | `getConfig` → `get(name)` returns the registered config | tests/moduleRegistryEntities, badges, mailComposer |
| go.Modules → ModuleRegistry | `addPanel` → registry `mainView`, opened by the shell | tests/mainViewAvailable, moduleRegistryReplaces; e2e/moduleDeepLinks |
| go.Modules → ModuleRegistry | `hasPermission(level)` → `userRights()`, `isAvailable(pkg, name, right)` | tests/links ("userRights() / isAvailable() read the module rights of the session"); e2e/moduleRights |
| AuthenticationManager → ModuleRegistry | `register` of a 2FA login panel → `loginPanels`, `getLoginPanel(id)` | tests/moduleRegistryLogin |
| GO.ModuleManager → ModuleRegistry | `moduleReady` / `moduleconstructed` → `register()` hooks, `callHook()`; a failing module does not stop the others | tests/textFieldHook, mainViewAvailable, moduleRegistryLogin (`init()` onLogin, `loadMainViewExtensions()`) |
| go.NavGrid → NavGrid | `rowMenu` (replaces hideMenuButton / initRowActions / beforeshowmenu) | tests/navCheckList, coreComponents3 |
| go.NavGrid → NavGrid | `selectionChange {ids}`, `getCheckedIds()`, `setCheckedIds(ids, silent)` (replaces filteredStore …) | tests/navCheckList; e2e/navGridSavedSelection, gridLoadMaskKeys |
| go.NavGrid → NavGrid | `listConfig` (replaces nameRenderer / initColumns) | tests/navCheckList ("merges a listConfig selection model") |
| go.NavGrid → NavGrid | FIXED `selectFirst`, `saveSelection` + `stateId`, `selectAllButton: false` (card 20261217-110824) | tests/navCheckList (selectFirst / saveSelection rows); e2e/navGridSavedSelection |
| go.NavGrid → NavGrid | `singleSelect` | tests/navCheckList (single select block) |
| go.NavGrid → NavGrid | search button: filters the list (store text filter), checks hidden by a search stay, clearing shows the same rows again | e2e/navGridSearch; tests/navCheckList ("keeps checked rows hidden by a search") |
| go.NavMenu → NavMenu | `createItemContent` (icon, name, badge, gear; a gear click keeps the selection) | tests/navMenu, badgeColor; `singleSelect` and `emptyText` are neo list configs without an own test here |
| go.PasswordPrompt → PasswordPrompt | `ask()` resolves the password, null on Cancel; Enter / Ok; "Required field"; `allowEmpty` | tests/waitDialog (PasswordPrompt block); community/notes e2e/notesEncryption |
| go.Window → Window | `resizable` (DialogResizable) and a resize remembered under `stateId` | e2e/windowTools; tests/windowBase (resize proxy) |
| go.Window → Window | `closeAction` → close always destroys; owner closes its dialogs | tests/windowBase; e2e/window |
| go.Window → Window | `autoSize`, phone: larger than the page → moved and shrunk to fit, centred | e2e/window (1280x800 and 420x700); tests/windowBase (centring) |
| go.Window → Window | `maximizable`: Maximize tool and header double-click | e2e/windowTools |
| go.Window → Window | `keys` merge (inherited Escape kept, null drops a binding) | tests/windowBase; Escape during a resize cancels it without closing, the next Escape closes: e2e/windowTools (C06); Escape with the focus on the body has no test yet |
| GOUI Window → Window | `beforeclose` → `close()` overrides; `Window.alert/confirm/prompt` → ConfirmDialog; `Window.error` → `notifyError()` | tests/confirmDialog, detailPanel, entityActions; tests/clientTransportErrors (toast) |
| go.util → util / Mail / Format | `showComposer` (e-mail composer or mailto:, desktop composer setting, loadUrl) | tests/mailComposer |
| go.util → util | `callto`, `streetAddress` map URL per platform, `parseEmail` | tests/coreHelpers |
| go.util.Format → Format, DateUtil | date and time format texts (usersettings, scope C05) | C05 |
| GO.util.format → Format | `yesNo` (grid renderers, scope C04) | tests/formatHelpers |
| GO.form.SelectUser → PrincipalCombo | users only (`principalEntity: 'User'`), avatar of the pick, typing drops the pick, value is the user id | e2e/principalCombo |
| GO.state.HttpProvider → State | `setState` (local + batched server save), `core/Webclient/saveState`, reset | tests/serverState; e2e/lookAndFeelTheme (reset) |
| GO.ErrorDialog → Notify | `notifyError()` toast with the error's message and title | tests/clientTransportErrors ("notifyError title"), mailComposer |
| GO.dialog.PasswordDialog → PasswordPrompt | `buttonpressed` → Promise | tests/waitDialog |
| GOUI DateInterval / DateTime → DateUtil, Format | durations, `parseDate`, `dayNames` / `monthName` | tests/coreDateIntervalPatch, timeZone |
| core MediaWindow → util | audio / video in a window (card 20261217-111937) | tests/gouiShellDetails, filePreview |
| core Markdown → Markdown | image aspect ratio; sanitised Markdown; HTML content with blob images | tests/markdownImages, formatRootGaps |
| User.js → Format, Preferences | user formats; `theme` → `applyTheme()` live preview, back on Cancel | tests/timeZone, formatHelpers; e2e/lookAndFeelTheme |

Cards with their own tests in this scope: `20261217-110824-neo-core-navgrid-selectfirst-saveselecti` (NavGrid
selectFirst / saveSelection / selectAllButton, merged), `20261217-111937-neo-core-lift-calendar-s-local-date-patc`
(DateUtil durations and parsing, MediaWindow, Markdown images).

## Uncovered functions (step 1) and what asserts them now

| file: function | behaviour | test |
|---|---|---|
| Badges: start, stop, refresh, set, get, text, onChange | counts on start, again on a pushed change of the module's entities, one count at a time, dropped on logout, 99+ | tests/badges |
| Mail: useDesktopComposer, showComposer, mailtoFromConfig, addressList, mailtoUrl, mailto | composer vs. mailto:, the address list, a blocked window | tests/mailComposer |
| Popup: openPopup, adopt, cancelPopup, closePopup | popup URL and position, adopt once, timeout closes, blocked popup | tests/popup |
| Format: getDay, getSeconds (toWall), fileSize, sanitizeHtml entity decoding | weekday / seconds of an instant in a zone, sizes, encoded `javascript:` dropped | tests/formatRootGaps |
| Markdown: contentToHtml | Markdown vs. HTML content | tests/formatRootGaps |
| ModuleRegistry: getLoginPanel, init, loadMainViewExtensions | see member rows | tests/moduleRegistryLogin |
| NavGrid: search | see member rows | e2e/navGridSearch |
| Preferences: applyTheme, clearState | live theme preview, reset of the stored state | e2e/lookAndFeelTheme |
| PrincipalCombo: setPrincipal, afterSetHidden, updateInputValueFromValue, updateValueFromInputValue | avatar follows the pick, typing drops it | e2e/principalCombo (getHiddenState, a read-only field made editable without a pick, has no test) |
| Window: maximize, onHeaderDblClick, executeHeaderAction, restoreSize, onResized | maximize / restore, remembered size | e2e/windowTools |

## Left to other cards, and why

| file: function | behaviour | where it gets its test |
|---|---|---|
| clipboard: copyOnClick, copyClickedValue, setCopyValue, writeImage, readText | click-to-copy of a hidden custom field value in a detail or grid cell; the calendar publish link's copy button | C11 (custom fields: the cells that render `copyValueHtml()`), M04 (calendar PublishField) |
| Window: popOut, returnToPage, cancelPopOut, endPopOutDrag, adoptWindow | a dialog moved into its own browser window and back | logic of the popup hand-over in tests/popup; the browser flow (a second window of the shared worker) is C07 (shell) |
| history: pushRoute, openTab, openWindow, isWindowClosed, replaceLocation, removeQuery; postForm; print.printUrl; download.downloadContent | thin wrappers of main thread addons, asserted through the screens that use them | C07 (shell routes, windows), C10 (print, export download), M08 (multi_instance postForm) |
| TextWindow: Copy / Save buttons; WaitDialog mounted | text and code windows of the modules | C06 (view, dialog) |
| Rtm, WebRtc: reconnect branches | sf/rtm and sf/webrtc push and calls | S02 (communication) |
