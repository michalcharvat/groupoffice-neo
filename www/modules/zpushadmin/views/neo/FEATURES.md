# ActiveSync admin (zpushadmin): feature checklist and test coverage

`PORTING.md` maps components; this file lists **behaviours** and says which test proves each. Made 2026-12-18 (coverage
card M09) from classic `views/Extjs3` (`MainPanel.js`, `DevicesGrid.js`, `DevicePanel.js`, `DeviceDialog.js`) and
`views/neo`. Line numbers as of that date.

**Result (16 behaviours): 11 ✓, 5 ◐, 0 ✗.**

Legend: ✓ an e2e test does it like a user and asserts component state and the server's end state; ◐ partly, or a unit
test proves the logic; ✗ no test. Paths: `N` = `views/neo/view/`; spec `views/neo/e2e/zpushadmin.spec.mjs`
(`zpushadmin.spec:31`), unit `www/views/neo/tests/summaryRss.test.mjs` (`decodeRecord`).

Every `zpushadmin/device/*` route loads the Z-Push sources: an instance without the Z-Push submodule
(`www/go/modules/community/activesync/Z-Push`, with `composer install` in its `src`) answers each with an error, and the
spec skips. A device is made through `zpushadmin/device/submit`, standing in for Z-Push's own registration
(`Device::requestAccess()`). Z-Push has no state for that device, so its resync answers "has failed".

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Administrators only: capability `go:legacy:zpushadmin`, route `#zpushadmin` | `Index.mjs:7` | ◐ zpushadmin.spec:31 (admin opens it; a user without it not tested: the shell's refusal is core, C07) |
| 2 | Grid of all devices (`zpushadmin/device/store`), newest synchronisation first; status, user, device id, type, AS version, IP, first and last attempt, comment | N`Main.mjs:98`, `:168` | ◐ zpushadmin.spec:31 (the new device's row; the order with one device not proven) |
| 3 | Status "New" / "Enabled" / "Disabled" | N`Main.mjs:30` | ✓ zpushadmin.spec:31 ("New" of the new device; after the server cleared "new", "Enabled" and "Disabled" by `can_connect`) |
| 4 | Search (toolbar search button) | N`Main.mjs:176` | ✓ zpushadmin.spec:31 (searchToolbar: only the device) |
| 5 | Refresh reloads the grid | N`Main.mjs:97` | ✓ zpushadmin.spec:31 (a change made on the server shows after the grid's Refresh) |
| 6 | Delete is enabled with a selection | N`Main.mjs:190` | ✓ zpushadmin.spec:31 (disabled before, enabled after the click) |
| 7 | A click shows the device in the detail (`zpushadmin/device/display`): title "Device: <id>", the Z-Push details, IP, comment, errors | N`DeviceDetail.mjs:90`, `:115` | ✓ zpushadmin.spec:31 (title, IP, comment) |
| 8 | Entities of the legacy responses shown as text, the errors text with its line breaks | N`DeviceDetail.mjs:16`, `:27` | ◐ summaryRss.test (`decodeRecord()`) |
| 9 | Edit (detail toolbar, or a double click on a row) opens the device dialog: device id and type read-only, "Can connect", comment | N`DeviceDialog.mjs:37`, N`Main.mjs:156`, `:207` | ✓ zpushadmin.spec:31 (the detail's Edit; the loaded id and check box) |
| 10 | Saving the dialog stores "Can connect" and the comment, the grid and the detail show them | N`Main.mjs:216` | ✓ zpushadmin.spec:31 (server, grid row, detail text). Fixed on M09: the grid's reload dropped the selection and emptied the detail |
| 11 | Resync asks, sends the device and its user to Z-Push, tells the result | N`DeviceDetail.mjs:142` | ✓ zpushadmin.spec:31 (question, the notice with the device id) |
| 12 | Resync and Refresh of the detail disabled without a device | N`DeviceDetail.mjs:119` | ◐ zpushadmin.spec:31 (Resync enabled with the device) |
| 13 | Delete asks ("delete '<device id>'" / "the n selected items"), deletes, the row leaves the grid | N`Main.mjs:240` | ✓ zpushadmin.spec:31 (question, row gone, server without it) |
| 14 | ⋮ Print of the detail, titled "Device: <id>" | N`DeviceDetail.mjs:81`, `:107` | ✓ zpushadmin.spec:31 (the print frame has the title and the device's data) |
| 15 | Phone: a device as a list tile (user, type · status, last attempt), back button in the detail | N`Main.mjs:37`, `:159` | ✓ zpushadmin.spec:171 (390 px, touch: the tile's title, subtitle and trailing; a tap shows the detail, its back button the list) |
| 16 | The detail has no links, files or Delete (devices are no JMAP entity) | N`DeviceDetail.mjs:49`, `:81` | ◐ zpushadmin.spec:31 (⋮ without Delete; links and files not asserted) |
