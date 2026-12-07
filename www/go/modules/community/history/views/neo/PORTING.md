# History: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference).

| 6.8 ExtJS (`views/extjs3`) | 26 GOUI (`views/goui/script`) | neo | Used by (neo) |
|---|---|---|---|
| `Module.js` | `Index.ts` | `views/neo/Index.mjs` (`ModuleRegistry.register`) | |
| `MainPanel.js` | `Main.ts` | `views/neo/view/HistoryMain.mjs` `GO.history.view.HistoryMain` | route `#history` |
| `LogEntryGrid.js` | `LogEntryGrid.ts` (`forDetail`) | core `views/neo/src/detail/LogEntryGrid.mjs` `GO.detail.LogEntryGrid` (`forDetail`) | HistoryMain, core `GO.detail.HistoryPanel` |
| `TypeGrid.js` | `TypeGrid.ts` | HistoryMain west: core `GO.list.CheckList` of the modules' entities (`loadTypes()`) | HistoryMain |
| `HistoryDetailPanel.js` | `HistoryDetailPanel.ts` | core `views/neo/src/detail/HistoryPanel.mjs` `GO.detail.HistoryPanel` (the "History" card) | core `GO.detail.Panel` (detail panels that list the `history` card) |
| `LogEntryGrid.js` changes window (also in `HistoryDetailPanel.js` through the grid) | `HistoryDetailWindow.ts` | core `views/neo/src/detail/HistoryDetailDialog.mjs` | LogEntryGrid |
| — | — | core `views/neo/src/detail/historyCells.mjs` (user and changes cells) | LogEntryGrid, core `GO.detail.CreateModifyPanel` |
| `SystemSettingsPanel.js` | `SystemSettings.ts` | `views/neo/view/SystemSettingsPanel.mjs` (core `GO.systemsettings.Panel`) | System settings → History |

## Decisions

- **LogEntryGrid is core**, next to the History card of the detail panels (core `GO.detail.Panel` shows it on panels that list
  the `history` card when the user has `go:community:history`); the module page uses the same class. Before, HistoryMain and
  HistoryPanel each configured the grid, its store and its columns.
- **`forDetail` keeps the two neo variants as they were** (GOUI sorts both by id DESC and loads 30 per scroll
  step): the card pages 20 entries by date and leaves out the entity columns; the module pages 40 by id and shows entity id (hidden), description and type. The grid opens the
  changes itself; GridPanel's `scrollLoad` loads the next page (each host also called `loadMore()` on
  `scrollEdge`, so a scroll to the end asked twice).
- **TypeGrid is no component of its own.** It is used only by HistoryMain; a core CheckList of the entities of
  the enabled modules covers it.
