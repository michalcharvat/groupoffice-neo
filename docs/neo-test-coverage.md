# neo test coverage: how to measure it, the baseline, the plan

Goal (owner, 2026-12-17): everything in neo covered by tests, core and modules. The coverage report is the map of
what no test runs; the cards below turn it into tests of behaviour, not into tests that call methods to raise a
number.

## Run it

```sh
# unit tests only (mocha, about 20 s) + report
cd www/views/neo && npm run coverage

# unit + every e2e spec against a go-cards instance (core, community, legacy, amd and sf specs; hours: ~30 s a test)
~/.claude/scripts/e2e-slot.sh env GO_URL=http://localhost:8030/ \
  NEO_CREDENTIALS=/Users/mcharvat/Projects/groupoffice26-neo/www/views/neo/test/credentials.local \
  NEO_E2E_MODULES=/Users/mcharvat/Projects/groupoffice26-neo-amd:/Users/mcharvat/Projects/groupoffice26-neo-sf \
  npm run coverage

# only some specs: arguments after `--` go to `playwright test`; --no-unit keeps the last unit run
~/.claude/scripts/e2e-slot.sh env GO_URL=http://localhost:8030/ NEO_CREDENTIALS=... npm run coverage -- --no-unit -- --project=modules notes

# only the report again, from coverage/raw
npm run coverage -- --report
```

A run reports what it measured: `npm run coverage` without `GO_URL` reports the unit part only, even when an
older `raw/e2e` is there (its offsets may belong to older sources); `--no-unit` and `--report` read the parts on
disk. The command exits non-zero when a part failed or did not start, after writing the report.

Needs what the e2e specs need (docs/neo-testing.md): `node_modules` in `www/views/neo` and `mocha` in
`www/node_modules` (symlinks to the main checkout's in a worktree), `npm run build-themes` once, the card's own
port. A failing test does not stop the run: the report uses what ran, and the run says which command failed.

Output in `www/views/neo/coverage/` (gitignored):

- `report.md`: totals, core folders ranked by the number of modules that import them, modules (notes, then
  community, legacy, amd, sf; largest uncovered part first).
- `files.md`: every file, `report.json`: every file with its uncovered functions (`name:line`), the input of a
  coverage card.
- `raw/unit`, `raw/e2e`: V8 coverage JSON.

## How it measures

- **Unit**: mocha runs with `NODE_V8_COVERAGE` (Node's own V8 block coverage, no c8 or nyc needed).
- **e2e**: the auto fixture `coverage` in `e2e/neuralLink.mjs` (`e2e/coverage.mjs`, on only with `NEO_COVERAGE`,
  which `npm run coverage` sets) takes the coverage of every test: the page's main thread through
  `page.coverage`, and GO's SharedWorker App worker, where the GO classes run, through a CDP connection of its own
  to Chrome's debugging port (9200 + the last two digits of the GO port: the cards :8030-8039 get their own ports,
  so run one coverage run per instance at a time). Each new SharedWorker of the test's context is attached paused
  and gets precise coverage before its first statement; before each navigation of the page its counts are taken
  and it is let go (an attached worker can keep the next page waiting), the next worker is attached again. Without
  `NEO_COVERAGE` the fixture is not registered and the specs run as before. Playwright's own browser CDP session can't do this: it refuses the non-flat auto-attach and
  doesn't hand out the child sessions of the flat one.
- **Mapping**: `buildScripts/coverage.mjs` maps script URLs to files (`/views/neo/…` and `/go/modules/…` and
  `/modules/…` to `www/`, `/go/modules/amd|sf/…` to the amd and sf checkouts; `NEO_COVERAGE_AMD`,
  `NEO_COVERAGE_SF` override them), and file URLs of the unit run of any checkout by their part from `www/` on.
- **Code line**: a line with a JS token (acorn); comments and blank lines don't count. **Covered**: the innermost
  V8 range at the line's first token ran. **Function covered**: its body ran. Every `.mjs` of `src`, `apps` and
  every module's `views/neo` counts, without `e2e`, `tests` and `.test.mjs`; a file nothing loads is 0 %.
- Limits: a module that is only imported has its top-level lines (imports, class configs) covered, so the line
  percentage flatters files that are loaded but never used; the function percentage is the stricter number.
  Only the fixture's own page and its context count: a second page or a fresh context that a spec opens (a public
  link, a second user) does not. A SharedWorker that ends on its own during a test takes its counts with it.
  Measure on an instance with `$config['debug'] = true` (every go-cards card): without it GO serves the minified
  build (`/views/neo/build.php/…`), whose offsets don't fit the sources; the report leaves those scripts out and
  says so.
  `core/dev` (developer demo pages) is in the report but not in the plan.

## Baseline (2026-12-17)

Run on 2026-12-17 against go-cards :8038 (a clone of the neo dev database), neo-ui at `4a17adcb21`: the mocha unit
tests (1,807 passing, 3 failing in `tests/moduleBulkDelete.test.mjs`) and every e2e spec of core, community,
legacy, amd and sf (540 tests in 1.9 h: 277 passed, 111 failed, 41 skipped, 111 did not run after a failure in a
serial group). A failing spec still counts what ran before it fails. Two things make the e2e numbers of some
modules lower than their specs would give:

- **sf**: all 61 sf specs that ran failed before their first step with `Cannot find package '@playwright/test'
  imported from …/e2e/playwright.config.mjs`, also from the main checkout, so the sf e2e numbers come only from
  what the shell loads (every module's `Index.mjs`, settings cards, start page). Not an sf problem: another
  session's `npm install` through a symlinked `node_modules` had broken the shared `www/views/neo/node_modules`
  during the run (sf runs last), restored at 13:56 (docs/neo-testing.md). After that the ntfy, chat and invoices
  documents specs passed on a card instance; the full sf coverage run is still to be done.
- **amd**: 26 amd specs failed on the card's data or timing (timeouts waiting for a view or a deleted row);
  their numbers are partial.

The "files run" column counts files of which at least one line ran.

### Totals

| part | files | files run | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|---|
| core | 468 | 464 | 56166 | 54.0 | 57.5 | 74.1 | 64.5 |
| community | 239 | 222 | 24027 | 25.1 | 54.5 | 59.7 | 41.1 |
| legacy | 130 | 129 | 16791 | 20.8 | 35.2 | 42.9 | 23.6 |
| amd | 1565 | 1242 | 137069 | 0.0 | 54.4 | 54.4 | 40.0 |
| sf | 902 | 605 | 80926 | 0.0 | 34.5 | 34.5 | 19.4 |
| all | 3304 | 2662 | 314979 | 12.6 | 48.8 | 52.6 | 38.9 |

### Core folders (ranked by the number of modules that import them)

| rank | folder | modules | files | files run | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|---|---|---|
| 1 | core/(src root) | 136 | 35 | 35 | 3487 | 75.1 | 61.2 | 87.1 | 87.0 |
| 2 | core/form | 124 | 65 | 65 | 8834 | 72.4 | 67.3 | 83.8 | 77.6 |
| 3 | core/jmap | 118 | 2 | 2 | 771 | 65.0 | 75.1 | 86.6 | 86.2 |
| 4 | core/button | 99 | 2 | 2 | 104 | 98.1 | 89.4 | 100.0 | 100.0 |
| 5 | core/grid | 91 | 18 | 18 | 2804 | 82.3 | 83.5 | 93.4 | 92.7 |
| 6 | core/systemsettings | 87 | 19 | 19 | 1449 | 51.6 | 81.2 | 84.2 | 69.9 |
| 7 | core/data | 87 | 6 | 6 | 684 | 91.8 | 76.9 | 97.7 | 95.3 |
| 8 | core/view | 82 | 9 | 9 | 1565 | 40.3 | 58.2 | 64.3 | 53.3 |
| 9 | core/modules | 79 | 4 | 4 | 841 | 52.2 | 55.4 | 70.9 | 57.3 |
| 10 | core/detail | 71 | 14 | 14 | 1609 | 64.8 | 78.3 | 86.8 | 71.3 |
| 11 | core/component | 64 | 19 | 19 | 1235 | 70.4 | 70.6 | 82.7 | 70.3 |
| 12 | core/filter | 53 | 6 | 6 | 1205 | 54.7 | 53.9 | 75.4 | 63.7 |
| 13 | core/links | 41 | 16 | 16 | 1492 | 45.2 | 68.0 | 72.3 | 54.5 |
| 14 | core/menu | 30 | 5 | 5 | 566 | 72.8 | 62.0 | 80.0 | 71.9 |
| 15 | core/list | 29 | 11 | 11 | 1686 | 76.0 | 85.8 | 94.5 | 94.0 |
| 16 | core/toolbar | 27 | 1 | 1 | 97 | 69.1 | 78.4 | 92.8 | 86.7 |
| 17 | core/import | 19 | 5 | 5 | 801 | 13.7 | 11.2 | 21.5 | 8.6 |
| 18 | core/tree | 18 | 3 | 3 | 1221 | 94.8 | 56.3 | 95.5 | 89.7 |
| 19 | core/pdf | 15 | 3 | 3 | 554 | 59.7 | 67.1 | 74.0 | 65.6 |
| 20 | core/chart | 15 | 2 | 2 | 148 | 91.2 | 97.3 | 97.3 | 95.2 |
| 21 | core/map | 11 | 2 | 2 | 357 | 45.9 | 82.9 | 88.8 | 90.5 |
| 22 | core/alerts | 10 | 5 | 5 | 670 | 17.5 | 59.6 | 60.3 | 47.9 |
| 23 | core/permissions | 10 | 3 | 3 | 571 | 54.3 | 49.0 | 66.9 | 56.0 |
| 24 | core/dialog | 10 | 2 | 2 | 160 | 39.4 | 39.4 | 55.6 | 55.6 |
| 25 | core/export | 8 | 1 | 1 | 75 | 44.0 | 74.7 | 74.7 | 100.0 |
| 26 | core/customfields | 7 | 18 | 18 | 2551 | 34.8 | 41.0 | 53.9 | 39.7 |
| 27 | core/emailtemplate | 7 | 3 | 3 | 228 | 20.6 | 44.7 | 54.4 | 23.3 |
| 28 | core/groups | 6 | 7 | 7 | 514 | 28.6 | 71.4 | 71.4 | 44.3 |
| 29 | core/preview | 5 | 4 | 4 | 436 | 93.6 | 46.1 | 93.6 | 78.8 |
| 30 | core/main | 3 | 41 | 37 | 6364 | 35.4 | 45.8 | 66.6 | 65.0 |
| 31 | core/users | 3 | 6 | 6 | 605 | 19.8 | 41.7 | 46.1 | 25.3 |
| 32 | core/scheduler | 3 | 4 | 4 | 469 | 92.3 | 74.4 | 94.2 | 94.4 |
| 33 | core/util | 3 | 4 | 4 | 168 | 83.9 | 19.0 | 98.8 | 93.5 |
| 34 | core/login | 3 | 2 | 2 | 142 | 19.7 | 0.0 | 19.7 | 5.0 |
| 35 | core/comments | 2 | 3 | 3 | 185 | 70.3 | 91.9 | 91.9 | 73.7 |
| 36 | core/tab | 2 | 2 | 2 | 62 | 48.4 | 100.0 | 100.0 | 90.9 |
| 37 | core/usersettings | 1 | 8 | 8 | 899 | 20.8 | 76.2 | 78.1 | 61.3 |
| 38 | core/board | 1 | 4 | 4 | 208 | 33.7 | 45.2 | 45.2 | 10.8 |
| 39 | core/smtp | 1 | 3 | 3 | 208 | 54.8 | 0.0 | 54.8 | 12.5 |
| 40 | core/dev | 0 | 77 | 77 | 6603 | 39.3 | 28.8 | 60.6 | 20.9 |
| 41 | core/(apps) | 0 | 5 | 5 | 2164 | 19.2 | 62.6 | 63.6 | 52.3 |
| 42 | core/cron | 0 | 3 | 3 | 275 | 23.3 | 32.4 | 45.5 | 37.8 |
| 43 | core/defaultpermissions | 0 | 2 | 2 | 227 | 18.9 | 38.3 | 38.3 | 24.0 |
| 44 | core/pdftemplate | 0 | 2 | 2 | 179 | 22.3 | 0.0 | 22.3 | 0.0 |
| 45 | core/navigation | 0 | 3 | 3 | 168 | 91.7 | 82.7 | 97.0 | 89.5 |
| 46 | core/search | 0 | 1 | 1 | 165 | 41.2 | 47.9 | 47.9 | 6.3 |
| 47 | core/license | 0 | 1 | 1 | 146 | 17.8 | 0.0 | 17.8 | 0.0 |
| 48 | core/oauth | 0 | 2 | 2 | 106 | 38.7 | 17.0 | 38.7 | 0.0 |
| 49 | core/model | 0 | 3 | 3 | 49 | 100.0 | 100.0 | 100.0 | – |
| 50 | core/tools | 0 | 1 | 1 | 32 | 40.6 | 100.0 | 100.0 | 100.0 |
| 51 | core/plugin | 0 | 1 | 1 | 27 | 44.4 | 51.9 | 70.4 | 50.0 |

### After the coverage cards

Each card reruns `npm run coverage` (unit + every e2e spec) on its own instance and adds its scope here; baseline
from the table above.

| card | scope | files | code lines | unit % | e2e % | either % | functions either % | run |
|---|---|---|---|---|---|---|---|---|
| C02 | core/form, baseline | 65 | 8834 | 72.4 | 67.3 | 83.8 | 77.6 | 2026-12-17, :8038 |
| C02 | core/form, after | 67 | 9221 | 81.1 | 76.5 | 90.8 | 86.2 | 2026-12-17, :8030, 592 e2e tests: 467 passed, 64 failed (none of the card's; comments attach selector fixed), 54 skipped, 7 not run; details `docs/neo-test-coverage-c02.md` |

### After C07: core shell (2026-12-17)

Unit + the 14 shell specs on the card instance :8034 (loginFlows, mainViewTabs, systemSettingsModules, globalSearchKeys,
mainLayoutShortcutsOffline, gouiShellDetails, moduleDeepLinks, moduleRights, moduleRootRoutePhone, moduleTabsScroll,
moduleGuards, phoneNavSettings, transportErrors, settingsDetails; the e2e queue allowed no full run). The folder
baseline is from a full run of the same day (unit + every e2e spec). 31 e2e tests: 29 passed, moduleRights failed
(its `jmap()` waits behind System settings' legacy calls on go-cards), moduleTabsScroll failed once and passed alone.
`core/main` is mostly wrappers of third-party editors and libraries (HtmlEditor, EditorJs, Leaflet, SignaturePad,
MarkdownEditor) that module specs drive, which this run did not include: the scope stays below the target. Checklist:
docs/neo-test-coverage-c07.md.

| folder | code lines | either % | functions either % | baseline either / functions % |
|---|---|---|---|---|
| core/login | 142 | 81.7 | 70.0 | 19.7 / 5.0 |
| core/(apps) | 2267 | 80.9 | 78.6 | 66.6 / 58.0 |
| core/modules | 900 | 79.8 | 73.3 | 72.2 / 59.5 |
| core/search | 222 | 93.2 | 66.7 | 91.0 / 56.7 |
| core/navigation | 168 | 97.0 | 92.1 | 97.0 / 92.1 |
| core/main | 6469 | 55.4 | 53.0 | 62.4 / 59.4 (full run) |
| scope | 10168 | 65.1 (unit 37.7, e2e 48.4) | 62.0 | 65.8 / 60.7 (the plan's baseline: 9844 lines, older sources; the folder rows above are from a later full run) |

### After C03: core data layer (2026-12-17)

Unit + the core, community and legacy e2e specs on the card instance (no amd/sf specs; `phoneListModules.spec.mjs`
left out: under `NEO_COVERAGE` it hung 20 min with idle browsers; since the triage card 20261217-181529 it runs in
~10 min: the App worker handles a test leaves open are closed by the fixture, docs/neo-testing.md). The sources grew since the baseline (Entity/changes
follow-up in JmapStore), hence more code lines. Checklist: docs/neo-test-coverage-c03.md.

| folder | code lines | unit % | e2e % | either % | functions either % | baseline either / functions % |
|---|---|---|---|---|---|---|
| core/jmap | 907 | 93.3 | 74.2 | 96.7 | 98.5 | 86.6 / 86.2 |
| core/data | 991 | 96.3 | 85.0 | 96.3 | 95.0 | 97.7 / 95.3 |
| scope (jmap + data) | 1898 | 94.8 | 79.8 | 96.5 | 96.6 | 91.8 / 90.7 |

### Modules (notes, then community, legacy, amd, sf; largest uncovered first)

| module | files | files run | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|---|
| community/notes | 13 | 12 | 1213 | 26.4 | 90.5 | 90.5 | 80.3 |
| community/calendar | 51 | 49 | 7885 | 21.3 | 65.8 | 67.3 | 54.0 |
| community/addressbook | 28 | 27 | 3280 | 28.8 | 56.5 | 62.2 | 43.1 |
| community/marketplace | 12 | 12 | 1628 | 14.3 | 17.4 | 24.8 | 9.0 |
| community/tasks | 29 | 28 | 2688 | 35.5 | 64.4 | 70.3 | 45.2 |
| community/maildomains | 20 | 20 | 1816 | 36.9 | 62.5 | 62.9 | 39.6 |
| community/marketplaceserver | 19 | 19 | 1481 | 25.3 | 50.5 | 59.7 | 22.4 |
| community/syncfusion | 4 | 3 | 641 | 8.7 | 18.3 | 19.0 | 5.1 |
| community/bookmarks | 9 | 9 | 822 | 18.2 | 42.0 | 50.7 | 23.7 |
| community/multi_instance | 3 | 2 | 360 | 16.7 | 0.0 | 16.7 | 0.0 |
| community/otp | 6 | 6 | 443 | 18.5 | 40.9 | 43.3 | 32.5 |
| community/davclient | 3 | 3 | 275 | 34.9 | 24.4 | 44.0 | 25.7 |
| community/oauth2client | 6 | 4 | 211 | 32.7 | 0.0 | 32.7 | 0.0 |
| community/ldapauthenticator | 3 | 2 | 172 | 26.2 | 0.0 | 26.2 | 0.0 |
| community/dokuwiki | 3 | 2 | 123 | 24.4 | 0.0 | 24.4 | 0.0 |
| community/emailfavorites | 3 | 3 | 131 | 0.0 | 37.4 | 37.4 | 9.4 |
| community/imapauthenticator | 3 | 2 | 102 | 33.3 | 0.0 | 33.3 | 0.0 |
| community/serverclient | 2 | 0 | 67 | 0.0 | 0.0 | 0.0 | 0.0 |
| community/wopi | 3 | 3 | 109 | 30.3 | 30.3 | 45.0 | 11.1 |
| community/oidc | 3 | 2 | 93 | 39.8 | 0.0 | 39.8 | 0.0 |
| community/apikeys | 3 | 2 | 86 | 46.5 | 0.0 | 46.5 | 0.0 |
| community/pwned | 2 | 1 | 41 | 31.7 | 0.0 | 31.7 | 0.0 |
| community/comments | 3 | 3 | 66 | 51.5 | 54.5 | 75.8 | 33.3 |
| community/pdfeditor | 1 | 1 | 29 | 0.0 | 48.3 | 48.3 | 0.0 |
| community/dev | 2 | 2 | 37 | 27.0 | 35.1 | 62.2 | 0.0 |
| community/jitsimeet | 2 | 2 | 57 | 24.6 | 75.4 | 75.4 | 40.0 |
| community/history | 3 | 3 | 171 | 24.0 | 95.3 | 95.3 | 70.0 |
| legacy/email | 53 | 53 | 8098 | 18.6 | 29.6 | 35.9 | 17.7 |
| legacy/files | 24 | 24 | 3216 | 23.5 | 53.9 | 58.8 | 37.8 |
| legacy/sieve | 10 | 10 | 1297 | 16.8 | 4.6 | 19.5 | 2.0 |
| legacy/site | 8 | 8 | 1251 | 16.7 | 28.6 | 37.2 | 16.1 |
| legacy/smime | 11 | 11 | 758 | 24.5 | 17.5 | 33.5 | 17.7 |
| legacy/summary | 12 | 12 | 1152 | 28.7 | 62.8 | 64.6 | 43.0 |
| legacy/zpushadmin | 4 | 4 | 332 | 18.1 | 56.9 | 56.9 | 28.9 |
| legacy/sync | 3 | 3 | 200 | 33.5 | 10.0 | 43.5 | 45.8 |
| legacy/reminders | 3 | 3 | 345 | 15.4 | 87.2 | 87.2 | 72.2 |
| legacy/customcss | 2 | 1 | 142 | 76.8 | 0.0 | 76.8 | 50.0 |
| amd/invoices | 143 | 77 | 17605 | 0.0 | 23.6 | 23.6 | 13.0 |
| amd/catalog | 212 | 168 | 19924 | 0.0 | 55.2 | 55.2 | 40.1 |
| amd/pms | 109 | 69 | 11632 | 0.0 | 44.5 | 44.5 | 35.1 |
| amd/iot | 44 | 38 | 7215 | 0.0 | 27.3 | 27.3 | 10.6 |
| amd/dms | 63 | 41 | 6681 | 0.0 | 38.3 | 38.3 | 27.3 |
| amd/formbuilder | 48 | 39 | 5780 | 0.0 | 51.4 | 51.4 | 45.3 |
| amd/crew | 77 | 74 | 6937 | 0.0 | 61.5 | 61.5 | 44.6 |
| amd/diary | 60 | 51 | 5705 | 0.0 | 56.7 | 56.7 | 45.9 |
| amd/tanks | 42 | 38 | 4958 | 0.0 | 63.6 | 63.6 | 52.1 |
| amd/fleet | 69 | 54 | 3987 | 0.0 | 59.7 | 59.7 | 43.8 |
| amd/sync | 23 | 19 | 2572 | 0.0 | 44.6 | 44.6 | 22.5 |
| amd/portcall | 43 | 39 | 3577 | 0.0 | 69.9 | 69.9 | 48.8 |
| amd/chartering | 53 | 27 | 2374 | 0.0 | 56.3 | 56.3 | 41.6 |
| amd/resthours | 32 | 29 | 3591 | 0.0 | 75.7 | 75.7 | 65.1 |
| amd/suppliers | 21 | 20 | 2303 | 0.0 | 62.9 | 62.9 | 45.5 |
| amd/stabilityvalidator | 42 | 25 | 2761 | 0.0 | 69.5 | 69.5 | 67.2 |
| amd/equipment | 20 | 12 | 1587 | 0.0 | 48.1 | 48.1 | 32.9 |
| amd/tasks | 30 | 24 | 2571 | 0.0 | 69.1 | 69.1 | 57.9 |
| amd/amdmaps | 23 | 23 | 2401 | 0.0 | 69.3 | 69.3 | 55.1 |
| amd/vessels | 62 | 59 | 2779 | 0.0 | 76.2 | 76.2 | 54.9 |
| amd/esbjobs | 60 | 41 | 2541 | 0.0 | 74.9 | 74.9 | 68.4 |
| amd/buoys | 22 | 22 | 1659 | 0.0 | 71.1 | 71.1 | 50.5 |
| amd/links | 17 | 15 | 1258 | 0.0 | 64.6 | 64.6 | 43.8 |
| amd/printers | 15 | 15 | 1453 | 0.0 | 72.7 | 72.7 | 56.6 |
| amd/ports | 26 | 25 | 1580 | 0.0 | 82.4 | 82.4 | 66.7 |
| amd/certificates | 36 | 33 | 2266 | 0.0 | 88.0 | 88.0 | 68.2 |
| amd/libs | 4 | 4 | 344 | 0.0 | 35.5 | 35.5 | 26.9 |
| amd/projects | 21 | 18 | 1088 | 0.0 | 81.3 | 81.3 | 57.6 |
| amd/ihm | 22 | 18 | 1093 | 0.0 | 82.0 | 82.0 | 70.3 |
| amd/windfarms | 35 | 35 | 2439 | 0.0 | 93.8 | 93.8 | 76.0 |
| amd/templates | 9 | 9 | 554 | 0.0 | 73.8 | 73.8 | 47.8 |
| amd/news | 12 | 12 | 574 | 0.0 | 82.1 | 82.1 | 55.2 |
| amd/yards | 19 | 19 | 974 | 0.0 | 92.2 | 92.2 | 78.9 |
| amd/voip | 12 | 12 | 528 | 0.0 | 91.1 | 91.1 | 72.3 |
| amd/winmail | 3 | 3 | 67 | 0.0 | 35.8 | 35.8 | 0.0 |
| amd/submarinecable | 8 | 8 | 461 | 0.0 | 92.6 | 92.6 | 84.2 |
| amd/maps | 6 | 6 | 372 | 0.0 | 92.2 | 92.2 | 86.4 |
| amd/emspilot | 13 | 13 | 674 | 0.0 | 96.0 | 96.0 | 79.1 |
| amd/flags | 8 | 7 | 195 | 0.0 | 86.7 | 86.7 | 82.4 |
| amd/amd | 1 | 1 | 9 | 0.0 | 100.0 | 100.0 | – |
| sf/invoices | 130 | 40 | 15141 | 0.0 | 13.4 | 13.4 | 6.5 |
| sf/dashboard | 32 | 0 | 4645 | 0.0 | 0.0 | 0.0 | 0.0 |
| sf/chat | 30 | 28 | 6624 | 0.0 | 39.4 | 39.4 | 26.3 |
| sf/webrtc | 15 | 9 | 2788 | 0.0 | 8.5 | 8.5 | 6.2 |
| sf/sqlmanager | 27 | 14 | 2585 | 0.0 | 18.5 | 18.5 | 7.1 |
| sf/workspaces | 10 | 9 | 3300 | 0.0 | 37.4 | 37.4 | 38.5 |
| sf/drivelog | 44 | 25 | 3485 | 0.0 | 41.5 | 41.5 | 21.2 |
| sf/aiassistant | 25 | 23 | 3164 | 0.0 | 42.4 | 42.4 | 27.7 |
| sf/presenter | 24 | 19 | 2313 | 0.0 | 24.0 | 24.0 | 7.3 |
| sf/czechdatabox | 17 | 7 | 2044 | 0.0 | 22.5 | 22.5 | 8.6 |
| sf/tours | 19 | 16 | 2160 | 0.0 | 27.5 | 27.5 | 16.8 |
| sf/instances | 31 | 22 | 2325 | 0.0 | 43.5 | 43.5 | 18.8 |
| sf/esg | 30 | 23 | 2039 | 0.0 | 59.6 | 59.6 | 28.5 |
| sf/esign | 12 | 9 | 1380 | 0.0 | 42.9 | 42.9 | 30.1 |
| sf/mediaplayer | 7 | 3 | 769 | 0.0 | 9.6 | 9.6 | 4.3 |
| sf/mailqueue | 8 | 0 | 654 | 0.0 | 0.0 | 0.0 | 0.0 |
| sf/smartemailing | 18 | 13 | 1326 | 0.0 | 50.9 | 50.9 | 21.5 |
| sf/sharedsecrets | 13 | 9 | 999 | 0.0 | 35.5 | 35.5 | 29.1 |
| sf/pohoda | 12 | 10 | 1212 | 0.0 | 48.2 | 48.2 | 24.8 |
| sf/sftp | 17 | 12 | 1146 | 0.0 | 46.1 | 46.1 | 26.8 |
| sf/bakalari | 12 | 9 | 1259 | 0.0 | 52.5 | 52.5 | 31.4 |
| sf/aiinstructions | 19 | 14 | 1049 | 0.0 | 44.8 | 44.8 | 24.4 |
| sf/ntfy | 12 | 8 | 845 | 0.0 | 38.6 | 38.6 | 21.7 |
| sf/generator | 10 | 2 | 521 | 0.0 | 8.8 | 8.8 | 3.3 |
| sf/epo | 17 | 14 | 951 | 0.0 | 50.3 | 50.3 | 24.0 |
| sf/investing | 20 | 19 | 1224 | 0.0 | 62.1 | 62.1 | 19.1 |
| sf/wireguard | 13 | 11 | 898 | 0.0 | 49.6 | 49.6 | 27.7 |
| sf/dmarcreport | 11 | 10 | 1176 | 0.0 | 62.4 | 62.4 | 27.1 |
| sf/aiemail | 8 | 6 | 554 | 0.0 | 30.7 | 30.7 | 27.8 |
| sf/bitwarden | 13 | 8 | 602 | 0.0 | 40.7 | 40.7 | 17.9 |
| sf/ares | 12 | 10 | 758 | 0.0 | 55.7 | 55.7 | 41.1 |
| sf/openvpn | 8 | 7 | 694 | 0.0 | 51.9 | 51.9 | 18.8 |
| sf/wakatime | 14 | 14 | 1155 | 0.0 | 71.3 | 71.3 | 32.1 |
| sf/yubicoauthenticator | 6 | 5 | 447 | 0.0 | 40.3 | 40.3 | 29.5 |
| sf/messenger | 8 | 7 | 556 | 0.0 | 56.3 | 56.3 | 52.2 |
| sf/sftpclient | 4 | 3 | 282 | 0.0 | 16.7 | 16.7 | 6.3 |
| sf/asterisk | 15 | 12 | 625 | 0.0 | 62.9 | 62.9 | 32.3 |
| sf/announcements | 16 | 12 | 650 | 0.0 | 65.7 | 65.7 | 46.5 |
| sf/mcp | 11 | 11 | 865 | 0.0 | 74.5 | 74.5 | 42.3 |
| sf/payments | 16 | 14 | 716 | 0.0 | 71.4 | 71.4 | 37.2 |
| sf/airouter | 11 | 9 | 488 | 0.0 | 58.8 | 58.8 | 32.6 |
| sf/cacheflow | 16 | 13 | 576 | 0.0 | 67.5 | 67.5 | 34.4 |
| sf/recruitment | 21 | 18 | 772 | 0.0 | 76.6 | 76.6 | 52.6 |
| sf/attendance | 15 | 13 | 557 | 0.0 | 70.0 | 70.0 | 33.8 |
| sf/poi | 15 | 15 | 533 | 0.0 | 74.9 | 74.9 | 36.1 |
| sf/jobqueue | 13 | 10 | 497 | 0.0 | 76.1 | 76.1 | 50.0 |
| sf/qdrant | 3 | 3 | 214 | 0.0 | 50.0 | 50.0 | 37.5 |
| sf/licenses | 10 | 9 | 333 | 0.0 | 71.2 | 71.2 | 41.7 |
| sf/coretemplates | 5 | 5 | 145 | 0.0 | 44.8 | 44.8 | 31.3 |
| sf/editorjs | 3 | 2 | 92 | 0.0 | 21.7 | 21.7 | 42.9 |
| sf/esigndocuseal | 3 | 3 | 151 | 0.0 | 70.9 | 70.9 | 42.1 |
| sf/openweather | 3 | 3 | 135 | 0.0 | 67.4 | 67.4 | 53.8 |
| sf/maildownloader | 2 | 2 | 58 | 0.0 | 44.8 | 44.8 | 14.3 |
| sf/blobeditor | 2 | 1 | 37 | 0.0 | 24.3 | 24.3 | 0.0 |
| sf/n8n | 6 | 5 | 172 | 0.0 | 84.9 | 84.9 | 50.0 |
| sf/leaflet | 2 | 2 | 107 | 0.0 | 86.9 | 86.9 | 100.0 |
| sf/fontawesome | 1 | 0 | 12 | 0.0 | 0.0 | 0.0 | 0.0 |
| sf/meilisearch | 2 | 2 | 51 | 0.0 | 86.3 | 86.3 | 66.7 |
| sf/cnbrates | 1 | 1 | 10 | 0.0 | 100.0 | 100.0 | – |
| sf/rtm | 2 | 2 | 60 | 0.0 | 100.0 | 100.0 | 100.0 |

### After the coverage cards

One row per card, its scope next to the baseline above. "Run" says what the after numbers measured.

| card | scope | baseline either % lines / functions | after either % lines / functions | unit % / e2e % after | run | checklist |
|---|---|---|---|---|---|---|
| C01 | core/(src root), 35 files | 87.1 / 87.0 | 91.2 / 91.7 | 83.3 / 65.9 | 2026-12-17, go-cards :8038: unit (2,107 passing, the 3 known `moduleBulkDelete` failures) + e2e of the neo, community and legacy specs (207 tests, 182 passed; amd and sf specs not run) | `docs/neo-test-coverage-c01.md` |
| M03 | community/tasks, 29 files (2,701 code lines) | 70.3 / 45.2 | 95.0 / 82.1 | 40.7 / 90.6 | 2026-12-17, go-cards :8030: unit (2,355 passing) + the tasks module e2e (20 tests in 9 spec files: 16 passed; 3 of the card's failed on test details, fixed and rerun alone afterwards, `taskCategoryMultiSelect` lost its CDP connection); not a second full pass | `community/tasks/views/neo/FEATURES.md` |
| C06 | core view, component, dialog, tab, plugin, 33 files | 72.1 / 62.0 | 91.5 / 85.4 | 70.1 / 66.9 | 2026-12-17, go-cards :8038: unit (2,357 passing) + 20 scope spec files (42 tests, 38 passed; scope specs only) | `docs/neo-test-coverage-c06.md` |
| C09 | core filter, list, tree, 20 files | 89.2 / 84.1 | 94.4 / 89.6 | 75.4 / 75.0 | 2026-12-18, go-cards :8036: unit (2,405 passing) + 17 scope spec files (53 tests, 49 passed; 4 failed: phoneListModules, addressbookContacts, addressbookTree, notesPhone, see the C09 doc) | `docs/neo-test-coverage-c09.md` |
| C10 | core import, export, pdf, pdftemplate, emailtemplate, 14 files | 43.7 / 31.0 | 96.8 / 94.4 | 78.9 / 89.3 | 2026-12-18, go-cards :8033: unit (2,463 passing) + 6 scope spec files (17 tests, all passed; scope specs only) | `docs/neo-test-coverage-c10.md` |

### After C06: core view, component, dialog, tab, plugin (2026-12-17)

Scope specs only (coordinator, 2026-12-17: no full-suite runs): the unit tests (2,357 passing) and 20 spec files on go-cards
:8038: the new `aboutDialog`, `oauthConsentExpired`, `splitterState`, `appLauncherKeys`, `recipientPickerSelect` and
the scope's carriers (`appPasswordProtocol`, `windowTools`, `window`, `settingsCardsPhone`, `confirmDialogKeys`,
`datePickerLists`, `realComponentControls`, `basicChart`, `coreGapsInvoices`, `mainLayoutShortcutsOffline`,
`moduleComponents3`, notes `notesDetailDialog`, addressbook `recipientPicker`, summary, files): 42 tests, 38 passed;
`coreGapsInvoices`, `mainLayoutShortcutsOffline` and one files test fail as in the baseline (triage card
20261217-181529), `recipientPickerSelect` failed in that run and passes after a fix. Checklist:
docs/neo-test-coverage-c06.md.

| folder | code lines | unit % | e2e % | either % | functions either % | baseline either / functions % |
|---|---|---|---|---|---|---|
| core/view | 1569 | 56.5 | 66.1 | 88.6 | 80.5 | 64.3 / 53.3 |
| core/component | 1294 | 89.5 | 63.1 | 93.7 | 88.5 | 82.7 / 70.3 |
| core/dialog | 207 | 62.8 | 82.6 | 95.2 | 100.0 | 55.6 / 55.6 |
| core/tab | 62 | 48.4 | 100.0 | 100.0 | 90.9 | 100.0 / 90.9 |
| core/plugin | 27 | 44.4 | 100.0 | 100.0 | 100.0 | 70.4 / 50.0 |
| scope (33 files) | 3159 | 70.1 | 66.9 | 91.5 | 85.4 | 72.1 / 62.0 |

## Target

Proposed from the baseline: the core is at 74 % of code lines and 64 % of functions, the community modules at 60 / 41 %,
amd at 54 / 40 %.

- **Core folder** (cards C01-C12): either >= **85 %** of code lines and >= **75 %** of functions, and every
  behaviour of the folder's classes in docs/neo-core-member-diff.md asserted (that member diff is the checklist).
  Folders already above it (grid, data, list, tree, chart) still need the checklist: a high line number there comes
  from module tests that load them, not from tests of their behaviour.
- **Module** (cards M, A, S): either >= **70 %** of code lines and >= **60 %** of functions per module, and every row
  of the module's `views/neo/FEATURES.md` (as `community/notes/views/neo/FEATURES.md`) asserted.
- Per test: a user-visible behaviour through the UI (e2e), logic in unit tests; no test that only calls a method to
  raise a number. The behaviour checklist is the goal; the percentages show what the checklist missed.
- After each card: its "after" numbers next to the baseline below (the card adds them).

## Plan: coverage cards

Backlog cards, ranked: core first by how many modules import the folder, then notes (finish), the community and
legacy modules, amd (project groupoffice26-neo-amd, base neo), sf (groupoffice26-neo-sf, base neo). The core cards
reference the 37 `neo core:` gap cards of the member diff that fall in their scope (those add their own tests and
are not duplicated) and the runtime diff cards 20261217-105128 / 20261217-105138. M01 waits for the running notes
e2e card, the S cards for `20261217-135323-neo-e2e-sf-specs-fail-to-load-cannot-fin`.

| card | scope | board id |
|---|---|---|
| C01 | core root files | `20261217-135334-neo-coverage-c01-core-core-root-files` |
| C02 | core form | `20261217-135334-neo-coverage-c02-core-form` |
| C03 | core data layer | `20261217-135334-neo-coverage-c03-core-data-layer` |
| C04 | core grid, button, toolbar, menu | `20261217-135334-neo-coverage-c04-core-grid-button-toolba` |
| C05 | core settings | `20261217-135334-neo-coverage-c05-core-settings` |
| C06 | core view, component, dialog, tab, plugin | `20261217-135334-neo-coverage-c06-core-view-component-dia` |
| C07 | core shell | `20261217-135334-neo-coverage-c07-core-shell` |
| C08 | core detail, links, comments, preview | `20261217-135334-neo-coverage-c08-core-detail-links-comme` |
| C09 | core filter, list, tree | `20261217-135335-neo-coverage-c09-core-filter-list-tree` |
| C10 | core import, export, pdf, pdftemplate, emailtemplate | `20261217-135335-neo-coverage-c10-core-import-export-pdf` |
| C11 | core custom fields, permissions, groups, users | `20261217-135335-neo-coverage-c11-core-custom-fields-perm` |
| C12 | core chart, map, alerts, scheduler, board, util, model, tools | `20261217-135335-neo-coverage-c12-core-chart-map-alerts-s` |
| M01 | notes | `20261217-135335-neo-coverage-m01-notes` |
| M02 | addressbook | `20261217-135335-neo-coverage-m02-addressbook` |
| M03 | tasks | `20261217-135335-neo-coverage-m03-tasks` |
| M04 | calendar | `20261217-135335-neo-coverage-m04-calendar` |
| M05 | email | `20261217-135335-neo-coverage-m05-email` |
| M06 | files | `20261217-135335-neo-coverage-m06-files` |
| M07 | community content modules | `20261217-135335-neo-coverage-m07-community-content-modul` |
| M08 | community auth and admin modules | `20261217-135335-neo-coverage-m08-community-auth-and-admi` |
| M09 | legacy rest | `20261217-135335-neo-coverage-m09-legacy-rest` |
| A01 | catalog | `20261217-135335-amd-neo-coverage-a01-catalog` |
| A02 | invoices | `20261217-135335-amd-neo-coverage-a02-invoices` |
| A03 | pms | `20261217-135336-amd-neo-coverage-a03-pms` |
| A04 | crew, fleet, vessels, certificates, resthours | `20261217-135336-amd-neo-coverage-a04-crew-fleet-vessels` |
| A05 | dms, formbuilder, diary, templates, links | `20261217-135336-amd-neo-coverage-a05-dms-formbuilder-dia` |
| A06 | iot and maps | `20261217-135336-amd-neo-coverage-a06-iot-and-maps` |
| A07 | operations | `20261217-135336-amd-neo-coverage-a07-operations` |
| A08 | rest | `20261217-135336-amd-neo-coverage-a08-rest` |
| S01 | invoices | `20261217-135336-sf-neo-coverage-s01-invoices` |
| S02 | communication | `20261217-135336-sf-neo-coverage-s02-communication` |
| S03 | dashboard, workspaces, tours | `20261217-135336-sf-neo-coverage-s03-dashboard-workspaces` |
| S04 | AI | `20261217-135336-sf-neo-coverage-s04-ai` |
| S05 | business integrations | `20261217-135336-sf-neo-coverage-s05-business-integration` |
| S06 | admin and infrastructure (27 small sf modules) | `20261217-135342-sf-neo-coverage-s06-admin-and-infrastruc` |

## After: C05 core settings

Scope numbers of a finished card next to its baseline (code lines, then functions; unit / e2e / either). Scope specs
only: the e2e part is measured with the card's own specs plus the specs that touch its scope, not every spec.

| card | files | lines before → after | unit | e2e | either | functions either | checklist |
|---|---|---|---|---|---|---|---|
| C05 core settings (systemsettings, usersettings, smtp, cron, defaultpermissions, license, oauth) | 38 | 3310 → 3393 | 36.9 → 54.6 % | 62.1 → 86.8 % | 69.9 → **91.5 %** | 56.6 → **86.6 %** | `docs/neo-test-coverage-c05.md` |

C05 (2026-12-17, card instance :8032): unit run of `tests/` plus e2e `systemSettingsCore systemSettingsLists
myAccountSettings smtpAccounts actionTableGrid appPasswordProtocol coreGroups harness jmapStoreOwnChange loadMasks
moduleRights phoneNavSettings pickersAndFields realComponentControls rowMenuHover settingsCardsPhone settingsDetails
tabBarOverflow`. Least covered after: `defaultpermissions/ShareWindow.mjs` (52 %, the "Add to all" / "Reset all"
Yes paths change the ACL of every existing item), `systemsettings/LookupDialog.mjs` (55 %, only used by module
lookup cards).

## After: M02 addressbook (2026-12-17)

Measured with the module's specs only (as the coordinator asked, no full-suite run): `npm run coverage -- --
--project=modules community/addressbook/views/neo/e2e` on go-cards :8036, plus every mocha unit test; 20 e2e tests
passed. The drag and drop / Send e-mail test (`addressbookContacts.spec`) was added after this run and passed on its
own (21 tests in all).

| scope | files | files run | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|---|
| community/addressbook, baseline | 28 | 27 | 3280 | 28.8 | 56.5 | 62.2 | 43.1 |
| community/addressbook, after (module specs only) | 28 | 28 | 3283 | 31.3 | 81.8 | **86.9** | **78.9** |

Checklist: `community/addressbook/views/neo/FEATURES.md` (73 behaviours). New specs `addressbookTree`, `addressbookContacts`,
`addressbookDialogDetail`, `addressbookMore`, `addressbookSettings` (helpers in `e2e/helpers.mjs`), unit
`tests/addressbookUtil.test.mjs`. Still low: `view/importOptions.mjs` (the CSV column mapping data, used only by a
CSV/Excel import: core C10), `customFieldsAdmin.mjs` (field set filter through the field set dialog, FEATURES.md row 68).

Gotchas found: the test user `neotest` has no `mayChangeAddressbooks`, so specs make their address books through an
administrator's API session shared with it (`sharedBooks()`); a worktree needs `npm run build-themes` before any e2e
run (else the app hangs at "Loading..." and every spec times out); the start page portlets load at login, so data for a
portlet is made before a reload.

### After C04: core grid, button, toolbar, menu (2026-12-17)

Run on the card instance :8039: unit + the `neo` and `modules` e2e projects (core and community specs, not amd/sf;
175 of 193 tests passed, the 18 failures are the known failing specs of card 20261217-181529 plus
`notesGridBooks` "the readable books …" and the ⋮ toggle of the new header test under coverage timing, see the
checklist). The scope grew since the baseline (27 files, 3885 code lines: the merged gap cards).

| scope | files | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|
| baseline (all specs) | 26 | 3571 | 80.9 | 80.1 | 91.4 | 89.6 |
| after (core + community specs) | 27 | 3885 | 83.7 | 79.6 | 95.0 | 92.7 |

Per folder after: button 100.0 / 100.0, grid 95.3 / 93.0, menu 92.1 / 90.1 (was 80.0 / 71.9), toolbar 94.7 / 92.1
(either % of lines / functions). Checklist (behaviour → test): `docs/neo-test-coverage-c04.md`.

### After C08: core detail, links, comments, preview (2026-12-18)

Run on the card instance :8035: unit (2,353 passing) + only the scope's e2e specs (coordinator, 2026-12-17: no full
suite while the e2e queue is the bottleneck): `addLinkButtonPermission`, `linkBrowserPreview`, `linkCards`,
`formGouiDetails`, `gouiShellDetails`, `splitButton`, `windowTools`, `detailLinks`, `detailReadMore`, and the
comments, history, notes, addressbook, tasks, email and files specs (94 tests: 86 passed, 8 failed: `detailLinks`
"⋮ Open" (Delete timing under coverage, since waited for), comments "add, edit and delete (user)", and known failing
notes / tasks / email / files specs). Fewer specs than the baseline's full suite, so the e2e column is a lower bound.

| scope | files | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|
| baseline (all specs) | 37 | 3722 | 60.6 | 71.1 | 82.0 | 64.8 |
| after (scope specs) | 37 | 3914 | 65.8 | 82.0 | 91.2 | 77.5 |

Per folder after: detail 90.9 / 76.8, links 90.4 / 77.4 (was 72.3 / 54.5), comments 91.9 / 73.7, preview 95.2 / 82.7
(either % of lines / functions). Checklist (behaviour → test) and the two fixes: `docs/neo-test-coverage-c08.md`.

## After: M01 notes (2026-12-17)

Measured on a fresh go-cards instance with the unit tests and the module specs (`--project=modules`, every module's
`views/neo/e2e`; not the core specs, so less than the baseline's full suite: core specs such as moduleDeepLinks.spec
also open notes).

| module | files | files run | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|---|
| community/notes, baseline | 13 | 12 | 1213 | 26.4 | 90.5 | 90.5 | 80.3 |
| community/notes, after M01 | 13 | 13 | 1216 | 26.3 | 95.1 | 95.2 | 88.6 |

Checklist: `community/notes/views/neo/FEATURES.md` 72 of 79 rows ✓ (was 64), 6 ◐, 1 ✗ (row 79, core); new spec
`notesFoundLater.spec`. The functions still uncovered in notes are error and no-op callbacks
(`.catch(() => {})`, `console.error`, `showError` of a failed load) and the fallback book of the header "+" without a
checked book (`Main.mjs:560`).

## After: C11 core custom fields, permissions, groups, users (2026-12-18)

Scope specs only (card instance :8034): unit run of `tests/` (2458 passing) plus e2e `customFieldsAdmin
systemSettingsUsers groupModules coreGroups customFieldColumnsMarkdownImages customFieldPhoneSelectColors
customFieldReadOnlySets formFieldDetails listToolbarUsers actionTableGrid splitButton moduleRights systemSettingsModules
systemSettingsLists numberVariableFilter` and notes `notes notesDetailDialog notesGridBooks`; 54 of 59 passed (the
failures of this card's own specs, `groupModules` and `systemSettingsUsers` "Login as", are fixed since and their
specs pass on their own; `actionTableGrid` and `splitButton` pass on their own; `moduleRights` also fails on its own,
a timeout of `/api/jmap.php` in `apiSession()`, noted on this card for a follow-up: the triage card 20261217-181529 is done).

| card | files | lines before → after | unit | e2e | either | functions either | checklist |
|---|---|---|---|---|---|---|---|
| C11 core custom fields, permissions, groups, users | 34 | 4241 → 4284 | 34.6 → 46.0 % | 45.8 → 84.6 % | 56.7 → **92.7 %** | 40.6 → **88.2 %** | `docs/neo-test-coverage-c11.md` |


### After C12: core chart, map, alerts, scheduler, board, util, model, tools (2026-12-18)

Run on the card instance :8033: unit (2,508 passing) + only the scope's e2e specs (scope specs only):
`notifications`, `scheduler`, `map` (new), `basicChart`, `systemSettingsCore`, `coreGroups`, `listToolbarUsers` and
the amd `crew/planning`, `amdmaps`, `diary` specs (31 tests, all passed). Fewer specs than the baseline's full suite,
so the e2e column is a lower bound. Measured before the review fixes (the "Dismiss all" spec no longer clicks
"Yes"; its path stays covered by the unit test). util has 6 files now (activeItem and withMask were added on 2026-12-17, after the baseline).

| scope | files | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|
| baseline (all specs) | 25 | 2101 | 53.4 | 66.4 | 78.4 | 70.3 |
| after (scope specs) | 27 | 2201 | 76.9 | 72.8 | 92.5 | 90.0 |

Per folder after (either % of lines / functions): alerts 86.7 / 83.2 (was 60.3 / 47.9), board 94.7 / 81.1 (was
45.2 / 10.8), chart 97.3 / 95.2, map 88.2 / 92.1, scheduler 97.2 / 97.2, util 98.0 / 95.2, model 100 / –, tools
100 / 100. Checklist (behaviour → test): `docs/neo-test-coverage-c12.md`.

## After: M04 calendar (2026-12-18)

Measured on go-cards :8031 with the unit tests (2,388 passing) and the calendar specs only
(`community/calendar/views/neo/e2e/`: 37 tests, 34 passed, 2 failed, 1 skipped; the failures were the copy / paste
test, passing since with a reload of the period, and `calendarPhone.spec` "swipe changes the period", which also failed
in the full module run before this card's changes). The baseline is the full suite, so other specs that open the
calendar count in it and not in the after numbers.

| module | files | files run | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|---|
| community/calendar, baseline | 51 | 49 | 7885 | 21.3 | 65.8 | 67.3 | 54.0 |
| community/calendar, after M04 | 51 | 49 | 7795 | 27.5 | 72.3 | 76.3 | 65.4 |

Target reached for the code (>= 70 % lines, >= 60 % functions), not for the checklist:
`community/calendar/views/neo/FEATURES.md` has 229 behaviours, 43 proven (✓), 65 partly (◐), 121 without a test (✗);
the ✗ rows that are not logic are listed for a follow-up card. New: unit tests `calendarRecurrence.test.mjs`
(recurrence rules, time zones, reminder texts) and `calendarItem.test.mjs` (rights, scheduling questions, series
changes, paste); e2e `calendarEvents.spec` (new event, double click, Delete key, occurrence and series delete and edit,
copy / paste, Download ICS, Info, exceptions) and `calendarSidebar.spec` (period navigation and view buttons, calendar,
category and view dialogs, the check box menu).

Found: deleting one occurrence of a series without exceptions failed on the server (fixed, `CalendarItem.removeOccurrence()`);
the views did not redraw after the user's own change until its push came (fixed, `CalendarAdapter` reloads on the client's `change`);
four GOUI behaviours missing in neo (board card `20261218-000639-calendar-neo-gaps-saved-filter-descripti`).

## After: M07 community content modules (2026-12-18)

Scope specs only: measured on go-cards :8032 with the unit tests (2,594 passing, 1 failing: `coreMemberDiff` timed out,
a core test outside this card) and the e2e specs of the nine modules (`community/{bookmarks,marketplace,
marketplaceserver,maildomains,history,dokuwiki,comments,jitsimeet}/views/neo/e2e/`: 33 tests, 30 passed). The 3 failures
(bookmarks "the dialog …", maildomains "an alias …" and "the mailbox dialog …") were waits for the list to follow the
server on the loaded instance; all 33 passed in single runs on the final code. dev has no e2e (its login panel only
shows with a dummy auth method; unit test). The baseline is the full suite, so other specs that open these modules
count in it and not in the after numbers.

| module | code lines | before: either % | before: functions % | after: unit % | after: e2e % | after: either % | after: functions either % |
|---|---|---|---|---|---|---|---|
| community/marketplace | 1633 | 24.8 | 9.0 | 21.4 | 89.0 | 91.5 | 90.1 |
| community/marketplaceserver | 1481 | 59.7 | 22.4 | 25.3 | 94.6 | 94.6 | 85.6 |
| community/maildomains | 1791 | 62.9 | 39.6 | 39.1 | 95.7 | 95.9 | 84.7 |
| community/bookmarks | 822 | 50.7 | 23.7 | 20.3 | 92.2 | 92.5 | 84.5 |
| community/history | 171 | 95.3 | 70.0 | 24.0 | 98.8 | 98.8 | 90.0 |
| community/dokuwiki | 123 | 24.4 | 0.0 | 24.4 | 96.7 | 96.7 | 100.0 |
| community/comments | 66 | 75.8 | 33.3 | 51.5 | 100.0 | 100.0 | 100.0 |
| community/jitsimeet | 56 | 75.4 | 40.0 | 25.0 | 100.0 | 100.0 | 100.0 |
| community/dev | 37 | 62.2 | 0.0 | 100.0 | 35.1 | 100.0 | 100.0 |

Target reached for the code in every module (>= 70 % lines, >= 60 % functions). Checklists (`views/neo/FEATURES.md`
of each module; ✓ proven / ◐ partly / ✗ no test): marketplace 34 rows 24 / 8 / 2, marketplaceserver 32 rows 28 / 4 / 0,
maildomains 28 rows 23 / 3 / 2, bookmarks 15 rows 13 / 0 / 2, comments 13 rows 11 / 0 / 2, history 9 rows 7 / 1 / 1,
jitsimeet 8 rows 8 / 0 / 0, dokuwiki 6 rows 4 / 2 / 0, dev 2 rows 0 / 2 / 0. The ✗ rows need what a test instance
lacks (DNS records of a real domain, a web page the server can read, the clipboard) or belong to core cards.

Fixed on the way, each with its test: Calendar's "Online meeting" button was always hidden (`ModuleRegistry.getAvailable()`
lists only modules with a main view; `getConfigs('onlineMeeting')`); Jitsi room names are 16 hex digits as in GOUI;
Mail domains "Export" waited a minute for an alert that an export without `background` never makes (it shows the
reply's file now); a bookmark opening inside GO showed an empty frame (the iframe's reference clashed with the panel's);
the marketplace card ⋮ did nothing, and "Update all" / "Upgrade readiness" used the rows of a repository whose
catalogue failed. Test helpers: `go-neo-e2e/settings` (tsconfig alias for `settingsHelpers.mjs`), `settingsReady()`
takes a timeout. Left open (board notes on the card): the "n updates" chips of a failed catalogue, the per-IP quota of
marketplace registration in repeated runs, the verification e-mail of marketplaceserver on card instances.

## After: M08 community auth and admin modules (2026-12-18)

Scope specs only: measured on go-cards :8031 with the unit tests (2,626 passing) and the e2e specs of these modules
only (`community/{otp,oauth2client,ldapauthenticator,imapauthenticator,oidc,apikeys,pwned,davclient,multi_instance}/views/neo/e2e/`:
14 tests, all passed; serverclient has no spec, its mailbox card is logic covered by unit tests). The baseline is the
full suite, so other specs that touch these modules count in it and not in the after numbers.

| module | files | code lines | either % before | either % after | functions either % before | after |
|---|---|---|---|---|---|---|
| community/otp | 6 | 459 | 43.3 | 96.9 | 32.5 | 95.0 |
| community/multi_instance | 3 | 365 | 16.7 | 97.0 | 0.0 | 78.3 |
| community/davclient | 3 | 275 | 44.0 | 94.9 | 25.7 | 88.6 |
| community/oauth2client | 6 | 211 | 32.7 | 97.2 | 0.0 | 100.0 |
| community/ldapauthenticator | 3 | 172 | 26.2 | 98.8 | 0.0 | 87.5 |
| community/imapauthenticator | 3 | 102 | 33.3 | 100.0 | 0.0 | 100.0 |
| community/oidc | 3 | 93 | 39.8 | 97.8 | 0.0 | 100.0 |
| community/apikeys | 3 | 86 | 46.5 | 100.0 | 0.0 | 100.0 |
| community/serverclient | 2 | 67 | 0.0 | 97.0 | 0.0 | 63.6 |
| community/pwned | 2 | 41 | 31.7 | 100.0 | 0.0 | 100.0 |
| **all 10, baseline** | 34 | 1850 | unit 25.7, e2e 13.4, either 33.0 | | 10.4 | |
| **all 10, after M08** | 34 | 1871 | | unit 55.4, e2e 86.4, either 97.3 | | 88.3 |

Target reached for every module (>= 70 % lines, >= 60 % functions). Checklists (`<module>/views/neo/FEATURES.md`):
95 behaviours, 79 proven (✓ or unit), 9 partly (◐), 7 without a test (✗), each for a reason outside neo: no LDAP
server on the cards (saved LDAP profiles, OTP for LDAP users), the haveibeenpwned API, no MySQL access to create an
instance, and core components covered by their own cards (ChipsField, ActionTable Delete key, permissions card).
New: e2e specs per module, unit tests `authAdminModules.test.mjs`, the e2e helper `ensureModule()` (installs or
enables a module through the API; card databases miss most of these modules).

Fixed in neo (CHANGELOG-neo.md): OTP asks the password again after a wrong one (the server refuses the whole call);
the IMAP and LDAP profile switches read `BoolCheckBox.checked`, not its constant `value` (IMAP's own SMTP login could
not be used); their port fields refused ports above 100 (neo's NumberField default maximum); the API key list showed
the viewing administrator as every key's user (`Key::getUserId()` needs `accessToken` among the requested properties).

Found, not fixed (server, board notes): LDAP sync on schedules a cron job named "Sync" that clashes with other
modules' "Sync" jobs; `Key::getUserId()` falls back to the caller.

Gotchas for spec writers: a System settings card needs the dialog loaded (Save enabled) before the first click, else
a load mask takes it; a grid's empty text is CSS content of `data-empty-text`, not text Playwright can match.

## After: M06 files (2026-12-18)

Measured on go-cards :8030 with the unit tests (2,602 passing) and the scope specs only
(`modules/files/views/neo/e2e/`, `community/wopi/views/neo/e2e/`, `community/pdfeditor/views/neo/e2e/`,
`community/syncfusion/views/neo/e2e/`: 22 tests, all passed). The baseline is the full suite, so other specs that open
files count in it and not in the after numbers.

| module | files | files run | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|---|
| legacy/files, baseline | | | 3216 | | | 58.8 | 37.8 |
| legacy/files, after M06 | 24 | 24 | 3231 | 26.3 | 90.3 | 90.7 | 77.8 |
| community/syncfusion, baseline | | | 641 | | | 19.0 | 5.1 |
| community/syncfusion, after M06 | 4 | 4 | 641 | 25.0 | 86.7 | 87.2 | 77.2 |
| community/wopi, baseline | | | 109 | | | 45.0 | 11.1 |
| community/wopi, after M06 | 3 | 3 | 109 | 30.3 | 98.2 | 98.2 | 100.0 |
| community/pdfeditor, baseline | | | 29 | | | 48.3 | 0.0 |
| community/pdfeditor, after M06 | 1 | 1 | 29 | 0.0 | 100.0 | 100.0 | 100.0 |

Target reached for the code in every module (>= 70 % lines, >= 60 % functions), not for every checklist row:
`FEATURES.md` of files has 82 behaviours (48 ✓, 20 ◐, 14 ✗), syncfusion 22 (12 ✓, 3 ◐, 7 ✗), wopi 8 (4 ✓, 2 ◐, 2 ✗),
pdfeditor 3 (3 ✓); each file lists its ✗ rows. New: e2e `filesFolders.spec`, `filesItems.spec`, `filesDialogs.spec`,
`filesPortlets.spec` (shared `filesHelpers.mjs`), `wopi.spec`, `pdfeditor.spec`, `syncfusion.spec`; unit
`filesLogic.test.mjs`. `syncfusion.spec` replaces the conversion services with a stub service on the test host (the card
container reaches it as `host.docker.internal`) and the CDN's ej2 with a fake `ej`, so the editor window, its save and its close question
run without Docker services or a license. A WOPI service can't be saved on a test instance (the server reads the
client's discovery XML and refuses internal addresses), so only the refusal is tested.

Found: opening another folder left the files search bar open; in the Trash it covered Restore and Delete permanently
(fixed, `Main.openFolder()`); Up, clicked while a folder still loaded, went two levels up (fixed in the same
method). The PDF editor is granted to no group on a fresh install, so only admins get its handler.

## After: M09 legacy rest (2026-12-18)

Scope specs only, on go-cards :8033: unit run of `tests/` (2,608 passing; 2 failing outside the scope, timeouts under
load: `coreMemberDiff` and one C10 e-mail template test) plus the `legacy` project specs of
`modules/{site,summary,reminders,zpushadmin,sync,customcss}/views/neo/e2e/` (18 tests, all passed). The baseline is the
full suite, so specs of other scopes that open these modules count there and not here.

| module | files | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|
| legacy rest, baseline (all specs) | 32 | 3422 | 24.2 | 46.5 | 55.4 | 34.3 |
| legacy rest, after M09 | 32 | 3373 | 31.3 | 88.6 | **91.9** | **83.4** |
| legacy/site | 8 | 1227 | 27.5 | 85.3 | 89.9 (was 37.2) | 80.5 (was 16.1) |
| legacy/summary | 12 | 1113 | 36.4 | 89.6 | 93.3 (was 64.6) | 83.7 (was 43.0) |
| legacy/reminders | 3 | 345 | 15.4 | 87.2 | 87.2 (was 87.2) | 75.0 (was 72.2) |
| legacy/zpushadmin | 4 | 346 | 24.3 | 93.9 | 94.5 (was 56.9) | 89.4 (was 28.9) |
| legacy/customcss | 2 | 142 | 76.8 | 90.1 | 95.8 (was 76.8) | 100 (was 50.0) |
| legacy/sync | 3 | 200 | 33.5 | 95.0 | 97.0 (was 43.5) | 95.8 (was 45.8) |

Checklists (`views/neo/FEATURES.md` per module; marks after the Codex review, which counts dialog fields set by
`saveDialog()` and compound rows asserted in part as ◐): site 9 ✓ / 17 ◐ / 8 ✗, summary 16 / 13 / 3, reminders 5 / 6 / 1,
zpushadmin 7 / 5 / 4, sync 7 / 3 / 1, customcss 4 / 4 / 0. New specs: `site.spec`, `summaryPortlets.spec`,
`zpushadmin.spec`, `sync.spec`, `customcss.spec`; unit `siteTree.test`, `summaryRss.test`.

Fixed on the way: zpushadmin emptied the device detail after a save in the device dialog (the grid's reload dropped
the selection; `Main.edit()` selects the device again). The instance needs modules the go-cards template lacks:
`docs/neo-testing.md` "Legacy module specs".

## After: M05 email, sieve, smime, emailfavorites (2026-12-18)

Scope specs only: unit (mocha, 2,628 passing) and the 26 e2e tests of `modules/email`, `modules/sieve`,
`modules/smime` and `community/emailfavorites` (`views/neo/e2e`) on a go-cards instance (:8035), with the
Dovecot of `modules/email/views/neo/e2e/dovecot/` (IMAP ACL, quota, ManageSieve). In the measured run 23 passed;
the multi select, row menu and templates tests failed on timing under the instrumented build and pass after the
fixes that followed (`composerLoaded()`, retried server reads), so the e2e column is a lower bound.

| module | files | files run | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|---|
| legacy/email, baseline | 53 | 53 | 8098 | 18.6 | 29.6 | 35.9 | 17.7 |
| legacy/email, after M05 | 53 | 53 | 8134 | 24.7 | 69.3 | **74.4** | **64.2** |
| legacy/sieve, baseline | 10 | 10 | 1297 | 16.8 | 4.6 | 19.5 | 2.0 |
| legacy/sieve, after M05 | 10 | 10 | 1298 | 29.8 | 78.4 | **83.4** | **83.2** |
| legacy/smime, baseline | 11 | 11 | 758 | 24.5 | 17.5 | 33.5 | 17.7 |
| legacy/smime, after M05 | 11 | 11 | 764 | 34.2 | 83.1 | **85.2** | **81.0** |
| community/emailfavorites, baseline | 3 | 3 | 131 | 0.0 | 37.4 | 37.4 | 9.4 |
| community/emailfavorites, after M05 | 3 | 3 | 131 | 0.0 | 82.4 | **82.4** | **68.8** |

Checklists: `modules/email/views/neo/FEATURES.md` (rows 7 ✓; 8-11, 23, 32, 44, 50 ◐), new `FEATURES.md` of sieve,
smime and emailfavorites. New specs: emailMessageActions, emailComposer, emailAccountFolders, emailMessageView,
emailTemplates, sieveFilters, smimeCertificates, emailFavorites; unit test `tests/sieveUtil.test.mjs`. Not a bug but
worth knowing: without the IMAP server's XFTS "Any field" searches the headers only (`MessageController::allowFTS()`).
