# Syncfusion: feature checklist and test coverage

`PORTING.md` maps components; this file lists the behaviours and the test of each. Made 2026-12-18 (coverage card
M06). Legend as in `modules/files/views/neo/FEATURES.md`.

`syncfusion.spec` replaces what a test instance doesn't have: the Docker conversion services (a stub HTTP service
on the test host, reached from the GO container as `host.docker.internal`) and the ej2 library of the CDN (a fake
`ej` served for `https://cdn.syncfusion.com/…`, which records what the module asks of it). The module's code, its
server controller and the files module run for real.

**Result: 22 behaviours, 12 ✓, 3 ◐, 7 ✗.**

## Settings

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | System settings → Syncfusion: license key, library source, CDN URL, service URLs, secret; saved | `view/SystemSettingsPanel.mjs` | ◐ syncfusion.spec "settings card …"; the CDN URL and the secret are typed, not read back (the secret is write-only) |
| 2 | Library source Local hides the CDN URL and shows where to put the files | `SystemSettingsPanel.syncLibrarySource()` | ✓ syncfusion.spec "settings card …" |

## Opening

| # | Behaviour | neo | test |
|---|---|---|---|
| 3 | Files menu "Edit with Syncfusion" for docx, doc, dotx, rtf, txt, xlsx, xls, csv only | `Index.mjs` `fileMenuItems` | ✓ syncfusion.spec; filesLogic.test (which extensions) |
| 4 | "Open with" → Syncfusion (the server's handler) opens the editor | `Index.mjs` `fileHandlers` | ✗ (the same window as row 3) |
| 5 | The editor window: "<file> - Syncfusion" | `view/EditorWindow.mjs` `updateTitle()` | ✓ syncfusion.spec "document …" |
| 6 | A document: the server converts it through the document service (with the JWT secret), the editor gets the SFDT | `EditorWindow.start()`, `addon/Syncfusion.mjs` `openDocument()` | ✓ syncfusion.spec "document …" |
| 7 | The license key of the settings is registered with ej2 | `addon/Syncfusion.mjs` `registerLicense()` | ✓ syncfusion.spec "document …" |
| 8 | A spreadsheet: converted by the spreadsheet service, opened in the page with the service's Open URL | `EditorWindow.start()`, `addon/Syncfusion.mjs` `openSpreadsheet()` | ✓ syncfusion.spec "spreadsheet …" |
| 9 | A file the service can't convert: the error shows, the window closes | `EditorWindow.start()` | ✓ syncfusion.spec "spreadsheet …" |
| 10 | Read only (no write permission on the file): editing restricted | `EditorWindow` `canEdit` | ◐ syncfusion.spec (writable: not restricted); read-only not tested |
| 11 | The editor's language: ej2 locale file for non-English users | `EditorWindow.start()` `localeUrl`, addon `loadLocale()` | ✗ |
| 12 | Dark theme: the dark ej2 stylesheet, switched with the theme | addon `applyTheme()`, `watchTheme()` | ✗ |
| 13 | Blobs of other modules open in the editor (`blobEditors`, e.g. attachments) | `Index.mjs` `blobEditors` | ✗ (no neo module calls it yet) |

## Saving and closing

| # | Behaviour | neo | test |
|---|---|---|---|
| 14 | Ctrl+S in a document saves: export, upload, the file replaced | `EditorWindow.save()`, `saveDocument()`, addon `onKeyDown()` | ✓ syncfusion.spec "document …" |
| 15 | After a save the files grid shows the new size | `Index.mjs` `openFile()` (`component.refresh()`) | ✓ syncfusion.spec "document …" |
| 16 | doc, dotx, rtf save as a new .docx beside the original; the window edits that file from then on | `EditorWindow.saveDocument()` | ◐ syncfusion.spec "document …"; only .doc |
| 17 | Ctrl+S in a spreadsheet: the JSON through the service's Save, the file replaced | `EditorWindow.saveSpreadsheet()` | ✓ syncfusion.spec "spreadsheet …" |
| 18 | xls and csv save in their own format | `EditorWindow.saveSpreadsheet()` `saveType` | ✗ |
| 19 | Closing with unsaved changes asks; No keeps the window | `EditorWindow.requestClose()` | ✓ syncfusion.spec "document …" |
| 20 | Closing after a save asks nothing; the editor is destroyed | `EditorWindow.close()`, addon `destroyEditor()` | ✓ syncfusion.spec "document …", "spreadsheet …" |
| 21 | A failed save keeps the changes marked unsaved | `EditorWindow.save()` (`setDirty`) | ✗ (no test forces a failed save) |
| 22 | The File menu's Save does what Ctrl+S does | addon `fileMenuItemClick`, `fileMenuItemSelect` | ✗ (the fake library has no File menu) |
