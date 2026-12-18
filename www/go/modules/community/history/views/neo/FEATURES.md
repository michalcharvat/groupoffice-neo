# History: feature checklist and e2e coverage

Behaviours of the 26 GOUI client (`views/goui/script`) and 6.8 (`views/extjs3`) and their neo code and test, as
`community/notes/views/neo/FEATURES.md`. Made 2026-12-18 (coverage card M07). The log grid, the History card of a
detail and the changes window are core (`GO.detail.LogEntryGrid`, `HistoryPanel`, `HistoryDetailDialog`; card C08):
listed here because the module's page and card are what a user sees of the module.

Legend: ✓ e2e asserts it through the UI, ◐ part asserted, ✗ no e2e. Test: `views/neo/e2e/history.spec.mjs`, unit
`www/views/neo/tests/historyDetail.test.mjs`, `logEntryGrid.test.mjs`.

| # | behaviour | 26 GOUI | neo | test | |
|---|---|---|---|---|---|
| 1 | Module page (administrators): log of all entities, entity columns (description, type) | `Main.ts`, `LogEntryGrid.ts` | `view/Main.mjs`, core `LogEntryGrid` | "the module and the History card" | ✓ |
| 2 | Toolbar search filters the log by text | `Main.ts:160` | `view/Main.mjs` `SearchButton` | "toolbar search …": search icon, typed, Enter | ✓ |
| 3 | Date range filter, this week at first | `Main.ts:67` | `view/Main.mjs` `dateRange` | "toolbar search …": entries of today shown by default; a 2020 range leaves them out (value set on the field, its picker is core) | ◐ |
| 4 | Users filter (all users at first) | `Main.ts:76` | `view/Main.mjs` `PrincipalCombo` | — | ✗ |
| 5 | Actions check list (create, update, delete, login, logout, bad login, download, e-mail), several at once | `Main.ts:98` | `view/Main.mjs` `actionList` | "toolbar search …": Update only, Create + Update | ✓ |
| 6 | Types check list: the entities of the enabled modules by name | `TypeGrid.ts` | `view/Main.mjs` `loadTypes()` | "toolbar search …": Note keeps, Contact alone drops the note's entries | ✓ |
| 7 | History card of a detail: the entity's log, no entity columns | `HistoryDetailPanel.ts` | core `HistoryPanel` | "the module and the History card" | ✓ |
| 8 | The changes of an entry: old and new value side by side, titled by the entry | `HistoryDetailWindow.ts` | core `HistoryDetailDialog` | "the changes icon …" | ✓ |
| 9 | System settings card "History": days to keep entries (0 = forever, hint) | `SystemSettings.ts` | `view/SystemSettingsPanel.mjs` | "the System settings card …": loaded, saved | ✓ |
