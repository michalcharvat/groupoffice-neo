# OAuth2 client: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`, which is also the 6.8 one.

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` | `Index.mjs` (`ModuleRegistry.register`) | |
| `SystemSettingsPanel.js`, `ClientGrid.js` | `view/SystemSettingsPanel.mjs` (core `GO.systemsettings.EntityListPanel` over Oauth2Client) | System settings → OAuth2 Client Settings |
| `ClientDialog.js` | `view/ClientDialog.mjs` | SystemSettingsPanel |
| `ClientCombo.js` | `form/ClientCombo.mjs` `GO.community.oauth2client.form.ClientCombo` (Oauth2Client, name `oauth2_client_id`) | e-mail account dialog (`emailAccount.mjs`) |
| `DefaultClientCombo.js` | `form/DefaultClientCombo.mjs` `GO.community.oauth2client.form.DefaultClientCombo` (DefaultClient = provider) | ClientDialog |
| `EmailOverrides.js` (`Ext.override` of the e-mail account dialog), the combo in e-mail `AccountDialog.js` | `emailAccount.mjs` (an `emailAccountDialogCards` contribution of the e-mail module) | e-mail account dialog |
| "Sign in with …" buttons of the login dialog (`Module::onHead()`) | `login.php` (`Neo::loginButtons()`) | neo login screen |

## Decisions

- **ClientCombo's name** is `oauth2_client_id`, the account property the module's backend listeners read and
  store (ExtJS: the e-mail `AccountDialog.js` set it as `hiddenName`; the class default `oauth2_client` was never used).
- ExtJS `ClientCombo` is a `ComboBoxReset`: every neo combo has a clear trigger, an empty value is "no connection".
