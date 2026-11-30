# neo: amd/suppliers port, analysis and card split (2026-11-30)

The owner decided on 2026-11-30 to port amd/iot, amd/suppliers and amd/equipment after the sf batch (ntfy,
openvpn, wireguard, mcp, chat). This page holds the suppliers analysis; the work is in the board cards under
"Cards". The models are `docs/neo-portcall-port.md` and `docs/neo-crew-port.md`. Module code goes to the amd-mono
branch `neo` (`~/Projects/groupoffice26-neo-amd`); core neo pieces go to `neo-ui` in this repository.

Sources read:

- `amd/suppliers/views/extjs3`: 17 files, 2,376 lines (biggest: `SupplierDetail.js` 914, `MainPanel.js` 338,
  `SupplierDialog.js` 206, `SupplierGrid.js` 162), `Module.js` (2 entities, filters, a link window)
- `suppliers/Module.php` (`getDependencies()`, rights), `model/Supplier.php` (filters, mappings, `merge()`),
  `controller/Supplier.php`, `suppliers/CLAUDE.md`, `docs/merge.md`
- the views of other amd modules that use suppliers (invoices, catalog, tanks; amdmaps and submarinecable only
  use the word)
- invoices `views/extjs3/Renderers.js` (`paymentStatusRowClass()`, `paymentStatusKey()`, `money`)
- GO.neo: `NavGrid.mjs`, `list/TextList.mjs` (drop targets), `component/dragDrop.mjs`, `grid/GridPanel.mjs`
  (grouping header), `detail/Panel.mjs`, `filter/FilterPanel.mjs`, `links/routeLink.mjs`, `Format.mjs`
  (`avatarHtml()`), `form/ImageField.mjs`, `form/LanguageCombo.mjs`; community/addressbook neo
  (`AddressBookMain.mjs`: merge, drag rows onto the west list, A-Z index rows) and tasks neo (merge)

A Codex review (gpt-6.2-astra) checked this page against the sources; its 13 findings are worked in. Nothing was run in a browser. Points marked "unverified" are for a card to prove first.

## 1. Inventory by behaviour

| # | Area | Behaviour (ExtJS source) | GO.neo | Class |
|---|---|---|---|---|
| 1 | Registration | `go.Modules.register('amd','suppliers')`; entities `AmdSuppliersSupplier` (relations book, contact, creator, modifier; filters text, name, registrationNumber, vatNo, debtorNumber, vatReverseCharge) and `AmdSuppliersSupplierBook`; a link window for the supplier (`linkWindow` = SupplierDialog, `linkDetail` = SupplierDetail, icon `ic-person` blue). No settings panels, no portlets (`Module.js`) | `ModuleRegistry.register({package:'amd', name:'suppliers', capability:'go:amd:suppliers', mainView, routes, linkTypes, linkWindows, detailViews})`; `linkTypes` offers Supplier in "Has links to…", and the `linkWindows` open callback calls `addLinkOnSave(entity, entityId)` so a supplier made from another record's Add link is linked to it (classic `detail/AddButton.js` 168-199) | port |
| 2 | Routes | `#suppliers`; the supplier hash from `getRouterPath()` (`#amdsupplierssupplier/<id>`), reached from invoices, catalog and tanks; a row click routes there (`MainPanel.js` 260) | `mainView.route(path)` + registry `routes` for `AmdSuppliersSupplier` | port |
| 3 | Layout | Responsive at 1000 px. West panel (700 px, its own responsive layout) holds the supplier list and a side panel (300 px: Books nav, Filters). Center: the detail with a narrow-only Back. Narrow: the list first; ☰ opens the side panel, → on the books returns to the list, a book row click (not its check) returns to the list (`MainPanel.js` 1-60, 120-190) | `modules/ModulePanel.mjs` subclass: west = books + filters, center = list, east = detail (the classic "list inside the west panel" is ModulePanel's center) | port |
| 4 | Books nav | `SupplierBookGrid` (`go.NavGrid` over `AmdSuppliersSupplierBook`, sorted by name, search, Show more). Checks filter the list (`bookId`) and are saved on the user (`User.amdSuppliersSettings.lastSupplierBookIds`, written only when changed) and restored before the first load. Add (only with right `mayChangeBooks`) opens the book dialog. Row ⋮ Edit (manage on the book), Delete (manage and `mayChangeBooks`, confirm) (`SupplierBookGrid.js`, `MainPanel.js` 63-75, 113-190, 300-312) | `NavGrid` with `rowMenu`, `buttons`, `setCheckedIds(ids, true)`, `autoLoad: false`; `User/set` as portcall's `lastAssetIds` (skill trap: serialize saves) | port |
| 5 | Drag to book | Rows of the supplier list (multi-select) dragged onto a book row move the suppliers there: one `AmdSuppliersSupplier/set` update with `bookId` (`MainPanel.js` 145-165). No permission pre-check in classic; the server checks write on both books | core `enableDragDrop()` with `drag: '.neo-grid-row'` on the grid and `drop: '.neo-list-item'` on the NavGrid's list, as addressbook `AddressBookMain.mjs` 1348-1383 (grid `useInternalId: false`, skill trap); refused books via TextList `noDrop` (below write) | port (unverified: a drop target inside a `NavGrid`) |
| 6 | Book dialog | `SupplierBookDialog`: name (required) + Share panel, `titleField: name` (`SupplierBookDialog.js`) | `form/Dialog.mjs` with `addSharePanel()` | port |
| 7 | Supplier list | `SupplierGrid`: avatar (the photo, else a `business` icon: classic passes the icon, so no initials) + name, book, registration number, default customer number (`debtorNumber`), VAT number; hidden id, created / modified at / by. Sorted by name, sort state saved (`stateId: supplier-grid`). A-Z index rows: where the first (de-accented, upper case) letter of the name changes, the row gets `go-addressbook-index-row` (`getRowClass`), which draws a divider line, no visible letter (addressbook `style.scss` 12). Empty text with `description` icon, total display (`SupplierGrid.js`) | `GridPanel` + `JmapStore` + Model; the A-Z divider as a row class (core card R) with addressbook's `indexChar()` rule (addressbook neo prints a letter instead: not classic suppliers); avatar: the photo blob through addressbook's `downloadUrl()` pattern (`util.mjs` 114), else the icon | port |
| 8 | List toolbar | ☰ (narrow), search (`text`, `name`, `modified`, `created`), Add (primary, disabled until a checked book with create permission is found: `checkCreateSupplierBook()` with no request counter; the dialog gets that `bookId`), ⋮ Export xlsx of exactly the current filter / sort (`exportSuppliers()`). Double click and Enter edit only with write on the row (`MainPanel.js` 195-340). Delete: the classic grid inherits multi-select Delete and the Delete key (`GridTrait.js` `enableDelete: true`) with a confirm; the server refuses a supplier still used by purchasing documents with "…Merge it into another supplier instead of deleting it." (`Supplier.php` 251) | `ListToolbar` (`startItems`, `endItems`, `moreItems`), `SearchButton` + `searchFilter()`, `exportMenuItem(…, formats: ['xlsx'])`, `grid.openDialog({values})` | port |
| 9 | Search filters | Classic tbsearch parses the query with the entity's filter list (`Module.js`: text, name, registrationNumber, vatNo, debtorNumber, vatReverseCharge; `SearchButton.js` 320, `Filters.js` 68), so `vatNo:` etc. work although the toolbar's `filters` array lists only four; `created:` / `modified:` are skipped (not entity filters, no request error). Server: `Supplier::defineFilters()` + core `createdAt` / `modifiedAt` (`Entity.php` 907, 922). `Module.js`'s `vatReverseCharge` filter is titled "Name" (classic bug) | keep every entity filter in the search; `modifiedAt` / `createdAt` searches are new in neo (say so); title "Reverse charge VAT" | port |
| 10 | Filter panel | West "Filters" with Add (`filteraddbutton`), saved filters (`filtergrid`) and input fields (`variablefilterpanel`) over `AmdSuppliersSupplier` (`MainPanel.js` 82-112) | `filter/FilterPanel.mjs` with the filter definitions of row 1 | port |
| 11 | Merge | Multi-select toolbar: Merge (`merge_type`; fewer than 2 selected → error). `SupplierMergeDialog`: pick the supplier that stays (name · book · registration number), an explanation and "This cannot be undone", Merge → `AmdSuppliersSupplier/merge` with the kept id first, then route to the kept supplier; masked while it runs, error dialog on failure (`MainPanel.js` 205-220, `SupplierMergeDialog.js`; server rules `docs/merge.md`). Classic's store merge drops the absorbed rows itself; neo must clear the selection and reload (addressbook `AddressBookMain.mjs` 1560) | `MultiSelectToolbar` item, a `GO.Window` with a `SelectField` (addressbook / tasks neo call `<Entity>/merge` the same way) | port |
| 12 | Supplier dialog | `SupplierDialog` (800×1000, not modal, Apply + Save): contact (addressbook `ContactCombo`, organizations only, its default `permissionLevel: write` (`ContactCombo.js` 33), no new; a pick fills the name), name (required), book (`SupplierBookCombo`, books with write, required; `valuenotfound` empties the value, e.g. a preset book the user cannot write), language (`LanguageCombo`), photo (`ImageField`, beside the fields), default customer number, AI note, registration number, reverse charge VAT, VAT number (`SupplierDialog.js` 100-206) | `form/Dialog.mjs` (core Apply), `ComboBox` over `Contact` with `jmapFilter: {isOrganization: true, permissionLevel: 30}` (write), `ComboBox` over the books (core keeps an unresolved id on purpose, `ComboBox.mjs` 410: empty it explicitly), `LanguageCombo`, `ImageField` in an `hbox` (skill trap: it is an avatar crop) | port |
| 13 | Bank accounts | Tab "Bank": `FormGroup` `bankAccounts` (bank name, IBAN required; BIC; Active; Main account), "Add bank account" (`SupplierBankAccountField.js`) | `form/FormGroup.mjs` of `FormContainer` rows (skill traps: row ids `null` on new rows, keep other keys) | port |
| 14 | Customer numbers | Tab only with amd/catalog available: `FormGroup` `customerNumbers` (business combo over `AmdCatalogBusiness`, customer number, both required) (`SupplierCustomerNumberField.js`) | `FormGroup` + `ComboBox` over `AmdCatalogBusiness`, guarded by `client.hasCapability('go:amd:catalog')` | port |
| 15 | Cost-code matrices | Tab only with amd/invoices at manage: a hint text and an in-memory grid of `costCodeMatrices` (trigger keyword, name, active Yes/No, number of mappings), Add / Delete (selected row) / double click edit. Each matrix in `SupplierCostCodeMatrixDialog` (`GO.Window`, Ok): active, name, trigger keyword (required, comma separated), a `FormGroup` of rules (text in item, cost code). The cost code combo lists `AmdInvoiceItemCostCode` (`code - name`) and stores the plain code. The grid's rows go into the save payload (`onBeforeSubmit`) (`SupplierCostCodeMatrix*.js`, `SupplierInvoiceCostCodeCombo.js`) | grid as a form value (`FormContainer` field, memory store, dialog per row: amd/dms `DocumentRiskHazardGrid` pattern), `GO.Window` with `FormGroup` rows, a combo over `AmdInvoiceItemCostCode` keyed by `code`: core `ComboBox` resolves an unloaded value with `Entity/get([value])` (`ComboBox.mjs` 350-411), i.e. by id, and a numeric code would resolve to another record: preload the code list or resolve by code, and check a saved matrix round trip; guard `ModuleRegistry.isAvailable('amd', 'invoices', 'mayManage')` | port |
| 16 | Detail header | Avatar (photo, else the `business` icon; a click opens the photo in a new tab) and the name (`SupplierDetail.js` 18-60) | core `detail/Panel` `createBody()`; the inline photo URL as addressbook `ContactDetail.mjs` 337 (`downloadUrl()` of its `util.mjs`) | port |
| 17 | Detail properties | Supplier book, contact (link `#contact/<id>`), language (name from the language list), registration number, VAT number, reverse charge Yes / No, default customer number, AI note (`nl2br`); empty ones hidden (`SupplierDetail.js` 62-125) | `detail/PropertyList.mjs` with `s6 pad` cells; contact via `entityLink('Contact', id, name)` | port |
| 18 | Detail bank accounts | Table name / IBAN / BIC / Active / Main, card hidden without accounts (`SupplierDetail.js` 128-165) | `detail/Card` with an HTML table (`display-panel`) | port |
| 19 | Detail customer numbers | With catalog only: business name (read with `AmdCatalogBusiness/get`, `-` when unreadable) and number; hidden without rows (`SupplierDetail.js` 168-230) | `detail/Card`, names read per load with a generation counter (diary `EventGrid` trap) | port |
| 20 | Detail payments | With amd/invoices only: headline "All invoices paid" (`check_circle`) or "{count} invoices open · sum" (`warning`), the sum signed by the invoice total (credit notes count against it); a grid of open invoices (`supplierId` + `open: true`: internal in number as link, number, issue date, total, open); row click → invoice. The headline is recomputed on every `datachanged` over the rows loaded so far, so with a second page it undercounts (`SupplierDetail.js` 233-330, 365) | `detail/Card` + `GridPanel` over `AmdInvoice`; load every open invoice so the headline is the whole open balance (fixes the paging undercount; say so), recompute on store changes; money: core `formatNumber(value, 2)` (`Format.mjs` 36), keeping classic's `∞` case; row → `entityLink('AmdInvoice')` (classic tab until invoices has neo routes) | port |
| 21 | Detail invoices | With invoices only: every invoice of the supplier grouped by year (remote group, `YEAR(issueDate)` sort), newest year first, **groups start collapsed, the first one opened after the load**, group header "year: Total: sum"; columns internal in number (link), number, status, category, issue date, total. Rows **tinted by payment state** with invoices' `paymentStatusRowClass(paymentStatus, statusId)` (colours and status lists are invoices settings). Row action "Pair with bank transaction" (`playlist_add_check`, hidden when paid or below write) opens invoices' `BankPaymentSelectorDialog` and calls `amd/invoices/Payment/pairWithInvoice` (`SupplierDetail.js` 331-560, 760-830) | `GridPanel` `groupBy` + `groupSummary` (core has group headers and subtotal lines, **no collapsing**: core card G); row tint: **no row class config** in core (core card R); the tint rules belong to invoices (card 8 adds them to invoices `views/neo`); the pair action needs invoices' payment picker, which has no neo UI | port + core + **gap** (pair action, open point) |
| 22 | Detail purchase offers / orders | With amd/catalog only: purchase offers (number link, status, reference, date, total + currency, accepted ✓) and purchase orders (number link, status, date, total + currency) of the supplier, newest first; row click → the offer / order (`SupplierDetail.js` 562-735) | two `detail/Card`s with a `GridPanel` each; rows → `entityLink()` (classic tab until catalog has neo routes) | port |
| 23 | Detail toolbar | Edit (write), add link (`go.detail.addButton`), ⋮ Print, Delete (writeAndDelete, confirm); links and history cards (`SupplierDetail.js` 736-914) | core `detail/Panel` (edit, add link, ⋮ print / delete, `LinkCards`, `HistoryPanel`); `onEdit()` opens the dialog | port |
| 24 | Combos for other modules | `SupplierCombo` (suppliers with write, `name`, contact, VAT fields; xtype `amdsupplierssuppliercombo`), `SupplierChips` (`supplierIds`), `SupplierBookCombo`; `SupplierDialog` as a combo's `createDialog` (catalog `RequisitionSplitterDialog.js` 24-30) | `view/fields.mjs` factories `supplierCombo()`, `supplierChips()`, `supplierBookCombo()` and the dialog class for invoices and catalog when they are ported | port |

The module has no custom fields (`Supplier` has no `CustomFieldsTrait`), no comments and no files card in classic:
the neo detail does not add them either.

## 2. Dependencies

`getDependencies()` lists only community/addressbook. The views also use amd/catalog and amd/invoices, guarded by
`go.Modules.isAvailable()`.

| Module | What suppliers' views use | In neo | Must be ported first? |
|---|---|---|---|
| community/addressbook | `ContactCombo` (organizations), `#contact/<id>` | neo UI exists | No: core `ComboBox` over `Contact`, `entityLink()` |
| amd/catalog (undeclared, guarded) | `AmdCatalogBusiness` combo and names; purchase offer / order grids and their hashes | no neo UI | No: entity reads over JMAP, rows open classic through `entityLink()` (a new tab) until catalog has routes; guard `client.hasCapability('go:amd:catalog')` |
| amd/invoices (undeclared, guarded) | `AmdInvoiceItemCostCode` combo; `AmdInvoice` grids; `renderers.money`, `utils.paymentStatusRowClass()` (reads invoices settings); `BankPaymentSelectorDialog` + `Payment/pairWithInvoice` | no neo UI | Partly: the tint and money helpers go to invoices `views/neo` first (card 8, small, no registration); the payment picker waits for the invoices port (row 21, card 10); guard: invoices capability, cost codes at module manage |

Classic checks `go.Modules.isAvailable()`; in neo `client.hasCapability('go:amd:<module>')` means "may read the
module" (skill trap), which is what these guards need. A manage guard (row 15) is `ModuleRegistry.isAvailable('amd', 'invoices', 'mayManage')` (`ModuleRegistry.mjs` 187).

**Other modules that use suppliers** (their neo screens should use the suppliers neo pieces once they exist):

| Module | Use | In neo |
|---|---|---|
| amd/invoices | `SupplierCombo` in the invoice, item, payment account and link-payment dialogs, a supplier filter combo, supplier links in the invoice, invoice item and payment details (`InvoiceDetail.js` 134, `InvoiceItemDetail.js` 43, `PaymentDetail.js` 270), plain names in the transfer list detail, `AmdSuppliersSupplier/get` in the trust check | not ported: later imports `view/fields.mjs` (row 24); links switch through registry `routes` by themselves |
| amd/catalog | `SupplierCombo` in 7 dialogs (the requisition splitter with `SupplierDialog` as `createDialog`), `SupplierChips` (manufacturer), supplier links in the delivery note, quotation and offer / order details, a filter combo | not ported: as invoices |
| amd/tanks | its own read-level supplier lookup in `TotalsDialog` (BDN, `TotalsDialog.js` 401; not suppliers' write-filtered combo: keep it so), the plain name in `TotalsDetail` | not ported |
| amd/amdmaps, amd/submarinecable | only a text field named "suppliers" | — |

**Data rule.** The upstream schema of suppliers stays as it is; edits go only through the existing JMAP API, the
calls the classic client makes (`AmdSuppliersSupplier/set`, `/merge`, `AmdSuppliersSupplierBook/set`,
`User/set` of `amdSuppliersSettings`). Nothing found needs a `neo_*` table: the checked books are already a user
setting, the list's sort is core grid state.

## 3. Generic pieces that belong in neo core

| Piece | Today | Core card |
|---|---|---|
| Collapsible group headers in `GO.grid.GridPanel` (row 21: start collapsed, open one group, a click on the header toggles) | `GridPanel.mjs` header: "Not supported: collapsing groups" | **G**: `neo-ui: GridPanel collapsible groups` |
| A row class per record in `GO.grid.GridPanel` (row 21; classic `viewConfig.getRowClass`) | skill trap: modules wrap `getRowClass` on every body of `grid.view.bodies`, the pinned ⋮ body included (amd/portcall crew change list does it) | **R**: `neo-ui: GridPanel rowCls config` (portcall may switch to it later; not part of this card) |

Not core: the A-Z rule (addressbook keeps `indexChar()` in its module; suppliers needs the same three lines, a copy
is cheaper than a core API for two users; move it to core when a third module needs it), dragging rows onto a west
list (core `enableDragDrop()` already covers it).

## 4. Cards

Every card stays at M or below; each card's browser check compares with `?webclient=classic`, as a non-admin
user with suppliers (write on one book, no `mayChangeBooks`) and once as admin.

**Core** (project groupoffice26-neo, base `neo-ui`):

| Card | Size | Scope | After |
|---|---|---|---|
| G. `neo-ui: GridPanel collapsible groups` | S | `GridPanel` `collapsibleGroups` (a header click or Enter toggles), `startCollapsed`, a method to open a group (`expandGroup(value)`); collapsed groups keep their header and subtotal; state survives a store reload of the same groups. Mocha tests; the dev demo shows it | — |
| R. `neo-ui: GridPanel rowCls config` | S | `rowCls: record => String\|String[]` applied to the row in every body (locked, center, the pinned ⋮ body of `rowMenuColumn()`), re-evaluated on record change. Mocha tests | — |

**amd** (project `~/Projects/groupoffice26-neo-amd`, base `neo`):

| # | Card | Size | Rows | After |
|---|---|---|---|---|
| 1 | `amd/suppliers: neo skeleton and books` | M | 1-4, 6, 24: registration (`linkTypes` too), routes, `ModulePanel` with west Books `NavGrid` (saved `lastSupplierBookIds`, Add with `mayChangeBooks`, row ⋮ Edit / Delete with their rules), book dialog with share panel, empty center and east slots, narrow buttons, `view/fields.mjs` (supplier / chips / book combos), `views/neo/PORTING.md` from section 1 | — |
| 2 | `amd/suppliers: neo supplier list` | M | 7-10: list with avatar and A-Z divider rows (core R), toolbar (search keeping every entity filter, row 9; Add gate with a request counter; ⋮ Export xlsx), west filter panel. Add / edit are wired by card 3 | 1, R |
| 3 | `amd/suppliers: neo supplier dialog` | M | 12-14: fields (contact with write + organizations, pick fills the name; book combo empties an unwritable preset), language, photo, Apply, Bank tab, Customer numbers tab (catalog guard); wires the list's Add / double click / Enter and the link window (`addLinkOnSave`) | 2 |
| 4 | `amd/suppliers: neo cost-code matrices tab` | M | 15: grid as form value, matrix dialog with the rules `FormGroup`, cost code combo keyed by code (saved-matrix round trip), guard invoices `mayManage` | 3 |
| 5 | `amd/suppliers: neo supplier detail` | M | 16-19, 23: header, properties, bank accounts, customer numbers (catalog guard), Edit / add link / ⋮ Print / Delete, links, history; registry `detailViews` for the link window | 3 |
| 6 | `amd/suppliers: neo list merge, delete and drag to book` | M | 5, 8 (Delete), 11: multi-select Merge + merge dialog (kept supplier opens, absorbed rows gone, selection cleared), multi-select Delete / Delete key with the server's "merge instead" refusal shown, drag rows onto a book | 2, 5 |
| 7 | `amd/suppliers: neo detail purchase offers and orders` | S | 22 (catalog guard) | 5 |
| 8 | `amd/invoices: neo payment status helpers` | S | 21 (support): `invoices/views/neo/paymentStatus.mjs` with `paymentStatusKey()` and the row colours from the invoices settings, ported from `Renderers.js` with the same rules (no `Index.mjs`, no registration); mocha tests of the key rules | — |
| 9 | `amd/suppliers: neo detail payments and invoices` | M | 20, 21 without the pair action: headline over all open invoices, open invoices list, invoices grouped by year (first year open), tint, rows → invoice (classic tab) | G, R, 5, 8 |
| 10 | `amd/suppliers: neo pair invoice with bank transaction` | S | 21 pair action: picker hints (open amount, due date), the action click does not open the invoice, refresh invoice and payment after success. Waits for a neo payment picker of amd/invoices (none planned yet): backlog | 9 |

Board card ids: section 7.

## 5. Open points for the owner and the coordinator

- **Pair with bank transaction** (row 21): needs invoices' `BankPaymentSelectorDialog`, which has no neo UI. Card 9
  leaves it out and the row opens the invoice in classic, where the action exists. Card 10 holds the action
  until amd/invoices has a neo payment picker.
- **Purchase offers / orders and invoice rows** open the classic client in a new tab until catalog and invoices
  have neo routes (`entityLink()` does this by itself).
- **Search `modified` / `created`** (row 9): mapped to the core `modifiedAt` / `createdAt` filters in neo; classic
  keeps failing on them. A classic fix (`Module.js` tbsearch names, the "Name" title of `vatReverseCharge`) would
  be a 26.0.x card; not created.

## 6. Additions for go:neo-port

These go into the skill (`~/Projects/go-skills/skills/neo-port/SKILL.md`); this task works only in its worktree.

- **Mapping row:** classic `go.NavGrid` with an `Ext.dd.DropTarget` on its rows (drag list rows onto a west
  entry, suppliers / addressbook) → core `enableDragDrop()` with `drag: '.neo-grid-row'` on the grid and
  `drop: '.neo-list-item'` on the NavGrid's list, `noDrop` for refused entries (addressbook neo).
- **Mapping row:** `go.grid.GroupingView` with `startCollapsed` → core `GridPanel` `groupBy` + core card G.
- **Inventory:** a detail card that shows another module's entities with that module's renderers (suppliers →
  invoices `paymentStatusRowClass`, `money`) needs those helpers in the other module's `views/neo` before the card;
  they are that module's rules, not a copy in the porting module.

## 7. Board cards

Created 2026-11-30, all `--no-auto` (the coordinator starts them); `--after` follows the tables in section 4.
Core: G `20261130-024354-neo-ui-gridpanel-collapsible-groups`, R `20261130-024354-neo-ui-gridpanel-rowcls-config`.

amd: 1 `20261130-024355-amd-suppliers-neo-skeleton-and-books`, 2 `20261130-024355-amd-suppliers-neo-supplier-list`, 3 `20261130-024355-amd-suppliers-neo-supplier-dialog`, 4 `20261130-024356-amd-suppliers-neo-cost-code-matrices-tab`, 5 `20261130-024356-amd-suppliers-neo-supplier-detail`, 6 `20261130-024356-amd-suppliers-neo-list-merge-delete-and`, 7 `20261130-024356-amd-suppliers-neo-detail-purchase-offers`, 8 `20261130-024356-amd-invoices-neo-payment-status-helpers`, 9 `20261130-024357-amd-suppliers-neo-detail-payments-and-in`, 10 `20261130-024357-amd-suppliers-neo-pair-invoice-with-bank`.
