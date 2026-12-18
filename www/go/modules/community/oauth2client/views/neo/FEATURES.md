# OAuth2 client: feature checklist and test coverage

Behaviours of the classic client (`views/extjs3`: ClientGrid, ClientDialog, ClientCombo, DefaultClientCombo,
EmailOverrides.js) and neo, with the test that asserts each. Coverage card M08 (2026-12-18). ✓ e2e through the UI,
U unit (`www/views/neo/tests/authAdminModules.test.mjs`), ◐ partly, ✗ not tested. Spec: `e2e/oauth2client.spec.mjs`.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | System settings → "OAuth2 Client Settings": the connections with provider, client id, project id | `view/SystemSettingsPanel.mjs` | ✓ "OAuth2 connections" |
| 2 | Add: name, provider (DefaultClientCombo), client id, secret (required for a new one), project id, OpenID switch | `view/ClientDialog.mjs`, `form/DefaultClientCombo.mjs` | ✓ "OAuth2 connections" |
| 3 | Azure calls the project its "Tenant Id", the others "Project Id"; also for a loaded connection | `ClientDialog.syncProjectLabel` | ✓ "OAuth2 connections" |
| 4 | Edit (double click): the secret is not required, an empty one keeps the saved secret | `ClientDialog` | ◐ "OAuth2 connections": not required tested; the kept secret not asserted (never returned) |
| 5 | Delete from the row menu, confirmed | core EntityListPanel | ✓ "OAuth2 connections" |
| 6 | An OpenID connection puts "Sign in with …" on the login screen | `login.php` | ✓ "OAuth2 connections" |
| 7 | E-mail account: "OAuth2 connection" combo in Properties | `emailAccount.mjs`, `form/ClientCombo.mjs` | ✓ "E-mail account" |
| 8 | A chosen connection hides the Server card, fills the provider's IMAP / SMTP servers, the e-mail as user name, no password needed | `emailAccount.mjs` `applyDefaults` | ✓ "E-mail account"; U |
| 9 | No connection again: the Server card and the required password are back | `applyConnection` | ✓ "E-mail account"; U |
| 10 | A loaded account with a connection: no Server card, "Refresh token" shown (saved accounts only) | `load` | ◐ U; e2e needs a saved account with a provider |
| 11 | Saving sends `oauth2_client_id` only when chosen (the backend never removes one) | `beforeSave` | U |
| 12 | After saving a new connection: toast "Get a refresh token" and the provider window (gauth.php) | `afterSave` | U (e2e needs Google / Azure) |
| 13 | "Refresh token" opens the provider window of the saved account | `openRefreshTokenWindow` | U |
