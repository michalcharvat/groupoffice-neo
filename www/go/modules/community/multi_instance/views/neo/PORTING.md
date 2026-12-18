# Multi instance: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`, the same as 6.8.

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` (module, Instance filters) | `Index.mjs` (`ModuleRegistry.register`); the search filters in `view/Main.mjs` | |
| `MainPanel.js` (a `go.grid.GridPanel` of the instances with its toolbar: add, site config, search…) | `view/Main.mjs` `GO.community.multi_instance.view.Main` (toolbar + core `GO.grid.GridPanel` over Instance) | route `#multi_instance` |
| `InstanceDialog.js` | `view/InstanceDialog.mjs` `GO.community.multi_instance.view.InstanceDialog` (core `GO.form.Dialog`) | Main |
| `AllowedModulesPanel.js` (grid with a check column, a tab of InstanceDialog) | the "Modules" card of `view/InstanceDialog.mjs` (core `GO.list.ActionTable` with a check column) | InstanceDialog |

## Decisions

- **The grid stays in Main** and **AllowedModulesPanel in InstanceDialog**: ExtJS's MainPanel is the grid
  itself and AllowedModulesPanel has no other user, so neither is a reusable component of its own.
- Neo main views are named `Main` (`view/Main.mjs`, `GO.<package>.<module>.view.Main`), like GOUI `Main.ts`.
