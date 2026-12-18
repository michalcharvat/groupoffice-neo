# Custom CSS: component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). The module has no
GOUI client in 26: the 26 column is the classic module root, the same as 6.8. Backend unchanged
(`customcss/customcss/data`).

| 6.8 / 26 ExtJS (module root) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `CustomcssModule.php` + `scripts.txt` (`GO.moduleManager.addModule`) | `Index.mjs` (`ModuleRegistry.register`) | |
| `MainPanel.js` (form: CSS and JavaScript text areas, Save) | `view/Main.mjs` `GO.legacy.customcss.view.Main` (neo `Neo.form.Container`) | route `#customcss` |
| `MainPanel.js` "Select file" (`GO.files.createSelectFileBrowser()` at `GO.customcss.filesFolderId`, inserts a download URL at the cursor) | `view/Main.mjs` `selectFile()`: files ModuleRegistry `selectFile` (`SelectFilesDialog` single) at `filesFolderId`, which `customcss/customcss/data` now returns (`public/customcss`); inserts `index.php?r=files/file/download&id=<id>` at the cursor of the CSS (`DomAccess.getAttributes` selectionStart/End) | button hidden without the files module; test `views/neo/tests/customcssSelectFile.test.mjs` |

## Decisions

- Neo main views are named `Main` (`view/Main.mjs`, `GO.legacy.<module>.view.Main`), like GOUI `Main.ts`.
- "Select file" inserts a root-relative URL (`client.baseUrl`), not ExtJS's `full_url`, and without the
  `security_token` `client.legacyUrl()` adds: the URL is stored in the style sheet.
- The stored CSS and JavaScript target the ExtJS client (`CustomcssModule::head()`); neo edits them but does not load them.
