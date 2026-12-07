# ActiveSync admin (zpushadmin): component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). The module has no
GOUI client in 26: the 26 column is the classic `views/Extjs3`, the same as 6.8. Backend unchanged (legacy
`zpushadmin/device/*` controller).

| 6.8 / 26 ExtJS (`views/Extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `ZpushadminModule.php` + `scripts.txt` (`GO.moduleManager.addModule`) | `Index.mjs` (`ModuleRegistry.register`, admins only) | |
| `MainPanel.js` (search, grid, detail in the east) | `view/DevicesMain.mjs` `GO.zpushadmin.view.DevicesMain` | route `#zpushadmin` |
| `DevicesGrid.js`, `Stores.js` (`zpushadmin/device/store`) | the center of `DevicesMain` (core `GO.grid.GridPanel` + `JsonStore`, delete) | DevicesMain |
| `DevicePanel.js` (`GO.DisplayPanel`, `zpushadmin/device/display`, Refresh, Print) | the east of `DevicesMain` (details, Resync, Edit, Refresh, Print: core `print()` of the details) | DevicesMain |
| `DeviceDialog.js` (with its Resync button) | `view/DeviceDialog.mjs` `GO.zpushadmin.view.DeviceDialog` (core `GO.dialog.TabbedFormDialog`) | DevicesMain |

## Decisions

- **Grid and detail stay in DevicesMain**: ExtJS's `DevicesGrid` and `DevicePanel` have no user but `MainPanel`, and
  the shared store (`Stores.js`) only connected those two; neither is a reusable component of its own.
- **Resync moved to the detail toolbar** (ExtJS: a button in DeviceDialog), next to Edit; it acts on the shown device.
  Print (classic DisplayPanel tool) prints the shown details through core `print()`, titled like the heading.
- Neo main views are named `<Module>Main` (`MainPanel` → `DevicesMain`).
- The status colours live in the core theme (`resources/scss/src/apps/go/zpushadmin/view/DevicesMain.scss`), not in
  the module.
