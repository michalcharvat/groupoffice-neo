# neo card tests: browser check, PHPUnit

## Browser check of a neo card

The browser check of a card is a Neural Link spec: write or extend one and run it against the card's go-cards
instance (`~/.claude/scripts/go-card.sh up <card id>`, see "go-cards" below).
The spec acts like a user and asserts on component state (records, `hidden`, `disabled`, `text`), not on CSS
or DOM structure. Ad-hoc DOM Playwright scripts and screenshots are only for visual checks (layout, styles).

- Where: a module's own `views/neo/e2e/*.spec.mjs` (the reference specs: `community/notes`, `addressbook`,
  `tasks`), core shell specs in `www/views/neo/e2e/`. Helpers and how to write one: `docs/neo-neural-link.md`.
- Run, from the card worktree's `www/views/neo` (needs `node_modules` there: a symlink to the main checkout's,
  which go-cards mounts at the same path; and `npm run build-themes` once: without `resources/css` and
  `dist` the layout breaks and clicks time out in every spec; when `build-themes` fails in a worktree ("Cannot find package
  'autoprefixer'" through the symlinked node_modules), copy `resources/css`, `resources/theme-map.json`,
  `resources/theme-hooks.json` and `dist` from the main checkout: without the two JSON files no theme CSS loads at all,
  cells have no size and clicks fail with "element is not visible" / "outside of the viewport"):

  ```sh
  # run the neo browser specs against the card's go-cards instance (port printed by go-card.sh up), at most 3 runs at a time
  ~/.claude/scripts/e2e-slot.sh env GO_URL=http://localhost:8030/ NEO_CREDENTIALS=/Users/mcharvat/Projects/groupoffice26-neo/www/views/neo/test/credentials.local npm run e2e
  ```

  Use the card's own port: on another port the specs run against another card's instance, and without `GO_URL`
  against the dev instance :8027. Always `http://localhost:<port>`, never `127.0.0.1` (the license refuses it). One
  spec: append `-- <file name>` or `-- -g "<test title>"` to that whole command. amd/sf specs: add
  `NEO_E2E_MODULES=<folder>` after `env` (colon separated list of module folders); for an amd/sf card that is the
  card's worktree (`/Users/mcharvat/Projects/groupoffice26-neo-amd/.claude/worktrees/task-<id>`), since test discovery
  skips `.claude` worktrees under the main module checkout.
- `Cannot find package '@playwright/test' imported from …/e2e/playwright.config.mjs` on every spec means the
  `node_modules` the config resolves has no `@playwright/test`; it is never caused by a spec or a module folder.
  On 2026-12-17 every sf spec of the coverage baseline failed this way: `npm install` in a card worktree whose
  `node_modules` was the symlink to the main checkout's rewrote the shared folder mid-run and left the package as an
  npm temp folder (`node_modules/@playwright/.test-*`). The amd specs ran before that and loaded.
  - Never run `npm install` / `npm ci` through the symlink: `rm node_modules` (the link) first, then install; the
    worktree then has its own copy. If the shared one is broken, restore it with `npm install` in the main
    checkout's `www/views/neo` after `board claim neo-node_modules`.
  - After `go-card.sh up`, `node_modules` in the worktree can be an empty directory (a mount point), and `ln -s`
    then puts the link *inside* it. Link it with
    `rmdir node_modules && ln -s /Users/mcharvat/Projects/groupoffice26-neo/www/views/neo/node_modules node_modules`;
    if the link already landed inside, `test -L node_modules/node_modules && rm node_modules/node_modules` first.
    `ls -la node_modules` must show a link (`node_modules -> …`), not a directory.
- A spec deletes what it creates, also when it fails (`test.afterEach` with `cleanUp()`, which deletes only items whose name starts with the test's unique prefix): the card's
  database is a clone that lives as long as the card, and a spec must also pass on a second run.
- A spec that changes the App worker before the login (`attachPageSharedAppWorker()` + `worker.evaluate()`, e.g.
  registering a test module) loses it when the user's language differs from the browser's: the login then loads a
  new page with a new worker (`apps/go/app.mjs`) and `worker.evaluate()` hangs. Set the browser `locale` to the
  user's language (`test.use({locale: 'en-GB'})` for neotest, `en_gb`; neoadmin is `en`), as
  `e2e/moduleReplacesBadgeColor.spec.mjs` does.
- Clear the GO cache of a card (e.g. after a new module or custom field): through the card's own web server, which
  needs a signed token:

  ```sh
  # clear the GO cache of go-cards card $ID on port $PORT (both printed by go-card.sh up)
  docker exec -u www-data -w /cards/$ID/www go-cards sh -c 'T=$(php -r "require \"GO.php\"; echo go\\core\\util\\Crypt::createInternalToken(\"clearcache\");") && curl -fsS -H "X-GO-Cache-Token: $T" http://localhost:'$PORT'/install/clearcache.php' && echo cleared
  ```
- A card runs with `$config['debug'] = true`, and then legacy controllers (`index.php?r=…`) skip their
  `security_token` check (`AbstractController::checkSecurityToken()`). A spec of legacy calls proves nothing there
  (`e2e/legacySecurityToken.spec.mjs`): set `debug` false in the card's own `~/Projects/docker/go-cards/<id>/config.php`
  for that run (it belongs to the card alone) and back afterwards. The file is bind-mounted into the container, and
  most editors (and `sed -i`) replace it, which the mount does not see: remount after each change with
  `docker exec go-cards card-mount down <id> && ~/.claude/scripts/go-card.sh up <id>`.
- Form fields: `expectReadableFloatedLabels(page, rootId)` (`e2e/neuralLink.mjs`) fails when a floated inline label
  under a dialog is drawn smaller than 75 % of its input text, sits off the outline or is wider than the outline's gap. It measures the drawn size
  (`getBoundingClientRect()`), because a `transform: scale()` leaves the computed `font-size` unchanged; neo's own
  float (70 % of 14px) once made every filled dialog's labels 9.8px. Core spec: `e2e/floatedLabels.spec.mjs`.
- Report the run (passed specs, a failed one with its error) in the card's evidence.
- The default test timeout is 45 s (`e2e/playwright.config.mjs`), so a hanging test frees its e2e slot soon. A test
  that needs longer (above ~30 s under `NEO_COVERAGE`) sets `test.setTimeout()` as its first line; amd/sf specs were
  not timed when the default came down from 90 s (2026-12-17). Run large sets in batches (one project folder or a few
  files per `e2e-slot.sh` call) and select files by path (`e2e/foo.spec.mjs`,
  `go/modules/community/notes/views/neo/e2e/notes.spec.mjs`): the filter is a regular expression over the absolute
  path, so a bare word also matches the worktree name and a `../../` prefix matches nothing.
- Parity of a whole module with GO 26 (the same user story in the classic client and in neo, JMAP calls and end
  state compared): the runtime diff runner, `docs/neo-runtime-diff.md`.
- What no test runs yet (unit and e2e JS coverage per file, core folder and module): `npm run coverage`,
  `docs/neo-test-coverage.md`.

## Pitfalls found by the full-suite triage (2026-12-17)

- The App worker handle of `attachPageSharedAppWorker()` (take it from `neuralLink.mjs` / `go-neo-e2e`, not from
  neo.mjs directly) is a browser CDP session: close it before the page navigates. A handle left open made the
  *next* test fail in ~50 ms with "CDP connection closed" under `NEO_COVERAGE` (five specs in a row of the full run).
  The fixture `appWorkerHandles` now closes leftovers at the end of each test.
- Two taps (or clicks) on the same spot within the double-click time are one double click: `GO.button.Button`
  runs no action on its second click (`isRepeatClick`, GOUI allowFastClick). A spec that toggles a button off and on
  again waits past it (`e2e/mobileList.spec.mjs`).
- Configured column widths are dp: assert `Math.round(width * dp)` (dp = root font size / 10; neoadmin runs Compact,
  dp 0.864), not the raw number (`e2e/gridHideHeaders.spec.mjs`, `e2e/gridColumnWidths.spec.mjs`).
- A grid's DOM text is no proof of its rows: neo hides unused pool rows (`display: none`) with the text of the
  record they showed last, and the empty text is CSS (`data-empty-text`). `toContainText()` on a grid sees the
  hidden rows and never the empty text. Count `.<row cls>:visible` and assert the `data-empty-text` attribute;
  a row locator takes `:visible` too (`e2e/templates.spec.mjs`, `tests/gridEmptyAfterRows.test.mjs`).
- Grid state reaches the server 2 s after a change (`State.mjs` SERVER_DELAY), and on load the server copy wins: a
  spec that reloads to check kept state calls `flushServerState()` in the App worker first
  (`e2e/gridFreezeColumns.spec.mjs`).
- A view that redraws after its data arrives (calendar) drops touches on the old nodes: wait until it stays the same
  after every period change or edit, not only after the first load (`calendarPhone.spec.mjs`).
- go-cards: e-mail accounts cloned from the dev DB pointed at `greenmail-neo`, which go-cards can't reach;
  `go-card.sh template` now rewrites them to the shared `go-greenmail` (same ports, any login). A card made from an
  older template: `UPDATE em_accounts SET host = IF(host = 'greenmail-neo', 'go-greenmail', host), smtp_host = IF(smtp_host = 'greenmail-neo', 'go-greenmail', smtp_host)`.
- go-cards: under ~20 parallel requests the Docker Desktop shared folder at times refuses a directory
  ("RecursiveDirectoryIterator(…/go/core/views/extjs3): Failed to open directory", reproduced with curl alone). The
  dev module's translation export walks the source tree and hits it while the System settings cards load;
  `e2e/settingsDetails.spec.mjs` retries the export once and prints why.
- Known open failures (board cards): `e2e/coreGapsInvoices.spec.mjs` header check box (card 20261217-224453),
  `comments.spec.mjs` edit/delete flake (card 20261217-224503).
- iOS Safari has no `touch-action: pan-down`, so neo's Gesture addon takes another path there (a pull-only claim with a
  touchmove listener on the list). Chromium never runs it: emulate it with
  `page.addInitScript(() => { const s = CSS.supports.bind(CSS); CSS.supports = (...a) => !/pan-down/.test(a.join(' ')) && s(...a) })`
  before `login()` (email.spec.mjs "iOS"). GO's fix of that path: `src/main/Gesture.mjs` (2026-12-19).

## Specs under load (four e2e slots busy, 2026-12-18)

With every slot busy a JMAP request of a card took 2 s and more, and the specs that passed alone failed:
- Wait for a server answer longer than the 5 s default of `expect`: a push or a pull reload plus the list's
  reload took longer (`toBeVisible({timeout: 15_000})`; a push alone took over 15 s once, so 30 s for one,
  `calendarPhone.spec.mjs`, `notesPhone.spec.mjs`).
  `openModule()` waits 40 s for the module's view (its first open loads code and data).
- Before a touch or a drag on a view that redraws after its data, wait with `drawn(page, locator, message)`
  (`go-neo-e2e`): the markup unchanged over 300 ms. Wait first for an item of the period (seed one): an empty grid
  drawn before the events arrive is stable too, and so is the old period after a change.
- neo's drag sensor arms a touch after 200 ms of holding still (`touchDelay`). A CDP touch scroll that awaits
  `touchStart` before its first `touchMove` can exceed that, and the scroll becomes a long press that drags the
  item: send the first move together with the touch (`touchDrag()` in `calendarPhone.spec.mjs`).
- The server queues requests: a list load still on its way can be answered after a later JMAP fixture and show it
  without a push. Before a "not there yet" check wait for the load itself (`store.isLoading` false and the rows of
  the asked filter, `notesPhone.spec.mjs`).
- The calendar's schedule list (`ListView`) undoes a scroll for 500 ms after `goto()` (`PIN_MS`). A spec that
  scrolls in that time can leave the list blank; wait until `pinned` is gone or expired (`calendarPhone.spec.mjs`).
- A row a test swiped open closes when a late push of the test's own fixtures redraws the list: make the fixtures
  before the module loads them. Tap a disabled action at its place (`page.touchscreen.tap()`): `Locator.tap()` waits
  for an enabled, uncovered target up to the test timeout (`notesPhone.spec.mjs`).
- go-cards itself hung for ~5 min once (every card port and even `ls /var/log/apache2` inside the container): a
  run in that time fails at login (`page.goto: net::ERR_ABORTED`). Wait for `curl http://localhost:<port>/` to
  answer before rerunning.

## Legacy module specs: what the instance needs (2026-12-18, card M09)

- **zpushadmin**: every `zpushadmin/device/*` route loads Z-Push. Without the submodule
  (`git submodule update --init www/go/modules/community/activesync/Z-Push`, then `composer install --no-dev` in its
  `src` inside go-cards) the routes fail and `zpushadmin.spec` skips. The spec makes its device with
  `zpushadmin/device/submit` (Z-Push registers real ones); Z-Push has no state for it, so Resync answers "has failed".
- **customcss** is not installed in the template DB: install it as root
  (`\GO::session()->runAsRoot(); \GO\Base\Model\Module::install('customcss')` in `php -r` after `require "GO.php"` in the
  card's `www`; `Module/install` over JMAP does not take legacy modules), then clear the card's cache. Its spec writes
  the style sheet: without a `style.css` the server answers its example text, which the restore then saves as a file.
- **site**: `site/content/*` needs the `defaultsite` module; sites cannot be deleted, so `site.spec` keeps one site
  "e2e site" in the card DB.
- **summary** News: `RssFeed::validate()` fetches the feed (public addresses only); without internet on the server the
  test skips after its refusal part.
- Two runs on one port share `e2e/test-results/<port>` and one run's cleanup deletes the other's traces: give each
  its own `--output <dir>`.

# PHPUnit in neo cards

A card gets its own PHPUnit database `groupoffice_phpunit_<date>_<time>_<8 hex of sha1(card id)>` on go-db from
`go-card.sh up` (granted to the card's DB user; `go-card.sh rm` drops it). Run tests only through `card-phpunit`:

```sh
# run a test of card $ID against its own test database (default bootstrap-install: fresh install, about a minute)
docker exec go-cards card-phpunit $ID go/core/webclient/neo/SchemaTest.php
```

- After the first install, `--bootstrap bootstrap-none.php` reuses the database. `SchemaTest` passes only with
  the install bootstrap: with `bootstrap-none.php` `testUserWithoutRowGetsDefaultsAndRowOnSave` fails (a
  `neo_tasks_user_settings` row already exists; not investigated, 2026-11-29).
- The "Could not relax InnoDB flushing" lines are expected: the card's DB user has no `SUPER`.
- Until 2026-12-17 cards ran in one `neo-card-*` container each (`neo-card-container.sh`, now retired) on the
  shared dev DB `groupoffice_neo` (then on db26).

## Calendar specs: what cannot be set up through JMAP (2026-12-18)

- **Invitations**: an internal invitation reaches the invitee only through the IMIP mail scan. `calendarHelpers.mjs`
  `invitation()` instead stores an event in the user's own calendar with an external organizer and the user as a
  needs-action participant (keyed by user id): that is what the inbox filter, the badge and the answer buttons use.
- **"New invitation" / "Invitation updated" alerts** come only from the `ScanEmailForInvites` cron (mail), so no spec.
- **Webcal calendars**: `Calendar/set` downloads `webcalUri` on save, and the HTTP client refuses non-public hosts
  (`Invalid URI` for 127.0.0.1), so specs check the request the dialog sends, not a stored webcal calendar.
- **A new event without a range** takes the `defaultDuration` preference; when it is unset (All day) the event has no
  time. Specs that expect a time set `defaultDuration: 'PT1H'` with `setPrefs()` and reload the app.
- A calendar created over JMAP without `includeInAvailability` starts with `'none'`, and its creator is subscribed even
  with `isSubscribed: false` in the create: send the first, update the second after the create.

## Guard

`tests/bootstrap.php` refuses to run (exception before any query) unless the final `db_name` matches
`groupoffice_phpunit[a-z0-9_]*`. Install, upgrade and the "Using existing database" message use that name instead
of a hardcoded `groupoffice_phpunit`. Test suites with their own bootstrap (e.g. sf `aiassistant/tests/integration`) don't
pass through it and still read the web config: don't run them on a card.

Why: on 2026-11-29 (card L5) tests ran with a config that required the container's `config.php` and
`bootstrap-none.php`; `SchemaTest::testUninstallDropsOnlyNeoTables` dropped and recreated every `neo_*` table on
`groupoffice_neo`, and the rows of `neo_tasks_user_settings` and `neo_sf_tours_tour_client` were lost.

# go-cards: one container for all cards (the card setup since 2026-12-17)

Replaced one `neo-card-*` container per card (~350 MB each, all on the shared dev DB `groupoffice_neo`).
`neo-card-cleanup.sh <id>` runs `go-card.sh rm <id>` when it removes an accepted card.

- `go-infra` (`~/Projects/go-docker/docker-compose.go-infra.yml`, always up): `go-db` (MariaDB 10.11,
  127.0.0.1:33100, root password in `~/Projects/docker/go-infra/root.env`), `go-mailpit` (UI/API
  http://localhost:8025, SMTP `go-mailpit:1025`), `go-greenmail` (`go-greenmail:3025/3143`). Network `go-infra`.
- `go-cards` (`docker-compose.go-cards.yml`): one Apache (MaxRequestWorkers 24, mem_limit 3g), a vhost per card
  on 127.0.0.1:8030-8039. `~/.claude/scripts/go-card.sh` (one run at a time, flock):
  - `template`: copies the dev DB `go-db:groupoffice_neo` into `go-db:gocard_template` (mail settings → go-mailpit) and
    drops its auth tokens, clones its data dir (without log/cache) to `~/Projects/docker/go-cards/_template` (~15 s).
  - `up <id>`: own database `gocard_<sfx>` + DB user with grants on it and on `groupoffice_phpunit_<sfx>`, data
    dir cloned with `cp -c` (APFS, no extra space), own PHP session dir, vhost, `core/System/upgrade`; prints URL,
    PHPUnit, CLI (~25 s). A failed `up` removes the card again.
  - `rm <id>`: vhost, mounts, both databases, DB user, data dir. `ls`: cards and ports.
- How one container serves different checkouts: the host repos are mounted at their host paths, and
  `card-mount` (runs as root in the container, needs CAP_SYS_ADMIN) bind-mounts the card's `www` to
  `/cards/<id>/www` and its amd/sf, vendor and node_modules (read-only) and `config.php` on top of it. A failed
  mount unmounts everything again; `down` unmounts lazily and only `rmdir`s, so it can never delete a source. The bind mounts exist only in
  the container; on the host only empty, gitignored mount points appear. `__DIR__` stays under `/cards/<id>`, so GO
  finds the card's modules. The entrypoint mounts all cards again after a restart.
- APCu is shared by all vhosts, but GO prefixes every APCu key with `db_name`, so cards with their own databases
  don't mix caches.
- PHPUnit: `docker exec go-cards card-phpunit <id> <path>`, never a plain `phpunit` in the container:
  `tests/bootstrap.php` hardcodes `/tmp/phpunit` and deletes it on install, so `card-phpunit` gives each run a
  private mount namespace with the card's `phpunit-tmp` as `/tmp`, then runs PHPUnit as www-data.
- e2e: wrap runs in `~/.claude/scripts/e2e-slot.sh <cmd>`, at most 3 at a time (`E2E_SLOTS`, flock: a crashed run frees
  its slot); Chrome is the memory
  hog, not the cards. Specs that read mail in the shared mailpit must filter by recipient (API search `to:<addr>`).
- Dev instances (since 2026-12-17): `groupoffice26` (:8026) and `groupoffice26-neo` (:8027) use go-db (databases
  `groupoffice` and `groupoffice_neo`, DB users `go26` and `go26neo` with grants on their own database only; the
  rendered configs in `~/Projects/go-docker/rendered/`) and also join network `go-infra`. They send mail to
  go-mailpit (core settings `smtpHost` go-mailpit, `smtpPort` 1025, like the card template).
- Test databases outside go-cards are on go-db too: PHPUnit of :8026 uses `groupoffice_phpunit` (user `go26test`,
  grants on that database only, `rendered/tests-config.go26.php`); module DB tests
  (`~/.claude/scripts/neo-coord/run-module-db-tests.sh`) use user `gotest` (only `*_test_*` databases, credentials in
  `~/.config/go-tests/go-db.env`). `neo-coord/go-db-test-user.sh` creates both users and rotates their passwords.
- db26 is stopped (2026-12-17). Its volume keeps the stale copies of `groupoffice`/`groupoffice_neo` and the old
  scratch and `*_test_*` databases; `docker compose -f docker-compose.go26.yml --profile db26-backup up -d db26`
  starts it again. Don't read its copies as current data.
- sf/rtm in cards: `go-sockudo` shares go-cards' network namespace (`docker-compose.go-cards.yml`), with one app per
  card port (`go-card-8030` … `go-card-8039`, `config/sockudo/go-cards.json`). `go-card.sh up` sets the card's rtm
  settings: host `localhost`, `port` 6001 (PHP, inside go-cards), `wsPort`/`wssPort` = the card port; `apache.conf`
  proxies the browser's websocket `/app/` on every card port to go-sockudo. Cards made before this keep the dev
  app of :8027: their browser still reaches sockudo-neo, but their PHP reaches go-sockudo, which does not know that
  app, so server pushes fail until `go-card.sh rm` + `up`. Each open websocket holds one of the 24 Apache workers.
- GarbageCollection of the dev instances: `~/.claude/scripts/go-dev-gc.sh` daily at 03:15 (launchd
  `local.go-dev-gc`, log `~/Library/Logs/go-dev-gc.log`); only that job, since the containers run no cron.
- Not moved yet: db68 (the 6.8 dev instance; about 370 files of the 6.8 module tests use `127.0.0.1:33068` and clone
  its `groupoffice`, so moving it means changing those harnesses) and the 6.8 e2e stacks `db68e`/`dbmcp` (owner
  decides, as for the 68c/68m/68r compose files). `new-instance.sh` and `docker-compose.template.yml` still render an
  own DB per instance (owner WIP uncommitted there). The old per-instance mailpit `groupoffice26-mailpit` (:8126)
  is no longer used. The gosync e2e stack (`amd/sync/tests/e2e/stack`) never restarts its DBs; it is a throwaway
  master/replica pair per run and can keep its own.
