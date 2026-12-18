# Reminders: component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). The module has no
GOUI client in 26: the 26 column is the classic module root, the same as 6.8.

| 6.8 / 26 ExtJS (module root) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `RemindersModule.php` + `scripts.txt`, `MainPanel.js` (`GO.moduleManager.addModule('reminders', RemindersGrid)`) | `Index.mjs` (`ModuleRegistry.register`) | |
| `RemindersGrid.js` (the module tab: toolbar Add / Delete, grid) | `view/Main.mjs` `GO.legacy.reminders.view.Main` (toolbar + core `GO.grid.GridPanel` over `JsonStore`) | route `#reminders` |
| `ReminderDialog.js` (with its Users tab grid) | `view/ReminderDialog.mjs` `GO.legacy.reminders.view.ReminderDialog` (core `GO.dialog.TabbedFormDialog`; users and groups picked with core `EntitySelectDialog` over Principal / Group) | Main |
| core `GO.dialog.SelectUsers`, `GO.dialog.SelectGroups` (Users tab "Add users" / "Add user groups") | core `GO.form.multiselect.Window` (`EntitySelectDialog.ask()` over Principal / Group) in `ReminderDialog.addPrincipals()` | ReminderDialog |

Component decisions: the grid is the module page itself (classic `addModule` showed `RemindersGrid`), so it stays in
`Main`; the Users tab grid only exists in the dialog. Neo main views are named `Main` (`view/Main.mjs`, `GO.legacy.<module>.view.Main`), like GOUI `Main.ts`.

## Behaviour (2026-12-06)

Classic: `scripts.txt` loads `ReminderDialog.js`, `RemindersGrid.js`, `MainPanel.js` (legacy `GO.moduleManager.addModule`).
Backend unchanged: `controller/ReminderController.php` (legacy `AbstractModelController` over `GO\Base\Model\Reminder`).

| Behaviour | Classic | neo | Status |
|---|---|---|---|
| Module tab "Popup reminders" | `addModule('reminders', RemindersGrid)` | `Index.mjs`, capability `go:legacy:reminders` | done |
| Rights | module access (any level) for every action; admins always; `checkManual()` refuses reminders not made here (events, tasks) | same controller, same rules; no manage distinction (classic had none) | done |
| List of manual reminders (time, name), sortable, paged | `reminders/reminder/store` | `GridPanel` + `JsonStore`, scroll paging | done |
| Add | toolbar Add | toolbar Add (`add`) | done |
| Delete selected | toolbar Delete → store `delete_keys` | toolbar Delete (`delete`) → confirm → `reminders/reminder/delete` per id | done, see Deviations |
| Edit | row double click | row double click | done |
| Dialog: name (required), date + time, snooze time (5 min … 7 days, default 2 h), text (HTML) | `TabbedFormDialog` | `GO.dialog.TabbedFormDialog`, `DateTimeField` (wall time of the user), `SelectField`, `HtmlEditor` | done |
| New reminder starts now | `afterShowAndLoad()` | `ReminderDialog.open()` values | done |
| Users tab: list, Add users, Add user groups (adds members), Delete | `reminderUsers` with `add_users` / `add_groups` / `delete_keys` | same action; pickers: core `EntitySelectDialog` over `Principal` (users) and `Group` (`hideUsers`) | done |
| Users tab disabled until saved; after the first save it opens | `beforeLoad()` / `afterSubmit()` | `setCardDisabled()`, `submit()` keeps a new reminder open on Users | done |
| Linked item | controller accepts `link` (`Model:id`), the classic dialog has no field for it and cleared a stored link on every save | not shown; the loaded `link` is sent back, so a save keeps it | done (better than classic) |
| Delete users | classic grid confirmation | `ConfirmDialog` | done |

## Deviations

- Delete uses `reminders/reminder/delete` (one call per reminder) instead of `delete_keys` on the store action:
  the store's delete path (`Store::processDeleteActions()`) does not run `beforeDelete()`, so `checkManual()` does
  not guard it and a module user can delete any reminder id, also those of events and tasks of other users. Backend
  gap for `master` / `26.0.x`, not patched here.
- Classic's dialog was non-modal; core `TabbedFormDialog` is modal.
- Saving a reminder sends every field: the controller builds the time from `date` + `time` and cleans `text` on each
  submit, so a partial submit would empty them.
- A changed time also moves the users' popups (`reminderUsers` with `add_users` = the current users sets the
  reminder's time on them). Classic left `go_reminders_users.time` at the old time, so the users got the popup at
  the old time. An edit that keeps the time leaves the users' own snoozes alone.
- The user picker is the core `EntitySelectDialog` over `Principal/query` (like every neo user picker): it does
  not apply classic `core/users`' `limit_usersearch` for non-admins and always leaves out disabled users (classic:
  only with `hide_disabled_users`).
- The store action sends names with HTML entities: decoded (`R&D`, not `R&amp;D`).
