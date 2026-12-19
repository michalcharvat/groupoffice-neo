# Synchronization (sync): feature checklist and test coverage

`PORTING.md` maps components; this file lists **behaviours** and says which test proves each. Made 2026-12-18 (coverage
card M09) from classic `Settings.js` (module root), core `go.User.checkForNewDevices()` and `views/neo`. Line numbers as
of that date.

**Result (11 behaviours): 10 ✓, 1 ◐, 0 ✗.**

Legend: ✓ an e2e test does it like a user and asserts component state and the server's end state; ◐ partly, or a unit
test proves the logic; ✗ no test. Paths: `N` = `views/neo/`; spec `views/neo/e2e/sync.spec.mjs`, the account picker
in `modules/email/views/neo/e2e/email.spec.mjs`, unit `www/views/neo/tests/smallFields.test.mjs`
("GO.legacy.sync.view.SyncBooksField value").

With the amd checkout mounted, amd/sync takes the legacy module's registry name (board card 20261217-203549): then
My account has no legacy Synchronization card (the sync.spec settings test then fails to find it; email.spec skips). The device questions are answered with `confirm()` (the dialog's answer, then close), as every spec does.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | My account → Synchronization card for users with `go:legacy:sync` | N`Index.mjs:59` | ✓ sync.spec:17 (avatar menu → My account → the Synchronization tab) |
| 2 | "Allow delete via synchronization" with its hint, saved as `syncSettings.allowDeletes` | N`view/SettingsPanel.mjs:44` | ✓ sync.spec:17 (click, Save, User/get) |
| 3 | E-mail account to synchronize: only accounts the edited user may write, 0 = none | N`view/SettingsPanel.mjs:53`, `:86` | ✓ sync.spec:181 (the edited user's account picked in the list, saved as `syncSettings.account_id`); email.spec:44 (the store filter) |
| 4 | Note books to synchronize (books the user can read), only with the notes module | N`view/SettingsPanel.mjs:60` | ✓ sync.spec:17 (two books checked, saved as `syncSettings.noteBooks`) |
| 5 | Address books to synchronize, only with the address book module | N`view/SettingsPanel.mjs:61` | ✓ sync.spec:181 (a book checked and starred, saved as the default of `syncSettings.addressBooks`) |
| 6 | The first checked book becomes the default (star) | N`view/SyncBooksField.mjs:42` | ✓ sync.spec:17 (A checked: A starred) |
| 7 | The star of another checked book makes it the default; unchecked books have no star | N`view/SyncBooksField.mjs:76`, `:114`, `:152` | ✓ sync.spec:17 (star of B; A unchecked has no star; saved `isDefault` on B) |
| 8 | The value keeps the default apart and submits `[{<idField>, isDefault}]`; a new default counts as a change | N`view/SyncBooksField.mjs:26`, `:58`, `:66` | ◐ smallFields.test (unit) and sync.spec:17 (the saved list) |
| 9 | An administrator editing another user sees that user's books and accounts | N`view/SettingsPanel.mjs:69` | ✓ sync.spec:181 (System settings → Users, a new user: the book shared with them listed, the administrator's own book not; their account in the picker, the administrator's account matching the same search not) |
| 10 | After login, a new ActiveSync device (client status "new") is confirmed: Yes allows it | N`Index.mjs:22` | ✓ sync.spec:123 (Yes → `allowed`) |
| 11 | No denies the device; only that client's status is written | N`Index.mjs:46` | ✓ sync.spec:123 (No → `denied`) |

Not ported, as in 26 (`PORTING.md`): the legacy calendar and tasks panels.
