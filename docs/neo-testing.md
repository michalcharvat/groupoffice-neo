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
  `dist` the layout breaks and clicks time out in every spec):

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
- Parity of a whole module with GO 26 (the same user story in the classic client and in neo, JMAP calls and end
  state compared): the runtime diff runner, `docs/neo-runtime-diff.md`.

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
  rendered configs in `~/Projects/go-docker/rendered/`) and also join network `go-infra`. db26 keeps stale copies of
  both databases as a backup: don't read or change them.
- Not moved yet: on db26 the PHPUnit and module test databases outside go-cards (`groupoffice_phpunit` of :8026, `*_test_*`, user `gotest`,
  `run-module-db-tests.sh`), db68*/dbmcp (68c/68m/68r wait for the owner); the dev instances still send mail to
  their own mailpit; sockudo (rtm in a card still points at localhost:6001), a scheduled GarbageCollection in the dev instances. The
  gosync e2e stack (`amd/sync/tests/e2e/stack`) never restarts its DBs; it is a throwaway master/replica pair per
  run and can keep its own.
