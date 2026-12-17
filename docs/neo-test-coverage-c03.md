# neo test coverage C03: core data layer (`src/jmap`, `src/data`)

Card `20261217-135334-neo-coverage-c03-core-data-layer`, part of docs/neo-test-coverage.md. The checklist: the HERE
and REPLACED rows of docs/neo-core-member-diff.md whose neo side is in `src/jmap` or `src/data`, then the functions
the coverage run left uncovered. Unit tests are in `www/views/neo/tests/`, e2e specs in `www/views/neo/e2e/` and
the modules' `views/neo/e2e/`. **New** marks a test this card added.

## Member diff rows

| Behaviour (ExtJS / GOUI → neo) | Test that asserts it |
|---|---|
| `authenticated` / User `load` → session load, `setUser()`, then `login` (AuthenticationManager.js, User.js, GOUI Client.ts) | **New** `clientLogin.test.mjs` "201: the session and its user are loaded before `login` fires; the tokens stay out of the session"; every e2e spec logs in through the form (`neuralLink.mjs` `login()`) |
| GO.settings formats → `userFormat` filled from the user | `formatHelpers.test.mjs`, `timeZone.test.mjs` (`setUser()`) |
| GO.settings `avatarId`, `displayName`, `isLoggedIn` → `client.user`, `client.session` (`email` is not in `USER_PROPERTIES`) | **New** `clientLogin.test.mjs` (login loads them with `User/get`, logout clears both) |
| GO.settings `theme` → `src/Preferences.mjs` | outside this scope (C01, src root) |
| `register` (2FA panel) → registry `loginPanels` | outside this scope (`src/ModuleRegistry.mjs`, C01); the Client side of 2FA (loginToken, `authenticate()`, authenticator errors): **New** `clientLogin.test.mjs` "2FA: …" |
| `passwordPrompt` → `PasswordPrompt.ask()` | outside this scope (C01); `waitDialog.test.mjs`, notes `notesEncryption.spec.mjs` |
| "Sorry, maintenance mode is enabled …" (503) | **New** e2e `transportErrors.spec.mjs` "login: a disabled account and maintenance mode say so, …" (shown in the login form); **New** `clientLogin.test.mjs` "a wrong password, maintenance mode and other refusals show a message" |
| "Account disabled" (403), unreachable server, timeouts | `clientTransportErrors.test.mjs`, e2e `transportErrors.spec.mjs` (card `20261217-110824-neo-core-request-timeout-and-translated`) |
| "Wrong username or password." (400), "Login failed" | **New** `clientLogin.test.mjs` (a real wrong password is not used in e2e: it counts as a failed login) |
| "Sorry, an error occurred" | outside this scope (`apps/go/view/LoginView.mjs`, C07) |
| `Upload failed` → upload panel item `failed` | **New** `uploaderQueue.test.mjs` "lists the window's uploads with their status …" and `Client.upload()` "a refused upload says why: the server's error, else the status" |
| EntityStore `single(id)` → `client.get()`; `Entity/query` + `Entity/get` → `queryGet()` | `jmapStoreQueryArgs.test.mjs`, `jmapStoreRows.test.mjs`; every grid e2e spec (notes, addressbook, tasks) |
| EntityStore event `changes` → `stateChange`; stores and details reload | `clientPush.test.mjs`, `jmapStorePushChanges.test.mjs`, `detailPanel.test.mjs`; e2e notes "a note deleted elsewhere empties its detail and leaves its route" |
| `statemismatch` (refused set, lists reload) | `clientIfInState.test.mjs`, `clientCheckState.test.mjs` |
| `sinceState` / `Foo/changes`, GOUI entity cache | `jmapStorePushChanges.test.mjs` (Entity/changes follow, card `20261217-134035`); docs/neo-runtime-diff-core.md D3 |
| GOUI stateMismatch auto-retry → refuse with a message | `clientIfInState.test.mjs` "a change by someone else to the saved record: rejects with a message, …" |
| Store `loadData` → `setDataAndFireLoad()` | `gridTrait.test.mjs`, `navCheckList.test.mjs`, `tableTitle.test.mjs` |
| Store `save()` → `Entity/set` update (trackChanges) | `cellEditing.test.mjs`, `jmapStoreOwnChange.test.mjs`, e2e `jmapStoreOwnChange.spec.mjs` (card `20261217-110740-neo-core-jmapstore-patches-own-updates-a`) |
| An own update of a relation id is not patched in place (the row shows the related entity) | **New** `jmapStoreOwnChange.test.mjs` "does not patch a new id of a relation the store resolves …" |
| StoreTrait `changes` after a reload → push reload | `jmapStorePushChanges.test.mjs`, `jmapStoreOwnChange.test.mjs` (hidden stores) |
| `jsonAuthHandler` / redirectToLogin → expired session | `clientLegacyExpired.test.mjs`, e2e `legacySecurityToken.spec.mjs` |
| Delete confirmations (`confirmDestroy` → `confirmDelete()` / `destroyEntities()`) | `entityActions.test.mjs` (question, title, refused items), `gridLoadMaskKeys.test.mjs` + e2e `gridLoadMaskKeys.spec.mjs` ("Deleting..."), e2e notesPhone "… delete '<name>'", **New** e2e notes "delete two selected notes …" asserts "Confirm delete" / "Are you sure you want to delete the 2 items?" |
| JsonStore `loaded`, `reload` → `load({keepCount})`, paging → `loadMore()`, `deleteSelected` → `deleteRecords()` | `jsonStore.test.mjs`, e2e `actionTableGrid.spec.mjs` |
| Blob URLs → `download.php?blob=` | `markdownImages.test.mjs`, `filePreview.test.mjs`, e2e notes `notesDetailDialog.spec.mjs` |

## Uncovered functions of the coverage run

| Function | Behaviour | Test |
|---|---|---|
| `data/backgroundJob.mjs` (no test before) | export/import job waits for its own finished alert (the oldest new converter alert, kept once seen), skips other modules' alerts and older exports, jobs run one after the other, timeout, blob id only from `download.php?blob=<40 hex>`, dismiss | **New** `backgroundJob.test.mjs` |
| `Client.authenticate()` | second login step (2FA) | **New** `clientLogin.test.mjs` |
| `Client.reloadAuthDomains()` | domains after an authenticator change; an older answer arriving last does not bring back a removed domain | **New** `clientLogin.test.mjs` |
| `Client.upload()` (XHR callbacks, abort) | file name (RFC 5987), type, last modified, progress, server error text, abort | **New** `uploaderQueue.test.mjs` |
| `Uploader` `abort`, `abortAll`, `getItems`, `#addToBatch`, `#showPanel`, `#refresh`, close | size limit, concurrency limit, abort of queued and running uploads of one window (another window's go on), logout aborts; the uploader opens the panel only for a slow upload, in the starting window, sends it progress and closes it after the end (a fake panel class: the real `UploadPanel` rendering is C06's) | **New** `uploaderQueue.test.mjs` |
| `JmapStore.isPatchable()` relation fks | an own change of `createdBy` with the `creator` relation shown is left to the push reload | **New** `jmapStoreOwnChange.test.mjs` |
| Left uncovered | `.catch(() => {})` and `console.warn` callbacks of failed background reloads and checks (`JmapStore` push/update, `Client.#retry`/`#afterSet`), no outcome beyond "no unhandled rejection" | none |

## Numbers

docs/neo-test-coverage.md, "After C03: core data layer": either 96.5 % of code lines and 96.6 % of functions for the
scope (baseline 91.8 / 90.7 %, target 85 / 75 %).
