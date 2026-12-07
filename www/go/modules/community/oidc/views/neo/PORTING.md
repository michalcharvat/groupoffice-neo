# OIDC: component map 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no 6.8 client
(it is new in 26); the source is GOUI.

| 26 GOUI (`views/goui/script`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Index.ts` | `Index.mjs` (`ModuleRegistry.register`) | |
| `Settings.ts` | `view/SystemSettingsPanel.mjs` (core `GO.systemsettings.EntityListPanel` over OIDConnectClient) | System settings → OIDC |
| `OIDConnectClientDialog.ts` | `view/ClientDialog.mjs` | SystemSettingsPanel |
| "Sign in with …" buttons of the login dialog (`Module::onHead()`) | `login.php` (`Neo::loginButtons()`) | neo login screen |

## Decisions

- **ClientDialog** keeps its short name (the module has no ExtJS class to take the name from; oauth2client's
  dialog is `ClientDialog` too).
