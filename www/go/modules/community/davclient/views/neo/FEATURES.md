# DAV accounts: feature checklist and test coverage

Behaviours of the GOUI client (`views/goui`: SystemSettings, AccountWindow) and neo. Coverage card M08 (2026-12-18).
✓ e2e through the UI, U unit (`www/views/neo/tests/davclient.test.mjs`, `authAdminModules.test.mjs`), ◐ partly,
✗ not tested. Spec: `e2e/davclient.spec.mjs`. No card instance has a CalDAV server (the host is always called over
https), so a connected account is tested in unit tests only.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | My account → "DAV Accounts" (with the calendar module) | `Index.mjs` | ✓ |
| 2 | The user's own accounts only, also for an administrator | `AccountsPanel.load` | U |
| 3 | List: ✓ / ✕ / ⚠ with the error as tooltip, name, last sync, number of collections | `AccountsPanel` columns | ✓ (⚠); ✓/✕ ◐ |
| 4 | New account: "Connect", no "Enabled" switch, every 15 minutes | `view/AccountDialog.mjs` | ✓ |
| 5 | Connect fails: the account is saved with its error, the dialog stays with the error and "Connect" | `showAccount`, `onAccountSaved` | ✓; U |
| 6 | Connect works: the Collections card with the found calendars, "Save", "Enabled" | same | U |
| 7 | A switched off account closes the dialog after saving | `onAccountSaved` | U |
| 8 | Collections: "Sync now" (dialog masked, reloads), "Remove from sync" on Save | `syncCollection`, `removeCollection` | U |
| 9 | Refresh interval: every 15 minutes or every hour | AccountDialog | ✓ |
| 10 | Sync from the list: a failure is reported; one sync at a time | `AccountsPanel.onAction` | ✓; U |
| 11 | Delete asks "Keep calendar data?": Cancel keeps it, keep / delete all removes the account | `AccountsPanel.remove`, KeepDataDialog | ✓ (Cancel, Keep) |
| 12 | Delete key on a focused row deletes it the same way | `deleteKey` | ✗ (core ActionTable) |
| 13 | Permissions card of the account | core SharePanel | ✗ (core C11) |
