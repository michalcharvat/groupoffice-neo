# PDF editor: component map 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`; 6.8 has no pdfeditor.

| 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `pdfeditor.js` `go.Modules.register` | `Index.mjs` (`ModuleRegistry.register`) | |
| `pdfeditor.js` `go.modules.community.pdfeditor.openPDF(fileId)` (called by `filehandler/PdfFileHandler.php`) | `Index.mjs` `openPdf()` as `fileHandlers` entry for `filehandler\PdfFileHandler` ("Open with" icon `picture_as_pdf`, classic `pdfeditor-icon`) | Files "Open" / "Open with" |
| `views/pdf.js/` (PDF.js viewer) with `views/customviewerfunctions.js` (save back through `api/upload.php`) | the same viewer, opened in a new browser window | openPdf |

## Decisions

- **No neo component**: the editor is PDF.js in its own browser window, shared with the classic client; neo only opens
  it with the same URL parameters (`fileId`, `security_token`, `CSRFToken`, `file`).
