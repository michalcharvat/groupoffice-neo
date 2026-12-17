# Map of the ExtJS core client to neo (2026-11-29)

Every `.js` file of the ExtJS core client with its neo counterpart, for the rule "port the core first,
then build the modules from it like lego". The neo names follow the ExtJS names
(`docs/neo-core-components.md` → ExtJS names): className = ExtJS name with `GO.` for `go.`, the file
mirrors `go/core/views/extjs3` under `www/views/neo/src/`.

Status: **done** = the neo counterpart covers what modules use; **partial** = it exists, the note
says what is missing; **missing** = nothing in neo yet; **not needed** = with the reason (ExtJS
plumbing, vendor code, replaced by another class, legacy without a 26 user).

Column "Runtime" (first table only): what the runtime diff of the data layer found for the rows it covered
(`docs/neo-runtime-diff-core.md`, finding ids there; `=` = the same JMAP traffic as GO 26); empty = not run.

The statuses come from reading the code (ExtJS class vs neo class, the features a module port
notices), not from browser tests. A Codex review (2026-11-29) checked 140 rows against the source;
its 52 corrections are in. Module use was checked by grepping class names in `www/modules`,
`www/go/modules`, amd and sf (`.js`); a use through an xtype string can be missed.

| Folder | Files | done | partial | missing | not needed |
|---|---|---|---|---|---|
| `www/go/core/views/extjs3` | 273 | 233 | 9 | 0 | 31 |
| `www/views/Extjs3/javascript` | 198 | 38 | 5 | 0 | 155 |
| amd `libs/views/extjs3` | 19 | 9 | 0 | 0 | 10 |

## Proposed cards

Ordered by what module ports hit first. Each card names the rows it closes.

### `www/go/core/views/extjs3`

1. **Done 2026-11-29.** **Login: force password change and the login message** (S) — `login/ForcePasswordChangePanel.js`,
   `login/LoginPanel.js`, `login/DomainCombo.js`. Core registers the `forcepasswordchange` authenticator
   (`Installer.php`), but neo has no `loginPanels` card for it (only otp and dev register one), and
   `LoginView` takes the "unsupported method" branch, so a user with "force password change" cannot
   finish a neo login (code read, not tried in the browser). Also show the configured login message
   (the bootstrap `webclient/Neo.php` does not send it) and refresh the default-domain choices in
   System settings when authenticator profiles change.
2. **GridTrait parity as a mixin of GO.grid.GridPanel and the lists** (M, done 2026-11-29: `GO.grid.GridTrait`, `GO.grid.SelectAllCheckbox`) — `grid/GridTrait.js`,
   `grid/GridView.js`, `grid/GridPanel.js`. Missing in `src/grid/GridPanel.mjs`: select the next row
   after delete (`deleteRecords()` clears and reloads), `navigate` on arrow keys (only on click),
   group by from the header menu (the menu has only sort), total count display (`JmapStore.totalCount`
   is never shown), sort and column order in the state (only hidden + width), a "Show more" button
   (only `scrollLoad`; `GO.NavGrid` has one), group totals (`grid/GroupingView.js`: email, amd
   resthours), a reusable select-all checkbox (`grid/SelectAllCheckBox.js`), custom field row styling.
   Custom field columns, column visibility in the header menu and `deleteKey`/`enterKey` are done.
   `GO.list.TextList`, `CheckList` and `GO.NavGrid` share none of it, hence a mixin.
3. **Default entity list** (S-M, done 2026-11-29: `GO.grid.EntityList`) — `grid/GridPanel.js`, `modules/ModulePanel.js`: GridPanel +
   ListToolbar + Add button by create permission + export in one class a module drops in (lift amd
   crew `entityList.mjs` `wireList()` into core).
4. **Cell editing in GO.grid.GridPanel** (M-L, done 2026-11-29: `GO.grid.CellEditing`, `GO.grid.CheckColumn`, `GO.form.GridField`, `JmapStore.save()`) — `grid/EditorGridPanel.js`, `form/GridField.js`,
   `data/Store.js` (save), legacy `grids/CheckColumn.js`: turn on neo.mjs `cellEditing` (the grid
   container imports `grid/plugin/CellEditing.mjs` when it is set; unused in GO before this card) with GO fields, combo editors, an editable check column and saving changed
   records. Consumers: amd catalog items, invoice items, certificates expiry, resthours; sf generator,
   invoices, sqlmanager.
5. **GO.Relations on JmapStore and GO.detail.Panel** (M, done 2026-11-29: `GO.Relations`) — `Relations.js`, `data/Types.js`,
   `Entity.js` findRelation, `util.js` lookupPrincipal. `relations:` appears ~325 times in amd/sf
   ExtJS; neo ports resolve creator / foreign key names by hand (CommentsPanel, HistoryPanel,
   `customfields/gridColumns.mjs` loadNames).
6. **Small form fields** (M, done 2026-11-29) — `form/RadioGroup.js`, `form/Switch.js`, `form/TimeField.js`,
   `form/NumberField.js` (+ legacy `form/NumberField.js`, `common.js` numberFormat),
   `form/LanguageCombo.js`, `form/PasswordGeneratorField.js`, `form/PasteButtonField.js`,
   `form/CheckboxGroup.js` (array value), `form/DateField.js` + custom field Date and legacy
   `form/TimeField.js` (the user's date / time format and first weekday), `form/multiselect/*`
   (record-shaped values with `idField`). RadioGroup: addressbook, tasks, amd certificates, crew,
   esbjobs, tanks; Switch: amd pms; NumberField in the user's number format: most amd/sf modules
   (invoices, pms, tanks, printers, sieve). The language LocalCombo is written out three times today.
7. **Text formatting helpers** (M, done 2026-11-29: Format.mjs formatNumber/valuta/duration/age/textToHtml, `GO.grid.DateColumn`, `GO.grid.ColumnRenderers`, `src/util/`) — `util/Format.js` (number / valuta with the user's separators and
   currency, duration, age), `util/Object.js` (export applyPath / fetchPath, now private in
   CsvMappingDialog), `util/Autolinker.js` (textToHtml with links), `util/QuoteStripper.js`; plus
   `grid/DateColumn.js` (Date/Number/ValutaColumn), `grid/ColumnRenderers.js` and legacy
   `grids/ColumnRenderers.js` (yes/no, expired date, country, truncated text), custom field
   `type/Number.js` and `type/FunctionField.js` (detail values in the user's format).
8. **Done 2026-11-29.** **Links: detail window, edit description, type filter** (M) — `links/LinkDetailWindow.js` (used by
   email, tasks, custom field relations), `links/EditLinkDialog.js`, `links/EntityGrid.js`,
   `links/LinkBrowser.js`, `search/Panel.js`, `links/CreateLinkWindow.js` (description, single
   selection), `links/LinkGrid.js` (sortable columns); the pickers `users/UserGrid.js` and
   `util/SelectDialog.js` (avatar, username, total, single selection, initial search).
9. **Done 2026-11-29.** **Module link types and module rights** (S) — `Entities.js`, `Modules.js`: modules register their
   link title / icon / filter (ModuleRegistry `linkTypes` over the core `src/links/linkTypes.mjs` `TYPES`;
   entities nobody registers keep a generic icon) and their "Has links to" filter options (`links/EntityCombo.js`,
   `links/FilterLinkEntityCombo.js`); runtime custom field types of a module
   (`customfields/CustomFields.js`, e.g. amd ports' Port field); `get(package, name).settings / userRights`.
10. **GO.NavMenu** (S, done 2026-11-29) — `NavMenu.js`: lift addressbook `NavList.mjs` into `src/NavMenu.mjs`, switch
    addressbook and tasks to it; 12 amd/sf files use go.NavMenu.
11. **Filter dialog parity** (M, done 2026-11-29: `GO.filter.FieldSet`, `GO.filter.SubConditionsDialog`, Permissions card, operator editors, date range and `setScope()` for input fields) — `filter/*`: choosing AND / OR / NOT (an existing OR / NOT survives
    editing already) and editing nested groups, operator combos per type, the share card (ExtJS
    FilterDialog has a SharePanel), date range for variable filters, dependent variable filters
    (`filter/VariableFilterPanel.js`: amd pms limits entities by vessel and resets the others).
12. **Detail and custom field extras** (S, done 2026-11-29) — `detail/CreateModifyPanel.js` (8 sf modules, files),
    `detail/ScrollToTopButton.js`, `detail/AddButton.js` addMenuItems, `customfields/EditFieldSetDialog.js`
    (edit one field set from the detail card), `customfields/CustomFieldRelationGrid.js` (base of
    addressbook ContactRelationGrid), `detail/ReadMore.js` (addressbook notes),
    `customfields/type/EncryptedText.js` (hide until hover, click to copy: today the plaintext shows).
    `customfields/type/TreeSelectField.js` (one combo per level) waits until users miss it.
13. **Small core gaps** (S each, bundle, done 2026-11-29) — `systemsettings/SearchPanel.js` (new upstream card,
    `searchExcludedEntities`), `tree/EntityLoader.js` (an entity node provider for GO.tree.TreePanel),
    `menu/EmojiMenu.js` + `form/HtmlEditorPlugins.js` (emoji in the HtmlEditor), `Module.js` Ctrl/⌘+P
    print of the active module, `Window.js` + legacy `windows/Window.js` remembered dialog size per
    stateId, `menu/StoreMenu.js` (store-backed menu: amd tasks, catalog), `util.js` callto /
    streetAddress / parseEmail / viewFile.

### `www/views/Extjs3/javascript`

Most of it is the GO 6.8 legacy client; almost every legacy module already has its own neo port
(email, files, sieve, site, smime, summary, sync, zpushadmin, customcss), which replaced these
classes inside the module, so 155 rows are "not needed".

1. **Done 2026-11-29.** **GO.data.JsonStore over legacy controllers** (M) — `data/JsonStore.js`, `data/GroupingStore.js`,
   `form/Combo.js` (remote legacy combo), the store part of `grids/GridPanel.js`. Email MessageStore,
   files FolderStore, zpushadmin and the cron grid each build one on `client.legacy()`; amd catalog,
   certificates, crew and invoices use GO.data.JsonStore in classic. Done: `GO.data.JsonStore`
   (`src/data/JsonStore.mjs`), email MessageStore, files FolderStore and zpushadmin on it, `url` mode of
   GO.form.ComboBox; the cron grid keeps its EntityListPanel (one request, no paging).
2. **Grid summary row** (M, done 2026-11-29: `GO.grid.GridPanel` `groupSummary` / `gridSummary`) — `grids/GroupSummary.js`: totals per group and grid (amd catalog, tanks);
   together with the group totals of core card 2.
3. **Done 2026-11-29.** **HtmlEditor parity: tables and image resize** (M) — `form/HtmlEditor.js`,
   `plugins/HtmlEditorTablePlugin.js`, `plugins/HtmlEditorImageResize.js`, font size; core
   `form/HtmlEditor.js` inherits this editor (amd pms JobDialog).
4. **Done 2026-11-29.** **Shell leftovers: About, Help, first-run welcome** (S) — `MainLayout.js`, `windows/AboutDialog.js`,
   `common.js` GO.openHelp. Avatar menu Help (config `support_link`: composer or new tab) and About
   (`GO.dialog.AboutDialog`, hidden by `hideAbout` except for admins), `MainView.welcome()`; GO.openHelp not needed.
5. **Done 2026-11-29.** **Smaller legacy gaps** (M) — `state/HttpProvider.js` (State.mjs also on the server:
   table `neo_state`, `core/Webclient/saveState` / `getState`), `windows/TabbedFormDialog.js`
   (`formControllerUrl` load / submit, zpushadmin DeviceDialog uses it), `form/SelectCountry.js`
   (`GO.form.SelectCountry`, addressbook addresses use it).

Name clash to settle first: legacy `GO.grid.GridPanel`, `GO.form.ComboBox`, `GO.form.ListField` and
`GO.form.NumberField` have the same names as the neo ports of `go.grid.GridPanel`, `go.form.ComboBox`,
the GOUI ListField and a future localized NumberField. The neo classes keep the `go.*` meaning; a
module ported from a legacy class reads its row here.

Cell editing (`grids/CheckColumn.js`, EditorGridPanel) is done (core card 4): `GO.grid.CheckColumn`, `cellEditing` on `GO.grid.GridPanel`.

### amd `libs/views/extjs3`

1. ~~**TreePanel checked state (TreeStateTrait parity)**~~ — done: `GO.tree.TreePanel` `stateId` saves
   `checkedIds` (lazy nodes born checked), `checkCascade`, `soloNode()`, `reloadBranches()`.
   Consumers: amdmaps LocationTree, pms ComponentTree.

Tesseract (`lib/tesseract/*`) needs no card: crew OCR is a server job in classic and neo; a browser
OCR addon waits for a consumer (libs `PORTING.md`).

## `www/go/core/views/extjs3`

Paths are relative to `www/go/core/views/extjs3/`; neo paths to `www/views/neo/`.

| ExtJS file | ExtJS class | neo counterpart | Status | Note | Runtime |
|---|---|---|---|---|---|
| `ActivityWatcher.js` | `go.ActivityWatcher` | function module (`src/alerts/ActivityWatcher.mjs`) | done | logoutWhenInactive across all windows via localStorage activity (main addon WS/Notifications) |
| `Alert.js` | `go.Alerts` | function module (`src/alerts/Alerts.mjs`) | done | core Alert entity in NotificationCenter, push reload, module `alerts` hook replaces beforeshow, close destroys alert |
| `Array.js` | Array.prototype unique/diff/column/columnSort/indexOfLoose | — | not needed | prototype extensions; neo code uses native Array methods |
| `AuthenticationManager.js` | `go.AuthenticationManager` | function module (`src/jmap/Client.mjs` login/authenticate/logout, `apps/go/view/LoginView.mjs`) | done | 2FA steps via ModuleRegistry `loginPanels`, forgot/recovery in LoginView, passwordPrompt via GO.PasswordPrompt |
| `BrowserStorage.js` | `go.browserStorage`, `go.browserStorage.Store` | — | not needed | IndexedDB entity cache of go.Db; neo JmapStore loads from server and reloads on push, no client cache | cache assessed: not now (C7 numbers) |
| `Element.js` | `Ext.Element.prototype.isInViewport` | — | not needed | Ext override |
| `Entities.js` | `go.Entities` | function module (`src/links/linkTypes.mjs`, ModuleRegistry `routes`, `linkTypes`) | done | core link types plus the ModuleRegistry `linkTypes` of modules (title in the module's language, icon, "Entity,filter" keys); a module type replaces a core one of the same key |
| `Entity.js` | `go.Entity` | function module (`src/links/linkTypes.mjs` resolveRoute, `src/links/routeLink.mjs`), `GO.Relations` (`src/Relations.mjs`) | done | goto/getRouterPath via ModuleRegistry `routes`; findRelation is `relations.find()` |
| `GOUIWrapper.js` | `go.GOUIWrapper` | — | not needed | embeds a GOUI component in ExtJS; neo has no GOUI |
| `Jmap.js` | `go.Jmap` | function module (`src/jmap/Client.mjs`) | done | batched calls per tick, CSRF, upload with progress/abort, SSE push via fetch stream (watch), legacy() for old controllers | differs: C1/C2 false `stateMismatch`, C3/C4 push stream; batching, upload = |
| `Mail.js` | `go.showComposer` | function module (`src/Mail.mjs`) | done | showComposer(cfg), mailto/mailtoUrl fallback without email module |
| `Module.js` | core `go.Modules.register` (entities, customFieldTypes), header search, `go.util.search`, Ctrl+P | `apps/go/view/MainView.mjs`, `GO.search.SearchField` (`src/search/SearchField.mjs`) | partial | header search done; Ctrl/Cmd+P prints the active module: its view's `print()`, else `printDetail()` of its first shown panel marked `isDetailPanel` (GO.detail.Panel, addressbook ContactDetail, email MessagePanel; `MainView.printActiveModule()`, core hotKeys); page-wide file drop guard not found |
| `Modules.js` | `go.Modules` | function module (`src/ModuleRegistry.mjs`, `client.hasCapability`) | done | register/getAvailable; `userRights(pkg, name)` / `isAvailable(pkg, name, right)` from the session capabilities, `getSettings(pkg, name)` loads Module settings (users/password.mjs) |
| `NavGrid.js` | `go.NavGrid` | `GO.NavGrid` (`src/NavGrid.mjs`) | done | select all, search, rowMenu (ExtJS moreMenu), Show more (the CheckList's `showMore` item, GO.grid.GridTrait), checked ids survive reloads |
| `NavMenu.js` | `go.NavMenu` | `GO.NavMenu` (`src/NavMenu.mjs`) | done | single-select icon list for west views: icon in a hue (`color`), name, `badge`; the view is the record id (ExtJS `inputValue`). Addressbook uses it, tasks `ScheduleList` extends it; 12 amd/sf files use go.NavMenu |
| `Notifier.js` | `go.Notifier` | function module (`src/alerts/NotificationCenter.mjs`, `src/Notify.mjs`, `src/Badges.mjs`) | done | messages with progress/persistent/snooze/desktop notification; toasts via notify(); no addStatusIcon/toggleIcon API - counts go to Badges on module tabs; showNotifications() is `notificationCenter.show()` (opens the area in the main view that attached last, 2026-11-29, `tests/notificationCenter.test.mjs`) |
| `PasswordPrompt.js` | `go.PasswordPrompt` | `GO.PasswordPrompt` (`src/PasswordPrompt.mjs`) | done | PasswordPrompt.ask() resolves password or null |
| `PrincipalCombo.js` | `go.PrincipalCombo`, `go.PrincipalComboReset` | `GO.PrincipalCombo` (`src/PrincipalCombo.mjs`) | done | avatar trigger; reset variant via clearable combo |
| `QRCodeComponent.js` | `go.QRCodeComponent` | — | not needed | an img of a blob; only user otp, whose neo EnableAuthenticatorDialog renders the QR inline; users: otp and sf wireguard QrDialog; neo pattern: otp views/neo/view/EnableAuthenticatorDialog.mjs (inline image) |
| `Relations.js` | `go.Relations` | `GO.Relations` (`src/Relations.mjs`) | done | `relations.register()` per entity (Module.js `relations`), `relations: [...]` on GO.data.JmapStore and GO.detail.Panel, default `creator`/`modifier`; HistoryPanel, history grid and CommentsPanel use it; custom field cells keep `loadNames()` (docs/neo-core-components.md "Related entities") |
| `Router.js` | `go.Router` | `apps/go/view/MainView.mjs` + function module (`src/history.mjs`) | done | module routes via ModuleRegistry `routes` and ModulePanel `route()` (`pathRoutes`, `showRecord()`, docs/neo-core-components.md "Routing"), mainViewExtension routes; go.Router.add (42 amd/sf files) maps to these |
| `SearchField.js` | `go.SearchField` | `GO.toolbar.SearchButton` (`src/toolbar/SearchButton.mjs`) | done | replaced: toolbar search overlay with debounce + Enter; elsewhere a neo TextField; no twin-trigger class (users: addressbook select dialog, email address lists, 3 amd/sf files) |
| `Stores.js` | `go.Db` | `GO.data.JmapStore` (`src/data/JmapStore.mjs`) + `client.get/queryGet/set` | done | no shared entity cache (by design, push reload) | differs: C7 refetch of the page instead of changed ids |
| `String.js` | String.prototype ucFirst/lcFirst/splitCSV/escapeRegExp | — | not needed | prototype extensions; splitCSV reimplemented in filter/filterTypes.mjs |
| `TimeZones.js` | `go.TimeZones` | — | not needed | neo uses Intl.supportedValuesOf('timeZone') (usersettings/LookAndFeelPanel, users/UserDefaultsWindow) |
| `Translate.js` | `go.Translate` | function module (`src/Translate.mjs`) | done | translator(pkg, module) replaces setModule/runFrom |
| `Uploader.js` | `go.Uploader` | function module (`src/jmap/Uploader.mjs`, `GO.component.UploadPanel`) | done | queue with maxConcurrentUpload, maxSizeUpload check, abort, progress panel per window | = (c13 photo upload) |
| `User.js` | `go.User`, `GO.settings` | function module (`src/jmap/Client.mjs` restoreSession/setUser, `src/model/User.mjs`) | done | legacy module script loading (loadLegacyModules) not needed: classic apps open via classicApps.mjs |
| `Window.js` | `go.Window` | `GO.Window` (`src/Window.mjs`) | done | header tools, Escape handling, popout done; `stateId` remembers the size the user resized to (State "state-<stateId>", not the position), reopens centred (e-mail message dialog) |
| `Wizard.js` | `go.Wizard` | — | not needed | only core user go.users.CreateUserWizard, built in neo as its own card dialog (`src/users/CreateUserWizard.mjs`); no amd/sf user |
| `chart/BarChart.js` | `go.chart.BarChart` | `GO.chart.BasicChart` (`src/chart/BasicChart.mjs`, Chart.js) or `GO.chart.Chart` (CanvasJS) | done | BasicChart `type: 'bar'` / `'stackedBar'`; CanvasJS: series type 'column'/'bar' in chartData |
| `chart/ChartComponent.js` | `go.chart.ChartComponent` | `GO.chart.BasicChart` (`src/chart/BasicChart.mjs`) | done | Chart.js like classic, `labels` + `series [{name, values, color}]`, needs no sf/canvasjs; `GO.chart.Chart` (CanvasJS, sf/canvasjs) for zoom, date axes, crosshair |
| `chart/LineChart.js` | `go.chart.LineChart` | `GO.chart.BasicChart` (`src/chart/BasicChart.mjs`) or `GO.chart.Chart` | done | BasicChart `type: 'line'`; CanvasJS: series type 'line' |
| `chart/PieChart.js` | `go.chart.PieChart` | `GO.chart.BasicChart` (`src/chart/BasicChart.mjs`) or `GO.chart.Chart` | done | BasicChart `type: 'pie'` / `'doughnut'`; CanvasJS: series type 'pie' |
| `cron/CronDialog.js` | `go.cron.CronDialog` | `GO.cron.CronDialog` (`src/cron/CronDialog.mjs`) | done | name, job, cron fields, active, runonce, params; Users/Groups tabs dropped on purpose (no 26.x job uses them, controllers gone) |
| `cron/NewCronDialog.js` | `go.cron.NewCronDialog` | `GO.cron.NewCronDialog` (`src/cron/NewCronDialog.mjs`) | done | CronJobSchedule entity dialog |
| `cron/ParametersPanel.js` | `go.cron.ParametersPanel` | part of `GO.cron.CronDialog` (`src/cron/CronDialog.mjs`) | done | params fieldset inlined in the dialog |
| `cron/PeriodGrid.js` | `go.cron.PeriodGrid` | — | not needed | core/cron/runBetween grid, no user in core, amd or sf |
| `cron/Stores.js` | `go.cron.cronStore`, `go.cron.periodStore`, `go.cron.jobStore` | — | not needed | ExtJS stores; neo grid/dialog call core/cron/* via client.legacy() |
| `cron/SystemSettingsCronGrid.js` | `go.cron.SystemSettingsCronGrid` | `GO.cron.SystemSettingsCronGrid` (`src/cron/SystemSettingsCronGrid.mjs`) | done | legacy jobs + module schedules, add/edit/delete (module schedules protected), refresh, run times, error column |
| `customfields/CustomFieldRelationGrid.js` | `go.customfields.CustomFieldRelationGrid` | `GO.customfields.CustomFieldRelationGrid` (`src/customfields/CustomFieldRelationGrid.mjs`) | done | detail card per custom field of the shown entity's type with showInformationPanel (`customFields.getRelationFields()`), added by GO.customfields.DetailFieldsets for any entity (ExtJS: only Contact had a grid); name with avatar, linked to the entity; hidden without rows, collapsed unless expandByDefault |
| `customfields/CustomFields.js` | `go.customfields.CustomFields` | function modules (`src/customfields/customFields.mjs`, `types.mjs`, `form.mjs`, `gridColumns.mjs`, `fieldTypes.mjs`) | done | field sets per entity, form/detail/columns/filters (filter/FilterDialog customFieldFilters), module types via ModuleRegistry `customFieldsAdmin`; module runtime types: ModuleRegistry `customFieldTypes` loads a file calling `registerType()` (types.mjs) with form field, detail, cell and `filter(field)`, loaded by customFields.load() |
| `customfields/DetailPanel.js` | `go.customfields.DetailPanel` | `GO.customfields.DetailPanel` (`src/customfields/DetailFieldsets.mjs`) | done | collapsible card per set with filter; edit tool opens EditFieldSetDialog when the host sets `editable` (GO.detail.Panel by canEdit(), addressbook ContactDetail) and the set's permissionLevel is above read |
| `customfields/EditFieldSetDialog.js` | `go.customfields.EditFieldSetDialog` | `GO.customfields.EditFieldSetDialog` (`src/customfields/EditFieldSetDialog.mjs`) | done | GO.form.Dialog with only one set (`addCustomFieldsTo(win, {fieldSetId})`), titled with the set; opened by the detail card's edit tool |
| `customfields/EntityDialog.js` | `go.customfields.EntityDialog` | `GO.customfields.EntityDialog` (`src/customfields/EntityDialog.mjs`) | done | window around the entity's field sets admin |
| `customfields/EntityPanel.js` | `go.customfields.EntityPanel` | part of `GO.customfields.EntityDialog` (`src/customfields/EntityDialog.mjs`) | done | add field set/field, edit, delete, move up/down, JSON import/export |
| `customfields/ExportDialog.js` | `go.customfields.ExportDialog`, `go.customfields.ExportPanel` | `GO.customfields.ExportDialog` (`src/customfields/ExportDialog.mjs`) | done | pick field sets, FieldSet/exportToJson download |
| `customfields/FieldDialog.js` | `go.customfields.FieldDialog` | `GO.customfields.FieldDialog` (`src/customfields/FieldDialog.mjs`) | done | general, validation, prefix/suffix, hint, unique, hidden in grid, conditional required/hidden; per-type items from fieldTypes.mjs |
| `customfields/FieldSetCombo.js` | `go.customfields.FieldSetCombo` | part of `GO.customfields.FieldSetDialog` (`src/customfields/FieldSetDialog.mjs`) | done | parentFieldSet combo inline; only ExtJS user was FieldSetDialog |
| `customfields/FieldSetDialog.js` | `go.customfields.FieldSetDialog` | `GO.customfields.FieldSetDialog` (`src/customfields/FieldSetDialog.mjs`) | done | name, description, columns, tab, parent set, collapse when empty, filter, permissions |
| `customfields/FormFieldSet.js` | `go.customfields.FormFieldSet` | `GO.customfields.FormFieldSet` (`src/customfields/FormFieldSet.mjs`) | done | columns, filter visibility, conditions, nested child sets |
| `customfields/SystemSettingsPanel.js` | `go.customfields.SystemSettingsPanel` | `GO.customfields.SystemSettingsPanel` (`src/customfields/SystemSettingsPanel.mjs`) | done | entity list opening EntityDialog |
| `customfields/type/Attachments.js` | `go.customfields.type.Attachments` | `TYPES.Attachments` (`src/customfields/types.mjs`) | done | GO.form.AttachmentsField with description, accept, multiple; detail list |
| `customfields/type/AttachmentsDialog.js` | `go.customfields.type.AttachmentsDialog` | `registerFieldType('Attachments')` (`src/customfields/fieldTypes.mjs`) | done | file types and single/multiple options |
| `customfields/type/Checkbox.js` | `go.customfields.type.Checkbox` | `TYPES.Checkbox` (`src/customfields/types.mjs`) | done | GO.form.BoolCheckBox |
| `customfields/type/CheckboxDialog.js` | `go.customfields.type.CheckboxDialog` | `registerFieldType('Checkbox')` (`src/customfields/fieldTypes.mjs`) | done | default value |
| `customfields/type/Data.js` | `go.customfields.type.Data` | `TYPES.Data` (`src/customfields/types.mjs`) | done | read-only JSON display |
| `customfields/type/DataDialog.js` | `go.customfields.type.DataDialog` | `registerFieldType('Data')` (`src/customfields/fieldTypes.mjs`) | done | no extra items, as ExtJS |
| `customfields/type/Date.js` | `go.customfields.type.Date` | `GO.form.DateField` (in `src/customfields/types.mjs`) | done | User date format and first weekday through GO.form.DateField; custom field Number uses GO.form.NumberField (user separators, the field's decimals) |
| `customfields/type/DateDialog.js` | `go.customfields.type.DateDialog` | `registerFieldType('Date')` (`src/customfields/fieldTypes.mjs`) | done | default value |
| `customfields/type/DateTime.js` | `go.customfields.type.DateTime` | `TYPES.DateTime` (`src/customfields/types.mjs`, `GO.customfields.DateTimeField`) | done | user date/time format |
| `customfields/type/DateTimeDialog.js` | `go.customfields.type.DateTimeDialog` | `registerFieldType('DateTime')` (`src/customfields/fieldTypes.mjs`) | done | default value |
| `customfields/type/EncryptedText.js` | `go.customfields.type.EncryptedText` | `TYPES.EncryptedText` (`src/customfields/types.mjs`) | done | text field; server encrypts; detail and grid show "Point to view value", the value as title on hover, click copies it (`clipboard.mjs` copyValueHtml() / copyOnClick(), wired in DetailFieldsets and GO.grid.GridPanel) |
| `customfields/type/FunctionField.js` | `go.customfields.type.FunctionField` | `TYPES.FunctionField` (`src/customfields/types.mjs`) | done | read-only computed number, decimals; detail and cell in the user's number format (Format.mjs formatNumber()), zero and negative results shown |
| `customfields/type/FunctionFieldDialog.js` | `go.customfields.type.FunctionFieldDialog` | `registerFieldType('FunctionField')` (`src/customfields/fieldTypes.mjs`) | done | function text + decimals |
| `customfields/type/Group.js` | `go.customfields.type.Group` | `TYPES.Group` (`src/customfields/types.mjs`) | done | GO.groups.GroupCombo, names in cells/detail |
| `customfields/type/GroupDialog.js` | `go.customfields.type.GroupDialog` | `registerFieldType('Group')` (`src/customfields/fieldTypes.mjs`) | done | no extra items, as ExtJS |
| `customfields/type/Html.js` | `go.customfields.type.Html` | `TYPES.Html` (`src/customfields/types.mjs`) | done | GO.form.HtmlEditor, sanitized detail |
| `customfields/type/HtmlDialog.js` | `go.customfields.type.HtmlDialog` | `registerFieldType('Html')` (`src/customfields/fieldTypes.mjs`) | done | no extra items |
| `customfields/type/MultiSelect.js` | `go.customfields.type.MultiSelect` | `TYPES.MultiSelect` (`src/customfields/types.mjs`, `GO.form.Chips` with local `options`) | done | unsortable column as ExtJS |
| `customfields/type/MultiSelectDialog.js` | `go.customfields.type.MultiSelectDialog` | `registerFieldType('MultiSelect')` (`src/customfields/fieldTypes.mjs`, `GO.customfields.SelectOptionsField` flat) | done | sortable option list |
| `customfields/type/Notes.js` | `go.customfields.type.Notes` | `TYPES.Notes` (`src/customfields/types.mjs`) | done | form and detail notes |
| `customfields/type/NotesDialog.js` | `go.customfields.type.NotesDialog` | `registerFieldType('Notes')` (`src/customfields/fieldTypes.mjs`) | done | form/detail notes text areas |
| `customfields/type/Number.js` | `go.customfields.type.Number` | `TYPES.Number` (`src/customfields/types.mjs`) | done | decimals, right aligned column; detail and cell in the user's number format (Format.mjs formatNumber()) |
| `customfields/type/NumberDialog.js` | `go.customfields.type.NumberDialog` | `registerFieldType('Number')` (`src/customfields/fieldTypes.mjs`) | done | decimals + default |
| `customfields/type/OptionDialog.js` | `go.customfields.type.OptionDialog` | `GO.customfields.type.OptionDialog` (`src/customfields/type/OptionDialog.mjs`) | done | edit one select option |
| `customfields/type/Select.js` | `go.customfields.type.Select` | `TYPES.Select` (`src/customfields/types.mjs`) | done | tree options flattened into one combo ("A > B"); see TreeSelectField row |
| `customfields/type/SelectDialog.js` | `go.customfields.type.SelectDialog` | `registerFieldType('Select')` (`src/customfields/fieldTypes.mjs`) | done | options card with warning |
| `customfields/type/SelectOptionsTree.js` | `go.customfields.type.SelectOptionsTree` | `GO.customfields.SelectOptionsField` (`src/customfields/SelectOptionsField.mjs`) | done | nested option editor, enable/disable |
| `customfields/type/TemplateField.js` | `go.customfields.type.TemplateField` | `TYPES.TemplateField` (`src/customfields/types.mjs`) | done | read-only server-rendered text |
| `customfields/type/TemplateFieldDialog.js` | `go.customfields.type.TemplateFieldDialog` | `registerFieldType('TemplateField')` (`src/customfields/fieldTypes.mjs`) | done | template text + doc link |
| `customfields/type/Text.js` | `go.customfields.type.Text` | `TYPES.Text` + `baseConfig` (`src/customfields/types.mjs`), `src/customfields/conditions.mjs` | done | maxLength, validationRegex, hint, prefix/suffix in label, conditional required/hidden parsed not eval'd |
| `customfields/type/TextArea.js` | `go.customfields.type.TextArea` | `TYPES.TextArea` (`src/customfields/types.mjs`) | done | one-line cell |
| `customfields/type/TextAreaDialog.js` | `go.customfields.type.TextAreaDialog` | `registerFieldType('TextArea')` (`src/customfields/fieldTypes.mjs`) | done | no extra items |
| `customfields/type/TextDialog.js` | `go.customfields.type.TextDialog` | `registerFieldType('Text')` (`src/customfields/fieldTypes.mjs`) | done | default + maximum length |
| `customfields/type/TreeSelectField.js` | `go.customfields.type.TreeSelectField` | `TYPES.Select` (`src/customfields/types.mjs`) | partial | ExtJS shows one cascading combo per tree level; neo one flat combo with path labels (works, different UX) |
| `customfields/type/User.js` | `go.customfields.type.User` | `TYPES.User` (`src/customfields/types.mjs`) | done | GO.PrincipalCombo, names in cells/detail |
| `customfields/type/UserDialog.js` | `go.customfields.type.UserDialog` | `registerFieldType('User')` (`src/customfields/fieldTypes.mjs`) | done | no extra items, as ExtJS |
| `customfields/type/YesNo.js` | `go.customfields.type.YesNo` | `TYPES.YesNo` (`src/customfields/types.mjs`) | done | 1/-1/null combo |
| `customfields/type/YesNoDialog.js` | `go.customfields.type.YesNoDialog` | `registerFieldType('YesNo')` (`src/customfields/fieldTypes.mjs`) | done | default value |
| `namespaces.js` | Ext.namespace go.* | — | not needed | ExtJS namespaces; neo classes are ES modules |
| `polyfills.js` | Object.assign polyfill | — | not needed | polyfill |
| `util.js` | `go.util`, `go.lookupPrincipal`, `go.print`, `go.reload`, `go.Colors` | function modules (`src/util.mjs`, `src/Format.mjs`, `src/clipboard.mjs`, `src/Mail.mjs`, `src/download.mjs`, `src/print.mjs`, `src/export/exportEntities.mjs`, `src/import/importFile.mjs`) | done | initials/avatar/fileSize/clipboard/mailto/download/print/export/import done; `callto()`, `streetAddress()`, `viewFile()` and `telUrl()` / `streetAddressUrl()` in `src/util.mjs` (new window target: a tel:/maps: link in the page would disconnect it from the shared worker; addressbook ContactDetail uses them); `parseEmail()`, `parseAddress()`, `splitAddresses()` in `src/Mail.mjs` (RecipientCombo.parse and the e-mail composer use them); lookupPrincipal is `lookupPrincipal()` in `src/links/links.mjs` |
| `data/EntityStore.js` | `go.data.EntityStore` | `jmap/Client.mjs` (`src/jmap/Client.mjs`: get, set, queryGet, watch) | done | Entity get/set/query and push are in the client; no client-side entity cache and no Entity/changes merge by design (stores reload on a push) | differs: C1, C2 (`ifInState`), C7; get/set payloads = |
| `data/EntityStoreProxy.js` | `go.data.EntityStoreProxy` | — | not needed | ExtJS plumbing: GO.data.JmapStore.load() runs Entity/query + Entity/get itself | = (query + get, neo in one request) |
| `data/FilterTrait.js` | `go.data.FilterTrait` | `GO.data.JmapStore` (`src/data/JmapStore.mjs`) | done | setFilter() merges named conditions, getJmapFilter() ANDs group values (JmapStore.mjs:104-148) | not reached here; notes run s14 (U1) |
| `data/GroupingStore.js` | `go.data.GroupingStore` | — | not needed | Grouping is groupBy on GO.grid.GridPanel / groupField on GO.list.TextList plus the store's first sorter |
| `data/JmapProxy.js` | `go.data.JmapProxy` | — | not needed | ExtJS proxy plumbing: client.call() and JmapStore do it | = |
| `data/Store.js` | `go.data.Store` | `GO.data.JmapStore` (`src/data/JmapStore.mjs`) | done | remote sort, filter, paging, push reload, scopeKeys; `trackChanges` + `save()` write changed fields with Entity/set update (editor grids); no create/destroy of added or removed records | paging, sort, total =; C6 double query, C7, 26 bug U1 |
| `data/StoreTrait.js` | `go.data.StoreTrait` | `GO.data.JmapStore` (`src/data/JmapStore.mjs`) | done | push watch (`watch`), custom fields via GridPanel customFieldsEntity; relations (`relations`, reload when a related entity changes) | differs: C4 reload on reconnect, C7; selection and scroll kept = |
| `data/Types.js` | `Ext.data.Types.RELATION`, `Ext.data.Types.PROMISE` | `relations` config of `GO.data.JmapStore` (`src/data/JmapStore.mjs`) | partial | RELATION: the store resolves `relations` after Entity/get (a model field without type holds it); PROMISE (any async field) not built: a module fills such fields in its load listener |
| `defaultpermissions/DefaultPermissionsPanel.js` | `go.defaultpermissions.DefaultPermissionsPanel` | `GO.defaultpermissions.DefaultPermissionsPanel` (`src/defaultpermissions/DefaultPermissionsPanel.mjs`) | done | Entity list with intro text, opens ShareWindow |
| `defaultpermissions/ShareWindow.js` | `go.defaultpermissions.ShareWindow` | `GO.defaultpermissions.ShareWindow` (`src/defaultpermissions/ShareWindow.mjs`) | done | SharePanel of defaultAcl, Reset all and Add to all (Acl/reset) |
| `defaultpermissions/SystemSettingsPanel.js` | `go.defaultpermissions.SystemSettingsPanel` | card in `src/systemsettings/cards.mjs` | done | System settings card "Default permissions", admin only (cards.mjs:20) |
| `detail/AddButton.js` | `go.detail.addButton` | `GO.links.AddLinkButton` (`src/links/AddLinkButton.mjs`) | partial | Existing item, e-mail and module linkWindows; `addMenuItems` of the detail's body and cards (GO.detail.Panel#getAddMenuItems(), AddLinkButton `getMenuItems`; ExtJS only documented it); no legacy documenttemplates items |
| `detail/CreateModifyPanel.js` | `go.detail.CreateModifyPanel` | `GO.detail.CreateModifyPanel` (`src/detail/CreateModifyPanel.mjs`) | done | "Info" card as classic 26: two cells, each the user's avatar (name as tooltip, from the default GO.Relations `creator` / `modifier`), the date and the "Created" / "Modified" caption under it (`iconListHtml()` `avatar` row); GO.detail.Panel card `createModify`, and the `history` card without the history module (ExtJS addHistory(); a hand-built detail such as the addressbook ContactDetail takes `GO.detail.Panel.prototype.getCard('history').module`); `setRecord()` for other hosts (legacy user_id / ctime too) |
| `detail/Panel.js` | `go.detail.Panel` | `GO.detail.Panel` (`src/detail/Panel.mjs`) | done | Toolbar, more menu, cards customFields/comments/files/links/history, load(id)/setRecord, watch reload, `relations`; created/modified block see CreateModifyPanel row |
| `detail/Property.js` | `go.detail.Property` | `GO.customfields.DetailPanel` (`src/customfields/DetailFieldsets.mjs`), `GO.detail.PropertyList` | done | Label/value lines of custom fields and details are rendered by DetailFieldsets and PropertyList.setLines() |
| `detail/PropertyList.js` | `go.detail.PropertyList` | `GO.detail.PropertyList` (`src/detail/PropertyList.mjs`) | done | Collapsible card of label/value lines (setLines, setHtml); ExtJS one was only a setValues container |
| `detail/ReadMore.js` | `go.detail.ReadMore` | `GO.detail.ReadMore` (`src/detail/ReadMore.mjs`) | done | text cut at 40rem with a "More" button, CSS only (short text clips the button); `setHtml()` takes trusted HTML; addressbook ContactDetail notes still show in full (module step) |
| `detail/ScrollToTopButton.js` | `go.detail.ScrollToToButton` | `GO.detail.ScrollToTopButton` (`src/detail/ScrollToTopButton.mjs`) | done | toolbar button shown below 30px of scroll; GO.detail.Panel `scrollToTop: true`, other hosts `setScroller(component)` |
| `emailtemplate/GridPanel.js` | `go.emailtemplate.GridPanel` | `GO.emailtemplate.GridPanel` (`src/emailtemplate/GridPanel.mjs`) | done | Search, paste, add, edit/copy/delete per row; Name / Language header sort (JMAP) |
| `emailtemplate/TemplateDialog.js` | `go.emailtemplate.TemplateDialog` | `GO.emailtemplate.TemplateDialog` (`src/emailtemplate/TemplateDialog.mjs`) | done | |
| `emailtemplate/TemplateFieldset.js` | `go.emailtemplate.TemplateFieldset` | `templateItems()` (`src/emailtemplate/templateItems.mjs`) | done | name, language, subject, body, attachments; usable inside a module's own form with a prefix |
| `filter/Condition.js` | `go.filter.Condition` | `GO.filter.FieldSet` (`src/filter/FieldSet.mjs`) | done | A row is filter + value editor (operator combos, see the types rows) or "Sub conditions"; a condition no editor shows (more than one filter, unknown filter) is kept unchanged |
| `filter/Conditions.js` | `go.filter.Conditions` | `GO.filter.FieldSet` (`src/filter/FieldSet.mjs`) | done | Add condition / Add sub group; sub groups are rows that open GO.filter.SubConditionsDialog |
| `filter/FieldSet.js` | `go.filter.FieldSet` | `GO.filter.FieldSet` (`src/filter/FieldSet.mjs`) | done | All / At least one / None (AND / OR / NOT) and the condition rows; value `{operator, conditions}` |
| `filter/FilterAddButton.js` | `go.filter.FilterAddButton` | `GO.filter.FilterPanel` (`src/filter/FilterPanel.mjs`) | done | Add menu Filter / Input field (FilterPanel.mjs:60-64) |
| `filter/FilterCombo.js` | `go.filter.FilterCombo` | — | not needed | Combo of saved EntityFilters; no user in core 26, amd or sf (GO.form.ComboBox entity EntityFilter would do it) |
| `filter/FilterDialog.js` | `go.filter.FilterDialog` | `GO.filter.FilterDialog` (`src/filter/FilterDialog.mjs`) | done | Name + GO.filter.FieldSet, Permissions card (SharePanel, read-only without manage); a Window with cards, not a GO.form.Dialog |
| `filter/FilterGrid.js` | `go.filter.FilterGrid` | `GO.filter.FilterPanel` (`src/filter/FilterPanel.mjs`) | done | Checked saved filters ANDed, Edit/Delete by permissionLevel |
| `filter/FilterPanel.js` | `go.filter.FilterPanel` | `GO.filter.FilterPanel` (`src/filter/FilterPanel.mjs`) | done | Used by sf drivelog, invoices, recruitment |
| `filter/VariableFilterDialog.js` | `go.filter.VariableFilterDialog` | `GO.filter.VariableFilterDialog` (`src/filter/VariableFilterDialog.mjs`) | done | Filter combo and Permissions card; extends GO.filter.FilterDialog |
| `filter/VariableFilterPanel.js` | `go.filter.VariableFilterPanel` | `GO.filter.FilterPanel` (`src/filter/FilterPanel.mjs`) | done | Input fields below the saved filters, values ORed; used by amd/pms; dependent fields: an `entity` filter with `scopeFilter` (ExtJS pms stateFilter.filterParam) offers the entities of `FilterPanel.setScope({vesselId})`, which also clears all input fields (pms resetFilters()); amd pms neo still has to call setScope() |
| `filter/types/date.js` | `go.filter.types.date` | `filterTypes.mjs` (`src/filter/filterTypes.mjs`) | done | Before / after today plus N days, months, years; before / after / equals a date; empty. A saved value the editor can't show ("<-1 week", a range) is kept |
| `filter/types/number.js` | `go.filter.types.number` | `filterTypes.mjs` (`src/filter/filterTypes.mjs`) | done | equals / greater / greater or equal / less / less or equal and a GO.form.NumberField; a range or list is kept |
| `filter/types/select.js` | `go.filter.types.select` | `filterTypes.mjs` (`src/filter/filterTypes.mjs`) | done | `select` type with options |
| `filter/types/string.js` | `go.filter.types.string` | `filterTypes.mjs` (`src/filter/filterTypes.mjs`) | done | contains / equals / starts with / ends with, saved with GO's % wildcards; the "text" filter has none (plain text) |
| `filter/types/subconditions.js` | `go.filter.SubConditionsDialog`, `go.filter.types.subconditions` | `GO.filter.SubConditionsDialog` (`src/filter/types/subconditions.mjs`) | done | A GO.filter.FieldSet in a dialog; the row button (in GO.filter.FieldSet) shows the group as text |
| `filter/variabletypes/date.js` | — (`go.filter.variabletypes.date` = DateRangeField) | `variableField()` (`src/filter/filterTypes.mjs`) | done | GO.form.DateRangeField: one range (ExtJS allows several range chips) |
| `filter/variabletypes/number.js` | `go.filter.variabletypes.number` | `variableField()` (`src/filter/filterTypes.mjs`) | partial | Typed text chips, no operator combo |
| `filter/variabletypes/select.js` | `go.filter.variabletypes.select` | `variableField()` (`src/filter/filterTypes.mjs`) | done | OptionsChips of the options |
| `filter/variabletypes/string.js` | `go.filter.variabletypes.string` | `variableField()` (`src/filter/filterTypes.mjs`) | done | ChipsField, typed text means contains |
| `form/ArrayFieldGrid.js` | `go.form.ArrayFieldGrid` | — | not needed | No user in core 26, amd or sf; GO.form.multiselect.Field covers id arrays |
| `form/AttachmentsField.js` | `go.form.AttachmentsField` | `GO.form.AttachmentsField` (`src/form/AttachmentsField.mjs`) | done | |
| `form/BatchEditDialog.js` | `go.form.BatchEditDialog` | `GO.form.BatchEditDialog` (`src/form/BatchEditDialog.mjs`) | done | With GO.grid.BatchEditButton in the MultiSelectToolbar |
| `form/CheckboxGroup.js` | `go.form.CheckboxGroup` | `GO.form.CheckboxGroup` (`src/form/CheckboxGroup.mjs`) | done | With a `name` one field whose value is the array of the checked options' values (addScalar ids, typed as the options); without a name each option stays its own boolean field (GOUI toggle buttons) |
| `form/Chips.js` | `go.form.ChipsView`, `go.form.Chips` | `GO.form.Chips` (`src/form/Chips.mjs`) | done | Entity ids as chips, setJmapFilter(); the menu stays attached to the field: below, else above, else shrunk to the larger side (`GO.menu.List.dropDownMaxHeight()`; neo put a list that fits neither side beside the field, at the top of the page) |
| `form/ComboBox.js` | `go.form.ComboBox` | `GO.form.ComboBox` (`src/form/ComboBox.mjs`) | done | JMAP paging, id value, createDialog "+" |
| `form/ComboBoxReset.js` | `go.form.ComboBoxReset` | `GO.form.ComboBox` (`src/form/ComboBox.mjs`) | done | Clear trigger is neo Text `clearable`; createDialog "+" is GO.form.ComboBoxCreateTrigger |
| `form/DateField.js` | `go.form.DateField`, overrides of Ext.DatePicker / Ext.form.DateField | `GO.form.DateField` (`src/form/DateField.mjs`) | done | Text input in the user's date format (also Y-m-d and a two digit year, ExtJS altFormats), picker weeks start on the user's first weekday, value "Y-m-d", min/max checked |
| `form/DateRangeField.js` | `go.form.DateRangeField`, `go.form.DateRangeFieldYearMenu` | `GO.form.DateRangeField` (`src/form/DateRangeField.mjs`) | done | Presets incl. earlier years and custom range; used by history |
| `form/DateTimeField.js` | `go.form.DateTimeField` | `GO.form.DateTimeField` (`src/form/DateTimeField.mjs`) | done | With time zone handling |
| `form/Dialog.js` | `go.form.Dialog` | `GO.form.Dialog` (`src/form/Dialog.mjs`) | done | Cards, custom fields, share card, links, Apply, discard prompt; no redirectOnSave by design | differs: C5 no warning on a change elsewhere |
| `form/DurationField.js` | `go.form.DurationField` | `GO.form.DurationField` (`src/form/DurationField.mjs`) | done | |
| `form/EntityPanel.js` | `go.form.EntityPanel` | `GO.form.EntityPanel` (`src/form/EntityPanel.mjs`) | done | |
| `form/FileButtonField.js` | `go.form.FileButtonField` | `GO.form.BlobField` (`src/form/BlobField.mjs`) | done | pdftemplate logo |
| `form/FileField.js` | `go.form.FileField` | `GO.form.BlobField`, `GO.form.ImageField` (`src/form/`) | done | Upload field of system settings |
| `form/FormContainer.js` | `go.form.FormContainer` | `GO.form.FormContainer` (`src/form/FormContainer.mjs`) | done | |
| `form/FormGroup.js` | `go.form.FormGroup`, `go.form.FormGroupItemContainer` | `GO.form.FormGroup` (`src/form/FormGroup.mjs`) | done | Rows per value, drag sort |
| `form/GridField.js` | `go.form.GridField` | `GO.form.GridField` (`src/form/GridField.mjs`) | done | Editable grid as one form field (array of rows), add / remove rows, or rows edited in a dialog (`rowDialog`), dragged (`sortable`) and searched (`searchFields`); no `mapKey`, no `hint`; imapauthenticator and ldapauthenticator use GO.form.FormGroup rows instead |
| `form/HtmlEditor.js` | `go.form.HtmlEditor` | `GO.form.HtmlEditor` (`src/form/HtmlEditor.mjs`) | done | inherits the legacy editor: tables, image/table resize and font size ± are in the neo editor (see legacy form/HtmlEditor.js); font family stays off as in legacy (`enableFont: false`); amd pms JobDialog uses it |
| `form/HtmlEditorPlugins.js` | `go.form.HtmlEditor.emojiPlugin` | `GO.form.HtmlEditorEmojiPlugin` (`src/form/HtmlEditorEmojiPlugin.mjs`) | done | emoji toolbar button, opens GO.menu.EmojiMenu and inserts at the caret; e-mail composer and demo `#dev/form/HtmlField` |
| `form/ImageField.js` | `go.form.ImageField` | `GO.form.ImageField` (`src/form/ImageField.mjs`) | done | | = (c13) |
| `form/IntervalField.js` | `go.form.IntervalField` | — | not needed | ISO period number + unit; no user in core 26, amd or sf |
| `form/KeyValueEditorGrid.js` | `go.form.KeyValueEditorGrid` | — | not needed | No user in core 26, amd or sf |
| `form/LanguageCombo.js` | `go.form.LanguageCombo` | `GO.form.LanguageCombo` (`src/form/LanguageCombo.mjs`) | done | LocalCombo over `Neo.config.goLanguages`; a stored code the list lacks stays the value (added as an option, as the classic combo kept it); replaces the inline copies in templateItems, LookAndFeelPanel, pdftemplate TemplateDialog, system settings GeneralPanel and addressbook ContactDialog; amd/suppliers can use it |
| `form/MultiEntityDialog.js` | `go.form.MultiEntityDialog` | — | not needed | No user in core 26, amd or sf |
| `form/NumberField.js` | `go.form.NumberField` | `GO.form.NumberField` (`src/form/NumberField.mjs`) | done | Text input in the user's decimal/thousand separators, `decimals`, `minValue`/`maxValue`, `multiplier`; value Number or null. Modules still on neo.mjs Number (amd/sf catalog, certificates, invoices, pms, tanks) switch when they are assembled |
| `form/PasswordGeneratorField.js` | `go.form.PasswordGeneratorField` | `GO.form.PasswordGeneratorField` (`src/form/PasswordGeneratorField.mjs`) | done | Password field with a generate trigger: fills `length` (12) chars, copies to the clipboard (shows it when the copy fails), fires `generated`; users / usersettings keep their generate button that also fills the confirmation; for sf/ntfy |
| `form/PasteButtonField.js` | `go.form.PasteButtonField` | `GO.form.PasteButtonField` (`src/form/PasteButtonField.mjs`) | done | Text field with a paste trigger (clipboard read through the ClipboardWriter addon, `readText()` of `src/clipboard.mjs`); otp EnableAuthenticatorDialog verify field |
| `form/RadioGroup.js` | `go.form.RadioGroup` | `GO.form.RadioGroup` (`src/form/RadioGroup.mjs`) | done | One value of the checked option (option type kept, null is an option, loaded "1" matches 1), `vertical`, `required` with an error line; ExtJS items {boxLabel, inputValue} are options {label, value}. amd formbuilder RadioGroupField can switch to it |
| `form/RecipientCombo.js` | `go.form.RecipientCombo` | `GO.form.RecipientCombo` (`src/form/RecipientCombo.mjs`) | done | Chips with RecipientPicker |
| `form/RecurrenceField.js` | `go.form.RecurrenceField` | `GO.form.RecurrenceField` (`src/form/RecurrenceField.mjs`) | done | Presets + RecurrenceDialog |
| `form/RecurrenceFieldset.js` | `go.form.RecurrenceFieldset` | — | not needed | Legacy recurrence fieldset; no user in core 26, amd or sf; GO.form.RecurrenceField replaces it |
| `form/SelectField.js` | `go.form.SelectField` | `GO.form.SelectField` (`src/form/SelectField.mjs`) | done | |
| `form/StoreField.js` | `go.form.StoreField` | — | not needed | No user in core 26, amd or sf |
| `form/Switch.js` | `go.form.Switch` | `GO.form.Switch` (`src/form/Switch.mjs`) | done | neo.mjs Switch with the GO.form.BoolCheckBox value (true / false, a loaded 1 switches on); for amd/pms |
| `form/TimeField.js` | `go.form.TimeField` | `GO.form.TimeField` (`src/form/TimeField.mjs`) | done | Text input in the user's time format; value seconds (default, ExtJS asInteger), minutes (`inMinutes`) or "H:i:s" (`asInteger: false`) |
| `form/multiselect/Field.js` | `go.form.multiselect.Field` | `GO.form.multiselect.Field` (`src/form/multiselect/Field.mjs`) | partial | Values keep their id type; `idField` gives record-shaped values that keep their other properties (ExtJS idField, imapauthenticator groupId); still a checkbox list instead of a grid with add/remove |
| `form/multiselect/Window.js` | `go.form.multiselect.Window` | `GO.form.multiselect.Window` (`src/form/multiselect/Window.mjs`) | done | ask() resolves the checked ids in their type, or idField records |
| `grid/ColumnRenderers.js` | `go.grid.ColumnRenderers` | `GO.grid.ColumnRenderers` (`src/grid/ColumnRenderers.mjs`) | done | check, currency, yesNo, coloredYesNo, dateExpired, duration, countryCode, Text as neo renderers `({value, column})`; avatarFn left out (avatarHtml() in Format.mjs) |
| `grid/DateColumn.js` | `go.grid.DateColumn`, `go.grid.NumberColumn`, `go.grid.ValutaColumn` | `GO.grid.DateColumn`, `NumberColumn`, `ValutaColumn` (`src/grid/DateColumn.mjs`) | done | GridPanel `type: 'datecolumn' / 'numbercolumn' / 'valutacolumn'` in the user's formats; dateOnly, shortDate (user's "Short date in lists"), decimals |
| `grid/EditorGridPanel.js` | `go.grid.EditorGridPanel`, override of Ext.grid.EditorGridPanel | `GO.grid.GridPanel` `cellEditing: true` + `GO.grid.CellEditing` (`src/grid/CellEditing.mjs`) | done | neo's cell editing with GO fields and combo editors as `editor`; `mayEditCell` (beforeedit), `afterEdit` event (afteredit); ActionTable still covers the core check-column lists (groups, permissions, settings) |
| `grid/GridPanel.js` | `go.grid.GridPanel` | `GO.grid.GridPanel` (`src/grid/GridPanel.mjs`), default entity list `GO.grid.EntityList` (`src/grid/EntityList.mjs`) | done | Grid with state of hidden columns, widths, order, sort and group, custom field columns, groupBy, entity actions, GridTrait; GO.grid.EntityList is ListToolbar + GridPanel + Add by create permission + export (2026-11-29), modules not switched to it yet; header text starts where the cells' text starts (same inset dp(8), dp(16) on the grid's first column by `aria-colindex` and right of a region's last, also compact; an unsorted right aligned header ends with its cells, except the last column's next to the ⋮, a centred one is centred; e2e `gridInsets.spec.mjs`). After a live density switch the body takes the header's column widths a moment later |
| `grid/GridTrait.js` | `go.grid.GridTrait` | `GO.grid.GridTrait` mixin (`src/grid/GridTrait.mjs`) in `GO.grid.GridPanel` and `GO.list.TextList` / `CheckList` (so `GO.NavGrid`), plus `GO.grid.ListToolbar`, `GO.grid.MultiSelectToolbar` | done | total count (`totalDisplay`), Show more (`showMore`: grid footer button, list item), next row after delete + `navigate`, `navigate` when the arrow keys rest (`navigateOnRowClick`; GO.grid.RowSelectionModel arrows move a single selection), select-all API; GridPanel: group by from the header menu (`enableGrouping`), sort, column order (header drag) and group in the GOUI state, custom field columns, deleteKey/enterKey, ctrl+A not ported (neo's selection model owns the keys) |
| `grid/GridView.js` | `go.grid.GridView` | `GO.grid.GridPanel` (`src/grid/GridPanel.mjs`) | done | Row ⋮ via rowMenuColumn(); "N items" with `totalDisplay` (the classic tab over the bottom right corner; in the footer bar with `showMore`); row color of a custom field select option with render mode "row" (`customfields/types.mjs` rowStyle()); render mode "cell" (colored cell) not ported |
| `grid/GroupingView.js` | `go.grid.GroupingView` | `GO.grid.GridPanel` groupBy / enableGrouping, `GO.list.TextList` groupField | partial | Group headers, group by from the header menu; the ExtJS "totals" are its totalDisplay (`totalDisplay`, done); no collapsing groups |
| `grid/SelectAllCheckBox.js` | `go.grid.SelectAllCheckbox` | `GO.grid.SelectAllCheckbox` (`src/grid/SelectAllCheckBox.mjs`) | done | for any GridTrait host (multiSelect GridPanel, CheckList); `grid` = component or reference, `selectFirst`; GO.NavGrid keeps its own box (checks outlive reloads) |
| `grid/editor/ComboColumn.js` | `go.grid.editor.ComboColumn` | — | not needed | Editor-grid combo column; no user in core 26, amd or sf; comes with cell editing if needed |
| `grid/plugin/Sortable.js` | `go.grid.plugin.Sortable` | `enableDragDrop()` + `dropIndex()` (`src/component/dragDrop.mjs`) | done | Drag sort of rows (customfields EntityDialog, module sorting) |
| `groups/GroupCombo.js` | `go.groups.GroupCombo`, `go.groups.GroupComboReset` | `GO.groups.GroupCombo` (`src/groups/GroupCombo.mjs`) | done | Group combo sorted by name; the Reset variant is the same combo with neo.mjs Clear trigger (form/field/trigger/Clear.mjs) |
| `groups/GroupDialog.js` | `go.groups.GroupDialog` | `GO.groups.GroupDialog` (`src/groups/GroupDialog.mjs`) | done | name, members (checked first), SharePanel acl, admin modules tab saved after the group |
| `groups/GroupMemberWindow.js` | `go.groups.GroupMemberWindow` | `GO.groups.GroupMemberWindow` (`src/groups/GroupMemberWindow.mjs`) | done | members with search, opened from SharePanel "View members" |
| `groups/GroupModuleGrid.js` | `go.groups.GroupModuleGrid` | `GO.groups.GroupModuleGrid` (`src/groups/GroupModuleGrid.mjs`) | done | module check per row plus module rights as checks; saved as Module.permissions |
| `groups/GroupUserGrid.js` | `go.groups.GroupUserGrid` | `GO.groups.GroupUserGrid` (`src/groups/GroupUserGrid.mjs`) | done | Principal check list (GO.form.multiselect.Field); GroupDialog members and GroupMemberWindow (2026-12-07) |
| `groups/ModulePermissionCombo.js` | `go.groups.ModulePermissionCombo` | — | not needed | rights are checkboxes in GO.groups.GroupModuleGrid; no other user |
| `groups/SystemSettingsGroupGrid.js` | `go.groups.SystemSettingsGroupGrid` | `GO.groups.SystemSettingsGroupGrid` (`src/groups/SystemSettingsGroupGrid.mjs`) | done | mayChangeGroups card, first members, edit/delete, group defaults for admins |
| `import/ColumnSelectDialog.js` | `go.import.ColumnSelectDialog` | `GO.import.ColumnSelectDialog` (`src/import/ColumnSelectDialog.mjs`) | done | exportColumns check list with saved presets (SpreadSheetExport); ExtJS had no column reordering either |
| `import/CsvMappingDialog.js` | `go.import.CsvMappingDialog` | `GO.import.CsvMappingDialog` (`src/import/CsvMappingDialog.mjs`) | done | mapping, fixed values (MappingEditor), formats, update existing by, saved column profiles; plus ImportFileDialog |
| `import/SpreadSheetExportGrid.js` | `go.import.SpreadSheetExportGrid` | `GO.import.ColumnSelectDialog` (`src/import/ColumnSelectDialog.mjs`) | done | part of GO.import.ColumnSelectDialog (its check list) |
| `layout/ResponsiveLayout.js` | `go.layout.ResponsiveLayout` | — | not needed | replaced by GO.modules.ModulePanel go-mobile-cards (CSS breakpoints, activatePanel()); no generic narrow layout for other containers |
| `license/LicenseDialog.js` | `go.license.LicenseDialog` | `GO.license.LicenseDialog` (`src/license/LicenseDialog.mjs`) | done | key entry, decline, reload after save; opened from user menu and Modules "Trial license" |
| `links/CreateLinkButton.js` | `go.links.CreateLinkButton` | `GO.links.CreateLinkButton` (`src/links/CreateLinkButton.mjs`) | done | pending links of a new entity with GO.links.CreateLinkField, created after save by GO.form.Dialog |
| `links/CreateLinkWindow.js` | `go.links.CreateLinkWindow` | `GO.links.CreateLinkWindow` (`src/links/CreateLinkWindow.mjs`) | done | Search entity picker with the link types on the left (`GO.links.EntityGrid`), search while typing, sort by name / id / modified (the LinkGrid columns), multi select; `showDescription` adds the link description (AddLinkButton passes it to `createLinks()`), `singleSelect` keeps one row (double click adds) |
| `links/EditLinkDialog.js` | `go.links.EditLinkDialog` | `GO.links.EditLinkDialog` (`src/links/EditLinkDialog.mjs`) | done | `EditLinkDialog.edit(owner, link)`: a TextPrompt (max 190) saving `Link/set` update; the edit icon of `renderLinks(items, {edit: true})` rows in GO.links.LinkBrowser |
| `links/EntityCombo.js` | `go.links.EntityCombo` | `linkFilterEntities()` (`src/links/linkTypes.mjs`) | done | linkFilterEntities() in src/links/linkTypes.mjs feeds the "Has links to..." filter (src/filter/filterTypes.mjs): core types and the ModuleRegistry `linkTypes` of the modules the user has |
| `links/EntityGrid.js` | `go.links.EntityGrid` | `GO.links.EntityGrid` (`src/links/EntityGrid.mjs`) | done | check list of `linkTypeOptions()` (contacts and organizations apart), `entitiesChange {entities}` = Search `entities` filter; in CreateLinkWindow, LinkBrowser (`matchesEntities()` on loaded links) and the header SearchField. Types: `linkTypes.mjs` core table plus ModuleRegistry `linkTypes` |
| `links/FilterLinkEntityCombo.js` | `go.links.FilterLinkEntityCombo` | "Has links to" filter type (`src/filter/filterTypes.mjs`) | done | "Has links to..." filter type in src/filter/filterTypes.mjs (FilterPanel); ExtJS used by addressbook; options from linkFilterEntities() (core and module `linkTypes`) |
| `links/LinkBrowser.js` | `go.links.LinkBrowser` | `GO.links.LinkBrowser` (`src/links/LinkBrowser.mjs`) | partial | grouped by type, type list on the left (EntityGrid), search, add, edit description, unlink, open; missing the preview pane (item opens in its module instead) |
| `links/LinkBrowserMenuItem.js` | `go.links.LinkBrowserMenuItem`, `go.links.LinkBrowserButton` | `GO.links.LinkBrowserButton` (`src/links/LinkBrowserButton.mjs`) | done | button with link count opens LinkBrowser; no menu item variant (a menu handler can open LinkBrowser directly) |
| `links/LinkDetailWindow.js` | `go.links.LinkDetailWindow` | `GO.links.LinkDetailWindow` (`src/links/LinkDetailWindow.mjs`) | done | `LinkDetailWindow.open({appName, windowId, entity, entityId})` shows the GO.detail.Panel a module registers under ModuleRegistry `detailViews` (notes, tasks); home button and Edit open the item in its module, Delete deletes and closes; null when no module registers one. Demo `#dev/core/Links` |
| `links/LinkGrid.js` | `go.links.LinkGrid` | results of `GO.links.CreateLinkWindow` | done | the Search result list of CreateLinkWindow with its sort button (name, id, modified at); GO.search.SearchField keeps newest first like ExtJS's search panel |
| `links/LinksDetailPanel.js` | `go.links.DetailPanel`, `go.links.getDetailPanels` | `GO.links.DetailPanel` (`src/links/DetailPanel.mjs`) | done | per-type link cards with extra filters; getDetailPanels() = GO.links.LinkCards + ModuleRegistry linkDetailCards |
| `login/BaseLoginPanel.js` | `go.login.BaseLoginPanel` | `GO.login.AuthenticatorPanel` (`src/login/AuthenticatorPanel.mjs`) | done | base of authenticator cards registered via ModuleRegistry loginPanels (otp uses it) |
| `login/DomainCombo.js` | `go.login.DomainCombo` | `GO.systemsettings.AuthenticationPanel` (`src/systemsettings/AuthenticationPanel.mjs`) | done | default domain field from session.auth.domains, hidden without domains; `client.reloadAuthDomains()` (event `authDomains`) refreshes it after each load, save and delete of an `EntityListPanel` with `authDomains: true` (IMAP and LDAP server lists) |
| `login/ForcePasswordChangePanel.js` | `go.login.ForcePasswordChangePanel` | `GO.login.ForcePasswordChangePanel` (`src/login/ForcePasswordChangePanel.mjs`) | done | core login step `forcepasswordchange`, found by LoginView without a module (`CORE_LOGIN_PANELS`); LoginView adds the login's password as `currentPassword` when it sends the step |
| `login/ForgotDialog.js` | `go.login.ForgotDialog` | `GO.view.LoginView` (`apps/go/view/LoginView.mjs`) | done | forgot card in apps/go/view/LoginView.mjs (api/auth.php action forgotten) |
| `login/LanguageCombobox.js` | `go.login.LanguageCombobox` | `GO.view.LoginView` (`apps/go/view/LoginView.mjs`) | done | language menu top right in apps/go/view/LoginView.mjs |
| `login/LoginDialog.js` | `go.login.LoginDialog` | `GO.view.LoginView` (`apps/go/view/LoginView.mjs`) | done | "Login required" window in apps/go/view/LoginView.mjs |
| `login/LoginPanel.js` | `go.login.LoginPanel` | `GO.view.LoginView` (`apps/go/view/LoginView.mjs`) | done | logo, language, powered by, 2FA token flow, the login message of System settings (`Neo.config.goLoginMessage`, sanitised) below the window |
| `login/RecoveryDialog.js` | `go.login.RecoveryDialog` | `GO.view.LoginView` (`apps/go/view/LoginView.mjs`) | done | recover card (#recover/hash) in apps/go/view/LoginView.mjs |
| `login/UsernamePanel.js` | `go.login.UsernamePanel` | `GO.view.LoginView` (`apps/go/view/LoginView.mjs`) | done | username/password/remember card in apps/go/view/LoginView.mjs |
| `menu/EmojiMenu.js` | `go.menu.EmojiMenu` | `GO.menu.EmojiMenu` (`src/menu/EmojiMenu.mjs`) | done | the ExtJS emoji set as a grid menu, `emojiSelect` {emoji}; `EmojiMenu.showAt()` |
| `menu/StoreMenu.js` | `go.menu.StoreMenu` | `GO.menu.StoreMenu` (`src/menu/StoreMenu.mjs`) | done | entity/filter/sort/properties or a `loader`, loads on the first show, `itemConfig(record, index)` (ExtJS createitem), `recordClick` {record, index}, `load` {records}, `reload()`; stays open while its items replace "Loading..."; GO.menu.List now takes icons, badges, images and details of items set later too |
| `modules/GroupRights.js` | `go.modules.GroupRights` | `GO.modules.GroupRights` (`src/modules/GroupRights.mjs`) | done | per-group module rights dialog from the Modules card |
| `modules/ModulePanel.js` | `go.modules.ModulePanel` | `GO.modules.ModulePanel` (`src/modules/ModulePanel.mjs`) | partial | 3-column layout, splitter state, phone/medium modes, exportMenuItem(); the center list a module drops in is GO.grid.EntityList (2026-11-29, see GridPanel.js row); routing is ModuleRegistry routes |
| `modules/ModuleSortWindow.js` | `go.modules.ModuleSortWindow` | `GO.modules.ModuleSortWindow` (`src/modules/ModuleSortWindow.mjs`) | done | drag sort of module order |
| `modules/SystemSettingsModuleGrid.js` | `go.modules.SystemSettingsModuleGrid` | `GO.modules.SystemSettingsModuleGrid` (`src/modules/SystemSettingsModuleGrid.mjs`) | done | All/Installed/Available/System filter, install/enable/disable/delete, permissions, sorting, trial license, search (ModuleTiles) |
| `oauth/ClientDialog.js` | `go.oauth.ClientDialog` | `GO.oauth.ClientDialog` (`src/oauth/ClientDialog.mjs`) | done | with GO.oauth.RedirectUriField |
| `oauth/ClientGrid.js` | `go.oauth.ClientGrid` | `GO.oauth.SystemSettingsPanel` (`src/oauth/SystemSettingsPanel.mjs`) | done | an GO.systemsettings.EntityListPanel of OauthClient |
| `oauth/SystemSettingsPanel.js` | `go.oauth.SystemSettingsPanel` | `GO.oauth.SystemSettingsPanel` (`src/oauth/SystemSettingsPanel.mjs`) | done | card oauth2 in systemsettings/cards.mjs |
| `panels/ScrollLoader.js` | `go.panels.ScrollLoader` | — | not needed | GO.grid.GridPanel calls store.loadMore() on scrollEdge while the JmapStore has scrollLoad | = (c02) |
| `pdftemplate/BlocksField.js` | `go.pdftemplate.BlocksField` | `GO.pdftemplate.TemplateDialog` (`src/pdftemplate/TemplateDialog.mjs`) | done | content blocks tab (Add block, type, align, size) inside GO.pdftemplate.TemplateDialog |
| `pdftemplate/GridPanel.js` | `go.pdftemplate.GridPanel` | `GO.pdftemplate.GridPanel` (`src/pdftemplate/GridPanel.mjs`) | done | subclass of GO.emailtemplate.GridPanel for PdfTemplate |
| `pdftemplate/TemplateDialog.js` | `go.pdftemplate.TemplateDialog` | `GO.pdftemplate.TemplateDialog` (`src/pdftemplate/TemplateDialog.mjs`) | done | page, stationery PDF, logo, margins, header/footer, blocks; stays open after save |
| `permissions/AclOverviewGrid.js` | `go.permissions.AclOverviewGrid` | `GO.permissions.AclOverviewDialog` (`src/permissions/AclOverviewDialog.mjs`) | done | permissions overview with filters and 2000-row limit notice |
| `permissions/SharePanel.js` | `go.permissions.SharePanel` | `GO.permissions.SharePanel` (`src/permissions/SharePanel.mjs`) | done | groups/users with levels (read..manage), show all/selected, View members, " and {count} more" |
| `permissions/ShareWindow.js` | `go.permissions.ShareWindow` | — | not needed | no core 26 user found; a GO.form.Dialog with GO.permissions.SharePanel (as GroupDialog does) covers it; not to be confused with GO.defaultpermissions.ShareWindow |
| `search/Panel.js` | `go.search.Panel` | `GO.search.SearchField` (`src/search/SearchField.mjs`) | done | results panel is part of SearchField, with the link types (GO.links.EntityGrid) left of the results |
| `search/SearchCombo.js` | `go.search.SearchCombo` | — | not needed | no core 26 user found; GO.links.CreateLinkField / GO.form.ComboBox on entity Search covers a module that needs one |
| `search/SearchEmailCombo.js` | `go.search.SearchEmailCombo` | — | not needed | no core 26 user found; GO.form.RecipientCombo picks e-mail addresses |
| `search/SearchField.js` | `go.search.SearchField` | `GO.search.SearchField` (`src/search/SearchField.mjs`) | done | header search, search while typing, latest changes on empty Enter, resolveRoute, extraResults |
| `smtp/AccountCombo.js` | `go.smtp.AccountCombo` | `GO.smtp.AccountCombo` (`src/smtp/AccountCombo.mjs`) | done | |
| `smtp/AccountDialog.js` | `go.smtp.AccountDialog` | `GO.smtp.AccountDialog` (`src/smtp/AccountDialog.mjs`) | done | host, encryption, verify cert, from, rate limit, permissions, send test message |
| `smtp/GridPanel.js` | `go.smtp.GridPanel` | `GO.smtp.GridPanel` (`src/smtp/GridPanel.mjs`) | done | |
| `systemsettings/AppearancePanel.js` | `go.systemsettings.AppearancePanel` | `GO.systemsettings.AppearancePanel` (`src/systemsettings/AppearancePanel.mjs`) | done | logoId, logoIdDark, colours |
| `systemsettings/AuthAllowGroupGrid.js` | `go.systemsettings.AuthAllowGroupGrid` | `GO.systemsettings.AuthAllowGroupGrid` (`src/systemsettings/AuthAllowGroupGrid.mjs`) | done | group + IP pattern rows with GO.systemsettings.AuthAllowGroupDialog |
| `systemsettings/AuthenticationPanel.js` | `go.systemsettings.AuthenticationPanel` | `GO.systemsettings.AuthenticationPanel` (`src/systemsettings/AuthenticationPanel.mjs`) | done | all ExtJS fields present (password, inactivity logout, app passwords, ActiveSync, API/CORS, allowed groups) |
| `systemsettings/Dialog.js` | `go.systemsettings.Dialog` | `GO.systemsettings.Dialog` (`src/systemsettings/Dialog.mjs`) | done | core cards (cards.mjs) plus module systemSettings panels, routable item ids, save of all panels |
| `systemsettings/GeneralPanel.js` | `go.systemsettings.GeneralPanel` | `GO.systemsettings.GeneralPanel` (`src/systemsettings/GeneralPanel.mjs`) | done | title, URL, language, maintenance mode, login message |
| `systemsettings/NotificationsPanel.js` | `go.systemsettings.NotificationsPanel` | `GO.systemsettings.NotificationsPanel` (`src/systemsettings/NotificationsPanel.mjs`) | done | system e-mail and SMTP incl. timeout and verify certificate |
| `systemsettings/Panel.js` | `go.systemsettings.Panel` | `GO.systemsettings.Panel` (`src/systemsettings/Panel.mjs`) | done | base of settings cards |
| `systemsettings/SearchPanel.js` | `go.systemsettings.SearchPanel` | `GO.systemsettings.SearchPanel` (`src/systemsettings/SearchPanel.mjs`) | done | 'search' card in CORE_CARDS (admins); a checkbox per link type of the user's modules (`searchEntities()` in `src/links/linkTypes.mjs`), saves the unchecked ones as searchExcludedEntities and keeps excluded entities it offers no checkbox for; the server filters Search/query itself |
| `toolbar/SearchButton.js` | `go.toolbar.SearchField`, `go.toolbar.SearchButton` | `GO.toolbar.SearchButton` (`src/toolbar/SearchButton.mjs`) | done | overlay search button; store binding and name:value filters are in GO.grid.ListToolbar searchFilters + parseQuery() (src/filter/filterTypes.mjs) |
| `toolbar/TitleItem.js` | `go.toolbar.TitleItem` | — | not needed | a plain text component in the toolbar (GO.component.TableTitle for list titles) |
| `tools/SystemSettingsTools.js` | `Ext.ux.IFrameComponent`, `go.tools.SystemSettingsTools` | `GO.tools.SystemSettingsTools` (`src/tools/SystemSettingsTools.mjs`) | done | all maintenance scripts; output opens in a new tab instead of an iframe |
| `tree/EntityLoader.js` | `go.tree.EntityLoader` | `entityLoader()` (`src/tree/EntityLoader.mjs`) | done | a nodeProvider factory for GO.tree.TreePanel: entity, filter (object or parent => filter), sort, properties, limit (paging), text, node(data, parent) extras; node ids '<entity>-<id>'; demo `#dev/menu/StoreMenu` |
| `tree/Node.js` | `go.tree.Node` | `GO.tree.TreePanel` (`src/tree/TreePanel.mjs`) | done | plain node objects {id, text, icon, check, children, badge}; secondaryText = badge |
| `tree/TreeNodeUI.js` | `go.tree.TreeNodeUI` | `GO.tree.TreePanel` (`src/tree/TreePanel.mjs`) | done | node rendering in TreePanel; secondaryIconCls has no counterpart |
| `users/CreateUserAccountPanel.js` | `go.users.CreateUserAccountPanel` | `GO.users.CreateUserWizard` (`src/users/CreateUserWizard.mjs`) | done | account card of the wizard |
| `users/CreateUserPasswordPanel.js` | `go.users.CreateUserPasswordPanel` | `GO.users.CreateUserWizard` (`src/users/CreateUserWizard.mjs`) | done | password card of the wizard |
| `users/CreateUserWizard.js` | `go.users.CreateUserWizard` | `GO.users.CreateUserWizard` (`src/users/CreateUserWizard.mjs`) | done | account, password, groups (default groups); onCreateUserDialog hook for modules |
| `users/SelectDialogPanel.js` | `go.users.SelectDialogPanel` | `GO.view.RecipientPicker` (`src/view/RecipientPicker.mjs`) | done | users tab with group filter of the "Select people" picker |
| `users/SystemSettingsUserGrid.js` | `go.users.SystemSettingsUserGrid` | `GO.users.SystemSettingsUserGrid` (`src/users/SystemSettingsUserGrid.mjs`) | done | search, disabled users, login as, archive, delete, user defaults, export |
| `users/UserCombo.js` | `go.users.UserCombo` | `GO.PrincipalCombo` (`src/PrincipalCombo.mjs`) | done | principalEntity 'User', name userId, avatar; filters use type 'user' |
| `users/UserDefaultsWindow.js` | `go.users.UserDefaultsWindow` | `GO.users.UserDefaultsWindow` (`src/users/UserDefaultsWindow.mjs`) | done | with GO.users.UserDefaultsPanel |
| `users/UserGrid.js` | `go.users.UserGrid` | `GO.view.RecipientPicker` (`src/view/RecipientPicker.mjs`) | done | its only ExtJS user is SelectDialogPanel; the picker's user grid: stored avatar (`principalAvatarHtml()`), username column (Principal description), total below the rows |
| `users/UserGroupGrid.js` | `go.users.UserGroupGrid` | `GO.users.UserGroupGrid` (`src/users/UserGroupGrid.mjs`) | done | groups check list of a user |
| `usersettings/AccountSettingsPanel.js` | `go.usersettings.AccountSettingsPanel` | `GO.usersettings.AccountSettingsPanel` (`src/usersettings/AccountSettingsPanel.mjs`) | done | all ExtJS field names present (avatar, display name, recovery e-mail, forcePasswordChange, clients, disk) |
| `usersettings/AppPasswordDialog.js` | `go.usersettings.AppPasswordDialog`, `go.usersettings.AppPasswordSecretWindow` | `GO.usersettings.AppPasswordDialog` (`src/usersettings/AppPasswordDialog.mjs`) | done | secret shown with GO.view.SecretDialog |
| `usersettings/AppPasswordsFieldset.js` | `go.usersettings.AppPasswordsFieldset` | `GO.usersettings.AppPasswordsPanel` (`src/usersettings/AppPasswordsPanel.mjs`) | done | |
| `usersettings/LookAndFeelPanel.js` | `go.usersettings.LookAndFeelPanel` | `GO.usersettings.LookAndFeelPanel` (`src/usersettings/LookAndFeelPanel.mjs`) | done | all ExtJS field names present (theme, colour scheme, formats, separators, time zone, holidays, start module) |
| `usersettings/NotificationPanel.js` | `go.usersettings.NoticiationPanel` | `GO.usersettings.NotificationPanel` (`src/usersettings/NotificationPanel.mjs`) | done | ExtJS class name has the typo NoticiationPanel |
| `usersettings/UserSettingsDialog.js` | `go.usersettings.UserSettingsDialog` | `GO.usersettings.UserSettingsDialog` (`src/usersettings/UserSettingsDialog.mjs`) | done | tabs incl. module userSettings panels, current password prompt (GO.PasswordPrompt) |
| `usersettings/VisibleToPanel.js` | `go.usersettings.VisibleToPanel` | `GO.usersettings.VisibleToPanel` (`src/usersettings/VisibleToPanel.mjs`) | done | |
| `util/Autolinker.js` | `Autolinker` (vendor) | `textToHtml()` (`src/Format.mjs`) | done | vendor lib not ported: textToHtml() escapes, links URLs (scheme or www.) and e-mail addresses with a small regex, nl2br; no phone / hashtag links |
| `util/Cookies.js` | `go.util.Cookies` | — | not needed | no module user found; the neo app worker has no document.cookie, client state lives in GO.main.addon.Preferences / WindowStorage |
| `util/Filters.js` | `go.util.Filters` | `parseQuery()` (`src/filter/filterTypes.mjs`) | done | parseQuery() in src/filter/filterTypes.mjs (name:value syntax, wildcards, normalize) |
| `util/Format.js` | `go.util.Format` | `src/Format.mjs`, `src/DateUtil.mjs` | done | dates, time zones, fileSize, escapeHtml, number / valuta (user's separators and currency, client.setUser()), duration, durationSplit, timeRemaining, minutes, age; the ExtJS dateFormats / timeFormats stores live in the user settings panel |
| `util/Object.js` | `go.util.Object` | `applyPath`, `fetchPath` (`src/util/Object.mjs`) | done | `a.b`, `list[]` (append), `list[2]`; CsvMappingDialog uses it |
| `util/QuoteStripper.js` | `QuoteStripper` | `QuoteStripper` (`src/util/QuoteStripper.mjs`) | done | splits a mail body into text and quoted part; plain class, no core user yet (email module) |
| `util/SelectDialog.js` | `go.util.SelectDialog` | `GO.view.RecipientPicker` (`src/view/RecipientPicker.mjs`) | done | "Select people" with users/contacts/address list tabs; `singleSelect` (no list tabs, no "Add all results", double click adds) and `searchText` (tabs start searched, SearchButton `showSearch()`) for the email UnknownRecipientsDialog; demo `#dev/core/Recipients` |

## `www/views/Extjs3/javascript`

Paths are relative to `www/views/Extjs3/javascript/`.

| ExtJS file | ExtJS class | neo counterpart | Status | Note |
|---|---|---|---|---|
| `Base64.js` | `GO.util.Base64` | — (atob/btoa, `src/Format.mjs`) | not needed | Browser atob/btoa; only legacy email ExtJS uses it, email neo port does without |
| `BlindPagingToolbar.js` | `GO.BlindPagingToolbar` | — | not needed | Paging without total for legacy GO.grid.SearchPanel; neo grids scroll-load (JmapStore loadMore) |
| `CreateModifyTemplate.js` | `GO.createModifyTemplate` | `GO.detail.Panel` (`src/detail/Panel.mjs`) | not needed | Legacy DisplayPanel XTemplate section, no user; created/modified info is the neo detail panel's job |
| `Cutstring.js` | `CutString` | — | not needed | HTML-aware truncation helper, no user in core or modules; CSS ellipsis / OverflowTooltip instead |
| `Date.js` | `Date.prototype helpers` | `src/DateUtil.mjs`, `src/Format.mjs` | not needed | Ext Date prototype extensions (week start, day diff); neo uses DateUtil/Format, not prototype patches |
| `DialogListeners.js` | `GO.DialogListeners` | — | not needed | Legacy dialog listener registry, no user |
| `Export.js` | `GO.ExportQueryDialog` | `exportEntities()` (`src/export/exportEntities.mjs`) | not needed | Legacy export-query dialog, no user; replaced by JMAP Entity/export |
| `JsonMenu.js` | `GO.menu.JsonMenu` | — | not needed | Menu loaded from a legacy URL; only legacy email ExtJS uses it, email neo port builds its own menus |
| `MainLayout.js` | `GO.MainLayout` | `apps/go/view/MainView.mjs` | partial | Shell, module tabs, search, user menu (Help = `support_link`, About), notifications, routing, system settings, first-run welcome + demo-data prompt (`MainView.welcome()`, `tests/welcome.test.mjs`) done; state on the server like HttpProvider (`src/State.mjs`, 2026-11-29) |
| `ModuleManager.js` | `GO.ModuleManager (GO.moduleManager)` | `src/ModuleRegistry.mjs` | done | Legacy module registry (used by 13 legacy modules' ExtJS); neo modules register via ModuleRegistry.register |
| `NewMenuButton.js` | `GO.NewMenuButton, GO.NewMenuItem` | `MainView.quickAdd()` (`apps/go/view/MainView.mjs`) | not needed | Legacy "New" menu with link dialog, no user; neo top bar Add + quickAdd hook |
| `RecordsContextMenu.js` | `GO.menu.RecordsContextMenu` | — (`GO.grid.GridPanel` rowMenuItems) | not needed | Legacy record context menu, only legacy email ExtJS; neo grid entityActions row menu |
| `SmallPagingToolbar.js` | `GO.SmallPagingToolbar` | — | not needed | Compact paging toolbar for legacy files ExtJS; neo grids/trees scroll-load ("Show more" in TreePanel) |
| `SortableDataView.js` | `net.drasill.plugins.SortableDataView` | `src/board/SortZone.mjs`, `src/component/dragDrop.mjs` | not needed | DataView drag sort plugin, only legacy site ExtJS; neo drag & drop via DragDrop addon / SortZone |
| `TextFieldItem.js` | `Ext.menu.SearchFieldItem` | — | not needed | Text field inside an Ext menu, no user |
| `base/ColumnSelectPanel.js` | `GO.base.ColumnSelectPanel` | `GO.import.ColumnSelectDialog` (`src/import/ColumnSelectDialog.mjs`) | not needed | Part of the legacy export stack (no module user); JMAP export column choice is ColumnSelectDialog |
| `base/ContextMenu.js` | `GO.base.model.ContextMenu` | — | not needed | Legacy model context menu, no user |
| `base/CurrentGridExportDialog.js` | `GO.base.CurrentGridExportDialog` | `exportEntities()` (`src/export/exportEntities.mjs`) | not needed | Legacy grid export, only inside the legacy ExportMenu; replaced by JMAP export |
| `base/ExportMenu.js` | `GO.base.ExportMenu, GO.base.ExportMenuItem` | `exportMenuItem()` (`src/export/exportEntities.mjs`) | not needed | Legacy export menu, no module user; neo exportMenuItem for JMAP grids |
| `base/Form.js` | `GO.base.form.getFormFieldByType` | — | not needed | Maps legacy custom field types to legacy fields, no user; neo `src/customfields/fieldTypes.mjs` |
| `base/QuickEditDialog.js` | `GO.base.QuickEditDialog` | — | not needed | Legacy quick edit via RowEditor, no user |
| `base/SavedExportDialog.js` | `GO.base.SavedExportDialog` | — | not needed | Legacy saved exports, no user outside the legacy ExportMenu |
| `base/SavedExportGrid.js` | `GO.base.SavedExportGrid` | — | not needed | Legacy saved exports, no user outside the legacy ExportMenu |
| `base/SavedExportGridDialog.js` | `GO.base.SavedExportGridDialog` | — | not needed | Legacy saved exports, no user outside the legacy ExportMenu |
| `base/email/EmailEditorAttachmentsView.js` | `GO.base.email.EmailEditorAttachmentsView` | email module neo composer (`modules/email/views/neo/view/composer/`) | not needed | Part of the legacy email composer; email neo port has its own composer, core entry is showComposer() in `src/Mail.mjs` |
| `base/email/EmailEditorPanel.js` | `GO.base.email.EmailEditorPanel` | email module neo composer + `showComposer()` (`src/Mail.mjs`) | not needed | Legacy composer editor used by email ExtJS only; email neo port has ComposerWindow |
| `base/model/BatchEditModelDialog.js` | `GO.base.model.BatchEditModelDialog` | `GO.form.BatchEditDialog` (`src/form/BatchEditDialog.mjs`) | not needed | Legacy batch edit (files ExtJS); neo BatchEditDialog covers JMAP entities |
| `base/model/ImportDialog.js` | `GO.base.model.ImportDialog` | `GO.import.ImportFileDialog`, `GO.import.CsvMappingDialog` (`src/import/`) | not needed | Legacy CSV import, no module user; neo import dialogs over JMAP |
| `base/model/ImportPanel.js` | `GO.base.model.ImportPanel` | `src/import/importFile.mjs` | not needed | Legacy import panel, no user |
| `base/model/multiselect/AddDialog.js` | `GO.base.model.multiselect.addDialog` | `GO.form.multiselect.Window` (`src/form/multiselect/Window.mjs`) | not needed | Legacy many-to-many picker; only via multiselect.panel |
| `base/model/multiselect/Dialog.js` | `GO.base.model.multiselect.dialog` | `GO.form.multiselect.Window` (`src/form/multiselect/Window.mjs`) | not needed | Used by legacy summary ExtJS only; summary has a neo port |
| `base/model/multiselect/Panel.js` | `GO.base.model.multiselect.panel` | `GO.form.multiselect.Field` (`src/form/multiselect/Field.mjs`) | not needed | Legacy many-to-many grid over a legacy controller, used by sync ExtJS (sync neo port exists) |
| `base/tree/TreeLoader.js` | `GO.base.tree.TreeLoader` | `GO.tree.TreePanel` nodeProvider (`src/tree/TreePanel.mjs`) | not needed | Ext TreeLoader with GO error handling (email, files, site ExtJS); neo trees load through nodeProvider |
| `base/util/Format.js` | `GO.util.format` | `src/Format.mjs` | done | fileSize, dates etc. → Format.mjs (fileSize, formatDate, smartDateTime) |
| `base/util/MD5.js` | `GO.base.util.MD5` | — | not needed | MD5 helper, no user |
| `blinkTitle.js` | `GO.blinkTitle` | — | not needed | Blinks document title on new messages, no user; neo Notifications addon / badges |
| `buttons/AddButton.js` | `GO.buttons.AddButton` | — (`GO.grid.ListToolbar` add) | not needed | Legacy add button bound to a legacy grid, no user |
| `buttons/DeleteButton.js` | `GO.buttons.DeleteButton` | — (`GO.grid.GridPanel` entityActions delete) | not needed | Legacy delete button, no user |
| `buttons/QuickEditButton.js` | `GO.buttons.QuickEditButton` | — | not needed | Legacy quick edit button, no user |
| `checker.js` | `GO.Checker (GO.checker)` | `src/alerts/Reminders.mjs`, email neo `checker.mjs` | done | Periodic new-mail/reminder poll (email, files ExtJS); neo: Reminders + push, email neo port has its own checker.mjs |
| `common.js` | `GO.url, GO.request, GO.deleteItems, GO.util.*` | `client.legacy()/legacyUrl()` (`src/jmap/Client.mjs`), `src/Format.mjs`, `src/Mail.mjs`, `src/Popup.mjs` | partial | Legacy RPC, number/date format (`formatNumber()` / `parseNumber()` in the user separators = GO.util.numberFormat / unlocalizeNumber), mailTo, popup covered; missing callTo handler. GO.openHelp not needed: `help_link` is no config property and its only caller is the zpushadmin `helppage` |
| `data/GroupingStore.js` | `GO.data.GroupingStore` | `GO.data.JsonStore` + `GO.grid.GridPanel` groupBy | done | A JsonStore groups like every plain store (groupBy on the grid plus the store's first sorter); 2026-11-29: legacy controller transport and paging are GO.data.JsonStore |
| `data/JsonStore.js` | `GO.data.JsonStore` | `GO.data.JsonStore` (`src/data/JsonStore.mjs`) | done | 2026-11-29: url, baseParams, results/total, sort/dir (sortMap, defaultSort), paging by scroll (load/loadMore, pageSize 0 = all), `meta` (rest of the answer), deleteRecords() (delete_keys, deleteSuccess false throws); email MessageStore, files FolderStore and zpushadmin devices use it; no exportVariables, no customfields columns (classic-only) |
| `data/LiveStore.js` | `GO.data.LiveStore` | — | not needed | Store for legacy LiveGridPanel, no user |
| `data/PrefetchProxy.js` | `GO.data.PrefetchProxy` | — | not needed | Ext proxy plumbing for legacy JsonStore |
| `ext-all-debug.js` | `Ext (ExtJS 3 framework)` | neo.mjs (`node_modules/neo.mjs/src/`) | not needed | Framework itself; neo.mjs replaces it |
| `ext-base-debug.js` | `Ext core / adapter` | neo.mjs | not needed | Framework base; neo.mjs replaces it |
| `ext-locale/ext-lang-af.js` | Ext locale (af) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-am.js` | Ext locale (am) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-bg.js` | Ext locale (bg) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-ca.js` | Ext locale (ca) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-cs.js` | Ext locale (cs) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-da.js` | Ext locale (da) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-de.js` | Ext locale (de) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-el_GR.js` | Ext locale (el_GR) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-en.js` | Ext locale (en) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-en_GB.js` | Ext locale (en_GB) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-es.js` | Ext locale (es) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-et.js` | Ext locale (et) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-fa.js` | Ext locale (fa) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-fi.js` | Ext locale (fi) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-fr.js` | Ext locale (fr) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-fr_CA.js` | Ext locale (fr_CA) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-gr.js` | Ext locale (gr) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-he.js` | Ext locale (he) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-hr.js` | Ext locale (hr) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-hu.js` | Ext locale (hu) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-id.js` | Ext locale (id) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-it.js` | Ext locale (it) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-ja.js` | Ext locale (ja) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-ko.js` | Ext locale (ko) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-lt.js` | Ext locale (lt) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-lv.js` | Ext locale (lv) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-mk.js` | Ext locale (mk) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-nl.js` | Ext locale (nl) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-no_NB.js` | Ext locale (no_NB) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-no_NN.js` | Ext locale (no_NN) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-pl.js` | Ext locale (pl) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-pt.js` | Ext locale (pt) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-pt_BR.js` | Ext locale (pt_BR) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-pt_PT.js` | Ext locale (pt_PT) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-ro.js` | Ext locale (ro) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-ru.js` | Ext locale (ru) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-sk.js` | Ext locale (sk) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-sl.js` | Ext locale (sl) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-sr.js` | Ext locale (sr) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-sr_RS.js` | Ext locale (sr_RS) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-sv_SE.js` | Ext locale (sv_SE) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-th-utf8.js` | Ext locale (th-utf8) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-th.js` | Ext locale (th) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-tr.js` | Ext locale (tr) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-ukr.js` | Ext locale (ukr) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-vn.js` | Ext locale (vn) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-zh_CN.js` | Ext locale (zh_CN) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `ext-locale/ext-lang-zh_TW.js` | Ext locale (zh_TW) | — | not needed | ExtJS widget strings/date formats; neo takes texts from GO language files and formats from user settings |
| `form/ColorField.js` | `GO.form.ColorField` | `GO.form.ColorField` (`src/form/ColorField.mjs`) | done | Six-hex colour field with palette (addressbook, email, tasks) |
| `form/Combo.js` | `GO.form.ComboBox` | `GO.form.ComboBox` (`src/form/ComboBox.mjs`, JMAP or `url`) | done | 2026-11-29: `url` queries a legacy controller over GO.data.JsonStore (typed text as `query`, `baseParams`, scroll paging), a preset id shows `remoteText` / setRemoteText() or its row of the first page; no reloadOnExpand |
| `form/ComboBoxMulti.js` | `GO.form.ComboBoxMulti` | `GO.form.RecipientCombo` (`src/form/RecipientCombo.mjs`) | done | Comma-separated multi-value combo (recipients, search button); neo RecipientCombo |
| `form/ComboReset.js` | `GO.form.ComboBoxReset` | `GO.form.ComboBox` / `GO.form.LocalCombo` | not needed | Combo with a clear trigger (email, files, site ExtJS, sf/ares); neo combos clear by emptying the text |
| `form/DateFieldReset.js` | `GO.form.DateFieldReset` | `GO.form.DateField` (`src/form/DateField.mjs`) | not needed | Date field with clear trigger, no user |
| `form/DateTime.js` | `Ext.ux.form.DateTime` | `GO.form.DateTimeField` (`src/form/DateTimeField.mjs`) | done | Date + time input in one field |
| `form/DateTimeField.js` | `GO.form.DateTime` | `GO.form.DateTimeField` (`src/form/DateTimeField.mjs`) | done | Thin wrapper of Ext.ux.form.DateTime, no module user |
| `form/FieldHelp.js` | `Ext.ux.FieldHelp` | neo field `helpText`/hint (check) | not needed | Plugin that adds help text under a field; neo fields render their own hint |
| `form/FileUploadField.js` | `Ext.ux.form.FileUploadField` | `GO.component.UploadButton`, `GO.form.BlobField` | not needed | File input field, no user; neo UploadButton/BlobField |
| `form/HtmlComponent.js` | `GO.form.HtmlComponent` | neo component with `html` / `vdom` | not needed | Box with raw HTML in a form (dev, files, otp, sieve, site, tasks, customcss ExtJS); any neo component takes html |
| `form/HtmlEditor.js` | `GO.form.HtmlEditor (xhtmleditor)` | `GO.form.HtmlEditor` (`src/form/HtmlEditor.mjs`) | done | neo editor has image upload, links, mentions, font size ± (`<font size>` like Ext adjustFont), table insert/edit and a resize handle on images and tables; font family is off in legacy too (`enableFont: false`); used by reminders, summary, core GeneralPanel, emailtemplate (Syncfusion editor is the rich alternative) |
| `form/ListField.js` | `GO.form.ListField` | `GO.form.ListField` (`src/form/ListField.mjs`) | not needed | Legacy editable grid as a list value, no user; neo ListField is the GOUI ListField (other meaning), LinesField for string lists |
| `form/NumberField.js` | `GO.form.NumberField` | `GO.form.NumberField` (`src/form/NumberField.mjs`) | done | User decimal/thousand separators, fixed decimals, multiplier (see go.form.NumberField). Used by sieve and amd invoices, pms, printers, tanks, stabilityvalidator |
| `form/PlainField.js` | `GO.form.PlainField` | `GO.component.DescriptionList` / read-only field (`src/form/textReadOnly.mjs`) | done | Read-only value in a form (email, files, core AccountSettings, RecurrenceFieldset) |
| `form/SearchField.js` | `GO.form.SearchField` | `GO.toolbar.SearchButton` (`src/toolbar/SearchButton.mjs`) | done | Toolbar search over a store (email, files, smime, zpushadmin ExtJS); neo SearchButton / searchWhileTyping |
| `form/SelectCountry.js` | `GO.form.SelectCountry` | `GO.form.SelectCountry` (`src/form/SelectCountry.mjs`) | done | Country combo, value the ISO code, options the core translation 'countries' sorted by name, typing filters (2026-11-29); addressbook addresses use it; Dev demo Small fields |
| `form/SelectGroup.js` | `GO.form.SelectGroup` | `GO.groups.GroupCombo` (`src/groups/GroupCombo.mjs`) | done | Group combo over legacy store, no user; neo GroupCombo over JMAP |
| `form/SelectPriority.js` | `GO.form.SelectPriority` | `GO.form.LocalCombo` / `GO.form.SelectField` | not needed | Fixed low/normal/high combo, no user |
| `form/SelectUser.js` | `GO.form.SelectUser` | `GO.PrincipalCombo` (`src/PrincipalCombo.mjs`) | done | User combo (email ExtJS); neo PrincipalCombo |
| `form/SuperBoxSelect.js` | `Ext.ux.form.SuperBoxSelect` | `GO.form.Chips` (`src/form/Chips.mjs`) | partial | Multi-value chips combo; neo Chips is JMAP-entity only, no local-store / free-text mode (amd vessels, sf/aiassistant, legacy QueryPanel); review 2026-11-29: fixed options = GO.form.OptionsChips, free text = GO.form.ChipsField; no further gap identified |
| `form/TimeField.js` | `GO.form.TimeField` | `GO.form.TimeField` (`src/form/TimeField.mjs`) | done | Time in the user's time format (`asInteger: false` for "H:i:s") |
| `form/TreeSelect.js` | `GO.form.TreeSelect, GO.form.TreeSelectWindow` | — | not needed | Pick a node from a tree in a window, no user; build from GO.tree.TreePanel when a module needs it |
| `form/TriggerIdField.js` | `GO.form.TriggerIdField` | — | not needed | Trigger field keeping an id, no user |
| `form/UploadFile.js` | `GO.form.UploadFile` | `GO.component.UploadButton`, `GO.form.AttachmentsField` | done | Multi-file chooser (files, smime ExtJS); neo UploadButton + Uploader |
| `form/UploadPCForm.js` | `GO.UploadPCForm` | `GO.component.UploadButton` | not needed | Upload from PC form, no user |
| `form/XCheckbox.js` | `Ext.ux.form.XCheckbox (xcheckbox)` | `GO.form.BoolCheckBox` (`src/form/BoolCheckBox.mjs`), neo.mjs Switch | done | Checkbox that submits true/false; widely used (core, email, files, amd); neo BoolCheckBox |
| `goui.js` | `GOUI loader` | — | not needed | Loads GOUI CSS/scripts into the ExtJS client; neo does not host GOUI |
| `grids/CheckColumn.js` | `GO.grid.CheckColumn` | `GO.grid.CheckColumn` (`src/grid/CheckColumn.mjs`, `type: 'check'`) | done | A click toggles the boolean, fires `afterEdit`; `disabledField`, `readOnly`, the grid's `mayEditCell`; no `checkboxClickOnly` (the whole cell toggles) |
| Ext `grid.CheckboxSelectionModel` (header "check all") | `Ext.grid.CheckboxSelectionModel` | `GO.grid.CheckboxSelectionModel` (`src/grid/CheckboxSelectionModel.mjs`), `GO.grid.CheckColumn` `selection: true` / `headerCheck: true` | done | A click toggles its row, shift + click a range; the `selection` column draws the row's selection; `headerCheck` (also on a field column) checks every row or clears them; a store keyed by another `keyProperty` than `id` works for one row too (`selectTraitRecords()` / `selectRow()` take `store.getKey()`); the header box hides the sort glyph, uses the same left inset as the rows' box and fits a 48 px column, also as the last column next to the ⋮; adopt in amd/invoices AvailableItems picker + CreditAllocationDialog, amd/diary PickSelectionModel |
| `grids/ColumnRenderers.js` | `GO.grid.ColumnRenderers` | `GO.grid.ColumnRenderers` (`src/grid/ColumnRenderers.mjs`) | done | the same object as go.grid.ColumnRenderers (this one is its subset): yesNo, coloredYesNo, dateExpired, countryCode, Text |
| `grids/GORowEditor.js` | `GO.grid.RowEditor` | — | not needed | Legacy RowEditor wrapper, only QuickEditDialog |
| `grids/GridPanel.js` | `GO.grid.GridPanel (legacy), GO.grid.EditorGridPanel` | `GO.grid.GridPanel` (`src/grid/GridPanel.mjs`) with `GO.data.JsonStore` for legacy controllers | partial | Same name; a GO.data.JsonStore is its legacy store (deleteRecords() is deleteSelected via the controller, scroll paging replaces the paging toolbar); EditorGridPanel: `cellEditing: true` (GO.grid.CellEditing); no standard add/delete tbar; select next after delete is there for entityActions grids; review 2026-11-29: grouping works on plain stores |
| `grids/GroupSummary.js` | `Ext.grid.GroupSummary, Ext.grid.GridSummary` | `GO.grid.GridPanel` `groupSummary` / `gridSummary` (`src/grid/GridPanel.mjs`) | done | Subtotal per group and total line from column `summaryType` / `summaryRenderer`; the total scrolls with the rows (not pinned like ExtJS); used by amd catalog, tanks |
| `grids/IconColumn.js` | `GO.grid.IconColumn` | `src/grid/Column.mjs` renderer | not needed | Icon column, no user |
| `grids/LiveGridPanel.js` | `GO.grid.LiveGridPanel` | `GO.grid.GridPanel` (buffered) | not needed | Legacy live grid, no user; neo grid is buffered |
| `grids/ModulePermissionsGrid.js` | `GO.grid.ModulePermissionsGrid` | `GO.modules.GroupRights` (`src/modules/GroupRights.mjs`) | not needed | Legacy module permission grid, no user |
| `grids/MultiSelectGrid.js` | `GO.grid.MultiSelectGrid` | `GO.form.multiselect.Field`, `GO.NavGrid` | not needed | Checkbox filter grid, only legacy link/export dialogs |
| `grids/NotifyDrop.js` | `GO.grid.notifyDrop` | `src/component/dragDrop.mjs` | not needed | Grid drop helper, no user |
| `grids/RadioColumn.js` | `GO.grid.RadioColumn` | — | not needed | Radio column (email, sync ExtJS); their neo ports solved it locally (SyncBooksField, GO.email.view.Main) |
| `grids/RemoteGridTotals.js` | `GO.grid.RemoteGridTotals` | — | not needed | Server-side totals row, no user (see GroupSummary row for the summary-row gap) |
| `grids/RowAction.js` | `Ext.ux.grid.RowActions` | `GO.grid.GridPanel.rowMenuColumn()`, `GO.list.ActionTable` actions | done | Per-row action icons/kebab (core NavGrid, apikeys, email, oauth2client, smime, wopi ...) |
| `grids/RowEditor.js` | `Ext.ux.grid.RowEditor` | — | not needed | Row editing plugin, no user (cell editing: see the GridPanel.js row) |
| `grids/RowExpander.js` | `GO.grid.RowExpander` | — | not needed | no executable consumer: the sf drivelog hit is a comment (FuelInvoiceWindow.js:19 uses a south panel) |
| `grids/SimpleSelectList.js` | `GO.grid.SimpleSelectList` | `GO.list.TextList`, `GO.list.ActionTable`, `GO.tools.SystemSettingsTools` | done | Simple clickable list (email, files, summary, core tools) |
| `links/ExternalLinkHandler.js` | `GO.links.openModelLink` | `src/links/routeLink.mjs` | done | Opens a linked model by route |
| `links/LinkBrowser.js` | `GO.LinkBrowser` | `GO.links.LinkBrowser` (`src/links/LinkBrowser.mjs`) | done | Legacy link browser, no user; neo LinkBrowser from GOUI |
| `links/LinkDescriptionField.js` | `GO.form.LinkDescriptionField` | — | not needed | Legacy link description, no user (JMAP links have description in LinkDetail) |
| `links/LinkFolderWindow.js` | `GO.LinkFolderWindow` | — | not needed | Legacy link folders, dropped in 26 |
| `links/LinkTypeFilterPanel.js` | `GO.LinkTypeFilterPanel` | `GO.links.LinkBrowser` type groups | not needed | Legacy link type filter, internal to legacy links stack |
| `links/LinkViewWindow.js` | `GO.LinkViewWindow` | `GO.links.LinkBrowser` | not needed | Legacy, no user |
| `links/LinksAccordion.js` | `GO.LinksAccordion` | `GO.links.LinkCards` | not needed | Legacy, no user |
| `links/LinksContextMenu.js` | `GO.LinksContextMenu` | `GO.links.LinkDetail` row menu | not needed | Legacy links stack only |
| `links/LinksDialog.js` | `GO.dialog.LinksDialog` | `GO.links.CreateLinkWindow` (`src/links/CreateLinkWindow.mjs`) | not needed | Legacy link picker, only legacy NewMenuButton/SelectLink |
| `links/LinksGrid.js` | `GO.grid.LinksGrid` | `GO.links.LinkDetail` | not needed | Legacy links stack only |
| `links/LinksPanel.js` | `GO.grid.LinksPanel` | `GO.links.LinkBrowser`, `GO.links.LinkCards` | not needed | Legacy links stack only |
| `links/LinksTree.js` | `GO.LinksTree` | — | not needed | Legacy link folder tree |
| `links/SelectLink.js` | `GO.form.SelectLink` | `GO.links.CreateLinkField` (`src/links/CreateLinkField.mjs`) | not needed | Legacy, no user |
| `namespaces.js` | `GO.* namespaces` | — | not needed | Namespace declarations; neo uses ES modules |
| `overrides.js` | `Ext overrides (Ext.data.Connection, Ext.Component, TimeField ...)` | — | not needed | Ext overrides; neo.mjs has its own behaviour |
| `panels/AccordeonPanel.js` | `GO.AccordionPanel` | — | not needed | Legacy accordion of grids, no user |
| `panels/DetailView.js` | `GO.DetailView` | `GO.detail.Panel` | not needed | Legacy detail view, no user; files still looks up ancestors by xtype tmpdetailview (FilesDetailPanel.js:319): a compatibility lookup in the ExtJS files module only |
| `panels/DisplayPanel.js` | `GO.DisplayPanel` | `GO.detail.Panel` (`src/detail/Panel.mjs`) | not needed | Legacy XTemplate detail over a legacy controller (files, zpushadmin ExtJS); their neo ports use GO.detail.Panel/own views |
| `panels/Ext.ux.tot2ivn.VrTabPanel.js` | `Ext.ux.tot2ivn.VrTabPanel` | neo.mjs tab Container (tabBarPosition left) | not needed | Vertical tabs, no user |
| `panels/GroupTab.js` | `Ext.ux.GroupTab` | — | not needed | Group tabs, no user |
| `panels/GroupTabPanel.js` | `Ext.ux.GroupTabPanel` | — | not needed | Group tab panel, no user |
| `panels/IframeComponent.js` | `GO.panel.IFrameComponent` | neo component with iframe vdom | not needed | Iframe box (bookmarks ExtJS); bookmarks neo port exists |
| `panels/PermissionsPanel.js` | `GO.grid.PermissionsPanel` | `GO.permissions.SharePanel` with `aclId` (`src/permissions/SharePanel.mjs`) | done | SharePanel accepts aclId; `src/permissions/legacyAcl.mjs` `loadAcl()` / `saveAcl()` read and write it through core/aclGroup (files folders, e-mail accounts and templates, sites; test `tests/legacyAcl.test.mjs`) |
| `panels/Portal.js` | `Ext.ux.Portal, Ext.ux.Portal.DropZone` | summary neo port (`modules/summary/views/neo`) | not needed | Portal layout; summary module has its own Portal and a neo port |
| `panels/PortalColumn.js` | `Ext.ux.PortalColumn` | summary neo port | not needed | See Portal.js |
| `panels/Portlet.js` | `Ext.ux.Portlet` | summary neo port | not needed | See Portal.js |
| `panels/QuickAddPanel.js` | `GO.panels.QuickAddPanel` | `MainView.quickAdd()` | not needed | Legacy quick add, no user |
| `panels/SearchPanel.js` | `GO.grid.SearchPanel` | `GO.search.SearchField` (`src/search/SearchField.mjs`) | not needed | Legacy global search grid; neo header search |
| `plugins/DataView.js` | `Ext.DataView.DragSelector` | — | not needed | Lasso selection on DataView, no user |
| `plugins/Ext.ux.HtmlEditor.Plugins-0.2-all.js` | `Ext.ux.form.HtmlEditor.* plugins` | `GO.form.HtmlEditor` toolbar | not needed | Third-party Ext HtmlEditor plugins (divider, indent, ...); gaps listed on form/HtmlEditor.js row |
| `plugins/HtmlEditorImageInsert.js` | `GO.plugins.HtmlEditorImageInsert` | `GO.form.HtmlEditor` imageUpload | done | Insert image (email, emailtemplate); neo imageUpload (paste/drop/button) |
| `plugins/HtmlEditorImageResize.js` | `GO.plugins.HtmlEditorImageResize` | `GO.form.HtmlEditor` resize handle (main addon `WS/HtmlEditor`, `src/main/htmlEditorTable.mjs`) | done | Click an image or table: frame with size and a drag handle (Tab from a selected image or a table cell focuses the handle, arrow keys resize); images get width/height attributes and keep their proportions |
| `plugins/HtmlEditorSpellCheck.js` | `GO.plugins.HtmlEditorSpellCheck` | browser spellcheck (`spellcheck=true` in HtmlEditor) | not needed | Server spell check; neo uses the browser's |
| `plugins/HtmlEditorTablePlugin.js` | `Ext.ux.form.HtmlEditor.NEWTablePlugin` | `GO.form.HtmlEditor` `insertTable` (table bar in the link bar row) | done | Insert or change the table at the caret: rows, columns, cell padding/spacing, alignment, borders, caption; delete table. No `summary` (obsolete in HTML5); colspan counted, rowspan not; delete is undoable (Ctrl/Cmd+Z); tables above the limits (100 rows, 20 columns) are never cut down unasked |
| `plugins/InsertAtCursorTextarea.js` | `GO.plugins.InsertAtCursorTextareaPlugin` | `GO.form.CodeField` | not needed | Insert at cursor (customcss ExtJS); customcss neo port exists |
| `plugins/PanelCollapsedTitle.js` | `Ext.ux.PanelCollapsedTitle` | — | not needed | Vertical title on collapsed panel; neo splitters/ModulePanel |
| `query/CriteriaFormPanel.js` | `GO.query.CriteriaFormPanel` | `GO.filter.FilterDialog` | not needed | Legacy advanced query, no user; JMAP filters |
| `query/QueryContextMenu.js` | `GO.query.QueryContextMenu` | `GO.filter.FilterPanel` | not needed | Legacy advanced query, no user |
| `query/QueryPanel.js` | `GO.query.QueryPanel` | `GO.filter.FilterPanel` | not needed | Legacy advanced query, no user |
| `query/SavedQueryDialog.js` | `GO.query.SavedQueryDialog` | `GO.filter.FilterDialog` | not needed | Legacy saved queries, no user |
| `query/SavedQueryGrid.js` | `GO.query.SavedQueryGrid` | `GO.filter.FilterPanel` | not needed | Legacy saved queries, no user |
| `state/HttpProvider.js` | `GO.state.HttpProvider` | `src/State.mjs` | done | setState() writes localStorage (per user: `state-user-<userId>-<id>`) and, 2 s later and batched, the server (`core/Webclient/saveState`, own table `neo_state`, not `go_state`); the client reads it with the session (`core/Webclient/getState`, not the upstream JMAP session) into `session.neoState` and getState() prefers it, so state follows the user to another browser; Reset windows and grids clears it too (2026-11-29, `tests/serverState.test.mjs`, `ClientStateTest`) |
| `vendor/chart.js` | `Chart.js 4.4.0 (vendor)` | `GO.chart.BasicChart` (addon `src/main/addon/ChartJs.mjs`) | done | the same file, loaded once per window by the ChartJs addon (`?v=4.4.0`) |
| `vendor/promise-polyfill.js` | `Promise polyfill` | — | not needed | Polyfill; neo targets modern browsers |
| `vendor/purify.min.js` | `DOMPurify (vendor)` | `sanitizeHtml()` (`src/Format.mjs`) | not needed | Vendor sanitizer; neo has its own allowlist sanitizer in the worker |
| `windows/AboutDialog.js` | `GO.dialog.AboutDialog` | `GO.dialog.AboutDialog` (`src/dialog/AboutDialog.mjs`) | done | avatar menu About: `core/about` text, disk usage for admins; config `hideAbout` hides it for non-admins (`goHideAbout`) |
| `windows/DateDialog.js` | `GO.dialog.date` | — | not needed | Ask for a date, no user |
| `windows/ErrorDialog.js` | `GO.ErrorDialog (GO.errorDialog)` | `src/Notify.mjs`, Dialog.showError() | done | Error message box (widely used by legacy modules and amd); neo Notify / form showError |
| `windows/ExportDialog.js` | `GO.dialog.ExportDialog` | `exportEntities()` | not needed | Legacy export, no user |
| `windows/ExportGridDialog.js` | `GO.ExportGridDialog` | `exportEntities()` + `GO.import.ColumnSelectDialog` | not needed | Legacy grid export, no user |
| `windows/MergeDialog.js` | `GO.dialog.MergeWindow` | — | not needed | Legacy merge, no user (JMAP merge is a core/module feature elsewhere) |
| `windows/PasswordDialog.js` | `GO.dialog.PasswordDialog` | `GO.PasswordPrompt` (`src/PasswordPrompt.mjs`) | done | Password prompt (email, smime ExtJS) |
| `windows/PersonalSettingsDialog.js` | `GO.PersonalSettingsDialog` | `GO.usersettings.UserSettingsDialog` | not needed | Legacy settings dialog, no user |
| `windows/RequirePasswordResetDialog.js` | `GO.dialog.RequirePasswordResetDialog` | — | not needed | Never instantiated; forced change is go.login.ForcePasswordChangePanel (`GO.login.ForcePasswordChangePanel` in LoginView) |
| `windows/SelectEmail.js` | `GO.dialog.SelectEmail` | `GO.view.RecipientPicker` (`src/view/RecipientPicker.mjs`) | not needed | Legacy address picker, no user |
| `windows/SelectGroups.js` | `GO.dialog.SelectGroups` | `GO.form.multiselect.Window` (entity Group) | done | Pick groups (reminders ExtJS) |
| `windows/SelectUsers.js` | `GO.dialog.SelectUsers` | `GO.form.multiselect.Window` (entity User), `GO.PrincipalCombo` | done | Pick users (reminders ExtJS) |
| `windows/SummaryDialog.js` | `GO.dialog.SummaryDialog` | — | not needed | Legacy summary, no user |
| `windows/TabbedFormDialog.js` | `GO.dialog.TabbedFormDialog` | `GO.dialog.TabbedFormDialog` (`src/dialog/TabbedFormDialog.mjs`) | partial | Cards, validation, discard; `formControllerUrl`: `open({remoteModelId})` loads `<url>/load`, Save posts the changed values + id to `<url>/submit` and marks `validationErrors` (2026-11-29, zpushadmin DeviceDialog); otherwise the caller loads and a subclass saves; no apply button, no PermissionsPanel tab; used by email, files, reminders, sieve, site, summary, zpushadmin |
| `windows/Window.js` | `GO.Window (legacy)` | `GO.Window` (`src/Window.mjs`) | done | Same name; window with state, popout, maximize (email, files, sieve, site, smime, amd invoices, sf/tours); `stateId` remembers the resized size (email MessageDialog) |

## amd `libs/views/extjs3`

Paths are relative to the amd repository (`groupoffice26-neo-amd`).

| ExtJS file | ExtJS class | neo counterpart | Status | Note |
|---|---|---|---|---|
| `libs/views/extjs3/FormDialogErrorOverride.js` | `override of go.form.Dialog` | `GO.form.Dialog.showError()` (`src/form/Dialog.mjs`) | done | Non-field save errors shown in the dialog; neo Dialog shows error + unmapped fields (libs PORTING.md: not ported, internal to ExtJS) |
| `libs/views/extjs3/JobErrorText.js` | `go.modules.amd.libs.jobErrorText` | amd `libs/views/neo/jobErrorText.mjs` | done | Ported in amd libs (node tests) |
| `libs/views/extjs3/Module.js` | `go.modules.amd.libs (pdf.js loader)` | `GO.main.addon.PdfJs` (`src/main/addon/PdfJs.mjs`) | done | pdf.js script tag; moved to neo core |
| `libs/views/extjs3/PdfPageExportDialog.js` | `go.modules.amd.libs.PdfPageExportDialog, parsePageRange` | `GO.pdf.PdfPageExportDialog` (`src/pdf/PdfPageExportDialog.mjs`) | done | Moved to neo core (pdfPages.mjs parses ranges) |
| `libs/views/extjs3/PdfViewPanel.js` | `go.modules.amd.libs.PdfViewPanel` | `GO.pdf.PdfViewer` (`src/pdf/PdfViewer.mjs`) | done | Moved to neo core |
| `libs/views/extjs3/TreeStateTrait.js` | `go.modules.amd.libs.TreeStateTrait` | `GO.tree.TreePanel` stateId (`src/tree/TreePanel.mjs`) | done | stateId saves expanded ids, selected node and checkedIds (also of nodes not loaded; a lazy node is born with its saved check), `getCheckedIds()`; `checkCascade`: subtree + ancestors (syncAncestorChecks), born checked under a checked node, an uncheck drops saved ids under it via parentProvider, one checkChange per gesture; `soloNode(id)`; `reloadBranches(ids)` reloads the old and new parent after a move (outer branch once). No stale-parent refetch: neo keeps no entity cache. Not taken: applyEntityChecks (headers are checked nodes themselves), applyEntityChanges (each consumer maps its changes, pms `applyTreeChanges()`) |
| `libs/views/extjs3/lib/luxon.js` | `luxon (vendor)` | `src/DateUtil.mjs` | not needed | Vendor date lib for amd diary/portcall ExtJS; neo uses Intl via DateUtil |
| `libs/views/extjs3/lib/luxon.min.js` | `luxon (vendor, empty file)` | — | not needed | minified luxon on one line (81 KB); vendor date lib, neo uses Intl via DateUtil |
| `libs/views/extjs3/lib/mammoth.browser.min.js` | `mammoth (vendor)` | `GO.main.addon.Mammoth` (`src/main/addon/Mammoth.mjs`) | done | docx preview; neo core ships mammoth in views/neo/lib |
| `libs/views/extjs3/lib/pdfjs/web/wasm/jbig2_nowasm_fallback.js` | `pdf.js wasm fallback (vendor)` | pdfjs-dist in views/neo | not needed | Classic client copy; neo uses pdfjs-dist |
| `libs/views/extjs3/lib/pdfjs/web/wasm/openjpeg_nowasm_fallback.js` | `pdf.js wasm fallback (vendor)` | pdfjs-dist in views/neo | not needed | Classic client copy; neo uses pdfjs-dist |
| `libs/views/extjs3/lib/pdfjs/web/wasm/quickjs-eval.js` | `pdf.js quickjs (vendor)` | pdfjs-dist in views/neo | not needed | Classic client copy; neo uses pdfjs-dist |
| `libs/views/extjs3/lib/tesseract/tesseract-core-simd-lstm.wasm.js` | `tesseract.js (vendor)` | — | not needed | crew OCR runs as a server job in classic and neo (crew views/neo/view/certificateOcr.mjs); browser OCR only when a consumer appears (libs PORTING.md) |
| `libs/views/extjs3/lib/tesseract/tesseract-core.wasm.js` | `tesseract.js (vendor)` | — | not needed | crew OCR runs as a server job in classic and neo (crew views/neo/view/certificateOcr.mjs); browser OCR only when a consumer appears (libs PORTING.md) |
| `libs/views/extjs3/lib/tesseract/tesseract.esm.min.js` | `tesseract.js (vendor)` | — | not needed | crew OCR runs as a server job in classic and neo (crew views/neo/view/certificateOcr.mjs); browser OCR only when a consumer appears (libs PORTING.md) |
| `libs/views/extjs3/lib/tesseract/tesseract.min.js` | `tesseract.js (vendor)` | — | not needed | crew OCR runs as a server job in classic and neo (crew views/neo/view/certificateOcr.mjs); browser OCR only when a consumer appears (libs PORTING.md) |
| `libs/views/extjs3/lib/tesseract/worker.min.js` | `tesseract.js (vendor)` | — | not needed | crew OCR runs as a server job in classic and neo (crew views/neo/view/certificateOcr.mjs); browser OCR only when a consumer appears (libs PORTING.md) |
| `libs/views/extjs3/lib/vis/vis-timeline-graph2d.min.js` | `vis-timeline (vendor)` | `GO.scheduler.Scheduler` (`src/scheduler/Scheduler.mjs`) | done | Replaced by neo Scheduler (libs PORTING.md) |
| `libs/views/extjs3/lib/xlsx.full.min.js` | `SheetJS xlsx (vendor)` | `GO.main.addon.SheetJs` (`src/main/addon/SheetJs.mjs`) | done | neo core ships SheetJS |
