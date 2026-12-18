# OIDC: feature checklist and test coverage

Behaviours of the GOUI client (`views/goui`: Settings, OIDConnectClientDialog) and neo. Coverage card M08
(2026-12-18). ✓ e2e through the UI. Spec: `e2e/oidc.spec.mjs`.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | System settings → "OIDC": "OpenID Connect clients", the list by name with the configuration URL | `view/SystemSettingsPanel.mjs` | ✓ |
| 2 | Add: name, configuration URL, client id and secret | `view/ClientDialog.mjs` | ✓ |
| 3 | The redirect URI to register (absolute, read-only) | same | ✓ |
| 4 | "Copy to clipboard" copies it, toast "Copied!" | `copyRedirectUri` | ✓ |
| 5 | Each client puts "Sign in with …" on the login screen | `login.php` | ✓ |
| 6 | Edit (double click), an empty secret keeps the saved one | `ClientDialog` | ◐ edit tested; the kept secret not asserted (the server never returns it) |
| 7 | Delete from the row menu, confirmed | core EntityListPanel | ✓ |
