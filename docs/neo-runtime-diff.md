# neo runtime diff: the same story in the classic client and in neo

A module's e2e specs prove what they assert. The runtime diff asks something else: does neo do **the same** as
GO 26 when a user does the same thing? It runs every scenario of a module in both clients and compares what reached
the server and what the user sees. Pilot: notes (`go/modules/community/notes/views/neo/RUNTIME-DIFF.md`, evidence in `views/neo/test-results/runtime-diff/notes-final`).

## One instance, both clients

The neo branch keeps the classic client: `?webclient=classic` renders it for that page (`docs/neo-switch.md`). A
go-cards card therefore serves GO 26's client (ExtJS shell + the module's GOUI bundle) and neo **on one database and
one server**: the same rights and settings, and no server difference can hide in the result. The data is seeded again
before every scenario and client, so both start from equal data with other ids; the comparison uses names. Before using it, check that the
module's `views/goui` and its backend equal master (`git diff --stat master HEAD -- <module>`); for notes they are
identical, and the GOUI bundle the card serves is byte-identical to the one `:8026` serves.

Card setup (once per card, the files are gitignored build output, copied from the main checkout):

```sh
# build output the classic client needs in a card worktree $W (main checkout $M = ~/Projects/groupoffice26-neo/www)
cd $M && find . -path ./node_modules -prune -o -type d -path '*views/goui/dist' -print | while read d; do mkdir -p "$W/$d"; rsync -a "$d/" "$W/$d/"; done
cp $M/views/Extjs3/themes/Paper/style.css $M/views/Extjs3/themes/Paper/htmleditor.css $W/views/Extjs3/themes/Paper/
cp $M/go/modules/community/addressbook/views/extjs3/themes/default/style.css $W/go/modules/community/addressbook/views/extjs3/themes/default/
cp $M/go/modules/community/oauth2client/views/extjs3/themes/default/style.css $W/go/modules/community/oauth2client/views/extjs3/themes/default/
# neo: node_modules link and themes (docs/neo-testing.md)
cd $W/views/neo && rmdir node_modules && ln -s $M/views/neo/node_modules node_modules && npm run build-themes
```

Without `style.css` the classic page is an error page ("filemtime(): stat failed").

## Run

```sh
# run all scenarios of a module against card port 8030 (max 3 e2e runs at a time)
cd www/views/neo && ~/.claude/scripts/e2e-slot.sh env NEO_CREDENTIALS=$HOME/Projects/groupoffice26-neo/www/views/neo/test/credentials.local \
  node e2e/diff/runtimeDiff.mjs --scenarios ../../go/modules/community/notes/views/neo/e2e/runtimeDiff.scenarios.mjs --url http://localhost:8030/
```

Options: `--only id,id`, `--clients classic,neo`, `--out <dir>` (default `views/neo/test-results/runtime-diff/<module>`,
gitignored), `--headed`. `--url` is required and must be a go-cards card (`http://localhost:8030`-`8039`): the run
changes data (a test user, books, notes), so the dev instances `:8026` / `:8027` and every other host are refused.
A run of the 38 notes scenarios takes about 35 minutes.

Core data layer: `e2e/diff/core.scenarios.mjs` (address book, notes, groups, tasks). Core components (grid, dialog, detail, links, comments, files, custom fields,
share panel, search, filters, check list, row menus, batch edit, import/export): `e2e/diff/components.scenarios.mjs`. `node e2e/diff/protocol.mjs <run dir> [--entities A,B] [--only id]` writes
`<id>/protocol.md`: per request the protocol arguments (paging, total, `#ids`, `ifInState`, changes) and what the
client fetched in the 15 s after a push (`ctx.info('pushAt', Date.now())`) or after its own first `/set`.

Output per scenario: `<id>/classic.json` and `<id>/neo.json` (every captured JMAP request and response, the semantic
calls, observations, end state, URL, errors), `<id>/diff.json`, screenshots `<id>-<client>-end.png`; and
`results.json` / `results.md` for the run.

## What is compared

- **Semantic calls**: every `/set` and custom method with its arguments and whether it failed (`=> FAILED`), in order
  and with repeats; every `/query` with filter and sort, counted once (stores reload); on the scenario file's
  `module.entities`. `/get` and `/changes` are evidence only (caching differs). Filters are canonical: an `AND` of
  conditions with distinct keys is merged into one object, `AND` / `OR` conditions are sorted. Ids become names
  (`Note:Alpha note`): the method's own entity for `id`, `ids`, `update`, `destroy`, the key for `…Id`/`…Ids`
  (`defaultNoteBookId` → NoteBook, the longest entity name the key ends with), `entity` for custom methods such as
  `User/setActiveItem {entity, id}`; records the run made are named from the `/set` responses. State preconditions
  (`ifInState`, `sinceState`) keep their presence as `<state>`, not their value. Dropped: volatile keys (`position`,
  `limit`, dates, `aclId`), empty `create`/`update`/`destroy` (classic sends them), `isAscending: true` and a trailing
  ascending `id` tie-breaker in sorts (JMAP defaults). Creates become `#new1`, `#new2`, ordered by payload.
- **End state**: what the scenario file's `state()` reads after the run, by name (no ids).
- **Observations**: what the scenario observes in the UI (`ctx.observe(key, value)`): texts, lists, enabled
  states, the route with ids as names. Layout is not compared: observe what a user can do or read, not where it is.

Changes (everything but queries) are also compared in order: the same calls in another order are DIFFERENT
(`order` in `diff.json`). A failed call carries `=> FAILED <type>` and so never equals a successful one.

SAME = no difference in all three. DIFFERENT lists the differences in `diff.json`; each one is then classified by
hand (neo bug / intended / 26 bug / equivalent) in the module's `RUNTIME-DIFF.md`. CHECK = no difference, but a page
error, a failed request or a request still open after 10 s (an incomplete trace): look before calling it SAME.
ERROR = a client could not do a step (the scenario's control is missing or the driver is wrong).

Two exceptions are the scenario file's, listed in `diff.json` and in the report: `module.ignore`
(`[{call: RegExp, client, reason}]`, a call classified once for all scenarios, only in that client's trace, never a
failed one) and
`module.equivalent(method, args)` (removes payload differences with the same result, e.g. a server default sent
explicitly).

## Scenario file

`views/neo/e2e/runtimeDiff.scenarios.mjs` of the module exports:

| Export | |
|---|---|
| `module` | `{name, entities}` |
| `users` | `{admin: 'admin_', user: 'prefix' or {username, password}}`: credential prefixes in the credentials file, or a user `prepare()` makes |
| `prepare({api})` | once per run (admin API): test user, rights, custom fields |
| `seed({api})` | before every scenario and client: the same data again; returns `{ids, names}`. Delete only what the run made (notes: books named `RD …` or made by the test user; a foreign book visible to the test user stops the run) |
| `state({api, names})` | the end state, by name |
| `scenarios` | `[{id, title, rows, phone, user, setup({api, ids}), steps(ctx) or classic(ctx) + neo(ctx), state}]`; `user` logs this scenario's browser in as another user (a credentials prefix); `ctx.api.user` stays the file's user |

`ctx`: `client`, `page`, `api` (`api.admin`, `api.user`: JMAP over a Bearer token), `ids`, `names`, `dialogs` (native `alert`/`confirm` texts so far; the runner answers them with Cancel), `route(hash)`,
`goto(url)` (a full page load), `observe(key, value)`, `shot(label)`, `wait(ms)`. Write the story once in `steps`
with a small driver per client (notes: `driver(ctx)`), so the two clients do the same user actions.

## Traps found in the pilot

- **Evidence holds every request and response**: the runner writes it with every non-empty value under a key like
  `password`, `CSRFToken` or `securityToken` replaced by `<redacted>`, and compares such values by presence only.
  Form bodies and query strings of legacy calls (`security_token=…`) are redacted too. Besides JMAP and uploads the
  runner records legacy calls (`index.php?r=`, the route in `query`) and each start of the push stream (`sse.php`,
  `stream: true`, the watched types in `query`; the stream itself is not read).
  A scenario's `state()` must not return a password either (notes labels the fixture passwords).
- **SAME is about what was observed**: a scenario that does not reach part of a behaviour proves nothing about that
  part. Say so in the report (`= part`).
- **neo's JMAP runs in the App SharedWorker.** Playwright reports no SharedWorker traffic; the runner reads it through
  a browser CDP session (`Network` domain on the worker target). An attached session keeps the old worker alive over a
  page load and the new page then hangs on "Loading...": use `ctx.goto()`, which detaches first and loads
  `about:blank` in between (a fresh document). Browser-level auto-attach, which could hold a new worker until its
  network capture is on, needs flattened CDP sessions that Playwright can't address; so the new worker is attached when
  it appears, and its very first request can in theory be missed (it would show as a classic-only query).
- **neo updates lists by push**, a moment after the call: read lists until two reads agree (`stable()` in the notes
  file), or a fresh book seems missing.
- **neo's virtual grid keeps hidden rows** with old content in the DOM: read visible rows only
  (`checkVisibility()`), or rows appear twice.
- **neo takes focus a moment after a click** (the worker sets it): type into the field itself (`fill()`), not with
  `keyboard.type()` right after the click.
- Escape closes the note dialog in both clients, also with a picker open.
- 26's Markdown editor `textarea` is covered by its own layer: `focus()` it.

## Traps of the core scenarios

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
