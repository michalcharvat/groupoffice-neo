# Tasks: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). Differences to GOUI and the board:
`README.md`.

| 6.8 ExtJS (`views/extjs3`) | 26 GOUI (`views/goui/script`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|---|
| `Module.js` | `Index.ts` | `Index.mjs` (`ModuleRegistry.register`) | |
| `MainPanel.js` | `Main.ts` | `view/Main.mjs` `GO.community.tasks.view.Main` (`GO.modules.ModulePanel`) | route `#tasks` |
| `TaskGrid.js` | `TaskGrid.ts` | `view/TaskGrid.mjs` `GO.community.tasks.view.TaskGrid` (`GO.grid.GridPanel`, a header per list) | Main center |
| `TasklistsGrid.js` | `TasklistGrid.ts` | `view/TaskListList.mjs` `GO.community.tasks.TaskListList` (`GO.list.CheckList`, grouped by TaskListGrouping) | Main west |
| `CategoriesGrid.js` | `TaskCategoryGrid.ts` | `view/TaskCategoryGrid.mjs` `GO.community.tasks.view.TaskCategoryGrid` (`GO.list.CheckList`) | Main west |
| — | `ScheduleFilter.ts` | `view/ScheduleList.mjs` | Main west |
| `TaskDetail.js` | `TaskDetail.ts` | `view/TaskDetail.mjs` (fields: core `GO.detail.PropertyList`) | Main east |
| `TaskDialog.js`, `AlertFields.js` | `TaskDialog.ts` | `view/TaskDialog.mjs`, `alerts.mjs` | Main, board, linkWindow |
| `TaskDialog.js` comment of a new task (comments `ComposerFieldset`) | 26 ExtJS `TaskDialog.js` with GOUI `CommentEditor` | `view/TaskDialog.mjs` "Comment" fieldset with core `GO.comments.CommentEditor` (`fieldNames: false`), new tasks only; added as a Comment once the task is saved (`addComment()`) | TaskDialog |
| `TasklistCombo.js` | `TasklistCombo.ts` | `form/TasklistCombo.mjs` `GO.community.tasks.form.TasklistCombo` | TaskDialog, ContinueTaskDialog, ImportTaskDialog, CategoryDialog, SettingsPanel |
| `TaskCombo.js` | — | `form/TaskCombo.mjs` `GO.community.tasks.form.TaskCombo` (tasks the user may write, grouped by list) | other modules' dialogs (none in core) |
| `ProgressCombo.js` | `ProgressCombo.ts` | `form/ProgressCombo.mjs` `GO.community.tasks.form.ProgressCombo` (`GO.form.LocalCombo`) | TaskDialog, ContinueTaskDialog |
| `TaskDialog.js` (priority inline) | `PriorityCombo.ts` | `form/PriorityCombo.mjs` `GO.community.tasks.form.PriorityCombo` (`GO.form.LocalCombo`) | TaskDialog |
| `TaskDialog.js` (categories inline) | `TaskCategoryChips.ts` | `form/TaskCategoryChips.mjs` `GO.community.tasks.form.TaskCategoryChips` (`GO.form.Chips`) | TaskDialog |
| `TaskListGroupingCombo.js` | `TasklistGroupCombo.ts` | `form/TaskListGroupingCombo.mjs` `GO.community.tasks.form.TaskListGroupingCombo` | TaskListDialog |
| `TasklistDialog.js` | `TasklistDialog.ts` | `view/TaskListDialog.mjs` | Main west |
| `CategoryDialog.js` | `TaskCategoryDialog.ts` | `view/CategoryDialog.mjs` | Main west |
| `ContinueTaskDialog.js` | `ContinueTaskDialog.ts` | `view/ContinueTaskDialog.mjs` | Main, TaskDetail |
| `SubscribeWindow.js` | `SubscribeWindow.ts` | `view/SubscribeDialog.mjs` | Main west |
| `ChooseTasklistDialog.js`, `ChooseTasklistGrid.js` (import: pick a list, then a file) | `ImportTaskDialog.ts` | `view/ImportTaskDialog.mjs` (with TasklistCombo) | Main ⋮ Import |
| `SettingsPanel.js` | `SettingsPanel.ts` | `view/SettingsPanel.mjs` | My account → Tasks |
| `Portlet.js` (with `PortletSettingsDialog`, "Visible lists") | — | `view/TasksPortlet.mjs`, a `TaskGrid` subclass as in 26 (own column state `tasks-portlet`, list headers, sized to its rows; a click opens the task, the check completes it); the settings dialog: TasksPortlet openSettings() with core `GO.form.multiselect.Window` over TaskList | start page |
| `TaskLinkDetail.js` | — | `view/TaskLinkCard.mjs`, `linkDetailCards.mjs` | detail of every linked entity |
| `Module.js` `links` | `Index.ts` `linkWindow` | `linkWindow.mjs` (ModuleRegistry `linkWindows`) | "Add link" → Task |
| store `fields` | `Index.ts` interfaces | `model/Task.mjs`, `model/TaskList.mjs` | TaskGrid, TaskListList, TaskCategoryGrid |
| — | — | `boardGroups.mjs`, board in Main (neo only) | Main |
| `ProgressGrid.js` | — | not needed: the status filter of the support module's MainPanel (`support: true`); support has no neo UI | |
| `TasklistGroupDialog.js` | — | not needed: listed in `scripts.txt` but nothing opens it (its store has no entity) | |
| `ParticipantField.js` (`go.community.tasks.ParticipantField`) | — | not needed: not in `scripts.txt` and nothing creates it in 6.8 or 26 (the Task entity has `participants`, but neither TaskDialog edits them, only `responsibleUserId`); event participants are calendar's `go/modules/community/calendar/views/neo/view/field/ParticipantField.mjs` | |
| `ProjectCombo.js` | — | gap: the projects3 (business) project field; projects3 has no neo UI yet (README) | |

## Decisions

- **GridPanel reads several configs only from the instance config** (`groupBy`, `rowLines`, `multiSelect`, the store):
  TaskGrid passes its defaults in `construct()`, the caller's config on top.
- **Names stay with the host.** TaskGrid renders list, category and user names from the `util.mjs` caches;
  Main fills them (`fetchTaskNames()`) for the grid, the board and the detail together and calls
  `refreshRows()`.
- **Categories of a list.** TaskCategoryChips lists every category; TaskDialog narrows it to the chosen list's,
  the global and the user's own (GOUI), Main does the same for TaskCategoryGrid.
- **TaskCombo** as ExtJS: write permission, sorted by list name then title, a list header per list (relation
  `tasklist`, as `Module.js`).
