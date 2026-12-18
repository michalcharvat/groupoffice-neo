# OTP Authenticator: feature checklist and test coverage

`PORTING.md` maps components; this file lists the **behaviours** of the classic client (`views/extjs3`: Module.js,
OtpPanel.js, Settings.js, EnableAuthenticatorDialog.js, SystemSettings.js) and neo, with the test that asserts each.
Made by coverage card M08 (2026-12-17/18). ✓ asserted through the UI (e2e), U unit test (`www/views/neo/tests/authAdminModules.test.mjs`),
◐ partly, ✗ not tested. Specs: `e2e/otp.spec.mjs`; every test runs as a user of its own.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | My account → "Two Factor Authentication" card: Enable shown without OTP, Disable with it | `view/OtpSettingsPanel.mjs` | ✓ otp.spec "My account" |
| 2 | Enable: a plain user gives the current password first (administrator: not asked for himself) | `otp.mjs` `saveWithPassword`, `EnableAuthenticatorDialog.start` | ✓ otp.spec "My account"; U askFirst |
| 3 | A wrong password asks again with "The password was incorrect" (the server refuses the whole call: fixed, it showed an error and stopped) | `otp.mjs` | ✓ otp.spec "My account"; U forbidden retry |
| 4 | Enable dialog: QR code (download blob `community/otp/qr`) and the secret for manual input | `view/EnableAuthenticatorDialog.mjs` | ✓ otp.spec "My account" |
| 5 | Verify: empty → "Code is required", wrong → "Invalid code" (OTP stays off) | same | ✓ otp.spec "My account" |
| 6 | A pasted code with spaces is accepted; Enter saves; OTP on at the server, the card shows Disable | same | ✓ otp.spec "My account" |
| 7 | Disable asks the password with the "removed from the login process" text, toast "OTP Authenticator disabled" | `OtpSettingsPanel.onDisable` | ✓ otp.spec "My account" |
| 8 | An administrator disables OTP of another user without a password | `OtpSettingsPanel.onDisable` (`askFirst`) | ◐ server side used by the spec's cleanup; UI path not tested (needs My account of another user) |
| 9 | Login step "otpauthenticator": the text, the Code field, required, wrong code "Invalid code" | `view/OtpLoginPanel.mjs` | ✓ otp.spec "Login"; U errorText |
| 10 | Login: a code with spaces signs in | `OtpLoginPanel.getAuthenticatorData` | ✓ otp.spec "Login"; U |
| 11 | Enforced group: after login the user without OTP gets the setup, with the administrator's remark | `Index.mjs` `enforceSetup` | ✓ otp.spec "Enforced …" (both) |
| 12 | Enforced with count down: "Setup later (n)" disabled, counts down, then closes the setup; Escape does nothing meanwhile | `EnableAuthenticatorDialog.runCountDown`, `onKeyDownEscape` | ✓ otp.spec "Enforced for a group" |
| 13 | Enforced and blocking: no "Setup later", no close tool, Escape does nothing; the password prompt can't be cancelled | same, `saveWithPassword` `closable` | ✓ otp.spec "Enforced and blocking"; U closable |
| 14 | Enforced setup finished with a right code: OTP on | same | ✓ otp.spec "Enforced and blocking" |
| 15 | No enforced setup for an LDAP user (LDAP enforces it) or a user with OTP | `Index.mjs` | ✗ (needs an LDAP server) |
| 16 | The setup is asked once per session, again after logout | `Index.mjs` `setupAsked` | ◐ once: the enforced specs; after logout: not tested |
| 17 | System settings → OTP Authenticator: the enforced group (GroupCombo), "Block" switches the count down off | `view/SystemSettingsPanel.mjs` | ✓ otp.spec "System settings" |
| 18 | The settings are saved to the module (`enforceForGroupId`, `block`, `countDown`) | same | ✓ otp.spec "System settings" |
| 19 | Errors of a save other than the password are shown (validation errors of the field) | `saveWithPassword` | U |
