# IMAP Authenticator: feature checklist and test coverage

Behaviours of the classic client (`views/extjs3`: ServerGrid, ServerForm) and neo. Coverage card M08 (2026-12-18).
✓ e2e through the UI, U unit (`www/views/neo/tests/authAdminModules.test.mjs`). Spec: `e2e/imapauthenticator.spec.mjs`.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | System settings → "IMAP Authenticator": the profiles with host name and domains | `view/SystemSettingsPanel.mjs` | ✓ |
| 2 | New profile: ports 143 / 587, TLS, certificates validated | `view/ServerDialog.mjs` `values` | ✓ |
| 3 | Domains typed as chips (lower case), host, SMTP server and its own login; saved | `ServerDialog`, core `authServerFields` | ✓ |
| 4 | Edit (double click): "Use IMAP credentials" disables the SMTP login and sends it empty | `syncSmtpCredentials`, `beforesave` | ✓; U |

Fixed with this card: the ports were refused (neo's NumberField stops at 100 unless told otherwise), and
"Use IMAP credentials" counted as always on (`BoolCheckBox.value` is constant; `checked` is the state).
| 5 | Encryption "None" is stored as null | `encryptionToServer` | ✓; U |
| 6 | Delete from the row menu, confirmed | core EntityListPanel | ✓ |
| 7 | New users join the chosen groups | `groups()` chips | ✗ (core ChipsField, card C02) |
