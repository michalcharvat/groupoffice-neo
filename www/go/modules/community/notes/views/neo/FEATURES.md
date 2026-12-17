# Notes: feature checklist and e2e coverage (pilot)

`PORTING.md` maps components; this file lists **behaviours** and says which ones an e2e test proves. Made
2026-12-17 by reading every handler, JMAP call, route, right and permission check of 26 GOUI
(`views/goui/script`) and 6.8 (`views/extjs3`, removed from this tree in 31e642e3b0), then finding the neo code
and a test for each. Line numbers as of that date.

**Result (70 behaviours):**

| | rows | share |
|---|---|---|
| neo code present | 70 | 100 % |
| e2e asserts it through the UI (✓) | 42 | **60 %** |
| e2e touches it: part asserted, or the test calls a method instead of the control (◐) | 14 | 20 % |
| no e2e (✗) | 14 | 20 % |

So "surely ported" (proven by a test end to end) is 60 %, 80 % counting the partial rows (21 % and 54 % before the
dialog, detail, settings and entry point tests of 2026-12-17). The code is there for every
row; the rest is ported but not verified. A first pass said 30 %; the Codex review showed that 13 of those tests
call `submit()`, `onDelete()` and the like instead of the control, or assert only part of the row, which the legend
counts as ◐.

Not counted: things core tests prove for every module (phone bottom bar, window centring, grid column widths) and
savemailas "save e-mail as note" with attachments (GOUI `tmpFiles`), a gap of savemailas (`modules/email/views/neo/PORTING.md`).

Paths: `N` = `views/neo/`, `C` = `www/views/neo/src/`, tests by file name (`views/neo/e2e/` of the module that owns them).

Column "26 = neo": the runtime diff of 2026-12-17 (`RUNTIME-DIFF.md`), the same user actions in GO 26's client and
in neo on one server, per scenario (`s01` …): `=` same JMAP calls and end state, `= part` same, but part of the row
was not observed, `≈` the same call in another form, `= N1` same except neo's missing `ifInState`, `≠` a difference
with its finding (N = neo bug, U = 26 bug, D = decided difference, I = intended or known). Empty: no scenario for the row yet.

## Module entry points

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 1 | Capability gate, module opens | N`Index.mjs:11` | ◐ notes.spec:12 (opens; no test without the capability) | = s01 |
| 2 | Route `notes/note/<id>`, also a note outside the grid's page | N`Index.mjs:17`, C`modules/ModulePanel.mjs:165`, `:231` | ✓ moduleDeepLinks.spec:17 | = s02 |
| 3 | Header "+" → Note (quick add) | N`Index.mjs:15`, N`view/Main.mjs:524` | ✓ notesEntryPoints.spec:33 (header "+" → Note, Save, the note in its detail and route) | ≠ U6 s36 |
| 4 | Header search result opens the note | N`Index.mjs:17`, C`search/SearchField.mjs:245` | ✓ notesEntryPoints.spec:33 (header search, typed text, click on the result: route and detail) | |
| 5 | Note detail outside the module (link detail window) | N`Index.mjs:20` | ✓ notesEntryPoints.spec:33 (a task's Links card ⋮ → Open: NoteDetail in GO.links.LinkDetailWindow) | |
| 6 | "Add link" → Note on another item: default book, default editor, linked on save | N`linkWindow.mjs:14` | ✓ notesEntryPoints.spec:33 (a task's "+" → Note: default book and editor, Save, Task→Note link) | |
| 7 | My account → Notes card | N`Index.mjs:24` | ✓ notesEntryPoints.spec:118 (avatar menu → My account → Notes tab) | ≠ I s38 |

## Note books (west)

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 8 | Books the user can read, by name | N`view/NoteBookGrid.mjs:37` | ◐ notesPhone.spec:71 (taps one book; list, names, order not asserted) | = s01 |
| 9 | Start with the default book, or the last checked ones (`rememberLastItems`) | N`view/Main.mjs:301` | ◐ notes.spec:63 (uses the checked book, does not compare it with the setting) | = s01; = N1 s03; ≠ N2 s04 |
| 10 | Checked books stored in `lastNoteBookIds` when remembering | N`view/Main.mjs:382` | ✗ | = N1 s03 |
| 11 | Checked books filter the grid; the title lists them | N`view/Main.mjs:374` | ◐ notesPhone.spec:67 (filter; title not asserted) | = s05; ≠ N3 s06 |
| 12 | Select all books | N`view/Main.mjs:89`, `:405` | ◐ moduleDeepLinks.spec:32 (method call) | = s07 |
| 13 | Search in the books | N`view/Main.mjs:98`, `:369` | ✗ | = s08 |
| 14 | Add a book (+ → NoteBookDialog, save) | N`view/Main.mjs:104`, `:432` | ✗ | = N1 s09 |
| 15 | Edit a book (⋮ Edit, manage); share panel read-only without manage | N`view/Main.mjs:415`, N`view/NoteBookDialog.mjs:43`, C`form/Dialog.mjs:407` | ◐ notes.spec:100 (share panel asserted; dialog opened by method, not ⋮ Edit) | = s10; = N1 s11 |
| 16 | Delete a book (⋮ Delete: manage and `mayChangeNoteBooks`, confirm) | N`view/Main.mjs:424`, `:444` | ✗ | = s10; = N1 s12 |
| 17 | Drag notes onto a book moves them (write on the book; 6.8 only, GOUI dropped it) | N`view/Main.mjs:636`, N`view/NoteBookGrid.mjs:31` | ✗ | |
| 18 | Saved filters (9 filter types), ANDed with books and search | N`view/Main.mjs:31`, `:113`, `:468` | ✗ | |

## Notes grid (center)

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 19 | Columns: hidden ID / created, creator and modifier names, custom fields; sorted by name | N`view/NoteGrid.mjs` | ◐ gridHeaderMenuName.spec:6 (column menu only) | |
| 20 | More notes load on scroll | N`view/NoteGrid.mjs` | ✗ | |
| 21 | Toolbar search, also `name:value` | N`view/Main.mjs:476` | ◐ notes.spec:31 (method call) | ≠ U1 s14 |
| 22 | Table title with the count | N`view/Main.mjs:142` | ✗ | = s05 |
| 23 | Add: enabled with a book the user may create in; the dialog starts in the checked book | N`view/Main.mjs:362`, `:507`, `:533` | ◐ notes.spec:19 (button clicked; checked book and disabled state not asserted) | ≠ N2, U2 s15; ≠ U2 s16 |
| 24 | A new note is selected and shown after save | N`view/Main.mjs:566`, C`modules/ModulePanel.mjs:291` | ◐ notes.spec:32 (test searches and opens the detail itself) | ≠ U2 s16 |
| 25 | Row → detail and route | N`view/Main.mjs:488` | ◐ notesPhone.spec:94, :280 (detail asserted; route of a tap not) | = s17 |
| 26 | Double click edits (write, not legacy encrypted) | N`view/Main.mjs:272` | ✗ | = s18 |
| 27 | Delete key deletes the selection | N`view/Main.mjs:258` | ✗ | = N1 s19 |
| 28 | Multi-select toolbar: delete | N`view/Main.mjs:172`, `:575` | ◐ notes.spec:56 (real selection; delete by method, not the toolbar button) | = N1 s20 |
| 29 | Multi-select toolbar: batch edit (6.8) | N`view/Main.mjs:165` | ✗ | |
| 30 | ⋮ Import CSV / XLSX / JSON | N`view/Main.mjs:624`, `:700` | ✗ | ≠ I s21 |
| 31 | ⋮ Export XLSX / CSV / HTML / JSON of the shown query | N`view/Main.mjs:703` | ✗ | ≠ I s21; ≈ s22 |

## Detail (east)

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 32 | Name and HTML content, sanitised | N`view/NoteDetail.mjs:64`, C`Markdown.mjs:40`; server sanitises (`model/Note.php:123`) | ✓ notesDetailDialog.spec:111 (name, HTML; `onerror` and `<script>` gone, none ran) | = s17 |
| 33 | Markdown content rendered | N`view/NoteDetail.mjs:81` | ✓ notesDetailDialog.spec:111 (heading and bold rendered, inline handler dropped) | = s17 |
| 34 | Image opens large on click | N`view/NoteDetail.mjs:100` | ✓ notesDetailDialog.spec:111 (click on a blob image opens GO.view.ImageWindow with its URL) | |
| 35 | Edit by write level | N`view/NoteDetail.mjs:56`, C`detail/Panel.mjs` | ✓ notesDetailDialog.spec:167 (Edit disabled on a read book, enabled on a write book and opens the note) | = s23; = N1 s26 |
| 36 | ⋮ Delete by delete level, confirm | C`detail/Panel.mjs:349`, `:639`, N`view/Main.mjs:602` | ✓ notesDetailDialog.spec:111, :167 (⋮ Delete: No keeps, Yes deletes; dimmed without delete level) | = s23; ≠ N4 s24 |
| 37 | ⋮ Print | C`detail/Panel.mjs:343`, `:731` | ✓ notesDetailDialog.spec:111 (⋮ Print: the print frame holds the note) | |
| 38 | Add (+) menu: E-mail files | C`links/AddLinkButton.mjs:104` | ✓ notesEmailFiles.spec:11 | |
| 39 | Files button and card | C`detail/Panel.mjs:195`, C`detail/FilesPanel.mjs:124` | ✓ files.spec:249 (Browse in the files card), notesDetailDialog.spec:218 (toolbar Files button: the note folder in the file browser window) | = part s25 |
| 40 | Custom fields card | N`view/NoteDetail.mjs:32` | ✓ notesDetailDialog.spec:218 (set name and value in the card) | = part s25 |
| 41 | Comments card | N`view/NoteDetail.mjs:32` | ✓ comments.spec:73, :113 | = part s25 |
| 42 | Links card, link browse | N`view/NoteDetail.mjs:32`, C`detail/Panel.mjs:195` | ✓ notesDetailDialog.spec:218 (Links card: linkCards.spec:29; toolbar link browser lists the linked note) | = part s25 |
| 43 | History card | N`view/NoteDetail.mjs:32` | ✓ history.spec:8 | = part s25 |
| 44 | Phone: back to the list | N`view/Main.mjs:283` | ✓ notesDetailDialog.spec:218 (phone: the detail's back button shows the list) | = part s39 |

## Note dialog

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 45 | Name required; book picker lists creatable books, shows a preset id by name | N`view/NoteDialog.mjs:129`, N`form/NoteBookCombo.mjs:33`, C`form/ComboBox.mjs:638` | ✓ notesDetailDialog.spec:298 (preset checked book by name; picker options = creatable books; empty name keeps the dialog open) | ≠ U2 s16 |
| 46 | Move an existing note to another book (write on both) | N`view/NoteDialog.mjs:129`; both books checked by the server (`AclItemEntity.php:402`) | ✓ notesDetailDialog.spec:298 (picker → other book, Save: noteBookId moved; a create-only book is not offered) | |
| 47 | Edit and save | N`view/NoteDialog.mjs` | ✓ notes.spec:8, notesDetailDialog.spec (saveDialog() with `page` clicks Save) | ≠ U2 s16; = N1 s26 |
| 48 | Editor of a new note from the settings | N`view/NoteDialog.mjs:112` | ✓ notesEntryPoints.spec:118 (default editor Markdown set in My account → Add opens the Markdown field) | ≠ U3 s28 |
| 49 | HTML ↔ Markdown switch of a new note, clearing asks first | N`view/NoteDialog.mjs:431` | ✓ notesDetailDialog.spec:373 (empty: no question; with text: No keeps it, Yes clears; saved as markdown) | = N1 s29 |
| 50 | Existing note keeps its type (switch hidden); prefilled content is HTML | N`view/NoteDialog.mjs:200` | ◐ notesDetailDialog.spec:373 (existing Markdown note: switch hidden, saved as markdown; prefilled HTML of a new note not tested) | = N1 s26 |
| 51 | Pasted / dropped images uploaded as blobs | N`view/NoteDialog.mjs:189` | ✓ notesDetailDialog.spec:438 (pasted and dropped PNG: two blob images saved) | |
| 52 | Custom field tabs | C`form/Dialog.mjs:551` | ✓ notesDetailDialog.spec:218 (an `isTab` set is a dialog tab; its field saved by Save) | ≠ D1 s27 |
| 53 | Links of a new note | N`view/NoteDialog.mjs:37` | ✓ notesDetailDialog.spec:438 (link picked before the first save, created with the note) | |
| 54 | Size, maximise; closes with the module | N`view/NoteDialog.mjs:39`, C`Window.mjs:660`, N`view/Main.mjs:238` | ◐ notesDetailDialog.spec:438, window.spec:6, :84 (maximise / restore by the header tool; module close by method: a modal dialog covers the tab menu) | |
| 55 | Discard-changes question, encryption changes included | N`view/NoteDialog.mjs:391` | ✓ notesDetailDialog.spec:438 (Close with a change: No keeps, Yes discards; the lock alone asks too) | = s30 |

## Encryption

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 56 | Lock: password and confirmation, "Passwords do not match" | N`view/NoteDialog.mjs:225`, `:361` | ✓ notesEncryption.spec:85 | ≠ D2 s31 |
| 57 | Content encrypted in the browser on save, readable by 26 GOUI (`{ENCRYPTED}`) | N`view/NoteDialog.mjs:342`, N`view/Encrypt.mjs:76` | ✓ notesEncryption.spec:85 (decrypted with GOUI `aesGcmDecrypt`) | ≠ D2 s31 |
| 58 | Encrypted note in the dialog: last password, else asks; wrong password | N`view/NoteDialog.mjs:251` | ✓ notesEncryption.spec:85 | ≠ U5 s35 |
| 59 | Lock turned off: saved unencrypted | N`view/NoteDialog.mjs:379` | ✓ notesEncryption.spec:85 | ≠ U5 s35 |
| 60 | Detail: lock, click to decrypt, wrong password | N`view/NoteDetail.mjs:74`, `:110`, `:134` | ✓ notesEncryption.spec:85 (found: no neo toast showed, `Notify.mjs` used neo 13 position names; fixed) | ≠ I s32; ≠ I s33 |
| 61 | Phone tile never shows encrypted content | N`view/Main.mjs:216` | ✓ notesEncryption.spec:226 | = part s39 |
| 62 | Old server-encrypted notes (`{GOCRYPT}`): `Note/decrypt`, read-only | N`view/Encrypt.mjs:52`, `:113`, N`view/NoteDetail.mjs:56` | ✓ notesEncryption.spec:180 (`{GOCRYPT2}` fixture; the older `{GOCRYPT}` format not tested) | ≠ U4 s34 |

## Settings and rights

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 63 | Default note book | N`view/SettingsPanel.mjs:22` | ✓ notesEntryPoints.spec:118 (combo pick by name, Save; the default book checked in a fresh view) | ≠ I s38 |
| 64 | Start in the default or the last book (26: radio, neo: check box) | N`view/SettingsPanel.mjs:27` | ✓ notesEntryPoints.spec:118 (off: starts in the default book; on: the last checked book comes back) | = N1 s03; ≠ I s38 |
| 65 | Default editor | N`view/SettingsPanel.mjs:32` | ✓ notesEntryPoints.spec:118 (Markdown picked, saved, used by Add) | ≠ I s38 |
| 66 | `mayChangeNoteBooks` disables Delete of a book (moduleRights.spec:21 only flips the right) | N`view/Main.mjs:44`, `:427` | ✗ | = part s13 |

Difference found: 6.8 hid the "+" for a new book without `mayChangeNoteBooks`; GOUI and neo show it (the server
decides on save). Not changed here.

## Phone

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 67 | Tiles: name, start of the content, book line with 2+ books checked | N`view/Main.mjs:181`, `:211` | ✓ notesPhone.spec:39 | = part s39 |
| 68 | Swipe left: delete | N`view/Main.mjs:192` | ✓ notesPhone.spec:130 | |
| 69 | Swipe right: edit, dimmed without write | N`view/Main.mjs:185` | ✓ notesPhone.spec:198 | |
| 70 | Pull down refreshes (missed push) | C`list/PhoneList.mjs:200`, `:267` | ✓ notesPhone.spec:144 | |

## Differences found (decide or fix, not tested)

From the 6.8 / 26 sources against neo (Codex review, 2026-12-17), file:line in the review run:

- Row 9: "remember last" with an empty saved list: 6.8 falls back to the default book, neo checks none (all notes).
- Row 23: Add with no creatable book checked: 6.8 disables it, GOUI uses the first checked book, neo uses the
  first creatable book even when it is not checked.
- Row 30: 6.8 Import passes the first checked creatable book; neo's import dialog gets no book.
- Row 21: 6.8 search knows `created:` / `modified:`; neo knows `createdat:` / `modifiedat:`, an unknown prefix is text.
- Row 52: GOUI puts every Note custom-field set on a tab; neo only `isTab` sets. Observed in s27, decided as
  intended (D1 in RUNTIME-DIFF.md).
- Rows 45, 63: 6.8 warns when the saved default book is gone and clears the picker.
- Rows 58, 60, 62: GOUI asks for the password when an encrypted note opens in the detail; neo tries the last
  password, else waits for a click. 6.8 detects old encryption by the content prefix, decrypts `{GOCRYPT}` in the
  browser and keeps line breaks; neo detects it by the `password` property and asks the server for both formats.

Not in the list yet (6.8 or GOUI behaviour, neo code not checked): the public `#note/<id>` route (neo alias in
`apps/go/view/MainView.mjs:1288`), Enter edits the selected note, Ctrl+Enter saves the dialog, emoji button in the
6.8 editor, Modified column visible and newest first in 6.8, Batch edit hidden without custom field sets, phone
returns to the list after a delete, editor focus after a type switch, upload mask and per-file message.

Found by the dialog, detail, settings and entry point tests (2026-12-17), not changed:

- Row 64: an open notes view keeps the `rememberLastItems` it loaded (`Main.notesSettings`); turned on in My account,
  checks are remembered only after the next load of the view.
- Row 54: the maximise tool keeps its `aria-label` "Maximize" when it restores (only the tooltip changes, `Window.mjs:660`).
- Row 3: with a saved sf/workspaces workspace that holds no notes panel, a notes route (quick add's redirect) leaves
  the workspace's tab shown and no notes tab.
- A note made by JMAP after the app loaded notes, with no push arriving, makes the app's next note save fail with
  "Someone else changed this data meanwhile" (`ifInState`, as GO 26). Specs create their data before the app loads it.

## Next

The ✗ rows are on the board as e2e cards (encryption first: a wrong save loses the note's text). Making this list
semi-automatic in `neo-structure-extract.mjs` (handlers, JMAP calls, routes, rights per module) waits for the
extractor fixes card.
