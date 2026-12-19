# Reminders: feature checklist and test coverage

`PORTING.md` maps components; this file lists **behaviours** and says which test proves each. Made 2026-12-18 (coverage
card M09) from classic `RemindersGrid.js`, `ReminderDialog.js` (module root) and `views/neo`. Line numbers as of that date.

**Result (12 behaviours): 8 ✓, 4 ◐, 0 ✗.**

Legend: ✓ an e2e test does it like a user and asserts component state and the server's end state; ◐ partly, or the test
calls a method instead of the control; ✗ no test. Paths: `N` = `views/neo/view/`; spec `views/neo/e2e/reminders.spec.mjs`
(`reminders.spec:64`).

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Route `#reminders` (capability `go:legacy:reminders`) | `Index.mjs:7` | ✓ reminders.spec:64 (openModule) |
| 2 | Grid of the reminders (`reminders/reminder/store`): time and name, paged | N`Main.mjs:77`, `:103` | ✓ reminders.spec:64 (the edited reminder found, its time) |
| 3 | Add opens an empty reminder dialog | N`Main.mjs:46` | ✓ reminders.spec:64 (the Add button) |
| 4 | Name, date and time, snooze time; Save | N`ReminderDialog.mjs:77`, `:281` | ◐ reminders.spec:64 (name typed, Save button; date, time and snooze set as values) |
| 5 | A new reminder stays open after its first save, on its Users tab (classic afterSubmit) | N`ReminderDialog.mjs:241` | ◐ reminders.spec:64 (the saved id, not modified; the active tab not asserted) |
| 6 | An existing reminder closes on save, the grid reloads | N`ReminderDialog.mjs:241`, N`Main.mjs:124` | ✓ reminders.spec:64 |
| 7 | A changed time moves the users' popups to it | N`ReminderDialog.mjs:298` | ◐ reminders.spec:64 (the user stays assigned after the time change; the popup's time not asserted) |
| 8 | Edit loads the date and time back from the user's formats (double click on a row) | N`ReminderDialog.mjs:59`, N`Main.mjs:94` | ◐ reminders.spec:64 (`edit()` called, the loaded time asserted; the double click not) |
| 9 | Users tab: "Add users" / "Add user groups" pick principals and groups | N`ReminderDialog.mjs:198` | ✓ reminders.spec:64 ("Add user groups" picks a test group: its member is listed; "Add users" picks the user, searched in the picker) |
| 10 | Users tab: Delete removes the selected users | N`ReminderDialog.mjs:217` | ✓ reminders.spec:64 (row clicked, Delete button, confirmed, twice) |
| 11 | Delete of the selected reminders after a question | N`Main.mjs:134` | ✓ reminders.spec:64 (toolbar Delete, confirm, row gone) |
| 12 | Delete is enabled only with a selection | N`Main.mjs:110` | ✓ reminders.spec:64 (disabled after clearing the selection, enabled with the row) |
