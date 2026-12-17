# Notes: feature checklist and e2e coverage (pilot)

`PORTING.md` maps components; this file lists **behaviours** and says which ones an e2e test proves. Made
2026-12-17 by reading every handler, JMAP call, route, right and permission check of 26 GOUI
(`views/goui/script`) and 6.8 (`views/extjs3`, removed from this tree in 31e642e3b0), then finding the neo code
and a test for each. Line numbers as of that date.

**Result (79 behaviours; rows 71-79 and the decisions added later the same day):**

| | rows | share |
|---|---|---|
| neo code present | 79 | 100 % |
| e2e asserts it through the UI (✓) | 72 | **91 %** |
| e2e touches it: part asserted, or the test calls a method instead of the control (◐) | 6 | 8 % |
| no e2e (✗) | 1 | 1 % |

So "surely ported" (proven by a test end to end) is 91 %, 99 % counting the partial rows (81 % / 92 % before coverage
card M01, 44 % and 67 % before the dialog, detail, settings and entry point tests of 2026-12-17). A first pass said 30 %;
the Codex review showed that 13 of those tests call `submit()`, `onDelete()` and the like instead of the control,
or assert only part of the row, which the legend counts as ◐. The note book and grid rows 8-31 and row 66
(`notesGridBooks.spec`, the specs now click the search, select all, ⋮ and delete controls), the encryption rows
56-62 (`notesEncryption.spec`) and the dialog, detail, settings and entry point rows 3-7, 32-55, 63-65
(`notesDetailDialog.spec`, `notesEntryPoints.spec`) were added on 2026-12-17.

Found on the way (2026-12-17): with the grid toolbar's search open, selecting rows left the multi select toolbar under
the search field (fixed in `MultiSelectToolbar.scss`); and a background import (`Entity/import`, a CLI process) sends
no push, because `PushDispatcher` rechecks an entity only when its APCu counter changes and the CLI process has its own
APCu: the imported notes show after the next load (server side, GO 26 alike).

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
| 1 | Capability gate, module opens | N`Index.mjs:11` | ◐ notes.spec:8 (opens; without the module: not tested, see "Next") | = s01 |
| 2 | Route `notes/note/<id>`, also a note outside the grid's page | N`Index.mjs:17`, C`modules/ModulePanel.mjs:165`, `:231` | ✓ moduleDeepLinks.spec:17 | = s02 |
| 3 | Header "+" → Note (quick add) | N`Index.mjs:15`, N`view/Main.mjs:524` | ✓ notesEntryPoints.spec:33 (header "+" → Note, Save, the note in its detail and route) | ≠ U6 s36 |
| 4 | Header search result opens the note | N`Index.mjs:17`, C`search/SearchField.mjs:245` | ✓ notesEntryPoints.spec:33 (header search, typed text, click on the result: route and detail) | |
| 5 | Note detail outside the module (link detail window) | N`Index.mjs:20` | ✓ notesEntryPoints.spec:33 (a task's Links card ⋮ → Open: NoteDetail in GO.links.LinkDetailWindow) | |
| 6 | "Add link" → Note on another item: default book, default editor, linked on save | N`linkWindow.mjs:14` | ✓ notesEntryPoints.spec:33 (a task's "+" → Note: default book and editor, Save, Task→Note link) | |
| 7 | My account → Notes card | N`Index.mjs:24` | ✓ notesEntryPoints.spec:118 (avatar menu → My account → Notes tab) | ≠ I s38 |

## Note books (west)

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 8 | Books the user can read, by name | N`view/NoteBookGrid.mjs:37` | ✓ notesGridBooks.spec:148 (the list equals NoteBook/query permissionLevel read, sorted by name) | = s01 |
| 9 | Start with the default book, or the last checked ones (`rememberLastItems`) | N`view/Main.mjs:301` | ✓ notesGridBooks.spec:241 (remembered book, then the default book after a reload) | = s01; = N1 s03; ≠ N2 s04 |
| 10 | Checked books stored in `lastNoteBookIds` when remembering | N`view/Main.mjs:382` | ✓ notesGridBooks.spec:241 (a check box click stores both ids) | = N1 s03 |
| 11 | Checked books filter the grid; the title lists them | N`view/Main.mjs:374` | ✓ notesGridBooks.spec:241 (grid notes, title names the books in check order) | = s05; ≠ N3 s06 |
| 12 | Select all books | N`view/Main.mjs:89`, `:405` | ✓ notesGridBooks.spec:241 (the box checks all, again none: "All notes"); moduleDeepLinks.spec:17 clicks it too | = s07 |
| 13 | Search in the books | N`view/Main.mjs:98`, `:369` | ✓ notesGridBooks.spec:148 (search icon, typed, Enter; empty shows all again) | = s08 |
| 14 | Add a book (+ → NoteBookDialog, save) | N`view/Main.mjs:104`, `:432` | ✓ notesGridBooks.spec:148 | = N1 s09 |
| 15 | Edit a book (⋮ Edit, manage); share panel read-only without manage | N`view/Main.mjs:415`, N`view/NoteBookDialog.mjs:43`, C`form/Dialog.mjs:407` | ✓ notesGridBooks.spec:148 (⋮ Edit opens the book, saved), notesGridBooks.spec:195 (disabled without manage); share panel: notes.spec:171 (read-only book by method: ⋮ Edit is disabled for it) | = s10; = N1 s11 |
| 16 | Delete a book (⋮ Delete: manage and `mayChangeNoteBooks`, confirm) | N`view/Main.mjs:424`, `:444` | ✓ notesGridBooks.spec:148 (⋮ Delete, confirm, gone on the server), notesGridBooks.spec:195 (disabled without manage or `mayChangeNoteBooks`) | = s10; = N1 s12 |
| 17 | Drag notes onto a book moves them (write on the book; 6.8 only, GOUI dropped it) | N`view/Main.mjs:636`, N`view/NoteBookGrid.mjs:31` | ✓ notesGridBooks.spec:427 (mouse drag of one note and of a selection), notesFoundLater.spec:105 (a drop on a book the user only reads moves nothing, the same drag onto a writable book moves the note) | |
| 18 | Saved filters (9 filter types), ANDed with books and search | N`view/Main.mjs:31`, `:113`, `:468` | ◐ notesGridBooks.spec:464 (a checked filter ANDed with book and search, each one narrowing; the filter made by JMAP, one of the 9 types; the filter types themselves: core card C09) | |

## Notes grid (center)

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 19 | Columns: hidden ID / created, creator and modifier names, custom fields; sorted by name | N`view/NoteGrid.mjs` | ✓ notesGridBooks.spec:293 (name order as the header arrow; the column menu has ID, created, creator, modifier and every Note custom field, the creator column shows the name; notesGridBooks.spec:514 a new custom field gets its column; notesFoundLater.spec:173 without a saved state only Name and Modified at of the built-in columns show, sorted by name ascending) | |
| 20 | More notes load on scroll | N`view/NoteGrid.mjs` | ✓ notesGridBooks.spec:494 (40, the mouse wheel loads the other 5) | |
| 21 | Toolbar search, also `name:value` | N`view/Main.mjs:476` | ✓ notesGridBooks.spec:293 (text and `name:"…"`); notes.spec, moduleDeepLinks.spec search by the toolbar too | ≠ U1 s14 |
| 22 | Table title with the count | N`view/Main.mjs:142` | ✓ notesGridBooks.spec:241, :494 ("1 note", "3 notes", "45 notes") | = s05 |
| 23 | Add: enabled with a book the user may create in; the dialog starts in the checked book | N`view/Main.mjs:362`, `:507`, `:533` | ✓ notesGridBooks.spec:293 (starts in the checked book, not the first writable); notes.spec:125 (disabled without a checked book), :286 (enabled for a writable checked book; disabled for a read-only one only when the test user sees one) | ≠ N2, U2 s15; ≠ U2 s16 |
| 24 | A new note is selected and shown after save | N`view/Main.mjs:566`, C`modules/ModulePanel.mjs:291` | ✓ notesGridBooks.spec:293 (the saved note in the detail and selected, no search by the test) | ≠ U2 s16 |
| 25 | Row → detail and route | N`view/Main.mjs:488` | ✓ notesGridBooks.spec:293 (click: detail and `notes/note/<id>`) | = s17 |
| 26 | Double click edits (write, not legacy encrypted) | N`view/Main.mjs:272` | ✓ notesGridBooks.spec:293 (opens the dialog), notesFoundLater.spec:105 (no dialog by double click or Enter on a note of a read-only book), notesEncryption.spec:180 (none for a legacy encrypted note) | = s18 |
| 27 | Delete key deletes the selection | N`view/Main.mjs:258` | ✓ notesGridBooks.spec:293 (one note, then two selected: Yes, gone on the server, the third stays) | = N1 s19 |
| 28 | Multi-select toolbar: delete | N`view/Main.mjs:172`, `:575` | ✓ notes.spec:66 (two rows selected with the mouse, the toolbar's delete button) | = N1 s20 |
| 29 | Multi-select toolbar: batch edit (6.8) | N`view/Main.mjs:165` | ✓ notesGridBooks.spec:514 (custom text field on two of three notes; with push stopped the grid's records hold the values) | |
| 30 | ⋮ Import CSV / XLSX / JSON | N`view/Main.mjs:624`, `:700` | ◐ notesGridBooks.spec:573 (JSON only; no push for background imports, see above; CSV / XLSX mapping: core card C10) | ≠ I s21 |
| 31 | ⋮ Export XLSX / CSV / HTML / JSON of the shown query | N`view/Main.mjs:703` | ◐ notesGridBooks.spec:573 (JSON of the shown book downloaded; XLSX / CSV / HTML with the column dialog: core card C10) | ≠ I s21; ≈ s22 |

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
| 66 | `mayChangeNoteBooks` disables Delete of a book (moduleRights.spec:21 only flips the right) | N`view/Main.mjs:44`, `:427` | ✓ notesGridBooks.spec:195 (with the right taken from every group, Delete is disabled and Edit stays enabled) | = part s13 |

Difference found: 6.8 hid the "+" for a new book without `mayChangeNoteBooks`; GOUI and neo show it (the server
decides on save). Not changed here.

## Phone

| # | Behaviour | neo | e2e | 26 = neo |
|---|---|---|---|---|
| 67 | Tiles: name, start of the content, book line with 2+ books checked | N`view/Main.mjs:181`, `:211` | ✓ notesPhone.spec:39 | = part s39 |
| 68 | Swipe left: delete | N`view/Main.mjs:192` | ✓ notesPhone.spec:39 | |
| 69 | Swipe right: edit, dimmed without write | N`view/Main.mjs:185` | ✓ notesPhone.spec:200 | |
| 70 | Pull down refreshes (missed push) | C`list/PhoneList.mjs:200`, `:267` | ✓ notesPhone.spec:146 | |

## Found later (6.8 / GOUI behaviours checked after the first pass)

| # | Behaviour | neo code | e2e | 26 = neo |
|---|---|---|---|---|
| 71 | Public route `#note/<id>` (6.8), an alias of `notes/note/<id>` | C`../apps/go/view/MainView.mjs` `routeUnknownHash()` | ✓ notesFoundLater.spec:204 (`#note/<id>` becomes `#notes/note/<id>`, the note in the detail) | |
| 72 | Enter edits the selected note (6.8 `onNoteGridKeyPress`), same rules as double click | N`view/Main.mjs:277` | ✓ notes.spec:286 | |
| 73 | Ctrl+Enter in the editor saves the note (6.8 `ctrlenter`) | C`form/HtmlEditor.mjs` `onHtmlCtrlEnter()` saves its `GO.form.Dialog` | ✓ notes.spec:347 (typed text saved, the dialog closes) | |
| 74 | Emoji button in the HTML editor (6.8; GOUI has none) | N`view/NoteDialog.mjs:191` | ✓ notesFoundLater.spec:224 (Emoji button, a pick from the menu, saved in the content) | |
| 75 | Modified column visible; sorted by name (GOUI; 6.8: newest first) | N`view/NoteGrid.mjs:66`, `:106` | ✓ notesFoundLater.spec:173 (no saved state: of the built-in columns only Name and Modified at, Name ascending) | |
| 76 | Batch edit hidden without Note custom field sets | C`grid/BatchEditButton.mjs:70` | ✓ notesFoundLater.spec:260 (Note field sets taken from the user: two rows selected, no batch edit) | |
| 77 | Phone: deleting the shown note goes back to the list | C`modules/ModulePanel.mjs` `leaveDeletedRecords()` | ✓ notesFoundLater.spec:309 (detail ⋮ Delete, Yes: the list again, `#notes`) | |
| 78 | The editor has the focus after a type switch (GOUI) | N`view/NoteDialog.mjs:458`, C`form/HtmlEditor.mjs` focus() once mounted | ✓ notes.spec:347 (Markdown, then HTML again) | |
| 79 | Image upload: progress panel when slow, a message per failed file (GOUI: mask while uploading) | C`form/HtmlEditor.mjs:768`, C`jmap/Uploader.mjs:101` | ✗ core: the upload runs in the shared worker, where Playwright can't slow or fail it; for the core cards C02 / C03 | |

## Differences found (decided 2026-12-17)

From the 6.8 / 26 sources against neo (Codex review, 2026-12-17). Each is decided in `PORTING.md` "Decisions":

- Row 9: "remember last" with an empty saved list: 6.8 falls back to the default book, neo checks none.
  **26**: opening with no book checked loads nothing and disables Add (RUNTIME-DIFF N2); unchecking the last book
  later sends `noteBookId: []`, which the server reads as all notes (26 does the same).
- Row 23: Add with no creatable book checked: 6.8 disables it, GOUI uses the first checked book (U2).
  **Fixed, 6.8**: Add needs a checked book the user may add to; the dialog starts in it. notes.spec:286.
- Row 30: 6.8 Import passes the first checked creatable book. **Fixed, 6.8**: neo passes it as `values.noteBookId`,
  so every imported note goes to that book (the server applies `values` over the file's own `noteBookId`).
- Row 21: 6.8 search knows `created:` / `modified:`. **Keep neo** (`createdat:` / `modifiedat:`): the server's
  filters are `createdAt` / `modifiedAt`, 6.8's names sent filters the server does not know.
- Row 52: GOUI puts every Note custom-field set on a tab; neo only `isTab` sets. **Keep neo** (D1 in RUNTIME-DIFF.md).
- Rows 45, 63: 6.8 warns when the saved default book is gone and clears the picker. **Keep neo**: no caller presets
  a book that is gone (linkWindow falls back to the first creatable book), the settings combo shows
  "Not found or no access!".
- Rows 58, 60: GOUI asks for the password when an encrypted note opens in the detail. **Keep neo**: the last
  password, else a click on the lock (keyboard navigation through the grid would open a prompt per note).
- Row 62: 6.8 detects old encryption by the content prefix and keeps line breaks. **Fixed, 6.8**: neo detects it by
  the `password` property or a `{GOCRYPT}` / `{GOCRYPT2}` prefix and turns line breaks of plain text into `<br>`. `Note/decrypt` handles both
  formats on the server (`Crypt::decrypt()`), so neo does not decrypt `{GOCRYPT}` in the browser.

Found by the dialog, detail, settings and entry point tests (2026-12-17), not changed:

- Row 64: an open notes view keeps the `rememberLastItems` it loaded (`Main.notesSettings`); turned on in My account,
  checks are remembered only after the next load of the view.
- Row 54: the maximise tool keeps its `aria-label` "Maximize" when it restores (only the tooltip changes, `Window.mjs:660`).
- Row 3: with a saved sf/workspaces workspace that holds no notes panel, a notes route (quick add's redirect) leaves
  the workspace's tab shown and no notes tab.
- A note made by JMAP after the app loaded notes, with no push arriving, makes the app's next note save fail with
  "Someone else changed this data meanwhile" (`ifInState`, as GO 26). Specs that save or delete through the app create their data before the app loads it.

## Next

Coverage card M01 (2026-12-17, `notesFoundLater.spec`) added rows 17, 19, 26, 71, 74-77 and the grid values after
a batch edit without a push (row 29). Left: row 1 without the capability (a spec that takes the module from the groups leaves the test user without
notes for minutes after the rights are back, server side, so the specs after it fail); row 79 (upload progress and failures, core cards C02 / C03); the ◐ rows 18, 30, 31 (the
filter types and the CSV / XLSX import and export dialogs, core cards C09 / C10), 50 (prefilled HTML comes from
savemailas, a gap of the e-mail module) and 54 (module close: a modal dialog covers the tab menu). Making this list
semi-automatic in `neo-structure-extract.mjs` (handlers, JMAP calls, routes, rights per module) waits for the
extractor fixes card.
