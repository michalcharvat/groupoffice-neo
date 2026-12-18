# Marketplace: component map ExtJS → neo

The module has only a classic client (`views/extjs3`, no GOUI). It is ported **by component**: every classic
component gets one neo component with the matching name, and the System settings card is assembled from them
(reference: `community/notes/views/neo/PORTING.md`; skills go:neo-port, go:neo-settings-card).

| ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` (`systemSettingsPanels`) | `Index.mjs` (`ModuleRegistry.register`, `systemSettings`) | System settings → Marketplace |
| `SystemSettingsPanel.js` | `view/SystemSettingsPanel.mjs` `GO.community.marketplace.view.SystemSettingsPanel` (container: toolbar + stack of sections) | the settings card |
| `RepositorySection.js` | `view/RepositorySection.mjs` `GO.community.marketplace.view.RepositorySection` (a core `GO.detail.Card`: collapsible, state per repository, ⚙ menu) | SystemSettingsPanel |
| `CatalogGrid.js` | `view/CatalogGrid.mjs` `GO.community.marketplace.view.CatalogGrid` (table: core `GO.grid.GridPanel` over a plain store, cards: `view/CatalogCards.mjs`) | RepositorySection |
| `CatalogGrid.js` card view (`Ext.DataView` + XTemplate) | `view/CatalogCards.mjs` `GO.community.marketplace.view.CatalogCards` (vdom cards, as core `ModuleTiles`) | CatalogGrid |
| `RepositoryDialog.js` | `view/RepositoryDialog.mjs` `GO.community.marketplace.view.RepositoryDialog` (core `GO.form.Dialog`) | SystemSettingsPanel (Add), RepositorySection (Edit) |
| `LoginWindow.js` | `view/LoginWindow.mjs` `GO.community.marketplace.view.LoginWindow` (`GO.Window`) | RepositoryDialog |
| `RegisterWindow.js` | `view/RegisterWindow.mjs` `GO.community.marketplace.view.RegisterWindow` (`GO.Window`) | RepositoryDialog |
| `SystemSettingsPanel.showUpgradeReadiness()` window | `view/UpgradeReadinessWindow.mjs` `GO.community.marketplace.view.UpgradeReadinessWindow` | SystemSettingsPanel |
| `RepositorySection.onMyAccount()` window | `view/AccountWindow.mjs` `GO.community.marketplace.view.AccountWindow` | RepositorySection |
| `CatalogGrid.showChangelog()` window | core `GO.TextWindow.show({text})` (escaped `<pre>`) | CatalogGrid |
| `CatalogGrid.showModulePermissions()` (`go.modules.GroupRights`) | core `GO.modules.GroupRights` (`src/modules/GroupRights.mjs`) | CatalogGrid (after Install) |
| `Util.js` `request()` | not needed: core `client.call()` rejects on a JMAP error and on a failed request | |
| `Util.js` `isHttpsUrl()`, `CatalogGrid` `buildRows()`, `moduleActionList()`, `compareVersions()`, `isCurrentBranch()`, `buildReadinessHtml()` rules | `catalog.mjs` (pure functions, node tests in `tests/catalog.test.mjs`) | CatalogGrid, CatalogCards, SystemSettingsPanel, UpgradeReadinessWindow |
| `CatalogGrid.js` `priceHtml()`, `licenseHtml()`, `availabilityChipsHtml()`, installed cell | `render.mjs` (core `statusHtml()` chips) | CatalogGrid, CatalogCards |
| `Util.js` `qtipAttr()` | not needed: neo tooltips are `title` attributes through `escapeHtml()` | |
| `go.Notifier.flyout`, `GO.errorDialog`, `Ext.MessageBox.confirm/alert` | core `notify()` / `notifyError()`, `ConfirmDialog.ask()` / `alert()` | everywhere |

## Behaviour rows

| Behaviour (classic) | neo | Status |
|---|---|---|
| Card "Marketplace" in System settings for admins and module managers (mayManage) | registry `systemSettings`; core shows module cards to `mayManage` | done |
| One collapsible section per repository, sorted by name, collapsed state saved per repository | `RepositorySection` `stateId` `community-marketplace-section-<id>` | done |
| A section appears when its catalogue settled (success or error); "Loading n repositories…" meanwhile | SystemSettingsPanel `pending` sections | done |
| Repository list follows pushes (add / edit / delete in another window) | `client.watch(['MarketplaceRepository'])` + `stateChange` → reconcile | done |
| Empty state "Add a repository to browse its module catalog." | SystemSettingsPanel | done |
| Toolbar: Add repository (admin), Refresh, table / cards (saved), All / Modules / Collections, My modules, Update all (admin), Upgrade readiness, "n updates" badge, progress text | SystemSettingsPanel toolbar (`go-segments` for the toggles) | done |
| Section ⚙: Refresh, Refresh licenses (manage), My account, Edit (manage), Delete (manage) | `RepositorySection.createTools()` menu | done |
| Section error card: signing key changed / server message, Refresh, Edit (manage) | RepositorySection | done |
| Section title badge "n updates" | RepositorySection title html | done |
| Catalogue table: Name (description tooltip), Type, Latest version, Availability chips, Installed version (orange when outdated), Price, License, ⋮ | CatalogGrid columns | done |
| Catalogue cards: logo (https only) or type icon, title, type, description, versions, availability, license, price, ⋮ | CatalogCards | done |
| Row actions: Buy, Download / Update, Download all (collection), Install, Changelog; download / install hidden without manage | `catalog.mjs` `moduleActions()` | done |
| Download / Update: mask, notification, server warning, reload the section | CatalogGrid | done |
| Download all of a collection, one by one, list the failures | CatalogGrid | done |
| Install: Module/install, notification, group permissions dialog, reload | CatalogGrid | done |
| Buy: checkout URL (https only) in a new tab, notification | CatalogGrid | done (menu; no gateway on the e2e vendor) |
| Update all: confirm, sequential downloads, reload the affected sections, notification | SystemSettingsPanel | done |
| Upgrade readiness: target branch select, banner, one row per installed module | UpgradeReadinessWindow | done |
| My account: company, entitlements with expiry, expired struck through | AccountWindow | done |
| Refresh licenses: on failure offer the Edit dialog | RepositorySection | done |
| Repository dialog: name (read-only), URL, write-only token, key-mismatch note, Register / Log in, validate before save of a new repository or a new token, writable warning | RepositoryDialog | done |
| Login: e-mail, password, verifyRequired → resend; resend verification | LoginWindow | done |
| Register: name, e-mail, password (min 10), company; no token, "check your e-mail" | RegisterWindow | done |

Status "done": walked in the browser on the card container against the e2e vendor instance (`tests/e2e`,
`mpserver` joined to the container's network), as an administrator and as a user with only the module's mayManage
right (no Add repository, Update all, Download, Install, Edit, Delete or Refresh licenses; catalogue, Changelog, My
account, Refresh and Upgrade readiness work). Buy was checked up to the menu: the e2e vendor has no payment gateway.

## Decisions

- **Permissions follow the server.** `MarketplaceRepository` gives MANAGE to admins and READ to holders of the
  module's `mayManage`; download, refresh, set and destroy demand MANAGE, Add / validate / login / register /
  moduleRights are admin-only. As in classic: Add repository and Update all show for admins only (`client.isAdmin`);
  Edit, Delete, Refresh licenses, Download / Update / Download all / Install show when the repository's
  `permissionLevel` is MANAGE.
- **Buy opens the tab after the answer.** Classic opened an empty tab inside the click and pointed it at the
  gateway later (popup blockers). The App worker cannot hold a window across an await: the gateway URL goes
  through core `openTab()` (noopener) once `checkout` answered; a browser that blocks it shows nothing (core can't
  tell a blocked popup).
- **No module screen CSS.** Sections are core cards (`GO.detail.Card`), the table a core grid, the toggles core
  `go-segments` ("My modules" is a one-button segment: core draws `pressed` only there), the chips core `statusHtml()`
  tones, and the card view a subclass of core `GO.systemsettings.ModuleTiles` (the module tile look of System
  settings → Modules). The only inline style is the size of the type icon on a tile without a logo.
