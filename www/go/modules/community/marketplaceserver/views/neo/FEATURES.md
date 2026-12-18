# Marketplace server: feature checklist and e2e coverage

Behaviours of the classic client (`views/extjs3`; the module has no GOUI client) and their neo code and test, as
`community/notes/views/neo/FEATURES.md`. Made 2026-12-18 (coverage card M07). Components: `PORTING.md`.

Legend: ✓ e2e asserts it through the UI, ◐ part asserted, ✗ no e2e. Tests: `views/neo/e2e/marketplaceserver.spec.mjs`
("products", "releases", "customers", "settings", "without the module"), unit `tests/marketplaceserverRules.test.mjs`.
The marketplace client spec (`community/marketplace/views/neo/e2e/marketplace.spec.mjs`) drives the server's public
API (register, login, catalogue, download, license) from the client side.

| # | behaviour | classic | neo | test | |
|---|---|---|---|---|---|
| 1 | Main view only for users with the module's mayManage; the others get no tab or launcher | `MainPanel.js` | `Index.mjs` `mainViewAvailable` | "without the module": route refused | ✓ |
| 2 | Tabs Products, Releases, Customers, Entitlements, Activity, Settings; a tab loads when first opened | `MainPanel.js` | `view/Main.mjs` | every test opens its tab by its header | ✓ |
| 3 | Products: sorted by sort order; title, type, module name, price with currency, active, available until, sort order | `ProductGrid.js` | `view/ProductGrid.mjs` | "products": row text with the price | ✓ |
| 4 | Products: All / Modules / Collections, one pressed at a time | `ProductGrid.js` toggleGroup | `ProductGrid.setType()` | "products" | ✓ |
| 5 | Products: an "available until" day that is over shows red | `ProductGrid.js` renderer | `isRetired()`, danger chip | "products" (edit to 2020-01-31); unit "retired after the end of the available day" | ✓ |
| 6 | Product dialog: a new product is an active module product in EUR at sort order 0 | `ProductDialog.js` defaults | `ProductDialog.construct()` | "products" | ✓ |
| 7 | Product dialog: module name for a module product, member module chips (the other module products) for a collection | `ProductDialog.js` | `onTypeChange()`, `loadModuleOptions()` | "products": chips offered, members saved | ✓ |
| 8 | Product dialog: logo image, description, Stripe price id, currency typed or picked, sort order | `ProductDialog.js` | `ProductDialog.createFormItems()` | "products": all but the logo saved | ◐ |
| 9 | Product dialog of a saved module product lists its releases | `ProductDialog.js` releases grid | `releasesSet` | "releases" | ✓ |
| 10 | Products: Add, ⋮ Edit, ⋮ Delete with confirmation | `ProductGrid.js` | `EntityList` `entityActions` | "products" | ✓ |
| 11 | Releases: the latest per module and branch until "Latest version only" is switched off ("Show all versions") | `ReleaseGrid.js` | `ReleaseGrid.setLatest()` | "releases" | ✓ |
| 12 | Release dialog: module, branch (the settings' branches offered, any typed), version, changelog, package, published at (now), active | `ReleaseDialog.js` | `view/ReleaseDialog.mjs` | "releases": saved release on the server | ✓ |
| 13 | Release dialog: the package ZIP is uploaded; an empty changelog is filled from its CHANGELOG.md | `ReleaseDialog.js` | `PackageField`, `onPackageUploaded()` | "releases" | ✓ |
| 14 | Release dialog: a ZIP dropped anywhere on the dialog, anything else refused | `ReleaseDialog.js` drop zone | `onFilesDropped()`, `isZip()` | unit "zip detection"; no e2e drop | ◐ |
| 15 | Release dialog title "Release: [branch] Module version" | `ReleaseDialog.js` | `updateReleaseTitle()`, `releaseTitle()` | "releases"; unit "release title" | ✓ |
| 16 | ⋮ Release new version: a new release of the row's module and branch | `ReleaseGrid.js` | `rowMenuItems` | "releases" | ✓ |
| 17 | Customers: user, company, status (Active / Pending verification / Disabled), Stripe id, created; newest first | `CustomerGrid.js` | `view/CustomerGrid.mjs`, `customerStatus()` | "customers": status texts; unit "customer status" | ✓ |
| 18 | Customer dialog: any user, company, seats (1 by default), Stripe id, notes, active; the user fixed once saved | `CustomerDialog.js` | `view/CustomerDialog.mjs` | "customers" | ✓ |
| 19 | ⋮ Disable account / Enable account / Verify & enable (customer accounts only) | `CustomerGrid.js` showMoreMenu | `accountItems()`, `setEnabled()` | "customers" | ✓ |
| 20 | ⋮ Resend verification e-mail for an unverified account | `CustomerGrid.js` | `resendVerification()` | "customers": the server's answer shows (sent, or on the card "could not be sent": its mail setup refuses the e-mail) | ✓ |
| 21 | ⋮ Issue token: shown once | `CustomerGrid.js` token window | `issueToken()` (core alert) | "customers": alert text, token stored | ✓ |
| 22 | Customers: ⋮ Delete with confirmation | `CustomerGrid.js` | `EntityList` | "customers" | ✓ |
| 23 | Entitlements: west the customers (company, else the user's name), center the picked one's licenses; Add disabled until a pick | `EntitlementPanel.js` | `view/EntitlementPanel.mjs`, `EntitlementGrid.setCustomer()` | "customers"; unit "customer name" | ✓ |
| 24 | A customer that leaves the west list clears the licenses and disables Add again | `EntitlementPanel.js` | `EntitlementPanel.onConstructed()`, `clearCustomer()` | "customers" (customer deleted) | ✓ |
| 25 | Entitlement dialog: titled with the customer, product, expires at (empty: never), binding seats / hostname, bound hostname | `EntitlementDialog.js` | `view/EntitlementDialog.mjs` | "customers": title, seats default, grant saved | ✓ |
| 26 | Entitlement dialog of a saved grant: the title reads the customer | `EntitlementDialog.js` | `EntitlementDialog.onReady()` | "customers": ⋮ Edit, binding saved | ✓ |
| 27 | ⋮ Revoke asks, ⋮ Restore; status Active / Revoked | `EntitlementGrid.js` | `confirmRevoke()`, `setRevoked()` | "customers" | ✓ |
| 28 | Activity: newest first, this week when opened, customer and event type filters (none ticked: all) | `ActivityPanel.js`, `ActivityGrid.js` | `view/ActivityPanel.mjs` | "customers": grant / revoke / restore rows, type filter | ✓ |
| 29 | Activity: amount and currency, reference or IP | `ActivityGrid.js` | `amountText()` | unit "amount in cents"; no purchase row in e2e | ◐ |
| 30 | Settings: package, branch chips (Enter adds, no duplicates), self-registration, seat days, trusted proxies; own Save | `SettingsPanel.js`, `BranchChips.js` | `view/SettingsPanel.mjs`, `form/BranchChips.mjs` | "settings"; unit "branches" | ✓ |
| 31 | Settings: Stripe fields only for the Stripe gateway, with the webhook URL from the server and the events | `SettingsPanel.js` | `syncGatewayFields()`, `syncSecrets()` | "settings" | ✓ |
| 32 | Settings: Stripe secrets write only ("Configured — leave blank to keep") | `SettingsPanel.js` | `syncSecrets()`, `onSave()` | "settings": no secret in Module/get; saving one is left out (the server cannot clear a stored secret, a run would leave it behind) | ◐ |

Result: 32 rows, ✓ 28, ◐ 4, ✗ 0.
