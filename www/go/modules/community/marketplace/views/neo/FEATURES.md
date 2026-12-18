# Marketplace: feature checklist and e2e coverage

Behaviours of the classic client (`views/extjs3`; the module has no GOUI client) and their neo code and test, as
`community/notes/views/neo/FEATURES.md`. Made 2026-12-18 (coverage card M07). Components and decisions: `PORTING.md`.

The spec runs the client against the marketplace server module of the same instance (`http://localhost:<port>`; the
client allows plain http for local hosts). The server publishes into package `mpe2e`, so downloads land in
`go/modules/mpe2e` of the served checkout; the spec removes them, the installed module, the server's products,
customers and users and the repositories again and puts the server settings back.

Legend: ✓ e2e asserts it through the UI, ◐ part asserted, ✗ no e2e. Tests: `views/neo/e2e/marketplace.spec.mjs`
("a repository", "the catalogue"), unit `tests/catalog.test.mjs` and `tests/render.test.mjs`.

| # | behaviour | classic | neo | test | |
|---|---|---|---|---|---|
| 1 | Card "Marketplace" in System settings, route `systemsettings/marketplace` | `Module.js` | `Index.mjs` `systemSettings` | "a repository" | ✓ |
| 2 | Card for module managers (mayManage) without admin: no Add repository, Update all, Download, Install, Edit, Delete, Refresh licenses | `SystemSettingsPanel.js`, `CatalogGrid.js` | `client.isAdmin`, `RepositorySection.canManage()`, `moduleActions()` | unit "without manage only buy and changelog stay"; no e2e (System settings opens for admins only in the e2e users) | ◐ |
| 3 | One collapsible section per repository, sorted by name, collapsed state saved per repository | `RepositorySection.js` | `RepositorySection` (`GO.detail.Card`, `stateId`), `reconcile()` | "a repository": section of the new repository; collapse state not asserted | ◐ |
| 4 | A new / deleted repository adds / removes its section (push) | `SystemSettingsPanel.js` | `onConstructed()` `stateChange` → `loadRepositories()` | "a repository": Save adds, ⚙ Delete removes | ✓ |
| 5 | "Loading n repositories…" while catalogues load; "Add a repository to browse its module catalog." without any | `SystemSettingsPanel.js` | `updateProgress()`, `empty` notice | "a repository": the notice after the last repository is deleted; the loading text not asserted (one fast repository) | ◐ |
| 6 | Add repository (admins): dialog with name (read only, from the server), URL, write-only API token | `RepositoryDialog.js` | `view/RepositoryDialog.mjs` | "a repository" | ✓ |
| 7 | Register account / Log in need the URL first | `RepositoryDialog.js` | `openAccountWindow()` | "a repository": "Enter the repository URL first." | ✓ |
| 8 | Register: name, e-mail, password (at least 10 characters), company; no token, "check your e-mail" | `RegisterWindow.js` | `view/RegisterWindow.mjs` | "a repository": short password refused, account and customer made locked | ✓ |
| 9 | Log in: e-mail and password; the new token goes into the token field | `LoginWindow.js` | `view/LoginWindow.mjs` | "a repository" | ✓ |
| 10 | Log in to an unverified account offers to resend the verification e-mail; Resend verification e-mail | `LoginWindow.js` | `LoginWindow.onOk()` `verifyRequired`, `onResend()` | not run: the server allows 5 register / login / resend calls per client IP and hour, the spec keeps to 2 so that a rerun passes | ✗ |
| 11 | Save of a new repository or token validates with the server first (name filled), then the server pins package and signing key | `RepositoryDialog.js` | `RepositoryDialog.submit()` | "a repository": `package`, `tokenConfigured`, no token read back | ✓ |
| 12 | Save warns when go/modules is not writable | `RepositoryDialog.js` | `submit()` `writable` | not run (the card's checkout is writable) | ✗ |
| 13 | Edit: a new address without a new token is refused ("Enter the API token for the new address.") | `RepositoryDialog.js` | `submit()` | "a repository" | ✓ |
| 14 | Edit: the note of a changed signing key | `RepositoryDialog.js` | `keyMismatch` notice | hidden for a good repository asserted; a changed key not made | ◐ |
| 15 | Section ⚙: Refresh, Refresh licenses, My account, Edit, Delete (asks) | `RepositorySection.js` | `showGearMenu()` | "a repository" (Edit, Delete), "the catalogue" (Refresh, Refresh licenses, My account) | ✓ |
| 16 | Catalogue table: name, type, latest version, availability chips per branch, installed version (orange when outdated), price, license, ⋮ | `CatalogGrid.js` | `CatalogGrid`, `render.mjs` | "the catalogue": row texts; unit render.test (every cell) | ✓ |
| 17 | Row states and actions: buy, free / owned (Download), installed (Install until installed), update (Update), collections (Download all), Changelog | `CatalogGrid.js` | `catalog.mjs` `buildRows()`, `moduleActions()` | "the catalogue": states and actions of each row; unit catalog.test | ✓ |
| 18 | Changelog of the release in a window | `CatalogGrid.showChangelog()` | core `TextWindow` | "the catalogue" | ✓ |
| 19 | Buy: the vendor's checkout in a new tab, or the vendor's message | `CatalogGrid.js` | `CatalogGrid.buy()` | "the catalogue": message of a vendor without a payment gateway; the tab with a gateway not run (needs Stripe) | ◐ |
| 20 | Download: mask, message, the files in go/modules/<package>, the catalogue read again | `CatalogGrid.js` | `CatalogGrid.download()` | "the catalogue": files on disk, row "installed" | ✓ |
| 21 | Install: Module/install, message, the module's group permissions, the catalogue read again | `CatalogGrid.js` | `CatalogGrid.install()`, `showModulePermissions()` | "the catalogue": module registered, GroupRights opens, Install gone | ✓ |
| 22 | Download all of a collection, one by one, failures listed | `CatalogGrid.js` | `downloadCollection()` | "the catalogue": success message; a failing member not made | ◐ |
| 23 | "n updates" chip in the toolbar and in the section title | `SystemSettingsPanel.js`, `RepositorySection.js` | `refreshUpdates()`, `updateTitle()` | "the catalogue" | ✓ |
| 24 | Update all (admins): asks, downloads one by one, reads the catalogues again, message; "up to date" when nothing is new | `SystemSettingsPanel.js` | `onUpdateAll()` | "the catalogue" | ✓ |
| 25 | Toolbar Refresh reads every catalogue again | `SystemSettingsPanel.js` | toolbar `refresh` | "the catalogue" (the new build shows) | ✓ |
| 26 | All / Modules / Collections and My modules (owned or downloaded) filter every section | `SystemSettingsPanel.js` | `setFilter()`, `filterRows()` | "the catalogue"; unit "filterRows" | ✓ |
| 27 | Table / cards, the choice kept | `SystemSettingsPanel.js`, `CatalogGrid.js` card view | `setViewMode()`, `view/CatalogCards.mjs` | "the catalogue": tile with price and ⋮ menu, kept after reopening System settings | ✓ |
| 28 | Cards: logo (https only) or the type icon | `CatalogGrid.js` | `CatalogCards.createTile()`, `isHttpsUrl()` | unit "isHttpsUrl", "buildRows" (logo dropped unless https); no logo in e2e | ◐ |
| 29 | Upgrade readiness: target branch (the first newer one), "n of m modules ready", per module the build or "No build yet" | `SystemSettingsPanel.showUpgradeReadiness()` | `view/UpgradeReadinessWindow.mjs`, `readiness()` | "the catalogue"; unit "readiness" | ✓ |
| 30 | Upgrade readiness / Update all while a catalogue failed: left out and named | (neo only) | `checkLoaded()`, `failedNote()` | "the catalogue" (token revoked) | ✓ |
| 31 | Upgrade readiness without published branches: says so | `SystemSettingsPanel.js` | `showUpgradeReadiness()` | "the catalogue" | ✓ |
| 32 | My account: company in the title, entitlements with expiry, expired struck through | `RepositorySection.onMyAccount()` | `view/AccountWindow.mjs` | "the catalogue": title and the grant; an expired grant not made | ◐ |
| 33 | Refresh licenses: the license row ("Expires …"); on failure offer the Edit dialog | `RepositorySection.js` | `onRefreshLicenses()` | "the catalogue" | ✓ |
| 34 | Section error: the server's message (or the changed signing key), Refresh and Edit | `RepositorySection.js` | `loadCatalog()` error box | "the catalogue" (token revoked) | ✓ |

Result: 34 rows, ✓ 24, ◐ 8, ✗ 2.

Found on the way (2026-12-18): the ⋮ of a card did nothing since core System settings tiles became GO.button.Button
(e8ddf12a98 removed the click delegate CatalogCards relied on; CatalogCards listens itself now). Update all and the Upgrade readiness used the rows of a repository whose catalogue
had just failed (the last good read), while the note said it was left out; now only loaded catalogues count.
