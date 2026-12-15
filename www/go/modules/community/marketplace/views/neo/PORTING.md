# Marketplace: component map ExtJS → neo

The module has only a classic client (`views/extjs3`, no GOUI). It is ported **by component**: every classic
component gets one neo component with the matching name, and the System settings card is assembled from them
(reference: `community/notes/views/neo/PORTING.md`; skills go:neo-port, go:neo-settings-card).

| ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` (`systemSettingsPanels`) | `Index.mjs` (`ModuleRegistry.register`, `systemSettings`) | System settings → Marketplace |
| `SystemSettingsPanel.js` | `view/SystemSettingsPanel.mjs` `GO.marketplace.view.SystemSettingsPanel` (container: toolbar + stack of sections) | the settings card |
| `RepositorySection.js` | `view/RepositorySection.mjs` `GO.marketplace.view.RepositorySection` (a core `GO.detail.Card`: collapsible, state per repository, ⚙ menu) | SystemSettingsPanel |
| `CatalogGrid.js` | `view/CatalogGrid.mjs` `GO.marketplace.view.CatalogGrid` (table: core `GO.grid.GridPanel` over a plain store, cards: `view/CatalogCards.mjs`) | RepositorySection |
| `CatalogGrid.js` card view (`Ext.DataView` + XTemplate) | `view/CatalogCards.mjs` `GO.marketplace.view.CatalogCards` (vdom cards, as core `ModuleTiles`) | CatalogGrid |
| `RepositoryDialog.js` | `view/RepositoryDialog.mjs` `GO.marketplace.view.RepositoryDialog` (core `GO.form.Dialog`) | SystemSettingsPanel (Add), RepositorySection (Edit) |
| `LoginWindow.js` | `view/LoginWindow.mjs` `GO.marketplace.view.LoginWindow` (`GO.Window`) | RepositoryDialog |
| `RegisterWindow.js` | `view/RegisterWindow.mjs` `GO.marketplace.view.RegisterWindow` (`GO.Window`) | RepositoryDialog |
| `SystemSettingsPanel.showUpgradeReadiness()` window | `view/UpgradeReadinessWindow.mjs` `GO.marketplace.view.UpgradeReadinessWindow` | SystemSettingsPanel |
| `RepositorySection.onMyAccount()` window | `view/AccountWindow.mjs` `GO.marketplace.view.AccountWindow` | RepositorySection |
| `CatalogGrid.showChangelog()` window | core `GO.TextWindow.show({text})` (escaped `<pre>`) | CatalogGrid |
| `CatalogGrid.showModulePermissions()` (`go.modules.GroupRights`) | core `GO.modules.GroupRights` (`src/modules/GroupRights.mjs`) | CatalogGrid (after Install) |
| `Util.js` `request()` | not needed: core `client.call()` rejects on a JMAP error and on a failed request | |
| `Util.js` `isHttpsUrl()`, `CatalogGrid` `buildRows()`, `moduleActionList()`, `compareVersions()`, `isCurrentBranch()`, `buildReadinessHtml()` rules | `catalog.mjs` (pure functions, node tests in `tests/catalog.test.mjs`) | CatalogGrid, CatalogCards, SystemSettingsPanel, UpgradeReadinessWindow |
| `Util.js` `qtipAttr()` | not needed: neo tooltips are `title` attributes through `escapeHtml()` | |
| `go.Notifier.flyout`, `GO.errorDialog`, `Ext.MessageBox.confirm/alert` | core `notify()` / `notifyError()`, `ConfirmDialog.ask()` / `alert()` | everywhere |

## Behaviour rows

| Behaviour (classic) | neo | Status |
|---|---|---|
| Card "Marketplace" in System settings for admins and module managers (mayManage) | registry `systemSettings`; core shows module cards to `mayManage` | open |
| One collapsible section per repository, sorted by name, collapsed state saved per repository | `RepositorySection` `stateId` `community-marketplace-section-<id>` | open |
| A section appears when its catalogue settled (success or error); "Loading n repositories…" meanwhile | SystemSettingsPanel `pending` sections | open |
| Repository list follows pushes (add / edit / delete in another window) | `client.watch(['MarketplaceRepository'])` + `stateChange` → reconcile | open |
| Empty state "Add a repository to browse its module catalog." | SystemSettingsPanel | open |
| Toolbar: Add repository (admin), Refresh, table / cards (saved), All / Modules / Collections, My modules, Update all (admin), Upgrade readiness, "n updates" badge, progress text | SystemSettingsPanel toolbar (`go-segments` for the toggles) | open |
| Section ⚙: Refresh, Refresh licenses (manage), My account, Edit (manage), Delete (manage) | `RepositorySection.createTools()` menu | open |
| Section error card: signing key changed / server message, Refresh, Edit (manage) | RepositorySection | open |
| Section title badge "n updates" | RepositorySection title html | open |
| Catalogue table: Name (description tooltip), Type, Latest version, Availability chips, Installed version (orange when outdated), Price, License, ⋮ | CatalogGrid columns | open |
| Catalogue cards: logo (https only) or type icon, title, type, description, versions, availability, license, price, ⋮ | CatalogCards | open |
| Row actions: Buy, Download / Update, Download all (collection), Install, Changelog; download / install hidden without manage | `catalog.mjs` `moduleActions()` | open |
| Download / Update: mask, notification, server warning, reload the section | CatalogGrid | open |
| Download all of a collection, one by one, list the failures | CatalogGrid | open |
| Install: Module/install, notification, group permissions dialog, reload | CatalogGrid | open |
| Buy: checkout URL (https only) in a new tab, notification | CatalogGrid | open |
| Update all: confirm, sequential downloads, reload the affected sections, notification | SystemSettingsPanel | open |
| Upgrade readiness: target branch select, banner, one row per installed module | UpgradeReadinessWindow | open |
| My account: company, entitlements with expiry, expired struck through | AccountWindow | open |
| Refresh licenses: on failure offer the Edit dialog | RepositorySection | open |
| Repository dialog: name (read-only), URL, write-only token, key-mismatch note, Register / Log in, validate before save of a new repository or a new token, writable warning | RepositoryDialog | open |
| Login: e-mail, password, verifyRequired → resend; resend verification | LoginWindow | open |
| Register: name, e-mail, password (min 10), company; no token, "check your e-mail" | RegisterWindow | open |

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
- **No module screen CSS.** Sections are core cards, the table a core grid, the toggles core `go-segments`; the
  card view and the chips need a few rules of their own in `style.css` (cards grid, chip colours), as classic had them
  inline.
