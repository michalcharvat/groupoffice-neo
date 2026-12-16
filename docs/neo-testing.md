# neo card tests: browser check, PHPUnit

## Browser check of a neo card

The browser check of a card is a Neural Link spec: write or extend one and run it against the card container.
The spec acts like a user and asserts on component state (records, `hidden`, `disabled`, `text`), not on CSS
or DOM structure. Ad-hoc DOM Playwright scripts and screenshots are only for visual checks (layout, styles).

- Where: a module's own `views/neo/e2e/*.spec.mjs` (the reference specs: `community/notes`, `addressbook`,
  `tasks`), core shell specs in `www/views/neo/e2e/`. Helpers and how to write one: `docs/neo-neural-link.md`.
- Run, from the card worktree's `www/views/neo` (needs `node_modules` there: a symlink to the main checkout's,
  which the card container mounts at the same path; and `npm run build-themes` once: without `resources/css` and
  `dist` the layout breaks and clicks time out in every spec):

  ```sh
  # run the neo browser specs against the card container (port from neo-card-container.sh)
  GO_URL=http://localhost:8030/ NEO_CREDENTIALS=/Users/mcharvat/Projects/groupoffice26-neo/www/views/neo/test/credentials.local npm run e2e
  ```

  Always `http://localhost:<port>`, never `127.0.0.1` (the license refuses it). One spec: `npm run e2e -- <file name>` or
  `npm run e2e -- -g "<test title>"`. amd/sf specs: add `NEO_E2E_MODULES=/Users/mcharvat/Projects/groupoffice26-neo-amd` (colon
  separated list of module folders).
- A spec deletes what it creates, also when it fails (`test.afterEach` with `cleanUp()`, which deletes only items whose name starts with the test's unique prefix): the card container
  shares the dev database `groupoffice_neo`.
- A spec that changes the App worker before the login (`attachPageSharedAppWorker()` + `worker.evaluate()`, e.g.
  registering a test module) loses it when the user's language differs from the browser's: the login then loads a
  new page with a new worker (`apps/go/app.mjs`) and `worker.evaluate()` hangs. Set the browser `locale` to the
  user's language (`test.use({locale: 'en-GB'})` for neotest, `en_gb`; neoadmin is `en`), as
  `e2e/moduleReplacesBadgeColor.spec.mjs` does.
- A card container has its own cache: a custom field another card's spec creates meanwhile in the shared DB
  (sf/smartemailing's `e2e se …` contact field) is unknown to it, and a save fails with "Property '…' doesn't exist"
  (addressbook: "ContactDialog to close after save"). It is not a regression: clear the container's cache through its
  own web server, which needs a signed token, and run again:

  ```sh
  # clear the GO cache of card container $C (name from neo-card-container.sh)
  docker exec -u www-data $C sh -c 'cd /var/www/html && T=$(php -r "require \"GO.php\"; echo go\\core\\util\\Crypt::createInternalToken(\"clearcache\");") && curl -s -H "X-GO-Cache-Token: $T" http://localhost/install/clearcache.php'
  ```
- The card container runs with `$config['debug'] = true`, and then legacy controllers (`index.php?r=…`) skip their
  `security_token` check (`AbstractController::checkSecurityToken()`). A spec of legacy calls proves nothing there
  (`e2e/legacySecurityToken.spec.mjs`): run it on a container with a copy of `rendered/config.go26neo.php` that sets
  `debug` false, mounted over `/var/www/html/config.php` (change that `-v` line in a copy of `neo-card-container.sh`;
  never edit the shared rendered config).
- Form fields: `expectReadableFloatedLabels(page, rootId)` (`e2e/neuralLink.mjs`) fails when a floated inline label
  under a dialog is drawn smaller than 75 % of its input text, sits off the outline or is wider than the outline's gap. It measures the drawn size
  (`getBoundingClientRect()`), because a `transform: scale()` leaves the computed `font-size` unchanged; neo's own
  float (70 % of 14px) once made every filled dialog's labels 9.8px. Core spec: `e2e/floatedLabels.spec.mjs`.
- Report the run (passed specs, a failed one with its error) in the card's evidence.

# PHPUnit in neo card containers

A neo board card gets its test container from `~/.claude/scripts/neo-card-container.sh <card id>`. Its web
config (`config.go26neo.php`) points at the shared dev database `groupoffice_neo` on db26, so PHPUnit must never
use that config.

## Setup (since 2026-11-29)

- The script creates the card's own database `groupoffice_phpunit_<date>_<time>_<8 hex of sha1(card id)>` on db26
  (as root inside db26, from its own environment) and grants it to user `groupoffice` (with `_` escaped, since it is
  a wildcard in a database grant). `neo-card-cleanup.sh <id>` drops it, revokes the grant and warns when it can't.
- It mounts the card's `tests/` (for amd/sf cards the main neo checkout's) at `/usr/local/share/src/tests`, links
  `/usr/local/share/src/www` to `/var/www/html`, and mounts a rendered test config
  (`~/Projects/docker/neo-cards/<id>/tests-config.php`) over `tests/config.php`. That config requires the web config
  for host, user and password and sets the card's `db_name`, `/tmp/phpunit` as file storage and
  `passwordHashCost = 4`.
- Run as `www-data`; the default `bootstrap-install.php` drops, creates and installs the card database (about a
  minute):

  ```sh
  # run a test in the card container against the card's own test database
  docker exec -u www-data -w /usr/local/share/src/tests neo-card-<id, 40 chars> ../www/vendor/bin/phpunit go/core/webclient/neo/SchemaTest.php
  ```

  After the first install, `--bootstrap bootstrap-none.php` reuses the database. `SchemaTest` passes only with
  the install bootstrap: with `bootstrap-none.php` `testUserWithoutRowGetsDefaultsAndRowOnSave` fails (a
  `neo_tasks_user_settings` row already exists; not investigated, 2026-11-29).
- The "Could not relax InnoDB flushing" lines are expected: user `groupoffice` has no `SUPER`.
- Containers made before 2026-11-29 have no `tests/` mount: remove the container and run the script again.

## Guard

`tests/bootstrap.php` refuses to run (exception before any query) unless the final `db_name` matches
`groupoffice_phpunit[a-z0-9_]*`. Install, upgrade and the "Using existing database" message use that name instead
of a hardcoded `groupoffice_phpunit`. Test suites with their own bootstrap (e.g. sf `aiassistant/tests/integration`) don't
pass through it and still read the web config: don't run them in a card container.

Why: on 2026-11-29 (card L5) tests ran with a config that required the container's `config.php` and
`bootstrap-none.php`; `SchemaTest::testUninstallDropsOnlyNeoTables` dropped and recreated every `neo_*` table on
`groupoffice_neo`, and the rows of `neo_tasks_user_settings` and `neo_sf_tours_tour_client` were lost.

# go-cards: one container for all cards (built 2026-12-16, not the default yet)

Replaces one `neo-card-*` container per card (~350 MB each, all on the shared dev DB `groupoffice_neo`). Switching
workers over (and moving the ports to 8030-8039) is for the owner to schedule when no card runs on the old setup.

- `go-infra` (`~/Projects/go-docker/docker-compose.go-infra.yml`, always up): `go-db` (MariaDB 10.11,
  127.0.0.1:33100, root password in `~/Projects/docker/go-infra/root.env`), `go-mailpit` (UI/API
  http://localhost:8025, SMTP `go-mailpit:1025`), `go-greenmail` (`go-greenmail:3025/3143`). Network `go-infra`.
- `go-cards` (`docker-compose.go-cards.yml`): one Apache (MaxRequestWorkers 24, mem_limit 3g), a vhost per card
  on 127.0.0.1:8040-8049. `~/.claude/scripts/go-card.sh` (one run at a time, flock):
  - `template`: dumps `groupoffice_neo` from db26 into `go-db:gocard_template` (mail settings → go-mailpit) and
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
- Not moved yet: db26/db68*/dbmcp and the other app instances (they need a restart; 68c/68m/68r wait for the owner),
  sockudo (rtm in a card still points at localhost:6001), a scheduled GarbageCollection in the dev instances. The
  gosync e2e stack (`amd/sync/tests/e2e/stack`) never restarts its DBs; it is a throwaway master/replica pair per
  run and can keep its own.
