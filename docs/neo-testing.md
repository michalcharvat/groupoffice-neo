# PHPUnit in neo card containers

Browser tests (Playwright with the Neural Link, `www/views/neo/e2e/`): `docs/neo-neural-link.md`.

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
