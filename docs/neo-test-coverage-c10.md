# neo test coverage C10: core import, export, pdf, pdftemplate, emailtemplate

Card `20261217-135335-neo-coverage-c10-core-import-export-pdf`, part of `docs/neo-test-coverage.md`. Scope:
`www/views/neo/src/{import,export,pdf,pdftemplate,emailtemplate}` (14 files). The checklist is the HERE / REPLACED /
FIXED / DONE rows of `docs/neo-core-member-diff.md` whose neo side is a file of the scope, plus the functions the
coverage report listed as uncovered. Each row names the test that asserts the behaviour (unit tests in
`www/views/neo/tests/`, e2e specs in `www/views/neo/e2e/` and the modules' `views/neo/e2e/`).

New in this card: unit `importDialogs` (importFile, ImportFileDialog, MappingEditor, CsvMappingDialog) and
`exportTemplatesPdf` (exportEntities, the template lists and dialogs, PdfViewer, PdfPageExportDialog); e2e
`importExport` (CSV import with the column mapping and its profile, CSV export with the column choice and its presets,
on the notes module), `templates` (e-mail and PDF template lists on the dev demo) and `pdfPageExport` (viewer and page
export dialog on the dev demo).

Carrier screens: the notes module's ⋮ Import / Export (every module with `exportMenuItem()` / ImportFileDialog uses the
same code), the dev demos `#dev/core/Templates` and `#dev/core/PdfViewer` (no core screen has the template lists: the
modules that use them are business modules outside the neo package).

## Member diff rows

| class → scope file | behaviour | test |
|---|---|---|
| util.js go.util.exportToFile → export/exportEntities | "Exporting..." mask while the ids load (also when that fails: tests/loadMasks); "Export in progress" notification; the finished alert's file downloaded and the alert dismissed; an "Export error" alert as the error; the alert kept when the window closed meanwhile | tests/exportTemplatesPdf, loadMasks; e2e/importExport (CSV), notes e2e/notesGridBooks (JSON) |
| util.js go.util.importFile → import/importFile | CSV / XLSX go to the column mapping, other formats (JSON, vCard) are imported at once with the values; "Importing..." mask only its own | tests/importDialogs; e2e/importExport (CSV), notes e2e/notesGridBooks (JSON) |
| util.js → import/ImportFileDialog, import/CsvMappingDialog | "Importing is in progress in the background…" after a direct import and after the mapping's Import | tests/importDialogs; e2e/importExport |
| import/CsvMappingDialog.js → import/CsvMappingDialog | profile "Copy as…" (card 20261217-110825) | tests/csvMappingCopyProfile; e2e/csvMappingCopyProfile |
| import/CsvMappingDialog.js → import/CsvMappingDialog | "Rename…" replaced by the editable Name saved with the profile on Import; the saved profile found again by the file's headers with its mapping and formats; Delete after a confirmation | tests/importDialogs; e2e/importExport |
| import/CsvMappingDialog.js → import/CsvMappingDialog | "Sorry, an unknown error occurred." replaced by the server's message (a file the server can't read, a failed import keeps the dialog) | tests/importDialogs |
| import/CsvMappingDialog.js → import/MappingEditor | "Fixed value": a text field whose text goes to every item | tests/importDialogs; e2e/importExport |
| import/ColumnSelectDialog.js → import/ColumnSelectDialog | delete preset after a confirmation | e2e/importExport |
| import/ColumnSelectDialog.js → import/ColumnSelectDialog | "Create new preset" replaced by Name + Save: a new name creates, the same name updates that preset | e2e/importExport (create, update, applied next time, delete). The "Saving..." mask is not asserted (it lasts one short request) |
| import/SpreadSheetExportGrid.js → import/ColumnSelectDialog | the columns by label as a check list, Select all / Deselect all, the first preset applied, Export only with a checked column | e2e/importExport |
| emailtemplate/GridPanel.js → emailtemplate/GridPanel | Name and Language columns, "No items to display" after a search without a match, search, Add, Edit (double click, PDF list), Copy / Paste, Delete after a confirmation | e2e/templates; tests/exportTemplatesPdf (filter, a late answer dropped, copy without ids) |
| pdftemplate/GridPanel.js → pdftemplate/GridPanel | the same for PDF templates; "Copy one first" (Error) when pasting without a copy, a clipboard per entity | e2e/templates; tests/exportTemplatesPdf |
| pdftemplate TemplateDialog → pdftemplate/TemplateDialog | the classic values of a new template, content blocks (Add block, align L, type html, empty numbers null), stays open after Save with "Saved successfully" | e2e/templates; tests/exportTemplatesPdf |
| emailtemplate TemplateDialog → emailtemplate/TemplateDialog, templateItems | name, language (the user's), subject, body, attachments; module and key of the list | e2e/templates; tests/exportTemplatesPdf |
| amd:libs PdfPageExportDialog → pdf/PdfPageExportDialog | `pdfDoc` replaced by `src` + `numPages`; `saveAsHandler` → `saveHandler` (Save as, primary, Enter); e-mail handler; Print stays open, Download closes; "Invalid page range"; "1-N" for an empty range; "more pages" replaced by thumbnails of the range | e2e/pdfPageExport; tests/exportTemplatesPdf, pdfPages |
| amd:libs PdfViewPanel → pdf/PdfViewer | `setSrc` / `onLoad` → setSource (PDF, image, "No preview available for this file."); zoom buttons (renderDocument); "PDF - pages"; the preview of the first 10 pages; fit to width | e2e/pdfPageExport, pdfViewerFitWidth; tests/exportTemplatesPdf, pdfPages |

Board cards from this card: `20261217-232647` (sf/coretemplates: a new e-mail template with a preset module is
refused; fixed in sf 77cf810e3, and `e2e/templates.spec.mjs` no longer fills the combos itself) and `20261218-001356` (core: pasting a copied
e-mail template with an empty body is refused with "body: Invalid value").

## Uncovered functions

The baseline (unit tests only, before the card) left 165 functions of the scope uncovered: every function of
ColumnSelectDialog, ImportFileDialog, MappingEditor, PdfPageExportDialog, the template dialogs and the template list,
most of CsvMappingDialog. After the card 12 are left:

| function | why no test |
|---|---|
| emailtemplate/GridPanel `sort` :107 | a header click reloads with the new sort; the sort is sent with every load (tests/exportTemplatesPdf), the click itself is not driven |
| emailtemplate/GridPanel `destroy` :125, `setKey` :133 | no core screen leaves a template list or changes its key (business modules outside the neo package) |
| import/ColumnSelectDialog `select` :72 | picking another preset by hand; applying a preset is asserted (the first one applied, e2e/importExport) |
| import/CsvMappingDialog `select` :122 | picking a profile by hand; loadProfile() is unit tested, the profile found by the headers is e2e |
| import/CsvMappingDialog :463 | the `related` alias column: unit test added after the measured run (tests/importDialogs, "known column names") |
| import/ImportFileDialog Close :75 | the Close button |
| pdf/PdfPageExportDialog Print :112 | the Print button opens the browser's print dialog, which headless Playwright can't close; onPrint() is unit tested |
| pdf/PdfViewer :377, :517, :529, :648 | a view moved to another browser window, and the error callbacks of addon calls (they only log) |

## After the card (2026-12-18)

Unit (2,463 passing) and the scope's specs on go-cards :8033 (17 tests, all passed): `importExport`, `templates`,
`pdfPageExport`, `pdfViewerFitWidth`, `csvMappingCopyProfile` and notes `notesGridBooks`. Scope: 14 files, 1,888 code
lines (1,837 at the baseline: the load mask commit `94b96d46d7` added lines to the scope since).

| | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|
| baseline | 30.5 | 33.8 | 43.7 | 31.0 |
| after | 78.9 | 89.3 | 96.8 | 94.4 |
