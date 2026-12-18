# WOPI (Online Office): component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`, the same components as 6.8 (`go/modules/business/wopi` there).

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` | `Index.mjs` (`ModuleRegistry.register`) | |
| `SystemSettingsPanel.js`, `ServiceGridPanel.js` | `view/SystemSettingsPanel.mjs` `GO.community.wopi.view.SystemSettingsPanel` (core `GO.systemsettings.EntityListPanel` over WopiService) | System settings → Office Online |
| `ServiceDialog.js` | `view/ServiceDialog.mjs` `GO.community.wopi.view.ServiceDialog` | SystemSettingsPanel |
| `filehandler/Collabora.php`, `Office365.php` (handler JavaScript `window.open(url)`, run by ExtJS Files) | — no module code: the files module's `fileHandlers.mjs` opens the URL of a handler whose JavaScript is `window.open('…')` | Files "Open" / "Open with" |
| `controller/Edit.php` + `view/edit.php` (the editor page with the office iframe, server-rendered) | — no neo component: the handler's URL opens that page in a new window, as in ExtJS | |

## Decisions

- **SystemSettingsPanel and ServiceGridPanel are one component**: ExtJS's panel only wraps the grid, the core
  `EntityListPanel` is the grid with add, edit and delete.
