# PDF editor: feature checklist and test coverage

`PORTING.md` maps components; this file lists the behaviours and the test of each. Made 2026-12-18 (coverage card
M06). Legend as in `modules/files/views/neo/FEATURES.md`.

**Result: 3 behaviours, 3 ✓.** The spec runs as admin: a fresh install grants the module to no group, and the
server offers its handler only to users with access to the module.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Files "Open with" of a PDF offers "PDF editor" with its own icon (`picture_as_pdf`) | `Index.mjs` `fileHandlers` | ✓ pdfeditor.spec |
| 2 | It opens the module's PDF.js viewer in a new window | `Index.mjs` `openPdf()` | ✓ pdfeditor.spec |
| 3 | The viewer gets the file id, the session's `security_token` and `CSRFToken`, and the file's download URL on this origin | `openPdf()` | ✓ pdfeditor.spec |
