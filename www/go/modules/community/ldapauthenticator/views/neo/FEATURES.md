# LDAP Authenticator: feature checklist and test coverage

Behaviours of the classic client (`views/extjs3`: ServerGrid, ServerForm, the fieldset in System settings →
Authentication) and neo. Coverage card M08 (2026-12-18). ✓ e2e through the UI, U unit
(`www/views/neo/tests/authAdminModules.test.mjs`), ◐ partly, ✗ not tested. Spec: `e2e/ldapauthenticator.spec.mjs`.
No card instance has an LDAP server, and saving a profile connects to it (`Server::internalValidate()`).

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | System settings → "LDAP Authenticator": the server profiles (host name, domains) | `view/SystemSettingsPanel.mjs` | ◐ opened and Add used; rows need a saved profile |
| 2 | New profile: the defaults of ServerForm (port 389, TLS, uid, the queries and DNs) | `view/ServerDialog.mjs` `values` | ✓ |
| 3 | "Use authentication" enables the bind user and password | `syncVisibility` | ✓; U (from a loaded user name) |
| 4 | "Create e-mail account for users" shows the IMAP and SMTP servers | same | ✓; U (from a loaded IMAP host) |
| 5 | SMTP "Use user credentials" disables the SMTP login | same | ✓ |
| 6 | Synchronise users / groups: "Delete" only when synchronising, the percentage only when deleting | same | ✓ |
| 7 | Saving without authentication clears the bind user, without e-mail the IMAP host; "None" encryption → null | `beforesave` | U |
| 8 | An unreachable server: the server's "Can't contact LDAP server" in the dialog, the dialog stays, nothing stored | core Dialog | ✓ |

Found while testing (server, not fixed here): with user or group sync on, a save also schedules the module's
"Sync" cron job by name, which fails when another module already has a "Sync" cron (`Server::runCronJob()`).
The switches were read from `BoolCheckBox.value` (always true); they now read `checked` (fixed with this card).
| 9 | Edit / delete a profile; its domains become choices of the login's domain combo | core EntityListPanel `authDomains` | ✗ (needs a saved profile, so an LDAP server) |
