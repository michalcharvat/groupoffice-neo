# Marketplace server: component map 6.8 → neo

Ported by component (reference: `community/notes/views/neo/PORTING.md`). The module has no GOUI (26) client: classic
`views/extjs3` is the source. The backend is unchanged; entity, filter and translation names are the classic ones.

| 6.8 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` (register, entity relations) | `Index.mjs` (`ModuleRegistry.register`, `relations.register` per entity) | |
| `MainPanel.js` (ModulePanel + TabPanel, manager-only tabs) | `view/MarketplaceServerMain.mjs` `GO.marketplaceserver.view.MarketplaceServerMain` (TabContainer, a tab loads when first opened) | route `#marketplaceserver` |
| `ProductGrid.js` | `view/ProductGrid.mjs` (`GO.grid.EntityList`: type buttons, search, Add, row ⋮) | Products tab |
| `ProductDialog.js` | `view/ProductDialog.mjs` (`GO.form.Dialog`) | ProductGrid |
| `ReleaseGrid.js` | `view/ReleaseGrid.mjs` (`GO.grid.EntityList`: latest toggle, ⋮ Release new version) | Releases tab |
| `ReleaseDialog.js` (FileField + drop zone) | `view/ReleaseDialog.mjs` + `form/PackageField.mjs` (`GO.form.BlobField` submitting the blob id) | ReleaseGrid |
| `CustomerGrid.js` (account actions, Issue token window) | `view/CustomerGrid.mjs` (token shown in a `ConfirmDialog.alert`) | Customers tab |
| `CustomerDialog.js` | `view/CustomerDialog.mjs` (user: core `PrincipalCombo` of Users) | CustomerGrid |
| `CustomerCombo.js` | `form/CustomerCombo.mjs` `GO.marketplaceserver.form.CustomerCombo` (`GO.form.ComboBox`, server `displayName`) | ActivityPanel |
| product combos inline in `ReleaseDialog.js` / `EntitlementDialog.js` | `form/ProductCombo.mjs` `GO.marketplaceserver.form.ProductCombo` | ReleaseDialog (`type: module`), EntitlementDialog |
| `EntitlementPanel.js` (border: customers west, grants center) | `view/EntitlementPanel.mjs` (`GO.modules.ModulePanel`, no east) | Entitlements tab |
| `EntitlementGrid.js` (panel mode) | `view/EntitlementGrid.mjs` (`GO.grid.EntityList`) | EntitlementPanel |
| `EntitlementDialog.js` | `view/EntitlementDialog.mjs` | EntitlementGrid |
| `ActivityPanel.js` + `ActivityGrid.js` | `view/ActivityPanel.mjs` (`GO.modules.ModulePanel`: west period / customer / event types, center an `EntityList`) | Activity tab |
| `BranchChips.js` | `form/BranchChips.mjs` `GO.marketplaceserver.form.BranchChips` (`GO.form.ChipsField`, value = comma string) | SettingsPanel |
| `SettingsPanel.js` (go.systemsettings.Panel as a module tab) | `view/SettingsPanel.mjs` (`GO.systemsettings.Panel` with its own Save) | Settings tab |
| store `fields` per grid | `model/models.mjs` | grids |
| labels, status, branch list, title, webhook URL | `marketplaceserverRules.mjs` (node tests in `tests/`) | |

## Decisions and deviations

- **Manager-only view.** Classic showed module readers an empty tab panel. neo gives the main view only to users with
  `mayManage` (`mainViewAvailable`); readers have no tab or launcher. The server refuses them as before (Release,
  Activity, Customer, Entitlement are manager-only in queries; Product is readable by any user, as in classic).
- **Settings stay a module tab**, as in classic, not a System settings card: neo opens System settings only for
  admins, so a non-admin module manager could not reach it there. The Stripe secrets are write-only: the server never
  sends them, the fields start empty with "Configured — leave blank to keep" (from `stripeSecretConfigured` /
  `stripeWebhookConfigured`), a blank field keeps the stored secret, a saved one is cleared again.
- **Customer names** come from the server getter `displayName` (company, else the user) instead of classic's second
  User lookup per load (EntitlementGrid `userCache`).
- **EntitlementGrid** only has the panel mode: classic's standalone mode was never instantiated. Without a picked
  customer its store filters on customer `-1` (the server ignores an empty customer filter, so a search would list
  every grant).
- **Customer row ⋮** also has Edit (classic: double click only), like every neo entity list.
- **Issue token**: the token shows in a core alert (classic: a go.Window with Close).
- **Stripe webhook URL** is built from the address the browser uses (classic: the configured `full_url`, which
  the neo client does not have). Behind an internal host name it shows that name; a server-side getter of the
  public URL would fix it (backend change, not part of this port).
- Currency (Product) and branch (Release) are core `AutocompleteField`s with `forceSelection: false`: the common
  values are offered, any other typed (classic editable combos).

## Status

Every row: done, walked in the browser on 2026-12-15 (card container, headless Chromium):

- admin: every tab; product create (module), edit and Cancel without a prompt, collection with member chips, the
  Releases list in a module product; release create with ZIP upload (changelog filled from the package, title
  "Release: <module> <version>"), ⋮ Release new version; customer create, ⋮ menu, Issue token, Disable account
  (the server refuses a regular GroupOffice user, as in classic); entitlement add for the picked customer, Revoke
  with confirmation, the Grant / Revoke rows in Activity; settings save, Stripe fields shown for the Stripe gateway.
- a non-admin user with mayManage (neomodmgr): the module and its settings tab, save works.
- a user with only read (neotest): no tab, no launcher; JMAP gives no other customer's data (a customer reads only
  their own customer, entitlement and token rows, by the server's design), the settings carry no Stripe secret.
