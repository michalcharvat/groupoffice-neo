# Tasks: feature checklist and e2e coverage

`PORTING.md` maps components; this file lists **behaviours** of the classic client (6.8 ExtJS `views/extjs3`,
26 GOUI `views/goui/script`) and neo, and the test that asserts each one. Made 2026-12-17 for coverage card M03
(docs/neo-test-coverage.md), in the style of `community/notes/views/neo/FEATURES.md`.

Legend: ✓ an e2e spec asserts it through the UI (clicks, keys, the JMAP end state); ◐ partly (a part of the row, or a
setup step calls a method); U a mocha unit test asserts the logic; ✗ no test; gap: missing in neo.

Specs (`views/neo/e2e/`): `tasks.spec`, `tasksWest.spec`, `tasksGrid.spec`, `tasksBoard.spec`,
`tasksDetailDialog.spec`, `tasksEntryPoints.spec`, `alertsKeepProperties.spec`, `loadMaskText.spec`,
`taskCategoryMultiSelect.spec`; shared steps in `tasksHelpers.mjs`. Unit tests (`www/views/neo/tests/`):
`tasksUtil.test`, `tasksBoard.test`, `tasksComponents.test`.

Found on the way: a list made or subscribed over JMAP while the app is open does not show in the west until a
reload (subscription is a per-user property: no push, README "Core findings"); the specs reload before they open the
module. The test user's workspace (sf/workspaces) can keep the start page for a deep link to another module: the
specs open the module before they follow a route.

## Module entry points

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Capability gate, module opens | `Index.mjs` | ◐ tasks.spec (opens; no test without the capability) |
| 2 | Route `tasks/task/<id>`; the classic `#tasks/<id>` becomes it | `Index.mjs`, `view/Main.mjs` pathRoutes | ✓ tasks.spec |
| 3 | Header "+" → Task: the first checked list, else the default list; saved task opens with its route | `Index.mjs` quickAdd, `Main.onQuickAdd()` | ◐ tasksEntryPoints.spec "header + Task" (default list, from the tasks module) |
| 4 | Header search result opens the task | `Index.mjs` routes | ✓ tasksEntryPoints.spec |
| 5 | Task detail outside the module (link detail window) | `Index.mjs` detailViews | ✗ |
| 6 | "Add link" → Task on another item: default list, today with defaultDate, linked on save, not opened | `linkWindow.mjs` | ✓ tasksEntryPoints.spec (a task's "+" → Task) |
| 7 | My account → Tasks card | `Index.mjs` userSettings, `view/SettingsPanel.mjs` | ✓ tasksEntryPoints.spec "tasks settings in My account" |

## West: schedule, completed, assignment

| # | Behaviour | neo | test |
|---|---|---|---|
| 8 | Schedule: Today (started by now), Due in seven days, All, Unscheduled, Scheduled | `view/ScheduleList.mjs`, `Main.onScheduleChange()` | ✓ tasksWest.spec "schedule, show completed" |
| 9 | "Show completed" off hides completed tasks | `Main.onShowCompletedChange()` | ✓ tasksWest.spec |
| 10 | Schedule and "show completed" remembered (state `tasks-main`) | `Main.saveState()`, `loadInitial()` | ✓ tasksWest.spec (reload) |
| 11 | Assigned: Mine, Unassigned, both (OR) | `Main.onAssignmentChange()` | ✓ tasksWest.spec |
| 12 | Badge: open tasks of the default list due before tomorrow or without a due date (`Task/countMine`) | `Index.mjs` badge (`Task/countMine`) | ✗ (core badges: C07) |

## West: lists

| # | Behaviour | neo | test |
|---|---|---|---|
| 13 | Start lists: the remembered ones (`rememberLastItems`, stored in `lastTasklistIds`) or the default list | `Main.loadInitial()`, `onTaskListSelectionChange()` | ✓ tasksWest.spec "checked lists" |
| 14 | Checked lists filter the grid, the title names them; none checked: all subscribed lists, "Tasks" | `Main.applyListFilter()` | ✓ tasksWest.spec |
| 15 | Select all box (all / none, indeterminate) | `Main.onSelectAllLists()`, `syncSelectAll()` | ◐ tasksWest.spec (all and none; indeterminate not asserted) |
| 16 | Search of the lists | `Main.onListSearch()` | ✓ tasksWest.spec |
| 17 | ⋮ → Create task list... (role list) | `Main.openTaskListDialog()`, `view/TaskListDialog.mjs` | ✓ tasksWest.spec "create, edit, unsubscribe" |
| 18 | Row ⋮ Edit (manage) | `Main.getTaskListMenu()` | ✓ tasksWest.spec (edit; disabled without manage: "row menus follow the permission level") |
| 19 | Row ⋮ Unsubscribe | `Main.getTaskListMenu()` | ✓ tasksWest.spec |
| 20 | ⋮ → Subscribe to task list...: the unsubscribed lists, Subscribe, search | `view/SubscribeDialog.mjs` | ◐ tasksWest.spec (subscribe; its search not asserted) |
| 21 | Row ⋮ Delete asks (manage and `mayChangeTasklists`) | `Main.destroyWithConfirm()` | ✓ tasksWest.spec (delete; disabled without manage) |
| 22 | Lists grouped by TaskListGrouping, in the list's colour | `view/TaskListList.mjs` | ✗ |
| 23 | Tasks dragged onto a list move there (a selected task takes the selection) | `Main.onTaskListDrop()` | ✓ tasksGrid.spec "dragging tasks" |
| 24 | Add is disabled without a list | `Main.onTaskListsLoad()` | ✗ |
| 25 | A checked list deleted or unsubscribed: the tasks follow what is left checked | `Main.onTaskListsLoad()` | ✗ |

## West: categories, saved filters

| # | Behaviour | neo | test |
|---|---|---|---|
| 26 | Categories offered: own, global and those of the checked lists | `Main.loadCategories()` | ✓ tasksWest.spec "checked lists" |
| 27 | A checked category filters the tasks | `Main.onCategorySelectionChange()` | ✓ tasksWest.spec |
| 28 | "+" adds a category (own; "Global category" with `mayChangeCategories`) | `view/CategoryDialog.mjs` | ◐ tasksWest.spec (own category; the global check box not asserted) |
| 29 | Row ⋮ Edit, Delete (own, or `mayChangeCategories`) | `Main.getCategoryMenu()` | ✓ tasksWest.spec (edit, delete; a global one follows the right) |
| 30 | Saved filters, ANDed with lists and search | `Main.onSavedFilterChange()`, core FilterPanel | ✗ (core FilterPanel: C09) |

## Center: grid

| # | Behaviour | neo | test |
|---|---|---|---|
| 31 | Columns: check, title in its colour, icons, dates (overdue red, started green), responsible, %, progress, list, categories; a header per list | `view/TaskGrid.mjs` | U tasksComponents.test, tasksUtil.test (dateState, bars) |
| 32 | Title counts the tasks ("1 task", "{count} tasks") | `Main` TableTitle | ◐ tasksGrid.spec "check column" ("1 task" only) |
| 33 | Toolbar search, also `name:value` | `Main.onSearch()` | ✓ tasksGrid.spec "toolbar search" |
| 34 | The check column completes / reopens a task | `Main.toggleComplete()` | ✓ tasksGrid.spec |
| 35 | A click shows the task in the detail, routes to it | `Main.onTaskSelectionChange()` | ✓ tasksGrid.spec |
| 36 | A double click edits it (write permission) | `Main` rowDoubleClick | ✓ tasksGrid.spec |
| 37 | Several selected: Merge asks, keeps the first selected (its id; the server copies the other's non-empty fields over it), opens it | `Main.onMergeSelected()` | ✓ tasksGrid.spec "multi select toolbar" |
| 38 | Several selected: Delete asks, deletes those the user may delete | `Main.onDeleteSelected()`, `deleteTasks()` | ✓ tasksGrid.spec |
| 39 | Add: the first checked list, else the default list | `Main.openDialog()` | ◐ tasksGrid.spec (one checked list) |
| 40 | Add with "Set today for start and due date" | `Main.openDialog()` | ✓ tasksGrid.spec |
| 41 | Batch edit of the selected tasks | core BatchEditButton | ✗ (core: C02 batch edit save) |
| 42 | ⋮ Import: a list (the checked one preset), "Import list ID from CSV file", .ics / .csv | `Main.openImport()`, `view/ImportTaskDialog.mjs` | ◐ tasksGrid.spec "export and import" (.ics, ID option toggled; no CSV) |
| 43 | ⋮ Export (iCalendar, xlsx, csv, html, json) of what the grid shows | `Main.showMoreMenu()` | ◐ tasksGrid.spec (JSON only) |
| 44 | Phone: a rightward swipe completes | `Main` phoneList | ✗ |
| 45 | Print | — | gap (README) |

## Center: board (neo only)

| # | Behaviour | neo | test |
|---|---|---|---|
| 46 | Toolbar switch list ↔ board, remembered (`neoTasksSettings.view`) | `Main.toggleView()`, `setView()` | ✓ tasksBoard.spec |
| 47 | Status columns, a card per task: priority, assignee, due, progress | `boardGroups.mjs`, `Main.taskCardData()` | ◐ tasksBoard.spec, U tasksBoard.test (columns, priority icon; not assignee, due, %) |
| 48 | Group by menu (status, list columns, list, assignee, priority, category, due), remembered | `Main.showGroupByMenu()` | ◐ tasksBoard.spec (priority, list columns) |
| 49 | Card ⋯: Move to <column>, Edit..., Delete...; a double click opens | `Main.showCardMenu()` | ◐ tasksBoard.spec (move, edit, double click; not Delete) |
| 50 | Dragging a card to another column patches the task | `boardGroups.dropPatch()` | ✓ tasksBoard.spec, U tasksBoard.test |
| 51 | List columns offered for exactly one checked list with columns | `Main.hasListColumns()` | ◐ tasksBoard.spec (one list, before and after it gets groups) |
| 52 | Closed tasks of the last 14 days; "Show all" goes to the list with completed | `Main.showAllClosed()` | ◐ tasksBoard.spec (the hint and Show all; the 14-day cutoff not seeded) |
| 53 | Due buckets, priority / category / assignee columns, order | `boardGroups.mjs` | U tasksBoard.test |

## East: detail

| # | Behaviour | neo | test |
|---|---|---|---|
| 54 | Title, status chip, start, due, list, responsible, duration, recurrence, %, description, location, categories | `view/TaskDetail.mjs` | ◐ tasksDetailDialog.spec "the card" (the lines are there; values only for title and status) |
| 55 | The status chip's menu sets the progress | `TaskDetail.setProgress()` | ✓ tasksDetailDialog.spec |
| 56 | "Assign me" (no responsible, write), masked "Saving..." | `TaskDetail.onAssignMe()` | ✓ loadMaskText.spec |
| 57 | "Continue task": tomorrow 08:00, due and alert from it, progress, %, list, a comment | `view/ContinueTaskDialog.mjs` | ◐ tasksDetailDialog.spec (due, alert, comment; progress, %, list untouched) |
| 58 | ⋮ Delete asks, the detail empties, the route goes back | `Main.deleteTasks()` | ◐ tasksDetailDialog.spec (⋮ Delete clicked, the confirm answered by `confirm()`: one run's click on Yes left the task, not reproduced yet), tasks.spec (calls onDelete) |
| 59 | Edit opens the dialog | `Main.openDialog()` | ✓ tasks.spec |
| 60 | Comments, files, links, history, custom fields cards | core detail cards | ✗ (core: C08) |

## Task dialog

| # | Behaviour | neo | test |
|---|---|---|---|
| 61 | A start fills an empty or earlier due date; recurrence needs a start | `TaskDialog.onStartChange()` | ◐ tasksDetailDialog.spec "task dialog" (empty due only; recurrence gate) |
| 62 | Categories of the chosen list, global and own | `TaskDialog.onTasklistChange()` | ◐ tasksDetailDialog.spec (the list's and own; no global category) |
| 63 | Categories: several ticked in the open menu | `form/TaskCategoryChips.mjs` | ✓ taskCategoryMultiSelect.spec |
| 64 | Add alert at the start date 09:00 | `TaskDialog.addAlert()` | ✓ tasksDetailDialog.spec |
| 65 | Alerts keep their ids, unchanged ones are sent as `true` | `TaskDialog` beforesave | ◐ alertsKeepProperties.spec (the date set by setProperties, end state only) |
| 66 | A comment with a new task, added once it is saved; none when editing | `TaskDialog.addComment()` | ✓ tasksDetailDialog.spec |
| 67 | Progress and priority combos (priority 0 "Normal" is sent) | `form/ProgressCombo.mjs`, `form/PriorityCombo.mjs` | U tasksComponents.test, tasksUtil.test |
| 68 | List dialog: name, colour, sync, show in calendar, owner (admins), grouping, sharing | `view/TaskListDialog.mjs` | ◐ tasksWest.spec (name, role list) |
| 69 | TaskCombo of other modules: writable tasks by list | `form/TaskCombo.mjs` | U tasksComponents.test |
| 70 | Project field (projects3) | — | gap (PORTING.md) |

## Outside the module

| # | Behaviour | neo | test |
|---|---|---|---|
| 71 | Start page portlet: open tasks of the visible lists started by today | `view/TasksPortlet.mjs` | ✓ tasksEntryPoints.spec "tasks portlet" |
| 72 | Portlet Settings: "Visible lists" (`taskPortletTaskLists`) | `TasksPortlet.openSettings()` | ✓ tasksEntryPoints.spec |
| 73 | Portlet: a click opens the task, the check completes it | `TasksPortlet` | ✓ tasksEntryPoints.spec |
| 74 | Another item's detail: "Incomplete tasks" and "Completed tasks" cards | `linkDetailCards.mjs`, `view/TaskLinkCard.mjs` | ✓ tasksEntryPoints.spec (on a task's detail) |
| 75 | The check column of a task card completes it, it moves to "Completed tasks" | `TaskLinkCard` | ✓ tasksEntryPoints.spec |
| 76 | Task card: edit, unlink, open | `TaskLinkCard.editRecord()`, `unlinkRecord()`, `openRecord()` | ✗ (core LinkGridCard: C08) |
| 77 | My account: default list | `view/SettingsPanel.mjs` | ✓ tasksEntryPoints.spec |
| 78 | My account: remember last selected list | `view/SettingsPanel.mjs` | ✓ tasksEntryPoints.spec |
| 79 | My account: today as start and due of new tasks; board grouping | `view/SettingsPanel.mjs` | ✓ tasksEntryPoints.spec |
| 80 | Notification of an assignment / a task made for the user, with who did it; reminders can be snoozed | `alerts.mjs` | ◐ tasksEntryPoints.spec "tasks alerts", U tasksUtil.test (assignment through the UI; snooze: U only) |
