# Have I been Pwned: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`, which is also the 6.8 one.

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| — (no `Module.js`) | `Index.mjs` (`ModuleRegistry.register`) | |
| `SystemSettings.js` (`AuthenticatorSystemSettingsFieldset`, a fieldset in System settings → Authentication) | `view/SystemSettingsPanel.mjs` (core `GO.systemsettings.Panel`, group through core `GroupCombo`) | System settings → Have I been Pwned |

## Decisions

- **Own settings card.** ExtJS added the fieldset to the core Authentication tab; neo gives every module its own
  System settings card (as otp, imapauthenticator and ldapauthenticator).
