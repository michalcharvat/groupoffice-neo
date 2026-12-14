# Tasks: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). Differences to GOUI and the board:
`README.md`.

| 6.8 ExtJS (`views/extjs3`) | 26 GOUI (`views/goui/script`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|---|
| `Module.js` | `Index.ts` | `Index.mjs` (`ModuleRegistry.register`) | |
| `MainPanel.js` | `Main.ts` | `view/TasksMain.mjs` `GO.tasks.TasksMain` (`GO.modules.ModulePanel`) | route `#tasks` |
| `TaskGrid.js` | `TaskGrid.ts` | `view/TaskGrid.mjs` `GO.tasks.view.TaskGrid` (`GO.grid.GridPanel`, a header per list) | TasksMain center |
| `TasklistsGrid.js` | `TasklistGrid.ts` | `view/TaskListList.mjs` `GO.tasks.TaskListList` (`GO.list.CheckList`, grouped by TaskListGrouping) | TasksMain west |
| `CategoriesGrid.js` | `TaskCategoryGrid.ts` | `view/TaskCategoryGrid.mjs` `GO.tasks.view.TaskCategoryGrid` (`GO.list.CheckList`) | TasksMain west |
| — | `ScheduleFilter.ts` | `view/ScheduleList.mjs` | TasksMain west |
| `TaskDetail.js` | `TaskDetail.ts` | `view/TaskDetail.mjs` | TasksMain east |
| `TaskDialog.js`, `AlertFields.js` | `TaskDialog.ts` | `view/TaskDialog.mjs`, `alerts.mjs` | TasksMain, board, linkWindow |
| `TaskDialog.js` comment of a new task (comments `ComposerFieldset`) | 26 ExtJS `TaskDialog.js` with GOUI `CommentEditor` | `view/TaskDialog.mjs` "Comment" fieldset with core `GO.comments.CommentEditor` (`fieldNames: false`), new tasks only; added as a Comment once the task is saved (`addComment()`) | TaskDialog |
| `TasklistCombo.js` | `TasklistCombo.ts` | `form/TasklistCombo.mjs` `GO.tasks.form.TasklistCombo` | TaskDialog, ContinueTaskDialog, ImportTaskDialog, CategoryDialog, SettingsPanel |
| `TaskCombo.js` | — | `form/TaskCombo.mjs` `GO.tasks.form.TaskCombo` (tasks the user may write, grouped by list) | other modules' dialogs (none in core) |
| `ProgressCombo.js` | `ProgressCombo.ts` | `form/ProgressCombo.mjs` `GO.tasks.form.ProgressCombo` (`GO.form.LocalCombo`) | TaskDialog, ContinueTaskDialog |
| `TaskDialog.js` (priority inline) | `PriorityCombo.ts` | `form/PriorityCombo.mjs` `GO.tasks.form.PriorityCombo` (`GO.form.LocalCombo`) | TaskDialog |
| `TaskDialog.js` (categories inline) | `TaskCategoryChips.ts` | `form/TaskCategoryChips.mjs` `GO.tasks.form.TaskCategoryChips` (`GO.form.Chips`) | TaskDialog |
| `TaskListGroupingCombo.js` | `TasklistGroupCombo.ts` | `form/TaskListGroupingCombo.mjs` `GO.tasks.form.TaskListGroupingCombo` | TaskListDialog |
| `TasklistDialog.js` | `TasklistDialog.ts` | `view/TaskListDialog.mjs` | TasksMain west |
| `CategoryDialog.js` | `TaskCategoryDialog.ts` | `view/CategoryDialog.mjs` | TasksMain west |
| `ContinueTaskDialog.js` | `ContinueTaskDialog.ts` | `view/ContinueTaskDialog.mjs` | TasksMain, TaskDetail |
| `SubscribeWindow.js` | `SubscribeWindow.ts` | `view/SubscribeDialog.mjs` | TasksMain west |
| `ChooseTasklistDialog.js`, `ChooseTasklistGrid.js` (import: pick a list, then a file) | `ImportTaskDialog.ts` | `view/ImportTaskDialog.mjs` (with TasklistCombo) | TasksMain ⋮ Import |
| `SettingsPanel.js` | `SettingsPanel.ts` | `view/SettingsPanel.mjs` | My account → Tasks |
| `Portlet.js` (with `PortletSettingsDialog`, "Visible lists") | — | `view/TasksPortlet.mjs`; the settings dialog: TasksPortlet openSettings() with core `GO.form.multiselect.Window` over TaskList | start page |
| `TaskLinkDetail.js` | — | `view/TaskLinkCard.mjs`, `linkDetailCards.mjs` | detail of every linked entity |
| `Module.js` `links` | `Index.ts` `linkWindow` | `linkWindow.mjs` (ModuleRegistry `linkWindows`) | "Add link" → Task |
| store `fields` | `Index.ts` interfaces | `model/Task.mjs`, `model/TaskList.mjs` | TaskGrid, TaskListList, TaskCategoryGrid |
| — | — | `boardGroups.mjs`, board in TasksMain (neo only) | TasksMain |
| `ProgressGrid.js` | — | not needed: the status filter of the support module's MainPanel (`support: true`); support has no neo UI | |
| `TasklistGroupDialog.js` | — | not needed: listed in `scripts.txt` but nothing opens it (its store has no entity) | |
| `ParticipantField.js` (`go.community.tasks.ParticipantField`) | — | not needed: not in `scripts.txt` and nothing creates it in 6.8 or 26 (the Task entity has `participants`, but neither TaskDialog edits them, only `responsibleUserId`); event participants are calendar's `go/modules/community/calendar/views/neo/view/field/ParticipantField.mjs` | |
| `ProjectCombo.js` | — | gap: the projects3 (business) project field; projects3 has no neo UI yet (README) | |

## Decisions

- **GridPanel reads several configs only from the instance config** (`groupBy`, `rowLines`, `multiSelect`, the store):
  TaskGrid passes its defaults in `construct()`, the caller's config on top.
- **Names stay with the host.** TaskGrid renders list, category and user names from the `util.mjs` caches;
  TasksMain fills them (`fetchTaskNames()`) for the grid, the board and the detail together and calls
  `refreshRows()`.
- **Categories of a list.** TaskCategoryChips lists every category; TaskDialog narrows it to the chosen list's,
  the global and the user's own (GOUI), TasksMain does the same for TaskCategoryGrid.
- **TaskCombo** as ExtJS: write permission, sorted by list name then title, a list header per list (relation
  `tasklist`, as `Module.js`).
