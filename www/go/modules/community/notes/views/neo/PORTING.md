# Notes: component map 6.8 → 26 → neo (the reference port)

A module is ported **by component, not by page**: list the components of the classic client (6.8 `views/extjs3`)
and of GOUI (26 `views/goui`) first, give every reusable one exactly one neo component with the matching name, then
assemble the pages from them. A dialog, settings panel or filter never configures the same picker, grid or list
inline again. Rule: `docs/neo-code-style.md`, "A picker of a module entity is a module component"; skills go:neo
and go:neo-port.

| 6.8 ExtJS (`views/extjs3`) | 26 GOUI (`views/goui/script`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|---|
| `Module.js` | `Index.ts` (`modules.register`) | `Index.mjs` (`ModuleRegistry.register`) | |
| `MainPanel.js` | `Main.ts` | `view/Main.mjs` `GO.notes.view.Main` (a `GO.modules.ModulePanel`; neo modules name their main view `Main` like GOUI `Main.ts`: one name across stacks, the namespace keeps it unique) | route `#notes` |
| `NoteBookGrid.js` (`go.NavGrid`) | `NoteBookGrid.ts` | `view/NoteBookGrid.mjs` `GO.notes.view.NoteBookGrid` (`GO.list.CheckList`) | Main west |
| `NoteGrid.js` (`go.grid.GridPanel`) | `NoteGrid.ts` | `view/NoteGrid.mjs` `GO.notes.view.NoteGrid` (`GO.grid.GridPanel`) | Main center |
| `NoteDetail.js` | `NoteDetail.ts` | `view/NoteDetail.mjs` `GO.notes.view.NoteDetail` | Main east, link detail window (`Index.mjs`) |
| `NoteDialog.js` | `NoteDialog.ts` | `view/NoteDialog.mjs` `GO.notes.view.NoteDialog` | Main, linkWindow |
| `NoteBookDialog.js` | `NoteBookDialog.ts` | `view/NoteBookDialog.mjs` `GO.notes.view.NoteBookDialog` | Main |
| `NoteBookCombo.js` | `NoteBookCombo.ts` | `form/NoteBookCombo.mjs` `GO.notes.form.NoteBookCombo` (`GO.form.ComboBox`) | NoteDialog, SettingsPanel |
| `SettingsPanel.js` | `SettingsPanel.ts` | `view/SettingsPanel.mjs` `GO.notes.view.SettingsPanel` | My account → Notes |
| `Decrypt.js`, `Decrypter.js` | `Encrypt.ts` | `view/Encrypt.mjs` | NoteDialog, NoteDetail, Main, NoteGrid |
| `Module.js` `links` | `Index.ts` `linkWindow` | `linkWindow.mjs` (ModuleRegistry `linkWindows`) | "Add link" → Note |
| store `fields` per grid | `Index.ts` `Note`, `NoteBook` interfaces | `model/Note.mjs`, `model/NoteBook.mjs` (`Neo.data.Model`) | NoteGrid, NoteBookGrid |

Behaviours and which e2e test proves each: `FEATURES.md`.

## Decisions

- **Note book permission level.** 6.8 `NoteBookCombo` lists books with write permission everywhere, GOUI lists all
  books. Neo follows the server: creating a note needs create permission on its book (`EntityController::canCreate()`),
  moving one needs write permission on both books (`AclItemEntity::internalValidate()`). `NoteBookCombo` lists the
  books with create permission (new note, default book in the settings); NoteDialog of an existing note narrows it
  to write.
- **Defaults stay with the caller.** Main picks the checked book the user may add to, else the first one;
  linkWindow the user's default book, else the first one the user may add to. Both pass `values.noteBookId`; the combo shows a preset id by name
  through Entity/get. No caller loads the books for the combo.
- **GridPanel reads `multiSelect` and `store` from the instance config** in `construct()`, so `NoteGrid` passes them
  there instead of in its static config (static `columns` and `customFieldsEntity` are read).
- **Differences found by the feature audit (FEATURES.md, 2026-12-17).** Align with 6.8 where 26 is missing or wrong:
  Add and Import use the first checked book the user may add to (Add disabled without one; the import's values
  override the file's book, as in 6.8), Enter edits the selected note, the HTML editor has the emoji button, old
  server-encrypted notes are found by the `{GOCRYPT}` / `{GOCRYPT2}` prefix too and plain text keeps its line
  breaks. Follow 26 for no book checked (opening with none loads nothing and disables Add; 6.8 fell back to the
  default book) and the name sort. Keep neo for the search prefixes `createdat:` / `modifiedat:` (the server's
  filter names), field-set tabs (D1), the encrypted detail waiting for a click instead of asking on open, the
  default book that is gone (no caller presets it; no 6.8 warning dialog) and the upload progress panel instead of
  a mask.
- **Gaps left open:** Ctrl+Enter in the HTML editor does not save (core: neo HtmlEditor's `submitOnEnter` skips
  Ctrl, and the dialog's `keys` do not see keys of the main thread editor), and the editor does not get the focus
  after a type switch (the new editor is focusable only after its addon mounted; `HtmlEditor.focus()` before that
  does nothing). Both on the board card "neo core: HtmlEditor Ctrl+Enter submit and focus after mount".
