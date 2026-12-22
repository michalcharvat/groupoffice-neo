# Syncing neo-ui with GroupOffice master

The neo branch (`neo-ui`, pushed to the `neo` remote) follows GroupOffice `master` (`origin`). Core code stays the
same as upstream so updates stay simple: merge `origin/master` into neo regularly, for example after every
GroupOffice release. First done on 2026-11-24 (merge of 26.0.62).

**No database updates in core (owner decision 2026-11-24).** neo never adds an entry to
`www/go/core/install/updates.php` or a table or column to `www/go/core/install/install.sql`:
`git diff origin/master -- www/go/core/install` stays empty. GO counts the update queries by position, so a
neo-only core update breaks the next upstream merge and any database shared with upstream GroupOffice. A neo
feature that needs tables lives in a module with its own `install/` (example: `sf/workspaces` in sf-mono,
`docs/neo-workspace.md`), with per-user data hung on the User entity by the module (a `UserSettings`
property), not a `core_user` column.

**Upstream tables stay untouched, schema and data (owner decision 2026-11-27).** No columns, no entries in core or
upstream module `install/updates.php`, no neo data in `go_state` (the classic ExtJS state cache, which upstream
TRUNCATEs) or `core_setting`. neo may add its own `neo_*` tables; dropping them leaves a clean GroupOffice database
(back to classic). They have their own migrations, outside GroupOffice's update counting:

- Updates in `www/go/core/webclient/neo/install/updates.php` (`$updates['YYYYMMDDHHMM'][] = "SQL"` or a closure,
  only `neo_*` tables, never edit a committed entry, each safe to rerun: `IF NOT EXISTS`). The number of queries run is in `neo_schema` (core
  row `id = 1`, `module` NULL), not in `core_module.version`.
- A module ships its own in `views/neo/install/updates.php` (same format), counted in its own `neo_schema` row
  (`module = 'package/name'`, `legacy/name` for a module without package). See `docs/neo-core-components.md`
  "neo tables of modules".
- `go\core\webclient\neo\Schema::migrate()` runs the missing ones under a lock and clears the cache (`go()->clearCache()`, not
  `rebuildCache()`, which also resets the sync state in `core_change` of every entity). It runs on
  `Installer::EVENT_UPGRADE`, on every render of the neo page (`Neo::render()`, errors only logged), because a
  deploy without a version change runs no upgrade, and with `php cli.php core/Neo/migrate`. A fresh install has
  no neo tables until one of those runs.
- `php cli.php core/Neo/uninstall` drops every `neo_*` table (core and modules, matched by name) including `neo_schema`.
- Saving a neo user property through User/set also updates `core_user.modifiedAt` and records a User change, as
  every User property does (`tasksSettings` too); that is upstream metadata, not neo data.
- A neo user property is hung on User only while its table exists, so a request before the migration still works
  (without the property). Pattern: `docs/neo-core-components.md` "neo user settings".
- Tests: `tests/go/core/webclient/neo/SchemaTest.php`.

## Procedure

1. Work in a task worktree on a branch from `neo-ui`.
2. `git fetch origin`, then preview the conflicts with `git merge-tree --write-tree --name-only HEAD origin/master`.
3. `git merge --no-ff origin/master`. Merge, never rebase: the history of neo-ui is already pushed.
4. Submodules `www/views/goui/goui` and `www/views/goui/groupoffice-core`: take exactly origin/master's pointers
   (`git ls-tree origin/master www/views/goui/goui www/views/goui/groupoffice-core`). Don't stage the checkouts of the main checkout, which may be on
   other commits. After the merge check `git ls-files -s www/views/goui/goui www/views/goui/groupoffice-core`.
5. Resolve the conflicts (hot spots below), commit the merge with a message that lists them.
   If the merge moved a submodule pointer, refresh neo's copies of GOUI (next section) in a separate commit.
6. Build and test (see Checks), then hand the branch to the coordinator. Never push to `origin`; only the
   coordinator pushes to `neo`.

## Refreshing neo's copies of GOUI

neo builds and runs without `www/views/goui`. It keeps two copies from the GOUI submodules, each with the
commit it was copied from:

| Copy in `www/views/neo/resources` | Source | Commit noted in |
|---|---|---|
| `scss/go/goui-theme/_theme.scss` (GO tokens `--fg-main`, `--bg-low`, ..., light and dark) | `groupoffice-core/style/_theme.scss` | its header comment |
| `fonts/MaterialSymbolsOutlined.woff2` (icon font) | `goui/resources/iconfont/MaterialSymbolsOutlined.woff2` | `fonts/README.md` |

After a merge that changed `www/views/goui/goui` or `www/views/goui/groupoffice-core` (with both submodules
checked out at the new pointers):

1. Compare: `tail -n +5 www/views/neo/resources/scss/go/goui-theme/_theme.scss | diff -
   www/views/goui/groupoffice-core/style/_theme.scss` (the copy has a 4-line header) and `cmp
   www/views/neo/resources/fonts/MaterialSymbolsOutlined.woff2 www/views/goui/goui/resources/iconfont/MaterialSymbolsOutlined.woff2`.
   What upstream changed: `git -C www/views/goui/groupoffice-core diff <noted commit> HEAD -- style/_theme.scss`.
2. If they differ, copy the file again (keep the header) and write the new commit (`git ls-tree HEAD
   www/views/goui/groupoffice-core www/views/goui/goui`) into the header or `fonts/README.md`. A new or renamed
   token may need a change in neo's SCSS that uses it.
3. `npm run build-themes`, `npm run audit-styles` and `npm run audit-dark` in `www/views/neo` (a neo update can add light-only token defaults), then a browser check of icons and dark mode.

Don't point neo's SCSS back into `www/views/goui`: the submodules go when the classic client goes
(`docs/neo-switch.md` section 8).

It also keeps copies of classic Paper theme files (`views/Extjs3/themes/Paper`: Lato fonts, logo, module
icon fallback, filetype icons, notification image and sounds; list and commit in
`resources/images/README.md` and `resources/fonts/README.md`). After a merge that changed one of those
originals, copy it again the same way. Don't point neo, `go\core\webclient\Page` or server code back into
`views/Extjs3` or `views/goui`: `tests/go/core/webclient/PageTest.php` guards the PHP side.

## Conflict hot spots

- `CHANGELOG.md` stays identical to upstream's; neo-ui's own lines are in `CHANGELOG-neo.md` (split 2026-12-11, so
  the changelog no longer conflicts). A conflict there means a neo line went into `CHANGELOG.md`: take upstream's
  file and move that line to `CHANGELOG-neo.md`. Check: `git diff origin/master -- CHANGELOG.md` is empty.
- `CLAUDE.md`: neo moved sections verbatim to `docs/translations.md`, `docs/writing-tests.md`,
  `docs/goui-frontend.md` and `docs/encoded-business-modules.md`. Upstream changes in a moved section go to the
  matching docs file; changes in a section that is still in CLAUDE.md stay there. Verify that nothing of either
  side was lost:
  `python3 ~/Projects/go-skills/skills/claude-md-trim/scripts/check-lossless.py verify . --ref origin/master`
  and the same with `--ref HEAD^1` (after the merge commit). A line that upstream rewrote shows as lost against
  `HEAD^1`; that is expected. Keep CLAUDE.md under 12 KB.
- `www/go/core/controller/Search.php`, `www/go/core/model/Search.php`, `www/go/core/orm/Entity.php`: neo fixed the
  link and text filters under OR/NOT (EXISTS sub queries, `Search::queryNeedsGroupBy()`). Keep both sides; run
  `tests/go/core/orm/FiltersTest.php` and `tests/go/core/controller/SearchTest.php`.
- `www/go/core/language/*.php` (mostly `en.php`, `nl.php`): both sides append keys at the end. Keep the union and
  check for new duplicate keys (compare the count with both parents; some duplicates like `M`/`F` are old).
- Tests that both sides added under the same path (add/add): don't merge two unrelated test classes into one.
  Keep upstream's file and rename neo's (2026-11-24: neo's mention test became `CommentMentionTest.php`).
- `www/composer.lock`: upstream changes it often. Run `composer install` after the merge.
- `www/go/core/App.php`: neo adds `defineListeners()`, one line calling `go\core\webclient\neo\Schema::defineListeners()`
  (the upgrade hook and the neo user properties; App is the core module, so `Listeners::init()` calls it). If upstream
  adds its own `defineListeners()` to App, keep the neo line in it.

## Classic UI changes after a merge

The merge brings PHP, language files and `updates.php`, but a change in `views/extjs3`, `views/Extjs3` or
`views/goui` never reaches `views/neo`. After a merge, list what needs a neo port:

```bash
scripts/neo-port-check.sh -C <checkout>          # what the last merge of master (core) / 26.0.x (amd, sf) brought
scripts/neo-port-check.sh -C <checkout> A..B     # every such merge on the first-parent line in A..B
scripts/neo-port-check.sh -C <checkout> --delta  # also run each delta: line (see below)
```

It works in neo-ui and in the amd/sf neo worktrees (`~/Projects/groupoffice26-neo-{amd,sf}`). Per commit and
module it prints the classic files and the module's `views/neo/PORTING.md` (the map to the neo files); a module
without `views/neo` is reported as "no neo views yet". The last line is a summary; exit 1 means commits wait.
Upstream commits marked `Port-to: neo` (go:commit sets it on classic UI changes of modules with neo views)
are listed whatever the range, also before their merge ("not merged into neo yet"), until a neo commit records
them. The neo commit that ports one records it with `Ported-from: <full hash>` (or `Port-skipped: <full hash>
<reason>`) and drops out of the list. Workflow and session-start summary: go:port, section "Target neo".

Under each `views/extjs3` file of a module with neo views (not core, not GOUI, not the vendored `lib/`) a
`delta:` line gives the `scripts/neo-converter/delta.mjs` command for that commit. It converts the file before
and after the commit and lists the change config by config, the to-do of the follow-up
(`scripts/neo-converter/README.md`, "A later classic change"). `--delta` runs them; on the whole amd neo history
(429 files) that takes about 5 minutes, a merge that brought 82 commits about 2.

### Member port list (core, GOUI and modules)

`neo-port-check.sh` leaves out the core and GOUI, and lists modules per file. After every sync merge, also run
the member diff over the upstream side of the merge:

```bash
cd www/views/neo
node buildScripts/coreMemberDiff.mjs --merge <sync merge commit> --md /tmp/port-list.md   # merge-base(^1,^2)..^2
node buildScripts/coreMemberDiff.mjs --range <A>..<B> --md /tmp/port-list.md             # any upstream range
```

It covers the classic core (`go/core/views/extjs3`, `views/Extjs3/javascript`), the GOUI submodules (when the merge
moved a pointer; both commits must be in a local checkout of the submodule) and module `views/extjs3` / `views/goui`
files. For each changed file it lists the members (config options, methods, lifecycle methods with the changed lines),
events, JMAP calls, entity names and arguments, legacy routes, keys, t() strings and permission/phone/selection
branches that were added, changed or removed, with the neo side: the row of `docs/neo-core-map.md` for core and GOUI,
the module's `views/neo` otherwise. Members are per class (`Class#member`) and include private helpers and
lifecycle methods. The status per item is one of these:
- **needs a neo port**: added upstream, and neo has nothing of that name.
- **check the change**: changed upstream. The label says whether neo has a member of that name, has no same-named
  member, or the member is a lifecycle method.
- **in neo by name only: check**: the name occurs in neo, but only as a mention.
- **already in neo**.
- **removed upstream**: check whether neo still has it.
- **check: changed, no member-level item**: the extractor found no item, so read the diff.
- **not needed**: the map row is not needed, or the module has no neo views.

The output is a markdown checklist. A revision that does not resolve stops the run (exit 2). A submodule added or
removed in the range is only reported as a warning. The extraction needs `ast-grep` on the PATH (rules and how to add
one: `docs/neo-core-member-diff.md`, "Extraction rules").

Every unchecked item gets judged. Each "needs a neo port" item, and each change neo has to follow, goes on a board card
(the fix with a neo unit test, and an e2e test when it is user-visible). Group a class's items into one card. Matching
is by name, so "already in neo" can be wrong when the meaning changed: read the changed lines.

Example: the 2026-12-15 sync (`aed272fa70`) gives 2 files and 3 items to check. AppPasswordDialog `initFormItems`
gets `+ allowBlank: false` (at least one protocol). neo still accepts an app password without a protocol, so it needs a
port (card `20261217-111325-neo-core-app-password-requires-a-protoco`). maildomains `createMailboxesTab` /
`createAliasTab` rename the entities `Mailbox`/`Alias` to `MailBox`/`MailAlias`. neo already uses the new names, so
there is nothing to do. The 2026-12-12 sync (`e436224adb`) gives 6 files. Its "needs a neo port" items were ported by
that sync under other names: PasswordGeneratorField `getGeneratedPasswordLength` (`PasswordGeneratorField.mjs:105`)
and the email `sendfailure` event with its smime listener (the `sendFailure` composer plugin hook). That is why each
item is judged by hand.

Upstream's `.github/workflows/semgrep.yml` and `scripts/semgrep.sh` scan with `groupoffice.yml`; neo-ui adds
`--config scripts/semgrep/neo.yml` to both. When the merge conflicts there, keep upstream's change and the neo config.

## Checks

The merge usually brings database updates and a new `www/version.php`. Don't upgrade the shared dev database
(`groupoffice` on go-db) from a task: the :8026 and :8027 containers still run the old code. Test on a copy:

- Clone the database in go-db (`CREATE DATABASE groupoffice_<name>`, `mariadb-dump groupoffice | mariadb
  groupoffice_<name>`, a DB user of its own with grants on it only; the db26 copies of `groupoffice` and
  `groupoffice_neo` are stale since 2026-12-17), APFS-clone the data folder
  (`cp -Rc ~/Projects/docker/groupoffice26-neo/data <dir>/data`) and render a config with that `db_name` and the clone's own DB user and password (`db_host` go-db).
- Run a container from the `go-php:8.4` image on network `go-infra` (go-db, also for PHPUnit) with the worktree's
  `www`, the module repos (business, nuw) from `~/Projects/groupoffice26/www/go/modules`, sf from
  `~/Projects/groupoffice26-neo-sf` and amd from `~/Projects/groupoffice26-neo-amd` (see "sf and amd modules for
  neo" below), the config, the
  data folder, and for PHPUnit `tests/` at `/usr/local/share/src/tests`, `www/` at `/usr/local/share/src/www` and
  `rendered/tests-config.go26.php` (from `~/Projects/go-docker`) over `tests/config.php`. Claim the cloned
  database, the container and `go-db:groupoffice_phpunit` on the board: in the `install` and `upgrade` modes (the
  default run) `tests/bootstrap.php` drops and creates the test config's `db_name` (it must start with
  `groupoffice_phpunit`, see `docs/neo-testing.md`), so a run on a shared name breaks another task's run. Copy `passwordHashCost = 4` from `tests/config.php` into the test
  config, or the three password hash cost tests fail.
- In the container: `composer install` in `/var/www/html`, then `php cli.php core/System/upgrade` as `www-data`.
  Its last step clears the cache through the URL of the cloned database (localhost:8026), which the container
  can't reach, so it prints "Failed to clear cache". Rebuild it in the container instead with a small PHP script
  (as `www-data`, from `/var/www/html`): require `vendor/autoload.php`, then
  `\go\core\App::get()->rebuildCache()`. Restart the container afterwards to clear APCu.
- GOUI bundles of modules from other repositories (amd, business, sf, nuw; mounted from `~/Projects/groupoffice26`
  or, for amd and sf, from their neo worktrees)
  contain the GroupOffice version in their imports (`index.js?v=26.0.61`). After a version bump the classic client
  then loads GOUI twice and logs `Cannot redefine property: capitalize` (2026-11-24: `nuw/projectsdsgvo`). That
  is a stale build of that repository, not a merge error; it goes away when that repository is built again.
- Builds on the host: `git submodule update --init www/views/goui/goui www/views/goui/groupoffice-core`; `npm
  install` in `www` (esbuild, sass and the GOUI dependencies) and the Sass loop of `scripts/install-npm.sh` for
  the classic stylesheets; `npm run build` in `www/views/goui` and in every `go/modules/community/*/views/goui`;
  `npm install` and `npm run build-themes` in `www/views/neo`. `scripts/install-npm.sh nodev` fails in a worktree (`npm ci` with a lock file
  that includes business modules), and the dts step of the dev mode fails on a stray `~/Projects/node_modules`;
  run the build steps by hand instead. Revert `www/package-lock.json` if `npm install` changed it.
- PHPUnit: the `core` suite and the tests of the modules that conflicted, run as `www-data` with
  `../www/vendor/bin/phpunit` from `/usr/local/share/src/tests`.
- Browser smoke test as neotest on `localhost:<port>` (never :8027): start page, Notes, Files, Email, Calendar, and
  the classic client via `?webclient=classic`.
- Test coverage of neo after the merge: `npm run coverage` in `www/views/neo`, with `GO_URL` of the test
  instance and `NEO_E2E_MODULES` as in the baseline run (docs/neo-test-coverage.md), and compare with the baseline
  there: the suite outcome first (failed specs count less), then covered and total code lines per core folder. A
  drop in covered lines points to tests the merge broke or bypassed; a drop in the percentage alone can be new
  untested code. Upstream changes to a module without coverage get a card.
- Codex review of the resolution: compare the merge with both parents (`git diff HEAD^1 HEAD -- <files>` and
  `git diff HEAD^2 HEAD -- <files>`), so a discarded upstream change shows too, and include uncommitted docs.
- Clean up afterwards: remove the container, the cloned databases and the data copy.

## sf and amd modules for neo (2026-11-25, amd 2026-11-27)

sf-mono and amd-mono each have a branch **`neo`** for module work that needs the neo core. `26.0.x` ships with
plain GroupOffice 26.x, so neo-only commits (a module's `views/neo`, code that calls neo-only APIs) go to `neo`
only, never to `26.0.x`.

| Repo | Branch `neo` from | Worktree | Mounted in the neo container at | Today on `neo` |
|---|---|---|---|---|
| sf-mono | `26.0.x`, 2026-11-25 | `~/Projects/groupoffice26-neo-sf` | `go/modules/sf` | `sf/workspaces` (uses `openWindow(windowId, hash, {key, items})` / `isWindowClosed()` and the central no-cache rule in `www/.htaccess`) |
| amd-mono | `origin/26.0.x` (`f456b1287`), 2026-11-27 | `~/Projects/groupoffice26-neo-amd` | `go/modules/amd` | nothing neo-only yet; the neo ports start with `amd/crew` |

- The neo container (`groupoffice26-neo`, `~/Projects/go-docker/docker-compose.go26neo.yml`, not in git there)
  mounts both worktrees read-only. `~/Projects/groupoffice26/www/go/modules/{sf,amd}` (container `groupoffice26`
  and other sessions) stay on `26.0.x`. After changing a mount, `docker compose -f docker-compose.go26neo.yml up -d`
  in `~/Projects/go-docker` recreates the container.
- Files git doesn't carry have to be copied into a new worktree: amd `dms/vendor/` (Composer packages of
  `dms/composer.json`, copied from the 26.0.x checkout; `composer install` in `dms/` does the same).
- Keep `neo` current by merging `26.0.x` into it in the worktree (`git fetch origin && git merge origin/26.0.x`),
  never the other way. A fix that is not neo-only (PHP backend, ExtJS) is made on `26.0.x` and reaches `neo` with
  the next merge.
- Pushing `neo` to the `origin` of the module repositories needs the owner's go each time a branch is pushed for the first time (sf:
  pushed as `origin/neo`; amd: not pushed yet).
- The 13 workspaces commits up to `58a4ea577` are on sf `26.0.x` already (owner: leave them, the module is off by
  default).
