# LDAP authenticator: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`, the 6.8 one with small fixes (Module.js: the domain reload listener is registered after `authenticated`; neo: `authDomains` of the settings card).

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` | `Index.mjs` (`ModuleRegistry.register`) | |
| `Settings.js` (`Ext.override` of System settings → Authentication: a fieldset with the grid), `ServerGrid.js` | `view/SystemSettingsPanel.mjs` (core `GO.systemsettings.EntityListPanel` over LdapAuthServer, `authDomains`) | System settings → LDAP Authenticator |
| `ServerForm.js` | `view/ServerDialog.mjs` (fields from core `systemsettings/authServerFields.mjs`) | SystemSettingsPanel |

## Decisions

- Same as imapauthenticator (`imapauthenticator/views/neo/PORTING.md`): the server fields the two forms share are
  core `authServerFields.mjs`, ServerGrid is the settings card's `EntityListPanel` config, own settings card.
- "Use authentication" reuses the imapauthenticator string (`tImap`), as ExtJS did.
