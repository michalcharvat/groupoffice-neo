# API keys: feature checklist and test coverage

Behaviours of the GOUI client (`views/goui`: SystemSettingsPanel, KeyGrid, KeyDialog) and neo. Coverage card M08
(2026-12-18). ✓ e2e through the UI. Spec: `e2e/apikeys.spec.mjs`.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | System settings → "API Keys": intro, the keys with user and creation time | `view/SystemSettingsPanel.mjs` | ✓ |
| 2 | "Add key": name and user (PrincipalCombo, users only), both required | `view/KeyDialog.mjs` | ✓ |
| 3 | After saving the access token is shown once ("Copy the access token now …") | `KeyDialog.afterSave`, core SecretDialog | ✓ |
| 4 | The token works as Bearer token of the chosen user | server | ✓ |
| 5 | No edit: double click opens nothing, the row menu has Delete only | `editable: false` | ✓ |
| 6 | Delete, confirmed: the token stops working | core EntityListPanel | ✓ |

Fixed with this card: the list showed the viewing administrator as the user of every key. `Key::getUserId()` reads
the user from the key's token and falls back to the current user when `accessToken` was not among the requested
properties (it is always returned as null); the list now requests it, as GOUI does by requesting all properties.
