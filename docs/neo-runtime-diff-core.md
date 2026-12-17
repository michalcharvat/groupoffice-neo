# Core runtime diff GO 26 ↔ neo: data layer and components

Two runs on the same runner: the data layer (`Client`, `JmapStore`; the sections up to "Traps found") and the most
used core components (section [Components](#components), card `20261217-105138`).

Does neo's data layer (`www/views/neo/src/jmap/Client.mjs`, `src/data/JmapStore.mjs`) speak JMAP like GO 26's? The
static map (`docs/neo-core-map.md`) marked it "done" from reading code; the notes runtime diff still found the missing
`ifInState` (N1, fixed in 97f2a5f452). This run drives the same user actions in both clients and compares the JMAP
traffic, not the UI.

**GO 26's reference is GOUI, also behind ExtJS.** `go.data.EntityStore` (ExtJS) wraps
`window.groupofficeCore.jmapds()`: GOUI `JmapDataSource` (`views/goui/groupoffice-core/script/jmap/JmapDataSource.ts`)
over `AbstractDataSource` (`views/goui/goui/script/data/AbstractDataSource.ts`, an entity cache in IndexedDB,
`Entity/changes`, `ifInState` from its own state, an automatic retry after `stateMismatch`). The ExtJS grids of 26
(address book, tasks, System settings) and its GOUI screens (notes) therefore show the same protocol.

## Method

One go-cards instance and database for both clients (card `20261217-105128`, `http://localhost:8035`, branch
`neo-ui` at f424767ef6): `?webclient=classic` is GO 26's client, the default is neo (`docs/neo-runtime-diff.md`).
Runner `www/views/neo/e2e/diff/runtimeDiff.mjs`, scenarios `www/views/neo/e2e/diff/core.scenarios.mjs`, protocol view
`www/views/neo/e2e/diff/protocol.mjs` (per request: query paging and total, get by ids or `#ids`, set with
`ifInState`, changes; and "Refetch in 15 s after the push / own set": requests, queries, changes, entities read).
Users: neotest (address book, notes, tasks), neoadmin (System settings). The "other session" is neoadmin over the
API (Bearer token) changing the same records while the browser shows them.

```sh
# run the core scenarios on card port 8035 and print the protocol view (from www/views/neo)
~/.claude/scripts/e2e-slot.sh env NEO_CREDENTIALS=/Users/mcharvat/Projects/groupoffice26-neo/www/views/neo/test/credentials.local \
  node e2e/diff/runtimeDiff.mjs --scenarios e2e/diff/core.scenarios.mjs --url http://localhost:8035/
node e2e/diff/protocol.mjs test-results/runtime-diff/core --entities Contact
```

Evidence (gitignored, tokens redacted) in the main checkout:
`www/views/neo/test-results/runtime-diff/core/{core-probe,core-ab,core-b,core-c,core-d}/<scenario>/` with `classic.json`,
`neo.json` (every request and response), `diff.json`, `protocol.md` and screenshots. A scenario's latest run is the
one listed in the table below.

Runner additions in this card: the push stream (`sse.php`, its start and the watched types) and legacy calls
(`index.php?r=`) are recorded; `scenario.user` logs a scenario in as another user; form bodies and query strings are
redacted too (`security_token=`).

## Findings

| | Finding | Scenarios | Class |
|---|---|---|---|
| C1 | **False conflicts.** neo sends the type's state as `ifInState`; any change of another record of the type (or of an ACL the user sees: `AclEntity::getState()` appends the ACL modseq) within the push latency makes the save fail with `stateMismatch`. The dialog stays open: "Someone else changed this data meanwhile, so your change was not saved." In both traces 26 saved at the first attempt (its push had arrived, `ifInState` equal to the answer's `oldState`); had it not, 26's `JmapDataSource.internalCommit()` updates from the server and retries the set after a `stateMismatch` (from the code, not exercised here; a `statemismatch` listener can cancel it). | c10 (another contact changed 0.3 s before: the demonstrated false conflict), c20 (the same note, another field, changed 4 s before; neo refuses, then shows the discard/reload question) | **neo bug** → card `20261217-120825-neo-core-false-statemismatch-on-save-ifi` |
| C2 | **A state no read returned.** In c31 neo sent `ifInState …:157:0:608` for a new group while every `Group/get`/`query` of the page answered `…:157:0:624` (608 is the ACL part the previous scenario's responses carried). Nobody changed groups; the create failed with `stateMismatch` and the user never saw the real error, `notCreated` "The property must be unique", which 26 shows. Cause in neo: `#setStates` follows pushes and only the first fetch (`#baseState()`), never later reads. No **captured** Group read returned 608; where it came from (a fetch during the login, before the capture starts, or a push event, whose bodies are not recorded) is not pinned; a direct check on a quiet server showed the stream's first `state` event equal to `/get`. Besides pushes, `#setStates` also moves on explicit state checks (`checkState()`) and on the client's own successful sets (`#afterSet()`). | c31 | **neo bug**, same card as C1 |
| C3 | **Push stream restart storm.** `Client.watch()` aborts and reopens `sse.php` for every newly watched type: 9-12 starts per address book page, 74-76 when System settings opens. The types travel in the query string (1740 characters on System settings); 26 opens one `POST sse.php` with the names in the body, because the query string hit the 414 limit. | all; c30, c31, p-users | **fixed**: `watch()` collects the types for 100 ms and opens one `POST sse.php` with the names in the body (rerun on card :8034: System settings 3 starts, address book 1-3) |
| C4 | **Full reload on every reconnect.** The server ends each stream after 120 s (`PushDispatcher::MAX_LIFE_TIME`); `#startPush()` takes the normal end like a lost connection (`retry++`), reconnects and fires `stateChange` for all watched types, so every loaded list reloads unless it is dirty or saving (one request of 27 calls at +122 s). A replacement stream started by `watch()` does not do this. 26 reconnects and refetches only types whose state differs. | `core-ab` c02 and c12: the first attempts, whose neo scroll driver timed out past 120 s (the `core-b` reruns are 16 s long) | **fixed** with C3: no blanket `stateChange` on reconnect, the stream's first `state` event moves only the changed types (idle rerun: reconnect at +122.9 s, no JMAP request after it); test `www/views/neo/tests/clientPush.test.mjs` |
| C5 | **No warning in an open dialog.** Another session changes the contact of an open dialog: 26 asks "The entity has been modified by someone else. Do you want to discard your changes and load the changes in this form?"; neo says nothing and the later save overwrites the other change (the push already moved the state, so `ifInState` passes). | c09 | **neo bug** (parity), fixed: `onExternalChange()` asks dirty or not (card `20261217-120825-neo-core-go-form-dialog-warns-when-its-e`) |
| C6 | **Double query at open.** A grid with a saved sort queries with the default sort first, 0.1 s later with the saved one (notes: `name` then `name↓`), each with a page of `Note/get`. 26 sends one query. | p-notes, c20 | **neo bug** (minor) → card `20261217-120825-neo-core-jmapstore-loads-before-the-save` |
| C7 | **Overfetch after a change** (numbers below): neo reloads the visible page (`query` + `get` of 40-55 entities, 43 properties) on a push and after its own save, and a second time 4-5 s after its own update or create (inferred to be the push of that save: no push event is recorded); 26 asks `Entity/changes` and reads only the changed ids it has not cached (1-3 entities). | c05-c13 | **neo, known** → card `20261217-110740-neo-core-jmapstore-patches-own-updates-a` (own-update patch, hidden postponement); cache + `/changes` assessed below |
| U1 | After a delete 26's grid keeps "55 items" (the total is not lowered); neo shows 54 (it reloads). | c07 | **GO 26 bug** (for upstream) |
| D1 | After a delete 26 selects the row above (Contact 01), neo clears the selection. | c07 | difference, decide (neither is wrong) |
| D2 | neo loads the address book tree in one query with `permissionLevel: 10` (all books), 26 pages it by 20 without the filter; the server applies the ACL either way. neo adds an `id` tie-breaker in the direction of the last sorter, 26 none. neo asks `calculateTotal` also on page 2. | c01, c03, c02 | intended / equivalent |
| D3 | neo combines `query` + `get` in one request with a result reference (`#ids`); 26 sends `query`, then `get` of only the uncached ids. neo also sends many small `get`s of 1 entity with 2-3 properties (relation names: creator, address book) where 26 reads whole entities from its cache. | all | intended (no client cache, see below) |

Same in both (no difference found): paging by scrolling (`position 40, limit 40` → 15 ids, c02); sort on the header
(`name` descending, c03); create, update and destroy payloads apart from the module's own fields (c05-c07, c30,
c40: both send `ifInState`; 26's ExtJS contact dialog also sends `groups: []`); a failed create comes back as
`notCreated` (26, c31); upload of a contact photo (`POST upload.php` → 201, then `Contact/set photoBlobId`, c13);
the selected row survives a push reload in both (c08, c11, c12); neo reloads with `keepCount` (55 entities in c12)
and keeps Contact 50 on screen, but the scroll position is not proven: the check reads rows by `checkVisibility()`,
which counts rows outside the scroller's viewport (26's grid reported all 55 rows before and after). Batching: both send the calls queued in one tick in one request (26 sent requests of up to 48 calls at startup,
neo up to 230 when System settings opens, see C3).

Not reached: search text (the 26 driver typed into the tree's search field; text filters were compared in the notes
run, s14 / U1 there), Entity/`queryChanges` (neither client calls it in these screens), legacy RPC beyond the
startup calls (26: `core/multiRequest` with reminders and `checkclient`, neo: the e-mail status alone).

## Refetch after a change: numbers

From `protocol.md` "Refetch in 15 s after …", Contact calls only (the detail panel and relation names included;
repeated reads of one id count each time). Counted from the other session's call (push) or from the client's own
`/set` request until the scenario ended, which is at least 3 s after a save (the driver waits 3 s, then observes)
and after the list changed for a push; not a full 15 s (these runs did not record the capture's end, the runner
does now: `endedAt`).

| Scenario | Trigger | 26: requests / queries / changes / entities read | neo: requests / queries / changes / entities read |
|---|---|---|---|
| c05 edit in the dialog | own update | 1 / 1 / 0 / 0 | 6 / 2 / 0 / 84 |
| c06 create | own create | 4 / 1 / 0 / 2 | 10 / 2 / 0 / 88 |
| c07 delete | own destroy | 1 / 0 / 0 / 0 | 1 / 1 / 0 / 40 |
| c13 photo (`core-d`, window 4.4 / 4.7 s) | own update | 1 / 1 / 0 / 0 | 6 / 2 / 0 / 84 |
| c08 push: 1 created, 1 updated, 1 destroyed | other session | 4 / 1 / 1 / 3 | 3 / 1 / 0 / 42 |
| c11 push while the module is hidden | other session | 4 / 1 / 1 / 3 (at +1.3 s, still hidden) | 4 / 1 / 0 / 43 (nothing while hidden for 5 s, all after the user came back) |
| c12 push while scrolled to page 2 | other session | 4 / 1 / 1 / 2 | 3 / 1 / 0 / 57 |

c08 in bytes (request + response JSON): 26 8.6 kB, neo 37.4 kB. Selection and scroll position were kept in both
(see "Same in both" for the scroll position). neo's second reload after its own save (c05, c06) is most likely the
push of that save: `#states` keeps the baseline on purpose (see `#baseState()`), so a push of the own change still
reports the type as changed.

### After the JmapStore card (`20261217-110740`, 2026-12-17)

Same scenarios on card port 8034 (fresh seed), Contact entities read, neo before → after (26 unchanged):

| Scenario | Trigger | neo before | neo after | What changed |
|---|---|---|---|---|
| c05 edit in the dialog | own update | 84 (2 reloads) | 43 (1 query) | the push of the own save reloads nothing: its state is the one the address book's reload after the dialog loaded |
| c06 create | own create | 88 | 46 | as c05; a create still needs the reload |
| c13 photo | own update | 84 | 43 | as c05 |
| c07 delete | own destroy | 40 | 40 | a destroy still reloads (GOUI too) |
| c08 / c11 / c12 | other session | 42 / 43 / 57 | 42 / 43 / 57 | a foreign change still reloads the page (`Entity/changes` is the follow-up) |

c05's number is from the first of two runs (`core` under the card's `test-results`): in the second the driver's
dialog edit did not register and no `Contact/set` was sent. The address book dialog passes no `origin` (it can change
the book and the sorted name), so it keeps one reload; a grid save of a field the list neither sorts nor filters by
patches without any reload (e2e `jmapStoreOwnChange.spec.mjs`: 0 loads in 12 s including its push). c11: the
address book view in the shell stays mounted as an inactive card; the store now waits for it (`neo-inactive-item`)
and reloads once on return, the same 43 as before, which the runtime diff cannot tell apart (it counts after the
return); the e2e proves nothing loads while hidden. **Scroll position (c12) proven:** `scrollTop` of the grid is
the same before and after the push reload in both clients (neo 1848 px, 26 1607 px; observation `scrollTopKept`,
added to the scenario).

### After `Entity/changes` (card `20261217-134035`, 2026-12-17)

`JmapStore.pushUpdate()`: a push of the store's own entity asks `Entity/changes` since the store's `loadedState`
(one call shared by the stores of a type at that state, `Client.changes()`), gets the updated records on the page; a create, a destroy, an updated record not on the page or a changed filter or sort field queries the ids
again (`Client.query()`, same position and loaded count) and gets only the ids not loaded or updated. The page is then
replaced as a refresh load (`beforeLoad` + `load` with `keepPosition`), so the grid keeps selection and scroll and name
loaders such as `ContactGrid.loadNames()` run. Falls back to the page reload on `cannotCalculateChanges` /
`hasMoreChanges`, answers read at a newer state than the changes' `newState`, a failed last load, for a change of a `watch` or related type, `toRecords`
stores, an unknown `loadedState` and unsaved edits. Card port 8033, neo only, Contact entities read, base commit
7c4277048a → this card (same instance and data, runs one after the other; evidence in the card worktree's
`www/views/neo/test-results/runtime-diff/{before,after}`):

| Scenario | Trigger | 26 (above) | neo before | neo after | Calls after the push |
|---|---|---|---|---|---|
| c08 push: 1 created, 1 updated, 1 destroyed | other session | 3 | 42 | 4 | changes → get 1 (detail) → query (ids) → get 2 |
| c11 push while hidden | other session | 3 | 43 (on return) | 5 (on return) | changes + query + get of the changed only, once visible |
| c12 push while scrolled to page 2 | other session | 2 | 57 | 3 | changes → get 1 (no query: an update of a field the list neither sorts nor filters by), detail reads |
| c06 create / c07 delete | own set | 2 / 0 | 46 / 40 | 46 / 40 | unchanged: the module reloads the list after its own create or delete (not a push) |

c05 (own update) did not register the driver's dialog edit in the before run (no `Contact/set`, known flake); after:
42, the address book dialog's reload as in the table above, not this card's path. Observed list, total, selection and
scroll position (`scrollTopKept`) are the same before and after. c08/c11/c12 "after" are from the run after both Codex
review passes (`after4`, c12 `after5`: in `after4` the push came after the scenario's 6 s wait, so it read nothing;
c12 is timing-sensitive, a run without a `Contact/changes` call did not measure the push). The own create and delete reloads are the next
step if wanted: they come from the module's `load()` after its set, not from the store.

## Shared entity cache and `Entity/changes`: cost and benefit

26 keeps every fetched entity in IndexedDB per type and state; on a push it asks `Entity/changes` (changed and
removed ids), re-runs the query (ids only) and reads only ids it lacks. Measured: 1-3 entities and ~9 kB per push
against neo's 42-57 entities and ~37 kB (c08: a factor 4 in bytes; entities 14× in c08 and c11, 28× in c12); per user it is small (a push every few seconds at most), per server it grows with users × open lists.

What a cache would cost in neo: a store layer between `Client` and every `JmapStore` (invalidation per type state,
`cannotCalculateChanges` fallback, properties: neo reads 43 of a contact's properties in lists, a cache would need
whole entities or per-property bookkeeping), IndexedDB in the App worker, and every module's custom `get` calls going
through it. A cache also brings its own risks (entities kept stale when a type cannot calculate changes and the
invalidation is wrong): an implementation risk, not observed here.

Recommendation: no shared cache now. Most of the gain comes cheaper from the store card
(`20261217-110740`): patch the records of an own update instead of reloading the page (c05, c13: the 40-entity page
reads go; the dialog's read-back and the detail panel's reads stay; creates and deletes still need a reload of the
page, as in GOUI's `DataSourceStore`, which patches updates only), skip the reload the own save's push triggers,
postpone reloads of hidden lists; and from C4 (no full reload every
120 s). After those, a push from someone else still costs one page (~40 entities); `Entity/changes` + `get` of the
changed ids would cut that to 26's level and needs only the last state per type, not a cache: revisit if the
server load of many users with open lists shows up.

## Per scenario

| Scenario | 26 = neo | Classification | Evidence |
|---|---|---|---|
| c01-ab-open: open a book | = (D2) | equivalent | `core-ab/c01-ab-open/` |
| c02-ab-page: scroll to the next page | = (D2; neo's first attempt in `core-ab` also shows C4 at +122 s) | equivalent | `core-b/c02-ab-page/`, `core-ab/c02-ab-page/` |
| c03-ab-sort: name descending | = (D2) | equivalent | `core-ab/c03-ab-sort/` |
| c05-ab-edit: dialog save | set = (26 adds `groups: []`); refetch C7 | neo known (C7) | `core-ab/c05-ab-edit/` |
| c06-ab-create | set = apart from the name parts; refetch C7 | neo known (C7) | `core-b/c06-ab-create/` |
| c07-ab-delete | set =; total U1, selection D1 | 26 bug, difference | `core-ab/c07-ab-delete/` |
| c08-ab-push | grid =; refetch C7 | neo known (C7) | `core-ab/c08-ab-push/` |
| c09-ab-conflict: same contact changed elsewhere | ≠ C5 | neo bug | `core-b/c09-ab-conflict/` |
| c10-ab-conflict-list: other contact changed, save 0.3 s later | ≠ C1 | neo bug | `core-b/c10-ab-conflict-list/` |
| c11-ab-hidden | grid =; refetch C7 (neo after return) | neo known (C7) | `core-b/c11-ab-hidden/` |
| c12-ab-scrolled-push | selection kept in both, scroll not proven; refetch C7 | neo known (C7) | `core-b/c12-ab-scrolled-push/` |
| c13-ab-photo: upload | = | same | `core-d/c13-ab-photo/` (rerun with `endedAt`), `core-c/c13-ab-photo/` |
| c20-notes-conflict (26: GOUI) | ≠ C1 | neo bug | `core-b/c20-notes-conflict/` |
| c30-groups-rename (neoadmin) | set =; neo C3 (76 stream starts) | neo bug (C3) | `core-b/c30-groups-rename/` |
| c31-groups-duplicate (neoadmin) | ≠ C2 | neo bug | `core-b/c31-groups-duplicate/` |
| c40-tasks-complete | set = (`progress: completed`, both with `ifInState`); neo's list keeps the completed task: the user's remembered "Show completed" (module state, not compared) | same | `core-b/c40-tasks-complete/` |

## Traps found

- 26 keeps the grid sort per user across runs (c03 left it descending): `open()` restores ascending and does not
  expect a first row. c03's own restore at its end still leaves 26 descending (`restoredFirst` in `core-d`), so the
  next scenario's `open()` does it.
- 26's address book has a hidden "Address book" grid column with the book's name: match the tree node with
  `locator('visible=true')`.
- 26's contact name field fails with "An unexpected error occurred" after `Tab` out of its name parts; leave it with
  a mouse click.
- 26's ExtJS search fields react to key events: `fill()` does nothing there; type into a focused field.
- `upload.php` response bodies are evicted from the inspector cache before the runner reads them ("FAILED body" in
  the problems): the status (201) and the following `/set` are the evidence.
- Push latency on a card is 1.7-6 s in these runs; a scenario that waits for a push waits up to 30 s.

## Components

Card `20261217-105138`: the core components modules use most, run in rank order on carrier screens that use the
component in both clients. The static map (`docs/neo-core-map.md`) gets a Runtime entry for the rows covered.

### Ranking: which core components modules use

Modules that use a component, per client (122 modules: community, business, amd, sf; 6.8 legacy `www/modules` in
the 6.8 column). Two sources, because one misses what the other sees:

- **Tree** (`~/.claude/scripts/neo-structure-extract.mjs --all`, its `kinds` with their superclass chains): explicit
  components in the module's view code, counted once per module and per class or superclass.
- **Grep** (`--include=*.js/*.ts` for 6.8/26, `views/neo/**/*.mjs` for neo, `.claude` worktrees excluded): implicit
  use such as `addLinks()`, `addComments()`, `addFiles()`, `addCustomFields()` of a detail panel, which the tree
  does not list as nodes. A pattern counts files that name the class or method (a superset; imports by path in neo
  can be missed, so neo grep counts are low for search and batch edit).

| Rank | Component (26 class → neo) | 6.8 tree / grep | 26 tree / grep | neo tree / grep | Carrier in this run |
|---|---|---|---|---|---|
| 1 | `go.grid.GridPanel` + `GridTrait` → `GO.grid.GridPanel` | 92 | 91 | 72 | address book contacts |
| 2 | `go.form.Dialog` (+ fields, `FormGroup`) → `GO.form.Dialog` | 81 | 80 | 83 | contact dialog |
| 3 | `go.toolbar.SearchButton` (tbsearch) → `GO.toolbar.SearchButton` | 61 / 115 | 60 / 104 | 22 / 34 | contacts grid search |
| 4 | `go.detail.Panel` → `GO.detail.Panel` | 61 | 59 | 61 | contact detail |
| 5 | Row / toolbar more menus (`RowActions`, `moreMenu`) | – / 106 | – / 97 | 14 / 76 | grid and detail more menus, users kebab |
| 6 | Import / export (`go.import`, `exportTo`) | – / 74 | – / 69 | 2 / 21 | contacts import CSV, export CSV |
| 7 | Links (`addLinks`, `LinkBrowser`, `CreateLinkButton`) | 26 / 68 | 25 / 66 | 8 / 48 | contact detail |
| 8 | `go.permissions.SharePanel` | – / 62 | – / 61 | 2 / 46 | address book dialog |
| 9 | Custom fields (dialog, detail, columns) | 3 / 62 | 3 / 57 | 2 / 25 | contact "Action date" |
| 10 | Files (`addFiles`, `FilesDetailPanel`) | – / 53 | – / 48 | 5 / 38 | contact detail |
| 11 | Comments (`addComments`, `CommentsDetailPanel`) | – / 50 | 3 / 46 | 1 / 38 | contact detail |
| 12 | Filter panel (`go.filter.FilterGrid`, `VariableFilterPanel`) | 34 / 23 | 34 / 19 | 51 / 53 | address book west |
| 13 | `go.NavGrid` / CheckList → `GO.NavGrid` | 25 / 30 | 24 / 28 | 32 / 44 | tasks lists |
| 14 | `go.NavMenu` → `GO.NavMenu` | 13 | 14 | 19 | (address book west: All, Starred, …) |
| 15 | `go.Notifier` → `GO.Notify` / NotificationCenter | – / 28 | – / 26 | – / 52 | every scenario's `messages` |
| 16 | BatchEdit (`BatchEditDialog`) | – / 31 | – / 25 | 2 / 6 | contacts more menu |
| 17 | `Ext.tree.TreePanel` / `go.tree.*` → `GO.tree.TreePanel` | 14 / 22 | 14 / 21 | 13 / 18 | address book tree |

The order of the run follows the 26 column; the core data layer (`go.data.*`, `go.Jmap`) is the previous card's.

### Method

Card instance `http://localhost:8033` (go-cards, branch `neo-ui` at ecbdfbabbd), one database for both clients;
users neotest (address book, tasks) and neoadmin (System settings). Scenarios
`www/views/neo/e2e/diff/components.scenarios.mjs` (32), seed = the data-layer seed (`core.scenarios.mjs`) plus a link
Contact 03 → note Alpha, a comment of neotest on Contact 03 and a second task list.

```sh
# all component scenarios on card port 8033 (from www/views/neo)
~/.claude/scripts/e2e-slot.sh env NEO_CREDENTIALS=/Users/mcharvat/Projects/groupoffice26-neo/www/views/neo/test/credentials.local \
  node e2e/diff/runtimeDiff.mjs --scenarios e2e/diff/components.scenarios.mjs --url http://localhost:8033/
```

The scenario file classifies once: `Task/countMine` (a tab badge on a timer) is ignored in both clients; `equivalent()`
drops 26's `groups: []` in contact sets (26 only: neo's would stay compared), neo's `id: null` in new FormGroup rows,
the id and `ifInState` of `User/set` (26 sends both, neo neither: D9), and names link ids by their
entity (`fromId` + `fromEntity: Note` → `fromNoteId`). Runner addition: native `confirm()`/`alert()` texts are kept
(`ctx.dialogs`; 26's dirty-close question is a `window.confirm`).

**Read queries are not compared per scenario.** Every address book scenario opens the same contact detail, so the
same query difference repeats; it is classified once here (d01): 26 queries `Link` once per link type (29 queries, one detail
section per type), neo once with the types grouped in one "Links (n)" card (intended); 26's `Comment/query` adds
`permissionLevel: 10`, neo not (equivalent: the server applies the ACL); neo's linked-tasks card sends
`tasklistId: 'any'` (tasks module, deliberate). In n01 (tasks) 26's task query has `complete: false`, neo's not: the
user's remembered "Show completed" of the tasks module (see c40 of the data layer), not the check list; the rows were
the same, but the second list is empty, so only the check states were compared there. The scenario verdicts in the evidence are therefore DIFFERENT where
only queries differ; the tables below judge the observations, the sets and the end state.

Evidence (gitignored, tokens redacted) in the main checkout:
`www/views/neo/test-results/runtime-diff/core-components/{comp1..comp7}/<scenario>/` (`classic.json`, `neo.json`,
`diff.json`, screenshots). Later runs repeat scenarios whose driver was fixed; the table names the run used.

### Findings

| | Finding | Scenario | Class |
|---|---|---|---|
| K1 | **Ctrl/⌘+A in a grid**: 26 selects every loaded row (40) and the toolbar switches to "40 selected"; neo keeps the one selected row (`GO.grid.GridTrait.selectAllRecords()` exists, no key calls it). | g04 | **neo bug**, known → card `20261217-110824-neo-core-grid-load-mask-ctrl-a-deleting` (this run confirms it) |
| K2 | **Saving an invalid form in 26** marks the field ("This field is required") and also opens an error window "An unexpected error occurred. Please contact your administrator.": the Save handler of `go.form.Dialog` (`go/core/views/extjs3/form/Dialog.js:130-140`) shows its generic error for the validation rejection `{message: "You have errors in your form…"}` (neither a string nor `notCreated`), and stops in a `debugger;` statement when DevTools are open. neo marks the field ("Required field", a core string) and sends nothing. Evidence: the screenshots
`f01-dialog-required-classic-end.png` (comp1, comp7); the scenario's `messages` read misses that window. | f01 | **GO 26 bug** (upstream) |
| K3 | **Comment menu**: 26 (GOUI `CommentList`) opens Edit / Delete with a right click on a comment and has no ⋮; neo has a ⋮ in the comment header and no right-click menu. Delete itself is the same `Comment/set destroy`. | m02 | **neo bug** (parity) → card `20261217-145436-neo-core-comment-right-click-menu-and-th` |
| K4 | **Unlink question**: 26 "Delete / Are you sure you want to unlink this item?", neo "Please confirm / Are you sure you want to delete 'Link: RDC Alpha'?". Same `Link/set destroy`. | l04 | **neo bug** (text) → same card as K3 |
| U3 | **Batch edit with no field ticked** in 26 saves an update with an empty object for every selected contact (`Contact/set update {Contact 12: {}, Contact 13: {}}`); neo sends nothing. | b01 (run comp3, where the driver ticked nothing) | **GO 26 bug** (minor, upstream) |
| U1 | After deleting two contacts 26's grid still shows "55 items", neo 53 (the data layer's U1 again). | g03 | GO 26 bug, known |
| D4 | Routes: 26 `#contact/<id>`, neo `#addressbook/contact/<id>`. A 26 link (`#contact/<id>`, as in mails and notifications) opens the contact in neo too; neo then rewrites it to its own form. | d05, g01, g02 | intended |
| D5 | Wording only, same action and calls: delete question (26 "Are you sure you want to delete this item?", neo names the item), required field ("This field is required" / "Required field", both translated core strings), filter dialog title ("Filter" / "New filter"), link dialog ("Create link" + Ok / "Add link" + Cancel, Add), the CSV mapping text (neo still says "Group-Office", 26 "GroupOffice"). | d03, f01, fp01, l03, e02 | equivalent |
| D6 | neo's filter dialog starts with one empty condition row ("Field / Value"), 26 with none. | fp01 | intended |
| D7 | Export, all columns: both send `Contact/export` with every column and `background: true`; 26 passes the ids as `#ids` of a query, neo queries them first and sends them. Both answer "Export in progress"; neo's browser also got a file at once, 26's not (it notifies later). The column picker shows raw property names for columns without a label in both (`label \|\| name`); 26 sorts case-sensitively (labels first), neo case-insensitively. | e01 (comp7) | equivalent (file content not compared) |
| D9 | User settings sets (`User/set tasksSettings`): 26 sends `ifInState` and repeats the id, neo neither, so a neo settings write is never refused as stale. The scenario file removes both before comparing. | n01 | difference, decide (settings are per user; a stale write overwrites only the changed key) |
| D10 | Creating a linked note: 26 (GOUI note dialog) sends no `ifInState` and an empty multi-select custom field as `null`, neo sends `ifInState` and `[]`. Both save the note in the user's default note book (the dialog's default). | l02 (comp7) | equivalent payload; `ifInState` on create: data layer C1 |
| D8 | Import: 26 opens the file chooser at once (the selected book), neo first asks for the address book (the address book module's import dialog, not core). Upload and `Contact/importCSVMapping` are the same; the first lines of the mapping dialog show the same sections (the mapping itself was not run). | e02 | module difference (address book), not core |

Same in both (no difference found): multi-select with Ctrl+click and Shift+click (g01, the same 4 rows; the
detail stays on the first contact in both); arrow keys move the selection and the detail follows, Enter opens the
dialog (g02); delete of two rows with the Delete key, question and `Contact/set destroy` (g03); "2 selected"
toolbar on a multi-selection (r02; its actions: 26 merge, batch edit, delete; neo batch edit, star, merge, delete:
star is the address book's); dirty close asks "Are you sure you want to close this window and discard your
changes?" and "No" keeps the dialog (f02; 26 with a native `confirm`); Ctrl+Enter in a text field saves in neither
(f03; GOUI's Ctrl+Enter is card `20261217-111936-neo-core-form-details-from-goui-chips-ke`); Enter in a text field
saves in both (f04); a new e-mail row of a FormGroup (f05); the detail's edit button (d02); delete from the
detail's more menu, route back to `#addressbook`, no selection (d03); a collapsed detail section stays collapsed on
the next contact and after a reload (d04, the state is kept per user); the linked note in the detail and in the
link browser (l01); create a linked note from the add-link menu (l02, the same `Link/set`); link an existing item
by search (l03; 26 adds `description: ""`; the detail lists the two notes in another order: 26 Alpha, Beta, neo Beta, Alpha); unlink (l04, call); add a comment, the editor empties (m01); upload a
file in the detail's Files section (fi01); "Browse files" opens the file browser of the contact's new folder
(fi02; neo shows the folder path); a date custom field set in the dialog shows in the detail (cf01); the share
panel of an address book lists the same groups (s01, read only: no ACL change made); the grid search finds the 10
"Contact 1…" rows and clearing restores 55 (t01, the same `text` filter); the check list of task lists: a name
click shows only that list, the check box adds one, the name again narrows to it (n01, the N3 toggle of the notes
diff does not occur here); the users grid's row menu (r01: right click, Edit / Login as this user / Archive user /
Delete in both; neo also has a ⋮); batch edit of a custom field on two contacts (b01, the same
`Contact/set customFields`).

Module differences seen on the way (for the module diffs, not core): the contact detail's more menu (26 "Remove
from group", neo "Move to" and "Send e-mail"); the add-link menu lists module entity names raw in 26
(`AmdTanksOperation`, `SfInvoicesInvoice`, `RecruitmentCandidate`) and titles in neo, and neo lacks types whose
modules have no neo `linkTypes` yet (Payment order, External sharing, recruitment); the contact dialog has "Links 0"
in 26 and a Cancel button in neo.

Not reached: the column header menu (hide/show, group by), saving and applying a filter (fp01 opens the dialog
only), changing an ACL in the share panel, the variable filter panel, the Notifier beyond the toasts and questions
read in every scenario, tree drag and drop, and the GOUI-only screens of 26 (notes) for these components.

### Per scenario

| Scenario | Component | 26 = neo | Run |
|---|---|---|---|
| g01 Ctrl/Shift+click select | GridPanel | = (route D4) | comp1 |
| g02 arrow keys, Enter | GridPanel | = (route D4) | comp1 |
| g03 delete two rows | GridTrait | = (total U1) | comp1 |
| g04 Ctrl+A | GridTrait | ≠ K1 | comp2 |
| r02 "2 selected" toolbar | GridTrait | = | comp3 |
| f01 save without the required name | form.Dialog | ≠ K2 (26 bug) | comp2, comp7 |
| f02 change, Escape | form.Dialog | = | comp2 |
| f03 Ctrl+Enter | form.Dialog | = (neither saves) | comp1 |
| f04 Enter | form.Dialog | = | comp1 |
| f05 add an e-mail row | FormGroup | = | comp1 |
| d01 detail content | detail.Panel | = (queries classified above) | comp1 |
| d02 edit button | detail.Panel | = | comp1 |
| d03 delete from the more menu | detail.Panel | = (wording D5) | comp4 |
| d04 collapsed section | detail.Panel | = | comp4 |
| d05 26 deep link | detail.Panel, routes | = (D4) | comp4 |
| l01 link shown, link browser | Links | = | comp3 |
| l02 new linked note | Links | = (D10) | comp7 |
| l03 link an existing item | Links | = (wording D5, order) | comp5 |
| l04 unlink | Links | call =, question ≠ K4 | comp2 |
| m01 add a comment | Comments | = | comp3 |
| m02 delete a comment | Comments | ≠ K3 | comp5 |
| fi01 upload in the detail | Files | = | comp3 |
| fi02 Browse files | Files | = | comp3 |
| cf01 date custom field | custom fields | = | comp2 |
| s01 share panel of a book | SharePanel | = part (read only) | comp3 |
| t01 grid search | SearchButton | = | comp4 |
| fp01 new filter dialog | filter panel | = part (D5, D6) | comp5 |
| n01 task lists check list | NavGrid | = (D9) | comp6 |
| r01 users row menu | row menus | = | comp4 |
| b01 batch edit | BatchEditDialog | = (U3 in comp3) | comp7 |
| e01 export CSV | export | ≈ D7 | comp7 |
| e02 import CSV | import | = core, D8 module | comp6 |

### Upstream (GO 26 bugs)

- K2 `go.form.Dialog`: Save on an invalid form opens "An unexpected error occurred. Please contact your
  administrator." over the marked field, and the handler contains a `debugger;` statement
  (`go/core/views/extjs3/form/Dialog.js` around line 130). Fix: show nothing extra (or the rejection's `message`)
  when the rejection comes from `isValid()` / `onBeforeSubmit()`.
- U3 `go.form.BatchEditDialog`: Save with no field ticked sends `Entity/set` with an empty update per selected item.
- U1 (data layer): the grid total stays after a delete.

### Traps found

- 26 has no row ⋮ in several grids (System settings users) and none on comments: their menus open with a right click.
- ExtJS menus close on a click on an item with a submenu: open submenus by hovering (`openSub()`).
- GOUI menus in 26 are `.goui-dropdown`, not `.goui-menu`.
- neo's link button carries a count ("link 1"); neo menu items and buttons carry an icon ligature in their text
  ("deleteDelete"): match labels with an optional leading ligature (`label()`).
- The Files section's collapsed state is kept per user across runs and scenarios: expand it first (`expandFiles()`).
- neo's batch edit check box is visually hidden: click its label.
- A `page.waitForEvent()` promise that is never awaited (the click before it failed) crashes the runner with an
  unhandled rejection: attach `.catch(() => {})` at once.
- The main checkout's `views/neo/node_modules` can lose packages while another session reinstalls; a card worktree
  that symlinks it then fails to load `@playwright/test`. `rm node_modules` (the link), then `npm ci` in the worktree's `views/neo`
  makes it independent; `npm ci` through the link wipes the shared folder (docs/neo-testing.md).
