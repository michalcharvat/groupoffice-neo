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
