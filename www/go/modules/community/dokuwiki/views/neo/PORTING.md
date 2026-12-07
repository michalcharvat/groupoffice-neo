# Dokuwiki: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`, the same as 6.8 (6.8 also still had the legacy
`modules/dokuwiki` with `SettingsDialog.js`, replaced by `SystemSettingsPanel.js`).

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` (title from the module settings) | `Index.mjs` (`ModuleRegistry.register`; after login the configured title names the module) | |
| `MainPanel.js` (the wiki in an `Ext.ux.IFrameComponent` defined in the same file, Refresh) | `view/DokuwikiMain.mjs` `GO.dokuwiki.view.DokuwikiMain` | route `#dokuwiki` |
| `SystemSettingsPanel.js` | `view/SystemSettingsPanel.mjs` `GO.dokuwiki.view.SystemSettingsPanel` (core `GO.systemsettings.Panel`) | System settings → Dokuwiki |

## Decisions

- `Ext.ux.IFrameComponent` has no other user: DokuwikiMain renders the iframe itself.
- Neo main views are named `<Module>Main` (`MainPanel` → `DokuwikiMain`), as notes.
