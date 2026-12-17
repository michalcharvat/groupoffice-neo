# Notes: runtime diff GO 26 ↔ neo

The same user actions, run with headless Playwright in GO 26's client (`?webclient=classic`: ExtJS shell + the
notes GOUI bundle) and in neo, on **one** go-cards instance and database (card `20261217-023448`, branch
`neo-ui` at master b6d2a9de16: the notes backend and GOUI bundle are the ones `:8026` serves). Per scenario the
runner compares the JMAP calls that change data or query it (normalised: ids become names), the end state read
through JMAP, and what the scenario observes on the screen. Method and runner: `docs/neo-runtime-diff.md`; scenarios:
`e2e/runtimeDiff.scenarios.mjs`; behaviours (rows): `FEATURES.md`, column "26 = neo".

Run 2026-12-17, 38 scenarios (37 desktop, 1 phone), 52 of the 70 FEATURES rows. Evidence (per scenario
`classic.json` / `neo.json` with every request and response, `diff.json`, screenshots) is gitignored, in
`www/views/neo/test-results/runtime-diff/notes-final/`; s11, s35 and s36 were re-run after a driver fix into
`notes-final-rerun/` (the main checkout keeps a copy; the evidence files have tokens and passwords redacted).

**Result:**

- 13 SAME. In 3 of them part of the row was not observed (s13, s25, s39). s13 shows a gap that **both** clients
  share: neither disables a book's Delete without `mayChangeNoteBooks`.
- 8 the same apart from neo's missing `ifInState` (N1): s03, s09, s11, s12, s19, s20, s26, s29.
- 1 the same call in another form (s22, export; 26's file not proven).
- 4 neo bugs: N1 to N4.
- 6 GO 26 bugs, where neo is right (most match 6.8): U1 to U6.
- 2 decided as intended: D1, D2.
- 4 other intended or known differences.

No scenario showed neo losing or corrupting data.

## Findings

| | Finding | Scenarios | Class |
|---|---|---|---|
| N1 | neo sends no `ifInState` with `/set` (26 sends the store's state on every set): no conflict check, a stale client overwrites a newer change without a `stateMismatch` | every set | **neo bug** (core `JmapStore`) |
| N2 | No book checked (also "remember last" with an empty list): neo queries all notes and enables Add; 26 shows an empty grid (s15: queries `noteBookId: []`; s04: no query) and disables Add. The server reads `noteBookId: []` as no restriction, so in s15 26 also gets all notes back | s04, s15 | **neo bug** (parity), fixed: neo loads nothing on open with no book, sends `noteBookId: []` and disables Add; re-run s04 SAME, s15 differs only by U2 |
| N3 | Clicking a book's name: 26 selects only that book, neo toggles it as the box does | s06 | **neo bug** (core CheckList parity), fixed: `CheckList` selects only the clicked row (`clickToAdd` toggles), e2e `notes.spec.mjs` |
| N4 | Deleting the note shown in the detail: neo clears the detail but keeps `#notes/note/<deleted id>`; 26 goes back to `note` | s24 | **neo bug** (minor), fixed 2026-12-17: the module's delete calls `leaveDeletedRecords()` (also Address book, Tasks); e2e `notes.spec.mjs` |
| U1 | Search `name:Alpha`: 26 sends it as plain text (no result); neo parses the prefix to a `name` filter like 6.8 | s14 | GO 26 bug |
| U2 | 26's note dialog offers read-only books and presets one when only that book is checked; neo offers creatable books only | s15, s16 | GO 26 bug |
| U3 | Default editor Markdown: 26 shows the Markdown editor but saves the note as `type: html` (the field is not sent) | s28 | GO 26 bug |
| U4 | Old server-encrypted note (`{GOCRYPT2}`): 26 shows the raw cipher text and enables Edit; neo asks, calls `Note/decrypt` and keeps it read-only (6.8) | s34 | GO 26 bug |
| U5 | Editing an encrypted note: 26 asks for the password twice | s35 | GO 26 bug |
| U6 | Header + → Note: 26 throws `window.isVisible is not a function` (`views/Extjs3/javascript/MainLayout.js:475` calls an ExtJS method on the GOUI note window) and opens nothing | s36 | GO 26 bug |
| D1 | Note dialog: 26 puts every custom-field set on a tab, neo only `isTab` sets (other top-level sets inline on General) | s27 | **intended**: neo honours the set's "Show as tab" setting like 6.8 and core GOUI `FormWindow`; 26's notes dialog overrides that on purpose ("for notes all are tabs", `views/goui/script/NoteDialog.ts:241`); Notes keeps neo's standard entity-form layout |
| D2 | The encrypt button: 26's icon shows the action (`lock` while off), neo's the state (`lock_open` off, `lock` on, pressed) | s31 | **intended**: neo's lock is a toggle button, and a toggle shows its state (icon and pressed); the tooltip "Encrypt" names the action |

Intended or known: "View columns" in neo's grid header ⋮ (s21); the encrypted note in the detail asks on open in 26,
on a click in neo, and a wrong password is a modal in 26, a toast in neo (s32, s33, FEATURES rows 58 and 60); "Start
in" is a radio in 26, a check box in neo (s38, row 64). neo's lists update by push, about 1.5 s after a change
(s09, s12), which is not a difference in result.

Not proven by the drivers (check by hand): 26's password-mismatch message in s31 and neo's wrong-password toast in s33
were not found on the screen; 26's CSV file (s22) comes through the alert, which the scenario does not follow; History
and Links cards (s25); Back on the phone (s39). SAME means the two clients agree on what the scenario observed and on
the JMAP calls and end state, not that every part of the FEATURES row works.

## Per scenario

| Scenario | Rows | Run | 26 = neo | Classification | Evidence |
|---|---|---|---|---|---|
| s01-open: Module opens: books, default book checked, its notes | 1, 8, 9 | SAME | = | same | `notes-final/s01-open/` |
| s02-deeplink: Route to a note outside the grid (Write note in RD Write) | 2 | SAME | = | same | `notes-final/s02-deeplink/` |
| s03-remember: Remember last: starts in the last books, checking one stores it | 9, 10, 64 | DIFFERENT | = N1 | equivalent: 26 also writes the unchanged list once on load; N1 | `notes-final/s03-remember/` |
| s04-remember-empty: Remember last with an empty saved list | 9 | DIFFERENT | ≠ N2 | **neo bug N2**: 26 shows an empty grid (no query captured), neo queries and shows all notes | `notes-final/s04-remember-empty/`; after the fix SAME |
| s05-check-books: Checking a second book filters the grid; title lists the books | 11, 22 | SAME | = | same | `notes-final/s05-check-books/` |
| s06-click-book-name: Clicking a book name (not its box) | 11 | DIFFERENT | ≠ N3 | **neo bug N3**: 26 selects only the clicked book, neo adds it | `notes-final/s06-click-book-name/` |
| s07-select-all: Select all books | 12 | SAME | = | same | `notes-final/s07-select-all/` |
| s08-book-search: Search in the books | 13 | SAME | = | same | `notes-final/s08-book-search/` |
| s09-book-add: Add a book | 14 | DIFFERENT | = N1 | same call and end state; N1. neo list updates by push about 1.5 s later | `notes-final/s09-book-add/` |
| s10-book-menu-rights: Book ⋮ menu: Edit/Delete by level (write book, manage book) | 15, 16 | SAME | = | same | `notes-final/s10-book-menu-rights/` |
| s11-book-edit: Edit a book through ⋮ Edit | 15 | DIFFERENT | = N1 | same call and end state; N1 | `notes-final-rerun/s11-book-edit/` |
| s12-book-delete: Delete a book through ⋮ Delete and confirm | 16 | DIFFERENT | = N1 | same call and end state; N1 | `notes-final/s12-book-delete/` |
| s13-book-delete-no-right: Without mayChangeNoteBooks: Delete of a managed book disabled | 66 | SAME | = part | same, but **neither client disables Delete** without `mayChangeNoteBooks` (row 66 expects it disabled): the same gap in both, not a neo regression | `notes-final/s13-book-delete-no-right/` |
| s14-search: Toolbar search: text, then name:value | 21 | DIFFERENT | ≠ U1 | **26 bug U1**: 26 sends `name:Alpha` as text (no result); neo a `name` filter (6.8 parity) | `notes-final/s14-search/` |
| s15-add-disabled: Add with no book checked, then with only the read-only book | 23 | DIFFERENT | ≠ N2, U2 | **neo bug N2**: no book checked: 26 empty grid and Add disabled, neo all notes and Add enabled. **26 bug U2**: only RD Read checked: 26 presets the read-only book, neo the first creatable (FEATURES row 23) | `notes-final/s15-add-disabled/`; after the N2 fix only U2 differs |
| s16-add-note: Add a note in the checked book: options, required name, save, selected after | 23, 24, 45, 47 | DIFFERENT | ≠ U2 | **26 bug U2**: the 26 picker lists the read-only book, neo only creatable books; same create otherwise; N1 | `notes-final/s16-add-note/` |
| s17-row-detail: Row click: detail, route, Markdown rendered | 25, 32, 33 | SAME | = | same | `notes-final/s17-row-detail/` |
| s18-dblclick: Double click edits | 26 | SAME | = | same | `notes-final/s18-dblclick/` |
| s19-delete-key: Delete key deletes the selection after confirm | 27 | DIFFERENT | = N1 | same call and end state; N1 | `notes-final/s19-delete-key/` |
| s20-multi-delete: Multi-select toolbar: delete two notes | 28 | DIFFERENT | = N1 | same call and end state; N1 | `notes-final/s20-multi-delete/` |
| s21-more-menu: Grid ⋮ menu: Import, Export formats | 30, 31 | DIFFERENT | ≠ I | intended: neo has "View columns" in the grid header ⋮, not in the toolbar ⋮ | `notes-final/s21-more-menu/` |
| s22-export-csv: Export CSV of the shown query | 31 | DIFFERENT | ≈ | both call `Note/export` with the chosen column `name` (neo passes the ids, 26 a back-reference to the same query); neo downloaded a file with the 5 notes, 26 no file within 30 s (its file comes through the alert, not followed): the 26 file is not proven | `notes-final/s22-export-csv/` |
| s23-detail-read: Detail of a read-only note: Edit and Delete disabled | 35, 36 | SAME | = | same | `notes-final/s23-detail-read/` |
| s24-detail-delete: Detail ⋮ Delete with confirm | 36 | DIFFERENT | ≠ N4 | **neo bug N4**: after deleting the shown note neo keeps `#notes/note/<deleted id>`, 26 goes back to `note`; N1 | `notes-final/s24-detail-delete/` |
| s25-detail-cards: Detail cards: custom fields (tab and inline set), comments, links, history | 39, 40, 41, 42, 43 | SAME | = part | same for the custom-field cards, Comments and Files; History and Links were found in neither client (driver or fixture): not proven | `notes-final/s25-detail-cards/` |
| s26-edit-note: Edit an existing note: type switch hidden, rename, save | 35, 47, 50 | DIFFERENT | = N1 | same call and end state; N1 | `notes-final/s26-edit-note/` |
| s27-dialog-tabs: Note dialog: custom field sets as tabs | 52 | DIFFERENT | ≠ D1 | intended (D1, FEATURES row 52): 26 puts every field set on a tab, neo only `isTab` sets | `notes-final/s27-dialog-tabs/` |
| s28-default-editor: New note uses the default editor from the settings (markdown) | 48 | DIFFERENT | ≠ U3 | **26 bug U3**: default editor Markdown: 26 shows the Markdown editor but saves `type: html`; neo saves markdown | `notes-final/s28-default-editor/` |
| s29-switch-type: Switch HTML → Markdown of a new note asks first, then saves as markdown | 49 | DIFFERENT | = N1 | same call and end state; N1 | `notes-final/s29-switch-type/` |
| s30-discard: Closing a changed new note asks to discard | 55 | SAME | = | same | `notes-final/s30-discard/` |
| s31-encrypt-new: Encrypt a new note: mismatch message, then saved encrypted | 56, 57 | DIFFERENT | ≠ D2 | same create (encrypted, decrypts with the password); N1. Intended (D2): the lock button shows the action in 26 (`lock` when off), the state in neo. The 26 mismatch message was not found by the driver: check by hand | `notes-final/s31-encrypt-new/` |
| s32-detail-encrypted: Open an encrypted note in the detail, enter the password | 60 | DIFFERENT | ≠ I | known (FEATURES rows 58, 60): 26 asks on open, neo shows "Click here to decrypt" | `notes-final/s32-detail-encrypted/` |
| s33-detail-wrong-pw: Encrypted note in the detail: wrong password | 60 | DIFFERENT | ≠ I | known: 26 a modal "Wrong password", neo a short toast the driver did not catch: check by hand | `notes-final/s33-detail-wrong-pw/` |
| s34-legacy: Old server-encrypted note: password, Note/decrypt, read-only | 62 | DIFFERENT | ≠ U4 | **26 bug U4**: 26 shows the raw `{GOCRYPT2}…` and enables Edit; neo calls `Note/decrypt` and keeps it read-only (6.8 parity) | `notes-final/s34-legacy/` |
| s35-edit-encrypted-unlock: Edit an encrypted note, turn the lock off, save unencrypted | 58, 59 | DIFFERENT | ≠ U5 | same update (saved unencrypted); N1. **26 bug U5**: 26 asks for the password twice | `notes-final-rerun/s35-edit-encrypted-unlock/` |
| s36-header-add: Header + → Note | 3 | ERROR | ≠ U6 | **26 bug U6**: 26 header + → Note throws `window.isVisible is not a function` (`views/Extjs3/javascript/MainLayout.js:475` on a GOUI window) and opens nothing; neo creates the note in the default book | `notes-final-rerun/s36-header-add/` |
| s38-settings: My account → Notes: default book, start in, default editor | 7, 63, 64, 65 | DIFFERENT | ≠ I | known (FEATURES row 64): 26 "Start in" radio, neo a "Remember last selected note book" check box | `notes-final/s38-settings/` |
| s39-phone-list: Phone: list of the default book, tap a note, back | 44, 61, 67 | SAME | = part | same for the list, no cipher text on tiles, tap → detail and route (phone); Back and the tile subtitle are not driven | `notes-final/s39-phone-list/` |

Not covered yet: the 18 FEATURES rows with an empty "26 = neo" column. Their scenarios go into the same file.
