# IMAP authenticator: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`, the 6.8 one with small fixes (Module.js: the domain reload listener is registered after `authenticated`; neo: `authDomains` of the settings card).

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` | `Index.mjs` (`ModuleRegistry.register`) | |
| `Settings.js` (`Ext.override` of System settings → Authentication: a fieldset with the grid), `ServerGrid.js` | `view/SystemSettingsPanel.mjs` (core `GO.systemsettings.EntityListPanel` over ImapAuthServer, `authDomains`) | System settings → IMAP Authenticator |
| `ServerForm.js` | `view/ServerDialog.mjs` (fields from core `systemsettings/authServerFields.mjs`) | SystemSettingsPanel |

## Decisions

- **Shared server fields are core.** Domains, encryption, groups and the port/host fields are the same in the
  LDAP server form; both dialogs build them with core `authServerFields.mjs` instead of each its own copy.
- **ServerGrid is no component of its own.** It is used only by the settings card, whose list is core
  `EntityListPanel`; `authDomains` keeps the default-domain choices (`go.login.DomainCombo`) in step.
- **Own settings card** instead of a fieldset in the Authentication tab, as pwned and otp.
