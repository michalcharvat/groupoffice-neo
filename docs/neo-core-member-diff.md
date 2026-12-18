# neo core member diff: GO 26 core classes vs neo, member by member (2026-12-17)

`docs/neo-core-map.md` compares the core client file by file. A class there can be **done** while one of its
members is missing (N1: `ifInState` in `data/EntityStore.js`). This doc compares every **done** or **partial**
row member by member: config options and public methods a module can set or call, fired events, JMAP calls and
their arguments, legacy routes, keys, t() texts (buttons, menu items, messages), and branches on permission,
phone width and empty selection.

## How it was made, and how to rerun it

```sh
# candidates per map row (rerun after core changes; compare the counts on stderr with the last run)
cd www/views/neo && node buildScripts/coreMemberDiff.mjs --md /tmp/member-diff.md --json /tmp/member-diff.json
node buildScripts/coreMemberDiff.mjs --only grid/GridPanel.js   # one row
node buildScripts/coreMemberDiff.mjs --extract <file>...          # what the rules find in a file, as JSON
node buildScripts/coreMemberDiff.mjs --selftest                   # rules against the fixtures, and the diff step
# upstream sync: port list of what a GroupOffice master range changed (docs/neo-upstream-sync.md, "Member port list")
node buildScripts/coreMemberDiff.mjs --merge <sync merge commit> --md /tmp/port-list.md
```

`buildScripts/coreMemberDiff.mjs` reads the done/partial rows of `docs/neo-core-map.md`, extracts the items of the
ExtJS file and its neo counterpart(s) with the ast-grep rules in `www/views/neo/tools/member-diff/` (see "Extraction
rules"; a worktree without `node_modules` or GOUI submodules falls back to the main checkout), follows
`window.groupofficeCore.*` into the GOUI core (`www/views/goui/groupoffice-core/script`) for the JMAP side, and lists
each ExtJS item that the counterpart does not have by name: **missing** (no neo file has it) or **elsewhere** (another
neo file has the name). A member counts only when a module ExtJS file that names the class also names the member
(`www/go/modules`, `www/modules`, sf, amd); minified vendor bundles (more than half of the file in lines over 10,000
characters: chart.js, xlsx, vis-timeline, mammoth) are not scanned (a warning says so).

### Extraction rules

ast-grep (`brew install ast-grep`; 0.51 used; `AST_GREP=<binary>` for another one) runs the rules in
`www/views/neo/tools/member-diff/rules/*.yml`, one rule per kind of item, all in one `ast-grep scan --json=stream` per
batch of files (`sgconfig.yml`). Every rule is written for the typescript grammar, which `languageGlobs` also applies
to `.js` and `.mjs`: it parses the core, legacy, neo and GOUI trees without error nodes (checked 2026-12-17; a
`parse-error` match gives a warning), so one rule covers ExtJS, GOUI and neo, and `.ts` line numbers are exact.

| Rule | Extracts |
|---|---|
| `object-member`, `class-member`, `object`, `class` | object and class members (`$K`, `$FN` for a method); the script puts each into the innermost object or class body around it |
| `ctx-ext-class` (+ `-owner`), `ctx-namespace` | ExtJS class bodies (`Ext.extend/define/apply/applyIf/override`, `go.X = {...}`) and their owner |
| `ctx-static-config`, `export-name` | neo `static config` keys, exported names |
| `event-fire`, `event-add` | `fireEvent()` / `fire()`, `addEvents()` |
| `entity-call`, `entity-property`, `jmap-store-call`, `jmap-store-class`, `ctx-jmap-args`, `string` | entities, JMAP methods, JMAP argument keys |
| `rpc-url`, `key-handler`, `text-t`, `edge-branch`, `core-ref`, `token` | legacy routes, keys, t() texts, permission/phone/selection branches, GOUI delegation, names (neo `.mjs` only) |

The script (`collect()`, `neoMembers()`) normalises what the rules capture (keys, owners, the `PLUMBING` list,
the known JMAP argument names) and does the comparison; the rules only find.

To add a rule: write `rules/<id>.yml` (`language: typescript`, `severity: hint`) with metavariables for what it
captures, add a `case '<id>'` to `collect()` that puts the item into its category, add the construct to a fixture in
`tools/member-diff/fixtures/` (`ext.js`, `goui.ts`, `neo.mjs`), run `--update-fixtures`, review the diff of
`expected.json` and run `--selftest` (also `tests/coreMemberDiff.test.mjs` in the neo mocha suite). Two traps:
- `$F($A, $$$)` needs a second argument; `$F($A $$$)` matches one or more.
- ast-grep lists every node an `inside` / `has` touched in the match's JSON (`metaVariables.multi.secondary`). An
  `inside` a class body or a big object therefore prints the whole body once per member: the output grew past
  Node's 512 MB string limit. Members are matched without `inside`; the object or class around them comes from the
  ranges of the `object` / `class` matches. Capture small nodes, and only use `inside` towards small ones.

Before 2026-12-17 the extraction was acorn (TypeScript stripped or, for enums and parameter properties, transpiled).
On the full core run the ast-grep rules find everything it found except its false positives: 350 private/protected
members of the 43 transpiled GOUI files and 3 type-only `DataSourceStore` imports (6 jmap items). They find 20 more
items: 19 JMAP arguments of `go.Db.store("X").set({update, create, destroy})` (acorn only followed dotted callees) and
`e.key != " "` in GOUI `Table.ts` (Space; acorn only compared with `==`). Line numbers changed for 547 items (505 in
`.ts`, where acorn's were approximate; 41 `addEvents({...})` keys now carry their own line, 1 argument an earlier
occurrence); all now point at a line with the item. Limit: a `protected` member that a GOUI factory fills from its
config (`GroupCombo` / `PrincipalCombo` `selectFirst`, a constructor parameter) is not listed, as any private or
protected member; the GAP verdicts below that acorn's private members led to stay valid. Statuses ("here",
"elsewhere", "missing") did not change for any common item, and the port lists of three upstream ranges (`--merge
aed272fa70`, `--merge 115616e2da`, `--range 81b06ddcc4~40..b6d2a9de16`) are the same except one line number that is
now right.

### Semgrep rules for fixed gaps

A gap fixed in neo that a pattern can catch gets a Semgrep rule in `scripts/semgrep/neo.yml` (test cases in
`scripts/semgrep/neo.js`), run by CI (`.github/workflows/semgrep.yml`) and `scripts/semgrep.sh` next to
`groupoffice.yml`:
- `neo-jmap-request-outside-client`: a `fetch` / XHR / `sendBeacon` to `jmap.php` outside `src/jmap/Client.mjs` sends
  no `ifInState` (N1, 97f2a5f452). Tests and e2e specs are excluded.
- `neo-toast-unknown-position`: a toast position neo.mjs 14 does not know (`'tc'`, `'bc'`) shows no toast (87f5351d73).

`semgrep --test --metrics=off scripts/semgrep` tests them; `semgrep scan --config scripts/semgrep/neo.yml www` finds
nothing on the 2026-12-17 tree (nor in the sf and amd repositories).

The 2026-12-17 run listed 1,150 candidates in 207 of 295 rows. Every candidate was then judged by reading
both sides: **HERE** (neo has it under the same or another name), **REPLACED** (another neo mechanism covers it),
**NOT NEEDED** (no module or user needs it) or **GAP**. Name matching misses gaps where a member exists by name but
behaves differently; the judges added such gaps as "(not listed)" when they saw them in the classes they read.
Rows without candidates were not read again.

Paths: ExtJS relative to `www/go/core/views/extjs3/`, `legacy:` = `www/views/Extjs3/javascript/`, `amd:` = the amd
repository; neo relative to `www/views/neo/`; modules with their repository prefix.

## Result

53 GAP lines in 42 classes (ModulePanel added by the Codex review), all as board cards (backlog, base neo-ui). Each card requires the fix with a neo unit
test in `www/views/neo/tests` and an e2e spec when the gap is user-visible. The classes are marked **partial** in
`docs/neo-core-map.md` with a pointer here.

| Card | Title |
|---|---|
| `20261217-110824-neo-core-request-timeout-and-translated` | neo core: request timeout and translated transport errors (JMAP, legacy, login 403) |
| `20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting` | neo core: grid load mask, Ctrl+A, Deleting... busy state, refused saved sort |
| `20261217-110824-neo-core-navgrid-selectfirst-saveselecti` | neo core: NavGrid selectFirst, saveSelection, selectAllButton:false |
| `20261217-110824-neo-core-global-search-keyboard-ctrl-shi` | neo core: global search keyboard (Ctrl+Shift+F, Escape, ArrowDown, Enter on a result) and translated empty text |
| `20261217-110825-neo-core-list-searchbutton-escape-and-fi` | neo core: list SearchButton Escape and filter-name suggestions |
| `20261217-110825-neo-core-mainlayout-shortcuts-ctrl-shift` | neo core: MainLayout shortcuts (Ctrl+Shift+N/M), offline overlay, quick-add success flyout |
| `20261217-110825-neo-core-custom-fields-on-phone-one-colu` | neo core: custom fields on phone (one column) and Select option colours |
| `20261217-110825-neo-core-add-link-button-disabled-below` | neo core: Add link button disabled below write permission |
| `20261217-110825-neo-core-number-operator-filter-in-the-v` | neo core: number operator filter in the variable filter panel |
| `20261217-110825-neo-core-attach-insert-from-files-attach` | neo core: attach / insert from Files (AttachmentsField, HtmlEditor insert image) |
| `20261217-110825-neo-core-combobox-selectfirst-and-before` | neo core: ComboBox selectFirst() and beforeselect veto |
| `20261217-110825-neo-core-form-dialog-leaves-out-read-onl` | neo core: form.Dialog leaves out read-only custom field sets |
| `20261217-110825-neo-core-formgroup-starter-row-focus-on` | neo core: FormGroup starter row, focus on add, drag tooltip |
| `20261217-110825-neo-core-recipientcombo-suggestions-from` | neo core: RecipientCombo suggestions from Search/email |
| `20261217-110825-neo-core-multiselect-field-storebasepara` | neo core: multiselect Field storeBaseParams and Enter confirms the picker |
| `20261217-110825-neo-core-small-form-field-details-blobfi` | neo core: small form field details (BlobField idOnly, password generator tooltip, placeholders, SMTP account label) |
| `20261217-110825-neo-core-links-createlinkwindow-supports` | neo core: links (CreateLinkWindow supportsFiles, LinkBrowser preview pane) |
| `20261217-110825-neo-core-csvmappingdialog-copy-as-profil` | neo core: CsvMappingDialog Copy as profile |
| `20261217-110830-neo-core-settings-details-debug-warning` | neo core: settings details (debug warning, translate sheet, PDF font, move hint, auto capital) |
| `20261217-110826-neo-core-periodic-server-poll-go-checker` | neo core: periodic server poll (GO.Checker) for files folder notifications |
| `20261217-110826-neo-core-permissions-tab-helper-for-lega` | neo core: permissions tab helper for legacy dialogs (summary announcements ACL) |
| `20261217-112731-neo-core-modulepanel-root-route-shows-th` | neo core: ModulePanel root route shows the first panel on phone (routeDefault), added after the Codex review |
| `20261217-111325-neo-core-app-password-requires-a-protoco` | neo core: app password requires a protocol (found by the upstream-sync mode on the 2026-12-15 sync) |

Map corrections besides the new partial rows: `grid/GroupingView.js` is done (collapsible groups at
`src/grid/GridPanel.mjs:83,341`). `modules/ModulePanel.js` stayed partial: `routeDefault` had no neo counterpart (done 2026-12-17, card
`20261217-112731-neo-core-modulepanel-root-route-shows-th`). The `legacy:windows/TabbedFormDialog.js` note "no apply button" is out of date
(`Dialog.applyButton`). `go.Window` on a phone: replaced by `resources/scss/go/dialog/Base.scss:79-94`.

## Per class

### Alert.js — go.Alerts → src/alerts/Alerts.mjs
Map row: map:154, map status before this diff: done. Verdict: done
- NOT NEEDED: method `show` — `Alert.js:77` (false match: the esign module calls `dlg.show()` and `GO.errorDialog.show()`, not `go.Alerts.show`; the internal show is neo `src/alerts/Alerts.mjs:144` `#show()`).
- REPLACED: event `beforeshow` (modules change or cancel an alert) — `Alert.js:9` → neo `src/alerts/Alerts.mjs:220` (the module registry `alerts` hook gets `{alert, entity, message}` and returns the message or false; documented at `src/alerts/Alerts.mjs:19-25`; users: go/modules/community/tasks/views/extjs3/Module.js:143, sf:drivelog, sf:esign, sf:sharedsecrets).

### AuthenticationManager.js — go.AuthenticationManager → src/jmap/Client.mjs, apps/go/view/LoginView.mjs
Map row: map:156, map status before this diff: done. Verdict: done
- REPLACED: method `register` (2FA authenticator panel) — `AuthenticationManager.js:41` → neo `src/ModuleRegistry.mjs:40-42,185` (registry `loginPanels: {<authenticator id>: () => import(...)}`, `getLoginPanel(id)`).
- REPLACED: method `passwordPrompt` — `AuthenticationManager.js:222` → neo `src/PasswordPrompt.mjs:188` (`PasswordPrompt.ask({...})` resolves the password or null; the otp port uses it, go/modules/community/otp/views/neo/otp.mjs:31-45).
- REPLACED: event `authenticated` — `AuthenticationManager.js:210` → neo `src/jmap/Client.mjs:892` (`client.on('login', ...)`; the otp "enforce setup after login" listener is the registry hook `onMainView`, go/modules/community/otp/views/neo/Index.mjs:14,70).
- HERE: text "Sorry, maintenance mode is enabled ..." (503) — neo `src/jmap/Client.mjs:170-171` (shown in the login form; the "Maintenance mode" title is dropped, same message).
- DONE: HTTP 403 at login (account disabled, IP filter / allow group) — ExtJS `AuthenticationManager.js:99-101` → neo `src/jmap/Client.mjs:181-183`: "Account disabled: <reason>" (the reason translated), "Account disabled" alone when HTTP/2 drops the status text; LoginView shows it inline (no dialog title in neo's login form). Tests `www/views/neo/tests/clientTransportErrors.test.mjs`, `www/views/neo/e2e/transportErrors.spec.mjs`; card 20261217-110824.
Card: `20261217-110824-neo-core-request-timeout-and-translated`

### Entity.js — go.Entity → src/links/linkTypes.mjs, src/links/routeLink.mjs, src/Relations.mjs
Map row: map:160, map status before this diff: done. Verdict: done
- REPLACED: config `filters` — `Entity.js:88` → neo `src/ModuleRegistry.mjs:48-51` (registry `entityFilters`, read by `src/filter/filterTypes.mjs:655` `moduleFilters()`).
- REPLACED: config `links` — `Entity.js:89` → neo `src/ModuleRegistry.mjs:53-56` (registry `linkTypes`, `src/links/linkTypes.mjs`).
- REPLACED: methods `getRouterPath`, `goto` — `Entity.js:92,96` → neo `src/links/linkTypes.mjs:97` `resolveRoute(entity, id)` and `src/links/routeLink.mjs:32` `entityLink()` (route per module from registry `routes`; the amd invoices mention is only a comment, amd:invoices/views/extjs3/Module.js:78).
- HERE: texts "Read", "Write", "Manage" (permission level names) — neo `src/permissions/AclOverviewDialog.mjs:22-26` ("Read" is "Read only" there).
- HERE: text "Query" (default text filter title) — neo `src/grid/ListToolbar.mjs:16`.

### Jmap.js — go.Jmap → src/jmap/Client.mjs
Map row: map:162, map status before this diff: done. Verdict: done
- REPLACED: event `authenticated` (GOUI Client.ts) — `Client.ts:215` → neo `src/jmap/Client.mjs:892` (`login` event).
- HERE: text "Sorry, an error occurred" — neo `apps/go/view/LoginView.mjs:483`.
- DONE: request timeout and transport-failure message — ExtJS `Jmap.js:365-399` → neo `src/jmap/Client.mjs:31` (`timeout` 30 s like ExtJS `Ext.Ajax.timeout`), `#fetch()` :943 (`AbortSignal.timeout`), `#transportError()` :959 ("The request timed out…", "Failed to send the request…", title "Request error"), `#serverError()` :989 (HTTP error: "An error occurred on the webserver…"); a rejection nobody catches shows a toast (`apps/go/app.mjs:33-53`, once per request, not again after a component showed it). Differs: the toast shows in every window (ExtJS only in a visible tab) and also for a 504 (ExtJS silent there). Tests `www/views/neo/tests/clientTransportErrors.test.mjs`, `www/views/neo/e2e/transportErrors.spec.mjs`; card 20261217-110824.
Card: `20261217-110824-neo-core-request-timeout-and-translated`

### Module.js — core go.Modules.register (entities, customFieldTypes), header search, go.util.search, Ctrl+P → apps/go/view/MainView.mjs, src/search/SearchField.mjs
Map row: map:164, map status before this diff: partial. Verdict: done (the map row stays partial for the page-wide file drop guard, outside this diff)
- HERE: key Ctrl/Cmd+P prints the active module — neo `apps/go/view/MainView.mjs:1008-1009` (`printActiveModule()`).
- HERE: key Ctrl+Shift+F opens the header search — ExtJS `Module.js:199-207` → neo `apps/go/view/MainView.mjs:1011` (core hotKeys `Ctrl+Shift+KeyF` and `Shift+Meta+KeyF`, the order of `GO.main.addon.HotKeys.comboOf()`: ExtJS `ctrl` matches Cmd on a Mac too).
- NOT NEEDED (until the email address context menu is ported): the `go.util.search(query)` accessor — ExtJS `Module.js:211`; its only user is the legacy `modules/email/AddressContextMenu.js:68`.
- NOT NEEDED: User entity filter titles "Comment", "Commented at", "Modified at", "Modified by", "Created at", "Created by", "Username", "Display name", "E-mail" — `Module.js:29-76` (the only 26.x user of these definitions is the user grid's search, which offers just `text`, `users/SystemSettingsUserGrid.js:139-142`).
- HERE: text "Custom field set" (entity title of FieldSet) — neo `src/systemsettings/moduleTitles.mjs:20` (`entityTitle()` derives "Field set" from the entity name; reworded).
Card: `20261217-110824-neo-core-global-search-keyboard-ctrl-shi`

### Modules.js — go.Modules → src/ModuleRegistry.mjs
Map row: map:165, map status before this diff: done. Verdict: done
- HERE: method `getConfig` — neo `src/ModuleRegistry.mjs:331` (`get(name)` returns the registered config).
- REPLACED: method `addPanel` (module main panel) — `Modules.js:295` → neo `src/ModuleRegistry.mjs:29` (registry `mainView: () => import(...)`, opened by the shell).
- REPLACED: method `hasPermission(level)` — `Modules.js:310` → neo `src/ModuleRegistry.mjs:232` `userRights(pkg, name)` ({mayRead, mayManage, ...}).
- REPLACED: edge `permission` (isAvailable with a permission level) — `Modules.js:84` → neo `src/ModuleRegistry.mjs:243` `isAvailable(pkg, name, right = 'mayRead')`.

### NavGrid.js — go.NavGrid → src/NavGrid.mjs
Map row: map:169, map status before this diff: done. Verdict: done
- NOT NEEDED: configs `viewConfig`, `hideHeaders` — `NavGrid.js:7,14` (ExtJS grid view plumbing; neo NavGrid is a CheckList without headers).
- REPLACED: config `hideMenuButton`, methods `initRowActions`, `showMoreMenu`, event `beforeshowmenu` — `NavGrid.js:15,197,226,234` → neo `src/NavGrid.mjs:96` (`rowMenu: record => items`, null for no menu; the function builds the items per record, so no beforeshowmenu is needed).
- REPLACED: configs `filteredStore`, `filterName`, `loadFilteredStoreWithoutSelection`, methods `setDefaultSelection`, `getSelectedIds` — `NavGrid.js:16-17,23,126,130` → neo `src/NavGrid.mjs:24-27,337,357` (`selectionChange {ids}` event, the owner sets the filter; `getCheckedIds()`, `setCheckedIds(ids, silent)`).
- REPLACED: method `nameRenderer`, method `initColumns`, row checker colour — `NavGrid.js:22,26,35-36` → neo `src/NavGrid.mjs:91` (`listConfig`, e.g. `{module: MyCheckList}` with own `createItemContent`, or `colorField` of `src/list/CheckList.mjs:52`).
- FIXED: `selectFirst` — neo `src/NavGrid.mjs:111`: after a load settled (`settle()` :399, after `dropMissing()`) `checkFirst()` (:407, first row a user can check: `firstRow()` :511, no header or disabled row) checks the first loaded row when nothing is checked, with a selectionChange; "uncheck all" (`onSelectAll(false)`, :527) leaves the first row checked; a checked row that is gone gives way to the first row (as sf:esg InventoryGrid does after a delete). As in ExtJS, the user unchecking the last row by hand leaves none.
- FIXED: `saveSelection` with `stateId` — neo `src/NavGrid.mjs:101,121`: `restoreSelection()` (:251) reads `{ids}` from State (`src/State.mjs`, local + server copy) on construction and checks them with a selectionChange (the owner filters its grid as on a user check; ExtJS `setDefaultSelection()` set the filter), unless the owner changed the checks meanwhile (also to none), one id with singleSelect; every later change is saved (`applyChecks()` :553). selectFirst waits for the read, a restore before the first load keeps the saved ids until the load (an empty store would drop them). Tests `www/views/neo/tests/navCheckList.test.mjs` ("selectFirst, saveSelection, selectAllButton"), e2e `www/views/neo/e2e/navGridSavedSelection.spec.mjs` on the dev List demo (`src/dev/demo/List.mjs` `navSaved`).
- FIXED: `selectAllButton: false` — neo `src/NavGrid.mjs:106,167`: no select-all box.
- LEFT: the sf ports still carry their own copies — sf:drivelog `views/neo/view/Main.mjs:338` (`loadInitial()`, State `SELECTION_STATE` with the same `{ids}` shape) and sf:esg `views/neo/view/InventoryGrid.mjs` (also reads a saved inventory beyond the loaded page and fires `pick`); switching them to the core configs is a change in the sf repository (branch neo), outside this card.
- was GAP: `selectFirst` (check the first row when nothing is checked, also after "uncheck all") and `saveSelection` (remember the checked ids under stateId and restore them) — ExtJS `NavGrid.js:18-19,84-90,104-117,147-149,180-182`; neo: nothing (looked in `src/NavGrid.mjs`; only `setCheckedIds(ids, true)` for a restore the owner does itself); used by: sf:drivelog/views/extjs3/VehicleGrid.js:37 (selectFirst + saveSelection) — its neo port re-implements both (sf:drivelog/views/neo/view/Main.mjs:363), as does sf:esg/views/neo/view/InventoryGrid.mjs:20-148; 13 / 12 module grids set them.
- was GAP: `selectAllButton: false` (no select-all box) — ExtJS `NavGrid.js:20,64`; neo: the select-all box is always there unless `singleSelect` (looked in `src/NavGrid.mjs:142-146`); used by: 9 module grids (e.g. sf:buoys BuoyGrid, amd backoffice CustomerNavGrid / DeliveryNoteStatusNavGrid).
- HERE: config `singleSelect` — neo `src/NavGrid.mjs:116`.
- NOT NEEDED: edge `selection` — `NavGrid.js:147` (the selectFirst branch, covered by the GAP above).
Card: `20261217-110824-neo-core-navgrid-selectfirst-saveselecti`

### NavMenu.js — go.NavMenu → src/NavMenu.mjs
Map row: map:167, map status before this diff: done. Verdict: done
- HERE: config `emptyText` — neo `src/list/TextList.mjs:79` (inherited; default null instead of "No items found": a NavMenu holds fixed views and is not empty in practice).
- HERE: config `singleSelect` — neo `src/NavMenu.mjs:6` (single-select list, its selectionModel's selectionChange).
- REPLACED: configs `itemSelector`, `tpl` — `NavMenu.js:41-42` → neo `src/NavMenu.mjs:38` (`createItemContent(record)`: icon, name, badge, settings gear; subclasses override it).
- HERE: text "No items found" — see emptyText above (neo `src/grid/GridPanel.mjs:378` uses the same default text for grids).

### Notifier.js — go.Notifier → src/alerts/NotificationCenter.mjs, src/Notify.mjs, src/Badges.mjs
Map row: map:168, map status before this diff: done. Verdict: done
- NOT NEEDED: method `init` — `Notifier.js:39` (false match: sf:ntfy calls `go.Notifier.flyout`, not init; neo's center needs no init, `src/alerts/NotificationCenter.mjs:303`).
- REPLACED: methods `toggleIcon`, `addStatusIcon` (status icons in the header: upload, reminder, module downloads) — `Notifier.js:82,116` → neo `apps/go/view/MainView.mjs:656` (the header notification button shows the count of messages, each message carries its own `icon`, `src/alerts/NotificationCenter.mjs:17`; module counts via `src/Badges.mjs:145` `badges.set()`).
- HERE: methods `msgByKey`, `getById` — neo `src/alerts/NotificationCenter.mjs:68` `get(id)`.
- REPLACED: methods `notificationsVisible`, `showNotifications` — `Notifier.js:328,332` → neo `src/alerts/NotificationCenter.mjs:208` `show()` (opening an open area is harmless, so no visibility check is needed).
- REPLACED: method `removeAll` — `Notifier.js:408` → neo `src/alerts/NotificationCenter.mjs:155` `dismissAll()` (and `remove(id)` :98).
- REPLACED: method `flyout` (toast) — `Notifier.js:512` → neo `src/Notify.mjs:7` `notify(component, msg, {title, iconCls, closable})`.
- NOT NEEDED: events `beforeshow`, `beforenotify` — `Notifier.js:30,262` (no module listens to them; beforeshow is never fired).
- REPLACED: event `close` of a message — `Notifier.js:200` → neo `src/alerts/NotificationCenter.mjs:26` (message `onDismiss`).
- HERE: texts "Close", "Dismiss all", "Confirm", "Are you sure you want to dismiss all notifications?" — neo `src/alerts/NotificationPanel.mjs:57,142`.
- REPLACED: texts "Setup notifications", "Please choose if you'd like to allow desktop notifications..." — `Notifier.js:495` → neo `src/alerts/NotificationPanel.mjs:111-128` (an "Enable desktop notifications" button in the notification area, shown while the browser has not been asked, asks from the user's click).

### PasswordPrompt.js — go.PasswordPrompt → src/PasswordPrompt.mjs
Map row: map:169, map status before this diff: done. Verdict: done
- REPLACED: events `ok`, `cancel` — `PasswordPrompt.js:60` → neo `src/PasswordPrompt.mjs:188` (`ask()` resolves the password, null on cancel).
- HERE: texts "Password required", "Continue", "Provide your password." — neo `src/PasswordPrompt.mjs:93,148` (title "Password", button "Ok"; the message comes from the caller's `message`; reworded).

### Router.js — go.Router → apps/go/view/MainView.mjs, src/history.mjs
Map row: map:173, map status before this diff: done. Verdict: done
- REPLACED: configs `root`, `params`, methods `getPath`, `setPath`, `check`, `handleRoute`, `goto`, event `change` — `Router.js:9-147` → neo `apps/go/view/MainView.mjs:620` (neo HashHistory `change` → `onHashChange()`, which hands the path to the module's main view `route(path)`, :172), `src/history.mjs:30` `replaceRoute()` (setPath), `src/history.mjs:43` `pushRoute()` (goto), `src/links/routeLink.mjs:18` (links); the login-required branch of handleRoute is the login view (`apps/go/view/Viewport.mjs:43`).
- HERE: text "Your session is no longer valid. Press OK to authenticate." — neo `apps/go/view/Viewport.mjs:43` ("Your session has expired. Please log in again.", shown on the login screen; reworded).

### SearchField.js — go.SearchField → src/toolbar/SearchButton.mjs
Map row: map:174, map status before this diff: done. Verdict: done
- REPLACED: config `emptyText` — `SearchField.js:4` → neo `src/toolbar/SearchButton.mjs:67` (`placeholderText` of the field; modules that place a stand-alone search field use neo text fields' `placeholderText`).

### Uploader.js — go.Uploader → src/jmap/Uploader.mjs, src/component/UploadPanel.mjs
Map row: map:179, map status before this diff: done. Verdict: done
- REPLACED: text "Upload failed" (notification title) — `Uploader.js:153` → neo `src/component/UploadPanel.mjs:96-97` (the upload panel marks the item "Failed"; `src/jmap/Uploader.mjs:296` status `failed`).

### User.js — go.User, GO.settings → src/jmap/Client.mjs, src/model/User.mjs
Map row: map:180, map status before this diff: done. Verdict: done
- REPLACED: methods `load`, `onLoad`, event `load`, jmap `Entity/get` (User) — `User.js:7,13,66,159` → neo `src/jmap/Client.mjs:880,892,202` (the session load gets the user and calls `setUser()`, then fires `login`).
- REPLACED: method `isLoggedIn` — `User.js:150` → neo `client.session` / `client.user` (`src/jmap/Client.mjs:202`).
- REPLACED: GO.settings `avatarId`, `displayName`, `email` — `User.js:101-105` → neo `client.user` (all User properties, `src/jmap/Client.mjs:202`).
- REPLACED: GO.settings `thousands_separator`, `decimal_separator`, `date_format`, `currency` — `User.js:106-110` → neo `src/Format.mjs:22-27` (`userFormat`, filled from the user).
- REPLACED: GO.settings `theme` — `User.js:115` → neo `src/Preferences.mjs:55`.
- REPLACED: event `authenticated` (GOUI) — `Client.ts:215` → neo `src/jmap/Client.mjs:892` (`login`).

### Window.js — go.Window → src/Window.mjs
Map row: map:181, map status before this diff: done. Verdict: done
- HERE: config `resizable` — neo `src/Window.mjs:188` (resizable plugin `DialogResizable`).
- REPLACED: config `closeAction` — `Window.js:7` → neo `src/Window.mjs:155-158` (close always destroys; ports create a new dialog per open instead of reusing a hidden one).
- NOT NEEDED: config `animCollapse` — `Window.js:9` (HTML editor workaround for collapse animation; neo dialogs have no collapse).
- NOT NEEDED: method `hide` — `Window.js:59` (workaround for an Ext drag ghost, ticket #201817154).
- REPLACED: method `autoSize`, edge `phone` (width/height larger than the viewport) — `Window.js:23-28,69` → neo `src/Window.mjs:595-597,635-639` (a dialog larger than the page is moved and shrunk to fit, `min(<w>px, 100vw)` / `min(<h>px, 100vh)`).
- REPLACED: on a phone ExtJS opens every window maximized without drag and resize (`GO.util.isMobileOrTablet()`) — ExtJS `Window.js:4-6` → neo `resources/scss/go/dialog/Base.scss:79-94` (at max-width 576px every non-popup dialog is full screen). On a tablet neo dialogs float like on a desktop; not counted as a gap (checked by the lead, not by the batch agent).

### chart/BarChart.js — go.chart.BarChart → src/chart/BasicChart.mjs, src/chart/Chart.mjs
Map row: map:183, map status before this diff: done. Verdict: done
- REPLACED: config `options` (raw Chart.js options: stacked scales, axis titles, legend) — `BarChart.js:17` → neo `src/chart/BasicChart.mjs:12-79` (`type: 'stackedBar'`, `axisXTitle`, `axisYTitle`, `legend`, `tooltipFormat`; the wakatime port uses them, sf:wakatime/views/neo/view/ActivityPanel.mjs:90).

### chart/ChartComponent.js — go.chart.ChartComponent → src/chart/BasicChart.mjs
Map row: map:184, map status before this diff: done. Verdict: done
- REPLACED: event `chartclick` — `ChartComponent.js:63` → neo `src/chart/BasicChart.mjs:142` (`click: true`) and `src/chart/Chart.mjs:22` (`chartEvent {name: 'click', label, ...}`; used by sf:wakatime/views/neo/view/ActivityPanel.mjs:99).

### cron/CronDialog.js — go.cron.CronDialog → src/cron/CronDialog.mjs
Map row: map:187, map status before this diff: done. Verdict: done
- NOT NEEDED: rpc `cron/cronUser`, `cron/cronGroup` and their texts "Users", "user", "Groups", "Group" — `CronDialog.js:34-46` (the Users and Groups tabs apply only to jobs with enableUserAndGroupSupport(), none in 26.x, and the controllers are gone; documented at neo `src/cron/CronDialog.mjs:35-37`).
- HERE: text "Properties" (first tab) — neo `src/cron/CronDialog.mjs:44` ("Job"; reworded).

### cron/SystemSettingsCronGrid.js — go.cron.SystemSettingsCronGrid → src/cron/SystemSettingsCronGrid.mjs
Map row: map:192, map status before this diff: done. Verdict: done
- HERE: text "Manage system tasks" — neo `src/systemsettings/cards.mjs:25` (card title).
- HERE: text "No items to display" — neo `src/grid/GridPanel.mjs:378` (grid default empty text "No items found").

### customfields/CustomFieldRelationGrid.js — go.customfields.CustomFieldRelationGrid → src/customfields/CustomFieldRelationGrid.mjs
Map row: map:193, map status before this diff: done. Verdict: done
- REPLACED: entity `Field` (Field/get for the databaseName) — `CustomFieldRelationGrid.js:33` → neo `src/customfields/CustomFieldRelationGrid.mjs:41,123` (the card gets the field object and filters by `field.databaseName`).
- HERE: text "No items to display" — neo `src/grid/GridPanel.mjs:378` (the card hides when empty, as ExtJS).

### customfields/CustomFields.js — go.customfields.CustomFields → src/customfields/customFields.mjs
Map row: map:194, map status before this diff: done. Verdict: done
- HERE: method `getRelations` — neo `src/customfields/customFields.mjs:96` `getRelationFields(entity)`.
- REPLACED: methods `getFieldDefinitions`, `getColumns` — `CustomFields.js:132,149` → neo `src/customfields/gridColumns.mjs:53` `createColumns(entity)` (neo stores need no field definitions).
- REPLACED: method `getFieldsForEntity` — `CustomFields.js:165` → neo `src/customfields/customFields.mjs:78,86` (`getFieldSets(entity)` + `getFields(fieldSet)`).
- REPLACED: method `getFormFieldSets` — `CustomFields.js:197` → neo `src/customfields/form.mjs:53` `addCustomFieldsTo(win)`.
- REPLACED: method `filterFieldSets` — `CustomFields.js:215` → neo `src/customfields/customFields.mjs:133` `matchesFilter()`, applied by `src/customfields/FormFieldSet.mjs:3`.
- REPLACED: method `getFormFields` (batch edit dialogs) — `CustomFields.js:228` → neo `src/form/BatchEditDialog.mjs:177-198` (the batch edit dialog adds the custom fields itself).
- REPLACED: method `getDetailPanels` — `CustomFields.js:304` → neo `src/customfields/DetailFieldsets.mjs:151`.
- HERE: entity `Fieldset` — neo `src/customfields/customFields.mjs:40` `load()`.

### customfields/DetailPanel.js — go.customfields.DetailPanel → src/customfields/DetailFieldsets.mjs
Map row: map:195, map status before this diff: done. Verdict: done
- REPLACED: edge `phone` (one column on mobile) — `DetailPanel.js:11` → neo `resources/scss/src/apps/go/customfields/DetailFieldsets.scss:3-6` (`grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr))` falls to one column on a narrow screen).

### customfields/EntityPanel.js — go.customfields.EntityPanel → src/customfields/EntityDialog.mjs
Map row: map:198, map status before this diff: done. Verdict: done
- HERE: text "Import fieldsets from JSON-file" (import button) — neo `src/customfields/EntityDialog.mjs:63-71` (UploadButton "Import", admin only, `importJson()`; reworded).
- HERE: text "Importing..." — neo `src/customfields/EntityDialog.mjs:504` `importJson()` (feedback "Import messages" at :519).
- HERE: text "No items to display" — neo `src/grid/GridPanel.mjs:378`.
- DONE: text "Deleting..." (mask) — `EntityPanel.js:462` → neo `src/customfields/EntityDialog.mjs:488-494` (`saving` flag while the delete runs). Now a text mask (owner decision 2026-12-17, `docs/neo-core-components.md` "Load masks").

### customfields/ExportDialog.js — go.customfields.ExportDialog, go.customfields.ExportPanel → src/customfields/ExportDialog.mjs
Map row: map:199, map status before this diff: done. Verdict: done
- HERE: text "Save" (download button) — neo `src/customfields/ExportDialog.mjs:65` ("Export"; reworded).

### customfields/FieldDialog.js — go.customfields.FieldDialog → src/customfields/FieldDialog.mjs
Map row: map:200, map status before this diff: done. Verdict: done
- REPLACED: config `entityStore`, method `initFormItems` (module types add fields) — `FieldDialog.js:3,45` → neo `src/customfields/fieldTypes.mjs:11-32` (`registerFieldType(name, {items: dialog => ({general, validation, options, cards}), beforeLoad, beforeSave})`, loaded through the registry `customFieldsAdmin`).

### customfields/FieldSetCombo.js — go.customfields.FieldSetCombo → src/customfields/FieldSetDialog.mjs
Map row: map:201, map status before this diff: done. Verdict: done
- NOT NEEDED: text "Parent field set" — `FieldSetCombo.js:4` (its only user overrides the label with "Show on tab", `customfields/FieldSetDialog.js:63`; neo has that combo at `src/customfields/FieldSetDialog.mjs:88-99`).

### customfields/FieldSetDialog.js — go.customfields.FieldSetDialog → src/customfields/FieldSetDialog.mjs
Map row: map:202, map status before this diff: done. Verdict: done
- HERE: config `stateId` — neo `src/Window.mjs:195` (inherited; a subclass may set it).
- REPLACED: config `entityStore`, method `initFormItems` (addressbook adds its field set options) — `FieldSetDialog.js:4,22` → neo `src/customfields/FieldSetDialog.mjs:14-24` `registerFieldSetExtension(entity, extension)` (used by go/modules/community/addressbook/views/neo/customFieldsAdmin.mjs:3).

### customfields/FormFieldSet.js — go.customfields.FormFieldSet → src/customfields/FormFieldSet.mjs
Map row: map:203, map status before this diff: done. Verdict: done
- FIXED (2026-12-17): edge `phone` — ExtJS `FormFieldSet.js:9-11` sets `fieldSet.columns = 1` on mobile/tablet; neo `resources/scss/src/apps/go/customfields/FormFieldSet.scss:31` stacks `.go-cf-columns` into one column (in their order, full width) at `max-width: 576px` (`PHONE_WIDTH` of `src/util/device.mjs:12`). A media query, not `watchPhone()`: a dialog's field set has no viewport above it, so `watchPhone()` never fires there, and CSS also follows a rotated phone. A tablet keeps its columns (differs from ExtJS on purpose: a tablet is wide enough). Tests: `www/views/neo/tests/customFieldPhoneSelectColors.test.mjs`, `www/views/neo/e2e/customFieldPhoneSelectColors.spec.mjs`.
Card: `20261217-110825-neo-core-custom-fields-on-phone-one-colu`

### customfields/SystemSettingsPanel.js — go.customfields.SystemSettingsPanel → src/customfields/SystemSettingsPanel.mjs
Map row: map:204, map status before this diff: done. Verdict: done
- HERE: text "Custom fields" — neo `src/systemsettings/cards.mjs:20`.
- HERE: text "Manage default permissions" — neo `src/defaultpermissions/DefaultPermissionsPanel.mjs:40`.

### customfields/type/Attachments.js — go.customfields.type.Attachments → src/customfields/types.mjs
Map row: map:205, map status before this diff: done. Verdict: done
- HERE: text "Attachments" (type label) — neo `src/customfields/fieldTypes.mjs:234`.

### customfields/type/Checkbox.js — go.customfields.type.Checkbox → src/customfields/types.mjs
Map row: map:207, map status before this diff: done. Verdict: done
- HERE: text "Checkbox" (type label) — neo `src/customfields/fieldTypes.mjs:151`.
- HERE: text "Checked" (detail label) — neo `src/customfields/types.mjs:310` (detail shows the field name with "Yes"; reworded).

### customfields/type/CheckboxDialog.js — go.customfields.type.CheckboxDialog → src/customfields/fieldTypes.mjs
Map row: map:208, map status before this diff: done. Verdict: done
- REPLACED: method `initFormItems` — `CheckboxDialog.js:2` → neo `src/customfields/fieldTypes.mjs:11-29` (`registerFieldType` `items`).

### customfields/type/Data.js — go.customfields.type.Data → src/customfields/types.mjs
Map row: map:209, map status before this diff: done. Verdict: done
- HERE: text "Data" — neo `src/customfields/fieldTypes.mjs:141`.

### customfields/type/Date.js — go.customfields.type.Date → src/customfields/types.mjs, src/form/DateField.mjs
Map row: map:211, map status before this diff: done. Verdict: done
- HERE: text "Date" (type label) — neo `src/customfields/fieldTypes.mjs` (type list; the extractor's hit `src/comments/CommentDialog.mjs:39` is unrelated, the label sits with the other types there).

### customfields/type/DateTime.js — go.customfields.type.DateTime → src/customfields/types.mjs
Map row: map:213, map status before this diff: done. Verdict: done
- HERE: text "Date and time" — neo `src/customfields/fieldTypes.mjs:158`.

### customfields/type/EncryptedText.js — go.customfields.type.EncryptedText → src/customfields/types.mjs
Map row: map:215, map status before this diff: done. Verdict: done
- HERE: text "Encrypted text" — neo `src/customfields/fieldTypes.mjs:138`.
- HERE: text "Value copied to clipboard" (click to copy in the detail) — neo `src/customfields/types.mjs:276` (`copyValueHtml`) and `src/clipboard.mjs:84`.

### customfields/type/FunctionField.js — go.customfields.type.FunctionField → src/customfields/types.mjs
Map row: map:216, map status before this diff: done. Verdict: done
- HERE: type label `Function` — neo `src/customfields/fieldTypes.mjs:196-197` (registerFieldType('FunctionField', {label: t('Function')})).

### customfields/type/Html.js — go.customfields.type.Html → src/customfields/types.mjs
Map row: map:220, map status before this diff: done. Verdict: done
- HERE: type label `HTML` — neo `src/customfields/fieldTypes.mjs:140`.

### customfields/type/MultiSelect.js — go.customfields.type.MultiSelect → src/customfields/types.mjs, src/form/Chips.mjs
Map row: map:222, map status before this diff: done. Verdict: done
- HERE: `label`, `iconCls`, text `Multi Select` — neo `src/customfields/fieldTypes.mjs:178-180` (label + Material `icon`).
- REPLACED: `getDialog` — ExtJS `customfields/type/MultiSelect.js:16` → neo `src/customfields/fieldTypes.mjs:178-182` (the type's `items` give the options fieldset of the shared FieldDialog).
- REPLACED: `renderDetailView`, `getFieldDefinition` (convert to text) — ExtJS `customfields/type/MultiSelect.js:28`, `:85` → neo `src/customfields/types.mjs:326` (`detailHtml`; grids use it via `cellHtml()` `types.mjs:472`).
- REPLACED: `createFormFieldConfig` (chips over the options) — ExtJS `customfields/type/MultiSelect.js:53` → neo `src/customfields/types.mjs:325` (`formField`: GO.form.Chips with `options`).
- HERE: `getColumn` sortable false — neo `src/customfields/types.mjs:328` (`column: {sortable: false}`).
- HERE: `getFilter` (select, multiple, wildcards) — neo `src/filter/filterTypes.mjs:609-611` (customFieldFilter()).
- REPLACED: module VesselMultiSelect extends this class — amd `vessels/views/extjs3/customfield/VesselMultiSelect.js` → amd `vessels/views/neo/customFieldTypes.mjs:96` (registerType('VesselMultiSelect', …)).

### customfields/type/Notes.js — go.customfields.type.Notes → src/customfields/types.mjs
Map row: map:224, map status before this diff: done. Verdict: done
- HERE: type label `Notes` — neo `src/customfields/fieldTypes.mjs:184-185`.

### customfields/type/NotesDialog.js — go.customfields.type.NotesDialog → src/customfields/fieldTypes.mjs
Map row: map:225, map status before this diff: done. Verdict: done
- HERE: `Type` label above the name — neo `src/customfields/FieldDialog.mjs:103` (`t('Type') + ': ' + label`); the Notes `onlyName` form `src/customfields/fieldTypes.mjs:187-193`.

### customfields/type/Number.js — go.customfields.type.Number → src/customfields/types.mjs
Map row: map:226, map status before this diff: done. Verdict: done
- HERE: type label `Number` — neo `src/customfields/fieldTypes.mjs:145-146`.

### customfields/type/Select.js — go.customfields.type.Select → src/customfields/types.mjs
Map row: map:229, map status before this diff: done. Verdict: done
- HERE: `label`, `iconCls` — neo `src/customfields/fieldTypes.mjs:166-168`.
- REPLACED: `getDialog` — ExtJS `customfields/type/Select.js:16` → neo `src/customfields/fieldTypes.mjs:166-177` (Options card with SelectOptionsField in the shared FieldDialog).
- REPLACED: `createFormFieldConfig` (treeselectfield) — ExtJS `customfields/type/Select.js:103` → neo `src/customfields/types.mjs:318` (one LocalCombo of flattened "A > B" options).
- NOT NEEDED: `getFieldType` ("int") — ExtJS `customfields/type/Select.js:111` (Ext.data.Store field typing; neo stores keep raw JMAP values).
- HERE: `getFilter` — neo `src/filter/filterTypes.mjs:609-611` (select with the flattened options, multiple + wildcards).
- NOT NEEDED: module user `www/modules/files/CustomField.js` (type "File") — its `registerType()` is commented out (`modules/files/CustomField.js:60`), so no classic client offers it either (see `modules/files/views/neo/PORTING.md:36`).
- FIXED (2026-12-17, not listed): option colours — ExtJS `customfields/type/Select.js:28-51` (renderDetailView) and `:163-182` (getColumn renderer, renderMode "cell") → neo `src/customfields/types.mjs:532` `optionHtml()`: the foreground as text colour, a background as a `go-cf-status` chip (`resources/scss/src/apps/go/Viewport.scss:13`, ExtJS Paper `.status`); the detail view (`TYPES.Select.detailHtml`, `types.mjs:320`) always, a grid cell (`cellHtml`) only in render mode "cell"; "row" stays `rowStyle()` (`types.mjs:494`). Only valid hex colours (3, 4, 6 or 8 digits) are written (`hexColor()` :520), and a value saved with an option that was disabled later keeps its text and colours (`optionText()` :59 also looks at disabled options, which fixes the MultiSelect detail as well). Tests: `www/views/neo/tests/customFieldPhoneSelectColors.test.mjs`, `www/views/neo/e2e/customFieldPhoneSelectColors.spec.mjs` (detail chip).
Card: `20261217-110825-neo-core-custom-fields-on-phone-one-colu`

### customfields/type/TemplateField.js — go.customfields.type.TemplateField → src/customfields/types.mjs
Map row: map:232, map status before this diff: done. Verdict: done
- HERE: type label `Template` — neo `src/customfields/fieldTypes.mjs:210-211`.

### customfields/type/Text.js — go.customfields.type.Text → src/customfields/types.mjs, src/customfields/conditions.mjs
Map row: map:234, map status before this diff: done. Verdict: done
- HERE: `label`, `iconCls` — neo `src/customfields/fieldTypes.mjs:137` (label + Material `icon`).
- HERE: `hideInNewFieldTypes` — neo `hideInNew` `src/customfields/fieldTypes.mjs:17`, honoured at `src/customfields/EntityDialog.mjs:314`; used by addressbook MultiContact `go/modules/community/addressbook/views/neo/customFieldsAdmin.mjs:88`.
- REPLACED: `getDialog` — ExtJS `customfields/type/Text.js:19` → neo `registerFieldType()` `src/customfields/fieldTypes.mjs:41`, items per type (`:135-137`).
- REPLACED: `renderDetailView` (sync or async via detailComponent.setValue) — ExtJS `customfields/type/Text.js:37` → neo `detailHtml` (may return a Promise) `src/customfields/types.mjs:265`, awaited in `src/customfields/DetailFieldsets.mjs:125`.
- REPLACED: `createFormFieldConfig` (label with prefix, hint, maxLength, validationRegex, relatedFieldCondition) — ExtJS `customfields/type/Text.js:48-110` → neo `baseConfig()` `src/customfields/types.mjs:69-95` + `formField` `:264`; conditions `src/customfields/form.mjs:141-178`.
- NOT NEEDED: `getFieldType`, `getFieldDefinition` — ExtJS `customfields/type/Text.js:310`, `:321` (Ext.data.Store field definitions; neo columns read `customFields.<databaseName>` directly, `src/customfields/gridColumns.mjs:37-44`).
- REPLACED: `getRelations` (store relations for names) — ExtJS `customfields/type/Text.js:335` → neo `nameEntity` + loaded names `src/customfields/types.mjs:333,338,362`, `src/customfields/gridColumns.mjs:74`.
- REPLACED: `getColumn` (header, hiddenInGrid, sortable) — ExtJS `customfields/type/Text.js:345` → neo `src/customfields/gridColumns.mjs:37-44` (`hidden: !!field.hiddenInGrid`) and per type `column`.
- HERE: `getFilter` (string, wildcards, multiple) — neo `src/filter/filterTypes.mjs:597-600`.
- REPLACED: module subclasses (amd Port, Vessel, sf epo Document/Contact) — neo `registerType()` `src/customfields/types.mjs:440` with `filter`, `formField`, `detailHtml`…; registered by amd `vessels/views/neo/customFieldTypes.mjs:84,96`, amd `ports/views/neo/customFieldTypes.mjs`, sf `epo/views/neo/customFieldTypes.mjs`.

### customfields/type/TextArea.js — go.customfields.type.TextArea → src/customfields/types.mjs
Map row: map:235, map status before this diff: done. Verdict: done
- HERE: type label `Text area` — neo `src/customfields/fieldTypes.mjs:139`.

### customfields/type/TreeSelectField.js — go.customfields.type.TreeSelectField → src/customfields/types.mjs
Map row: map:238, map status before this diff: partial. Verdict: done (no member GAP; the map's "partial" is the known UX difference: one flat combo with path labels instead of one combo per level)
- REPLACED: events `select`, `change` (drive conditional fields) — ExtJS `customfields/type/TreeSelectField.js:18`, `:105` → neo LocalCombo `change`, listened to in `src/customfields/form.mjs:175-178`.
- NOT NEEDED: events `invalid`, `valid` — ExtJS `customfields/type/TreeSelectField.js:204`, `:211` (re-fire of the per-level combos' validation; neo fields validate themselves, `src/form/Field.mjs:234-255`).

### customfields/type/YesNo.js — go.customfields.type.YesNo → src/customfields/types.mjs
Map row: map:241, map status before this diff: done. Verdict: done
- HERE: type label `Yes or no` — neo `src/customfields/fieldTypes.mjs:160-161`.

### customfields/type/YesNoDialog.js — go.customfields.type.YesNoDialog → src/customfields/fieldTypes.mjs
Map row: map:242, map status before this diff: done. Verdict: done
- HERE: Default combo `Yes` / `No` — neo `src/customfields/fieldTypes.mjs:163` (defaultField('YesNo') renders `src/customfields/types.mjs:314`, `[{id: 1, name: t('Yes')}, {id: -1, name: t('No')}]`).

### util.js — go.util, go.lookupPrincipal, go.print, go.reload, go.Colors → src/util.mjs, src/Format.mjs, src/clipboard.mjs, src/Mail.mjs, src/download.mjs, src/print.mjs, src/export/exportEntities.mjs, src/import/importFile.mjs
Map row: map:245, map status before this diff: done. Verdict: done
- DONE: `Exporting...` body mask — ExtJS `util.js:495` → neo `src/export/exportEntities.mjs:89` (background export with the "Export in progress" notification). Now a text mask (owner decision 2026-12-17, `docs/neo-core-components.md` "Load masks").
- HERE: `Importing...` — neo `src/import/CsvMappingDialog.mjs:472`, addressbook `go/modules/community/addressbook/views/neo/view/ImportDialog.mjs:123`.
- HERE: `Importing is in progress in the background…` — neo `src/import/ImportFileDialog.mjs:138` (direct import) and `src/import/CsvMappingDialog.mjs:490`.

### data/EntityStore.js — go.data.EntityStore → src/jmap/Client.mjs
Map row: map:246, map status before this diff: done. Verdict: done
- REPLACED: `single(id)` — ExtJS `data/EntityStore.js:100` → neo `client.get(entity, [id])` `src/jmap/Client.mjs:299` (module users amd chat EntityCache / libs TreeStateTrait are ExtJS-only code).
- REPLACED: event `changes` (created/updated/destroyed ids) — ExtJS `data/EntityStore.js:32` → neo `stateChange` {changed, states} `src/jmap/Client.mjs:756`; stores and details reload (`src/data/JmapStore.mjs:192`, `src/detail/Panel.mjs:239-248`). neo keeps no entity cache, so no per-id diff is needed.
- NOT NEEDED: event `error` — ExtJS `data/EntityStore.js:32` (declared only; neo calls reject their promise).
- HERE: `statemismatch` — neo `src/jmap/Client.mjs:828` (refused set, state re-read, lists reload).
- REPLACED: args `sinceState` (Foo/changes) — GOUI `JmapDataSource.ts:156` → neo re-queries on `stateChange` instead of fetching changes (no client cache).
- HERE: `Entity/query`, `Entity/get` — neo `src/jmap/Client.mjs:280` (queryGet), `:299` (get).

### data/Store.js — go.data.Store → src/data/JmapStore.mjs
Map row: map:251, map status before this diff: done. Verdict: done
- NOT NEEDED: `autoDestroy` — ExtJS `data/Store.js:65` (neo stores die with their owner; JmapStore.destroy `src/data/JmapStore.mjs:207`).
- NOT NEEDED: `enableCustomFields` — ExtJS `data/Store.js:71` (ExtJS adds custom field record fields; neo reads `customFields` from the raw entity, nothing to switch off; sf bakalari ItemStore only turns it off).
- HERE: `loadData` — neo `setDataAndFireLoad()` `src/data/setData.mjs:23`.
- NOT NEEDED: `loadRecords` — ExtJS `data/Store.js:121` (only wraps the translation module context).
- NOT NEEDED: events `beforedestroy`, `destroy`, `beforesave` — ExtJS `data/Store.js:143,147,177` (no module listens to them; grep of go/modules, modules, sf, amd: none outside vendored xlsx).
- HERE: `save()` → `Entity/set` update — neo `src/data/JmapStore.mjs:281-372` (trackChanges). ExtJS also sent create/destroy of phantom/removed records; no module calls go.data.Store.save() (the hits are EntityStore.save), the only core caller is `links/CreateLinkButton.js:181`.

### data/StoreTrait.js — go.data.StoreTrait → src/data/JmapStore.mjs
Map row: map:252, map status before this diff: done. Verdict: done
- REPLACED: event `changes` (after a reload on entity changes) — ExtJS `data/StoreTrait.js:192` → neo `stateChange` → push reload `src/data/JmapStore.mjs:192-205`.
- DONE: friendly messages for a timeout / lost connection — ExtJS `data/StoreTrait.js:52`, `:76` → neo `src/jmap/Client.mjs:959` (`#transportError()`); a store's `loadError` shows it under "Request error" (`src/Notify.mjs:31` takes `error.title`). Tests `www/views/neo/tests/clientTransportErrors.test.mjs`, `www/views/neo/e2e/transportErrors.spec.mjs`; card 20261217-110824.
- DONE: `unsupportedSort` recovery — ExtJS `data/StoreTrait.js:54-66` → neo `src/data/JmapStore.mjs:1122`: a sorted load the server refuses clears the sorters (neo's setter loads again unsorted, no loadError) and fires `unsupportedSort`; GO.grid.GridPanel `onUnsupportedSort()` (`src/grid/GridPanel.mjs:811`) syncs the header and saves the state without the sort. Also on `dbException`: GO's `EntityController::defaultQuery()` (`www/go/core/jmap/EntityController.php:336`) only recognises MySQL's "order clause", MariaDB 11 says "in 'ORDER BY'", so a dev/card install never answers unsupportedSort (upstream fix: match both; then drop dbException in JmapStore). Tests `www/views/neo/tests/gridLoadMaskKeys.test.mjs`, `www/views/neo/e2e/gridLoadMaskKeys.spec.mjs`; card 20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting.
Card: `20261217-110824-neo-core-request-timeout-and-translated`, `20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting`

### defaultpermissions/SystemSettingsPanel.js — go.defaultpermissions.SystemSettingsPanel → src/systemsettings/cards.mjs
Map row: map:256, map status before this diff: done. Verdict: done
- HERE: `Select an entity to manage the default permissions when new items are created.` — neo `src/defaultpermissions/DefaultPermissionsPanel.mjs:30`.

### detail/AddButton.js — go.detail.addButton → src/links/AddLinkButton.mjs
Map row: map:257, map status before this diff: partial. Verdict: done
- HERE: `iconCls` — neo `src/links/AddLinkButton.mjs:33` (`icon: 'add_link'`).
- REPLACED: `menu` (buildMenu: Existing item, linkWindows, E-mail files) — ExtJS `detail/AddButton.js:14,143-264` → neo `onClick()` `src/links/AddLinkButton.mjs:98-128` (Existing item, E-mail, E-mail files, ModuleRegistry `linkWindows`, the detail's `addMenuItems`).
- REPLACED: `detailView` — ExtJS `detail/AddButton.js:15` → neo GO.detail.Panel creates the button itself and calls `setEntity(entity, id, record)` `src/detail/Panel.mjs:201,589`.
- HERE: entity `Link` create and `Could not create link` / `Error` — neo `src/links/links.mjs:68-92` (Link/set, code 11 "already linked" ignored, other refusals thrown with the server's reason and shown by notifyError `src/links/AddLinkButton.mjs:273`).
- NOT NEEDED: `E-mail from template`, `Document from template` — ExtJS `detail/AddButton.js:44,65` (legacy documenttemplates module: not in this repo `www/modules/`, and the neo package ships no business/pro modules).
- NOT NEEDED: `Workflow` — ExtJS `detail/AddButton.js:99` (legacy workflow pro module, absent; only for File/Folder/Order).
- FIXED: disabled below write permission — ExtJS `detail/AddButton.js:112-120` (`setDisabled(pl < go.permissionLevels.write)` on detail load) → neo `setEntity()` `src/links/AddLinkButton.mjs:60-67`: a record whose `permissionLevel` (or legacy `permission_level`) is below write disables the button; without a level (GO.links.LinkBrowser passes no record) it stays enabled, as ExtJS (`undefined < write` is false; a null level disables, as there). GO.detail.Panel passes the record `src/detail/Panel.mjs:589`. Tests `www/views/neo/tests/links.test.mjs`, `www/views/neo/e2e/addLinkButtonPermission.spec.mjs`; card 20261217-110825.
Card: `20261217-110825-neo-core-add-link-button-disabled-below`

### detail/CreateModifyPanel.js — go.detail.CreateModifyPanel → src/detail/CreateModifyPanel.mjs
Map row: map:258, map status before this diff: done. Verdict: done
- HERE: `collapsible` — neo card with collapse button and `stateId` `src/detail/CreateModifyPanel.mjs:31` (Card collapse `src/detail/Card.mjs:9,36-42`).
- REPLACED: `entityStore` "Principal" — ExtJS `detail/CreateModifyPanel.js:4` → neo `relations` Principal lookup `src/detail/CreateModifyPanel.mjs:63`.
- REPLACED: `tpl` — ExtJS `detail/CreateModifyPanel.js:7` → neo `cellsHtml()` render `src/detail/CreateModifyPanel.mjs:64-70` (module users only do `new go.detail.CreateModifyPanel()`, e.g. sf `announcements/views/extjs3/AnnouncementDetail.js:49`).
- REPLACED: `update(data)` — ExtJS `detail/CreateModifyPanel.js:27` → neo `setEntity()` / `setRecord()` `src/detail/CreateModifyPanel.mjs:40,49`.
- HERE: `Entity/get` of Principal — neo `src/detail/CreateModifyPanel.mjs:63` (via GO.Relations).

### detail/Panel.js — go.detail.Panel → src/detail/Panel.mjs
Map row: map:259, map status before this diff: done. Verdict: done
- NOT NEEDED: `store` — ExtJS `detail/Panel.js:29` (unused by the panel itself).
- HERE: `data` → `record` — neo `src/detail/Panel.mjs:541`.
- HERE: `currentId` → `requestedId` / `record.id` — neo `src/detail/Panel.mjs:429`.
- HERE: `entityStore` → `entityName` — neo `src/detail/Panel.mjs` config `entityName` (doc `:47`).
- REPLACED: `onChanges`, `initEntityStore` (reload on own and related entity changes) — ExtJS `detail/Panel.js:87,115` → neo `watch` + relations followed on `stateChange` `src/detail/Panel.mjs:239-248`.
- REPLACED: `reset`, `internalReset`, event `reset` — ExtJS `detail/Panel.js:134-142,139` → neo `load(null)` / `showRecord(null)` `src/detail/Panel.mjs:425-440,512` (empty state).
- REPLACED: `onLoad`, `applyTemplateToItems`, `internalLoad`, event `load` — ExtJS `detail/Panel.js:162,180,205,225` → neo `showRecord()` → `renderRecord(record)` hook and cards' `setEntity()` `src/detail/Panel.mjs:512-620,623`.
- REPLACED: event `beforeload` — ExtJS `detail/Panel.js:259` → neo overridable `fetchRecord(id)` `src/detail/Panel.mjs:468`.
- HERE: `Entity/get` — neo `src/detail/Panel.mjs:468-470`.
- REPLACED: `Error` / `Sorry, an error occurred` alert — ExtJS `detail/Panel.js:273` → neo `notifyError()` `src/detail/Panel.mjs:453`.
- REPLACED: `addCustomFields`, `addCFRelationGrids`, `addLinks`, `addComments`, `addFiles`, `addHistory` — ExtJS `detail/Panel.js:287-317` → neo `cards` config `src/detail/Panel.mjs:31-38,104` ('customFields' incl. relation grids `src/customfields/DetailFieldsets.mjs:260`, 'links', 'comments', 'files', 'history' falling back to createModify).
- HERE (not listed, checked): external http links open in a new tab — neo `src/Format.mjs:637` (sanitizeHtml adds `target="_blank"`); activeItem for AI — neo `src/detail/Panel.mjs:534`; print — `:742`.

### detail/Property.js — go.detail.Property → src/customfields/DetailFieldsets.mjs, src/detail/PropertyList.mjs
Map row: map:260, map status before this diff: done. Verdict: done
- HERE: `label` — neo field name as label in `src/customfields/DetailFieldsets.mjs` (rendered per field next to `detailHtml`, `:125`).
- REPLACED: `setValue` (async custom field render, used by amd Port, sf epo Document/Contact) — ExtJS `detail/Property.js:45` → neo async `detailHtml` awaited `src/customfields/DetailFieldsets.mjs:125`.

### detail/ReadMore.js — go.detail.ReadMore → src/detail/ReadMore.mjs
Map row: map:262, map status before this diff: done. Verdict: done
- HERE: `setText` → `setHtml` — neo `src/detail/ReadMore.mjs:49`.

### detail/ScrollToTopButton.js — go.detail.ScrollToToButton → src/detail/ScrollToTopButton.mjs
Map row: map:263, map status before this diff: done. Verdict: done
- HERE: `iconCls` → `icon: 'arrow_circle_up'` — neo `src/detail/ScrollToTopButton.mjs:22`.

### emailtemplate/GridPanel.js — go.emailtemplate.GridPanel → src/emailtemplate/GridPanel.mjs
Map row: map:264, map status before this diff: done. Verdict: done
- HERE: `No items to display` — neo `src/list/ActionTable.mjs:106` (emptyText of the ActionTable the panel uses, `src/emailtemplate/GridPanel.mjs:91`).

### filter/FilterAddButton.js — go.filter.FilterAddButton → src/filter/FilterPanel.mjs
Map row: map:270, map status before this diff: done. Verdict: done
- HERE: `iconCls` / add menu — neo `src/filter/FilterPanel.mjs:62-69` (`icon: 'add'`, Filter / Input field).

### filter/FilterGrid.js — go.filter.FilterGrid → src/filter/FilterPanel.mjs
Map row: map:273, map status before this diff: done. Verdict: done
- REPLACED: `filterStore` — ExtJS `filter/FilterGrid.js:10` → neo `filterChange {filter}` event `src/filter/FilterPanel.mjs:297-305`; the module sets it on its store.
- NOT NEEDED: `hideHeaders`, `hidden`, `showMoreLoader` — ExtJS `filter/FilterGrid.js:14-18` (Ext grid presentation; neo uses a CheckList without headers, `src/filter/FilterPanel.mjs:73`).
- REPLACED: event `change` — ExtJS `filter/FilterGrid.js:82` → neo `filterChange` `src/filter/FilterPanel.mjs:303`.
- HERE: `Confirm delete` / `Are you sure you want to delete this item?` — neo `src/filter/FilterPanel.mjs:319-326` (ConfirmDialog "Are you sure you want to delete '{item}'?", reworded).
- HERE: empty selection edge (no checked filter → filter removed) — neo `src/filter/FilterPanel.mjs:283-295` (getFilter() returns undefined).
- HERE (checked): Edit/Delete disabled below manage — neo `src/filter/FilterPanel.mjs:75-85`.

### filter/FilterPanel.js — go.filter.FilterPanel → src/filter/FilterPanel.mjs
Map row: map:274, map status before this diff: done. Verdict: done
- NOT NEEDED: `defaultAnchor` — ExtJS `filter/FilterPanel.js:5` (anchor layout; neo vbox stretch `src/filter/FilterPanel.mjs:34`).
- REPLACED: event `variablefilterchange` — ExtJS `filter/FilterPanel.js:35` → neo one `filterChange` with fixed and input field conditions ANDed `src/filter/FilterPanel.mjs:283-305` (no module listens to `variablefilterchange`: grep of go/modules, sf, amd).

### filter/VariableFilterDialog.js — go.filter.VariableFilterDialog → src/filter/VariableFilterDialog.mjs
Map row: map:275, map status before this diff: done. Verdict: done
- HERE: entity `EntityFilter` — neo `src/filter/VariableFilterDialog.mjs:12` extends FilterDialog, which saves EntityFilter (`src/filter/FilterDialog.mjs:196`).

### filter/VariableFilterPanel.js — go.filter.VariableFilterPanel → src/filter/FilterPanel.mjs
Map row: map:276, map status before this diff: done. Verdict: done
- REPLACED: `filterStore` — ExtJS `filter/VariableFilterPanel.js:2` → neo `filterChange` `src/filter/FilterPanel.mjs:297-305`.
- HERE: `entityStore` "EntityFilter" — neo variableStore `src/filter/FilterPanel.mjs:101-106`.
- REPLACED: `getFilterCmp` (overridden by amd pms to scope by vessel) — ExtJS `filter/VariableFilterPanel.js:196`, amd `pms/views/extjs3/VariableFilterPanelOverride.js:15` → neo `variableField(def, scope)` `src/filter/filterTypes.mjs:520` + `setScope()` / `scopeFilter` `src/filter/FilterPanel.mjs:247`.
- NOT NEEDED: event `resize` — ExtJS `filter/VariableFilterPanel.js:187` (Ext layout refresh).
- REPLACED: event `change` — ExtJS `filter/VariableFilterPanel.js:191` → neo `userChange` → `onVariableChange()` `src/filter/FilterPanel.mjs:209,263`.
- HERE: args `filter` (values OR, fields AND) — neo `variableCondition()` `src/filter/filterTypes.mjs:563-584`.
- HERE: key `Enter` adds the typed value as a chip — neo `src/form/ChipsField.mjs:357`.
- HERE: delete confirm — neo `src/filter/FilterPanel.mjs:319-326` (reworded).

### filter/types/subconditions.js — go.filter.SubConditionsDialog, go.filter.types.subconditions → src/filter/types/subconditions.mjs
Map row: map:281, map status before this diff: done. Verdict: done
- REPLACED: button text `Edit` — ExtJS `filter/types/subconditions.js:33` → neo the button shows the description of the group `src/filter/FieldSet.mjs:172,286` (clicking it opens the dialog).
- HERE: `Empty` — neo `src/filter/FieldSet.mjs:149`.

### filter/variabletypes/number.js — go.filter.variabletypes.number → src/filter/filterTypes.mjs
Map row: map:283, map status before this diff: partial. Verdict: done
- REPLACED: event `select` — ExtJS `filter/variabletypes/number.js:17` → neo `userChange` of the field `src/filter/FilterPanel.mjs:209`.
- HERE: key `Enter` — neo `src/form/ChipsField.mjs:357`.
- DONE: operator combo (<, <=, >, >=, =) and numeric input — ExtJS `filter/variabletypes/number.js:18-52` → neo `src/filter/filterTypes.mjs:525-526` (`variableField()` gives a number filter a `goEditor`) and `numberVariableEditor()` :567: the FilterDialog's own number editor (`number.field()`, SelectField + GO.form.NumberField in the user's separators) with the operators as symbols (80px wide, as ExtJS), the filter title as the number's label and a Number custom field's decimals (`customFieldFilter()`; ExtJS kept 2); `src/filter/FilterPanel.mjs:202` renders it. Value as ExtJS getValue(): the number for "=", else "> 5"; an empty number removes the condition. Differs: the list filters as you type (ExtJS on Enter / operator pick), like the date input field. Tests `www/views/neo/tests/filterDialog.test.mjs` ("a number input field…"), `www/views/neo/e2e/numberVariableFilter.spec.mjs`; card 20261217-110825.
Card: `20261217-110825-neo-core-number-operator-filter-in-the-v`

### filter/variabletypes/string.js — go.filter.variabletypes.string → src/filter/filterTypes.mjs
Map row: map:285, map status before this diff: done. Verdict: done
- REPLACED: event `select` — ExtJS `filter/variabletypes/string.js:16` → neo `userChange` `src/filter/FilterPanel.mjs:209`.
- HERE: key `Enter` — neo `src/form/ChipsField.mjs:357`.

### form/AttachmentsField.js — go.form.AttachmentsField → src/form/AttachmentsField.mjs
Map row: map:287, map status before this diff: done. Verdict: done (2026-12-17)
- HERE: `getValue` — neo field `value` ([{blobId, name, …}], `src/form/AttachmentsField.mjs:12`) (amd tasks MessageDialog reads it).
- HERE: `Open` — neo link to the blob `src/form/AttachmentsField.mjs:199`.
- HERE: `Delete` — neo remove button `src/form/AttachmentsField.mjs:204-205`.
- HERE: `Upload` — neo "Attach files" button `src/form/AttachmentsField.mjs:102,225`.
- HERE (was GAP): `Add from Group-Office` — neo `addFromFiles` button (on by default when the files module registers `selectFiles`), `onAddFromFiles()` in `src/form/AttachmentsField.mjs`: picks with ModuleRegistry `selectFiles` and makes blobs with `files/file/createBlob` (`src/form/fileBlobs.mjs`, as ExtJS `createBlobs`). Off in the e-mail composer (own "Add from personal folder", `ComposerAttachmentsField.mjs`) and in the calendar's field (createBlob gives no type, `calendar/views/neo/view/field/AttachmentsField.mjs`); hidden in the comment editor by CSS like "Attach files". Tests: `tests/selectFromFiles.test.mjs`, `e2e/addFromFiles.spec.mjs`.
Card: `20261217-110825-neo-core-attach-insert-from-files-attach`

### form/BatchEditDialog.js — go.form.BatchEditDialog → src/form/BatchEditDialog.mjs
Map row: map:288, map status before this diff: done. Verdict: done
- REPLACED: `createFieldSet` (overridden by sf invoices InvoiceBatchEditDialog) — ExtJS `form/BatchEditDialog.js:38` → neo hooks `createFormItems()` / `restrictRows()` / `wrapItems()` / `createRow()` `src/form/BatchEditDialog.mjs:265-305`.
- HERE: `setIds` → `ids` config — neo `src/form/BatchEditDialog.mjs:71`.
- HERE: `submit` → `save()` with `Entity/set` update — neo `src/form/BatchEditDialog.mjs:387-420`.
- DONE: `Saving...` mask — ExtJS `form/BatchEditDialog.js:117` → neo save button disabled while saving `src/form/BatchEditDialog.mjs:401`. Now a text mask (owner decision 2026-12-17, `docs/neo-core-components.md` "Load masks").

### form/CheckboxGroup.js — go.form.CheckboxGroup → src/form/CheckboxGroup.mjs
Map row: map:289, map status before this diff: done. Verdict: done
- HERE: `getValue` / `setValue` (array of checked values) — neo `getSubmitValue()` `src/form/CheckboxGroup.mjs:172`, `applyValue()` `:182`.

### form/Chips.js — go.form.ChipsView, go.form.Chips → src/form/Chips.mjs
Map row: map:290, map status before this diff: done. Verdict: done
- NOT NEEDED: `multiSelect`, `overClass`, `itemSelector` — ExtJS `form/Chips.js:58-61` (Ext.DataView internals of the chip view).
- HERE: `pageSize` → `limit` — neo `src/form/Chips.mjs:89`.
- REPLACED: `valueField` — ExtJS `form/Chips.js:63` → neo `pickerRecordToValue` / `recordToValue()` `src/form/Chips.mjs:94,248`.
- HERE: `name` — neo form field name (`src/form/Field.mjs`).
- HERE: `entityStore` → `entity` — neo `src/form/Chips.mjs:48`.
- REPLACED: `comboStore` (local options) — ExtJS `form/Chips.js:101` → neo `options` `src/form/Chips.mjs:53`.
- NOT NEEDED: `store` — ExtJS `form/Chips.js:102` (internal store of the chips).
- REPLACED: `comboStoreConfig` (filter/sort of the picker) — ExtJS `form/Chips.js:105` → neo `jmapFilter`, `jmapSort`, `queryArgs`, `properties` `src/form/Chips.mjs:63-84`.
- HERE: `allowBlank` → `required` — neo `src/form/Field.mjs:234-255`.
- NOT NEEDED: `isFormField`, `getName` — ExtJS `form/Chips.js:176-177` (Ext BasicForm plumbing).
- HERE: `reset`, `isDirty`, `setValue`, `getValue`, `markInvalid`, `clearInvalid`, `validate`, `isValid`, events `change`, `invalid`, `valid` — neo GO.form.Field / neo field base `src/form/Field.mjs:35-38` (`error`), `:242-255` (getError, isValid), `clean` `:62`.
- REPLACED: `createComboBox` (overridden by amd backoffice/crew chips to customise the picker) — ExtJS `form/Chips.js:279` → neo `query()`, `showMenu()`, `recordDetails`, `displayRenderer`, `createNew` `src/form/Chips.mjs:78,100,111,286,356`.
- HERE: `Entity/get` of the value's records — neo `src/form/Chips.mjs:132`.
- NOT NEEDED: `Please select...` emptyText — ExtJS `form/Chips.js:330` (neo shows the label inline in the field, `placeholder` stays empty by design, `src/form/ChipsField.mjs:54-56,252-253`; hypothesis: matches GO 26 GOUI chips).

### form/ComboBox.js — go.form.ComboBox → src/form/ComboBox.mjs
Map row: map:291, map status before this diff: done. Verdict: done (2026-12-17: selectFirst() and the beforeSelect veto added).
- HERE: `selectFirst()` (load the store and take its first record as the value) — ExtJS `form/ComboBox.js:132` → neo `src/form/ComboBox.mjs:866` (loads when the store is not loaded or a load runs, so the first record is of the current filter; resolves to the record, not its id as ExtJS, since the neo value is the record; null when there is none; the sf callers do not use the result). The sf invoices ports can drop their own `client.queryGet(..., limit: 1)` (sf:invoices/views/neo/view/PaymentOrderDialog.mjs:170-185, PurchaseDialog.mjs:332); TaxProfileDialog.mjs:272 already loads the combo's store. Tests: `tests/jmapComboSelectFirst.test.mjs`, `e2e/comboSelectFirstBeforeSelect.spec.mjs`.
- REPLACED: `beforeselect` veto (a listener returns false and the pick does not happen) — ExtJS `form/ComboBox.js:71` → neo `beforeSelect(record, combo)` hook `src/form/ComboBox.mjs:246`, asked in `onListItemSelectionChange()` `:839` (false: the value stays, the list stays open and marks the value again) and on a forceSelection leave `:921` (a refused focused record is not taken). A hook, not an event: neo.mjs `fire()` drops listener results (node_modules/neo.mjs/src/core/Observable.mjs:286); same pattern as `Button.beforeShowMenu`. amd:invoices CostCodeCombo ports as `beforeSelect: record => record.active`; amd:esbjobs JobDialog.js:69 and sf:sqlmanager SettingsQueryDialog.js:421 only remember the previous value: `change` {oldValue}. Tests: as above.
- NOT NEEDED: `collapseOnSelect` — ExtJS `form/ComboBox.js:58` (every module sets it to the default `true`, e.g. go/modules/community/addressbook/views/extjs3/ContactCombo.js:138; the neo list closes on a pick).
- HERE: `groupField` (group headers in the list) — neo `src/list/TextList.mjs:65` via `listConfig: {groupField, groupRenderer}` (`src/form/ComboBox.mjs:205`).
- REPLACED: `preInitComp` / `postInitComp` (build the XTemplate list and the allowNew wiring) — ExtJS `form/ComboBox.js:80`, `:149` → neo `src/form/ComboBox.mjs:200,205` (`displayRenderer` / `listConfig` for the list look; allowNew is set up in `construct()` at `:251`).
- REPLACED: allowNew "Create new" record, `addCreateNewRecord`, `createNew`, event `beforecreatenew`, text `Create new` — ExtJS `form/ComboBox.js:181`, `:245`, `:253`, `:95` → neo `src/form/ComboBox.mjs:371` (`createFromText()`: Entity/set create or `createDialog` with the typed text) and `src/list/TextList.mjs:336` ("Create new: …" button). No module listens to `beforecreatenew` (grep core/sf/amd).
- REPLACED: `assertValue` (blur keeps a valid record or clears) — ExtJS `form/ComboBox.js:207` → neo `src/form/ComboBox.mjs:915` (`onFocusLeave()` on neo.mjs forceSelection).
- REPLACED: `resolveEntity` (fetch the entity of a preset id; amd CurrencyCombo / pms DocumentCombo override it) — ExtJS `form/ComboBox.js:307` → neo `src/form/ComboBox.mjs:639` (`resolveValue(id)`, overridable; "Not found or no access!" + `valueNotFound` at `:663-665`).
- HERE: `setValue` (id → record, placeholder until loaded) — neo `src/form/ComboBox.mjs:574` (`beforeSetValue()`).
- HERE: `clearValue` — neo `src/form/ComboBox.mjs:904` (`clear()`).
- REPLACED: `getParams` (text filter + `calculateTotal`) — ExtJS `form/ComboBox.js:444` → neo `src/form/ComboBox.mjs:145` (`filterName`, default "text") and `src/jmap/Client.mjs:282` (queryGet always sends `calculateTotal: true`).
- HERE: event `select` — neo node_modules/neo.mjs/src/form/field/ComboBox.mjs:774.
Card: `20261217-110825-neo-core-combobox-selectfirst-and-before`

### form/ComboBoxReset.js — go.form.ComboBoxReset → src/form/ComboBox.mjs
Map row: map:292, map status before this diff: done. Verdict: done.
- REPLACED: twin triggers `getTriggerWidth`, `initTrigger`, `trigger1Class`, `trigger2Class`, `onTrigger1Click`, `onTrigger2Click` — ExtJS `form/ComboBoxReset.js:20-27` → neo `src/form/ComboBox.mjs:834` + `src/form/clearCombo.mjs` (neo.mjs Text `clearable` trigger; amd:pms/views/extjs3/JobManualCombo.js:14-16 only borrows the clear icon/handler for its own trigger).
- REPLACED: events `change` and `clear` on the clear trigger — ExtJS `form/ComboBoxReset.js:34-35` → neo `src/form/clearCombo.mjs` (clear fires `change` with value null; sf:sqlmanager/views/extjs3/SettingsQueryDialog.js:464 `clear` listener maps onto a `change` to null).

### form/DateRangeField.js — go.form.DateRangeField, go.form.DateRangeFieldYearMenu → src/form/DateRangeField.mjs
Map row: map:294, map status before this diff: done. Verdict: done.
- REPLACED: `setThisWeek` (and the other preset setters) — ExtJS `form/DateRangeField.js:31` → neo `src/form/DateRangeField.mjs:226` (`setRange(from, until)`; go/modules/community/marketplaceserver/views/neo/view/ActivityPanel.mjs:179 uses it with `weekStart()`, go/modules/community/history/views/neo/view/Main.mjs:54 sets the value directly).
- HERE: `reset` — neo.mjs field `reset()` (node_modules/neo.mjs/src/form/field/Base.mjs:719).
- HERE: `getValue` — neo `value` (string "Y-m-d..Y-m-d", `>=`, `<`), `getRange()` at `src/form/DateRangeField.mjs:89`.
- REPLACED: `getRawValue` (display text for sqlmanager filter chips) — ExtJS `form/DateRangeField.js:270` → neo `src/form/DateRangeField.mjs:61` (static `toText(value)`).
- HERE: event `change` — neo `src/form/DateRangeField.mjs:238` (`userChange()`); clear button `:116`.
- NOT NEEDED: event `setvalue` — ExtJS `form/DateRangeField.js:263` (neo fires `change` on value changes; no module listens to `setvalue` of this class).
- HERE: texts `Start` / `End` (labels of the custom range pickers) — neo `src/form/DateRangeField.mjs:295-296` (reworded "From" / "Until" in the custom range dialog).

### form/Dialog.js — go.form.Dialog → src/form/Dialog.mjs
Map row: map:296, map status before this diff: done. Verdict: done (2026-12-17: the gap below is fixed).
- FIXED (2026-12-17): custom field sets the user may only read are left out of the edit dialog, as ExtJS `form/Dialog.js:206` (`fs.fieldSet.permissionLevel <= 10`) — neo `src/customfields/form.mjs:73` (`addCustomFieldsTo()` drops sets with `permissionLevel <= LEVEL_READ`, also for `fieldSetId` and the new-entity defaults, and `getChildFieldSets()` in `src/customfields/FormFieldSet.mjs` drops read-only child sets, so their fields are neither shown nor submitted). Differs from ExtJS on purpose: ExtJS still nests a read-only child set in a writable one and drops a writable child of a read-only set; neo leaves out the read-only child and shows the writable one at the top level (`topLevelFieldSets()`: a set without a parent in the form). Tests: `tests/customFieldReadOnlySets.test.mjs`, `e2e/customFieldReadOnlySets.spec.mjs`.
- HERE: `maximizable` — neo `src/Window.mjs:183` (header tool 'maximize' by default).
- REPLACED: `entityStore` — ExtJS `form/Dialog.js:16` → neo `src/form/Dialog.mjs:82` (`entityName`).
- REPLACED: `showCustomfields` — ExtJS `form/Dialog.js:26` → neo `src/form/Dialog.mjs:353` (override `addCustomFields()` to skip).
- REPLACED: `showLinks` / `addCreateLinkButton` — ExtJS `form/Dialog.js:27`, `:280` → neo `src/form/Dialog.mjs:111` (`hasLinks`, opt-in instead of automatic for linkable entities; buttons at `:236-253`).
- NOT NEEDED: `deferredRender`, `formPanelLayout`, `createFormPanel` — ExtJS `form/Dialog.js:33`, `:44`, `:171` (ExtJS tab/form layout plumbing; neo builds an EntityPanel + TabContainer in `construct()` `src/form/Dialog.mjs:189`).
- REPLACED: `closeOnSubmit` — ExtJS `form/Dialog.js:54` → neo `src/form/Dialog.mjs:101` (`closeOnSave`).
- REPLACED: `panels` / `addPanel` — ExtJS `form/Dialog.js:56`, `:276` → neo `src/form/Dialog.mjs:439` (`addCard(config)`).
- REPLACED: `closeWithModifications` — ExtJS `form/Dialog.js:115` → neo `src/form/Dialog.mjs:1029` (override `isModified()`; `requestClose()` `:1036` asks).
- REPLACED: `initButtons` (Save button + error dialogs) and texts `An error occurred. More details can be found in the console.` / `An unexpected error occurred. Please contact your administrator.` — ExtJS `form/Dialog.js:123-138` → neo `src/form/Dialog.mjs:226-280` (button bar built in `construct()`, subclasses add to it) and `:927` (`onSaveError()` shows the server's error text in the bar).
- REPLACED: `initTitleField` — ExtJS `form/Dialog.js:148` → neo `src/form/Dialog.mjs:134` (`titleField`, `updateTitle()` `:599`; default null instead of ExtJS "name", 78 neo files set it).
- REPLACED: `getCustomFieldSets` — ExtJS `form/Dialog.js:202` → neo `src/customfields/form.mjs` via `src/form/Dialog.mjs:353`.
- REPLACED: `setValues` / `getValues` — ExtJS `form/Dialog.js:299`, `:305` → neo `src/form/Dialog.mjs:92` (`values` config of a new entity) and `src/form/EntityPanel.mjs:193` (`form.getEntityValues()`).
- NOT NEEDED: `actionStart` / `actionComplete` (disable toolbars while loading) — ExtJS `form/Dialog.js:360`, `:382` (neo disables Save until ready and while saving, `src/form/Dialog.mjs:719-735`).
- REPLACED: `onLoad`, event `load`, `onReady`, event `ready` — ExtJS `form/Dialog.js:373`, `:107`, `:342` → neo `src/form/Dialog.mjs:578` (`formReady` event), `:589` (`onReady()`), EntityPanel `load` event `src/form/EntityPanel.mjs:119`.
- REPLACED: `onSubmit`, event `submit` — ExtJS `form/Dialog.js:378`, `:107` → neo `src/form/Dialog.mjs:797-812` (`afterSave()`, `save` event).
- REPLACED: `onBeforeSubmit` — ExtJS `form/Dialog.js:409` → neo `src/form/EntityPanel.mjs:349` (`beforesave` {data, isNew, cancel}, data mutable).
- HERE: `showFirstInvalidField` — neo `src/form/Dialog.mjs:957` (`focusFirstInvalid()`).
- HERE: `initFormItems` — neo `src/form/Dialog.mjs:343` (`createFormItems()`).
- HERE: `show` — neo Window shows on create (`src/Window.mjs`).
- NOT NEEDED: `delete()` with Entity/set `destroy` and texts `Confirm delete` / `Are you sure you want to delete this item?` — ExtJS `form/Dialog.js:345-356` (no caller of a dialog's `delete()` in core 26, sf or amd; deleting is done from grids/details).
Card: `20261217-110825-neo-core-form-dialog-leaves-out-read-onl`

### form/DurationField.js — go.form.DurationField → src/form/DurationField.mjs
Map row: map:297, map status before this diff: done. Verdict: done.
- NOT NEEDED: `submit` — ExtJS `form/DurationField.js:9` (CompositeField flag).
- REPLACED: `maxHours` — ExtJS `form/DurationField.js:11` → neo `src/form/DurationField.mjs:27` (`maxValue` in minutes; go/modules/community/tasks TaskDialog.js:204 sets 9000 h).
- HERE: `setValue` / `getValue` — neo `src/form/DurationField.mjs:115` (`beforeSetValue`, `outputFormat` 's' for Task.estimatedDuration seconds), `:139` (`getMinutes()`).
- HERE: event `change` — neo `src/form/DurationField.mjs:197` (`userChange()`).

### form/EntityPanel.js — go.form.EntityPanel → src/form/EntityPanel.mjs
Map row: map:298, map status before this diff: done. Verdict: done.
- REPLACED: `entityStore` — ExtJS `form/EntityPanel.js:5` → neo `src/form/EntityPanel.mjs:37` (`entity` name).
- NOT NEEDED: `buttonAlign` — ExtJS `form/EntityPanel.js:6` (Ext layout).
- REPLACED: `getValues` — ExtJS `form/EntityPanel.js:80` → neo `src/form/EntityPanel.mjs:193` (`getEntityValues()`), `:272` (`getModified()`).
- REPLACED: `isDirty` — ExtJS `form/EntityPanel.js:92` → neo `src/form/EntityPanel.mjs:294` (`isModified()`).
- REPLACED: `setValues`, events `setvalues` / `beforesetvalues` — ExtJS `form/EntityPanel.js:96`, `:23` → neo `src/form/EntityPanel.mjs:88-119` (`create(values)` / `load(id)`, events `beforeload` / `load`), neo.mjs `setValues()`.
- REPLACED: events `beforesubmit` / `submit` — ExtJS `form/EntityPanel.js:165`, `:182` → neo `src/form/EntityPanel.mjs:349` (`beforesave`), `:385` (`save`).
- HERE: JMAP `Entity/get` — neo `src/form/EntityPanel.mjs:109`, `:376`.
- HERE: JMAP `Entity/set` — neo `src/form/EntityPanel.mjs:361`.
- HERE: texts `Warning` / `The entity has been modified by someone else…` — neo `src/form/Dialog.mjs:875-876`.
- DONE: text `Saving...` (mask) — ExtJS `form/EntityPanel.js:167` → neo `src/form/Dialog.mjs:721` (`isLoading` while saving, Save disabled). Now a text mask (owner decision 2026-12-17, `docs/neo-core-components.md` "Load masks").
- REPLACED: text `Sorry, you don't have permissions to update this item` — ExtJS `form/EntityPanel.js:199` → neo `src/form/EntityPanel.mjs:408` (`describeError()` shows the SetError description, which the server sets to "Permission denied", go/core/jmap/EntityController.php:934).

### form/FileButtonField.js — go.form.FileButtonField → src/form/BlobField.mjs
Map row: map:299, map status before this diff: done. Verdict: done (2026-12-17, gaps fixed).
- FIXED: `idOnly` (submit only the blob id instead of the blob object) — ExtJS `form/FileButtonField.js:16`, `:150` → neo `src/form/BlobField.mjs` (`idOnly: true`: `getSubmitValue()` returns the id, null for none); used by: amd:formbuilder/views/extjs3/fields/ImageStatic.js:45. Tests: `tests/formFieldDetails.test.mjs` (card `20261217-110825-neo-core-small-form-field-details-blobfi`).
- NOT NEEDED: `showFileName` — ExtJS `form/FileButtonField.js:8` (neo shows the file as a link; amd:portcall DocumentSetDialog.js:35 only hides the name on the button, cosmetic).
- HERE: `showClearButton` — neo `src/form/BlobField.mjs:38` (`clearable`).
- HERE: `autoUpload` — neo `src/form/BlobField.mjs:210` (always uploads on select).
- NOT NEEDED: `submit` — ExtJS `form/FileButtonField.js:22` (CompositeField flag).
- HERE: `clearField` — neo `src/form/BlobField.mjs:255` (`onClearClick()`).
- REPLACED: `setFileNameField` — ExtJS `form/FileButtonField.js:96` → neo `src/form/BlobField.mjs:161` (`renderValue()`, overridable).
- HERE: `setValue` / `getRawValue` — neo `src/form/BlobField.mjs:112` (`beforeSetValue`), `value`.
- HERE: `disable` / `enable` — neo `disabled` config (checked in `src/form/BlobField.mjs:214`).
- REPLACED: event `setvalue` — ExtJS `form/FileButtonField.js:139` → neo `change` (`src/form/BlobField.mjs:227`).
- HERE: text `Clear` (clear button tooltip) — neo `src/form/BlobField.mjs:82` (reworded "Remove").
Card: `20261217-110825-neo-core-small-form-field-details-blobfi`

### form/FileField.js — go.form.FileField → src/form/BlobField.mjs, src/form/ImageField.mjs
Map row: map:300, map status before this diff: done. Verdict: done.
- HERE: `autoUpload` — neo `src/form/BlobField.mjs:210` (uploads on select).
- REPLACED: `startUpload(files)` (upload a dropped file) — ExtJS `form/FileField.js:141` → neo `src/form/BlobField.mjs:210` (`onInputChange({files})` takes a file list); go/modules/community/marketplaceserver/views/neo/view/ReleaseDialog.mjs:187 uses its own PackageField `upload(file)`.
- REPLACED: events `fileselected` / `uploadstart` / `uploadcomplete` / `uploadfailed` — ExtJS `form/FileField.js:70`, `:155` → neo `src/form/BlobField.mjs:227` (`change` after upload), `:231-236` (failure: field error + notifyError); no module listens to them (grep core/sf/amd).

### form/FormContainer.js — go.form.FormContainer → src/form/FormContainer.mjs
Map row: map:301, map status before this diff: done. Verdict: done.
- HERE: `isFormField` — neo `src/form/FormContainer.mjs:27` (`isContainerField`).
- HERE: `getName` — neo `src/form/FormContainer.mjs:29` (`name`).
- REPLACED: `findField` — ExtJS `form/FormContainer.js:68` → neo node_modules/neo.mjs/src/form/Container.mjs:147 (async `getField(name)`) and `src/form/FormContainer.mjs:70` (`getChildFields()`).
- REPLACED: `setNotDirty` — ExtJS `form/FormContainer.js:98` → neo `src/form/FormContainer.mjs:162`, `:185` (`applyValue(value, true)` / `reset(value)`).
- NOT NEEDED: `joinValues` — ExtJS `form/FormContainer.js:114` (flattening of `customFields.x` names; neo nests by name, src/form/nestedFields.mjs).
- HERE: `setValue` — neo `src/form/FormContainer.mjs:162` (`applyValue`, `value` setter `:114`).
- HERE: `focus` — neo.mjs component `focus()` (node_modules/neo.mjs/src/component/Base.mjs:1745).
- REPLACED: event `setvalue` — ExtJS `form/FormContainer.js:126` → neo `change` (`src/form/FormContainer.mjs:63`).

### form/FormGroup.js — go.form.FormGroup, go.form.FormGroupItemContainer → src/form/FormGroup.mjs
Map row: map:302, map status before this diff: done. Verdict: done (2026-12-17, card `20261217-110825-neo-core-formgroup-starter-row-focus-on`).
- DONE: `startWithItem` with `checkForNewRow` — ExtJS `form/FormGroup.js:69`, `:316`, `:229-235` → neo `src/form/FormGroup.mjs` `startWithItem` (`required` implies it), `starterRow()`, `addStarterRow()`, `onChildChange()`, `getValueRows()`: an empty FormGroup shows a ready row that is no value (not submitted, not validated, not dirty) until edited; editing the last row adds the next ready row at once (ExtJS on tabbing out), so Tab from it lands in the new row; `addValue()` and a foreign drop go before the ready row; Add focuses a waiting ready row instead of adding one. Core tasks AlertFields sets it false (neo default); the amd users get it when their ports set `startWithItem: true`. Tests `www/views/neo/tests/formGroupStarterRow.test.mjs`, `www/views/neo/e2e/formGroupStarterRow.spec.mjs` (demo `#dev/modulecomponents`, "Add phone").
- DONE: Add focuses the new row (ExtJS `form/FormGroup.js:271` `focusNewField`) → neo `src/form/FormGroup.mjs` `focusRow()` (first focusable item, no tooltip shown); the drag handle has the "Drag to sort" tooltip (`:437`) → neo `FormGroup.dragHandle()` `tooltip`. Same tests.
- HERE: `dirty` — neo `src/form/FormGroup.mjs:442` (`isDirty`).
- NOT NEEDED: `hideLabel` — ExtJS `form/FormGroup.js:56` (neo FormGroup has no label).
- REPLACED: `hideBbar`, `btnCfg`, `initBbar` — ExtJS `form/FormGroup.js:58`, `:61`, `:249` → neo `src/form/FormGroup.mjs:174-181` (`addButtonText`: no text, no button).
- REPLACED: `editable` (hide add/delete) — ExtJS `form/FormGroup.js:62` → neo `src/form/FormGroup.mjs:114` (the row config includes `FormGroup.removeButton()` only when the module wants it; `addButtonText` for Add).
- REPLACED: `mapKey`, `markDeleted`, `nextMapId` — ExtJS `form/FormGroup.js:65`, `:67`, `:345` → neo `src/form/MapField.mjs:27-50` (GO.form.MapField: object keyed by id, removed keys leave the map, new keys from `lastKey`).
- HERE: `ddGroup` — neo `src/form/FormGroup.mjs:62` (`dragGroup`).
- NOT NEEDED: `updateCls` — ExtJS `form/FormGroup.js:149` (CSS bookkeeping; amd esbjobs/formbuilder overrides only restyle).
- HERE: `initSortable` — neo `src/form/FormGroup.mjs:189` (`sortable` + `enableDragDrop`).
- REPLACED: `createNewItem` / `addPanel` — ExtJS `form/FormGroup.js:302`, `:370` → neo `src/form/FormGroup.mjs:377`, `:398` (`buildField(value)`, `addValue()`).
- REPLACED: `each` / `getAllFormFields` — ExtJS `form/FormGroup.js:336`, `:652` → neo `src/form/FormGroup.mjs:341`, `:345` (`getRows()`, `getChildFields()`).
- HERE: `createDragHandle` — neo `src/form/FormGroup.mjs:156` (`dragHandle()`).
- HERE: `getName` — neo `name` (`src/form/FormContainer.mjs:29`).
- REPLACED: `setNotDirty` — ExtJS `form/FormGroup.js:490` → neo `src/form/FormGroup.mjs:353`, `:432` (`applyValue(value, true)` / `reset()`).
- HERE: `setValue` / `getValue` — neo `src/form/FormGroup.mjs:353`, `:349`.
- REPLACED: `markInvalid` / `clearInvalid` — ExtJS `form/FormGroup.js:621`, `:628` → neo row fields' own `error` / `validate(false)` (`src/form/FormGroup.mjs:454`), server errors via `src/form/EntityPanel.mjs:418`.
- NOT NEEDED: `findBy` — ExtJS `form/FormGroup.js:675` (keeps Ext BasicForm from cascading into rows; neo nestedFields.mjs hides rows from the form).
- REPLACED: event `newitem` — ExtJS `form/FormGroup.js:297` → neo `change` from `addValue()` (`src/form/FormGroup.mjs:425`); sf invoices InvoiceItemsField.js:134 only recalculates totals on it.
- NOT NEEDED: event `setvalue` — ExtJS `form/FormGroup.js:561` (load is a form `load`; neo `change` for user edits).
Card: `20261217-110825-neo-core-formgroup-starter-row-focus-on`

### form/GridField.js — go.form.GridField → src/form/GridField.mjs
Map row: map:303, map status before this diff: done. Verdict: done.
- HERE: `setValue` — neo `src/form/GridField.mjs:647` (`value` setter), `:657` (`applyValue`).

### form/ImageField.js — go.form.ImageField → src/form/ImageField.mjs
Map row: map:306, map status before this diff: done. Verdict: done.
- NOT NEEDED: `autoSize` — ExtJS `form/ImageField.js:41` (Ext.emptyFn).
- NOT NEEDED: `hideLabel` — ExtJS `form/ImageField.js:47` (neo ImageField has no label unless given).
- HERE: `autoUpload` — neo `src/form/ImageField.mjs:80` (uploads on select).
- REPLACED: `onClick` (menu Upload / Clear) — ExtJS `form/ImageField.js:102` → neo `src/form/ImageField.mjs:56-77` (click on the picture opens the file chooser, a delete icon clears).
- HERE: `name`, `isFormField`, `getName` — neo field `name` (GO.form.Field).
- HERE: `isDirty`, `setValue`, `getValue` — neo.mjs field `isDirty` getter (node_modules/neo.mjs/src/form/field/Base.mjs:124), `value`, `src/form/ImageField.mjs:48`.
- HERE: `markInvalid` / `clearInvalid` / `isValid` — neo `src/form/ImageField.mjs:121` (`getError()`: upload error) via GO.form.Field.
- HERE: text `Clear` — neo `src/form/ImageField.mjs:74` (reworded "Delete").

### form/NumberField.js — go.form.NumberField → src/form/NumberField.mjs
Map row: map:311, map status before this diff: done. Verdict: done.
- NOT NEEDED: `serverFormats` — ExtJS `form/NumberField.js:2` (legacy flag for posting localized strings; neo always submits a Number, `src/form/NumberField.mjs:213`).

### form/PasswordGeneratorField.js — go.form.PasswordGeneratorField → src/form/PasswordGeneratorField.mjs
Map row: map:312, map status before this diff: done. Verdict: done (2026-12-17, gaps fixed).
- FIXED: the generate trigger's "Generate password" tooltip and accessible name — ExtJS `form/PasswordGeneratorField.js:6-11` → neo `src/form/PasswordGeneratorField.mjs` (GenerateTrigger `title` and `aria-label`). Tests: `tests/formFieldDetails.test.mjs`, `e2e/formFieldDetails.spec.mjs` (card `20261217-110825-neo-core-small-form-field-details-blobfi`).
- REPLACED: `triggerConfig` — ExtJS `form/PasswordGeneratorField.js:6` → neo `src/form/PasswordGeneratorField.mjs:69` (`triggers: [GenerateTrigger]`); sf:ntfy/views/extjs3/TopicField.js:12 extends Ext.form.TriggerField, not this class.
Card: `20261217-110825-neo-core-small-form-field-details-blobfi`

### form/RadioGroup.js — go.form.RadioGroup → src/form/RadioGroup.mjs
Map row: map:314, map status before this diff: done. Verdict: done.
- HERE: `getValue` / `setValue` — neo `src/form/RadioGroup.mjs:125` (`getSubmitValue`), `:136` (`applyValue`).
- REPLACED: `getErrors` — ExtJS `form/RadioGroup.js:60` → neo `src/form/RadioGroup.mjs:178-194` (`isEmptyAndRequired()`, `validate()`).

### form/RecipientCombo.js — go.form.RecipientCombo → src/form/RecipientCombo.mjs
Map row: map:315, map status before this diff: done. Verdict: done
- FIXED (2026-12-17): suggestions from `Search/email` — neo `src/form/RecipientCombo.mjs:331` `suggest()` calls `Search/email` like ExtJS, so every address of a contact, the server order (last mail time when the user's e-mail setting asks for it), the module hooks `searchemail` / `searchemailcontacts` and ACLs all come from the server (`go/core/controller/Search.php:37`); the claim held: `Principal::$email` is one `?string` (`go/core/model/Principal.php:45`). The department (`extra`) shows after the address and `photoBlobId` as the item picture (`:312-313`, ExtJS tpl `form/RecipientCombo.js:30-35`). The same address twice (a user and their own contact) is shown once, the first in the server order (the user, unless last-mail sorting puts the contact first); `limit` (10) cuts the server's 20, so more than 20 needs paging with `position`. LEFT (server, as in the classic client): `Search.php:75-77` joins a user's contact for its department without the contact ACL, so a user's department shows even when the Users address book is not readable; a core change, outside this card. Tests: `www/views/neo/tests/recipientComboMenu.test.mjs` ("suggests from Search/email"), e2e `go/modules/community/addressbook/views/neo/e2e/recipientSuggestions.spec.mjs`.
- was GAP: suggestions come from `Principal/query` instead of `Search/email` — ExtJS `form/RecipientCombo.js:15`; neo: `src/form/RecipientCombo.mjs:328-333` queries Principal (users + contacts, one `email` per principal); missing: every e-mail address of a contact (go/core/controller/Search.php:90-91 joins addressbook_email_address), ordering by the user's last mail to the contact (Search.php:94 em_contacts_last_mail_times), the department `extra`, and the `searchemail` / `searchemailcontacts` hooks for modules (Search.php:109, :125); used by: user-visible (task / mail recipient suggestions).
- NOT NEEDED: `valueField` / `displayField` (`full_email`) — ExtJS `form/RecipientCombo.js:7-8` (neo value is `[{name, email}]` chips, `src/form/RecipientCombo.mjs:22`).
Card: `20261217-110825-neo-core-recipientcombo-suggestions-from`

### form/RecurrenceField.js — go.form.RecurrenceField → src/form/RecurrenceField.mjs
Map row: map:316, map status before this diff: done. Verdict: done.
- NOT NEEDED: `editable` — ExtJS `form/RecurrenceField.js:3` (TriggerField text not editable; neo shows text + menu).
- HERE: `fieldLabel` / text `Recurrence` — neo `labelText` (caller sets it, `src/form/RecurrenceField.mjs:40`).
- HERE: `getValue` / `setValue` — neo `src/form/RecurrenceField.mjs:76` (`beforeSetValue`, value = JMAP RecurrenceRule or null).
- HERE: `parseRule` — neo `src/form/RecurrenceField.mjs:103` (static `toText(rule, start)`).
- HERE: text `At days` (weekday choice in the custom dialog) — neo `src/form/RecurrenceField.mjs:288` (weekday row, shown for weekly).
- HERE: text `Customize recurrence` — neo `src/form/RecurrenceField.mjs:267` (reworded "Customize").

### form/SelectField.js — go.form.SelectField → src/form/SelectField.mjs
Map row: map:318, map status before this diff: done. Verdict: done.
- NOT NEEDED: `valueField`, `displayField`, `mode`, `triggerAction`, `editable`, `forceSelection` — ExtJS `form/SelectField.js:17-22` (Ext store/combo settings; neo options are `{value, text}` objects in a fixed, non-editable menu, `src/form/SelectField.mjs:28-31`; a module with another store shape maps it to options).

### form/TimeField.js — go.form.TimeField → src/form/TimeField.mjs
Map row: map:321, map status before this diff: done. Verdict: done.
- REPLACED: setValue / getValue (asInteger seconds/minutes, "H:i" → "H:i:s") — ExtJS `form/TimeField.js:61`, `:80` → neo `src/form/TimeField.mjs:134` (beforeSetValue() normalises any input to the field's value format via toMinutes()/fromMinutes() at :97/:117; the neo `value` property is the getter). Used by go/modules/community/tasks/views/extjs3/ContinueTaskDialog.js:68.

### form/multiselect/Field.js — go.form.multiselect.Field → src/form/multiselect/Field.mjs
Map row: map:322, map status before this diff: partial. Verdict: done.
- FIXED: `storeBaseParams` — neo `src/form/multiselect/Field.mjs:191` `queryArgs` (the name ComboBox/Chips use), passed to the list's JmapStore (:262, `src/data/JmapStore.mjs:85`); GO.form.multiselect.Window has `queryArgs` too (`src/form/multiselect/Window.mjs:52`, :100), as the ExtJS Window passed storeBaseParams. No neo caller needs it yet: the amdmaps portlet settings (ExtJS `MapPortletSettingsDialog.js:45`) were ported with LocationChips, which already sends `queryArgs: {viewType: 'combo'}`. Test `www/views/neo/tests/multiselectQueryArgs.test.mjs`.
- REPLACED: `valueIsId` — ExtJS `form/multiselect/Field.js:18` → neo `src/form/multiselect/Field.mjs:211` (no `idField` = the value is the ids; `idField` set = record-shaped `[{<idField>: id}]`, i.e. ExtJS valueIsId:false).
- REPLACED: `entityStore` — ExtJS `form/multiselect/Field.js:32` → neo `src/form/multiselect/Field.mjs:167` (`entity` name, JmapStore).
- REPLACED: `displayField` — ExtJS `form/multiselect/Field.js:25` → neo `src/form/multiselect/Field.mjs:444` (overridable rowData(); amd:tasks/views/neo/view/TaskPortletSettingsDialog.mjs:32 shows `path` this way). Modules using 'display' (imap/ldapauthenticator) need the same small override.
- REPLACED: setValue / getValue — ExtJS `form/multiselect/Field.js:159`, `:198` → neo `src/form/multiselect/Field.mjs:49` (ValueField beforeSetValue) and `:107` / `:355` getSubmitValue().
- NOT NEEDED: isValid — ExtJS `form/multiselect/Field.js:225` (always returned true; neo ValueField has no constraints, so it is valid as well).
- REPLACED: "Add" button opening the select window — ExtJS `form/multiselect/Field.js:103` → neo `src/form/multiselect/Field.mjs:234-266` (searchable check list of all items instead of a list of chosen items plus Add window; map row already notes it).
- HERE: empty text "Empty" — neo `src/form/multiselect/Field.mjs:246` (reworded "No items to display").
Card: `20261217-110825-neo-core-multiselect-field-storebasepara`

### form/multiselect/Window.js — go.form.multiselect.Window → src/form/multiselect/Window.mjs
Map row: map:323, map status before this diff: done. Verdict: done.
- HERE: title "Add" — neo `src/form/multiselect/Window.mjs:14` (title is given by the caller, e.g. 'Visible lists').
- HERE: "No items to display", "Name" column — neo `src/form/multiselect/Field.mjs:246`, `:287` (the window hosts the multiselect check list).
- HERE: "Ok" button — neo `src/form/multiselect/Window.mjs:114` (reworded "Save").

### grid/DateColumn.js — go.grid.DateColumn, go.grid.NumberColumn, go.grid.ValutaColumn → src/grid/DateColumn.mjs
Map row: map:325, map status before this diff: done. Verdict: done.
- HERE: `align: "right"` — neo `src/grid/DateColumn.mjs:37` (columnDefaults() sets `cellAlign: 'right'`; modules pass neo's `cellAlign`). Used by go/modules/business/invoices/views/extjs3/PaymentOrderGrid.js.

### grid/EditorGridPanel.js — go.grid.EditorGridPanel → src/grid/CellEditing.mjs, src/grid/GridPanel.mjs
Map row: map:326, map status before this diff: done. Verdict: done.
- DONE: `loadMask: true` (grid masked "Loading..." while its store loads) — ExtJS `grid/EditorGridPanel.js:15` → neo `src/grid/GridPanel.mjs:305` (`loadMask`, default true) masks the rows "Loading..." from the store's beforeLoad to its load / loadError, after `LOAD_MASK_DELAY` (300 ms, so push reloads do not flash; `onEmptyBeforeLoad()` :789, `hideLoadMask()` :824 clears only its own mask). GO.data.JsonStore fires the same events, so legacy-store grids get it too. Tests `www/views/neo/tests/gridLoadMaskKeys.test.mjs`, `www/views/neo/e2e/gridLoadMaskKeys.spec.mjs`; card 20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting.
- REPLACED: getView() (go.grid.GridView) — ExtJS `grid/EditorGridPanel.js:34` → neo `src/grid/GridPanel.mjs:421` (`rowCls` for getRowClass, `totalDisplay` :368, neo.mjs grid `view`/bodies). Module uses (invoices InvoiceItemGrid, CreditAllocationDialog, sqlmanager SeriesGrid) reach ExtJS view DOM (refresh, findRowIndex) and are rewritten in a port, not mapped 1:1.
Card: `20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting`

### grid/GridPanel.js — go.grid.GridPanel → src/grid/GridPanel.mjs, src/grid/EntityList.mjs
Map row: map:327, map status before this diff: done. Verdict: done.
- DONE: `loadMask: true` — ExtJS `grid/GridPanel.js:18` → neo `src/grid/GridPanel.mjs:305` (`loadMask`, default true) masks the rows "Loading..." from the store's beforeLoad to its load / loadError, after `LOAD_MASK_DELAY` (300 ms, so push reloads do not flash; `onEmptyBeforeLoad()` :789, `hideLoadMask()` :824 clears only its own mask). GO.data.JsonStore fires the same events, so legacy-store grids get it too. Tests `www/views/neo/tests/gridLoadMaskKeys.test.mjs`, `www/views/neo/e2e/gridLoadMaskKeys.spec.mjs`; card 20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting.
- REPLACED: getView() — ExtJS `grid/GridPanel.js:38` → neo `src/grid/GridPanel.mjs:421` (rowCls, totalDisplay, neo.mjs grid view). Module uses (e.g. go/modules/community/tasks/views/extjs3/MainPanel.js:455 drop target on view.mainBody) are ExtJS DOM plumbing a port rewrites.
Card: `20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting`

### grid/GridTrait.js — go.grid.GridTrait → src/grid/GridTrait.mjs, src/grid/GridPanel.mjs, src/grid/MultiSelectToolbar.mjs, …
Map row: map:328, map status before this diff: done. Verdict: done.
- DONE: Ctrl+A selects all rows of the grid (not in an input) — ExtJS `grid/GridTrait.js:331-341` → neo `src/grid/GridPanel.mjs:2334` (`initSelectAllKeys()`, multiSelect grids): Ctrl/Cmd+A registered with the main-thread addon `WS/HotKeys` with `within: true` (`src/main/addon/HotKeys.mjs:17`: only while the focus is in the grid and not in a field; the addon prevents the browser's select-all of the page text, which the App worker cannot), `goHotKey` → selectAllRecords(). Tests `www/views/neo/tests/gridLoadMaskKeys.test.mjs`, `www/views/neo/e2e/gridLoadMaskKeys.spec.mjs`; card 20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting.
- DONE: "Deleting..." mask while Entity/set destroy runs — ExtJS `grid/GridTrait.js:428` → neo `src/data/destroyEntities.mjs:95`: the owner (the grid, or the module view / detail that deletes) is masked "Deleting..." from the confirm to the answer, and a second delete of the same owner meanwhile returns false without asking. Tests `www/views/neo/tests/gridLoadMaskKeys.test.mjs`, `www/views/neo/e2e/gridLoadMaskKeys.spec.mjs`; card 20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting.
- REPLACED: `groupchange` event — ExtJS `grid/GridTrait.js:576` → neo `src/grid/GridPanel.mjs:2450` (header menu "Group by this field" with grouping kept in the grid state; the event only fed ExtJS stateEvents, e.g. amd:invoices/views/extjs3/InvoiceDetail.js:745).
- HERE: "Clear selection" back button — neo `src/grid/MultiSelectToolbar.mjs:95-97` (tooltip reworded "Back").
- HERE: "{count} selected" — neo `src/grid/MultiSelectToolbar.mjs:193` (count + ' ' + t('selected')).
- HERE: delete confirm texts ("selected item", "{count} items", "Confirm delete") — neo `src/data/destroyEntities.mjs:50-54`.
- REPLACED: "Error" with notDestroyed list — ExtJS `grid/GridTrait.js:457` → neo `src/data/destroyEntities.mjs:94-100` (one dialog listing refused items, notifyError for a failed request).
Card: `20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting`

### grid/GridView.js — go.grid.GridView → src/grid/GridPanel.mjs
Map row: map:329, map status before this diff: done. Verdict: done.
- NOT NEEDED: `extend` — ExtJS `grid/GridView.js:27` (Ext.define keyword, not a member).
- REPLACED: `htmlEncode: true` — ExtJS `grid/GridView.js:28` → neo `src/grid/Column.mjs:31` (cells are escaped by default, `htmlValue: true` opts out).
- HERE: "items" total — neo `src/grid/GridPanel.mjs:363-368` (`totalDisplay`, rendered by `src/component/TableTitle.mjs:18`).
- NOT NEEDED: "Click to hide" — ExtJS `grid/GridView.js:43` (title of the floating total tab that hid on click; neo shows the total in the toolbar subtitle, nothing covers rows).

### grid/GroupingView.js — go.grid.GroupingView → src/grid/GridPanel.mjs, src/list/TextList.mjs
Map row: map:330, map status before this diff: partial. Verdict: done.
- NOT NEEDED: `extend` — ExtJS `grid/GroupingView.js:2` (Ext.define keyword).
- REPLACED: `htmlEncode` — ExtJS `grid/GroupingView.js:3` → neo `src/grid/Column.mjs:31`, group headers escaped at `src/grid/GridPanel.mjs:1594`.
- HERE: collapsing groups — neo `src/grid/GridPanel.mjs:83`, `:341` (`collapsibleGroups`); the map note "no collapsing groups" is stale.

### groups/GroupCombo.js — go.groups.GroupCombo, go.groups.GroupComboReset → src/groups/GroupCombo.mjs
Map row: map:334, map status before this diff: done. Verdict: done (2026-12-17, gaps fixed).
- FIXED: empty-field hint "Please select..." — ExtJS `groups/GroupCombo.js:5` → neo `src/groups/GroupCombo.mjs` construct (`placeholderText` unless the caller gives one). Tests: `tests/formFieldDetails.test.mjs`, `e2e/formFieldDetails.spec.mjs` (card `20261217-110825-neo-core-small-form-field-details-blobfi`).
- HERE: `fieldLabel` — neo `src/groups/GroupCombo.mjs:22` (`labelText`, default t('Group')).
- HERE: `hiddenName` — neo `src/groups/GroupCombo.mjs:14` (`name: 'groupId'`).
- HERE: `allowBlank` — inherited neo.mjs field `required` (neo default not required = ExtJS GroupComboReset; a port of GroupCombo sets `required: true` where ExtJS relied on allowBlank:false).
- REPLACED: `store` (gostore Group) — ExtJS `groups/GroupCombo.js:14` → neo `src/groups/GroupCombo.mjs:13-17` (`entity: 'Group'`, properties, jmapSort).
Card: `20261217-110825-neo-core-small-form-field-details-blobfi`

### groups/GroupDialog.js — go.groups.GroupDialog → src/groups/GroupDialog.mjs
Map row: map:335, map status before this diff: done. Verdict: done.
- HERE: admin-only Modules tab and save (`go.User.isAdmin` branch) — neo `src/groups/GroupDialog.mjs:73` (`client.isAdmin && me.addCard(...)`), save at `:103`.
- HERE: Module/set of the changed module permissions — neo `src/groups/GroupModuleGrid.mjs:315-331`.
- HERE: "Failed to save" — neo `src/groups/GroupModuleGrid.mjs:331` (thrown, shown by notifyError at `src/groups/GroupDialog.mjs:120`).

### groups/GroupMemberWindow.js — go.groups.GroupMemberWindow → src/groups/GroupMemberWindow.mjs
Map row: map:336, map status before this diff: done. Verdict: done.
- HERE: Principal list of the group — neo `src/groups/GroupMemberWindow.mjs:31-35` (GroupUserGrid, entity Principal at `src/groups/GroupUserGrid.mjs:22`, filter groupId).
- REPLACED: Group lookup for the title — ExtJS `groups/GroupMemberWindow.js:75` → neo `src/groups/GroupMemberWindow.mjs:48` (caller passes `groupName`).
- HERE: "Name", "No items to display" — neo `src/form/multiselect/Field.mjs:287`, `:246`.

### groups/GroupModuleGrid.js — go.groups.GroupModuleGrid → src/groups/GroupModuleGrid.mjs
Map row: map:337, map status before this diff: done. Verdict: done.
- HERE: `limit: 0` (all modules) — neo `src/groups/GroupModuleGrid.mjs:88` (`pageSize: 0`).
- HERE: "Modules" — neo `src/groups/GroupDialog.mjs:74` (card title).

### groups/GroupUserGrid.js — go.groups.GroupUserGrid → src/groups/GroupUserGrid.mjs
Map row: map:338, map status before this diff: done. Verdict: done.
- HERE: User entity filter on Principal — neo `src/groups/GroupDialog.mjs:59` (`jmapFilter: {entity: 'User', ...}`).
- HERE: "Members" — neo `src/groups/GroupDialog.mjs:56`.
- HERE: "No items to display" — neo `src/form/multiselect/Field.mjs:246`.

### groups/SystemSettingsGroupGrid.js — go.groups.SystemSettingsGroupGrid → src/groups/SystemSettingsGroupGrid.mjs
Map row: map:340, map status before this diff: done. Verdict: done.
- HERE: Edit / Delete row actions — neo `src/groups/SystemSettingsGroupGrid.mjs:72-73` (entityActions with GroupDialog; the GridPanel row menu gives Edit/Delete).
- HERE: "No items to display" — GridPanel empty state (`src/grid/GridPanel.mjs` emptyText, see doc at :116).

### import/ColumnSelectDialog.js — go.import.ColumnSelectDialog → src/import/ColumnSelectDialog.mjs
Map row: map:341, map status before this diff: done. Verdict: done.
- HERE: delete preset with confirmation ("Confirm", "Are you sure you want to delete this item?") — neo `src/import/ColumnSelectDialog.mjs:264-268` (reworded "Confirm delete" / "…delete '{item}'?").
- REPLACED: "Create new preset" (+ prompt for a name) — ExtJS `import/ColumnSelectDialog.js:120` → neo `src/import/ColumnSelectDialog.mjs:88-96`, `:225` (Name field + Save: a changed name saves a new preset).
- DONE: "Saving..." mask — ExtJS `import/ColumnSelectDialog.js:166` (short Entity/set; neo awaits it in savePreset()). Now a text mask (owner decision 2026-12-17, `docs/neo-core-components.md` "Load masks").

### import/CsvMappingDialog.js — go.import.CsvMappingDialog → src/import/CsvMappingDialog.mjs
Map row: map:346, map status before this diff: done. Verdict: done.
- FIXED: profile menu "Copy as…" ("Copy profile as" window: save the chosen column profile under a new name, the original stays) — ExtJS `import/CsvMappingDialog.js:56-63`, `:305` → neo `src/import/CsvMappingDialog.mjs:126-133` (Copy as… button beside Delete, enabled with a chosen profile, :279; clearing the profile combo lets go of it, :124), `copyProfile()` :324 (TextPrompt "Copy profile as" with the current name; OK lets go of the chosen profile, so the import sends no `mappingId` and `Spreadsheet::saveMapping()` creates a new ImportMapping under the new name; a late answer for the profile picked before is dropped, `profileRequest` :86). Tests `www/views/neo/tests/csvMappingCopyProfile.test.mjs`, `www/views/neo/e2e/csvMappingCopyProfile.spec.mjs`; card 20261217-110825.
- REPLACED: "Rename…" / "Rename profile" / "Ok" — ExtJS `import/CsvMappingDialog.js:22-48`, `:317` → neo `src/import/CsvMappingDialog.mjs:143`, `:480-482` (editable Name field saved with the chosen profile on import, ExtJS also saved the rename on import).
- REPLACED: "Sorry, an unknown error occurred." / "Error" — ExtJS `import/CsvMappingDialog.js:296`, `:619` → neo `src/import/CsvMappingDialog.mjs:245-247`, `:493-495` (notifyError with the server message).
- HERE: "Fixed value" — neo `src/import/MappingEditor.mjs:132`.
Card: `20261217-110825-neo-core-csvmappingdialog-copy-as-profil`

### import/SpreadSheetExportGrid.js — go.import.SpreadSheetExportGrid → src/import/ColumnSelectDialog.mjs
Map row: map:343, map status before this diff: done. Verdict: done.
- REPLACED: `entityStore` / loadSelection() — ExtJS `import/SpreadSheetExportGrid.js:14`, `:80` → neo `src/import/ColumnSelectDialog.mjs:33` (`entity`) and applyPreset() :190; the only module user has its own port: amd:buoys/views/neo/form/ExportColumnsField.mjs:13 (OptionsChips over Entity/exportColumns, value = column names).

### license/LicenseDialog.js — go.license.LicenseDialog → src/license/LicenseDialog.mjs
Map row: map:345, map status before this diff: done. Verdict: done.
- DONE: "Saving..." mask — ExtJS `license/LicenseDialog.js:65` → neo `src/license/LicenseDialog.mjs:144` (field and save buttons locked while saving). Now a text mask (owner decision 2026-12-17, `docs/neo-core-components.md` "Load masks").

### links/CreateLinkButton.js — go.links.CreateLinkButton → src/links/CreateLinkButton.mjs
Map row: map:346, map status before this diff: done. Verdict: done.
- REPLACED: load() — ExtJS `links/CreateLinkButton.js:304` → neo `src/links/CreateLinkButton.mjs:90` (afterSetOpen loads when opened).
- REPLACED: getNewLinks() — ExtJS `links/CreateLinkButton.js:308` → neo `src/links/CreateLinkButton.mjs:128` (`links` array + `change` event; createLinksFor() :144). User www/modules/email/EmailComposer.js:1300 is ported in modules/email/views/neo/view/composer/ComposerWindow.mjs.
- REPLACED: Link Entity/set create, `filter` arg — ExtJS `links/CreateLinkButton.js:76-82`, `:181` → neo `src/links/links.mjs:80-90` (createLinks()).
- REPLACED: "Sorry, the link could not be created." / "Error" — ExtJS `links/CreateLinkButton.js:345` → neo `src/links/links.mjs:87` (server's set error described, duplicates ignored like ExtJS code 11).
- HERE: "Links", "Name", "Description" — neo `src/links/CreateLinkButton.mjs:29` (label), list via LinkGridCard/links.mjs.

### links/CreateLinkWindow.js — go.links.CreateLinkWindow → src/links/CreateLinkWindow.mjs
Map row: map:347, map status before this diff: done. Verdict: done (2026-12-17).
- HERE (was GAP): `supportsFiles` (type list limited to entities with a files folder, plus File/Folder) — neo `src/links/CreateLinkWindow.mjs` `supportsFiles` → `src/links/EntityGrid.mjs` `supportsFiles` (types from `fileLinkTypeOptions()` in `src/links/linkTypes.mjs`: the server's Module `entities[].supportsFiles`); none checked searches the listed types only (ExtJS `CreateLinkWindow.js` search()). Set by the e-mail "Save to item" (`modules/email/views/neo/view/message/attachments.mjs` saveToItem(), a picked File saves into its folder) and the composer's "Add from item" (`ComposerWindow.mjs` pickItem()). Tests: `tests/links.test.mjs` (fileLinkTypeOptions, supportsFiles search), `modules/email/views/neo/e2e/email.spec.mjs` ("Add from item" offers only items with a files folder).
- REPLACED: link() (Link/set create, "Saving...", "Error") — ExtJS `links/CreateLinkWindow.js:139-170` → neo `src/links/CreateLinkWindow.mjs:166` (Add returns the picks; the caller creates links with `src/links/links.mjs` createLinks()).
- HERE: no type checked = search all types (selection edge) — neo `src/links/CreateLinkWindow.mjs:216`.
- HERE: `stateId` — inherited `src/Window.mjs:195` (CreateLinkWindow does not set it, so its size is not remembered; trivial).
- HERE: "Create link", "Ok" — neo `src/links/CreateLinkWindow.mjs:42`, `:166` (reworded "Add link", "Add").

### links/EntityCombo.js — go.links.EntityCombo → src/links/linkTypes.mjs
Map row: map:349, map status before this diff: done. Verdict: done.
- REPLACED: "Entity" combo label — ExtJS `links/EntityCombo.js:5` → neo "Has links to..." filter type in `src/filter/filterTypes.mjs` fed by linkFilterEntities() in `src/links/linkTypes.mjs`.

### links/EntityGrid.js — go.links.EntityGrid → src/links/EntityGrid.mjs
Map row: map:350, map status before this diff: done. Verdict: done.
- NOT NEEDED: "Name" column header — ExtJS `links/EntityGrid.js:67` (grid had `hideHeaders: true` at :13; neo check list `src/links/EntityGrid.mjs:86-87` has no header either).

### links/LinkBrowser.js — go.links.LinkBrowser → src/links/LinkBrowser.mjs
Map row: map:352, map status before this diff: partial. Verdict: done (2026-12-17).
- HERE (was GAP): preview pane (`getPreviewPanel()`) — neo `src/links/LinkBrowser.mjs` preview(): a row click shows the detail view the item's module registers (ModuleRegistry `detailViews`, the neo `linkDetail`: notes, tasks, comments) in a pane right of the list, wired like LinkDetailWindow (`wireLinkDetail()` in `src/links/LinkDetailWindow.mjs`: home / Edit open the item in its module and close the browser, Delete hides the pane); items without a detail view still open in their module (`src/links/links.mjs` onLinkListClick() `onRow`), "Open" in the row menu always does. Tests: `tests/links.test.mjs` (onRow, preview()), `e2e/linkBrowserPreview.spec.mjs`.
- NOT NEEDED: phone back tool (`GO.util.isMobileOrTablet()` branch) — ExtJS `links/LinkBrowser.js:201` (switches between list and preview pane; neo shows the pane beside the list, shortcut: on a phone the pane shares the width, a list/preview switch is a follow-up when phones use the Links window).
- REPLACED: "Name", "Type", "Modified at" columns — ExtJS `links/LinkBrowser.js:131-167` → neo `src/links/links.mjs:193-216` (list grouped by type, name and modified date per row).
- REPLACED: "Delete" row action (destroys the link) — ExtJS `links/LinkBrowser.js:276` → neo `src/links/links.mjs:260` (Unlink in the row menu, with confirmation at :101).

### links/LinkBrowserMenuItem.js — go.links.LinkBrowserMenuItem, go.links.LinkBrowserButton → src/links/LinkBrowserButton.mjs
Map row: map:353, map status before this diff: done. Verdict: done.
- NOT NEEDED: `iconCls` — ExtJS `links/LinkBrowserMenuItem.js:2` (ExtJS icon class default; neo button has its own icon; the 70 module files only place the button in detail toolbars).

### links/LinkGrid.js — go.links.LinkGrid → src/links/CreateLinkWindow.mjs
Map row: map:355, map status before this diff: done. Verdict: done.
- HERE: "Type" (type icon) and "No items to display" — neo `src/links/CreateLinkWindow.mjs:247` (type icon with title), GridPanel empty state.

### links/LinksDetailPanel.js — go.links.DetailPanel, go.links.getDetailPanels → src/links/DetailPanel.mjs
Map row: map:356, map status before this diff: done. Verdict: done.
- REPLACED: `limit: 5`, `position`, `calculateTotal: false`, `calculateHasMore: true` — ExtJS `links/LinksDetailPanel.js:11-14` → neo `src/links/LinkGridCard.mjs:46`, `:76`, `:82` (JmapStore pageSize 5 with Show more; the total is used for the card title, :212).
- HERE: "Show more..." — neo `src/links/LinkGridCard.mjs:14`, `:76` (GridPanel showMore button, `src/grid/GridPanel.mjs:831`).
- HERE: menu Edit / Unlink / Open — neo `src/links/links.mjs:258-260` ("Edit link" reworded).
- HERE: "Are you sure you want to unlink this item?" — neo `src/links/links.mjs:101-107` (reworded "…delete 'Link: {name}'?").

### login/BaseLoginPanel.js — go.login.BaseLoginPanel → src/login/AuthenticatorPanel.mjs
Map row: map:357, map status before this diff: done. Verdict: done.
- REPLACED: `success` event — ExtJS `login/BaseLoginPanel.js:6` → neo `src/login/AuthenticatorPanel.mjs:82` (`next` event; LoginView authenticates and advances, `apps/go/view/LoginView.mjs:350`). Users (sf:yubicoauthenticator) port to AuthenticatorPanel.
- DONE: "loading..." mask — ExtJS `login/BaseLoginPanel.js:54` → neo `apps/go/view/LoginView.mjs:381` (`panel.isLoading = true`). Now a text mask (owner decision 2026-12-17, `docs/neo-core-components.md` "Load masks").

### login/ForcePasswordChangePanel.js — go.login.ForcePasswordChangePanel → src/login/ForcePasswordChangePanel.mjs
Map row: map:359, map status before this diff: done. Verdict: done.
- HERE: "Next" — neo `src/login/AuthenticatorPanel.mjs:68`.
- HERE: "Invalid password" fallback — neo `src/login/AuthenticatorPanel.mjs:120` (error description first, else reworded "Invalid").

### login/ForgotDialog.js — go.login.ForgotDialog → apps/go/view/LoginView.mjs
Map row: map:360, map status before this diff: done. Verdict: done.
- HERE: title "Request a recovery email" — neo `apps/go/view/LoginView.mjs:144` (forgot card heading reworded "Enter your email address").
- REPLACED: "Recovery e-mail sent" notification — ExtJS `login/ForgotDialog.js:66` → neo `apps/go/view/LoginView.mjs:481` (same description text shown in the card).

### login/LoginPanel.js — go.login.LoginPanel → apps/go/view/LoginView.mjs
Map row: map:363, map status before this diff: done. Verdict: done.
- FIXED (card `20261217-110830-neo-core-settings-details-debug-warning`): with `$config['debug']` (`Neo.config.goDebug`, `go/core/webclient/Neo.php`) the login screen shows a closable warning toast once (`apps/go/view/LoginView.mjs` afterSetMounted(), `notify()`); tests `tests/settingsDetails.test.mjs`, e2e `e2e/settingsDetails.spec.mjs`. Was: debug mode warning ("Warning! Debug mode enabled", "Use $config['debug']=true; only with development … slows product_name down.") flyout when `GO.settings.config.debug` — ExtJS `login/LoginPanel.js:85-89`; neo: nothing (looked in `apps/go/view/LoginView.mjs`, `apps/go/app.mjs:95` uses debug only for dev demos); used by: user-visible (admins don't see that debug is on).
Card: `20261217-110830-neo-core-settings-details-debug-warning`

### login/RecoveryDialog.js — go.login.RecoveryDialog → apps/go/view/LoginView.mjs
Map row: map:364, map status before this diff: done. Verdict: done.
- HERE: "Loading" — neo `apps/go/view/LoginView.mjs:189`, `:521` ("Loading...").
- HERE: "Change" button — neo `apps/go/view/LoginView.mjs:222` (reworded "Save").
- HERE: "Success" + "Your password was changed successfully" — neo `apps/go/view/LoginView.mjs:583` (message in the card).

### login/UsernamePanel.js — go.login.UsernamePanel → apps/go/view/LoginView.mjs
Map row: map:365, map status before this diff: done. Verdict: done.
- REPLACED: per-code password errors ("Password is required", "Not found", "Invalid password") — ExtJS `login/UsernamePanel.js:91-98` → neo `apps/go/view/LoginView.mjs:290` (showError(result.message) with the server's message; the codes are mapped for authenticator cards at `src/login/ForcePasswordChangePanel.mjs:75`, `src/login/AuthenticatorPanel.mjs:120`).

### menu/EmojiMenu.js — go.menu.EmojiMenu → src/menu/EmojiMenu.mjs
Map row: map:366, map status before this diff: done. Verdict: done.
- HERE: `select` event — neo `src/menu/EmojiMenu.mjs:43` (renamed `emojiSelect` {emoji}, since neo lists fire `select` themselves).

### menu/StoreMenu.js — go.menu.StoreMenu → src/menu/StoreMenu.mjs
Map row: map:367, map status before this diff: done. Verdict: done.
- HERE: `displayField` — neo `src/menu/StoreMenu.mjs:52`.
- REPLACED: updateMenuItems() / onLoad() — ExtJS `menu/StoreMenu.js:84`, `:113` → neo `src/menu/StoreMenu.mjs:121` (`load` {records} after items were made) and reload() :184.
- REPLACED: `itemclick` — ExtJS `menu/StoreMenu.js:64` → neo `src/menu/StoreMenu.mjs:206` (`recordClick` {record, index}).
- REPLACED: `createitem` — ExtJS `menu/StoreMenu.js:64` → neo `src/menu/StoreMenu.mjs:60`, `:207` (`itemConfig(record, index)`).

### modules/GroupRights.js — go.modules.GroupRights → src/modules/GroupRights.mjs
Map row: map:368, map status before this diff: done. Verdict: done.
- REPLACED: show(module, rights) — ExtJS `modules/GroupRights.js:98` → neo `src/modules/GroupRights.mjs:37`, `:114` (configs `moduleId` + `rights`, loads the Module on construct; `Neo.create(...)` opens it, :18).

### modules/ModulePanel.js — go.modules.ModulePanel → src/modules/ModulePanel.mjs
Map row: map:369, map status before this diff: partial. Verdict: done.
- NOT NEEDED: setTitle() / `titlechange` — ExtJS `modules/ModulePanel.js:4-8` (kept the panel header empty while updating the tab; the listed module user amd:stabilityvalidator/views/extjs3/MainPanel.js:529 calls setTitle on its own windows, not on the module panel; neo takes the tab title from ModuleRegistry `title`, `src/modules/ModulePanel.mjs:616-626`).
- REPLACED (2026-12-17, was a GAP found by the Codex review): routeDefault() shows the first panel of a responsive layout for the module root — ExtJS `modules/ModulePanel.js:12-16`; neo `src/modules/ModulePanel.mjs:167` sends '' to onUnknownRoute(''), whose default drops the pending record and activates the center while the east is shown (`:328`; a phone on the west stays there): on a phone the browser's back from `#notes/note/1` to `#notes` showed the detail still, now the list. Modules that override onUnknownRoute() (calendar, email) keep their own root view. Tests: `tests/modulePanel.test.mjs`, `e2e/moduleRootRoutePhone.spec.mjs`. Card `20261217-112731-neo-core-modulepanel-root-route-shows-th`.
- HERE: route selects the grid row if not selected (selection edge) — neo `src/modules/ModulePanel.mjs:223` (showRecord(): east panel, row selected, pending record selected when it shows up, :117).

### modules/SystemSettingsModuleGrid.js — go.modules.SystemSettingsModuleGrid → src/modules/SystemSettingsModuleGrid.mjs
Map row: map:371, map status before this diff: done. Verdict: done.
- REPLACED: rpc `modules/module/updateModuleModel` (enable/disable of a non-refactored module) — ExtJS `modules/SystemSettingsModuleGrid.js:342` → neo `src/modules/SystemSettingsModuleGrid.mjs:227` (legacy `modules/module/update`; refactored modules Module/set at :220; the sort-order editor that also used it is commented out in ExtJS :205-210).
- HERE: "Modules", "No modules available", "Check your installation folder…", "Author", "Disable"/"Enable"/"Install" — neo `src/systemsettings/ModuleTiles.mjs:129-183`.
- DONE: "Saving..." mask, "Error" alert — ExtJS `modules/SystemSettingsModuleGrid.js:305`, `:397` (neo awaits the call and reports through notifyError). Now a text mask (owner decision 2026-12-17, `docs/neo-core-components.md` "Load masks").

### oauth/ClientGrid.js — go.oauth.ClientGrid → src/oauth/SystemSettingsPanel.mjs
Map row: map:373, map status before this diff: done. Verdict: done.
- HERE: Edit / Delete row menu — neo `src/systemsettings/EntityListPanel.mjs:466-467` (base of `src/oauth/SystemSettingsPanel.mjs:9`).
- HERE: "No items to display" — neo `src/list/ActionTable.mjs:106`.

### oauth/SystemSettingsPanel.js — go.oauth.SystemSettingsPanel → src/oauth/SystemSettingsPanel.mjs
Map row: map:374, map status before this diff: done. Verdict: done.
- HERE: "Oauth 2.0" — neo `src/systemsettings/cards.mjs:24`.

### pdftemplate/GridPanel.js — go.pdftemplate.GridPanel → src/pdftemplate/GridPanel.mjs
Map row: map:377, map status before this diff: done. Verdict: done.
- HERE: Edit / Copy / Delete row actions, Paste, Name and Language columns — neo `src/emailtemplate/GridPanel.mjs:82`, `:96-102` (pdftemplate GridPanel extends it with `entity: 'PdfTemplate'`).
- HERE: "Error" when pasting without a copy — neo `src/emailtemplate/GridPanel.mjs:252` ("Copy one first" now translated).
- HERE: "No items to display" — neo GridPanel/ActionTable empty state (`src/list/ActionTable.mjs:106`).

### permissions/AclOverviewGrid.js — go.permissions.AclOverviewGrid → src/permissions/AclOverviewDialog.mjs
Map row: map:379, map status before this diff: done. Verdict: done
- HERE: the "Filter" label and the "Please select..." placeholder of the group/module filter combos are now labelled combos (GroupCombo, "Module" LocalCombo) in the filter bar — neo `src/permissions/AclOverviewDialog.mjs:95-111`.

### permissions/SharePanel.js — go.permissions.SharePanel → src/permissions/SharePanel.mjs
Map row: map:380, map status before this diff: done. Verdict: done
- HERE: config `title` / text "Permissions": the card title comes from `addSharePanel({title = t('Permissions')})` — neo `src/form/Dialog.mjs:379`.
- REPLACED: form-field plumbing `isFormField`, `setValue`, `getValue`, `validate` — ExtJS `permissions/SharePanel.js:348-399` → neo `src/permissions/SharePanel.mjs:47` (hidden ShareValueField `name: 'acl'` that the form collects), `value` get/set `:279-283`, `getSubmitValue` `:298`, `reset` `:306`, `isDirty` `:290`.
- NOT NEEDED: `getName`, `clearInvalid` — ExtJS `permissions/SharePanel.js:350,392` (the only listed module, sf:invoices/views/extjs3/IssuerDialog.js:754,963, calls them on a checkbox and on identifiedPersonField, not on the SharePanel; its neo port uses `addSharePanel()`, sf:invoices/views/neo/view/IssuerDialog.mjs:305).
- REPLACED: `levelLabels` default-label branch (edge `permission`) — ExtJS `permissions/SharePanel.js:282-291` → neo `src/permissions/SharePanel.mjs:320-327` (`levels` [{value, name}] config with the same default labels; a module passes its own labels, `src/form/Dialog.mjs:366`).

### search/Panel.js — go.search.Panel → src/search/SearchField.mjs
Map row: map:382, map status before this diff: done. Verdict: done
- REPLACED: event `select` (result chosen) — ExtJS `search/Panel.js:73` → neo `src/search/SearchField.mjs:344,355` (onResultClick opens the entity directly via openEntity/resolveRoute; nothing outside listened to the event).
- REPLACED: event `searchexception` — ExtJS `search/Panel.js:121` → neo `src/search/SearchField.mjs:273,299` (catch shows the error in the results panel).
- HERE: keyboard opening of a result: Space/Enter on the selected result row — ExtJS `search/Panel.js:16-21` → neo `src/search/SearchField.mjs:185` (`onResultKeyDown()`: the focusable result list, ↑ ↓ move a cursor row, Enter/Space open it, Escape and ↑ on the first row go back to the field).
Card: `20261217-110824-neo-core-global-search-keyboard-ctrl-shi`

### search/SearchField.js — go.search.SearchField → src/search/SearchField.mjs
Map row: map:385, map status before this diff: done. Verdict: done
- HERE: keys Escape (closes the results) and ArrowDown (moves focus into the result list) in the global search field — ExtJS `search/SearchField.js:93-109` → neo `src/search/SearchField.mjs:72-73,149` (Escape closes the whole search, as ExtJS does through the panel's collapse listener, `Module.js:148-150`; `focusResults()`).
- REPLACED: text "Invalid search query" (markInvalid on a failed query) — ExtJS `search/SearchField.js:62` → neo `src/search/SearchField.mjs:273,299` (the server's error message is shown in the results panel instead of the fixed text).
- HERE (not listed): the empty-result text "No items found" — neo `src/search/SearchField.mjs:305` (`t()`, the core translation).
Card: `20261217-110824-neo-core-global-search-keyboard-ctrl-shi`

### smtp/AccountCombo.js — go.smtp.AccountCombo → src/smtp/AccountCombo.mjs
Map row: map:386, map status before this diff: done. Verdict: done (2026-12-17, gaps fixed)
- HERE: `fieldLabel` → `labelText` default "Account (SMTP)" — neo `src/smtp/AccountCombo.mjs` construct (`config.labelText || (this.labelText = t('Account (SMTP)'))`).
- HERE: `hiddenName: 'smtpAccountId'` → `name: 'smtpAccountId'`; `store` (gostore SmtpAccount) → `entity: 'SmtpAccount'` — neo `src/smtp/AccountCombo.mjs` static config; sf:mailqueue/views/neo/view/SystemSettingsPanel.mjs:2,39 already uses it.
- NOT NEEDED: `emptyText` "Please select..." — ExtJS `smtp/AccountCombo.js:7` (the field has its label; ExtJS shows it only while empty).
- FIXED: the option text "fromName: fromEmail" (only the address without a sender name) — ExtJS `smtp/AccountCombo.js:17` → neo `src/smtp/AccountCombo.mjs` (`displayRenderer`; typing searches the server's `text` filter: host name, sender name and address); used by: sf:mailqueue/views/neo/view/SystemSettingsPanel.mjs:39. Tests: `tests/formFieldDetails.test.mjs` (no SMTP account in the e2e data) (card `20261217-110825-neo-core-small-form-field-details-blobfi`).
Card: `20261217-110825-neo-core-small-form-field-details-blobfi`

### smtp/AccountDialog.js — go.smtp.AccountDialog → src/smtp/AccountDialog.mjs
Map row: map:387, map status before this diff: done. Verdict: done
- DONE: "Sending..." mask while the test message is sent — ExtJS `smtp/AccountDialog.js:115` → neo `src/smtp/AccountDialog.mjs:125,133` (the test button is disabled during SmtpAccount/test). Now a text mask (owner decision 2026-12-17, `docs/neo-core-components.md` "Load masks").
- FIXED (card `20261217-135334-neo-coverage-c05-core-settings`): the dialog threw in `construct()` (its form listeners before the form existed), so no SMTP account could be added or edited; the listeners moved to `onConstructed()`. Tests: `e2e/smtpAccounts.spec.mjs`, `tests/coreSettingsLogic.test.mjs`.
- REPLACED: "Failed" alert title — ExtJS `smtp/AccountDialog.js:132` → neo `src/smtp/AccountDialog.mjs:131` (notifyError with title "Error" and the same "Failed to send message to {email}" text + server description).

### smtp/GridPanel.js — go.smtp.GridPanel → src/smtp/GridPanel.mjs
Map row: map:388, map status before this diff: done. Verdict: done
- HERE: `viewConfig` emptyText "No items to display" — neo `src/list/ActionTable.mjs:106` (ActionTable default emptyText); forceFit/sortable: columns flex + `sortable: true` `src/smtp/GridPanel.mjs` columns.
- REPLACED: `entityStore: "SmtpAccount"` (reload on changes) — ExtJS `smtp/GridPanel.js:83` → neo `src/smtp/GridPanel.mjs` edit(): `.on('save', () => me.load())` (reloads after its own dialog saves); mailqueue's neo port uses the grid with `smtpModule` (sf:mailqueue/views/neo/view/SystemSettingsPanel.mjs:60).

### systemsettings/AppearancePanel.js — go.systemsettings.AppearancePanel → src/systemsettings/AppearancePanel.mjs
Map row: map:389, map status before this diff: done. Verdict: done
- HERE: title "Appearance" — neo `src/systemsettings/cards.mjs:14`.

### systemsettings/AuthAllowGroupGrid.js — go.systemsettings.AuthAllowGroupGrid → src/systemsettings/AuthAllowGroupGrid.mjs
Map row: map:390, map status before this diff: done. Verdict: done
- HERE: emptyText "No items to display" — neo `src/list/ActionTable.mjs:106` (grid is an ActionTable, `src/systemsettings/AuthAllowGroupGrid.mjs:37`).
- REPLACED: "Confirm delete" / "Are you sure you want to delete the selected item?" — ExtJS `systemsettings/AuthAllowGroupGrid.js:108` → neo `src/systemsettings/AuthAllowGroupGrid.mjs:90` (destroyEntities() asks the standard delete confirmation, `src/data/destroyEntities.mjs:53`).

### systemsettings/AuthenticationPanel.js — go.systemsettings.AuthenticationPanel → src/systemsettings/AuthenticationPanel.mjs
Map row: map:391, map status before this diff: done. Verdict: done
- HERE: title "Authentication" — neo `src/systemsettings/cards.mjs:16`.

### systemsettings/Dialog.js — go.systemsettings.Dialog → src/systemsettings/Dialog.mjs
Map row: map:392, map status before this diff: done. Verdict: done
- REPLACED: `show()` (selects the first card, loads) — ExtJS `systemsettings/Dialog.js:198` → neo `src/systemsettings/Dialog.mjs:49-53,62` (`activeItem`, cards added and first one shown; `cardChange` event). The listed module (sf:invoices/views/extjs3/CodebookGrid.js:49) only mentions the dialog in a comment.
- NOT NEEDED: events `loadstart`, `loadcomplete`, `submitstart`, `submitcomplete` — ExtJS `systemsettings/Dialog.js:112` (only declared via addEvents, never fired in this class; no module listens).
- HERE: event `submit` (after all cards saved) → `save` — neo `src/systemsettings/Dialog.mjs:276`.
- REPLACED: edge `permission` (`go.User.isAdmin` adds the core cards) — ExtJS `systemsettings/Dialog.js:119` → neo `src/systemsettings/cards.mjs:13-26` (each core card has its own access predicate, client.isAdmin / mayChangeUsers / mayChangeGroups / mayChangeCustomFields).
- REPLACED: edge `phone` (no first card auto-selected on tablet width) — ExtJS `systemsettings/Dialog.js:200` → neo `src/tab/SettingsCards.mjs:8-9,69-78` (phone layout shows the card list first, a card page with a back button).

### systemsettings/GeneralPanel.js — go.systemsettings.GeneralPanel → src/systemsettings/GeneralPanel.mjs
Map row: map:393, map status before this diff: done. Verdict: done
- HERE: "Language" — neo `src/systemsettings/GeneralPanel.mjs:28` (LanguageCombo, its own label).
- FIXED (card `20261217-110830-neo-core-settings-details-debug-warning`): a `cloud_download` button beside the language combo (`src/systemsettings/GeneralPanel.mjs` exportLanguage(): "Exporting..." mask, `community/dev/Language/export`, download of the blob); hidden without the dev module's capability `go:community:dev` (ExtJS shows it and the call fails); tests as above. Was: the "Download spreadsheet to translate" button next to the language combo (calls `community/dev/Language/export` with the chosen language and downloads the blob; "Exporting..." mask) — ExtJS `systemsettings/GeneralPanel.js:46-50,127-140`; neo: nothing (looked in `src/systemsettings/GeneralPanel.mjs:25-31`, no `Language/export` in src); used by: user-visible (admin, System settings → General).
- FIXED (card `20261217-110830-neo-core-settings-details-debug-warning`): `settings.pdfFont` combo with ExtJS's list (`PDF_FONTS` in `src/systemsettings/GeneralPanel.mjs`: Automatic, DejaVu Sans, FreeSans, FreeSerif, Helvetica, Times and the CJK fonts) and its hint; locked like other settings when config.php sets it (readOnlyKeys); tests as above. Was: the "PDF font" combo (`pdfFont`: Automatic, Kozuka Gothic/Mincho Japanese, STSong Chinese Simplified, MSung Chinese Traditional, HYSMyeongJo Korean) with its hint — ExtJS `systemsettings/GeneralPanel.js:53-82`; neo: nothing (no `pdfFont` in src); an admin cannot set the font of generated PDFs (CJK installs) in neo; used by: user-visible.
Card: `20261217-110830-neo-core-settings-details-debug-warning`

### systemsettings/NotificationsPanel.js — go.systemsettings.NotificationsPanel → src/systemsettings/NotificationsPanel.mjs
Map row: map:394, map status before this diff: done. Verdict: done
- HERE: title "Notifications" — neo `src/systemsettings/cards.mjs:15`.
- DONE: "Sending..." mask and "Failed" alert of "Send test message" — ExtJS `systemsettings/NotificationsPanel.js:109,128` → neo `src/systemsettings/NotificationsPanel.mjs:69-78` (button disabled while core/Settings/sendTestMessage runs; notify/notifyError, `:6`). Now a text mask (owner decision 2026-12-17, `docs/neo-core-components.md` "Load masks").

### systemsettings/Panel.js — go.systemsettings.Panel → src/systemsettings/Panel.mjs
Map row: map:395, map status before this diff: done. Verdict: done
- REPLACED: `hasPermission()` and edge `permission` (admin or module mayManage) — ExtJS `systemsettings/Panel.js:3-9` → neo `src/systemsettings/cards.mjs:36-37` (`mayManage(module)` filter in `ModuleRegistry.loadSettingsPanels`); modules that restrict to admins return no `systemSettings` entry for non-admins, e.g. sf:mediaplayer/views/neo/Index.mjs:25-31.
- HERE: `loadSettings()` (load module settings, disable readOnlyKeys, info note) — neo `src/systemsettings/Panel.mjs:88-122` (load() + onSettingsLoad()).
- HERE: `onSubmit()` (Module/set of changed settings) — neo `src/systemsettings/Panel.mjs:127-147` (save()).

### systemsettings/SearchPanel.js — go.systemsettings.SearchPanel → src/systemsettings/SearchPanel.mjs
Map row: map:396, map status before this diff: done. Verdict: done
- REPLACED: entity `Module` (Module/set of searchExcludedEntities) — ExtJS `systemsettings/SearchPanel.js:97-102` → neo `src/systemsettings/SearchPanel.mjs:15,44-49` (extends systemsettings Panel, whose save() sets the Module; beforesave maps the checkboxes).
- HERE: title "Search" — neo `src/systemsettings/cards.mjs:17`.

### toolbar/SearchButton.js — go.toolbar.SearchField, go.toolbar.SearchButton → src/toolbar/SearchButton.mjs
Map row: map:397, map status before this diff: done. Verdict: done (2026-12-17: Escape and the filter-name suggestions added).
- NOT NEEDED: configs `name`, `valueField`, `displayField`, `mode` — ExtJS `toolbar/SearchButton.js:4-7` (they belong to the internal go.toolbar.SearchField combo, not set by modules on tbsearch; the module list is name noise).
- HERE: `iconCls` / tooltip "Search" — neo `src/toolbar/SearchButton.mjs` static config (`icon: 'search'`, `tooltip: t('Search')`).
- REPLACED: `store`, `lookupStore()`, `bindStore()`, `filters` (auto-binding to the parent grid store/tree loader and parsing "name:value" with the entity filters) — ExtJS `toolbar/SearchButton.js:126-200` → neo `src/grid/ListToolbar.mjs:80-82,155` (ListToolbar wires the button to its grid and runs the text through `searchFilters` / `parseQuery()`, `src/filter/filterTypes.mjs:752`); tree modules (amd:tasks/views/extjs3/TasklistTree.js:209, amd:pms/views/extjs3/ComponentTree.js:255) already use their own `search` listeners.
- REPLACED: `updateView()` / text "Change search condition" (raised accent button + tooltip while a search is active) — ExtJS `toolbar/SearchButton.js:206-216` → neo `src/toolbar/SearchButton.mjs:93-100` (`go-search-active` class and the search text shown on the button).
- HERE: `hasActiveSearch()` → `value` getter / `lastText` — neo `src/toolbar/SearchButton.mjs:36`.
- HERE: `back()` and event `close` → `close()` firing `toggle {open: false}` — neo `src/toolbar/SearchButton.mjs:93-100`.
- HERE: `getValue()` → `value` (`:36`); `setValue()` and config `query` (start with a search) → `showSearch(text)` (`:84`); `reset()` → `clearSearch()` (`:107`); `search()` → `searchNow()` (`:145`).
- REPLACED: event `reset` — ExtJS `toolbar/SearchButton.js:311` → neo `src/toolbar/SearchButton.mjs` onSearchChange/fireSearch (emptying the field fires `search` with '' — `src/form/searchWhileTyping.mjs` returns true for ''), listeners clear their filter on empty text.
- FIXED: Escape in the search field closes the search bar — ExtJS `toolbar/SearchButton.js:114-117` → neo `src/toolbar/SearchButton.mjs:159,189` (`onEscape()`: an open suggestion list closes first, then the bar as the back chevron does; the field's `ownsEscapeKey()` `:68` keeps a dialog around the list open, GO.Window onEscape()).
- FIXED: filter-name suggestions (ExtJS ComboBoxMulti of the entity filters "Title" / "Title (-)" inserting `name:` / `-name:`, dates prefilled `>today`) — ExtJS `toolbar/SearchButton.js:1-9,86-97,258-271` → neo config `filters` `src/toolbar/SearchButton.mjs:102`, `suggest()` `:254`, `filterSuggestions()` / `insertSuggestion()` `:32,52` (last word from 2 characters, title prefix; ArrowDown moves into the list; the definitions are read once per open bar). Differs: the word is always the last one of the text, ExtJS takes the one at the caret (editing in the middle of a query gets no suggestions). The lists pass `filters: () => suggestedFilters(FILTERS, entity)` (`src/filter/filterTypes.mjs:850`: the list's own, then other modules' and custom fields' filters, like ExtJS lists all entity filters): `src/grid/ListToolbar.mjs` (EntityList, system settings lists), notes, tasks, addressbook, multi_instance `views/neo/view/Main.mjs`. Search buttons without name:value parsing (NavGrid, GridField, RecipientPicker, smtp / email template grids, side lists) get no suggestions, as their ExtJS buttons had no entity store.
Card: `20261217-110825-neo-core-list-searchbutton-escape-and-fi`

### tools/SystemSettingsTools.js — Ext.ux.IFrameComponent, go.tools.SystemSettingsTools → src/tools/SystemSettingsTools.mjs
Map row: map:399, map status before this diff: done. Verdict: done
- HERE: `iconCls` ic-build → card icon `build`, title "Tools" — neo `src/systemsettings/cards.mjs:23`.
- NOT NEEDED: rpc `calendar/calendar/truncateHolidays` / text "Clear calendar holiday cache" — ExtJS `tools/SystemSettingsTools.js:57` (needs the legacy calendar module, which 26.x no longer registers, so the ExtJS card never shows it; documented at neo `src/tools/SystemSettingsTools.mjs:13-14`).
- NOT NEEDED: text "Script output" (runWindow with an IFrameComponent) — ExtJS `tools/SystemSettingsTools.js:24-32` (dead code: the list opens each script with window.open, the window is never shown; neo opens them as links, `src/tools/SystemSettingsTools.mjs:51`).

### tree/EntityLoader.js — go.tree.EntityLoader → src/tree/EntityLoader.mjs
Map row: map:400, map status before this diff: done. Verdict: done
- HERE: `entityStore` → `entityLoader({entity})` — neo `src/tree/EntityLoader.mjs:33`.
- HERE: `textTpl` → `text: data => …` — neo `src/tree/EntityLoader.mjs:29,33,41`.
- REPLACED: `secondaryTextTpl` (secondary text, in modules mostly a ⋮ button `<button class="icon">more_vert</button>`, e.g. amd:dms/views/extjs3/FolderTreeLoader.js:7, amd:pms/views/extjs3/ComponentTreeLoader.js:5) — ExtJS `tree/EntityLoader.js:10` → neo `src/tree/TreePanel.mjs:48-49,63-66` (node `badge` for counts, `nodeMenu: true` for the ⋮ row menu).
- REPLACED: `convertEntityToNode()` — ExtJS `tree/EntityLoader.js:71` → neo `src/tree/EntityLoader.mjs:30,33` (`node(data, parent)` adds/overrides node keys).
- REPLACED: `doRequest()` overrides and `load()` — ExtJS `tree/EntityLoader.js:42,85` → neo `src/tree/TreePanel.mjs:40-41` (a module gives its own `nodeProvider(node, {position})`; reload()/reloadNode()).
- REPLACED: event `beforeload` (modules set params per node, amd:pms/views/extjs3/ComponentTree.js:91) — ExtJS `tree/EntityLoader.js:59` → neo `src/tree/EntityLoader.mjs:25` (`filter: (parent) => filter`).
- NOT NEEDED: `loading` flag — ExtJS `tree/EntityLoader.js:7` (internal busy flag; the neo provider returns a Promise).
- REPLACED: jmap `Entity/query` + `Entity/get` — neo `src/tree/EntityLoader.mjs:33-41` (queryGet in the provider).

### tree/Node.js — go.tree.Node → src/tree/TreePanel.mjs
Map row: map:401, map status before this diff: done. Verdict: done
- REPLACED: `secondaryText` and event `textchange` (setSecondaryText) — ExtJS `tree/Node.js:4,33-39` → neo `src/tree/TreePanel.mjs:48-49,70` (node `badge`, setBadge(id, badge), updateNode(id, data)).
- NOT NEEDED: `secondaryIconCls` — ExtJS `tree/Node.js:5` (the only listed user, amd:tasks/views/extjs3/TasklistTreeLoader.js:216,247, sets it to ''; neo nodes have `iconCls`).

### users/CreateUserAccountPanel.js — go.users.CreateUserAccountPanel → src/users/CreateUserWizard.mjs
Map row: map:403, map status before this diff: done. Verdict: done
- REPLACED: `onSubmitStart` / `onSubmitComplete` hooks (serverclient "Mailboxes" override) — ExtJS `users/CreateUserAccountPanel.js:70-71` → neo `src/users/CreateUserWizard.mjs:32-33` (`onCreateUserDialog: dialog => {}` hook, addCard(), `save` event); the serverclient port uses it: go/modules/community/serverclient/views/neo/mailboxes.mjs:13.
- HERE: recovery e-mail hint, split into two sentences — neo `src/users/CreateUserWizard.mjs:104-107`.

### users/CreateUserWizard.js — go.users.CreateUserWizard → src/users/CreateUserWizard.mjs
Map row: map:405, map status before this diff: done. Verdict: done
- REPLACED: "Access denied" / "Sorry, you don't have permissions to update this item" (forbidden) and "Sorry, something went wrong. Please try again." — ExtJS `users/CreateUserWizard.js:104-125` → neo `src/form/EntityPanel.mjs:364-367,403-408` + `src/form/Dialog.mjs:927-931` (notCreated error shown in the dialog's button bar: the server's description, else its type; validation errors mark the fields).

### users/SelectDialogPanel.js — go.users.SelectDialogPanel → src/view/RecipientPicker.mjs
Map row: map:406, map status before this diff: done. Verdict: done
- REPLACED: event `selectsingle` (double click picks one user) — ExtJS `users/SelectDialogPanel.js:141-144` → neo `src/view/RecipientPicker.mjs:469-470` (rowDoubleClick → addSelected()).
- HERE: "No items to display" / "Loading..." — grid default empty text and load mask of the picker (texts used core-wide, `src/list/ActionTable.mjs:106`).

### users/SystemSettingsUserGrid.js — go.users.SystemSettingsUserGrid → src/users/SystemSettingsUserGrid.mjs
Map row: map:407, map status before this diff: done. Verdict: done
- HERE: "Users", "Export", "Edit", "Delete", "No items to display" — card title `src/systemsettings/cards.mjs:18`, menus `src/users/SystemSettingsUserGrid.mjs:159-210`.
- HERE: "Permission overview" window → "Permissions overview" menu item opening GO.permissions.AclOverviewDialog — neo `src/users/SystemSettingsUserGrid.mjs:205` (dialog title `src/permissions/AclOverviewDialog.mjs:90`).
- HERE: "You can' t archive yourself" (Error) — neo `src/users/SystemSettingsUserGrid.mjs:297-298` (corrected text "You can't archive yourself", notifyError).

### users/UserDefaultsWindow.js — go.users.UserDefaultsWindow → src/users/UserDefaultsWindow.mjs
Map row: map:409, map status before this diff: done. Verdict: done
- HERE: title "User settings" → "User defaults" — neo `src/users/UserDefaultsWindow.mjs:77`.
- HERE: "First weekday" → "First day of week" (`defaultFirstWeekday`) — neo `src/users/UserDefaultsWindow.mjs:41`.
- HERE: entity `Group` / "Groups" (defaultGroups) — neo `src/users/UserDefaultsWindow.mjs:55-59` (GroupChips).

### users/UserGrid.js — go.users.UserGrid → src/view/RecipientPicker.mjs
Map row: map:410, map status before this diff: done. Verdict: done
- HERE: "No items to display" — grid default empty text (`src/list/ActionTable.mjs:106`).

### users/UserGroupGrid.js — go.users.UserGroupGrid → src/users/UserGroupGrid.mjs
Map row: map:411, map status before this diff: done. Verdict: done
- HERE: " and {count} more" member summary — neo `src/users/UserGroupGrid.mjs:2` uses `groupCell` from `src/permissions/SharePanel.mjs:547`.
- HERE: "No items to display" — grid default empty text.

### usersettings/AccountSettingsPanel.js — go.usersettings.AccountSettingsPanel → src/usersettings/AccountSettingsPanel.mjs
Map row: map:412, map status before this diff: done. Verdict: done
- HERE: `title` / "Account" — card title of the user settings dialog (`src/usersettings/UserSettingsDialog.mjs`); otp/yubico overrides are ported as their own userSettings cards (go/modules/community/otp/views/neo/Index.mjs:60-63, sf:yubicoauthenticator/views/neo/PORTING.md:16).
- HERE: "New" / "Allowed" / "Denied" authorized-client states — neo `src/usersettings/AuthorizedClientsField.mjs:46-47`, field at `src/usersettings/AccountSettingsPanel.mjs:199`.
- HERE: edge `permission` (mayChangeUsers adds "Login enabled" and "Force password change") — neo `src/usersettings/AccountSettingsPanel.mjs:44,124-130`.

### usersettings/AppPasswordDialog.js — go.usersettings.AppPasswordDialog, go.usersettings.AppPasswordSecretWindow → src/usersettings/AppPasswordDialog.mjs
Map row: map:413, map status before this diff: done. Verdict: done
- HERE: secret window "App password created", "Copy this password now…", "Copy", "Close", "Copied!" — neo `src/usersettings/AppPasswordsPanel.mjs:75-81` opening `src/view/SecretDialog.mjs:65,70,87`.

### usersettings/AppPasswordsFieldset.js — go.usersettings.AppPasswordsFieldset → src/usersettings/AppPasswordsPanel.mjs
Map row: map:414, map status before this diff: done. Verdict: done
- HERE: "App passwords", "Delete", "No items to display" — neo `src/usersettings/AccountSettingsPanel.mjs:183`, `src/usersettings/AppPasswordsPanel.mjs`.
- HERE: edge `permission` (only the owner creates; owner or admin sees the list) — neo `src/usersettings/AppPasswordsPanel.mjs:54-58`.

### usersettings/LookAndFeelPanel.js — go.usersettings.LookAndFeelPanel → src/usersettings/LookAndFeelPanel.mjs
Map row: map:415, map status before this diff: done. Verdict: done
- REPLACED: rpc `maintenance/resetState` — ExtJS `usersettings/LookAndFeelPanel.js:368-381` → neo `src/usersettings/LookAndFeelPanel.mjs:166-169,299-313` ("Reset windows and grids" button, confirm, `resetServerState()` from `src/State.mjs` + local state).
- HERE: "Look & feel" — card title `src/usersettings/UserSettingsDialog.mjs:139`.
- FIXED (card `20261217-110830-neo-core-settings-details-debug-warning`): `hint()` below the checkbox (`src/usersettings/LookAndFeelPanel.mjs`); tests as above. Was: the hint under "Show confirmation dialog on move" ("When this is on and items are moved by dragging, confirmation is requested") — ExtJS `usersettings/LookAndFeelPanel.js:167`; neo: the checkbox has no hint (`src/usersettings/LookAndFeelPanel.mjs:163`; the text exists only in `src/users/UserDefaultsWindow.mjs:53`); used by: user-visible (My account → Look & feel).
Card: `20261217-110830-neo-core-settings-details-debug-warning`

### usersettings/NotificationPanel.js — go.usersettings.NoticiationPanel → src/usersettings/NotificationPanel.mjs
Map row: map:416, map status before this diff: done. Verdict: done
- HERE: "Send reminders by e-mail" (`mail_reminders`) reworded as "Mail reminders" for the same checkbox — neo `src/usersettings/NotificationPanel.mjs:27`.

### usersettings/UserSettingsDialog.js — go.usersettings.UserSettingsDialog → src/usersettings/UserSettingsDialog.mjs
Map row: map:417, map status before this diff: done. Verdict: done
- NOT NEEDED: events `loadstart`, `loadcomplete`, `submitstart`, `submitcomplete` — ExtJS `usersettings/UserSettingsDialog.js:117,333,462,509,557` (fired, but no module listens to them; neo Dialog has its own load/save/saveerror events, `src/form/Dialog.mjs:56`).
- HERE: events `authenticated` / `logout` (GOUI Client.ts) — neo client fires `logout` (listeners e.g. `src/Rtm.mjs:64`, `src/alerts/Reminders.mjs:31`); not part of this dialog.
- HERE: "Warning" / "You have errors in your form…" — neo `src/form/Dialog.mjs:941`.
- REPLACED: "Invalid password" (wrong current password) — ExtJS `usersettings/UserSettingsDialog.js:394-396` → neo `src/usersettings/UserSettingsDialog.mjs:224-246` (asks for the current password again, "The current password you entered was incorrect" in the button bar).
- REPLACED: "Permission denied" / "Sorry, an error occurred" (forbidden or other notUpdated) — ExtJS `usersettings/UserSettingsDialog.js:404-415` → neo `src/form/EntityPanel.mjs:364-367,403-408` + `src/form/Dialog.mjs:927-931` (server description or type in the button bar).
- REPLACED: edge `phone` (no first card selected on tablet width) — ExtJS `usersettings/UserSettingsDialog.js:245` → neo `src/usersettings/UserSettingsDialog.mjs:52` (SettingsCards, phone layout `src/tab/SettingsCards.mjs:8-9`).

### usersettings/VisibleToPanel.js — go.usersettings.VisibleToPanel → src/usersettings/VisibleToPanel.mjs
Map row: map:418, map status before this diff: done. Verdict: done
- HERE: "Visible to" — card title `src/usersettings/UserSettingsDialog.mjs:142`.

### util/Format.js — go.util.Format → src/Format.mjs, src/DateUtil.mjs
Map row: map:422, map status before this diff: done. Verdict: done
- HERE: date format names (Day-Month-Year … Year.Month.Day) — neo `src/usersettings/LookAndFeelPanel.mjs:63-68` (DATE_FORMATS, also used by `src/users/UserDefaultsWindow.mjs:38`).
- HERE: "24 hour format" / "12 hour format" — neo `src/users/UserDefaultsWindow.mjs:39` and the Look & feel time format select.

### util/SelectDialog.js — go.util.SelectDialog → src/view/RecipientPicker.mjs
Map row: map:425, map status before this diff: done. Verdict: done.
- REPLACED: `entities` (which tabs) — ExtJS `util/SelectDialog.js:8` → neo `src/view/RecipientPicker.mjs:174` (`sources: ['User','Contact','ContactList','UserList']`, filtered at :195).
- REPLACED: `query` (start searched) — ExtJS `util/SelectDialog.js:13` → neo `src/view/RecipientPicker.mjs:184` (`searchText`, applied to every tab at :244 and :473).
- NOT NEEDED: `mode` ('email' / 'id') — ExtJS `util/SelectDialog.js:15` (neo recipients always carry `{entity, id, email}`, RecipientPicker.mjs:159, so callers get ids too; mode 'id' drops the `hasEmailAddresses` filter, needed only by the business newsletters `registerEntity` add in `go/modules/community/addressbook/views/extjs3/Module.js:549` (newsletters is not in the neo package) and by email "Add to contact", which neo does with SelectSearchDialog: `modules/email/views/neo/view/message/addressMenu.mjs:135`).
- REPLACED: `selectMultiple` / `selectSingleEmail` / `scope` callbacks — ExtJS `util/SelectDialog.js:17,21,25` → neo `src/view/RecipientPicker.mjs:495` (`select` event `{recipients}`; listener scope is neo's).
- HERE: "Add selection" button — neo `src/view/RecipientPicker.mjs:219` (`t('Add selected')`, reworded); "Add all results" :214; singleSelect :179.

### MainLayout.js — GO.MainLayout → apps/go/view/MainView.mjs
Map row: map:441, map status before this diff: partial. Verdict: done (2026-12-17, card `20261217-110825-neo-core-mainlayout-shortcuts-ctrl-shift`).
- FIXED (was GAP): keyboard shortcuts Ctrl/Cmd+Shift+N (open the global "+" add menu) and Ctrl/Cmd+Shift+M (open the main/module menu), and their hint in the button tooltips — ExtJS `legacy:MainLayout.js:787,807` (tooltips :784,:801); neo: nothing (looked in `apps/go/view/MainView.mjs`: the window-wide `hotKeys` mechanism at :1002-1018 registers only Ctrl/Cmd+P; "+" button tooltip just `t('Add')` :487); used by: user-visible. → neo `apps/go/view/MainView.mjs` `initHotKeys()` (Ctrl/Cmd+Shift+N → `openAddMenu()`, Ctrl/Cmd+Shift+M → `openMainMenuByKey()`; both only open) and `shortcutHint()` in the "+" / main menu tooltips; tests `tests/mainViewShortcutsOffline.test.mjs`, `e2e/mainLayoutShortcutsOffline.spec.mjs`.
- FIXED (was GAP): offline overlay "Browser is offline" / "Waiting for connection to return..." on the window `offline` event, hidden on `online` — ExtJS `legacy:MainLayout.js:962-985` (`handleBrowserOnlineOffline`); neo: nothing (looked in `apps/go`, `src`: only `src/alerts/Reminders.mjs:58` skips its poll when `navigator.onLine === false`); used by: user-visible. → neo `src/main/addon/OnlineState.mjs` (the browser window's online/offline events, as the DOM event goOnlineState; the App shared worker gets none when only one window goes offline) and `MainView.showOffline()`: a modal GO.WaitDialog without close tool; same tests.
- FIXED (was GAP): "Success" flyout "The data was saved successfully" / "Your message was sent successfully" after an item created from the global "+" menu is saved/sent — ExtJS `legacy:MainLayout.js:478-511`; neo: nothing (looked in `apps/go/view/MainView.mjs:1541` `quickAdd()`: shows the module view and calls `onQuickAdd()`, no notification; no such texts anywhere in `src`/`apps`); used by: user-visible. → neo `MainView.quickAdd()`: `onQuickAdd()` may return the dialog it opened, a toast "Success" follows its `save` of a new item (GO.form.Dialog) or its `send` (e-mail composer; its draft `save` is not one); notes, tasks, addressbook, bookmarks, email and calendar return it (the calendar's EventDialog fires `saved {isNew}`; one toast per dialog). Files returns none: its "+" asks a folder name (TextPrompt), no dialog to save, the folder shows in the list; same tests.
- REPLACED: `saveState` / `getOpenModules` / `createTabPanel` (amd TabCloseMenu: Close / Close others / Close all on a module tab, persisting the open modules) — ExtJS `legacy:MainLayout.js:111,120,134`, amd `amd:amd/views/extjs3/TabCloseMenu.js:4-102` → neo `apps/go/view/MainView.mjs:1817-1852` (`onTabContextMenu` with Close / Close others / Close all in core) and `src/moduleTabs.mjs:1-20` (open tabs in sessionStorage + server state 'open-modules', shared with classic).
- REPLACED: `addDefaultRoutes` (amd tasks override: `#AmdTasksTask/5`) — ExtJS `legacy:MainLayout.js:362`, `amd:tasks/views/extjs3/overrides.js:1` → neo `apps/go/view/MainView.mjs:1271-1291` (`routeUnknownHash`: "<entity>/<id>" resolved to the neo route) and registry `routes` (amd `tasks/views/neo/PORTING.md:24`).
- REPLACED: events `ready`, `render`, `boot`, `authenticated`, `login`, `beforerender`, `load` — ExtJS `legacy:MainLayout.js:27,451,728` → neo `src/ModuleRegistry.mjs:204` (`callHook`), `apps/go/view/MainView.mjs:679` (`onMainView` hook) and mainViewExtension hooks (:164-168); modules listen only to `authenticated` (19x), `render` (3x), `ready` (2x) and run after login via ModuleRegistry.register/init.
- REPLACED: event `logout` (GOUI Client.ts:313) — neo `apps/go/view/MainView.mjs:1111` (`beforeLogout` extension hook before `logout()`).
- NOT NEEDED: events `linksDeleted`, `focus`, `blur`, `clear` — ExtJS `legacy:MainLayout.js:27,595` (no module listens: grep of `mainLayout.on(` over core/sf/amd modules finds only authenticated/render/ready).
- HERE: "Module name" search + Enter opens the first module — neo `src/view/AppLauncher.mjs:117,626`.
- HERE: "About {product_name}" (hidden by hideAbout unless admin) — neo `apps/go/view/MainView.mjs:532-535` (`t('About GroupOffice')`, `goHideAbout || isAdmin`).
- NOT NEEDED: "Switch to the new UI" — ExtJS `legacy:MainLayout.js:871` (neo is the new UI; its counterpart "Switch to the classic UI" is at `apps/go/view/MainView.mjs:538`).
- HERE: "Error" — neo `src/Notify.mjs:30`.
Card: `20261217-110825-neo-core-mainlayout-shortcuts-ctrl-shift`

### ModuleManager.js — GO.ModuleManager (GO.moduleManager) → src/ModuleRegistry.mjs
Map row: map:442, map status before this diff: done. Verdict: done.
- REPLACED: events `moduleReady` / `moduleconstructed` — ExtJS `legacy:ModuleManager.js:17-19` → neo `src/ModuleRegistry.mjs:160,204` (modules register and extend each other via `register()` configs/hooks); the classic listeners (`go/modules/community/emailfavorites/views/extjs3/EmailClientOverride.js`, `go/modules/community/oauth2client/views/extjs3/EmailOverrides.js`, `modules/smime/AttachmentContextMenuOverride.js`) all have `views/neo` ports.

### base/util/Format.js — GO.util.format → src/Format.mjs
Map row: map:466, map status before this diff: done. Verdict: done.
- HERE: "Yes"/"No" (`yesNo`) — neo `src/grid/ColumnRenderers.mjs:13`.
- NOT NEEDED: `timeAgo` texts ("just now", "{0} seconds ago" … "1 week ago") — ExtJS `legacy:base/util/Format.js:52-80` (no caller of `format.timeAgo` in core, www/modules, go/modules, sf or amd; neo relative dates are `smartDateTime`, `src/Format.mjs:229`).

### checker.js — GO.Checker (GO.checker) → src/alerts/Reminders.mjs
Map row: map:472, map status before this diff: done. Verdict: done.
- FIXED: generic periodic server poll (`registerRequest`) — a module's `poll` config (`src/ModuleRegistry.mjs:71`) runs on the Reminders checker timer (`src/alerts/Reminders.mjs:67,133`, every `checker_interval`, only modules the user has access to, each failure logged on its own, a poll still running skipped; one request each instead of one `core/multiRequest` batch). files registers `poll: files/notification/unsent` (`modules/files/views/neo/Index.mjs:27`), which mails the folder change notifications (`FolderNotification::notifyUser()`; the cron `modules/files/cron/NotifyFolderChanges.php` is not installed by any files install/update script, so it does not cover them). Test `www/views/neo/tests/modulePoll.test.mjs`. Email's `checkUnseen` keeps its own poll (`modules/email/views/neo/checker.mjs`).
- NOT NEEDED: event `alert` — ExtJS `legacy:checker.js:11` (no listener in any module).
- REPLACED: `loginstatus` (`core/auth/checkclient`, redirect to login) — ExtJS `legacy:checker.js:6,264` → neo `src/jmap/Client.mjs:38,77` (a 401 fires 'unauthorized' once and shows the login).
- HERE: snooze times "Minutes/Hour/Hours/Day/Days", "Snooze", "Dismiss" — neo `src/alerts/NotificationPanel.mjs:14-16,189,198`.
Card: `20261217-110826-neo-core-periodic-server-poll-go-checker`

### common.js — GO.url, GO.request, GO.deleteItems, GO.util.* → src/jmap/Client.mjs, src/Format.mjs, src/Mail.mjs, src/Popup.mjs
Map row: map:473, map status before this diff: partial. Verdict: partial (the transport gap is done; the map row stays partial for callTo)
- DONE: translated connection error — ExtJS `legacy:common.js:31-35` → neo `src/jmap/Client.mjs:943-1000` for `legacy()`/`legacyText()` too, titled "Request error" (`src/Notify.mjs:31`); a timeout reads "The request timed out. The server took too long to respond…" (JMAP's text) instead of "The connection to the server timed out…"; a legacy upload (FormData) has no timeout, and `legacy(route, params, {timeout})` takes the classic per-call GO.request timeout: 5 minutes for files compress / decompress / compressAndDownload and email message/move / account/copyMailTo, none for message/moveOld (classic form timeout in seconds). A timeout while the body is read is translated too (`Client.#read()`). Tests `www/views/neo/tests/clientTransportErrors.test.mjs`, `www/views/neo/e2e/transportErrors.spec.mjs`; card 20261217-110824.
- REPLACED: `jsonAuthHandler` "You don't have permission to perform this action" — ExtJS `legacy:common.js:411` → neo `src/jmap/Client.mjs:430-436` (success:false throws the server's feedback; redirectToLogin → expired session).
- NOT NEEDED: "You didn't select an item." — ExtJS `legacy:common.js:438` (neo delete actions act on the selection; `src/data/destroyEntities.mjs` never runs with zero ids).
- HERE: delete confirmations — neo `src/data/destroyEntities.mjs:52-53`.
- HERE: popup blocker message — neo `src/util.mjs:58` (`{product_name}` instead of "Group-Office").
- HERE: "Loading..." — neo `src/detail/Panel.mjs:382`.
- HERE: phone branch (`isMobileOrTablet`) — neo `src/util/device.mjs`.
Card: `20261217-110824-neo-core-request-timeout-and-translated`

### data/GroupingStore.js — GO.data.GroupingStore → src/data/JsonStore.mjs, src/grid/GridPanel.mjs
Map row: map:474, map status before this diff: done. Verdict: done.
- HERE: `loaded` — neo `src/data/JsonStore.mjs:193,214` (`isLoaded`).
- NOT NEEDED: load-error texts (timeout, "Request error", server error, "Failed to send the request…") — ExtJS `legacy:data/GroupingStore.js:26-50` (same handler as GO.data.JsonStore; neo has one store, the missing messages are counted once under data/JsonStore.js).

### data/JsonStore.js — GO.data.JsonStore → src/data/JsonStore.mjs
Map row: map:475, map status before this diff: done. Verdict: done.
- DONE: translated load-error messages of legacy-controller lists — ExtJS `legacy:data/JsonStore.js:100-127` → neo `src/jmap/Client.mjs` `legacy()` (HTTP error without feedback: `#serverError()` :989, the server's `feedback` still wins), timeout and no response via `#fetch()` :943. Tests `www/views/neo/tests/clientTransportErrors.test.mjs`, `www/views/neo/e2e/transportErrors.spec.mjs`; card 20261217-110824.
- HERE: `loaded` — neo `src/data/JsonStore.mjs:193,214` (`isLoaded`).
- REPLACED: `reload` (drops the `add` param) — ExtJS `legacy:data/JsonStore.js:145` → neo `src/data/JsonStore.mjs:174-181` (`load({keepCount})`; per-request params via `opts.params` never stick).
Card: `20261217-110824-neo-core-request-timeout-and-translated`

### form/ColorField.js — GO.form.ColorField → src/form/ColorField.mjs
Map row: map:528, map status before this diff: done. Verdict: done.
- REPLACED: `validateValue` / `regex` (amd invoices overrides it to accept only 6 hex digits or empty) — ExtJS `legacy:form/ColorField.js:156,167` → neo `src/form/ColorField.mjs:5,123` (`getError()`: anything but 6 hex digits is invalid, empty allowed; overridable). The amdmaps "regex" hit is a local variable, not this config.
- HERE: `getValue` / `setValue` / `setColor` — neo `src/form/ColorField.mjs:76-88` (value normalized to 6 hex, swatch follows `afterSetValue`).
- HERE: event `change` — inherited `neo.mjs/src/form/field/Base.mjs:388` (`fireChangeEvent`).

### form/Combo.js — GO.form.ComboBox → src/form/ComboBox.mjs
Map row: map:529, map status before this diff: done. Verdict: done.
- HERE: `setValue` — neo `value` config of `src/form/ComboBox.mjs` (a preset id shows `remoteText` / `setRemoteText()`, per map row).

### form/ComboBoxMulti.js — GO.form.ComboBoxMulti → src/form/RecipientCombo.mjs
Map row: map:530, map status before this diff: done. Verdict: done.
- NOT NEEDED: events `autosize`, `beforeselect`, `select` — ExtJS `legacy:form/ComboBoxMulti.js:120,186,190` (no module names the class; RecipientCombo adds picks itself).
- NOT NEEDED: Backspace/Delete keys — ExtJS `legacy:form/ComboBoxMulti.js:220` (only suppress type-ahead after deleting; neo has no type-ahead; its keys are at `src/form/RecipientCombo.mjs:209-221`).

### form/DateTime.js — Ext.ux.form.DateTime → src/form/DateTimeField.mjs
Map row: map:533, map status before this diff: done. Verdict: done.
- NOT NEEDED: `dtSeparator`, `hiddenFormat`, `timeWidth`, `timeFormat` — ExtJS `legacy:form/DateTime.js:55,60,82,92` (formatting/layout plumbing: neo value is ISO 8601, `src/form/DateTimeField.mjs:7-11`, inputs follow the user's settings; the users amd diary/portcall DateTimeField set them only to get ISO + user formats and are ported: `amd:diary/views/neo/view/EventDialog.mjs`, `amd:portcall/views/neo/view/PortCallDialog.mjs` use the core field with `timeZone`).
- HERE: `getValue` / `setValue` / `setDate` / `setTime` / `updateValue` / `updateHidden` — neo `value` config, `src/form/DateTimeField.mjs:81,143-153,286` (`onInputChange` composes date + time).
- HERE: `clearInvalid` / `markInvalid` / `validate` — neo `src/form/DateTimeField.mjs:308` (`getError`), inherited `neo.mjs/src/form/field/Base.mjs:479,732` (`isValid`, `validate`); the `error` config of `src/form/Field.mjs`.
- HERE: `reset` — inherited `neo.mjs/src/form/field/Base.mjs:719`.
- HERE: `setVisible` / `hide` — neo component `hidden` config.
- HERE: events `change`, `focus`, `blur`, `enable`, `disable` — inherited `neo.mjs/src/form/field/Base.mjs:388,486,499` (change, focusEnter/Leave); disabled is a reactive config.
- NOT NEEDED: Tab / Enter keys — ExtJS `legacy:form/DateTime.js:445,457` (move focus date→time and commit; neo uses two native inputs, Enter submits via `src/form/submitOnEnter.mjs`).

### form/HtmlEditor.js — GO.form.HtmlEditor (xhtmleditor) → src/form/HtmlEditor.mjs
Map row: map:538, map status before this diff: done. Verdict: done.
- FIXED (card `20261217-110830-neo-core-settings-details-debug-warning`): `punctuationKey()` (`src/main/htmlEditorKeys.mjs`, ExtJS correctPunctuation() rules; keys with Ctrl/Alt/Meta (Ctrl+Enter, Ctrl+A) and Shift pass without changing the state; unlike legacy the first letter is a capital only in an empty editor, and a click or a new value starts over, `resetCapitals()`; an open editor keeps the setting it was created with) in the addon's onKeyDown() (`src/main/addon/HtmlEditor.mjs`, `autoPunctuation` of createInstance()), from `client.user.auto_punctuation` (now in USER_PROPERTIES, `src/jmap/Client.mjs`); tests as above. Was: user setting "Capital after punctuation" (`auto_punctuation`) has no effect: ExtJS capitalizes the first letter after ". ", "! ", "? " or Enter (Space key) — ExtJS `legacy:form/HtmlEditor.js:582-611` (`initPunctuationCorrection`, `correctPunctuation`); neo: nothing (looked in `src/form/HtmlEditor.mjs`, `src/main/addon/HtmlEditor.mjs`), although neo offers the checkbox at `src/usersettings/LookAndFeelPanel.mjs:162`; used by: user-visible.
- HERE: `allowBlank` — neo `required`, `src/form/HtmlEditor.mjs:890`.
- NOT NEEDED: `grow` — ExtJS `legacy:form/HtmlEditor.js:513` (the only listed user, `amd:chartering/views/extjs3/EnquiryDialog.js:89`, sets `grow` on a textarea, not the editor; its neo port gives the editor a height, `amd:chartering/views/neo/view/EnquiryDialog.mjs:94-95`).
- REPLACED: event `ctrlenter` — ExtJS `legacy:form/HtmlEditor.js:181` → container `keys: {Enter: data => (data.ctrlKey||data.metaKey) && …}` (e.g. `modules/email/views/neo/view/composer/ComposerWindow.mjs:187`); plain-Enter submit is `submitOnEnter`, `src/form/HtmlEditor.mjs:138,697`.
- REPLACED: event `attach` (image pasted/uploaded) — ExtJS `legacy:form/HtmlEditor.js:330,468` → neo `src/form/HtmlEditor.mjs:30` (`imageUpload`, blob ids in `<img data-blob-id>`) and `filesDropped` :725; no module listens to `attach` (only a commented line in `amd:crew/views/extjs3/MemberAboutField.js:32`).
- NOT NEEDED: event `activate` — ExtJS `legacy:form/HtmlEditor.js:576` (Ext iframe init; no listener).
- HERE: Tab in lists indents/outdents — neo `src/main/addon/HtmlEditor.mjs:936-939`; Enter (Shift+Enter) — neo `src/form/HtmlEditor.mjs:135`.
Card: `20261217-110830-neo-core-settings-details-debug-warning`

### form/NumberField.js — GO.form.NumberField → src/form/NumberField.mjs
Map row: map:540, map status before this diff: done. Verdict: done.
- HERE: `decimalPrecision` — neo `decimals_`, `src/form/NumberField.mjs:37` (and `multiplier` :50).
- REPLACED: `serverFormats` — ExtJS `legacy:form/NumberField.js:56` → neo value is always a Number, the input shows the localized text (`src/form/NumberField.mjs:86-132`), i.e. the `serverFormats:false` behaviour.
- HERE: `fixPrecision` — neo `src/form/NumberField.mjs:155-162` (`onFocusLeave` reformats to fixed decimals).
- HERE: `getValue` / `setValue` — neo `value` config, `src/form/NumberField.mjs:86`.
- HERE: `getErrors` — neo `src/form/NumberField.mjs:169` (`getNumberError`, overridable `getError`).

### form/PlainField.js — GO.form.PlainField → src/form/textReadOnly.mjs, src/component/DescriptionList.mjs
Map row: map:541, map status before this diff: done. Verdict: done.
- NOT NEEDED: `submit: false` — ExtJS `legacy:form/PlainField.js:34` (neo read-only values are shown in a DescriptionList or a readOnly field; dialogs send their entity's own properties).
- HERE: `htmlEncode` — neo `src/component/DescriptionList.mjs:8-9,114` (text escaped by default, `{html}` for trusted HTML).
- HERE: `getValue` / `setValue` — neo `value` config; Yes/No of `boxLabel` fields → `src/grid/ColumnRenderers.mjs:13`.
- NOT NEEDED: events `load`, `setvalue` — ExtJS `legacy:form/PlainField.js:48,106` (no module listener).

### form/SearchField.js — GO.form.SearchField → src/toolbar/SearchButton.mjs
Map row: map:542, map status before this diff: done. Verdict: done.
- REPLACED: `store` (writes `query` into baseParams and loads) — ExtJS `legacy:form/SearchField.js:26` → neo `src/toolbar/SearchButton.mjs:162` (fires `search {text}`; the list sets its filter, e.g. `GO.data.JsonStore.setFilter`).
- NOT NEEDED: `emptyText` — ExtJS `legacy:form/SearchField.js:50` (the listed module hits are grid `emptyText`, e.g. `modules/email/ContactsGrid.js:56`; neo placeholder `t('Search...')`, SearchButton.mjs:67).
- REPLACED: event `reset` — ExtJS `legacy:form/SearchField.js:39` → neo `src/toolbar/SearchButton.mjs:124` (close fires `toggle {open:false}`; emptying fires `search {text:''}`).

### form/SelectCountry.js — GO.form.SelectCountry → src/form/SelectCountry.mjs
Map row: map:543, map status before this diff: done. Verdict: done (2026-12-17, gaps fixed).
- FIXED: placeholder "No country selected" — ExtJS `legacy:form/SelectCountry.js:63` → neo `src/form/SelectCountry.mjs` construct (`placeholderText`, a caller config overrides). Tests: `tests/formFieldDetails.test.mjs`, `e2e/formFieldDetails.spec.mjs` (card `20261217-110825-neo-core-small-form-field-details-blobfi`).
- HERE: `fieldLabel` "Country" default — neo `src/form/SelectCountry.mjs:43` (`labelText`).
- HERE: `forceSelection` — inherited `neo.mjs/src/form/field/ComboBox.mjs:92` (default true).
- HERE: `value` / `getValue` — neo `value` (ISO code), `src/form/SelectCountry.mjs:5`.
Card: `20261217-110825-neo-core-small-form-field-details-blobfi`

### form/SelectGroup.js — GO.form.SelectGroup → src/groups/GroupCombo.mjs
Map row: map:544, map status before this diff: done. Verdict: done.
- REPLACED: rpc `core/groups` — ExtJS `legacy:form/SelectGroup.js:34` → neo `src/groups/GroupCombo.mjs` (JMAP Group).
- HERE: label "User group" — neo `src/groups/GroupCombo.mjs:22` (`t('Group')`, reworded); no module names the class.

### form/SelectUser.js — GO.form.SelectUser → src/PrincipalCombo.mjs
Map row: map:546, map status before this diff: done. Verdict: done.
- HERE: `fieldLabel` — neo `labelText`, default `t('User')` for `principalEntity: 'User'`, `src/PrincipalCombo.mjs:98-100`.
- REPLACED: rpc `core/users` — ExtJS `legacy:form/SelectUser.js:35` → neo `src/PrincipalCombo.mjs:76,98` (JMAP Principal filtered on entity User).

### form/SuperBoxSelect.js — Ext.ux.form.SuperBoxSelect → src/form/Chips.mjs
Map row: map:547, map status before this diff: partial. Verdict: done.
- REPLACED: `extraItemCls`, `pinList`, `removeValuesFromStore`, `addRecord` (amd vessels, incl. its `overrides/SuperBoxSelect.js` that loads an entity's text for a preset id) — ExtJS `legacy:form/SuperBoxSelect.js:109,145,165,1083` → amd port `amd:vessels/views/neo/form/TankContentChips.mjs` on core Chips (`amd:vessels/views/neo/PORTING.md:104,112`); Chips loads entity texts itself and hides chosen records from the menu (`src/form/Chips.mjs:148-153,367-371`).
- REPLACED: `doQuery` / `getValue` / `setValue` (sf aiassistant dictation picking a combo item) — ExtJS `legacy:form/SuperBoxSelect.js:1355,1411,1579` → `sf:aiassistant/views/neo/fieldRules.mjs` + `form/FieldDictation.mjs` (`sf:aiassistant/views/neo/PORTING.md:17`); value is the neo `value` config.
- NOT NEEDED: events `beforeadditem`, `additem`, `newitem`, `beforeremoveitem`, `removeitem`, `clear`, `invalid`, `valid`, `expand`, `beforeselect`, `autosize`, `beforequery`, `remove` — ExtJS `legacy:form/SuperBoxSelect.js:18-1813` (no module listens; the `newitem` hits in amd catalog are FormGroup events); neo fires `change`.
- HERE: Enter adds typed text, Backspace in the empty input removes the last chip — neo `src/form/ChipsField.mjs:8,364`; ArrowDown opens the menu `src/form/Chips.mjs:333`.
- REPLACED: Delete/Space/Home/End/arrow keys that move between and remove chips — ExtJS `legacy:form/SuperBoxSelect.js:786-975,1793` → neo per-chip delete button `src/form/ChipsField.mjs:232` and Backspace.
- NOT NEEDED: "You may select a maximum of {max} options" (`maxSelections`) — ExtJS `legacy:form/SuperBoxSelect.js:1513` (no module sets `maxSelections`).

### legacy:form/UploadFile.js — GO.form.UploadFile → src/component/UploadButton.mjs, src/form/AttachmentsField.mjs
Map row: map:551, map status before this diff: done. Verdict: done.
- HERE: `addText` + text `Browse` (button label) — neo `src/component/UploadButton.mjs:65` (`buttonText_`, default "Upload").
- REPLACED: `inputName` (name of the multipart file inputs) — ExtJS `legacy:form/UploadFile.js:64` → neo `src/component/UploadButton.mjs:177` (files go as File objects / JMAP blobs, not as a form field; smime neo uploads the blob through `smime/certificate/upload`, modules/smime/views/neo/api.mjs:67).
- REPLACED: `max` (max:1 in smime, files) — ExtJS `legacy:form/UploadFile.js:69` → neo `src/component/UploadButton.mjs:45` (`multiple: false`).
- REPLACED: `clearQueue`, `reset`, events `fileadded`, `fileschanged` — ExtJS `legacy:form/UploadFile.js:281,289,44,208` → neo `src/component/UploadButton.mjs:177` (no queue of inputs: one `files` event per choice; the input is emptied after each pick).
- HERE: `setDisabled` — neo `src/component/UploadButton.mjs:123` (afterSetDisabled closes the input too).

### legacy:form/XCheckbox.js — Ext.ux.form.XCheckbox (xcheckbox) → src/form/BoolCheckBox.mjs
Map row: map:553, map status before this diff: done. Verdict: done.
- HERE: `allowBlank` (false = must be checked) — neo.mjs `node_modules/neo.mjs/src/form/field/Base.mjs:81` (`required_`, enforced by CheckBox validate(), `node_modules/neo.mjs/src/form/field/CheckBox.mjs:631`).
- HERE: `setValue` / `getRawValue` (true/false value) — neo `src/form/BoolCheckBox.mjs:12-31` (value true, uncheckedValue false, getSubmitValue()).
- HERE: `markInvalid` / `clearInvalid` — neo.mjs `node_modules/neo.mjs/src/form/field/CheckBox.mjs:43` (`error_`; set/clear the error text).

### legacy:grids/CheckColumn.js — GO.grid.CheckColumn → src/grid/CheckColumn.mjs
Map row: map:555, map status before this diff: done. Verdict: done.
- HERE: `disabled_field` — neo `src/grid/CheckColumn.mjs:37` (`disabledField`, default 'disabled').
- HERE: `renderer` — neo `src/grid/CheckColumn.mjs:214` (cellRenderer, disabled look `go-disabled`).
- REPLACED: event `change` — ExtJS `legacy:grids/CheckColumn.js:28` → neo `src/grid/CheckColumn.mjs:259` (fires `afterEdit` {record, dataField, value} on the grid; summary neo FeedsDialog listens to its table, modules/summary/views/neo/view/FeedsDialog.mjs:137).

### legacy:grids/GridPanel.js — GO.grid.GridPanel (legacy), GO.grid.EditorGridPanel → src/grid/GridPanel.mjs, src/data/JsonStore.mjs
Map row: map:559, map status before this diff: partial. Verdict: done.
- DONE: Ctrl+A selects all rows — ExtJS `legacy:grids/GridPanel.js:136` (also core `grid/GridTrait.js:333`) → the core fix (multiSelect grids, legacy store or not): neo `src/grid/GridPanel.mjs:2334` (`initSelectAllKeys()`, multiSelect grids): Ctrl/Cmd+A registered with the main-thread addon `WS/HotKeys` with `within: true` (`src/main/addon/HotKeys.mjs:17`: only while the focus is in the grid and not in a field; the addon prevents the browser's select-all of the page text, which the App worker cannot), `goHotKey` → selectAllRecords(). Tests `www/views/neo/tests/gridLoadMaskKeys.test.mjs`, `www/views/neo/e2e/gridLoadMaskKeys.spec.mjs`; card 20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting.
- DONE: `loadMask` (mask while the store loads) — ExtJS `legacy:grids/GridPanel.js:62` → neo `src/grid/GridPanel.mjs:305` (`loadMask`, default true) masks the rows "Loading..." from the store's beforeLoad to its load / loadError, after `LOAD_MASK_DELAY` (300 ms, so push reloads do not flash; `onEmptyBeforeLoad()` :789, `hideLoadMask()` :824 clears only its own mask). GO.data.JsonStore fires the same events, so legacy-store grids get it too. Tests `www/views/neo/tests/gridLoadMaskKeys.test.mjs`, `www/views/neo/e2e/gridLoadMaskKeys.spec.mjs`; card 20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting.
- REPLACED: `paging` + text `Displaying items {0} - {1} of {2}` (paging toolbar) — ExtJS `legacy:grids/GridPanel.js:321,159` → neo `src/data/JsonStore.mjs:14-15,36` (pageSize + loadMore() on scroll; no paging toolbar).
- REPLACED: `deleteSelected` + `deleteConfig` — ExtJS `legacy:grids/GridPanel.js:335,310` → neo `src/data/JsonStore.mjs:284` (deleteRecords(keys, {deleteParam, params}) sends delete_keys with a reload) and `src/grid/GridPanel.mjs:3158` for entity grids.
- REPLACED: `btnAdd`, `dblClick` (open editDialogClass) and text `Add` (standardTbar) — ExtJS `legacy:grids/GridPanel.js:452,458,203` → neo `src/grid/GridPanel.mjs:2993` (entityActions: double click / Enter opens `dialog`) and `src/grid/ListToolbar.mjs` endItems; legacy-store ports build their own toolbar (email neo Main.mjs:720 deletes via delete_keys).
- REPLACED: event `delayedrowselect` — ExtJS `legacy:grids/GridPanel.js:232` → neo `src/grid/GridPanel.mjs:2982` (`navigate` on row click) and `selectionChange` (:905).
- NOT NEEDED: `getGridData` — ExtJS `legacy:grids/GridPanel.js:423` (only summary WebFeedsGrid serialised rows for submit; neo FeedsDialog saves from its own store, modules/summary/views/neo/view/FeedsDialog.mjs:137).
- HERE: text `No items to display` — neo `src/grid/GridPanel.mjs:378` (`emptyText`, reworded "No items found").
Card: `20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting`

### legacy:grids/RowAction.js — Ext.ux.grid.RowActions → src/grid/GridPanel.mjs, src/list/ActionTable.mjs
Map row: map:568, map status before this diff: done. Verdict: done.
- HERE: `dataIndex` — neo `src/grid/GridPanel.mjs:2905` (static actionColumn() `dataField`).
- REPLACED: `keepSelection` — ExtJS `legacy:grids/RowAction.js:239` → neo `src/grid/GridPanel.mjs:2980` (a click on `.go-row-action` neither navigates nor opens the row menu).
- HERE: `menuDisabled` — neo `src/grid/GridPanel.mjs:2891,2909` (`sortable: false, hideable: false` on action/menu columns).
- NOT NEEDED: `init` — ExtJS `legacy:grids/RowAction.js:303` (Ext plugin hook; neo columns are plain configs).
- REPLACED: event `beforeaction` — ExtJS `legacy:grids/RowAction.js:69` → neo `src/grid/GridPanel.mjs:2909` (`hidden` / `disabled` per record instead of cancelling the click).
- NOT NEEDED: events `beforegroupaction`, `groupaction` — ExtJS `legacy:grids/RowAction.js:69` (group header actions; no module in core/sf/amd uses them).

### legacy:links/LinkBrowser.js — GO.LinkBrowser → src/links/LinkBrowser.mjs
Map row: map:573, map status before this diff: done. Verdict: done.
- NOT NEEDED: event `link` — ExtJS `legacy:links/LinkBrowser.js:42` (no module names GO.LinkBrowser; map: legacy, no user).

### legacy:panels/PermissionsPanel.js — GO.grid.PermissionsPanel → src/permissions/SharePanel.mjs
Map row: map:594, map status before this diff: done. Verdict: done.
- REPLACED: `levelLabels` + edge `permission` (custom level names, email "Use account" / "Read only and delegated") — ExtJS `legacy:panels/PermissionsPanel.js:34,52` → neo `src/permissions/SharePanel.mjs:129` (`levels` [{value, name}]).
- HERE: `setAcl` — neo `src/permissions/SharePanel.mjs:373` (`setAclId(aclId, value)`; load/save via `src/permissions/legacyAcl.mjs`).
- HERE: text `Permissions` (tab title) — set by the module card, e.g. modules/files/views/neo/view/FolderPropertiesDialog.mjs:138.
- HERE: text `Display name` (column) — neo `src/permissions/SharePanel.mjs:203` (reworded "Name").
- NOT NEEDED: text `Overwrite default permissions for this item (click apply to activate)` — ExtJS `legacy:panels/PermissionsPanel.js:209` (only shown with `isOverwritable`, which no module sets).

### legacy:plugins/HtmlEditorImageInsert.js — GO.plugins.HtmlEditorImageInsert → src/form/HtmlEditor.mjs
Map row: map:602, map status before this diff: done. Verdict: done (2026-12-17).
- HERE (was GAP): "Insert image in the text" (Upload + "Add from Group-Office") — two toolbar buttons instead of a menu: `image` (upload) and `imageFromFiles` (`src/form/HtmlEditor.mjs` `onImageFromFilesClick()`, shown with imageUpload when the files module registers `selectFiles`): picked images (jpg, jpeg, png, gif, bmp, webp; other files are dropped) become blobs (`src/form/fileBlobs.mjs`) and are inserted as `<img data-blob-id>` by the addon's `insertHtml()` (`src/main/addon/HtmlEditor.mjs`). The e-mail composer now uses `imageUpload` (ComposerWindow.mjs, htmlField) instead of `pasteImages` and waits for running image uploads before sending; the server embeds blob images on send (`GO\Base\Mail\Message::_embedPastedImages()`, `Blob::parse()`). Notes and amd news get the button through imageUpload. A paste that carries HTML besides an image file (Word, a web page) is left to the browser so its text stays (as pasteImages did). Known limit: a pick that finishes while the editor moves to a popout window is not inserted. Tests: `tests/selectFromFiles.test.mjs`, `e2e/addFromFiles.spec.mjs`, `modules/email/views/neo/e2e/email.spec.mjs` ("the composer inserts images").
- REPLACED: event `insert` (inline attachment bookkeeping) — ExtJS `legacy:plugins/HtmlEditorImageInsert.js:26` → the server embeds the blob images of the body on send (`Message::_embedPastedImages()`).
- HERE: text `Upload` — neo `src/form/HtmlEditor.mjs:91` (image command, where imageUpload is on).
Card: `20261217-110825-neo-core-attach-insert-from-files-attach`

### legacy:plugins/HtmlEditorImageResize.js — GO.plugins.HtmlEditorImageResize → src/main/htmlEditorTable.mjs, src/form/HtmlEditor.mjs
Map row: map:603, map status before this diff: done. Verdict: done.
- REPLACED: keys `Delete` / `Backspace` (remove the framed image) — ExtJS `legacy:plugins/HtmlEditorImageResize.js:403` → neo `src/main/addon/HtmlEditor.mjs:893-913` (the frame is an overlay that hides on any key; the image stays a normal contenteditable node the browser deletes).
- NOT NEEDED: edge `phone` (no resize frame on mobile/tablet) — ExtJS `legacy:plugins/HtmlEditorImageResize.js:328` (ExtJS frame blocked editing on touch; neo overlay hides on next key/click). Touch behaviour not verified.

### legacy:state/HttpProvider.js — GO.state.HttpProvider → src/State.mjs
Map row: map:613, map status before this diff: done. Verdict: done.
- REPLACED: `set`, `setValue` — ExtJS `legacy:state/HttpProvider.js:70,105` → neo `src/State.mjs:208` (setState: localStorage + batched server save; amd invoices neo uses it, amd:invoices/views/neo/form/OverviewStructureField.mjs:500).
- NOT NEEDED: `clear`, `clearValue` — ExtJS `legacy:state/HttpProvider.js:85,131` (invoices only sets; reset is `resetServerState()` src/State.mjs:135).
- REPLACED: rpc `core/saveState` — ExtJS `legacy:state/HttpProvider.js:48` → neo `src/State.mjs:82` (flushServerState to core/Webclient/saveState, own neo_state table).

### legacy:windows/ErrorDialog.js — GO.ErrorDialog (GO.errorDialog) → src/Notify.mjs
Map row: map:619, map status before this diff: done. Verdict: done.
- REPLACED: `show(error, title)` — ExtJS `legacy:windows/ErrorDialog.js:46` → neo `src/Notify.mjs:24` (notifyError toast; site neo uses it, modules/site/views/neo/view/Main.mjs).
- NOT NEEDED: buttons `Copy` / `Close` — ExtJS `legacy:windows/ErrorDialog.js:22,32` (toast is closable; GOUI 26 error display has no Copy button either, grep of goui/groupoffice-core found none).

### legacy:windows/PasswordDialog.js — GO.dialog.PasswordDialog → src/PasswordPrompt.mjs
Map row: map:623, map status before this diff: done. Verdict: done.
- REPLACED: event `buttonpressed` — ExtJS `legacy:windows/PasswordDialog.js:88` → neo `src/PasswordPrompt.mjs:186-191` (returns a Promise with the password, null when cancelled).

### legacy:windows/SelectGroups.js — GO.dialog.SelectGroups → src/form/multiselect/Window.mjs
Map row: map:627, map status before this diff: done. Verdict: done.
- FIXED: Enter confirms the picker — neo `src/form/multiselect/Window.mjs:27` `keys: {Enter: 'onEnterKey'}`, :125 onEnterKey() → :140 onSave() (as the Save button): Enter on a row of the list saves, as Enter on the ExtJS row-selection grid did; Enter in the search keeps searching at once (`src/toolbar/SearchButton.mjs:69`) and Enter on a check box keeps toggling it (`src/grid/CheckColumn.mjs:20`), ExtJS had neither. Test `www/views/neo/tests/multiselectQueryArgs.test.mjs`.
- REPLACED: rpc `core/groups` — ExtJS `legacy:windows/SelectGroups.js:32` → neo `src/form/multiselect/Window.mjs:150` (ask() over JMAP entity Group; modules/reminders/views/neo/view/ReminderDialog.mjs:136).
- HERE: text `Select groups` (title) — modules/reminders/views/neo/view/ReminderDialog.mjs:136 (reworded "Add user groups").
- REPLACED: buttons `Ok` / `Add` — ExtJS `legacy:windows/SelectGroups.js:101,108` → neo `src/form/multiselect/Window.mjs` Save (check several, save once).
- HERE: texts `Users`, `Name` — generic entity list columns of the multiselect field.
Card: `20261217-110825-neo-core-multiselect-field-storebasepara`

### legacy:windows/SelectUsers.js — GO.dialog.SelectUsers → src/form/multiselect/Window.mjs, src/PrincipalCombo.mjs
Map row: map:628, map status before this diff: done. Verdict: done.
- REPLACED: `show` + rpc `core/users` — ExtJS `legacy:windows/SelectUsers.js:114,32` → neo `src/form/multiselect/Window.mjs:150` (ask() over Principal, modules/reminders/views/neo/view/ReminderDialog.mjs:131).
- HERE: text `Select users` (title) — modules/reminders/views/neo/view/ReminderDialog.mjs:131 (reworded "Add users").
- REPLACED: buttons `Ok` / `Add` — ExtJS `legacy:windows/SelectUsers.js:88,95` → neo multiselect Save.
- HERE: texts `E-mail`, `Search` — columns/search of the multiselect field.

### legacy:windows/TabbedFormDialog.js — GO.dialog.TabbedFormDialog → src/dialog/TabbedFormDialog.mjs
Map row: map:630, map status before this diff: partial. Verdict: done.
- DONE: `addPermissionsPanel` (Permissions tab over the record's acl_id) — ExtJS `legacy:windows/TabbedFormDialog.js:872` → neo `src/dialog/TabbedFormDialog.mjs:86` `addPermissionsPanel()` (SharePanel over `aclId`, which open() takes from the load answer's `acl_id`; read-only without manage; submit() saves the changed levels with `saveAclLevels()`, `:184`). Users: modules/summary/views/neo/view/AnnouncementDialog.mjs (now a TabbedFormDialog), modules/site/views/neo/view/SiteDialog.mjs:83 (its own card replaced). A new record has no ACL until saved, so it gets no tab (legacy showed it disabled). Tests: `www/views/neo/tests/tabbedFormDialogPermissions.test.mjs`, e2e modules/summary/views/neo/e2e/summary.spec.mjs "the Permissions tab saves a group". Card: `20261217-110826-neo-core-permissions-tab-helper-for-lega`
- HERE: `enableApplyButton` + text `Apply` — neo `src/form/Dialog.mjs:104-106,263` (`applyButton`; TabbedFormDialog.submit honours closeOnSave, `src/dialog/TabbedFormDialog.mjs:185`).
- REPLACED: `enableOkButton`, `enableCloseButton`, `closeAction`, `show`, texts `Close` / `Saving...` / `Error` / invalid-form message / `New` — ExtJS `legacy:windows/TabbedFormDialog.js:120-138,688` → neo `src/form/Dialog.mjs` (fixed Cancel/Save bar, close destroys, error line `go-form-error`, `src/form/Dialog.mjs:941`).
- REPLACED: `loadOnNewModel`, `remoteModelIdName`, `beforeLoad`, `afterLoad`, `afterShowAndLoad` — ExtJS `legacy:windows/TabbedFormDialog.js:24,77,605,606,807` → neo `src/dialog/TabbedFormDialog.mjs:63-143` (static open() loads, loadValues() hook; reminders passes new-record values to open(), reminders PORTING.md:30).
- REPLACED: `updateAction`, `createAction`, `getSubmitParams`, `addBaseParam`, `submitForm`, `afterSubmit`, `fileUpload` — ExtJS `legacy:windows/TabbedFormDialog.js:34,43,341,884,500,607,113` → neo `src/dialog/TabbedFormDialog.mjs:214` (subclass save(modified, values) with its own legacy calls, e.g. modules/site/views/neo/view/MenuDialog.mjs:61-71 create/update; sieve VacationDialog not ported: unused).
- HERE: `titleField` — neo `src/form/Dialog.mjs:134`.
- REPLACED: `customFieldType` — ExtJS `legacy:windows/TabbedFormDialog.js:90` → neo modules/site/views/neo/view/SiteDialog.mjs:23,147 (custom fields card, saved as customFieldsJSON).
- REPLACED: `addPanel`, `buildForm` — ExtJS `legacy:windows/TabbedFormDialog.js:851,881` → neo Dialog cards (items/cards of GO.form.Dialog).
- REPLACED: `focus` — ExtJS `legacy:windows/TabbedFormDialog.js:256` → neo `src/form/Dialog.mjs:957` (focusFirstInvalid; neo.mjs autofocus).
- NOT NEEDED: `refreshActiveDisplayPanels` — ExtJS `legacy:windows/TabbedFormDialog.js:270` (ExtJS display-panel refresh; files ExpireDateDialog became DownloadLinkDialog, files PORTING.md:20).
- REPLACED: event `submit` — ExtJS `legacy:windows/TabbedFormDialog.js:252` → neo `src/dialog/TabbedFormDialog.mjs:184` (`save`).
- NOT NEEDED: `helppage` + text `Help` (header help tool) — ExtJS `legacy:windows/TabbedFormDialog.js:68,163` (GO 26 go.form.Dialog has no help tool; global Help in apps/go/view/MainView.mjs:529).
Card: `20261217-110826-neo-core-permissions-tab-helper-for-lega`

### legacy:windows/Window.js — GO.Window (legacy) → src/Window.mjs
Map row: map:631, map status before this diff: done. Verdict: done.
- NOT NEEDED: `closeAction`, `animCollapse`, `hide` — ExtJS `legacy:windows/Window.js:5,13,112` (neo GO.Window destroys on close, src/Window.mjs:156; no collapse animation).
- HERE: `resizable` — neo `src/Window.mjs:188` (DialogResizable plugin).
- HERE: `autoSize` (shrink/centre into the viewport) — neo `src/Window.mjs:595-597`.
- HERE: `show` — neo.mjs dialog show / module open() helpers.
- REPLACED: edge `phone` (width > innerWidth; maximized on mobile) — ExtJS `legacy:windows/Window.js:18` → neo `resources/scss/go/dialog/Base.scss:80` (full screen at ≤576px) and `src/Window.mjs:595`.

### amd:libs/views/extjs3/JobErrorText.js — go.modules.amd.libs.jobErrorText → amd:libs/views/neo/jobErrorText.mjs
Map row: map:640, map status before this diff: done. Verdict: done.
- HERE: all 21 reason/advice texts — `amd:libs/views/neo/jobErrorCore.mjs:60-84` (same strings; jobErrorText.mjs wraps createJobErrorText).

### amd:libs/views/extjs3/Module.js — go.modules.amd.libs (pdf.js loader) → src/main/addon/PdfJs.mjs
Map row: map:641, map status before this diff: done. Verdict: done.
- NOT NEEDED: text `name` — ExtJS `amd:libs/views/extjs3/Module.js:5` (module registration key, not a UI text).

### amd:libs/views/extjs3/PdfPageExportDialog.js — go.modules.amd.libs.PdfPageExportDialog, parsePageRange → src/pdf/PdfPageExportDialog.mjs
Map row: map:642, map status before this diff: done. Verdict: done.
- REPLACED: `pdfDoc` — ExtJS `amd:libs/views/extjs3/PdfPageExportDialog.js:45` → neo `src/pdf/PdfPageExportDialog.mjs:40-45` (`src` + `numPages` from PdfViewer's load event).
- HERE: `saveAsHandler` — neo `src/pdf/PdfPageExportDialog.mjs:55,131` (`saveHandler`).
- REPLACED: text `more pages` (+N after the first thumbnails) — ExtJS `amd:libs/views/extjs3/PdfPageExportDialog.js:277` → neo `src/pdf/PdfPageExportDialog.mjs:100` (PdfViewer `thumbnails`, all pages in a wrapping grid, src/pdf/PdfViewer.mjs:92).

### amd:libs/views/extjs3/PdfViewPanel.js — go.modules.amd.libs.PdfViewPanel → src/pdf/PdfViewer.mjs
Map row: map:643, map status before this diff: done. Verdict: done.
- REPLACED: `onLoad` (show only for .pdf in a detail) — ExtJS `amd:libs/views/extjs3/PdfViewPanel.js:55` → neo `src/pdf/PdfViewer.mjs:274` (setSource(src, type) shows PDF or image; `load` event :506).
- HERE: `setSrc` — neo `src/pdf/PdfViewer.mjs:274,283` (setSource / afterSetSrc).
- REPLACED: `renderDocument` (redraw after pageScale change: crew/invoices zoom buttons) — ExtJS `amd:libs/views/extjs3/PdfViewPanel.js:186` → neo `src/pdf/PdfViewer.mjs:338,358` (afterSetZoom / zoomBy redraw; built-in zoom toolbar).
- HERE: text `PDF - pages` — neo `src/pdf/pdfPages.mjs:76`.

### amd:libs/views/extjs3/TreeStateTrait.js — go.modules.amd.libs.TreeStateTrait → src/tree/TreePanel.mjs
Map row: map:644, map status before this diff: done. Verdict: done.
- NOT NEEDED: args `ids` (Entity/get of stale parents in _treeRefreshStaleParents) — ExtJS `amd:libs/views/extjs3/TreeStateTrait.js:1453` (only refreshes the ExtJS entity cache; neo keeps no entity cache, map row 638).

## GOUI (GO 26's GOUI core vs neo)

In GO 26 several ExtJS core classes are thin wrappers over GOUI (`go.data.EntityStore` delegates to
`window.groupofficeCore.jmapds()`, a `JmapDataSource` with an IndexedDB cache, `Entity/changes` and `ifInState`), and
the 12 community modules ported to GOUI use GOUI classes directly. Comparing neo with the ExtJS wrapper misses that
logic, so both GOUI folders are now rows of `docs/neo-core-map.md` (sections "GOUI `goui/script`" and "GOUI
`groupoffice-core/script`", 160 files) and go through the same member comparison. The extractor reads those rows too
(TypeScript: public members only, module users from the modules' `views/goui` `.ts` files). The rows were mapped and
judged by reading both sides (GOUI submodule commits `be5a6fa8e4` / `3b451ecac5`, the same as GO 26 and neo-ui).

Result: 52 GAP lines in 33 classes (two more collapse-tool lines are marked NOT A GAP). 13 cards (below). Gaps already on an ExtJS card above are referenced there: ComboBox
`selectFirst`, ArrayField focus on add, RowSelect Ctrl+A and the LinkBrowser preview pane. The missing collapse tool on
FormWindow and LinkDetailWindow is a neo design decision (`src/Window.mjs:160`), so it is not a gap.

**Data layer, no card here.** These gaps are listed for card `20261217-105128` (runtime diff of the data layer) and
the separate store-improvements card:
- `goui:data/AbstractDataSource.ts`: no client-side entity cache or IndexedDB persistence, no `setParams` on set
  (calendar `CalendarItem.ts:512`, davclient `SystemSettings.ts:108`), no `Foo/merge` (tasks `Main.ts:470`; neo tasks
  calls `client.call('Task/merge')`), no `Foo/changes`-based `updateFromServer`.
- `core:auth/User.ts`: `userDS` / `principalDS` / `groupDS` have no cache for `single()` / `get()`.
- `core:jmap/Client.ts`: no request timeout and raise, no `isBusy`, no retry on status 0, no polling when SSE is
  off. The timeout and its translated message are also on card `20261217-110824-neo-core-request-timeout-and-translated`.
- `core:jmap/JmapDataSource.ts`: no `Entity/merge`; `validateState` is not used.

| Card | Title |
|---|---|
| `20261217-111936-neo-core-form-details-from-goui-chips-ke` | neo core: form details from GOUI (chips keys, Ctrl+Enter submit, field icon, radio button look) |
| `20261217-111936-neo-core-formcontainer-keeps-unknown-val` | neo core: FormContainer keeps unknown values (GOUI keepUnknownValues) |
| `20261217-111936-neo-core-core-display-field-renderer-htm` | neo core: core display field (renderer, htmlEncode, hideWhenEmpty, date/check) |
| `20261217-111936-neo-core-htmleditor-default-toolbar-and` | neo core: HtmlEditor default toolbar and source edit like GOUI HtmlField |
| `20261217-111936-neo-core-autocompletechips-multi-select` | neo core: AutocompleteChips multi-select checkbox menu (calendar, task categories) |
| `20261217-111936-neo-core-datepicker-month-year-lists-and` | neo core: DatePicker month/year lists and week numbers |
| `20261217-111936-neo-core-grid-shift-arrow-range-row-chec` | neo core: grid shift+arrow range, row checkbox menu, smart date column |
| `20261217-111936-neo-core-freeze-grid-columns-from-the-he` | neo core: freeze grid columns from the header menu (GOUI frozenColumn) |
| `20261217-111937-neo-core-button-double-click-guard-and-h` | neo core: Button double-click guard and hover-switch between open toolbar menus |
| `20261217-111937-neo-core-lift-calendar-s-local-date-patc` | neo core: lift calendar's local date/patch helpers and collapse button into core |
| `20261217-111937-neo-core-detail-of-an-entity-deleted-els` | neo core: detail of an entity deleted elsewhere empties and trims the route |
| `20261217-111937-neo-core-goui-shell-details-east-show-cl` | neo core: GOUI shell details (east Show/Close details + state, media player, link window size, ArrowDown in link search) |
| `20261217-111937-neo-core-custom-field-detail-columns-fil` | neo core: custom field detail columns, File type; Markdown image size; ActiveItem resend |

### Per GOUI class (only classes with gaps or notable replacements)

### goui:component/form/ArrayField.ts — ArrayField → src/form/FormGroup.mjs
- GAP: addValue() focuses the new row's field — GOUI `goui:component/form/ArrayField.ts:140`; neo: `addValue()` adds and fires change, no focus (looked in `src/form/FormGroup.mjs:398-406`); used by: tasks `www/go/modules/community/tasks/views/goui/script/TaskDialog.ts:277` (alerts). Existing card `20261217-110825-neo-core-formgroup-starter-row-focus-on`.
- REPLACED: `itemContainerCls` — GOUI `goui:component/form/ArrayField.ts:55` → neo `pad` / `go-arrayfield-item` (`src/form/FormGroup.mjs:87`, `:384`); styling only (comments `CommentEditor.ts:105` sets "").

### goui:component/form/AutocompleteChips.ts — AutocompleteChips → src/form/Chips.mjs
- DONE: multi-select list (checkbox column, `rowSelectionConfig: {multiSelect: true}`) — GOUI `goui:component/form/AutocompleteChips.ts:78-91`, `:95-107`, `:228-252` → neo `multiSelect` config (`src/form/Chips.mjs`): `showMenu()` (:377) lists the chosen ones too as `keepOpen` check items, ticked; the menu stays open (neo's checkable command, `src/menu/List.mjs:158`, GO's check box icon); `applyChecked()` (:467, GOUI patchValue) applies the ticks the user changed when the menu closes (also when closed by code), values not in the menu stay. Set in calendar `www/go/modules/community/calendar/views/neo/view/field/CategoryField.mjs` and tasks `www/go/modules/community/tasks/views/neo/form/TaskCategoryChips.mjs`. Tests `www/views/neo/tests/chipsMultiSelect.test.mjs`, `www/go/modules/community/tasks/views/neo/e2e/taskCategoryMultiSelect.spec.mjs`; card 20261217-111936.
- REPLACED: event `autocomplete` {input} + a module-supplied list/store — GOUI `goui:component/form/AutocompleteChips.ts:16`, `:275` → neo `entity` / `jmapFilter` / `query()` (`src/form/Chips.mjs:48-89`, `:286`).
- HERE: ▾ button (`src/form/Chips.mjs:315-322`), ArrowDown opens (`:333-341`), `pickerRecordToValue` (`:94`), `valueToKey` = `valueKey()` (`:431`).
Card: `20261217-111936-neo-core-autocompletechips-multi-select`

### goui:component/form/AutocompleteField.ts — AutocompleteField → src/form/AutocompleteField.mjs
- REPLACED: event `autocomplete` + `list` — GOUI `goui:component/form/AutocompleteField.ts:26`, `:75` → neo `entity` / `fetch` (`src/form/AutocompleteField.mjs:57`, `:91`); `valueToTextField` → `valueToText` (`:102`); `freeInput` → `forceSelection: false` (`:111`).

### goui:component/form/ChipsField.ts — ChipsField → src/form/ChipsField.mjs
- FIXED (was GAP): keyboard chip selection: ArrowLeft/ArrowRight select a chip, Delete/Backspace removes the selected chip — GOUI `goui:component/form/ChipsField.ts:146-180` → neo `src/form/ChipsField.mjs:374` (`onKeyDown()`, `selectChip()` :363): in the empty input ArrowLeft selects the last chip and then the one before, ArrowRight the next and past the last back to the input, Delete/Backspace remove the selected chip and select the next one (GOUI); with no chip selected Backspace still removes the last chip at once (neo's existing behaviour, GOUI selects it first); any other key ends the selection (Chips' ArrowDown that opens the menu too, `src/form/Chips.mjs`), a value change drops it; a `role="status"` region in the box announces the selected chip to a screen reader (the focus stays in the input). The selected chip has `go-chip-selected` (`resources/scss/src/apps/go/form/ChipsField.scss`: selected background, an outline for coloured chips). Subclasses (Chips, CreateLinkField, RecipientCombo, AutocompleteChips) inherit it. Tests `www/views/neo/tests/formGouiDetails.test.mjs`, e2e `www/views/neo/e2e/formGouiDetails.spec.mjs`; card 20261217-111936-neo-core-form-details-from-goui-chips-ke.
Card: `20261217-111936-neo-core-form-details-from-goui-chips-ke`

### goui:component/form/ComboBox.ts — ComboBox → src/form/ComboBox.mjs
- GAP: `selectFirst` (on render, without a value, load one record with the combo filter and take it as the value and reset value) — GOUI `goui:component/form/ComboBox.ts:91-113`; neo: nothing (looked in `src/form/ComboBox.mjs:104-217`); used by: bookmarks `www/go/modules/community/bookmarks/views/goui/script/BookmarksDialog.ts:90`, passed through by core `groupoffice-core/script/components/PrincipalCombo.ts:29`, `GroupCombo.ts:26`. Existing card `20261217-110825-neo-core-combobox-selectfirst-and-before`.
- REPLACED: `filter` → `jmapFilter` (`src/form/ComboBox.mjs:130`), `storeConfig.sort` → `jmapSort` (`:135`), `renderer` → `displayRenderer` (`:200`), scroll paging → `pageSize` + scroll load (`:160`, `:864`).

### goui:component/form/ContainerField.ts — ContainerField → src/form/FormContainer.mjs
- FIXED: `keepUnknownValues` (default true: the value keeps the properties of the set object that no child field has) — GOUI `goui:component/form/ContainerField.ts:55`, `:225` → neo `src/form/FormContainer.mjs:42` (`keepUnknownValues`), `applyValue()` :180 keeps a deep copy of the set object (`setValueObject`), `getSubmitValue()` :139 starts from it and writes the child fields over it by path, so a dotted child (`geo.lat`) keeps its unknown siblings (`geo.lng`); a new value or `reset(null)` forgets it. The tasks alert rows dropped their HiddenFields for id/action/acknowledged/offset/relativeTo (`tasks/views/neo/view/TaskDialog.mjs:186`), so `relatedTo` is kept now as well. Not needed: `false` for several containerfields with one name (GOUI custom fields `FormFieldset.ts:25`, `DetailFieldset.ts:24`): neo has no same-name containers (dotted names, next line), neo custom fields use no FormContainer. Tests `www/views/neo/tests/formContainerKeepUnknown.test.mjs`, `www/go/modules/community/tasks/views/neo/e2e/alertsKeepProperties.spec.mjs` (fails without the fix: the alerts come back with new ids); card 20261217-111936.
- REPLACED: several containerfields with the same name merge their values — GOUI `goui:component/form/ContainerField.ts:216-218` → neo dotted child names (`src/form/FormContainer.mjs:6-17`).
Card: `20261217-111936-neo-core-formcontainer-keeps-unknown-val`

### goui:component/form/DataSourceForm.ts — DataSourceForm → src/form/EntityPanel.mjs
- REPLACED: `beforesave` veto by returning false — GOUI `goui:component/form/DataSourceForm.ts:111` → neo `event.cancel` (`src/form/EntityPanel.mjs:349-353`).
- REPLACED: default `Window.error()` on load/save errors — GOUI `goui:component/form/DataSourceForm.ts:142`, `:226` → GO.form.Dialog `showError()` from `loaderror` / `saveerror` (`src/form/Dialog.mjs:202-203`).
- HERE, partly: Entity/set with ifInState — GOUI `goui:data/AbstractDataSource.ts:921` always sends the state; neo `src/jmap/Client.mjs:774-801` adds it automatically only for watched types with a known state (data layer: card 20261217-105128).
- NOT NEEDED: `patchMode` — GOUI `goui:component/form/DataSourceForm.ts:81`; no GO 26 module or core user (grep).

### goui:component/form/DisplayField.ts — DisplayField → src/form/DisplayField.mjs
- FIXED (was GAP): a display field with `renderer(value, field)` (string, Component or Promise with "Loading..." meanwhile), `htmlEncode`/`escapeValue: false`, `hideWhenEmpty`, `tagName`, and the `displaydatefield()` / `displaycheckboxfield()` variants — GOUI `goui:component/form/DisplayField.ts:31`, `:50-65`, `:83-125`, `:164-187`; neo: neo.mjs Display is a read-only Text field without a renderer (looked in `neo.mjs:form/field/Display.mjs:14-35`), GO.detail.PropertyList covers detail views only (`src/detail/PropertyList.mjs`); used by: maildomains `DnsSettingsPanel.ts:75,154,184,212` (neo hand-rolls `statusIcon`, `maildomains/views/neo/view/DnsSettingsPanel.mjs:180`), davclient `AccountWindow.ts:34` (neo `davclient/views/neo/view/AccountDialog.mjs:51` component), core `customfields/Types.ts` (16 uses; neo `src/customfields/DetailFieldsets.mjs`).
- FIXED: `GO.form.DisplayField` — neo `src/form/DisplayField.mjs` (a `GO.form.Field` without input box, SCSS `resources/scss/src/apps/go/form/DisplayField.scss`): `renderer(value, field)` returning a string, a vdom Object/Array (the neo form of GOUI's Component) or a Promise of those with "Loading..." meanwhile (a Promise overtaken by a newer value is dropped), `htmlEncode` (default true; `escapeValue` is GOUI's deprecated alias, not ported), `hideWhenEmpty` (default true), `tagName` (not 'label': only that tag with the value), `displayDateField({withTime})` and `displayCheckboxField()`; tests `tests/displayField.test.mjs`.
- FIXED: ports switched to it — maildomains DNS/DKIM status icons (`maildomains/views/neo/view/DnsSettingsPanel.mjs`, references `<name>Status` and the DKIM row), davclient `lastError` (`davclient/views/neo/view/AccountDialog.mjs:53`); both unnamed, so the form does not submit them.
- REPLACED: core `customfields/Types.ts` detail display fields — neo `src/customfields/types.mjs` `detailHtml(field, value)` per type, listed by `src/customfields/DetailFieldsets.mjs:124-125` (detail views are a label/value list, not a form).
- NOT NEEDED: GOUI `icon` on `displaydatefield()` ("today") — GO.form.Field has no leading icon (text fields have `icon()`, see Field.ts); the core detail views drop it too (`customfields/Types.ts:151` passes `icon: undefined`).
Card: `20261217-111936-neo-core-core-display-field-renderer-htm`

### goui:component/form/Field.ts — Field → src/form/Field.mjs / neo.mjs:form/field/Text.mjs
- FIXED (was GAP): leading `icon` in a field — GOUI `goui:component/form/Field.ts:559-572` → neo `GO.form.IconTrigger` and `icon(name)` in `src/form/AffixTrigger.mjs:143`, `:191`: a decorative (aria-hidden) Material icon in neo's start trigger slot, as `prefix()`, for any neo text field: `triggers: [icon('search')]`; an empty inline-label field moves its label (the placeholder) after the icon (`resources/scss/src/apps/go/form/AffixTrigger.scss`). Used where GOUI has it: the link search `src/links/CreateLinkWindow.mjs:139` ("search", GOUI SelectSearchPanel) and maildomains `maildomains/views/neo/view/MailboxDialog.mjs:149` ("alternate_email"). GO.form.Field (composite fields) gets none: no GOUI user of `icon` on such a field. Tests `www/views/neo/tests/formGouiDetails.test.mjs`, e2e `www/views/neo/e2e/formGouiDetails.spec.mjs`; card 20261217-111936-neo-core-form-details-from-goui-chips-ke.
- REPLACED: `buttons` → neo.mjs triggers (`src/form/textTriggers.mjs`); `prefix`/`suffix` (`goui:component/form/Field.ts:471`, `:912`) → `GO.form.AffixTrigger` (`src/form/AffixTrigger.mjs`); `hint` → GO.form.Field `hint` (`src/form/Field.mjs:30`) / neo.mjs `subLabelText`.
Card: `20261217-111936-neo-core-form-details-from-goui-chips-ke`

### goui:component/form/Form.ts — Form → neo.mjs:form/Container.mjs + src/form/Dialog.mjs
- FIXED (was GAP): Ctrl/⌘+Enter submits the form from any field (text area, HTML field) — GOUI `goui:component/form/Form.ts:121-130` → neo `src/form/submitOnEnter.mjs:45` (`isSubmitEnter()`): Ctrl/Cmd+Enter (not with Shift/Alt, not an IME Enter) submits from any field of a GO.form.Dialog, a text area too, not from a button (Cancel) or link; a component that binds Enter itself keeps it (picker, the mail composer's own Ctrl+Enter send), ChipsField releases Ctrl+Enter (`ownsEnterKey(data)`, `src/form/ChipsField.mjs:354`; its `flush()` turns typed text into a chip before the save). The HTML editor runs in the main thread and reports Ctrl+Enter as `ctrlenter`: `src/form/HtmlEditor.mjs:804` (`onHtmlCtrlEnter()`) now also saves the dialog it is in (`up({isFormDialog: true})`, `src/form/Dialog.mjs:63`), so notes' own listener is gone (`notes/views/neo/view/NoteDialog.mjs`). The Markdown field inherits the HTML editor's `ownsEnterKey()` but sends no `ctrlenter`: it releases Ctrl/Cmd+Enter to the form (`src/form/MarkdownField.mjs` `ownsEnterKey(data)`). Tests `www/views/neo/tests/formGouiDetails.test.mjs`, e2e `www/views/neo/e2e/formGouiDetails.spec.mjs`; card 20261217-111936-neo-core-form-details-from-goui-chips-ke.
- REPLACED: invalid form → `Notifier.error()` toast — GOUI `goui:component/form/Form.ts:219`, `:225-227` → message in the dialog (`src/form/Dialog.mjs:941`).
Card: `20261217-111936-neo-core-form-details-from-goui-chips-ke`

### goui:component/form/HtmlField.ts — HtmlField → src/form/HtmlEditor.mjs
- FIXED (card `20261217-111936-neo-core-htmleditor-default-toolbar-and`): DEFAULT_TOOLBAR now has GOUI's order with style, code, justify and sourceEdit, plus neo's font size and table (`src/form/HtmlEditor.mjs` DEFAULT_TOOLBAR); image stays tied to `imageUpload` (inserted after createLink; GOUI has it before); test `tests/htmlEditorToolbar.test.mjs`, e2e `notes/views/neo/e2e/notesEditorToolbar.spec.mjs`. Was: default toolbar: GOUI has style menu, code, justifyLeft/Center/Right, image, source edit — GOUI `goui:component/form/HtmlField.ts:169-188`; neo DEFAULT_TOOLBAR lacks style, code, justify and source edit (looked in `src/form/HtmlEditor.mjs:45-51`; style/code/justify exist as commands, `:54`, `:72-75`); used by: notes `NoteDialog.ts:166` (neo `notes/views/neo/view/NoteDialog.mjs:183` sets no toolbar) (user-visible).
- FIXED (same card): `sourceEdit` command — `onSourceEditClick()` in `src/form/HtmlEditor.mjs` opens `GO.view.TextPrompt` (multiline, new `textHeight`) with `flush()`ed HTML, Ok sets the value and fires userChange (GOUI SourceEditWindow); the addon leaves the click to the worker (`src/main/addon/HtmlEditor.mjs` onToolbarClick). Was: source edit (HTML source view) — GOUI `goui:component/form/HtmlField.ts:399`; neo: no `sourceEdit` command (grep in `src/form/HtmlEditor.mjs`, `src/main/addon/HtmlEditor.mjs`); used by: GOUI default toolbar of notes/tasks/core custom field Html (`customfields/Types.ts:443`).
- REPLACED: `getToolbar().items.insert()` — comments `CommentEditor.ts:65`, `:159`, `:171` → neo `toolbar` config (`src/comments/CommentEditor.mjs:79`); `insertimage` → `imageUpload` (`src/form/HtmlEditor.mjs:128`); `attachfile` → `attachInputId` (`:157`); HtmlFieldMentionPlugin → `src/form/HtmlEditorMentionPlugin.mjs`.
- Note: tasks GOUI `TaskDialog.ts:117` uses htmlfield for the description, the neo port a TextArea (`tasks/views/neo/view/TaskDialog.mjs:160`) — module decision, not a core gap.
Card: `20261217-111936-neo-core-htmleditor-default-toolbar-and`

### goui:component/form/RadioField.ts — RadioField → src/form/RadioGroup.mjs
- FIXED (was GAP): `type` "button" (segmented toggle buttons) — GOUI `goui:component/form/RadioField.ts:56` → neo `src/form/RadioGroup.mjs:65` (`type: 'box' | 'button'`; 'button' puts the shared `.go-segments` frame on the options, `:91`, and `resources/scss/src/apps/go/form/RadioGroup.scss` hides the radio circles and gives the checked option the pressed background); used now by calendar `calendar/views/neo/view/EventDialog.mjs:200` (freeBusyStatus Busy / Free, was a SelectField; GOUI `EventWindow.ts:365`). Tests `www/views/neo/tests/formGouiDetails.test.mjs`, e2e `www/views/neo/e2e/formGouiDetails.spec.mjs`; card 20261217-111936-neo-core-form-details-from-goui-chips-ke.
- REPLACED: `type` "list" — GOUI calendar `CalendarView.ts:51` (participation status in the event menu) → menu items with a radio icon, `calendar/views/neo/view/CalendarView.mjs:814`; no other GOUI user.
- REPLACED: core `permissions/SharePanel.ts:208` (type "button" as a toolbar filter, not a form value) → `.go-segments` buttons, `src/permissions/SharePanel.mjs:167`.
Card: `20261217-111936-neo-core-form-details-from-goui-chips-ke`

### goui:component/form/SelectField.ts — SelectField → src/form/SelectField.mjs
- REPLACED: `store` + `valueField` + `textRenderer` — GOUI `goui:component/form/SelectField.ts:37`, `:46`, `:127` → module combos on GO.form.ComboBox (e.g. `calendar/views/neo/form/WritableCalendarCombo.mjs` for calendar `EventWindow.ts:208`).

### goui:component/form/TimeField.ts — TimeField → src/form/TimeField.mjs
- REPLACED: tasks `ContinueTaskDialog.ts:51` timefield → `DateTimeField` (`tasks/views/neo/view/ContinueTaskDialog.mjs:41`); the GOUI time menu (`goui:component/form/TimeField.ts:28`), `step`, `twelveHour` have no other GO 26 user.

### goui:component/picker/DatePicker.ts — DatePicker → src/component/DatePicker.mjs
- DONE: month and year lists — GOUI `goui:component/picker/DatePicker.ts:70-78,86-109` → neo `src/component/DatePicker.mjs:98` onNavClick (the month name and the year open or close their list, ‹ › and `setValue` close it; the years scroll to the shown one), `:132` onListClick (a month or year shows that month, picks no day), `:118` centerYear (scrolls only the list, not the sidebar), `:297` renderList (buttons, so Tab and Enter pick; 12 months; 150 years from 100 before this year as GOUI (-100..+49), the shown one selected, the current one outlined). The title no longer jumps to today (GOUI has no such title; the calendar has its own Today button). Tests `www/views/neo/tests/datePicker.test.mjs`, `www/views/neo/e2e/datePickerLists.spec.mjs`; card 20261217-111936. Tasks `ContinueTaskDialog.ts:42` is no user: its neo port uses a date field (`tasks/views/neo/view/ContinueTaskDialog.mjs`).
- DONE: week numbers column (`showWeekNbs`, default true) — GOUI `goui:component/picker/DatePicker.ts:35,63,200-232` → neo `src/component/DatePicker.mjs:38` config, `:246` an ISO week number cell in front of each week (`weekOfYear()` of the row's 4th day, right for a Monday and a Sunday first weekday), `:271` cls `go-datepicker-weeknbs` widens the picker; the calendar side picker turns it off as GOUI does (`calendar/views/neo/view/Main.mjs:160`). Same tests; card 20261217-111936.
- REPLACED: event `select-range` → `selectRange` (`src/component/DatePicker.mjs:154`); `picker.value` (calendar `Main.ts:479`) → `start`/`end` members.
Card: `20261217-111936-neo-core-datepicker-month-year-lists-and`

### goui:component/table/RowSelect.ts — RowSelect → src/grid/RowSelectionModel.mjs
- GAP: ctrl/⌘+A selects all rows — GOUI `goui:component/table/RowSelect.ts:426-431`; neo: nothing (looked in `src/grid/RowSelectionModel.mjs`, `src/grid/GridPanel.mjs:2230` key handling); used by: every multiSelect GOUI table (32 `rowSelectionConfig` uses); user-visible. Already in card 20261217-110824 (`docs/neo-core-member-diff.md:756`).
- DONE (was GAP): shift+ArrowUp/Down extends or shrinks the selection — GOUI `goui:component/table/RowSelect.ts:453-463`; neo: arrows move a single selection (looked in `src/grid/RowSelectionModel.mjs:98-127` onNavKeyRow); used by: multiSelect tables, e.g. notes `NoteGrid`, tasks `TaskGrid`, calendar `CalendarList.ts:63`; user-visible. Fixed: `src/grid/RowSelectionModel.mjs` `onKeyDownDown/Up()` → `onNavKeyRow(step, shift)`: shift + arrow selects the range from the anchor (the row clicked or moved to last) to a moving `cursorId`, so it grows and shrinks; no wrap at the first/last row (as ExtJS `selectRange()`; GOUI keeps ctrl-clicked rows outside the range, neo replaces them like shift + click). Tests: `tests/gridSelectionGaps.test.mjs`, `e2e/gridSelectionGaps.spec.mjs`.
- REPLACED: `rowselect` / `rowdeselect` / `beforerowselect` events (maildomains `MainPanel.ts:49`) → `selectionChange` with `record` (`src/grid/RowSelectionModel.mjs:85-95`); `clickToAdd` (core SelectSearchPanel, LinkBrowser, EntityTypeTable) → `GO.grid.CheckboxSelectionModel` (`src/grid/CheckboxSelectionModel.mjs:23-29`).
Card: `20261217-111936-neo-core-grid-shift-arrow-range-row-chec`

### goui:component/table/Table.ts — Table → src/grid/GridPanel.mjs
- DONE (was GAP): freeze columns at runtime: a right click on a header offers "Freeze up to here" / "Unfreeze columns", frozen columns stick on horizontal scroll and `frozenColumn` is kept in the state (on by default, `freezeColumns = true`, not with `fit`) — GOUI `goui:component/table/Table.ts:274-279,833-841,1170-1215,390`; neo: the header context menu has sort and group only (looked in `src/grid/GridPanel.mjs:2429-2470`; `:79` "columns locked at runtime" not supported); used by: every GOUI table with headers and without `fit`, e.g. notes `NoteGrid.ts`, tasks `TaskGrid.ts`, history `LogEntryGrid.ts`, maildomains `MailboxTable.ts`; user-visible. Fixed: `src/grid/GridPanel.mjs` `freezeColumns` (default true) / `frozenColumn` configs, `freezeUpTo(key)`; the right-click header menu (`showHeaderMenu()`) adds "Freeze up to here" / "Unfreeze columns" (not with `forceFit`, not on a column locked by its config, disabled on the last center column); `visibleColumns()` gives the columns up to the frozen one (a header group whole, `frozenEnd()`) `locked: 'start'` with a fixed width, neo then creates the locked start body (`View.updateBodies()`, hooked by `hookBodies()` for group bands, so the old "columns locked at runtime" note is gone). A center column always stays; as GOUI, columns wider than 75% of the grid are refused with "The frozen columns are too wide for the available space". State: `frozenColumn` saved (null overrides a configured one, as GOUI), restored, reset by `switchState()`. As GOUI, a flex column keeps the width it had when frozen (saved as a dragged width) and sizes as configured again once unfrozen (`autoWidth: true` in the state); the 75% check counts end-locked columns too; a drag across the boundary keeps the last column shown frozen as `frozenColumn` (`syncColumnOrder()`); encrypted custom field cells copy on click also in the new start body (`applyColumns()`). Tests: `tests/gridFreezeColumns.test.mjs`, `e2e/gridFreezeColumns.spec.mjs` (notes, neotest).
- REPLACED: `getVisibleColumnButton()` / `getVisibleColumnMenu()` (notes `Main.ts:242`, history `Main.ts:168`, maildomains `DomainDetail.ts:246,338`) → `showColumnMenu(targetId)` from the module's button (`src/grid/GridPanel.mjs:46-58`).
Card: `20261217-111936-neo-core-freeze-grid-columns-from-the-he`

### goui:component/table/TableColumns.ts — column types → src/grid/Column.mjs, DateColumn.mjs, CheckColumn.mjs
- DONE (was GAP): right click on a row's selection check box opens "Select all" / "Select none" / "Deselect others" — GOUI `goui:component/table/TableColumns.ts:411-419`; neo: nothing (looked in `src/grid/CheckColumn.mjs:214-279` cellRenderer/onCellClick, no contextmenu); used by: `checkboxselectcolumn()` in notes `Main.ts:87`, tasks `Main.ts:186,276`, calendar `CalendarList.ts:71`, `CategoryList.ts:50`, core `RecipientPicker.ts:230,254`; user-visible. Fixed: `src/grid/CheckColumn.mjs` `bindSelectionMenu()` / `onSelectionMenu()` on a `selection: true` column (cells get `go-check-selection-cell`; `GridPanel.onRowMenuEvent()` skips them). The neo ports of notes, tasks and calendar have no check box column (they use the row selection), so today only grids with `selection: true` (dev demo CellEditing) show it. Tests: `tests/gridSelectionGaps.test.mjs`, `e2e/gridSelectionGaps.spec.mjs`.
- DONE (was GAP): `datecolumn` shows a smart date (`Format.smartDateTime(dt, false)`) with the full date-time as title, and "-" for an empty value (also `datetimecolumn`) — GOUI `goui:component/table/TableColumns.ts:211-217,230-237`; neo `dateOnly` shows the plain user date and '' when empty (looked in `src/grid/DateColumn.mjs:47-62`); used by: tasks `TaskGrid.ts:124,135,204,212`, maildomains `DomainTable.ts:157,174`, apikeys `KeyGrid.ts:50`, core custom fields `Types.ts:143`; user-visible, cosmetic. smartDateTime(dt, false) prints "Today" / "Yesterday" / "Tomorrow" without a time (GOUI `Format.ts:154-160`, neo `src/Format.mjs:243-245`). Fixed: `src/grid/DateColumn.mjs` `smartDate: true` (smart date without the time, full date (-time) as title, 128 wide; a `dateOnly` value as a floating day) and `emptyText` (GOUI ports: `'-'`). The neo ports listed use their own renderers (tasks `TaskGrid.mjs:17`, maildomains `util.mjs`), not `datecolumn`; switching them is the module's call. Tests: `tests/gridSelectionGaps.test.mjs`, `e2e/gridSelectionGaps.spec.mjs` (dev demo Format, column smartDate).
- REPLACED: `menucolumn()` → `GridPanel.rowMenuColumn()` / row ⋮ (`src/grid/GridPanel.mjs:2888`); `boolcolumn` → `ColumnRenderers.check`; `moneycolumn` → `valutacolumn`; `checkboxcolumn` `change` → CheckColumn `afterEdit` (`src/grid/CheckColumn.mjs:1-20`).
Card: `20261217-111936-neo-core-grid-shift-arrow-range-row-chec`

### goui:component/menu/Menu.ts — Menu → src/menu/List.mjs
- REPLACED: `beforeshow` to change items before showing (calendar `CalendarView.ts:174`) → neo builds the items on each `List.showAt()`; `findAncestorByType(Menu)` for a scroll loader (calendar `ParticipantField.ts:186`) → module-specific in neo.

### goui:component/Button.ts — Button → src/button/Button.mjs
- HERE: double-click guard — neo `src/button/Button.mjs:65` `isRepeatClick(data)` is true for a click whose `detail` > 1 (0 = keyboard/scripted, undefined = held repeat step) unless `allowFastClick` (:39); `callHandler()` (:74) then runs no handler and `onClick()` (:100) does not flip an `enableToggle` button. Subclasses that act in their own `onClick()` check it too: `src/button/CollapseButton.mjs:74`, `src/links/AddLinkButton.mjs:99` (`SearchButton` and `BottomNavigationBarItem` act idempotently). Calendar Previous/Next set `allowFastClick` (`calendar/views/neo/view/Main.mjs:365`, :377). Checked before the fix: a double click on Notes "+" opened two note dialogs (`www/views/neo/e2e/buttonClicks.spec.mjs`).
- HERE: hover-switch of toolbar menus — neo `src/button/Button.mjs:82` `onMenuMouseEnter()` (mouseenter listener): with a sibling's `menu` open in the same parent, focuses this button (so the closing menu hands no focus back to its own button and Escape returns here), closes the sibling's menu and opens this one. Covers buttons with a `menu` config only; buttons that open a menu from their handler with `MenuList.showAt()` (Notes/Address book ⋮) do not take part. Submenus inside a menu already open on hover (`neo.mjs:menu/List.mjs:222`). Known limit: a sibling menu that is still loading (lazy menu, pending `beforeShowMenu`) when the pointer moves on opens late.
- was GAP: double-click guard: a double click runs the handler once (`ev.detail < 2`) unless `allowFastClick` — GOUI `goui:component/Button.ts:188`; neo: nothing, every click calls the handler (looked in `src/button/Button.mjs:55` `onClick()` and `neo.mjs:button/Base.mjs:807`, which only swallows the release click of a held repeat); used by: every GOUI module button (user-visible: a double-clicked Delete/Save fires twice where the action has no own guard; `GO.form.Dialog` has one, `src/form/Dialog.mjs:174`). `allowFastClick` users: calendar Main.ts:283, :291.
- was GAP: hover-switch of toolbar menus: with one menu open, moving the pointer over a sibling toolbar/menu button opens its menu — GOUI `goui:component/Button.ts:199` (`onMenuMouseEnter`); neo: nothing (looked in `src/button/Button.mjs`, `src/menu/List.mjs`); used by: user-visible in any toolbar with two menu buttons.
- REPLACED: `route` → `neo.mjs:button/Base.mjs:176` `route_`; `beforeshowmenu` → `beforeShowMenu()` hook `src/button/Button.mjs:65`.
Card: `20261217-111937-neo-core-button-double-click-guard-and-h`

### goui:component/CollapseButton.ts — CollapseButton → src/button/CollapseButton.mjs
- HERE: stand-alone collapse button — neo `src/button/CollapseButton.mjs:15` (`target` component or function, toggles its `hidden`, `stateId` saved and restored, `setCollapsed()` :80); calendar's category list uses it (`calendar/views/neo/view/Main.mjs:262`); comments and history are detail cards with their own collapse and stateId (`src/detail/Card.mjs:36-42`). Test `tests/coreDateIntervalPatch.test.mjs`.
- was GAP: a collapse button for any target component (function target, toggles `hidden`, saves the target state) — GOUI `goui:component/CollapseButton.ts:12-45`; neo: only the detail card's own collapse (`src/detail/Card.mjs:36-42`), no stand-alone button; used by: calendar Main.ts:179 (category list; neo calendar builds its own, `calendar/views/neo/view/Main.mjs:263`), comments CommentsPanel.ts:133 (stateId "comments-collapser"), history HistoryDetailPanel.ts:29.
Card: `20261217-111937-neo-core-lift-calendar-s-local-date-patc`

### goui:component/Window.ts — Window → src/Window.mjs
- REPLACED: `beforeclose` {byUser} veto event — GOUI `goui:component/Window.ts:541`; neo has no such event (`src/Window.mjs:263` `close()`, `neo.mjs:dialog/Base.mjs:714` fires only `close`); subclasses override `close()`: `src/form/Dialog.mjs:1034` (discard prompt, GOUI core FormWindow.ts:156), syncfusion `views/neo/view/EditorWindow.mjs:363` (GOUI EditorWindow.ts:82).
- REPLACED: `Window.alert/confirm/prompt` → `ConfirmDialog.alert/ask` (`src/view/ConfirmDialog.mjs:151/:140`), `TextPrompt`; `Window.error` (45 calls) → `notifyError()` toast (`src/Notify.mjs:24`) instead of a modal alert.

### goui:data/AbstractDataSource.ts — AbstractDataSource → src/jmap/Client.mjs
- GAP: entity cache with IndexedDB persistence and `getState()` (a `single()`/`get()` of a loaded entity needs no request) — GOUI `goui:data/AbstractDataSource.ts:307`, `:321`, `:391`; neo: nothing, `Client.get()` always calls Foo/get (`src/jmap/Client.mjs:299`); used by: GO 26 core and every module `single()` (34 calls) (data layer: card 20261217-105128).
- GAP: `setParams` (extra Foo/set arguments) — GOUI `goui:data/AbstractDataSource.ts:316`; neo: `Client.set()` passes only create/update/destroy/ifInState (`src/jmap/Client.mjs:309`); used by: calendar CalendarItem.ts:512 (`sendSchedulingMessages`), davclient SystemSettings.ts:108 (`keepData`); neo modules work around with `client.call` (calendar neo CalendarItem.mjs:769, davclient neo AccountsPanel.mjs:93) (data layer: card 20261217-105128).
- GAP: `merge(ids)` (Foo/merge) — GOUI `goui:data/AbstractDataSource.ts:1103`; neo: nothing in `src/jmap/Client.mjs`; used by: tasks Main.ts:470 (neo tasks Main.mjs:992 calls `client.call('Task/merge')`) (data layer: card 20261217-105128).
- GAP: `updateFromServer()` with Foo/changes sinceState and a `change` event carrying the changed/destroyed ids — GOUI `goui:data/AbstractDataSource.ts:820`, `:886`; neo: no Foo/changes call, `checkState()` reads the state with Foo/get ids [] and stores reload (`src/jmap/Client.mjs:715`); used by: GO 26 core (3 calls), `change` listeners in modules (data layer: card 20261217-105128).
- REPLACED: `confirmDestroy(ids)` (35 calls) → `confirmDelete()` / `destroyEntities()` (`src/data/destroyEntities.mjs:41/:76`).

### goui:util/DateInterval.ts — DateInterval → src/DateUtil.mjs
- HERE: ISO 8601 durations in core — neo `src/DateUtil.mjs:402` `parseDuration()`, `:426` `addDuration()`, `:453` `diffDuration()` (moved from calendar, which re-exports them, `calendar/views/neo/util/date.mjs:13`); the readable text stays calendar's `durationText()` (`util/date.mjs:164`, alert texts of its own). Test `tests/coreDateIntervalPatch.test.mjs`.
- was GAP: ISO 8601 duration class in core (parse, add to a date, diff of two dates, format) — GOUI `goui:util/DateInterval.ts:73`, `:165`, `:185`; neo: nothing in `src/DateUtil.mjs`, module-local `parseDuration()`/`addDuration()`/`diffDuration()` (`calendar/views/neo/util/date.mjs:209-291`); used by: calendar EventWindow.ts:99, CalendarItem.ts:159, WeekView.ts:105, AlertField.ts:103, tasks TaskDialog.ts:190.
Card: `20261217-111937-neo-core-lift-calendar-s-local-date-patc`

### goui:util/DateTime.ts — DateTime → src/DateUtil.mjs
- HERE: JMAP date / local date-time parsing — neo `src/DateUtil.mjs:176` `parseDate()` (moved from calendar). NOT NEEDED: a parser for any PHP format: the GOUI calls listed below parse JMAP "Y-m-d" / "Y-m-dTH:i:s" values, which `parseDate()` reads, except WeekView.ts:326 (compact "Ymd" keys of its own day columns; neo WeekView keys its columns by "Y-m-d", `calendar/views/neo/view/WeekView.mjs:226`); user-format texts are read by `userDateToYmd()` (`:338`) and `userTimeToHi()` (`:368`).
- HERE: `diff()` / `add(DateInterval)` — neo `src/DateUtil.mjs:453` `diffDuration()`, `:426` `addDuration()`, `:393` `diffDays()`.
- HERE: `dayNames` / `monthNames` — neo `src/Format.mjs:810` `dayNames(short, firstWeekday)` (default the user's first weekday), `:802` `monthName()`; calendar MonthView/YearView use them. Core RecurrenceField keeps its lookup by JMAP day key (`src/form/RecurrenceField.mjs:24`), which needs no week order. Test `tests/coreDateIntervalPatch.test.mjs`.
- was GAP: `createFromFormat(str, format)` for any PHP-style format — GOUI `goui:util/DateTime.ts:1087`; neo: only `parseYmd()` (`src/DateUtil.mjs:153`) and `userDateToYmd()` (`:318`), calendar `parseDate()` module-local (`calendar/views/neo/util/date.mjs:33`); used by: calendar EventWindow.ts:128, Main.ts:807, WeekView.ts:326, CalendarItem.ts:145, AvailabilityWindow.ts:197.
- was GAP: `diff()` / `add(DateInterval)` — GOUI `goui:util/DateTime.ts:598`, `:868`; neo: nothing in `src/DateUtil.mjs` (calendar `util/date.mjs:233/:260`); used by: calendar EventWindow.ts:129, CalendarView.ts:114.
- was GAP: static `dayNames` / `monthNames` in the user's language and first weekday (`staticInit`) — GOUI `goui:util/DateTime.ts:383-397`; neo: `DAY_KEYS` only (`src/DateUtil.mjs:309`), calendar `dayNames()`/`monthName()` module-local (`calendar/views/neo/util/date.mjs:189/:199`); used by: calendar MonthView.ts:114, YearView.ts:55, core RecurrenceField.ts:104.
Card: `20261217-111937-neo-core-lift-calendar-s-local-date-patc`

### goui:util/ObjectUtil.ts — ObjectUtil → src/util/Object.mjs
- HERE: `patch()` — neo `src/util/Object.mjs:89` `applyPatch()` (JSON pointer keys with `~1`/`~0` decoding, null removes, no prototype keys; moved from calendar CalendarItem.mjs, which imports it and encodes the participant keys it writes). Test `tests/coreDateIntervalPatch.test.mjs`.
- was GAP: `patch(doc, patch)` with JSON pointer keys (RFC 6901, JMAP patch objects) — GOUI `goui:util/ObjectUtil.ts:132`; neo: `applyPath()` takes dot paths only (`src/util/Object.mjs:29`), calendar has a module-local `applyPatch()` (`calendar/views/neo/CalendarItem.mjs:53`); used by: calendar CalendarItem.ts:138 (recurrence overrides).
Card: `20261217-111937-neo-core-lift-calendar-s-local-date-patc`

### core:components/DetailPanel.ts — DetailPanel → src/detail/Panel.mjs
- HERE: an entity destroyed elsewhere (push `destroyed`) empties the panel (`reset()`) and trims the id from the route — GOUI `core:components/DetailPanel.ts:61-68` → neo `src/detail/Panel.mjs:438-440`, `:461`, `:478-491` (load() of the shown record — the push reload, or ModulePanel fetchIntoDetail() after a grid reload without the selected row — finds it gone: leaveGoneRecord() runs the ModulePanel's leaveDeletedRecords(), `src/modules/ModulePanel.mjs:488`: the detail empties, the hash goes back to the module root; outside a ModulePanel, or when it declines, the detail empties; a deep link that never showed keeps "Not found"). Card `20261217-111937-neo-core-detail-of-an-entity-deleted-els`.
- REPLACED: events `load` / `reset` — GOUI `core:components/DetailPanel.ts:24`, `:31`, fired `:178`, `:198` → neo `renderRecord(record)` hook (`src/detail/Panel.mjs:623`, called with null when emptied, `:596`); used by notes NoteDetail.ts:91, tasks TaskDetail.ts:178, maildomains DomainDetail.ts:189/:201, comments CommentsPanel.ts:198.
- REPLACED: `addCustomFields/addLinks/addFiles/addComments/addHistory` (ExtJS go.detail.Panel inside an ExtJSWrapper) — GOUI `core:components/DetailPanel.ts:105-122` → neo `cards` config (`src/detail/Panel.mjs:28-36`, `:98`).
- REPLACED: scroller items' `onLoad(entity, panel)` — GOUI `core:components/DetailPanel.ts:180-184` → neo cards get the record from showRecord() (`src/detail/Panel.mjs:564-596`).
- HERE: active item for AI assistants — neo `src/detail/Panel.mjs:531-540` (User/setActiveItem).
Card: `20261217-111937-neo-core-detail-of-an-entity-deleted-els`

### core:components/FormWindow.ts — FormWindow → src/form/Dialog.mjs
- NOT A GAP (neo design decision, `src/Window.mjs:160`; judged GAP by the batch): collapse tool (`collapsible = true`) — GOUI `core:components/FormWindow.ts:87`; neo: nothing (looked in `src/Window.mjs:160`, header tools popout/maximize/close only `:183`); used by: user-visible (every GOUI FormWindow: notes NoteDialog, tasks TaskDialog, calendar EventWindow, ...).
- REPLACED: event `ready {currentId}` — GOUI `core:components/FormWindow.ts:41`, `:190`, `:230` → neo `formReady {currentId}` (`src/form/Dialog.mjs:54`, `:578`).
- REPLACED: event `addlink {entityName, entityId}` — GOUI `core:components/FormWindow.ts:294` → neo `addlink {entity, entityId}` (`src/form/Dialog.mjs:336`).
- HERE: `addLinkOnSave()` — neo `src/form/Dialog.mjs:327`; `addSharePanel()` — `:379`; custom field tabs (isTab) — `src/customfields/form.mjs:105`; discard prompt — `src/form/Dialog.mjs:1044-1047`; invalid → reveal field — `src/form/Dialog.mjs:940`; card menu only with >1 card — `:528`; maximize — `src/Window.mjs:183`.

### core:components/links/LinkBrowser.ts — LinkBrowser → src/links/LinkBrowser.mjs
- HERE (was GAP): preview pane (selecting a row loads the type's linkDetail() in a pane inside the browser) — GOUI `core:components/links/LinkBrowser.ts:130-131`, `:223-234`, `:250-268` → neo `src/links/LinkBrowser.mjs` preview() (ModuleRegistry `detailViews`), see ExtJS row links/LinkBrowser.js.
- REPLACED: "Select all" checkbox over the type list — GOUI `core:components/links/LinkBrowser.ts:56-62` → neo none checked = all types (`src/links/EntityGrid.mjs` class doc).
- REPLACED: "Open" opens LinkDetailWindow — GOUI `core:components/links/LinkBrowser.ts:195-198`, `:237-247` → neo opens by route, else LinkDetailWindow (`src/links/links.mjs:130-149`, menu `:258`).

### core:components/links/LinkDetailWindow.ts — LinkDetailWindow → src/links/LinkDetailWindow.mjs
- NOT A GAP (neo design decision, `src/Window.mjs:160`; judged GAP by the batch): collapse tool — GOUI `core:components/links/LinkDetailWindow.ts:16`; neo: nothing (looked in `src/Window.mjs:160`, `:183`); used by: user-visible (link Open from a detail).
- FIXED (card 20261217-111937): window size remembered per entity (`stateId = "go-link-detail-" + entityName`) — GOUI `core:components/links/LinkDetailWindow.ts:18`; neo: `LinkDetailWindow.open()` passes `stateId: 'go-link-detail-' + entity` (`src/links/LinkDetailWindow.mjs:76`), GO.Window restores and saves the size (`src/Window.mjs:331`, `:655`); test `tests/gouiShellDetails.test.mjs`.
Card: `20261217-111937-neo-core-goui-shell-details-east-show-cl`

### core:components/links/SelectSearchPanel.ts — SelectSearchPanel → src/links/CreateLinkWindow.mjs
- FIXED (card 20261217-111937): ArrowDown in the search field moves focus to the result list (keyboard pick) — GOUI `core:components/links/SelectSearchPanel.ts:105-108`; neo: `Down` key of the search field → `focusResults()`, the results list (tabindex 0) moves a cursor row with ↑ ↓ (↑ on the first row back to the field), Space / Enter toggle, Enter adds in singleSelect (`src/links/CreateLinkWindow.mjs:130`, `:294`, `:322`); tests `tests/gouiShellDetails.test.mjs`, `e2e/gouiShellDetails.spec.mjs`.
- HERE: minChars 3 and Enter searches at once — neo `src/links/CreateLinkWindow.mjs:27`, `:124`, `src/form/searchWhileTyping.mjs:2-6`; sort modifiedAt desc — `src/links/CreateLinkWindow.mjs:80`.
- REPLACED: "Select all" types checkbox — GOUI `core:components/links/SelectSearchPanel.ts:58-62` → neo none checked = all (`src/links/CreateLinkWindow.mjs:216`).
Card: `20261217-111937-neo-core-goui-shell-details-east-show-cl`

### core:auth/User.ts — userDS / principalDS / groupDS → src/jmap/Client.mjs
- GAP: shared entity cache of `single()`/`get()` (a Principal or User fetched once is served from memory) — GOUI `core:auth/User.ts:69-72` on `goui:data/AbstractDataSource.ts:374`, `:476`; neo: `client.get()` calls Entity/get every time (looked in `src/jmap/Client.mjs:299-303`); used by: 40 `principalDS` and 6 `userDS` references in GO 26 GOUI modules (e.g. comments CommentEditor.ts). (data layer: card 20261217-105128)

### core:auth/Login.ts — Login → apps/go/view/LoginView.mjs
- NOT NEEDED: "Register" button and card (RegisterForm, api/auth.php `register`) — GOUI `core:auth/Login.ts:95-104`, `:252-273`; neo LoginView has none (`apps/go/view/LoginView.mjs`); no GO 26 screen opens this window (only `authManager.requireLogin()`, called once in maildomains `MainPanel.ts:126` inside the logged-in shell).

### core:components/MainThreeColumnPanel.ts — MainThreeColumnPanel → src/modules/ModulePanel.mjs
- FIXED (card 20261217-111937): `closeEastButton()` "Close details" (right_panel_close, hides the east, center flexes, state saved) — GOUI `core:components/MainThreeColumnPanel.ts:212`; neo: `closeEastButton()` (`src/modules/ModulePanel.mjs:461`, hidden on a phone by CSS as GOUI not-small-device), notes detail toolbar (`www/go/modules/community/notes/views/neo/view/Main.mjs:283`); tests `tests/mainThreeColumnPanel.test.mjs`, `e2e/gouiShellDetails.spec.mjs`.
- FIXED (card 20261217-111937): `openEastButton()` "Show details" (right_panel_open, shown while the east is hidden) — GOUI `core:components/MainThreeColumnPanel.ts:180`; neo: `openEastButton()` (`src/modules/ModulePanel.mjs:475`), shown only while the panel has `go-east-hidden` (ModulePanel.scss); no module uses it yet (as in GO 26).
- FIXED (card 20261217-111937): hidden west / east is saved in state (`{hidden}` under GOUI's ids "main-3-col-<stateName>-west" / "-east") — GOUI `core:components/MainThreeColumnPanel.ts:156`, `:98`, `:226`; neo: `setRegionHidden()` saves on a user's close / open (hideWestButton, showWestButton, closeEastButton, openEastButton, activatePanel('east')) (`src/modules/ModulePanel.mjs:638`), `restoreRegionState()` on the first mount (`:150`); a saved open east does not override a view's `eastHidden` start; tests `tests/mainThreeColumnPanel.test.mjs`, `e2e/gouiShellDetails.spec.mjs`.
- REPLACED: `hideEastButton()` t("Back") + `router.setPath(this.id)` — neo `showCenterButton()` t('Close') + `showCenter()` replaces the route (`src/modules/ModulePanel.mjs:427-433`, `:525-536`).
Card: `20261217-111937-neo-core-goui-shell-details-east-show-cl`

### core:components/MediaWindow.ts — MediaWindow / viewMedia / viewFile → src/util.mjs
- FIXED (card 20261217-111937): audio/video play in a window (Safari does not send the login cookie for a media URL opened in its own tab) — GOUI `core:components/MediaWindow.ts:45-80`, `viewMedia()` `:90`, `viewFile()` `:106`; neo: no own MediaWindow, `viewFile(owner, url, name, type)` plays audio and video in the existing GO.preview.FilePreviewWindow (native `<audio>`/`<video>` with controls; removed from the page when the window closes, so it stops) and opens other files in a tab (`src/util.mjs:93`, `:108`); comment attachments that are audio or video have no href and call it (`src/detail/CommentsPanel.mjs:277`, `:299`). Not ported: autoplay (FilePreviewWindow does not autoplay by design, `src/preview/FilePreviewWindow.mjs:16`) and the ExtJS `go.util.viewMedia` hook (neo has no ExtJS). Tests `tests/gouiShellDetails.test.mjs`, `e2e/gouiShellDetails.spec.mjs`.
Card: `20261217-111937-neo-core-goui-shell-details-east-show-cl`

### core:customfields/DetailFieldset.ts — DetailFieldset → src/customfields/DetailFieldsets.mjs
- HERE (fixed, card `20261217-111937-…-fil`): `fieldSet.columns` > 1 lays the detail fields out in columns — GOUI `core:customfields/DetailFieldset.ts:40-43`, `addInColumns()` `:60` → neo `columnsHtml()` `src/customfields/DetailFieldsets.mjs:157` (called from `render()` :136; first column takes the remainder; only the shown rows are split, GOUI splits all fields), CSS `.go-cf-detail-columns` in `resources/scss/src/apps/go/customfields/DetailFieldsets.scss` (columns wrap below 18rem each, one column on a phone). Tests: `tests/customFieldDetailColumns.test.mjs`, `e2e/customFieldColumnsMarkdownImages.spec.mjs`.
Card: `20261217-111937-neo-core-custom-field-detail-columns-fil`

### core:customfields/Types.ts — custom field types → src/customfields/types.mjs
- NOT NEEDED: `File` type (path text, link to the file) — GOUI `core:customfields/Types.ts:635`. Neither add-field menu offers it: the ExtJS registration is commented out since 2019 (`www/modules/files/CustomField.js:60`, commit f31535a968), so the field type menu of System settings → Custom fields (`go/core/views/extjs3/customfields/EntityPanel.js:414`, `getTypes()`) lacks it, as does the neo add menu (`src/customfields/fieldTypes.mjs`, used by `EntityDialog.mjs`); the server still knows the type (`go/core/customfield/Base.php:445`) for fields from older versions or a field set JSON import (`go/core/controller/FieldSet.php:252` keeps the type); classic GO 26 does not render them (`CustomFields.js` `getType()` returns null), neo shows the path as text (unknown types fall back to text, `src/customfields/types.mjs`). Not worth a type until a module registers File again.
- NOT NEEDED: `Project` type (link `#project/<id>`) — GOUI `core:customfields/Types.ts:466`; its server type belongs to business projects, which the neo package does not ship (no projects module in `www/modules`, `go/modules`); a projects module for neo would register its own type through `customFieldTypes`.
- REPLACED: GOUI key `Template` (`core:customfields/Types.ts:124`, map `CustomFields.ts`) — neo `TemplateField` (`src/customfields/types.mjs:420`) matches the server class `www/go/core/customfield/TemplateField.php:8`.
- REPLACED: Select as cascading `treeselect` (`core:customfields/Types.ts:268`) — neo one combo over `flattenOptions()` (`src/customfields/types.mjs:317-321`).
Card: `20261217-111937-neo-core-custom-field-detail-columns-fil`

### core:jmap/Client.ts — Client → src/jmap/Client.mjs
- GAP: `requestTimeout` (30 s, AbortSignal.timeout) and `raiseNextRequestTimeout()` (data layer: card 20261217-105128) — GOUI `core:jmap/Client.ts:113`, `:261`, `:276`; neo: nothing (looked in `src/jmap/Client.mjs`, no timeout/AbortSignal on the JMAP fetch; already listed in `docs/neo-core-member-diff.md:98`, card 20261217-110824); used by: `www/go/modules/community/calendar/views/goui/script/CalendarList.ts:265-278` (raises to 300 s for subscribe/import); user-visible.
- GAP: `isBusy()` (requests in progress) (data layer: card 20261217-105128) — GOUI `core:jmap/Client.ts:267`; neo: nothing (grep `isBusy|inFlight|pendingRequests` in `src/`, `apps/` finds none); used by: GO 26 core `www/go/core/views/extjs3/AuthenticationManager.js:126`, `usersettings/UserSettingsDialog.js:489` (wait before reload); user-visible: no (neo equivalents of those reloads not checked).
- GAP: retry a JMAP request up to 3 times on status 0 (data layer: card 20261217-105128) — GOUI `core:jmap/Client.ts:288`; neo: nothing (looked in `src/jmap/Client.mjs` request path, see member-diff :98); used by: every call; user-visible on flaky networks.
- GAP: polling every 60 s when the server has SSE disabled (`startPolling()`, `updateAllDataSources()`; comment says 2 minutes, code 60000) (data layer: card 20261217-105128) — GOUI `core:jmap/Client.ts:596-616`, `:655`; neo: nothing (looked in `src/jmap/Client.mjs:620-624`: no `eventSourceUrl` → returns, no interval; only PhoneList pull-to-refresh `checkState()` `src/list/PhoneList.mjs:290`); used by: GO 26 core `www/go/core/views/extjs3/Jmap.js:196` (startSSE); user-visible (lists don't update on servers without SSE).
- REPLACED: getBlobURL/getBlobDataURL/revokeBlobURL (object URLs) — neo builds `download.php?blob=` URLs (`src/Markdown.mjs:51-63`, `src/customfields/types.mjs:198`).

### core:jmap/JmapDataSource.ts — JmapDataSource → src/jmap/Client.mjs, src/data/JmapStore.mjs
- GAP: `merge(ids)` → `<Entity>/merge` (data layer: card 20261217-105128) — GOUI `core:jmap/JmapDataSource.ts:161-162`; neo: nothing (grep `/merge` in `src/` finds none); used by: `www/go/modules/community/tasks/views/goui/script/Main.ts:470`, GO 26 core `www/go/core/views/extjs3/data/EntityStore.js:354`; user-visible (merge action).
- GAP: `validateState()` (re-reads the state, reloads if changed) (data layer: card 20261217-105128) — GOUI `core:jmap/JmapDataSource.ts:138`; neo: `client.checkState()` exists (`src/jmap/Client.mjs:715`) but is called only by PhoneList and after stateMismatch (:829), not before showing a detail; used by: GO 26 core `www/go/core/views/extjs3/data/EntityStore.js:111`; user-visible: no (not verified).
- REPLACED: stateMismatch auto-retry with event `statemismatch` (`core:jmap/JmapDataSource.ts:104-128`, used by calendar `CalendarItem.ts:1030`) — neo refuses with a message and reloads the lists (`src/jmap/Client.mjs:807-829`, commit 97f2a5f452).
- REPLACED: client-side entity cache + `Foo/changes` (`core:jmap/JmapDataSource.ts:153-156`) — neo stores reload on a push by design (map row `data/EntityStore.js`).

### core:util/ActiveItem.ts — activeItem → src/util/activeItem.mjs
- HERE (fixed, card `20261217-111937-…-fil`): only when the business/mcp module is available — GOUI `core:util/ActiveItem.ts:46` → neo `src/util/activeItem.mjs` `isEnabled()` (`ModuleRegistry.isAvailable('business', 'mcp')`), called by `src/detail/Panel.mjs:533`. Test: `tests/activeItem.test.mjs`.
- HERE (fixed): 1000 ms buffer so clicking through a list sends only the last item — GOUI `core:util/ActiveItem.ts:22`, `:31-35` → neo `src/util/activeItem.mjs` `set()` (one timer shared by all detail panels, like GOUI's singleton; the session's user is part of the key and checked when the timer fires). Test: `tests/activeItem.test.mjs`.
- HERE (fixed): resend the same item after 10 minutes (server forgets after 30) — GOUI `core:util/ActiveItem.ts:27` → neo `src/util/activeItem.mjs` `set()`; `GO.detail.Panel.showRecord()` (`src/detail/Panel.mjs:531-540`) skips reloads of its own item only within that time, and a failed request lets the next showing send again. Test: `tests/activeItem.test.mjs`.
Card: `20261217-111937-neo-core-custom-field-detail-columns-fil`

### core:util/Markdown.ts — Markdown → src/Markdown.mjs
- HERE (fixed, card `20261217-111937-…-fil`): images get `aspect-ratio` from `w=&h=` in the URL (and max-width 100%, height auto) — GOUI `core:util/Markdown.ts:78-86` → neo `markdownToHtml()` `src/Markdown.mjs:31-35` (style added after `sanitizeHtml()`, digits only). Tests: `tests/markdownImages.test.mjs`, `e2e/customFieldColumnsMarkdownImages.spec.mjs`.
- REPLACED: DOMPurify with FORBID_TAGS (`core:util/Markdown.ts:24-48`) — neo allowlist rebuild `sanitizeHtml()` (`src/Format.mjs:583-592`).
Card: `20261217-111937-neo-core-custom-field-detail-columns-fil`
