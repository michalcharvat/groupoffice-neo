# neo: amd/equipment port, analysis and card split (2026-11-30)

The owner decided on 2026-11-30 to port amd/iot, amd/suppliers and amd/equipment after the sf batch (ntfy, openvpn,
wireguard, mcp, chat). This page holds the analysis for amd/equipment. The work itself is in the board cards listed in
section 7 (created with `--no-auto`). The model is `docs/neo-portcall-port.md`. Module code goes to the amd-mono branch `neo`
(`~/Projects/groupoffice26-neo-amd`), and core neo pieces go to `neo-ui` in this repository.

Sources read:

- `amd/equipment/views/extjs3`: 19 files, 2,354 lines (biggest: `MainPanel.js` 414, `GroupTree.js` 292,
  `ItemDetail.js` 249, `ItemGrid.js` 204), `Module.js` (3 entities, the item's filters and its link window),
  `scripts.txt`. `GroupGrid.js` (a `go.NavGrid` of groups) is not in `scripts.txt` and is never loaded. It is dead
  code, and the port drops it.
- `equipment/Module.php` (`getDependencies()`, the `mayChangeGroups` right), `model/Item.php`, `model/Group.php`,
  `model/Manufacturer.php` (filters, permissions), `controller/*.php`, `install/install.sql`
- classic core: `toolbar/SearchButton.js`, `grid/GridTrait.js`, `detail/Panel.js`, `detail/AddButton.js`
- the other amd modules that use equipment: amd/links (views) and amd/sync (backend), see section 2
- GO.neo: `tree/TreePanel.mjs`, `tree/EntityLoader.mjs`, `grid/EntityList.mjs`, `grid/ListToolbar.mjs`,
  `component/dragDrop.mjs`, `systemsettings/LookupSettingsDialog.mjs` / `LookupSettingsPanel.mjs`, `form/ComboBox.mjs`
  (`createDialog`, `queryArgs`), `form/Dialog.mjs` (`addLinkOnSave()`), `form/BoolCheckBox.mjs`, `form/SelectCountry.mjs`,
  `filter/filterTypes.mjs`, `detail/Panel.mjs`, `import/importFile.mjs`, `ModuleRegistry.mjs` (`userRights()`,
  `linkTypes`), `State.mjs`. Also the neo ports that already solved the same problems: amd/dms (rows dragged onto a
  folder tree), amd/formbuilder and amd/dms (folder tree reload on pushes), amd/links (`LinkCombo.mjs`, `linkFilter()`)

A Codex review (gpt-6.2-astra) checked this page against the sources, and its 15 findings are worked in. Nothing was
run in a browser. A point marked "unverified" is for a card to prove first.

## 1. Inventory by behaviour

| # | Area | Behaviour (ExtJS source) | GO.neo | Class |
|---|---|---|---|---|
| 1 | Registration | `go.Modules.register('amd','equipment')`, entities `AmdEquipmentItem` (relations group, manufacturer, link, creator, modifier; 8 filters; link window + link detail, icon `entity ic-apps`), `AmdEquipmentGroup`, `AmdEquipmentManufacturer` (each with only the `text` filter). No settings panels (`Module.js`) | `ModuleRegistry.register({package:'amd', name:'equipment', capability:'go:amd:equipment', mainView, routes, linkWindows, linkTypes: {AmdEquipmentItem: {…, icon: 'apps'}}, detailViews})` | port |
| 2 | Routes | `#equipment` and the item's entity hash from `getRouterPath()` (`#amdequipmentitem/<id>`): the grid's `navigate` opens the detail. Groups and manufacturers have no routes (`redirectOnSave: false`) | `mainView.route(path)` + registry `routes` for `AmdEquipmentItem` (as crew's `DETAIL_ENTITIES`), registered together with the detail (card 5) | port |
| 3 | Layout and narrow mode | Responsive at 1000 px. A west panel (700 px, narrow 400 px, splitter, `stateId 'amd-equipment-west'`) holds the item grid and a side panel (300 px). The side panel has the group tree above the filter panel. The detail fills the center. Narrow mode: ☰ on the grid opens the side panel. A group pick and → on the tree go back to the grid. ← on the detail shows the list **and** sets the hash to `#equipment` (`MainPanel.js` 1-90, 211) | `ModulePanel` subclass: west = group tree + `FilterPanel`, center = `EntityList`, east = the item detail. Core's back button only switches panels: the module also replaces the route with `#equipment`. Test the phone and medium (drawer) widths | port |
| 4 | Group tree | `GroupTree` + `GroupTreeLoader` (`go.tree.EntityLoader` over `AmdEquipmentGroup`, sorted by name, folder icon; limit 1000 on the root level only). A group without subgroups is a leaf, and `groups` holds the child ids. Root hidden. With no saved state the first group is selected on load. Selection and expansion are saved (amd/libs `TreeStateTrait`, `stateId 'amd-equipment-group-tree'`, with one migration of the older state format). A selection sets the list filter `parentId: <group>`, which gives the items of the group **and its subgroups** (`Item::defineFilters()` → `Group::getSubstreeCriteria()`), and reloads the list. Live updates: a move reloads the old and new parent, and a rename patches the node (`applyEntityChanges`). Row ⋮: Edit (manage on the group), Delete (manage on the group + `mayChangeGroups`, confirm, errors from `notDestroyed`). Header +: a new group under the selected one (`mayChangeGroups`) (`GroupTree.js`, `GroupTreeLoader.js`, `MainPanel.js` 100-300) | `GO.tree.TreePanel` with `entityLoader({entity:'AmdEquipmentGroup', filter: parent => ({parentId: parent?.data.id ?? null, …extra}), sort: name, limit: 1000, node: d => d.groups.length ? {} : {children: []}})`, `defaultIcon: 'folder'`, `stateId` (saved expansion + selection, `ignoreDetail` restore), `nodeMenu` + `showMenu()`, `ConfirmDialog`. Live updates: core card **R** (subscription to pushes). The host (card 4) reloads the list on a group push, because a moved subgroup changes the subtree's items without any item push. It also re-checks Add and clears the scope when the selected group is gone | port + core |
| 5 | Item list | `ItemGrid`: columns group, manufacturer, link (code), name (auto expand), internal name, country of origin (the raw code), dangerous goods (a check icon), 230V (hidden), customs tariff number, HS code, price (`<user currency> 1.234,56`), purchase date (date only), modified at; hidden: id, created at, created by, modified by. Default sort `name` DESC. Saved column state (`amd-equipment-item-grid`). Total shown. Empty text with the `description` icon (`ItemGrid.js`) | `EntityList` (`GridPanel` + `JmapStore` + Model, `stateId`, `autoExpandColumn: 'name'`, `emptyIcon: 'description'`). Check columns `readOnly: true` (`check_box` / `check_box_outline_blank`). Names of the related entities are read after each load (diary `EventGrid` pattern) | port |
| 6 | Grid actions inherited from classic `go.grid.GridPanel` | Delete key and Ctrl+Backspace delete the selection (confirm), Ctrl+A selects all (an explicit check in neo: core has select all, the grid key handler does not bind Ctrl+A), and the multi-select toolbar has clear, count and delete (`GridTrait.js` 117-307). No batch edit | `EntityList` multi-select toolbar, `entityActions` delete; `batchEdit: false` for parity | port |
| 7 | List toolbar | tbsearch: the classic search reads its suggestions and its `name:value` syntax from the **entity's registered filters** (`SearchButton.js` 281, `go.util.Filters`), and skips unknown names. The `filters` list in the tbar is never read. So the item search offers `text`, group, link, manufacturer, name, internal name, purchase date and notes. `modified` / `created` are not registered and are skipped. Add (primary): disabled until a group is selected, then enabled only with create permission on that group. It opens the item dialog with `groupId` (`MainPanel.js` 240-300). ⋮ Settings (module manage or `mayChangeGroups`), Import (`.csv, .xlsx`, no values), Export with separate file icons for Microsoft Excel and CSV, built from the store's full filter and sort (column chooser, background job) (`MainPanel.js` 300-370) | `ListToolbar` `searchFilters` = the `Module.js` definitions (group and manufacturer as `entity`, link through `linkFilter()`, the text and date ones). `EntityList` `addDenied: 'disable'` + `addFor('AmdEquipmentGroup', [groupId])` + `addValues: {groupId}`. `moreItems` with Settings. Core `ImportFileDialog` (`.csv,.xlsx`). `exportFormats: ['xlsx', 'csv']`: core draws `table_view` for both formats, while classic had two file icons. That difference is for core, not the port | port |
| 8 | Edit from the list | Double click and Enter open the item dialog only with write on the row (`MainPanel.js` 380-414) | `entityActions` with `dialog`; core checks `permissionLevel` | port |
| 9 | Drag to group | **Not working in classic**: the tree is a drop target (`enableDrop`, `ddGroup 'gridToTreeGroup'`, `MainPanel.js` 114), but the item grid never enables dragging. The intended behaviour, from the handler (`MainPanel.js` 120-200): grid rows dropped onto a group node; refused on a group without write; confirm "Are you sure you want to move the item(s)?"; `AmdEquipmentItem/set` `groupId`; `notUpdated` alerts "Failed to add item to the group". The handler has bugs (the removal flag is overwritten per row, and rows are removed before the server answers) | new in neo, after the amd/dms pattern (`DmsMain.enableDocumentDragDrop()`): core `enableDragDrop()` on the grid, the tree with `dropOn` + the same `dragGroup` fires `drop`, the row id comes from `dragSource`. The whole selection moves when the dragged row is part of it. Write check, `ConfirmDialog`, set, partial failures reported, list reload after the answer. Whether it is wanted: open point 4 | build |
| 10 | Filter panel | The panel under the tree, titled Filters: `filteraddbutton`, `filtergrid`, `variablefilterpanel` for `AmdEquipmentItem`, with the `Module.js` filters: `text`, group (`GroupCombo`, multiple), link (links `LinkCombo`, multiple), manufacturer (`ManufacturerCombo`, write filter, multiple), name, internal name, purchase date (date), notes | core `FilterPanel` + `filterTypes`. Link: amd/links `linkFilter()` (written for this port). Group: the core `entity` type drops `queryArgs` and shows bare names sorted by `name`, and without `viewType: 'combo'` `Group/query` lists only top-level groups (`controller/Group.php` 38-39). So the group filter needs a picker hook in the core entity filter type (the module's `groupCombo()`, a scalar in the saved filter dialog, an id array in the variable filter), or `queryArgs` and a label function there: core card **F**. Manufacturer: core `entity` with `jmapFilter {permissionLevel: 30}`, which both filter editors already pass (`filterTypes.mjs` 383-387, 477-487): no core change | port + core |
| 11 | Item dialog | One fieldset: group (`GroupCombo`, required), link (links `LinkComboReset`, optional), country of origin (`selectcountry`), manufacturer (`ManufacturerComboReset`: write filter, `allowNew`, so "Create new: <typed>" makes a manufacturer), name (required), internal name, purchase date, dangerous goods, customs tariff number, UN number, HS code, price (`gonumberfield`), serial number, product number, MAC address, 230V device, notes (textarea). 800 × 800, not modal, maximizable, collapsible, `stateId`. The country label uses the crew translation (`t(…, 'crew')`), though equipment has its own `Country Of Origin` key (`ItemDialog.js`) | `GO.form.Dialog` (`entityName: 'AmdEquipmentItem'`), the module `groupCombo()`, links `linkComboReset()`, core `SelectCountry`. Manufacturer: a `ComboBox` (`jmapFilter {permissionLevel: 30}`) with `createDialog` → `ManufacturerDialog` and `mayCreate` = module write (it defaults to true), the core "+" instead of `allowNew`, as crew's crew change combo. Core `DateField`, `GO.form.BoolCheckBox` for the two flags (boolean values), `NumberField` (2 decimals, `maxValue` not 100), text area | port |
| 12 | Group combo | `GroupCombo`: groups with write, shown with the full path "AMD › Bridge › Radios". It sends `viewType: 'combo'`, so the server lists every level. The path is built in the client by walking `parentId` up, and an ancestor the user may not read shows as `…`. Sorted in tree order (`sort: path`, server `Group::sort()`). A typed bare name that matches one group keeps it on blur (`findRecord` fallback). Also the parent field of the group dialog, with `ignoredGroup: <own id>` (`GroupCombo.js`, `GroupDialog.js`) | module `ComboBox` subclass with `queryArgs: {viewType: 'combo'}`, `jmapFilter {permissionLevel: 30}`, the path labels resolved after each load (ids as strings, one input update per label: the portcall traps in go:neo-port), `setJmapFilter({ignoredGroup})` | port |
| 13 | Group dialog | Name (required), parent (`GroupCombo`, optional, without the group itself), share panel. 800 × 800 (`GroupDialog.js`). The server checks the parent: write on the new parent (`Group.php` 405-413), no cycle (416-423) | `GO.form.Dialog` + `addSharePanel()` | port |
| 14 | Item detail | A collapsible card "Equipment": group (always shown, `-` without a group), country (name from `t("countries")`), manufacturer, link code, name, internal name, purchase date, dangerous goods, customs tariff number, UN number, HS code, price (currency), serial number, product number, MAC address, 230V ("Yes" only: a false value hides the row). Empty values are hidden. **Notes are not shown** in classic. Toolbar: Edit (opens the dialog without a client check), add linked item (`go.detail.addButton`), link browser, ⋮ Print, Clone (a new dialog with the record's values minus id, audit fields, `filesFolderId` and relations), Delete (confirm, `notDestroyed` errors). Links, files, history. Without community/history, classic History falls back to created / modified information (`ItemDetail.js`, core `detail/Panel.js` 307-317) | core `detail/Panel` (`entityName`, `PropertyList` with the classic `s6 pad` cells, `createMoreMenu()` with Clone; core Edit, add link, link browser, Print, Delete, `LinkCards`, `FilesPanel`, `HistoryPanel`). Country names from `countryOptions()` / the `countries` lookup | port |
| 15 | Settings dialog | `SettingsDialog` (900 × 600, Close only, `stateId`) with 2 tabs. **Manufacturers** (`ManufacturerGrid`, its own row ⋮ menu, saved columns `amd-equipment-manufacturer-grid`): name, search (the entity's `text` filter), total shown, Add only with module manage, double click and the row ⋮ Edit / Delete **without a client check** (the server allows them with module write). **Groups** (`GroupSettingsTree`, its own `stateId`): the group tree; classic sends `permissionLevel: 50` outside `filter` at the root (where the controller ignores it) and nothing at the child levels, so the "manage only" restriction has no effect (`GroupTreeLoader.js` 24, 42; `controller/Group.php` 36). Search box, Add (`mayChangeGroups`), ⋮ Import CSV and Delete selected (`enableDelete`), the row ⋮ as row 4, Enter edits and Delete deletes with module manage. Group **Import is broken in classic**: `controller/Group.php` has no `import` / `importCSVMapping`, and its field map lists a `description` the model and table lack (`SettingsDialog.js`, `ManufacturerGrid.js`, `GroupSettingsTree.js`, `SettingsGridTrait.js`) | core `LookupSettingsDialog`. Manufacturers: a lookup definition (`LookupListPanel`, a search as crew and diary add, total, `ManufacturerDialog` with the name only). Core `LookupListPanel` shows Add without a gate and gates Edit / Delete by the row's `permissionLevel` (`EntityListPanel.mjs` 162-169, `LookupListPanel.mjs` 80-95): a module subclass hides Add without module manage; the row gates already match the server. Groups: a definition with its own `panel`, a container with `load()` around the group tree of card 2 with `filter.permissionLevel: 50` at **every** level, a search field bound to `TreePanel.search()` with a `searchProvider` (core `ListToolbar` search needs a grid store, so it does not fit), Add, ⋮ Edit / Delete. Test a parent and a child group with different rights, in the tree and in search results. Group import: gap until the backend has it (open point 3) | port (import: gap) |
| 16 | Manufacturer dialog | Name (required), `stateId`, 800 × 800, not modal, maximizable, collapsible, as the group dialog (`ManufacturerDialog.js`, `GroupDialog.js`) | `LookupDialog` / `GO.form.Dialog` | port |
| 17 | Link window | `linkWindow` opens a new `ItemDialog` without a prefill; classic's add button links the saved item to the source record. `linkDetail` opens `ItemDetail` | `linkWindows` + `dialog.addLinkOnSave(entity, entityId)` (core `Dialog.mjs` 296): without it a new item stays unlinked. `detailViews` with the detail's `onEdit()` opening the dialog itself (the amd/portcall portlets trap). Check from the source record that the link exists after the save | port |
| 18 | Money and number format | `Renderers.js`: `go.User.currency` + a number with 2 decimals in the user's separators | core `Format` number with the session's currency and separators (no module copy of `numberFormat`) | port |
| 19 | Item images | `Item.images` (`amd_equipment_item_image`) exists in the model, but no classic view shows it | nothing to port | — |

Icons (classic glyph, place by place): add `add`, edit `edit`, delete `delete`, ⋮ `more_vert`, Settings `settings`,
Import `cloud_upload`, Export `cloud_download`, Clone `content_copy`, group nodes `folder`, narrow `menu` /
`arrow_back` / `arrow_forward`, link type `apps`, empty list `description`, print `print` (classic `btn-print`, as
the Paper theme `_icons.scss` confirms). The font is the outlined Material Symbols font that core uses. Core-drawn
icons (detail toolbar, `ListToolbar`, `ModulePanel`, export format items) stay as core draws them.

Permissions per action. A reader and a writer see different toolbars, and the gate differs by entry point:

| Action | Classic gate | Server |
|---|---|---|
| Add item | create on the selected group | `AclItemEntity` through the group's ACL |
| Edit item: double click, Enter | write on the item | the item's (group's) ACL |
| Edit item: detail Edit | none (server refuses) | same |
| Delete item: detail ⋮, grid Delete key | none (server refuses) | delete on the item |
| Drag items to a group (neo only, row 9) | write on the target group | write on the item, write on the new group |
| Add group | `mayChangeGroups` | `Group::canCreate()` = `mayChangeGroups`; write on the parent |
| Edit group | manage on the group | the group's ACL |
| Delete group: tree row ⋮ | manage on the group + `mayChangeGroups` | `controller\Group::canDestroy()`: `mayChangeGroups` and manage on the group (`EntityController::canDestroy()`), then delete on every subgroup (`Group.php` 286-293) |
| Delete group: settings ⋮ Delete selected | `enableDelete` only | same |
| Delete group: settings Delete key | module manage | same |
| Edit group: settings Enter key | module manage | the group's ACL |
| Add manufacturer | module **manage** | `Manufacturer::canCreate()`: module **write** |
| Edit / delete manufacturer (double click, row ⋮) | none | module write (`getPermissionLevel()` → MANAGE) |
| Settings menu item | module manage or `mayChangeGroups` | — |

neo follows the classic gate where one exists. Where classic had none, core neo gates by the record's
`permissionLevel` (detail Edit / Delete, grid Delete), which matches what the server would refuse; open point 1 is the
exception. Test personas: a reader (read on one group), a writer (write on one group, read on another, no
`mayChangeGroups`, no module manage), a group manager with module write and `mayChangeGroups` but no module manage
(the settings case), and admin. One test deletes a group with a subgroup the user may not delete.

## 2. Dependencies

`getDependencies()` lists amd/links and amd/libs. The views also use legacy/files (`addFiles`), community/history
(optional), the core countries lookup and core import/export, without declaring them. The labels borrow two
translations of other modules: the country label from amd/crew (`ItemDialog.js` 34) and the manufacturer Add tooltip
from amd/invoices (`ManufacturerGrid.js` 36). In neo both use equipment's or core's own keys.

| Module | What equipment uses | In neo | Must be ported first? |
|---|---|---|---|
| amd/links | `LinkComboReset` (item dialog), the filter type `go.modules.amd.links.LinkCombo`, the `link` relation (code) | Ported. `LinkCombo.mjs` has `linkComboReset()` and `linkFilter()`, written for this port. Its developer harness `#links-dev/AmdEquipmentItem/<id>` stands in "until equipment has a neo dialog" (`links/views/neo/Index.mjs`, `dev/`) | No. Card 5 removes the equipment branch of that harness, or the whole harness if pms no longer needs it |
| amd/libs | `TreeStateTrait` (saved tree shape, `applyEntityChanges`) | Ported. In neo the tree state is core `TreePanel` `stateId` | No |
| legacy/files, community/history | detail files button, history | core `FilesPanel`, `HistoryPanel` | No |
| sf/aiassistant (optional, backend) | `onCollectAiTools` (item tools) | backend only | No |

**Other modules that use equipment.** Once the equipment routes exist, their neo screens should open equipment's neo
views:

| Module | Use | In neo |
|---|---|---|
| amd/links | A sticker code route (`#amdlinkslink/<code>`) resolves to the linked item. The `amdequipmentitem` hash goes to classic today | links resolves through core `resolveRoute()`: once card 5 registers the `AmdEquipmentItem` route with the detail, the code opens the neo detail without a change in links. Card 5 checks it in the browser |
| amd/sync | backend: reference declarations for `amd_equipment_group.parentId` and the group tree rebuild (`sync/service/rows/ReferenceDeclarations.php` 341, `TreeRebuilds.php`) | no UI; not affected by the port |
| amd/pms | `tools/migrateEquipment.php` (a backend one-off), docs | — |

No other module embeds an equipment view or combo.

**Data rule.** The equipment, links and core tables stay as they are, and every edit goes through the existing JMAP
API (`AmdEquipmentItem/set`, `AmdEquipmentGroup/set`, `AmdEquipmentManufacturer/set`, `Entity/import`). The port needs
no new table. The tree shape and the column state are per-user UI state in core `State` (localStorage and the
existing `neo_state` table), kept apart from classic's `Ext.state` keys of the same name.

## 3. Generic pieces that belong in neo core

Owner rule (2026-11-27, 2026-11-28): generic list, detail and dialog logic belongs in neo core.

| Piece | Today | Core card |
|---|---|---|
| A tree that reloads when its entity changes on the server (row 4; classic `TreeStateTrait.applyEntityChanges`) | Core `TreePanel.reload()` already keeps the expanded nodes and the selection and runs a shown search again. The push subscription is missing: amd/dms `FolderTree.mjs` (`client.watch()`, `stateChange`, coalescing of overlapping reloads) and amd/formbuilder `FolderTree.mjs` (the same, awaiting `reload()` on each push) each have their own. Equipment would be the third copy. amd/pms keeps its own `Entity/changes` reader, because it patches nodes in place | **R**: `neo-ui: TreePanel reload on entity pushes`. An option such as `reloadOnChanges: ['AmdEquipmentGroup']`: watch, coalesce (a push during a reload reloads once more), reload, fire `entitiesChanged` for the host, remove the listener on destroy. dms and formbuilder may switch later; that is not part of the card |
| An entity filter whose picker needs more than a name list (row 10): `queryArgs`, a `jmapFilter`, labels other than `displayField`, the module's own combo | Core `filterTypes` `entity` type builds its own picker from `entity` + `displayField`, without `queryArgs` and without a way to pass a module combo (`filterTypes.mjs` 438, 521). The skill already notes it for portcall ("an entity without `name` needs a core filter type with a module combo") | **F**: `neo-ui: entity filter type with a module picker`. `jmapFilter` already works in both editors; missing are `queryArgs` (core `ComboBox` has it, `Chips` builds its own query), labels other than `displayField`, and an optional picker factory that gives a scalar in the saved filter dialog and an id array in the variable filter. Tests; then the equipment group filter (path labels, tree order, `viewType: 'combo'`) uses it |

Everything else equipment needs is already in core: `TreePanel` (`entityLoader`, `stateId`, `nodeMenu`, `dropOn` +
`dragGroup`, `search()` with `searchProvider`), `enableDragDrop()` for the grid rows, `EntityList` / `ListToolbar`
(`addFor()`, `addDenied`, `moreItems`, export, `searchFilters`, multi-select toolbar), `FilterPanel`,
`LookupSettingsDialog` (a definition's own `panel`), `ComboBox` `createDialog` / `queryArgs`, `Dialog.addLinkOnSave()`,
`BoolCheckBox`, `SelectCountry`, `ImportFileDialog`, `detail/Panel`. The path labels of the group combo stay in the
module, because no other neo port needs them yet (amd/tasks' `TasklistPath` is not ported).

## 4. Cards

Every card is M or smaller. In each card's browser check, compare with `?webclient=classic` using the personas of
section 1 (permissions).

**Core** (project groupoffice26-neo, base `neo-ui`):

| Card | Size | Scope | After |
|---|---|---|---|
| R. `neo-ui: TreePanel reload on entity pushes` | S | as section 3; a mocha test, and a dev demo tree in the browser | — |
| F. `neo-ui: entity filter type with a module picker` | S | as section 3; mocha tests for the saved filter and the variable filter; the existing `entity` filters unchanged in the browser (notes, portcall) | — |

**amd** (project `~/Projects/groupoffice26-neo-amd`, base `neo`). Each card ends with something to test. Dialogs come
before the screens that embed them, and the tree comes before the settings and the main screen that use it:

| # | Card | Size | Rows | After |
|---|---|---|---|---|
| 1 | `amd/equipment: neo skeleton and dialogs` | M | 1 (without `routes`), 11, 12, 13, 16, 17 (link window + `addLinkOnSave`, `linkTypes`), 18: registration, `ModulePanel` with empty slots, the module's `groupCombo()` (path labels, `viewType: 'combo'`, `ignoredGroup`), the manufacturer combo with "+", `ItemDialog`, `GroupDialog` (share panel), `ManufacturerDialog`, `views/neo/PORTING.md` from section 1. Walked through a `Neo.config.goDebug` harness hash (open, create, edit; a new item from another record's link window is linked) | — |
| 2 | `amd/equipment: neo group tree` | S | 4: a reusable `GroupTree` (entity loader per level with an extra filter, e.g. `permissionLevel` for settings), folder icon, saved shape, first group, ⋮ Edit / Delete with their gates, + group, `search()` provider, pushes through R. Walked in the harness | R, 1 |
| 3 | `amd/equipment: neo settings` | S | 15: `LookupSettingsDialog` with Manufacturers (search, gates as the table) and Groups (the card 2 tree, manage filter at every level, search, Add, ⋮ Edit / Delete, Enter / Delete keys); group import left out (open point 3). Opened from the harness | 2 |
| 4 | `amd/equipment: neo item list and main screen` | M | 3, 5, 6, 7, 8, 9, 10: west tree + filter panel, list (columns, sort, related names, total, search from the entity filters, Add gate per group, ⋮ Settings → card 3, Import, Export), list refresh on group pushes, drag rows to a group, narrow and medium widths with the `#equipment` back route | F, 2, 3 |
| 5 | `amd/equipment: neo item detail` | S | 2, 14, 17 (detail view): registry `routes`, property card, Clone, Print, Delete, links / files / history, `detailViews`; the links sticker code opens the neo detail; the equipment branch of links' dev harness removed | 4 |

Board card ids: section 7.

## 5. Open points for the owner and the coordinator

1. **Manufacturer rights**: classic allows Add only with module manage, while Edit / Delete have no client check.
   The server allows all three with module write. neo keeps the classic Add gate in Settings. The "+" of the item
   dialog's manufacturer combo replaces classic `allowNew`, which had no gate and failed on the server for readers,
   and follows the server rule (module write). Should neo follow the server everywhere (module write)?
2. **Notes in the detail**: the classic detail does not show `notes`, though the dialog edits them. Card 5 keeps
   that. Should the neo detail show them?
3. **Group CSV import** is broken in classic: `controller/Group.php` has no `import` / `importCSVMapping`, and the
   mapping lists a `description` field that does not exist. Fixing it is a backend change for 26.0.x: add the two
   methods as `Item` / `Manufacturer` have them, and map `name` and `parentId` only. Until then neo leaves the menu
   item out. Should there be a 26.0.x card?
4. **Drag items to a group** never worked in classic (the grid is no drag source). Card 4 builds it after the amd/dms
   pattern. Is it wanted, or should it be dropped?
5. **Classic bugs not copied**: `setGroupId()` adds a new store `load` listener on every group pick, so N picks
   re-check the group N times. The tree's `id === 'all'` branch is dead (the tree has no "all" node). The settings
   tree's "manage only" filter never reaches the server (row 15). The classic fixes are not part of this port; they go
   to 26.0.x if wanted.

## 6. Additions for go:neo-port

These go into the skill (`~/Projects/go-skills/skills/neo-port/SKILL.md`), which this task does not edit.

- **Mapping row:** classic `go.form.ComboBox` `allowNew` ("Create new: <typed>") → core `ComboBox` `createDialog`
  (the "+"): crew's crew change combo and equipment's manufacturer combo. diary's tag chips create on Enter in the
  chips field.
- **Inventory:** check `scripts.txt` before porting a file: a view file that is not listed is never loaded
  (equipment `GroupGrid.js`).
- **Inventory:** classic tbsearch reads its filters from the entity's registered `filters` in `Module.js`
  (`SearchButton.js` 281), not from the tbar's `filters` list, and skips unknown names. Port the registered
  definitions.
- **Inventory:** a classic handler is not proof the behaviour works. Equipment's drop target had no drag source, and
  its group import had no server method. Check both ends before calling a row "port".
- **Trap:** a controller that switches its query on a top-level argument (`viewType: 'combo'` in equipment's
  `Group/query`) needs `queryArgs` on the neo combo, and a core filter picker does not pass it (card F).
- **Mapping row:** a `linkWindow` that only opens a dialog → `linkWindows` + `dialog.addLinkOnSave(entity, id)`, or
  the new record stays unlinked.
- **Mapping row:** a tree that reloads on pushes of its entity (classic `TreeStateTrait.applyEntityChanges` without
  node patching) → core `TreePanel` option from card R, not a module `stateChange` listener.

## 7. Board cards

Created 2026-11-30, all `--no-auto` (the coordinator starts them); `--after` follows the tables in section 4.

Core: R `20261130-025643-neo-ui-treepanel-reload-on-entity-pushes`,
F `20261130-025644-neo-ui-entity-filter-type-with-a-module`.

amd: 1 `20261130-025718-amd-equipment-neo-skeleton-and-dialogs`, 2 `20261130-025718-amd-equipment-neo-group-tree`,
3 `20261130-025718-amd-equipment-neo-settings`, 4 `20261130-025719-amd-equipment-neo-item-list-and-main-scr`,
5 `20261130-025719-amd-equipment-neo-item-detail`.
