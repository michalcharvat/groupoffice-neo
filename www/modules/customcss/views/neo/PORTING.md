# Custom CSS: component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). The module has no
GOUI client in 26: the 26 column is the classic module root, the same as 6.8. Backend unchanged
(`customcss/customcss/data`).

| 6.8 / 26 ExtJS (module root) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `CustomcssModule.php` + `scripts.txt` (`GO.moduleManager.addModule`) | `Index.mjs` (`ModuleRegistry.register`) | |
| `MainPanel.js` (form: CSS and JavaScript text areas, Save) | `view/CustomCssMain.mjs` `GO.customcss.view.CustomCssMain` (neo `Neo.form.Container`) | route `#customcss` |
| `MainPanel.js` "Select file" (`GO.files.createSelectFileBrowser()`, inserts a download URL) | — not ported: the files module offers no file picker to other modules yet (`selectFolder` only, see `modules/files/views/neo/PORTING.md`) | |

## Decisions

- Neo main views are named `<Module>Main` (`MainPanel` → `CustomCssMain`).
- The stored CSS and JavaScript target the ExtJS client (`CustomcssModule::head()`); neo edits them but does not load them.
