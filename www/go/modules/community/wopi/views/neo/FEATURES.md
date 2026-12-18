# Office Online (WOPI): feature checklist and test coverage

`PORTING.md` maps components; this file lists the behaviours and the test of each. Made 2026-12-18 (coverage card
M06). Legend as in `modules/files/views/neo/FEATURES.md`: ✓ asserted through the UI (or, for logic, a unit test),
◐ part asserted, ✗ no test.

**Result: 8 behaviours, 4 ✓, 2 ◐, 2 ✗.** The two ✗ rows need a WOPI client: a service is saved only after the server
read its discovery XML, and it refuses internal addresses unless `wopiAllowInternal` is set in `config.php`, which no
test instance has.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | System settings → Office Online: the services (type, URL) | `Index.mjs` `systemSettings`, `view/SystemSettingsPanel.mjs` | ✓ wopi.spec |
| 2 | Add opens the service dialog: URL, alternative WOPI client URI (off) | `view/ServiceDialog.mjs` | ✓ wopi.spec |
| 3 | The alternative URI check box enables the field and fills in the GroupOffice URL + `/wopi/` | `ServiceDialog.onAltUriChange()` | ✓ wopi.spec |
| 4 | Without the check box the URI is cleared on save (`wopiClientUri` null) | `ServiceDialog` `beforesave` | ◐ wopi.spec (the field turns off; no save succeeds without a WOPI client) |
| 5 | A URL that is no WOPI client: the server's refusal at the URL field, nothing saved | `ServiceDialog` (core `GO.form.Dialog`) | ✓ wopi.spec |
| 6 | Editing a service: the check box shows whether it has its own client URI | `ServiceDialog` `load` | ✗ (needs a saved service) |
| 7 | Permissions of a service: Read / Write (who may open files with it) | `ServiceDialog.addSharePanel()` | ✗ (needs a saved service) |
| 8 | Files "Open" / "Open with" → the service's editor opens `/wopi/edit/<service>/<file>`; only a relative or http(s) URL | files `fileHandlers.runHandler()` | ◐ filesLogic.test; the URL rule only; the menu item of a service and its URL are not tested (no saved service) |
