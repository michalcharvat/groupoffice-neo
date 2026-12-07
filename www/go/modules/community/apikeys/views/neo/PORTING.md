# API keys: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference).

| 6.8 ExtJS (`views/extjs3`) | 26 GOUI (`views/goui/script`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|---|
| `Module.js` | `Index.ts` | `Index.mjs` (`ModuleRegistry.register`) | |
| `SystemSettingsPanel.js`, `KeyGrid.js` | `SystemSettingsPanel.ts`, `KeyGrid.ts` | `view/SystemSettingsPanel.mjs` (core `GO.systemsettings.EntityListPanel` over Key) | System settings → API Keys |
| `KeyDialog.js` | `KeyDialog.ts` | `view/KeyDialog.mjs` (user through core `PrincipalCombo`, the token once through core `SecretDialog`) | SystemSettingsPanel |

## Decisions

- **KeyGrid is no component of its own.** It is used only by the settings panel; core `EntityListPanel` is the
  list (columns, add, delete), so the grid is its `columns` config.
- **No edit.** Like GOUI, a key is created and deleted, not edited (`editable: false`): the token exists only in
  the create response.
