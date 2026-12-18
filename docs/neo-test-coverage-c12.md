# neo coverage C12: core chart, map, alerts, scheduler, board, util, model, tools: behaviour checklist

Card `20261217-135335-neo-coverage-c12-core-chart-map-alerts-s` (plan: `docs/neo-test-coverage.md`). Scope
`www/views/neo/src/{chart,map,alerts,scheduler,board,util,model,tools}` (25 files at the baseline). Rows: the HERE /
REPLACED members of the scope's classes in `docs/neo-core-member-diff.md` (go.Alerts, go.Notifier, go.chart.*,
go.User, go.tools.SystemSettingsTools), then the behaviours behind the functions no test ran (the unit report and the
e2e baseline of 2026-12-17). Unit tests are in `www/views/neo/tests/`, core specs in `www/views/neo/e2e/`. **New**
marks a test this card added.

## Member diff rows

| Behaviour | Test that asserts it |
|---|---|
| go.Alerts `beforeshow` → the registry `alerts` hook changes a message or hides it (false) | **new** `tests/alerts.test.mjs` ("a module renderer changes the message or hides it"); the tasks hook (Snooze on reminders) **new** `e2e/notifications.spec.mjs` |
| go.Notifier `toggleIcon` / `addStatusIcon` → the bell with the count of messages | **new** `e2e/notifications.spec.mjs` (bell shown with a count once an alert is due) |
| go.Notifier `msgByKey` / `getById` → `get(id)` | **new** `tests/alerts.test.mjs` |
| go.Notifier `showNotifications` → `show()` opens the area of the last attached main view | `tests/notificationCenter.test.mjs` |
| go.Notifier `removeAll` → "Dismiss all" (persistent ones stay), `remove(id)` | **new** `tests/alerts.test.mjs`, **new** `e2e/notifications.spec.mjs` (asks first, "No" keeps every message and alert; "Yes" is not clicked there: it would destroy every alert of the shared test user) |
| go.Notifier message `close` → `onDismiss` destroys the alert on the server, a refusal puts the message back | **new** `tests/alerts.test.mjs`, **new** `e2e/notifications.spec.mjs` (× of one message) |
| Texts "Close", "Dismiss all", "Are you sure you want to dismiss all notifications?" | **new** `e2e/notifications.spec.mjs` (the confirmation text) |
| "Enable desktop notifications" while the browser has not been asked; the permission asked from the user's click | **new** `tests/alerts.test.mjs` (permission through the notifying window, "unsupported" without one); the button in a real browser: no test (headless Chrome answers "denied" without asking) |
| go.chart.BarChart `options` → BasicChart stackedBar, axis titles, legend, tool tip | `e2e/basicChart.spec.mjs`, `tests/chartJsOptions.test.mjs`, `tests/canvasJsOptions.test.mjs` |
| go.chart.ChartComponent `chartclick` → `click: true` / chartEvent | `tests/chartJsOptions.test.mjs`; the CanvasJS module missing shows a message: `tests/chartModuleGuard.test.mjs` |
| go.User → `src/model/User.mjs`, Group, EntityFilter models (record fields of the System settings user / group grids and the filter panel) | field declarations only (100 % at the baseline); the grids that read them: `e2e/coreGroups.spec.mjs`, `e2e/listToolbarUsers.spec.mjs` |
| go.tools.SystemSettingsTools: Tools card, scripts open as links | `e2e/systemSettingsCore.spec.mjs` shows the Tools card (100 % of lines at the baseline); that a link opens the right script: no test yet |

## Uncovered functions of the baseline

| Behaviour | Test that asserts it |
|---|---|
| Core alerts: shown once triggerAt passed, later ones wait; title, sanitised body, plain desktop text, progress, persistent | **new** `tests/alerts.test.mjs`; through the UI **new** `e2e/notifications.spec.mjs` (task title, icon, time, link) |
| An alert of a deleted item is not shown | **new** `tests/alerts.test.mjs` |
| A click on a message opens its item and dismisses the alert | **new** `e2e/notifications.spec.mjs` (route `task/<id>`, alert gone on the server) |
| Snooze menu (5 minutes … 7 days) moves triggerAt; staleAt kept after the new trigger; Dismiss button | **new** `tests/alerts.test.mjs` (`Alerts.snooze`, `snoozeTimes()`, refused snooze restored without a second desktop notification), **new** `e2e/notifications.spec.mjs` (Snooze → 10 Minutes: triggerAt 10 minutes on; Dismiss of a task reminder, the other stays) |
| Comment mention: "You were mentioned in a comment by {creator}." with the excerpt, opens the commented item | **new** `tests/alerts.test.mjs` (text, excerpt, route of the commented task) |
| An Alert push reloads; stop() (logout) clears the area | **new** `tests/alerts.test.mjs` |
| Desktop notification once per id, the sound unless "Mute all sounds" / "Mute reminder sounds", closed when the message goes | **new** `tests/alerts.test.mjs` |
| Legacy popup reminders: "<time>: <name>" and text, Snooze → reminder/snooze, Dismiss → reminder/dismiss, opening keeps it, nothing asked offline | **new** `tests/alerts.test.mjs`; module polls `tests/modulePoll.test.mjs` |
| Logout when inactive (ActivityWatcher) | no test yet: needs the main-thread addon's idle clock and minutes of waiting |
| Board: a card per record and column in compare() order, no column hides a record, follows source changes, a hidden board waits | **new** `tests/board.test.mjs` |
| Board: moves refused to a closed column, the same column, a read-only record (canDrag) or by dropPatch | **new** `tests/board.test.mjs` |
| Board: "Move to column" moves at once and sends the patch; two cards of one record in one drag become one patch | **new** `tests/board.test.mjs` |
| Board: a refused save puts the cards back and fires dropError | **new** `tests/board.test.mjs` |
| Board: selection / open (double click, Enter, F2, title edit) / ⋯ menu report the source record | **new** `tests/board.test.mjs`; the ⋯ menu with the record, column and anchor; the tasks board through the UI: `community/tasks/views/neo/e2e/tasksBoard.spec.mjs` of card M03 (not merged yet) |
| Scheduler: bar click → eventClick with the source record, empty track → slotClick with row and date | **new** `e2e/scheduler.spec.mjs` (dev demo), amd `crew/views/neo/e2e/planning.spec.mjs` |
| Scheduler: read-only bars don't move with the arrow keys, editable ones do | **new** `e2e/scheduler.spec.mjs`, `tests/scheduler.test.mjs` |
| Scheduler: scrolling to the end grows the range (rangeChange) | **new** `e2e/scheduler.spec.mjs`, `tests/scheduler.test.mjs` (grownRange, rangeIncluding) |
| Map: marker click → markerClick in the worker; setView() moves the map | **new** `e2e/map.spec.mjs` (dev demo, no tile requests), amd `amdmaps/views/neo/e2e/amdmaps.spec.mjs` (a vessel marker opens its menu), `tests/mapOptions.test.mjs` |
| Map: a panned map opens where the user left it | **new** `e2e/map.spec.mjs` |
| Map: export of a drawn area (mask, error message) | no test yet: drawing the rectangle needs Leaflet.draw in the page; `exportBox()` in `tests/mapOptions.test.mjs` |
| util: Object paths, QuoteStripper, latestLookup, activeItem, device, withMask | `tests/formatHelpers.test.mjs` (Object paths, QuoteStripper), `tests/latestLookup.test.mjs`, `tests/activeItem.test.mjs`, `tests/customFieldPhoneSelectColors.test.mjs` (device), `tests/moduleLoadMasks.test.mjs` (withMask) |

## Found

- A task's core alerts stay in `core_alert` after the task is destroyed (neo and the classic client don't show them:
  the entity is gone). The spec destroys them itself.
- Alerts a task's save creates don't reach an open client by push; they show at the next load (the spec reloads).
- `Alert/get` with `properties` fails unless `userId` is among them (SingleOwnerEntity reads it).
- A worktree without `npm run build-themes` has no theme CSS: the page stacks to ~8000 px and menus, dialogs and the
  dev demos land outside the window ("element is outside of the viewport"). Card 20261218-023404, opened for that
  before the cause was clear, is retracted.
