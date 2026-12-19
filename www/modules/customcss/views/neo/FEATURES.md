# Custom CSS: feature checklist and test coverage

`PORTING.md` maps components; this file lists **behaviours** and says which test proves each. Made 2026-12-18 (coverage
card M09) from classic `MainPanel.js` (module root, the same in 6.8 and 26) and `views/neo`. Line numbers as of that date.

**Result (8 behaviours): 4 ✓, 4 ◐, 0 ✗.**

Legend: ✓ an e2e test does it like a user and asserts component state and the server's end state; ◐ partly, or a unit
test proves the logic; ✗ no test. Paths: `N` = `views/neo/`; specs `views/neo/e2e/customcss.spec.mjs`, unit
`www/views/neo/tests/customcssSelectFile.test.mjs`.

The module is not installed in the go-cards template database: the spec skips without it (installed on the M09 card
with `GO\Base\Model\Module::install('customcss')` as root).

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Administrators only (`adminModule()`): capability `go:legacy:customcss`, route `#customcss` | N`Index.mjs:7` | ✓ customcss.spec:46 (admin opens it), customcss.spec:115 (a user without it: the route is refused) |
| 2 | Loads the style sheet and the script (`customcss/customcss/data`, GET: a POST saves) into two text areas | N`view/Main.mjs:102` | ✓ customcss.spec:46 (both fields equal the server's files) |
| 3 | Save and Select file stay disabled until the files are loaded | N`view/Main.mjs:57`, `:67` | ◐ customcss.spec:46 (enabled after the load; the disabled state before it is not caught) |
| 4 | Save writes both files and shows "Saved successfully" | N`view/Main.mjs:163` | ◐ customcss.spec:46 (typed in both, Save, the server's files are the typed text; the notice not asserted) |
| 5 | Save is disabled while saving, enabled again after | N`view/Main.mjs:167`, `:180` | ◐ customcss.spec:46 (enabled again after the save; the disabled state during the request not caught) |
| 6 | Select file is hidden without the files module | N`view/Main.mjs:65` | ✓ customcss.spec:46 (visible exactly when the user has `go:legacy:files`) |
| 7 | Select file opens the files picker at `public/customcss` (the folder `customcss/customcss/data` names) | N`view/Main.mjs:125` | ✓ customcss.spec:46 (the picker's folder is the server's `filesFolderId`; cancel changes nothing) |
| 8 | A picked file's download URL goes in at the CSS cursor (without a security token, CRLF-safe) | N`view/Main.mjs:137` | ◐ customcssSelectFile.test (unit: cursor, end, CRLF, the URL form); the e2e test cancels the picker |

Not ported, as decided in `PORTING.md`: neo does not load the stored CSS and JavaScript (they target the ExtJS client).
