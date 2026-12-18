# ActiveSync admin (zpushadmin): component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). The module has no
GOUI client in 26: the 26 column is the classic `views/Extjs3`, the same as 6.8. Backend unchanged (legacy
`zpushadmin/device/*` controller).

| 6.8 / 26 ExtJS (`views/Extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `ZpushadminModule.php` + `scripts.txt` (`GO.moduleManager.addModule`) | `Index.mjs` (`ModuleRegistry.register`, admins only) | |
| `MainPanel.js` (search, grid, detail in the east) | `view/Main.mjs` `GO.legacy.zpushadmin.view.Main` (core `GO.modules.ModulePanel`, no west) | route `#zpushadmin` |
| `DevicesGrid.js`, `Stores.js` (`zpushadmin/device/store`) | the center of `Main` (core `GO.grid.GridPanel` + `JsonStore`, delete) | Main |
| `DevicePanel.js` (`GO.DisplayPanel`, `zpushadmin/device/display`, Refresh, Print) | `view/DeviceDetail.mjs` `GO.legacy.zpushadmin.view.DeviceDetail` (`GO.detail.Panel`: `fetchRecord()` from the legacy display action, a `PropertyList`; Resync, Refresh, Edit, ⋮ Print) | Main east |
| `DeviceDialog.js` (with its Resync button) | `view/DeviceDialog.mjs` `GO.legacy.zpushadmin.view.DeviceDialog` (core `GO.dialog.TabbedFormDialog`) | Main |

## Decisions

- **Grid stays in Main, the detail is a `GO.detail.Panel`** (`DeviceDetail`, parity audit 2026-12-16 B1): the same
  toolbar, empty state and print as every other detail. Devices are no JMAP entity: no links, cards or push; Delete is
  the grid's, so ⋮ has only Print.
- **Resync moved to the detail toolbar** (ExtJS: a button in DeviceDialog), next to Edit; it acts on the shown device.
  Print (classic DisplayPanel tool) is the detail's ⋮ Print, titled like the card ("Device: <id>").
- Neo main views are named `Main` (`view/Main.mjs`, `GO.legacy.<module>.view.Main`), like GOUI `Main.ts`.
- The status colours live in the core theme (`resources/scss/src/apps/go/legacy/zpushadmin/view/Main.scss`), not in
  the module.
