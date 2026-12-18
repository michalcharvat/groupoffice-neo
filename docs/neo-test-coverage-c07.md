# neo test coverage C07: core shell (`src/{modules,navigation,main,login,search}`, `apps/`)

Card `20261217-135334-neo-coverage-c07-core-shell`, part of `docs/neo-test-coverage.md`. The checklist is the HERE /
REPLACED / FIXED / DONE rows of `docs/neo-core-member-diff.md` whose neo side is in the scope, plus the uncovered
functions of the coverage report. Each row names the test that asserts the behaviour (unit tests in
`www/views/neo/tests/`, e2e specs in `www/views/neo/e2e/`).

New in this card: e2e `loginFlows` (wrong password, forgot credentials → recovery mail → link → new password, invalid
link, forced password change), `mainViewTabs` (tab menu Close / Close others / Close all, Open in new window and back,
Move to window 2, avatar menu About / Register / Logout, Ctrl+P print), `systemSettingsModules` (filters and search,
System Permissions add / remove a group); unit `loginSafeRedirect` (where a recovery link may redirect to),
`moduleGridToggle` (Disable / Enable / Install requests), `moduleSortWindow` (order and saved sort_order). Disable /
Enable and Modules sorting are unit tests, not e2e: on go-cards a click on either hung (the module change reloads the
page while GO rebuilds its cache; the sorting button's click did not return either) and a test that waits minutes for
the shared host proves nothing about the client.

The gap cards of the member diff in this scope add their own tests and are not repeated here:
`20261217-110824-neo-core-global-search-keyboard-ctrl-shi` (Ctrl+Shift+F, search keys: tests/searchFieldKeys,
e2e/globalSearchKeys), `20261217-110825-neo-core-mainlayout-shortcuts-ctrl-shift` (Ctrl+Shift+N / M, offline dialog,
quick add toast: tests/mainViewShortcutsOffline, e2e/mainLayoutShortcutsOffline),
`20261217-110826-neo-core-periodic-server-poll-go-checker` (tests/modulePoll),
`20261217-111937-neo-core-goui-shell-details-east-show-cl` (Close / Show details, region state:
tests/mainThreeColumnPanel, e2e/gouiShellDetails).

## Member diff rows

| class → neo | behaviour | test |
|---|---|---|
| AuthenticationManager | `register` → registry `loginPanels`, `getLoginPanel(id)` | tests/moduleRegistryLogin |
| AuthenticationManager | `passwordPrompt` → `PasswordPrompt.ask()` | tests/waitDialog, community/notes e2e/notesEncryption |
| AuthenticationManager | `authenticated` → `client.on('login')`, registry hook `onMainView` | tests/clientLogin, mainViewAvailable |
| AuthenticationManager | 503 maintenance text, 403 "Account disabled" in the login form | tests/clientTransportErrors; e2e/transportErrors |
| Module.js | Ctrl/Cmd+P sends the active module's shown detail to a sandboxed print frame | e2e/mainViewTabs ("Ctrl+P prints the shown note") **new** (that `print()` runs: not asserted) |
| Module.js | Ctrl+Shift+F opens the header search | card 110824 |
| Router | hash → module `route()`, `replaceRoute()` / `pushRoute()`, route links | tests/routeLink, modulePanel; e2e/moduleDeepLinks |
| Router | "Your session has expired. Please log in again." on the login screen | none: needs a session that ends under a running page (Viewport `unauthorized`) |
| BaseLoginPanel → AuthenticatorPanel | `next` event, the step's card, Cancel back to an empty login form | e2e/loginFlows ("a forced password change …") **new** (the "Loading..." mask: not asserted) |
| ForcePasswordChangePanel | "Next", the passwords must match (checked in the client), the flag cleared after the change | e2e/loginFlows **new**; tests/loginAndAuthDomains (`passwordChangeData`) (a server validation error at the field: not asserted) |
| ForgotDialog → LoginView | forgot card, Back, Send, "An e-mail with instructions has been sent …", the mail with the link arrives | e2e/loginFlows ("forgot credentials: …") **new** |
| LoginPanel | debug mode warning toast | tests/settingsDetails; e2e/settingsDetails |
| RecoveryDialog → LoginView | the user's name, mismatch text, Save, "Your password was changed successfully", the old password refused (401) and the new one accepted, invalid link text, Back | e2e/loginFlows **new** (the "Loading..." mask: not asserted) |
| RecoveryDialog → LoginView | the redirect of the link stays inside this GroupOffice (same origin, below the installation path, http(s)) | tests/loginSafeRedirect **new** |
| UsernamePanel → LoginView | a wrong password shows an error and no session, the right one logs in | e2e/loginFlows ("a wrong password …") **new** (the exact server text: not asserted) |
| GroupRights | `moduleId` + `rights`, a right toggled and saved, keyboard | tests/groupRights; e2e/moduleRights |
| GroupRights | add a group (combo), remove a group (row delete), saved | e2e/systemSettingsModules ("System Permissions …") **new** |
| ModulePanel | routeDefault: the module root shows the list (phone) | tests/modulePanel; e2e/moduleRootRoutePhone |
| ModulePanel | showRecord: east panel, row selected, pending record | tests/modulePanel, detailPanel |
| SystemSettingsModuleGrid | enable / disable / install (Module/set, Module/install, legacy `modules/module/update`), permissions after enabling | tests/moduleGridToggle **new** (the click on the tile: not asserted in e2e, see above) |
| SystemSettingsModuleGrid | All / Installed / Available filter, search | e2e/systemSettingsModules ("Installed / Available filters …") **new** |
| SystemSettingsModuleGrid | texts of the tiles, "Saving..." mask | tests/moduleTiles, moduleLoadMasks |
| ModuleSortWindow | a move saves sort_order 1, 2, … only for the changed modules, out-of-range moves ignored, a refused save reloads | tests/moduleSortWindow **new** (the arrow buttons and the drag in the window: not asserted) |
| search Panel / SearchField | result keys, Escape, ArrowDown, server error in the panel, "No items found" | card 110824 (tests/searchFieldKeys, searchWhileTyping; e2e/globalSearchKeys) |
| MainLayout | tab menu Close / Close others / Close all; the address follows | e2e/mainViewTabs ("module tab menu: Close …") **new**, opened with a real right click; "a scroll of the tab strip leaves it open" (the strip's late scroll event closed the menu right after the right click, card `20261217-223422-neo-core-module-tab-menu-closes-right-af`) |
| MainLayout | Open in new window (popup), "… is open in a separate window.", Bring it back; Move to window 2 | e2e/mainViewTabs ("module tab menu: Open in new window …") **new** |
| MainLayout | open modules kept (`saveState`) | tests/moduleTabs |
| MainLayout | events → `callHook` / `onMainView` / extension hooks | tests/mainViewAvailable, moduleAddons |
| MainLayout | `logout` (beforeLogout hook, the session ends) | e2e/mainViewTabs ("avatar menu …") **new** (the hook itself: not asserted) |
| MainLayout | "About GroupOffice", "Register" (admin) | e2e/mainViewTabs **new** |
| MainLayout | "Switch to the classic UI" | none: it redirects every window to the classic client |
| MainLayout | Ctrl+Shift+N / M, offline dialog, quick add toast | card 110825 |
| HtmlEditorImageResize | Delete / Backspace on a framed image | none (not asserted in this card) |
| MainThreeColumnPanel | Close / Show details, region state, Close (back) | card 111937 |

## Coverage

`docs/neo-test-coverage.md` "After C07": login, apps and modules rose to 80-82 % of lines; the scope as a whole stays
at 65 % / 62 % (target 85 / 75) because `core/main` (6469 lines of editor and library wrappers) is driven by module
specs. The uncovered functions left in the shell itself: MainView's Switch to the classic UI, Help, the welcome / demo data dialogs; LoginView's language menu and "Sign in with" buttons (they redirect),
an unsupported authenticator.
