# OTP authenticator: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`, the 6.8 one with small fixes (OtpPanel.js: a pasted six-digit code is normalised; neo OtpLoginPanel strips non-digits).

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` (register, setup after login for the enforced group) | `Index.mjs` (`ModuleRegistry.register`, `onMainView: enforceSetup`) | |
| `Module.js` / `Settings.js` helpers (settings, enforced group, `go.AuthenticationManager.passwordPrompt` around User/set) | `otp.mjs` (`loadSettings()`, `isEnforced()`, `saveWithPassword()` over core `PasswordPrompt`) | Index, OtpSettingsPanel, EnableAuthenticatorDialog |
| `OtpPanel.js` (`go.AuthenticationManager.register('otpauthenticator')`) | `view/OtpLoginPanel.mjs` (core `GO.login.AuthenticatorPanel`) | neo login, step `otpauthenticator` |
| `Settings.js` (`AuthenticatorSettingsFieldset`, `Ext.override` of My account) | `view/OtpSettingsPanel.mjs` | My account → Two Factor Authentication |
| `EnableAuthenticatorDialog.js` | `view/EnableAuthenticatorDialog.mjs` (`EnableAuthenticatorDialog.start()`) | OtpSettingsPanel, Index (enforced setup) |
| `SystemSettings.js` (`AuthenticatorSystemSettingsFieldset`, `Ext.override` of System settings → Authentication) | `view/SystemSettingsPanel.mjs` (core `GO.systemsettings.Panel`, group through core `GroupCombo`) | System settings → OTP Authenticator |
| `themes/default/style.css` | `resources/scss/src/apps/go/community/otp/view/EnableAuthenticatorDialog.scss` (core theme) | EnableAuthenticatorDialog |

## Decisions

- **EnableAuthenticatorDialog** takes the ExtJS name (it was `EnableDialog`), with its stylesheet.
- **Own cards** instead of fieldsets the module put into the core My account and Authentication tabs (as pwned,
  imapauthenticator and ldapauthenticator).
- **`saveWithPassword()` stays in the module.** It is the User/set retry loop of the OTP switches (ask the current
  password when the server wants it, again while wrong); the prompt itself is core `PasswordPrompt`, which
  `UserSettingsDialog` uses with its own form flow.
