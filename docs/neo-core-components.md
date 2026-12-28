# Core UI components: GO vs neo.mjs (updated 2026-11-19)

What the neo webclient (`www/views/neo`) has to provide to replace the GOUI/ExtJS
webclient. The live per-component status is the Dev module (`src/dev/menu.mjs`, `status`). Reference is GOUI (`views/goui/goui/script` = base library,
`views/goui/groupoffice-core/script` = GO core), plus ExtJS-only core parts
(`go/core/views/extjs3`).

Status: **neo** = neo.mjs 13.4 ships it (14 since 2026-11-24), usable as is (maybe GO styling);
**GO.neo** = we have a GO class in `views/neo/src`; **missing** = to build.

File by file (every ExtJS core file → its neo class, status, proposed cards): `docs/neo-core-map.md`.

**Core never loads another module's files unless that module is available** (2026-12-06): a core class that uses
a file of a module (sf/canvasjs's `canvasjs.min.js`, sf/rtm's `auth.php`, sf/editorjs's Editor.js) checks
`ModuleRegistry.isInstalled()` or `isAvailable()` first and otherwise requests nothing and logs nothing: `GO.chart.Chart`
shows a message, `Rtm.start()` does not connect (views keep working on polling and reload), `GO.form.EditorJsField`
shows a message and the stored document read-only (never drops or overwrites it).

## ExtJS names (2026-11-29)

neo core classes take the ExtJS name of their counterpart, because the modules and 6.8 are ExtJS:
the className is the ExtJS name with `GO.` for `go.`, and the file mirrors `go/core/views/extjs3`
(`go.form.Dialog`, `form/Dialog.js` → `GO.form.Dialog`, `src/form/Dialog.mjs`). A class without an ExtJS
counterpart (Board, Scheduler, FilePreview, TextList, CheckList ...) keeps its name. Where the neo class
behaves differently, its docblock says so. All `GO.form.field.*` are now `GO.form.*` (`src/form/`; except `GO.PrincipalCombo` and `GO.groups.GroupCombo`, see the table) and
`GO.link.*` are `GO.links.*` (`src/links/`); their other names stayed. Theme files follow the className
(`resources/scss/src/apps/go/form/Dialog.scss`). The old paths are gone (their one-line re-exports were removed
once amd and sf neo had switched, 2026-11-29). Older docs (the port journals) still use the earlier names.

CSS classes and ntypes that carried an old name follow the new one (`go-main-3-col` → `go-module-panel`,
`go-htmlfield*` → `go-htmleditor*`, `go-jmapcombo` → `go-combobox`, `go-autocompletechips` → `go-chips`,
`go-entitychecklist*` → `go-multiselect-field*`, `go-global-search*` → `go-search-field*`, `go-detail-lines-*` →
`go-detail-property-list*`, ...). Four keep the old name because amd and sf neo set them in their own `cls`:
`go-form-window`, `go-arrayfield`, `go-nav-check-list`, `go-containerfield`; renaming them is separate work
across core, amd and sf (the import paths already switched).

| Now | Before |
|---|---|
| `GO.cron.CronDialog` | `GO.systemsettings.CronJobDialog` |
| `GO.cron.NewCronDialog` | `GO.systemsettings.CronScheduleDialog` |
| `GO.cron.SystemSettingsCronGrid` | `GO.systemsettings.CronPanel` |
| `GO.customfields.DetailPanel` | `GO.customfields.DetailFieldset` (the container `GO.customfields.DetailFieldsets` kept its name) |
| `GO.customfields.EntityDialog` | `GO.customfields.admin.EntityFieldsDialog` |
| `GO.customfields.ExportDialog` | `GO.customfields.admin.ExportDialog` |
| `GO.customfields.FieldDialog` | `GO.customfields.admin.FieldDialog` |
| `GO.customfields.FieldSetDialog` | `GO.customfields.admin.FieldSetDialog` |
| `GO.customfields.FormFieldSet` | `GO.customfields.FormFieldset` |
| `GO.customfields.SelectOptionsField` | `GO.customfields.admin.SelectOptionsField` |
| `GO.customfields.SystemSettingsPanel` | `GO.customfields.admin.CustomFieldsPanel` |
| `GO.customfields.type.OptionDialog` | `GO.customfields.admin.OptionDialog` |
| `GO.defaultpermissions.ShareWindow` | `GO.defaultpermissions.DefaultAclDialog` |
| `GO.detail.PropertyList` | `GO.detail.LinesCard` |
| `GO.dialog.TabbedFormDialog` | `GO.view.LegacyFormWindow` |
| `GO.emailtemplate.GridPanel` | `GO.emailtemplate.EmailTemplateGrid` |
| `GO.emailtemplate.TemplateDialog` | `GO.emailtemplate.EmailTemplateDialog` |
| `GO.filter.FilterDialog` | `GO.view.FilterDialog` |
| `GO.filter.FilterPanel` | `GO.view.FilterPanel` |
| `GO.filter.VariableFilterDialog` | `GO.view.VariableFilterDialog` |
| `GO.form.Chips` | `GO.form.field.AutocompleteChips` |
| `GO.form.ComboBox` | `GO.form.field.JmapComboBox` |
| `GO.form.Dialog` | `GO.view.FormWindow` |
| `GO.form.EntityPanel` | `GO.form.DataSourceForm` |
| `GO.form.FormContainer` | `GO.form.field.ContainerField` |
| `GO.form.FormGroup` | `GO.form.field.ArrayField` |
| `GO.form.HtmlEditor` | `GO.form.field.HtmlField` |
| `GO.form.HtmlEditorMentionPlugin` | `GO.form.field.HtmlFieldMentionPlugin` |
| `GO.form.multiselect.Field` | `GO.form.field.EntityCheckList` |
| `GO.form.multiselect.Window` | `GO.view.EntitySelectDialog` |
| `GO.form.RecipientCombo` | `GO.form.field.RecipientsField` |
| `GO.grid.GridPanel` | `GO.grid.Grid` |
| `GO.groups.GroupCombo` | `GO.form.field.GroupCombo` |
| `GO.groups.GroupMemberWindow` | `GO.groups.GroupMemberDialog` |
| `GO.groups.GroupModuleGrid` | `GO.groups.GroupModulesPanel` |
| `GO.groups.SystemSettingsGroupGrid` | `GO.groups.GroupsPanel` |
| `GO.links.CreateLinkWindow` | `GO.link.SelectSearchDialog` |
| `GO.links.DetailPanel` | `GO.link.LinkListCard` |
| `GO.links.LinkBrowserButton` | `GO.link.LinkBrowseButton` |
| `GO.modules.GroupRights` | `GO.systemsettings.ModuleRightsDialog` |
| `GO.modules.ModulePanel` | `GO.view.MainThreeColumnPanel` |
| `GO.modules.ModuleSortWindow` | `GO.systemsettings.ModuleSortDialog` |
| `GO.modules.SystemSettingsModuleGrid` | `GO.systemsettings.ModulesPanel` |
| `GO.NavGrid` | `GO.list.NavCheckList` |
| `GO.oauth.ClientDialog` | `GO.systemsettings.OauthClientDialog` |
| `GO.oauth.SystemSettingsPanel` | `GO.systemsettings.OauthClientsPanel` |
| `GO.PasswordPrompt` | `GO.view.PasswordPrompt` |
| `GO.pdftemplate.GridPanel` | `GO.pdftemplate.PdfTemplateGrid` |
| `GO.pdftemplate.TemplateDialog` | `GO.pdftemplate.PdfTemplateDialog` |
| `GO.PrincipalCombo` | `GO.form.field.PrincipalCombo` |
| `GO.search.SearchField` | `GO.view.GlobalSearch` |
| `GO.smtp.AccountCombo` | `GO.smtp.SmtpAccountCombo` |
| `GO.smtp.AccountDialog` | `GO.smtp.SmtpAccountDialog` |
| `GO.smtp.GridPanel` | `GO.smtp.SmtpAccountGrid` |
| `GO.systemsettings.Dialog` | `GO.systemsettings.SystemSettingsDialog` |
| `GO.systemsettings.Panel` | `GO.systemsettings.SettingsPanel` |
| `GO.toolbar.SearchButton` | `GO.button.SearchButton` |
| `GO.tools.SystemSettingsTools` | `GO.systemsettings.ToolsPanel` |
| `GO.tree.TreePanel` | `GO.tree.Tree` |
| `GO.users.CreateUserWizard` | `GO.users.CreateUserDialog` |
| `GO.users.SystemSettingsUserGrid` | `GO.users.UsersPanel` |
| `GO.users.UserDefaultsWindow` | `GO.users.UserDefaultsDialog` |
| `GO.users.UserGroupGrid` | `GO.groups.GroupCheckList` |
| `GO.usersettings.AccountSettingsPanel` | `GO.usersettings.AccountPanel` |
| `GO.Window` | `GO.view.Dialog` |

## Base library (GOUI `goui`)

| GOUI | neo.mjs | Status |
|---|---|---|
| Button, SearchButton | button/Base, Split, Menu | GO.neo (`GO.button.Button`, `SearchButton`; `GO.button.SplitButton` = the main button of a center grid toolbar as GO 26's classic `cls: 'primary'` button: primary, dp(40) high (GO 26: dp(28) content + dp(6) padding) instead of the dp(48) toolbar button, ▾ after the icon while it has a `menu` (one click area: the whole button opens it), disabled it keeps the primary colour at opacity .6 instead of turning grey; used by `EntityList` Add and the Address book, Notes, Tasks, Instances, Files, Email, Mail domains main buttons, System settings Users and custom field sets, calendar Resources; the Link browser's `AddLinkButton` takes its look with `cls: ['go-split-button']`; a plain GO 26 button (Groups, template groups, detail cards) stays a `GO.button.Button`; tests `tests/splitButton.test.mjs`, `e2e/splitButton.spec.mjs`) |
| Toolbar button looks (rule) | GO 26 toolbars (classic `FileBrowser`, GOUI center toolbars): every action is a flat icon button (`GO.button.Button`, default `ui: 'ghost'`) named by its `tooltip`, except the one main add action (`GO.button.SplitButton`, filled primary); no outlined and no text buttons in a module toolbar. Outlined (`ui: 'secondary'`) with text is for buttons in forms, dialogs and detail cards (Files card Browse files / Upload, task "Add alert"; the comments "Attach file" stays flat as classic). `GO.component.UploadButton` defaults to `ui: 'secondary'`; in a toolbar give it `ui: 'ghost'`, `buttonText: ''`, an `icon` and a `tooltip` (it then gets neo's `no-text` square padding), as the Files toolbar Upload (`upload_file`) and Upload folder (`drive_folder_upload`) |
| Menu, AbstractMenu | menu/List, button menu | GO.neo (`GO.menu.List`; a floating root closes on a mousedown outside it anywhere in the window: neo listens on `app.mainView` only, which dialogs lie outside, so GO adds a `vnodeId: 'document.body'` listener; without it a click that moves no focus left the menu open; upload items (classic `go.util.openFileDialog` from a menu, e.g. New → Upload files): `{text, icon, upload: {accept, multiple, directory, autoUpload}, handler}`, the handler gets `{files}` or with `autoUpload` `{blobs}` once chosen / uploaded, never the record on the click; the item is a `<label for>` of a hidden `UploadButton` the menu mounts in the body (`.go-menu-upload`, destroyed with the menu or its items with `destroy(true)`, which takes a body-mounted root out of the DOM; one whose chooser is open stays until its `change` or `cancel`, since a `showAt()` menu is destroyed right after the click): an input inside the menu would be removed when the menu closes and its `change` lost; the menu itself uploads (`Uploader.uploadMany()`) for `autoUpload`; Enter reaches `onItemClick()` as a Navigator click on the `<li>`, which opens the input through the main-thread addon `WS/FileChooser` (`src/main/addon/FileChooser.mjs`); the hidden `UploadButton` empties its input after each choice, so the same file can be chosen again; demo `#dev/core/Upload`, tests `tests/menuList.test.mjs`); focus on open as classic: opened with the mouse the menu root (`tabIndex: -1`) takes the focus and no item is active, ArrowDown activates the first; opened with the keyboard the first item does (`focusOnArrival()` asks neo's main-thread addon `InputModality`, loaded through `mainThreadAddons` in `Neo.php`; without it neo's default, the first item), e2e `e2e/menuFocusOnOpen.spec.mjs`); item `checked` (a boolean: a check box icon; with `group`, ExtJS radio items, a radio button icon; e-mail composer and search menus) and item `iconColor` (classic `iconCls: 'ic-picture-as-pdf red'`): one of the classic hues blue, red, pink, purple, cyan, green, orange, brown, yellow, bluegrey colours the icon with its `--hue-*` token (class `go-hue-<name>`, tests `tests/menuList.test.mjs`) |
| Menu with components (ExtJS menu with a grid or form as item) | – | GO.neo (`GO.menu.ComponentMenu`: a floating container, as a button's `menu: {module: ComponentMenu, items: [grid]}` (the button toggles it) or `ComponentMenu.showAt({appName, windowId, target, items})` (destroyed once closed; a click on its target closes it and the handler opens a new one); closes like GO.menu.List on focus leaving it (to its button only while the pointer is down on it; the click then toggles), a late paired focusout between its own fields excepted, a mousedown outside it (listener at the body) and Escape (its root has tabIndex -1, so content without a focusable node gets it too); a field's picker inside counts as inside (parent chain); give the content a size; tests `tests/htmlTooltipComponentMenu.test.mjs`) |
| ColorMenu | – | GO.neo (`GO.menu.ColorMenu`: GOUI palette + Auto, `colorSelect` {color} (neo lists already fire `select`), the menu's button takes the colour) |
| StoreMenu, EmojiMenu (classic) | – | GO.neo (`GO.menu.StoreMenu`: records of an entity (or a `loader`) loaded on the first show, `itemConfig()`, `recordClick` {record, index}, `reload()`; it ignores the focus leave of swapping "Loading..." for the records, which would close a root menu. `GO.menu.EmojiMenu`: emoji grid, `emojiSelect` {emoji}. GO.menu.List takes item icons, badges, images and details on every `items` change. Demo `#dev/menu/StoreMenu`) |
| Window | dialog/Base | GO.neo (`GO.Window`: mask fixes, popout; `stateId` remembers the size the user resized to and reopens centred, ExtJS stateful windows without x/y; opens centred and inside the page (GOUI), so subclasses set only the size in `wrapperStyle`; `keys` merge by key; `ownerComponent` closes the dialog with its owner; see "GO.Window base" below) |
| Panel, CardContainer, CardMenu | container/Panel, layout card, tab/Container | neo; a CardMenu apart from its cards (a toolbar's view buttons): GO.neo `GO.component.CardMenu` (`cards` reference, `cardMap` value → card index, reactive `value` presses the button and shows the card, a button without a handler selects its value and fires `change`; Calendar's view buttons); more top tabs than fit: every tab container's top tab bar scrolls on its own (`resources/scss/go/tab/Container.scss`, classic tab strip scroll buttons; before only GO.form.Dialog's `go-form-cards`); every top tab bar registers with the main-thread addon `WS/TabScroll` while mounted (`src/tab/tabScroll.mjs`, as MainView's module tabs, without the long press): the pressed tab scrolls into view, the edges fade where more tabs are (`go-tabs-overflow` / `go-tabs-at-start` / `go-tabs-at-end`), a vertical wheel scrolls sideways; demo `dev/cardcontainer`, e2e `tabBarOverflow.spec.mjs`, `phoneTabsToolbars.spec.mjs` |
| Splitter | component/Splitter | GO.neo (`GO.component.Splitter`, state) |
| Toolbar, OverlayToolbarButton | toolbar/Base | neo (overlay: missing); overflow menu (classic toolbar overflow, GOUI `overflowMenu`): GO.neo `src/toolbar/overflow.mjs` patches every plain `Neo.toolbar.Base` (not neo's subclasses, panel headers or the module tabs; `overflowMenu: false` opts out): the main-thread addon `WS/ToolbarOverflow` sends the widths (`goToolbarOverflow`), `computeOverflow()` moves buttons left of the spacer from the last on, then right of it from the first on, into a ⋮ menu (the phone navigation `go-show-west` / `go-hide-west` / `go-show-center` never moves; `go-tb-overflowed`: display none, the addon keeps the shown width); a ⋮ with `isOverflowMenu` (GO.grid.ListToolbar's) lists them above its own items, also one with its own `menu` (GO.detail.Panel's More: GO.button.Button calls `toolbar.syncOverflowMenu()` before it opens, keeping items disabled by `setMenuItemDisabled()`), so a detail shows one ⋮; a moved `UploadButton` is an upload item (GO.menu.List's own file chooser, the files go through the button); a moved menu button shows its menu below ⋮ (a handler too: its action first), a toggle button is a check item; tests `tests/toolbarOverflow.test.mjs`, `e2e/phoneTabsToolbars.spec.mjs`, `e2e/phoneDetailOverflow.spec.mjs` |
| Paginator | toolbar/Paging | neo (Notes uses infinite scroll) |
| List, ListPicker | list/Base | GO.neo (`TextList`, `CheckList`; empty state with `emptyText` / `emptyIcon`, off by default because a TextList is also the combo drop-down; `badgeField`: a count above 0 in that field as a red badge at the right of the row (`go-list-badge`, shared with `GO.NavMenu`; ExtJS "badge right", classic amd invoices Inbox count); CheckList: `colorField` (the box in the record's colour), `iconField` / `leadIcon` (an icon before the text), a click on the name selects only that row and a click on the box or with Ctrl/Cmd toggles it (GOUI `RowSelect`, ExtJS `CheckboxSelectionModel`; `ListModel.selectOnly()`, one `selectionChange`), `clickToAdd: true` toggles on any click (GOUI `clickToAdd`: link types `GO.links.EntityGrid`, history's action/type lists), `checkOnClick: false` (only the box checks, a row click fires `itemClick`), `activeId` (the row marked as open), `check` {record, checked} on a user's check, `setCheckedIds(ids)` silently; calendar side lists) |
| NavMenu (ExtJS `go.NavMenu`: views of a module in its west panel) | – | GO.neo (`GO.NavMenu`, a `GO.list.TextList`: records {id, name, icon, color, badge, settings}; `icon` optional (none: no space for it), `color` a hue (blue, orange, green, purple, red) for the icon, `badge` a count on the right; `settings: true` a gear at the far right after the badge (classic 6.8 order), its click fires `settingsClick` {id} and leaves the selection (`getInteractiveItemIndex()` puts a gear click on no item, so the selection model's click delegate skips it; `selectOnFocus` would still select by the focus, no user sets it); one selected, `selectionChange` of the selection model; the ExtJS `inputValue` is the record id. Addressbook uses it, tasks `ScheduleList` extends it (store and FILTERS), amd invoices `ViewGrid` extends it (no icons, gears); Dev demo List; tests `tests/navMenu.test.mjs`) |
| NavGrid (ExtJS `go.NavGrid`: west filter list) | – | GO.neo (`GO.NavGrid`: toolbar with select-all box, `heading` (`go-toolbar-title`: the look of the FilterPanel's "Filters" below it), `SearchButton` (JMAP `text` filter), `buttons` (e.g. Add); a `CheckList` (`rowMenu`, own rows via `listConfig: {module}`) on `store` (a JmapStore config, destroyed with the list), "Show more..." (the CheckList's `showMore` item, GO.grid.GridTrait) while a `scrollLoad` store `hasMore()`; the checked ids outlive searches, paging and reloads: hidden checked rows stay checked and count (the box is half checked), `getCheckedRecords()` gives them as last loaded; after a load checked rows that are gone are dropped (unfiltered and all pages loaded (`count` vs `totalCount`): the store tells, otherwise `Entity/get` of the hidden ids, 50 ms after the load because neo's store fires `load` per mutation too; the answer of an older load is ignored); the box checks all loaded rows, unchecking it clears all checks, and so does a click that would add nothing (half checked over hidden checks of a search without hits); the store needs a model with a String `id` (a CheckList needs item ids); `selectionChange` {ids} on a user change or a drop; `setCheckedIds(ids, silent)` for saved checks or a reset; `autoLoad: false` when the owner loads; `singleSelect: true` (classic `singleSelect`, diary assets): no checks and no select-all box (`go-nav-single` hides the CheckList's `.go-check`), a click selects one row highlighted by the list theme (`--bg-selected`), a click on the selected row keeps it, `selectionChange` {ids: [id]}, the selection outlives searches and paging like the checks, `setCheckedIds([id], true)` restores it (only the first id), a selected row that is gone is dropped (`selectionChange` {ids: []}; selecting a default row is the owner's job), and so is the row a programmatic clear of the list deselects (a microtask later: neo's `select()` fires an empty `selectionChange` first; a pick or `setCheckedIds()` in the same tick cancels the clear, a load's restore of the old row does not); `itemClick` never fires while `listConfig.disableSelection` is set; `itemClick` {record} on every click on an interactive row with a record, by the list's `getInteractiveItemIndex()` (not a header row (`listConfig.useHeaders`), a disabled row or the row menu icon; also the selected one: a phone then shows the grid), from a DOM click listener on the list (`{click: {fn, priority: 2}}`, options inside the event config: a sibling `priority` key registers a DOM event of that name; the record is taken before the selection model's listener), in a microtask so it comes after the selection change of the same click; arrow keys move the focus only, Enter selects (neo ListModel); Dev demo List; tests `tests/navCheckList.test.mjs`) |
| Table, TableColumns, RowSelect | grid/Container (buffered) | GO.neo (`GO.grid.GridPanel`, `selectRow`; row height in px from the measured density: dp(40) one-line = 35px Paper / 29px Compact, `rowLines: 2` (avatar or two lines: users, address book, duplicates, RecipientPicker) dp(56) = 48px / 40px; follows `Preferences.applyTheme()` live); column `width` / `minWidth` in dp as GOUI (`width / 10` rem: 190 = 164px Paper / 135px Compact / 190px phone, `visibleColumns()` scales them, again on a density change), a width the user dragged stays px (the state keeps dp by the same root font, so the mobile density on a phone, like GOUI); `CheckColumn` 60px via `columnDefaults()`, a check column's width stays px (its box is a 20px icon; 48dp in Paper left the last column's ⋮ over the header box); keys: `enterKey` / `deleteKey` (Delete, Ctrl/Cmd+Backspace) events with `{records}` outside inputs; `switchState(stateId)` swaps the column state, e.g. addressbook organizations view; `customFieldsEntity: 'Note'` adds a column per custom field (`customfields/gridColumns.mjs`: renderer per type from `types.mjs` `cellHtml()`, names of user/group/contact fields loaded per page, GOUI state key = databaseName, server sort on `customFields.<databaseName>`, "Hidden in grid" = hidden; the model needs a `customFields` field, neo drops undeclared keys); empty state (GOUI `emptyStateHtml`): `emptyText` (default "No items found") and `emptyIcon` (default `article`) below the header once the store has loaded with no records, `emptyText: null` for none; GridTrait (see the section): `totalDisplay`, `showMore`, `enableGrouping`, sort / column order / group in the state, `navigate` on the arrow keys, the next row after a delete, custom field row colors; cells stay on one line (GOUI table): a text-only cell is a block with an ellipsis, a cell with elements stays neo's flex box and is clipped, so a renderer needs no own one-line span (`grid/GridPanel.scss`) |
| SelectAllCheckboxField, MultiSelectToolbar | – | GO.neo (`GO.grid.GridPanel` `multiSelect`, `RowSelectionModel` with `selectAll()`, `MultiSelectToolbar`; Notes deletes several notes; `GO.grid.SelectAllCheckbox` (ExtJS go.grid.SelectAllCheckbox) for a multiSelect grid or a CheckList, see "GridTrait") |
| Tree, TreeStore, TreeColumn | tree/List, tree/Accordion (basic) | GO.neo (`GO.tree.TreePanel`: lazy `nodeProvider`, checkboxes, drag and drop with `dragNodes` / `dropOn` / `dropBetween` (fires `drop` {dragNode, node, position, dragSource}, expands a node after 1 s, `moveNode()`; not `draggable`, that is neo List's own DragZone); `node.badge` (escaped text, hidden at 0, red fill; `setBadge()`, subclasses map their own field in `badgeOf()`, email uses `unseen`); `nodeMenu: true` or `node => Boolean` shows a ⋮ per row, the icon and a right click fire `menu` {node, target}, the host builds the items and calls `showMenu(items, target)` (email `AccountTree`; addressbook and site trees still build their menus themselves); `openPath(ids)` expands down a path (waits for a running `reload()`, loads lazy levels and further pages) and selects the last node; paging: a provider gets `(node, {position})` and may return `{nodes, hasMore, consumed}` (`position` advances by `consumed`, default the nodes: `entityLoader` gives the query ids, so a get that leaves ids out doesn't shift the pages), the level then ends in a "Show more..." row (`loadMore(parentId)`, true while the level has a next page); a saved `moveNode()` of a node of a paged level (out of it or within it) lowers its position by one, never below 0 (a re-read shown row isn't added twice, a skipped one would be lost) and drops a page loading meanwhile (read again), a move into a paged level drops its loading page too; a page that brings a node shown on that level already moves it to its place on the page (server order); paging ends on a page, the first one too, that doesn't move the position on, and for a provider without `consumed` also on a page without a new node (a repeated page would page forever); a node whose child page brought no nodes but has more keeps its expander (`isLeaf()`); `reload()` loads only the first page again; multi-selection: `multiSelect` (selection model `GO.tree.SelectionModel`, the default of every tree): Ctrl / Cmd + click toggles, Shift + click adds (no range, as classic), a plain click selects one, `selectionChange` {nodes}, `getSelectedNodes()`; a drag of a selected node drags all selected (topmost) nodes: the DragDrop addon shows a ghost with up to 5 names and "and N more" (`data-go-drag-ghost`), the selection is locked while dragging (`goDragStart` / `goDragEnd` via `enableDragDrop({onDragStart, onDragEnd})`), `drop` gets `dragNodes` (always set) and is refused into any dragged node's subtree; search with hits in place: `searchProvider(query)` returns hits and ancestors as a flat list (`parentId`, `hit: true`), `search(query)` nests them (listed parents expanded with only the listed children, a hit without listed children stays lazy, a node whose parent isn't listed shows at the top), bold hits (`go-tree-hit`), older answers dropped, `reload()` re-runs it, `reloadNode()` / `moveNode()` re-run it debounced (`scheduleSearch()`, 300 ms) instead of patching, `resetSearch()` / `search('')` restores the expanded nodes of before and reveals the node selected during the search (`openPath(ids, {select: false})`); saved shape (classic tree state): `stateId` keeps `{expandedIds (latest 200), selectedId}` in State (written 500 ms after a change, flushed on destroy, nothing before it was read; saved ids of nodes not loaded now stay, the expanded ids of a search are not saved), after every load of the normal tree (`reload()`, not a search) the saved ids are expanded level by level and the saved node revealed and selected unless the user selected one meanwhile, that selection fires `selectionChange` with `ignoreDetail: true` (classic ignoreDetail: filter by it, don't open the detail); `revealNode(id, {select})` expands down to a node that may not be loaded: `parentProvider(id)` returns its parent id (null at the top, undefined unknown), asked per ancestor not loaded, then `openPath()` (amd/pms component tree, dms folder tree and files); checked state (classic TreeStateTrait): `stateId` also saves `checkedIds`, of nodes not loaded too, and a node with a checkbox is born with its saved check when it loads (the saved ids decide over the provider's `check` once a check was saved), `getCheckedIds()`; `checkCascade`: a checkbox click checks the loaded subtree, each ancestor is checked exactly when all its children with a checkbox are, a node loaded under a checked one is born checked, an uncheck drops saved ids of nodes not loaded under it (`parentProvider`), one `checkChange` {node, checked} per gesture (`checkNode(id, checked)`); `checkCascade: 'down'` cascades down only, the ancestors keep their own check and, with saved checks, a node loaded later its saved one (classic amd invoices book tree); `soloNode(id)` unchecks everything (saved ids too) and checks one subtree; `reloadBranches(ids)` reloads branches once each (the outer one), e.g. the old and new parent after a move, null = the whole tree; two `reloadNode()` running at once (a move's old and new parent, any answer order) keep the moved node (`unregister()` forgets a node only while the map still holds that object); `updateNode(id, data)` patches a loaded node in place (text, icon, cls, badge, own properties; `children` replaces the loaded subtree, `undefined` collapses it to lazy) and repaints without a reload or re-sort, `getNodes()` lists the loaded nodes; `dragNodes` / `dropOn` / `dropBetween` are reactive (switch them after construction, e.g. by a module setting: `syncDragDrop()` rewrites `data-go-drag` / `data-go-drop` / `data-go-drop-pos`, which WS/DragDrop reads per drag); `reloadNode()` while searching returns the promise of the debounced re-run (`scheduleSearch()`), rejected when the search fails, shared by the changes of one 300 ms window and resolved when the search is left; `reloadOnChanges: ['Entity']` (classic TreeStateTrait.applyEntityChanges): `client.watch()` + `stateChange` reload the tree, pushes during a reload coalesce into one more, then `entitiesChanged` {entities} for the host (dms / formbuilder FolderTree still carry their own copy), demo StoreMenu; Dev demo Tree; tests `tests/tree.test.mjs`; no extra columns) |
| EntityLoader (classic) | – | GO.neo (`entityLoader({entity, filter, sort, properties, limit, text, node})` in `src/tree/EntityLoader.mjs`: a `nodeProvider` over Entity/query + get, node ids `<entity>-<id>`, `filter(parent)` for nested levels, `limit` pages with "Show more...") |
| DescriptionList | – | GO.neo (`GO.component.DescriptionList`) |
| Empty state ("select an item") | – | GO.neo (`GO.component.EmptyState`: icon + text, icon from `moduleName` in ModuleRegistry; GO.detail.Panel shows it with nothing selected (`emptyIcon`, `emptyText`); other panes give it `cls: go-selection-empty` and toggle `go-has-selection`) |
| Avatar | – | GO.neo (`Format.mjs`: `avatarVdom()` for VDOM, `avatarHtml()` for HTML: photo `blobId` (thumbnail `size`), else `icon` or initials, on `color` or the name colour; see Avatars below) |
| ToolTip | tooltip/Base | neo; markup inside a component's `html` (a renderer string, a detail table): GO.neo `htmlTooltips(component)` (`src/tooltip.mjs`, main thread addon `WS/HtmlTooltip`): an element with `data-tooltip` shows that text, `data-tooltip-html` that HTML (innerHTML: escape what goes in, the attribute decodes once). neo's `data-neo-tooltip` reaches only vdom nodes: its delegated mouseenter (`Neo.manager.DomEvent.verifyMouseEnterLeave()`) looks the target up in the component's vdom, and a node of an html string has no id, so the addon follows `mouseover` on the main thread instead. Only descendants of a registered component show one: HTML a user wrote (a mail) may carry the attributes; the addon keeps the element, not its id, and refuses an id two elements carry, so copied ids give nothing. Its bubble (`.go-html-tooltip`, `go/shared/_components.scss`) takes neo's tooltip colours and grows with its text; it shows after 200 ms (at once within 300 ms of the last one), below the element or above it without room, and hides on leaving, a mousedown, Escape and a scroll of a container of the element (not any scroll: an overflowing toolbar scrolls on its own); tests `tests/htmlTooltipComponentMenu.test.mjs` |
| Swipe actions on a list row (no GOUI / ExtJS counterpart) | list/plugin/SwipeActions (one trailing action) | GO.neo (`GO.list.plugin.SwipeActions` + row base `GO.list.SwipeItem` on a `Neo.list.Buffered`; see Swipe actions below; demo `#dev/mobilelist`) |
| Phone menu from the bottom edge (GOUI / ExtJS: the context menu at the row) | menu/List (floating) | GO.neo (`GO.list.ActionSheet.show({items})`, `GO.menu.List` items; see Action sheet below; demo `#dev/mobilelist`) |
| Phone list of a grid (GOUI / ExtJS: the same table, narrower) | list/Buffered | GO.neo (`phoneList` on `GO.grid.GridPanel` / `EntityList` grid, default with `navigateOnRowClick`, tile from the columns: a `GO.list.PhoneList` of `GO.list.ListTile` rows replaces the rows at most 576px wide; see Phone list below; notes, demo `#dev/mobilelist`) |
| Bottom navigation bar (Flutter `BottomNavigationBar`; GOUI / ExtJS have none) | tab/header/Toolbar + Button (icon over text, but `role="tablist"`/`"tab"` and `aria-selected` belong to a tab container, so not reused) | GO.neo (`GO.navigation.BottomNavigationBar`, a `<nav>` container of `GO.navigation.BottomNavigationBarItem` (a `GO.button.Button` with `iconPosition: 'top'`): item `icon` a Material ligature or a picture URL (contains `/` or `.`, e.g. `moduleIconUrl()`; an `<img>` in the glyph: its `src` attribute is escaped by both vdom renderers, a CSS `url()` in the `style` attribute is not by the string renderer), `text` the label, `badge` a count like the module tab badges (hidden at 0); bar `activeIndex` (Flutter `currentIndex`; an index, not an item: it stays on its position when items change, the owner sets it again after changing them, an index past the items becomes -1 so nothing is marked and a later insert is not active by accident; the item gets `go-active` and `aria-current="page"`), a tap fires `select` {index, item} and leaves `activeIndex` to the owner, who decides what opens; padding `go.safe(bottom)` (see Safe area below); hidden while the on-screen keyboard is open: main-thread addon `WS/VisualViewport` (loaded when the bar mounts) sets `go-keyboard-open` on `<html>` while the visual viewport, times its pinch-zoom `scale`, is under 75% of the window height (removed again when the addon is destroyed); the active mark follows `insert()` / `removeAt()` / `removeAll()` / `replaceAt()` / `switchItems()` (`moveTo()` goes through it; marked once the outermost change is done, so `replaceAt()` keeps the index), and a new `items` array after construction becomes the items (neo alone would only store it): instances in it are kept and moved to their place, configs created, the other items destroyed (`[]` empties the bar); the `<nav>` is named by `ariaLabel` (default `t('Navigation')`); demo `#dev/bottomnavigationbar`, tests `tests/bottomNavigationBar.test.mjs`; MainView's phone bar holds the user's modules from `src/navigation/phoneNav.mjs` (`getPhoneNav()` / `setPhoneNav()`, up to 4, state `neo-phone-nav-<userId>` via `src/State.mjs`, so it follows the user; default address book, e-mail, notes, tasks; picked in My account → Look & feel; modules the user may not open drop out; "Menu" always last), e2e `e2e/phoneNavSettings.spec.mjs`) |
| Safe area (rounded corners, notch, home indicator; GOUI / ExtJS have none) | – | GO.neo (`Neo.php` sets `viewport-fit=cover`; theme-go `go.safe(<side>)` (`resources/scss/go/_go.scss`) is `env(safe-area-inset-<side>)`, overridable by `--go-safe-<side>` (Chromium has no insets: `e2e/safeAreaInsets.spec.mjs` sets them). What touches a screen edge pads itself by it: `.go-viewport` (top, sides, bottom; the bottom not where the phone bottom navigation bar holds the home indicator zone, the login screen has none), a full-screen dialog (`dialog/Base.scss` mixin `safe-area-dialog`: phone dialogs, popouts, maximized ones; top and sides, its last `.go-dialog-body > .go-dialog-buttons` gets the bottom inset added to its 1.6rem padding, a dialog without such a bar pads its own bottom; a phone on its side (height at most 576px): every dialog's sides), the app launcher, `GO.list.ActionSheet` (bottom and sides), top and bottom toasts. A new full-screen surface or bar at a screen edge uses `go.safe()`, not `env()` directly) |
| Device checks (ExtJS `GO.util.isMobileOrTablet()`, `isMobileScreenSize()`) | – | GO.neo (`src/util/device.mjs`: `isMobile()` = `Neo.config.hasTouchEvents`, `await isPhone(windowId)` = window at most `PHONE_WIDTH` (576 px, ModulePanel's one-panel breakpoint) wide; for behaviour only, a layout change is a container query) |
| Sortable, DraggableComponent | draggable/DragZone, DropZone | GO.neo (`enableDragDrop()` with `position: 'between'` (or `'both'`), `horizontal`, `dropIndex()`; `accept: {dragSelector: dropSelector}` for rows of different kinds and `dropInGroups()` for grouped lists (custom field sets and their fields); module sorting, custom fields admin, notes onto note books, Dev demo DragAndDrop. neo's `draggable/*/SortZone` (list, tree, container) is pointer based and sorts one component's own items, so it doesn't fit tables with kinds of rows) |
| MaterialIcon | – | GO.neo (`go-icon` CSS) |
| CollapseButton | – | GO.neo (`GO.detail.Card`) |
| Notifier | component/Toast | GO.neo (`Notify.mjs`: toasts; `alerts/NotificationCenter.mjs` + `NotificationPanel.mjs`: the bell's notification area with core alerts over SSE, legacy reminders, snooze/dismiss, desktop notifications and sound via addon `WS/Notifications`; `alerts/ActivityWatcher.mjs`: logout on inactivity) |
| Router | util/HashHistory | GO.neo (`MainView` → `GO.modules.ModulePanel` `route()`: registry `routes`, `pathRoutes`, see "Routing: one route() in ModulePanel") |
| State | state/Provider | GO.neo (`State.mjs`, localStorage (a state that goes to the server keeps its local copy per user as `state-user-<userId>-<id>`, so another login in the same browser never inherits it; the GOUI key `state-<id>` without a user and for the local-only names below; nothing is read or written while the shared worker switches accounts; Reset windows and grids keeps other users' copies), and per user on the server like the classic GO.state.HttpProvider: table `neo_state`, `core/Webclient/saveState` batched 2 s after a change, read with the session through `core/Webclient/getState` into `session.neoState` and preferred; only for the logged-in user (never while the shared worker switches accounts), a failed batch goes with the next change; names outside `[A-Za-z0-9_.:/-]{1,190}`, values over 64 KB and the per-browser markers `go-module-tabs-last-*` / `go-workspaces-last-*` stay local; server limits 1000 names and 2 MB per user) |
| Translate (`t()`) | – | GO.neo (`Translate.mjs`, `translator(package, module)`, GO language files) |
| Format, DateTime | util/Date (basic) | partial (`Format.mjs`: user date formats, `formatNumber()` / `parseNumber()` in the user's separators (`userFormat` gets dateFormat, timeFormat, decimalSeparator, thousandsSeparator, firstWeekday from `client.setUser()`); `decodeEntities()` for values of legacy stores) |

### Small fields of the ExtJS core

The `go.form.*` fields modules use most, with the ExtJS names (demo `#dev/form/SmallFields`, tests
`tests/smallFields.test.mjs`). Number, date and time follow the user's Look & feel settings
(`Format.mjs` `userFormat`); the text fields keep typed text while it means the same value and
rewrite it in the user's format when the focus leaves the field (the date picker trigger is
still inside the field: the first Tab lands there).

| Class | Value | Notes |
|---|---|---|
| `GO.form.NumberField` | Number or null | User separators, `decimals` (2), `minValue` / `maxValue`, `multiplier`; "1.5" works for decimal ","; right aligned. neo.mjs Number stays for plain integers |
| `GO.form.DateField` | "Y-m-d" | Text in the user's date format, also Y-m-d and a two digit year; picker weeks start on the user's first weekday (`dateSelectorConfig.weekStartDay` overrides); min / max checked |
| `GO.form.TimeField` | seconds (default), minutes (`inMinutes`), "H:i:s" (`asInteger: false`) | Text in the user's time format; takes "13:05", "1305", "1:05 pm", "9" |
| `GO.form.RadioGroup` | the checked option's value | `options` {label, value} (ExtJS items {boxLabel, inputValue}), option type kept, null is an option, `vertical`, `required` with an error line; a GO.form.FormContainer of neo Radios. The circle with a dot is the theme's look of every neo Radio (`resources/scss/go/form/field/CheckBox.scss`); `type: 'button'` shows segments instead |
| `GO.form.ImageField` | blob id or null | a person (`placeholderIcon: 'person'`, the default) is a round, cropped photo; any other icon (`image`, `business`, …) shows the whole picture in a rectangle, also when the icon changes later. So a logo, signature or document field must set `placeholderIcon`. A subclass that draws its own `img` takes the URL from `getThumbUrl(blobId)`: `lw` + `ph` of `api/thumb.php` fit without a crop, `w` + `h` without `zc` stretch |
| `GO.form.CheckboxGroup` | array of option values (with `name`) | See CheckboxGroup above |
| `GO.form.Switch` | true / false | neo.mjs Switch with the GO.form.BoolCheckBox value |
| `GO.form.LanguageCombo` | ISO code | `Neo.config.goLanguages`; default name "language", label "Language" |
| `GO.form.SelectCountry` | ISO code | core translation 'countries' sorted by name (`countryOptions()`); default name "country", label "Country" |
| `GO.form.PasswordGeneratorField` | text | Generate trigger: `length` (12) chars, copied to the clipboard, `generated` event; '' when empty |
| `GO.form.PasteButtonField` | text | Paste trigger (`readText()` of `src/clipboard.mjs`); a refusal shows a message; '' when empty |
| `GO.form.multiselect.Field` | ids in their own type, or [{<idField>: id}] | ExtJS go.form.multiselect.Field / go.users.UserGroupGrid from the standard components (2026-12-14; was a hand-drawn checkbox list): a `GO.grid.ListToolbar` (`title`, tbsearch) over a `GO.grid.GridPanel` on a `JmapStore` (`scrollLoad`, `relations`, `toRecords` adds `selected` from the value), a Name column (`rowData(record)` → avatar, name, description; or override `nameCell(record)`, as `GO.users.UserGroupGrid` with `groupCell()`) and a check column (`checkable: false` leaves it out); the value is a hidden `GO.form.multiselect.ValueField` named `name`, so the form collects it while the search stays an unnamed field; `value`, `isDirty`, `reset()`, `getSubmitValue()` on the list proxy it; a user change fires `change`. `idField` (ExtJS idField) keeps the loaded items' other properties; `GO.form.multiselect.Window` passes `idField` and resolves the same shape; test `tests/smallFields.test.mjs`, e2e `coreGroups.spec.mjs` |

### Form fields

| GOUI | neo.mjs | Status |
|---|---|---|
| Text, Textarea, Number, Password, Hidden, Display | form/field/* | neo |
| Checkbox, Radio, Color, Range, Time, Date | form/field/* | neo (`GO.component.CheckBox`) |
| ComboBox, Select | form/field/ComboBox | GO.neo (`ComboBox` remote, `LocalCombo`, `SelectField`); `ComboBox` `allowNew` (classic, entity combos): typed text that is no entry's text (case-insensitive) offers "Create new: …" above the list (`TextList` `createText`, event `createClick`), a click or Enter when nothing matches creates the entity (`displayField` = text, plus the values of an `allowNew` object) and selects it, with a `createDialog` that dialog opens with those values; `mayCreate: false` / read-only offer nothing; `minChars` (classic): shorter typed text does not query and drops a running query, the trigger lists all; `selectOnFocus` on every text field (`form/textSelectOnFocus.mjs`, classic TextField): entering an editable field selects its text; tests `tests/jmapComboAllowNew.test.mjs` |
| Fieldset, Form | form/Fieldset, form/Container | GO.neo `GO.form.Fieldset` via `fieldset(legend, items, {collapsible, collapsed})` (`src/form/fieldset.mjs`; neo's Neo.form.Fieldset disables folded fields, ours keeps them): settable `title`, legend is a button when collapsible, `Fieldset.toggleAll(container)` = ExtJS form builder Collapse all; demo `#dev/form/Fieldset`, tests `tests/fieldset.test.mjs` |
| DisplayField (`displayfield()`, `displaydatefield()`, `displaycheckboxfield()`) | form/field/Display (read-only text, no renderer) | GO.neo `GO.form.DisplayField` (`src/form/DisplayField.mjs`): `renderer(value, field)` → string, vdom or Promise ("Loading..." meanwhile), `htmlEncode`, `hideWhenEmpty`, `tagName`; helpers `displayDateField({withTime})`, `displayCheckboxField()`; leave it unnamed when the form must not submit it; tests `tests/displayField.test.mjs` |
| DataSourceForm (load/save an entity) | – | GO.neo (`GO.form.EntityPanel`); `save` event `{data, isNew, created}`, `created` = what Foo/set returned for a new entity (API key token); `create()` keeps what the user typed (`fieldUserChange`) before the first fill, also over a given default, as modified: GO.form.Dialog prepares a new entity only after its custom fields, and classic `setValues()` never cleared untouched fields (tests `tests/entityPanelTypedBeforeCreate.test.mjs`, e2e notes `notesTypeBeforeReady.spec.mjs`) |
| DateField, DateTimeField, DateRangeField, DurationField | form/field/Date (native input + picker) | GO.neo (`GO.form.*`; DateRangeField: custom range/from/until in a dialog instead of picker submenus; DateTimeField is a DateField with a time text input in the same outline (user's date and time formats, clear and calendar triggers, `labelPosition` default `'inline'`), so it lines up with DateField and combos in a `fieldRow` (e2e `dateTimeFieldInline.spec.mjs`, demo row in `#dev/form/DateTime`); its date and time inputs keep the classes `go-datetime-date` / `go-datetime-time`; `renderControl()` re-shows an emptied `timeText` (amd diary, iot); `hint` (GO.form.Field) is gone, a hint under it is a `.go-field-hint` component) |
| HtmlField (rich text) | – | GO.neo (`HtmlEditor`, main-thread addon; `HtmlEditorMentionPlugin`: "@name" suggestions at the caret, owned by the addon, provider in the worker; the query takes Unicode letters and words after a space ("@Jane D"), a query without matches shows "No results found" in comments and hides the list in the chat composer (`submitOnEnter`), where the "@" stays live (marked `empty`): longer text asks nothing, a Backspace correction asks again; a space only continues a live "@" (suggestions open or asked) one typed or deleted character at a time, so words after a picked mention or in text the caret moved into ask nothing. Legacy parity in the default toolbar: font size ± (`<font size>` 1–7), `insertTable` opens a table bar in the link bar row (rows, columns, padding, spacing, alignment, borders, caption; edits the table at the caret); clicking an image or table shows a resize frame in `body` (drag, or Tab from a selected image / table cell to the handle and arrow keys; images get width/height attributes). DOM helpers in `src/main/htmlEditorTable.mjs`: the addon imports `DomAccess`, which mocha cannot load. Chat composer mode (sf/chat MessageComposer): `compact` hides the toolbar, `submitOnEnter` fires `submit {value}` on Enter (Shift+Enter = new line, also with suggestions open; Enter on open mention suggestions picks one; without `submitOnEnter` Shift+Enter picks a suggestion as before), `dropFiles` uploads dropped files and fires `filesDropped {blobs}` instead of inserting them; the mention plugin fires `mentionPick {id, name}`, and `HtmlEditorMentionPlugin.userIdProvider` gives value = user id with the display name inserted (`insert` on a suggestion). After a send, clear the sent text with `replaceIfUnchanged(sentHtml, {text: rest})` (addon `replaceValue`: compare and replace in one main-thread step, so a keystroke after the last `flush()` is not lost; `{replaced: false, value}` → compute the rest from `value` and call again; it waits for an editor that is closing and rejects when that one did not hand back its HTML, appends the text without taking the focus when the editor doesn't have it, and rejects when the editor is gone), not `flush()` + `value = ''`. Demo: the second editor of `#dev/form/HtmlField`; open it from another dev page, a deep link to it races the editor's mount ("HtmlEditor: node not found", also on neo-ui)). GOUI HtmlField commands for a custom `toolbar` (the comment editor): `style` (a worker `GO.menu.List` of paragraph / heading 1–4 / pre, addon `formatBlock`), `code` (inline `<code>` toggle in the addon, a zero-width space when nothing is selected, as GOUI), `justifyLeft/Center/Right`, and `attach`: a label for the file input with the id in `attachInputId` (`AttachmentsField#getInputId()`), left out without one). `Format.sanitizeHtml()` keeps of a `style` only `text-align` keywords and `color` / `background-color` as hex or `rgb()`, so aligned and coloured text from the editor survives in comments and other sanitised HTML |
| CodeField (sf/codemirror `sfcodemirroreditor`) | – | GO.neo (`form/CodeField.mjs` + core main-thread addon `main/addon/CodeMirror.mjs`: CodeMirror 5 (`codemirror@5` of `views/neo/package.json`, kept by `buildScripts/release.mjs`), modes on demand by name / extension / MIME; `mode` ('json' validates with the parse message), `editorHeight` (neo owns `height`; `'auto'` grows with the text, classic editor without a height), the classic add-ons (active line, matching and closing tags, fold gutter), `readOnly`, `required`, the classic `codeMirrorConfig` options `lineNumbers` (on), `lineWrapping` (off), `autoCloseBrackets` (on), `font` `{family, size}` (inline on the editor's holder; prose: `{family: 'inherit'}`), `insertText(text)` at the cursor replacing the selection (classic `insertAtCursor()`; false when read-only, the fallback textarea appends); CodeMirror's own sheets load in layer `neo.vendor` and the core font rule is `:where()`, so a module sheet restyles the editor without `!important` (`.my-editor .go-codefield-editor {font-family: inherit}`); text equal to the editor's text of the loaded value keeps the loaded value (no dirty form); dark theme `material-darker` while `body.dark`; a monospace textarea when the library does not load; demo `#dev/form/CodeField`) |
| EditorJsField (sf/editorjs `editorjsfield`) | – | GO.neo (`form/EditorJsField.mjs` + core main-thread addon `main/addon/EditorJs.mjs`: Editor.js and its tools from sf/editorjs `views/extjs3/`; value the document `{time, blocks, version}`, null when empty; a document equal to the editor's first save of the loaded value keeps the loaded value (no dirty form), a per-mount token drops late events of an old mount (popout); image uploads as blobs through the field, URL images via `sf/editorjs/Editor/uploadFromUrl`; stored inline HTML cleaned before rendering; Word paste fixes; `setValueFromHtml(html)` converts HTML to blocks as a user change (dms .docx); without sf/editorjs installed (`ModuleRegistry.isInstalled()`, session `installedModules` from `core/Webclient/getState`; a right in it is not needed, as classic loads every installed module's scripts for everyone) or when the library does not load the field shows a translated message (`messageNode`) and the document as read-only text, the value stays, a required field does not block the save, and without the module nothing of it is requested (e2e `moduleGuards.spec.mjs`); users: amd/dms content, step-by-step and risk dialogs, amd/pms job and job report dialogs, amd/formbuilder EditorJs field type; pure helpers `form/editorJsDoc.mjs` (`editorJsToHtml()` for read-only cards, `editorJsSame()`, `toEditorJsDoc()`); demo `#dev/form/EditorJsField`; `placeholder` = classic `editorConfig.placeholder`) |
| SignatureField (amd formbuilder / pms `SignatureField.js`), pms `SignatureDialog.js` | – | GO.neo (`form/SignatureField.mjs` + core main-thread addon `main/addon/SignaturePad.mjs`, library vendored in `views/neo/lib/signature_pad/` (v5.1.3, MIT); moved from amd formbuilder neo; value the classic pair `{image: PNG data URL, data: [strokes]}`, null without a signature (pms keeps them as `signature` + the JSON of `signatureData`); "Tap to sign" mask until tapped (`masked: false` without), Mask / Clear, `required`, `readOnly`; `penColor` (ink of new strokes), `padWidth` + `padHeight` (both: pad at most `padWidth` CSS px wide at their aspect ratio, PNG exported at exactly that pixel size on every screen, else 350×150 × device pixel ratio; sf/esign 600×200 within the server's 1200×600 cap), `padBackground` (drawing area only, the PNG stays transparent; white paper in the dark theme); all changeable later (addon `setOptions()`, which exports the PNG again at a new size); on a sized pad the strokes follow a resize (rotated phone) and the value is sent again; stored strokes stay in the CSS px of the pad they were drawn on; a stored image without strokes is a picture, drawing on it starts a new signature (cleared in the capture `pointerdown`, never in `beginStroke`, which would end the stroke after its first dot); a per-mount token keeps a late `destroyInstance()` of an old mount (popout) from removing the new pad; helpers `isSigned()`, `signatureImage()` (PNG data URLs only); `form/SignatureDialog.mjs` `SignatureDialog.sign({appName, windowId, name, value})`: "Provide Signature for <name>" with Confirm, resolves `{image, data}` (`{image: null, data: []}` when confirmed empty), null when closed; demo `#dev/form/SignatureField`) |
| MarkdownField | – | GO.neo (`MarkdownField`: textarea + main-thread addon `MarkdownEditor`, toolbar, preview, image paste / drop / upload; `src/Markdown.mjs` renders with `marked` + `Format.sanitizeHtml()`; no EasyMDE/CodeMirror) |
| ChipsField, AutocompleteChips, AutocompleteField | form/field/Chip (basic) | ChipsField: GO.neo (`GO.form.ChipsField`, async textInputToValue/chipRenderer); AutocompleteChips: GO.neo (`GO.form.Chips`, entity ids, ▾ menu; tasks categories); AutocompleteField: GO.neo (`GO.form.AutocompleteField`, JMAP entity or `fetch(text)`, `valueProperty`, `valueToText`; `multiline` (a textarea that grows with its lines), `menuItem(record)` (extra item props: `detail`, `icon`), `buttons` [{icon, title, handler(value), hidden(value)}] in the box; Escape with the suggestions open closes only them (`ownsEscapeKey()`, read by GO.Window); calendar location and participants); AutocompleteChips `properties` = fetched properties; `clickable: true` (ChipsField / AutocompleteChips, ExtJS dms `DocumentChipsOverride` `clickable`): a chip click opens its entity through `resolveRoute()` (ModuleRegistry `routes`), the remove button still removes; `chipEntity(value)` → `{entity, id}`, AutocompleteChips gives it from `entity`; coloured chips: `chipRenderer` may return `{text, color}` (hex with or without `#`, anything else is ignored), the text is black or white by `Format.isLightColor()`, AutocompleteChips `colorField` colours by an entity property (menu picks need no Entity/get); create from text (classic ComboBox `allowNew`): AutocompleteChips `createNew: async (text, field) => id` puts "Create '…'" first in the menu for any typed text, also when entries match, Enter creates unless an entry has exactly that name (case-insensitive), a failure is notified and adds nothing; it runs at pick time, so a closure reads the host's current extra values (e.g. `companyId`); ArrowDown in the input opens the menu with the focus in it |
| ArrayField, ContainerField, MapField, ListField | – | ArrayField, ContainerField: GO.neo (`src/form/nestedFields.mjs`); ArrayField `sortable: true` (ExtJS `go.form.FormGroup` sortable): a row is dragged by its `FormGroup.dragHandle()`, the order is the value (dirty after a move), an ArrayField in a row sorts its own rows; `dragGroup: 'x'` (ExtJS formbuilder `FormGroupItems.js` initSortable): rows move between FormGroups of the same group (dropped before / after a row, or onto an empty one), Alt / Ctrl / ⌘ copies (also within one), a moved or copied row is rebuilt from its value through `dropValue(value, {copy, source})` (formbuilder drops `id`), a reorder keeps the row; a move fires `change` on both FormGroups, a copy on the target only; a row finishes its fields (`flush()`) before it is moved; nested FormGroups need their own groups; `addValue(value, index)` inserts before the row at `index` ("add after": index + 1). The WS/DragDrop addon reads ids by attribute: a row is a `<form>`, and a field named `id` in it clobbers `form.id`; MapField: GO.neo (`GO.form.MapField`, object keyed by id, `keyFieldName` / `valueFieldName`); ListField: GO.neo (`GO.form.ListField`, `renderValue` HTML, records of a `store`) |
| CheckboxGroup | – | GO.neo (`GO.form.CheckboxGroup`: legend + toggle-button checkboxes, one field per option; with a `name` one field with the array of the checked options' values, ExtJS go.form.CheckboxGroup) |
| DatePicker / MonthPicker / WeekPicker | component/DateSelector | neo (a field's picker); a month to pick a day or, with `enableRangeSelect`, a range by dragging: GO.neo `GO.component.DatePicker` (`select` {date}, `selectRange` {start, end}, `setValue(start, end)`; calendar sidebar); MonthPicker, WeekPicker: GO.neo (`GO.component.MonthPicker` / `WeekPicker`, ISO weeks, `select` {date}) |

## GO core (GOUI `groupoffice-core`)

| GOUI | Status |
|---|---|
| JMAP client, Entities, Modules | GO.neo (`jmap/Client`, `JmapStore` (`scopeKeys`: one of these filter keys must hold a value by PHP `empty()`, else `load()` empties the store, drops a running answer and stops push reloads until the next scoped load, `loadMore()` fetches nothing; for server filters that add no condition when empty, e.g. amd/pms `vessel` / `componentIn`; tests `tests/jmapStoreScope.test.mjs`; `queryArgs`: extra Entity/query arguments next to filter/sort on `load()` and `loadMore()`, classic `go.data.Store` `baseParams`, e.g. amd/dms `{viewType: 'combo'}` so Folder/query does not force `parentId = null`; `ComboBox` passes its own `queryArgs` to its store; `client.queryGet(entity, {queryArgs})`; tests `tests/jmapStoreQueryArgs.test.mjs`; `toRecords(list)`: rows made from the queried entities (sf/chat Files: a row per attachment), paging, `keepCount` and `totalCount` then count entities, a first page without rows loads on inside `load()` (its error rejects `load()`); numbered paging goes back to the last page only when the query ids of a page are empty and the page number changes; a push during the first load (`isLoaded` false) reloads once after it; tests `tests/jmapStoreRows.test.mjs`; `autoSort` is off by default (2026-12-07): neo's collection would re-sort loaded rows locally by the raw field (a relation id where the server sorted by the related name), undoing the server's order; `autoSort: true` for local ordering; `serverSortProperties` may map a field to a list, sorted in turn: Tasks `{tasklistId: ['tasklist', 'tasklistId']}` keeps lists of the same name apart (one group header each), the grid state keeps only the first; tests `tests/jmapStoreSort.test.mjs`), `ModuleRegistry` (`userRights(pkg, name)` / `isAvailable(pkg, name, right)` from the session; `mayManage(pkg, name)` is THE module management rule for neo modules (administrators always, else the module's `mayManage` right; nobody for a module without a session capability) and `permissionLevel(pkg, name)` the module level 0/10/50 built on it (classic go.Modules permissionLevel); don't write local mayManage/moduleLevel helpers, tests `tests/moduleRegistryRights.test.mjs`; `isInstalled(pkg, name)` from the session's `installedModules` (`core/Webclient/getState`, read by `Client#setSession()`; also without a right, go.Modules.isInstalled()), `getSettings(pkg, name)`, go.Modules.get().userRights/settings; `getModules(key)`; registry key `replaces: ['package/folder']`: while the user has access to the module, the modules it names have no tab, main menu / app launcher entry, "+" entry, badge or "Start in module" choice (`getShown()`, which the shell's tab bar, main menu, launcher, "+" menu, `Badges.mjs` and the main menu dot read); they stay in `getAvailable()`, so their routes (`#tasks`, a start page portlet row, a link, the header search) still open their view, without a tab, and their portlets, settings cards, hooks, link types and detail views stay, as classic amd/tasks only hid community/tasks' tab and start menu entry; tests `tests/moduleRegistryReplaces.test.mjs`; entity → module (classic go.Entities): `entitiesOf(module)` (registry key `entities: [...]` plus the entity keys of `routes`, `detailViews` and `linkTypes` without a filter; a filtered link type or a badge may name another module's entity), `entityModules(entity)` (case-insensitive), `isEntityAvailable(entity)`: false when only modules without the user's access declare it, true for an entity no registered module declares (core entities, modules without neo views: the server's ACL alone decides, so such a module needs a neo `Index.mjs` with `entities` to be filtered); the header search (`GO.search.SearchField`) leaves out the rows that are not available (asks the server for 50, shows 20), as classic did (the Search entity checks the row's ACL only, not the module), e.g. crew members for a user without amd/crew; tests `tests/moduleRegistryEntities.test.mjs`, e2e `e2e/moduleReplacesBadgeColor.spec.mjs`); module hooks `onMainView`, `onCreateUserDialog`, `fileHandlers`, `calendarDayDecorators` (icons per day in the neo calendar), see `docs/neo-small-modules.md`; registry key `blobEditors: {extensions, title, icon, open({appName, windowId, blobId, fileName, readOnly})}` (or a list): an editor for any JMAP blob (classic/GOUI the module's own `openBlob()`, community/syncfusion), `open()` resolves to a window firing `save` {blobId, fileName} and `close`; `src/blobEditors.mjs` `blobEditors(fileName)` lists those of the extension, `openBlobWith(editor, {blobId, name}, component, {save})` opens one, read-only without `save` (the caller decides what a save does); offered as "Open with <title>" in `GO.form.AttachmentsField` and the e-mail composer's uploaded attachments (a save replaces the attachment's blob, not while the field is disabled; content another attachment already has keeps that one), `GO.form.BlobField` (replaces the field's blob) and `GO.preview.FilePreviewWindow` for files with a `blobId` (the caller's `saveBlob({file, index, blobId, fileName})`, else read-only); e-mail message attachments reach Syncfusion through "Open with" (a temporary Files file, `fileHandlers`) and detail FilesPanel files through `openFile` (Files files, not blobs); `Badges.mjs`: counts on the module tab and main menu item (GO.mainLayout.setNotification()), registry key `badge: {entities, count, color}` recounted on push, or `badges.set(name, count)`; `color` is the CSS colour of the count (setNotification()'s third argument, amd/tasks `'orange'`), set as `--go-badge-color` on the tab, main menu item and launcher tile (`badges.color(name)`, tests `tests/badgeColor.test.mjs`), default the danger colour; a dot on the main menu button while a closed module has one; calendar invitations, tasks due, e-mail unseen; `NotificationCenter` message `muteSound`: the user property that mutes its sound, default `mute_reminder_sound`) |
| Real-time channel (sf/rtm `views/extjs3/Module.js`, Pusher protocol over Sockudo) | GO.neo (`src/Rtm.mjs`, one per App worker, `rtm.start()` from every main view): own minimal Pusher client (no pusher-js; its browser build needs `window`), only while `go:sf:rtm` is available and its settings have `appKey` + `host`; URL as pusher-js (`wss` when `forceTls` or the page is https), signs `private-user.<id>` through `go/modules/sf/rtm/auth.php` with the session CSRF token, answers `pusher:ping`, pings after the activity timeout and drops the socket without pong; reconnects with `retryDelays` (none on close codes 4001-4099; 4000 retries over wss; also when auth.php fails), messages only while the session is still that user's, stops on logout, starts again on `userChanged`. Messages `[package, module, method, args]` go to the registry key `rtm: {method: args => …}` of a module the user has access to (`rtm.dispatch()`); `module` is the module's folder, so a module registered under another name sets the registry key `module: '<folder>'` (amd/tasks registers as `amdtasks` with `module: 'tasks'`; `folderOf()` in `ModuleRegistry.mjs`, which also orders it by its folder's entry point and keeps it out of the classic apps). sf/rtm's own messages are built in (`rtm.builtIns`): `sendEntityChange [entityName, data]` fires `rtm.on('entityChange', ({entityName, data}) => …)` (no client entity cache like `go.Db`: a module view merges the pushed record itself, and removes its listener on destroy; these entities send no JMAP `stateChange`), `download {path|url}` saves a JMAP download path or a same-origin http(s) `url` with the download addon and opens another origin in a new tab with `noopener` (no user gesture: a popup blocker may stop it, as in classic), other schemes are refused (`rtm.downloadUrl()`); a built-in only takes its own methods, others still go to a registered `sf/rtm` `rtm` key; both run once per App worker, in its first window (classic: every tab). Not ported: the pong → `go.ActivityWatcher.activity()` keepalive. Tests `tests/rtm.test.mjs`, Dev demo `#dev/core/Rtm` |
| Upload (`client.upload()`, ExtJS `go.Uploader`) | GO.neo (`jmap/Uploader.mjs`: XHR with progress, queue of `maxConcurrentUpload`, `maxSizeUpload` check, abort; `component/UploadPanel.mjs` shows the uploads of a window bottom right; used by `UploadButton` `autoUpload`, `BlobField`, `AttachmentsField` (`blobToItem(blob)`: the item of an uploaded file, a subclass keeps more of the blob; calendar event links map), `ImageField`, `MarkdownField`, `FilesPanel`, imports; folder upload (ExtJS `go.util.openFileDialog({directory: true})`, `DnDFileUpload.js`): `UploadButton` `directory: true` (folder chooser, `webkitRelativePath`) and folders dropped through `enableDragDrop(…, {files: true})` (main thread `src/main/droppedFiles.mjs` reads them recursively, each dropped File gets `subfolder`); the blob then carries `subfolder` (array of folder names, `subfolderOf(file)`), what `processUploadQueue` reads from `[{id, name, subfolder}]`; an icon-only `UploadButton` (`buttonText: ''`, `tooltip`) is named by its tooltip; `UploadButton` is a focusable `role=button` label (tabindex 0, -1 when disabled) whose Enter and Space click the input through `WS/FileChooser` `open`, and the input is emptied after each choice (an input that keeps its files fires no `change` for the same file again) by `WS/FileChooser` on the main thread: a `change` listener on the document clears every `.go-upload-input` once `Neo.main.DomEvents` on the body has posted its files (postMessage copies them at once), so there is no round trip that a quick second choice or a replacement input under the same id could race; the addon is loaded on mount, and when it loads it empties the upload inputs that already hold files (chosen before it was there); the Space registration (`registerPreventDefaultKeys`) is dropped on unmount in the window it was made in; an upload belongs to the account that started it: a queued one is dropped when the session's `userId` changed by its turn, running ones are aborted on the client's `userChanged` and `logout`, `uploadMany()` returns no blobs when the account changed before the whole batch settled (AbortError, tests `tests/editorUploaderRaces.test.mjs`, which pass only in the full `mocha tests/` run, after `htmlEditorChat.test.mjs` loaded the addon; an `Uploader` other than the default one calls `destroy()` to drop its client listeners); demo `#dev/core/Upload`, tests `tests/folderUpload.test.mjs`) |
| Kanban board (GOUI has none; ExtJS business/kanban) | GO.neo (`GO.board.Board`, see "GO.board.Board" below; first user: tasks board view) |
| Gantt chart (GOUI and ExtJS have none) | GO.neo (`GO.gantt.Gantt`, see "GO.gantt.Gantt" below; demo `#dev/core/Gantt`; first user: sf/projects plan view) |
| Resource scheduler / timeline (vis-timeline in amd/crew) | GO.neo (`GO.scheduler.Scheduler`, see "GO.scheduler.Scheduler" below; first user: crew planning) |
| PDF / image preview (ExtJS amd/libs `PdfViewPanel`; GOUI has none) | GO.neo (`GO.pdf.PdfViewer`, see "GO.pdf.PdfViewer" below; demo `#dev/core/PdfViewer`; users: crew certificate verification, later dms and invoices) |
| PDF page export: range, thumbnails, print, download, save, e-mail (ExtJS amd/libs `PdfPageExportDialog`; GOUI has none) | GO.neo (`GO.pdf.PdfPageExportDialog`, see "GO.pdf.PdfPageExportDialog" below; demo `#dev/core/PdfViewer`; users: dms document detail, later invoices) |
| File preview by extension (ExtJS amd/dms `PdfViewPanel`, `FileViewPanel`, `ImageViewPanel`, `MarkdownViewPanel`, `MediaViewPanel`, `SheetViewPanel`, `DocViewPanel`; GOUI has none) | GO.neo (`GO.preview.FilePreview` and `GO.preview.FilePreviewWindow` for a list, see "GO.preview.FilePreview" below; demo `#dev/core/FilePreview`; users: dms document detail, files `FileDetail`) |
| auth/Login | GO.neo (`apps/go/view/LoginView.mjs`: forgot credentials, 2FA via `loginPanels`; core's own steps in its `CORE_LOGIN_PANELS`: `forcepasswordchange` → `GO.login.ForcePasswordChangePanel` (LoginView adds the login's password as `currentPassword` when it sends that step and empties all cards on success and cancel); the System settings login message (`Neo.config.goLoginMessage` from `webclient/Neo.php`, through `sanitizeHtml()`) below the window. Authentication domains: `client.reloadAuthDomains()` reads `session.auth.domains` again and fires `authDomains`, an `EntityListPanel` with `authDomains: true` (IMAP, LDAP servers) calls it after each load, save and delete, `GO.systemsettings.AuthenticationPanel` shows or hides its default domain with it; tests `tests/loginAndAuthDomains.test.mjs`) |
| Main area (GOUI/ExtJS card per module) | GO.neo `apps/go/view/MainView.mjs`: one card per module. Modules extend it through `mainViewExtension` (extra cards, top-bar items, routes, claimed module views; `docs/neo-small-modules.md`, "Main view extensions"). The module sf/workspaces (sf-mono, off by default) adds workspace tabs next to the module tabs, each a dock (`GO.sf.workspaces.Workspace` over neo's dock; panels side by side, added from a module tab's right click menu or dragged from the launcher, maximize, saved per user and screen profile; `docs/neo-workspace.md`) |
| MainThreeColumnPanel, TableTitle | GO.neo |
| DetailPanel | GO.neo (`GO.detail.Panel`: toolbar, standard cards, `load(id)`, see "Entity detail" below; `detail/Card` + panels, `GO.detail.PropertyList` for label / value lines); `Card` `capability` hides a card without module access (history, comments, files); `Card` `stateId` saves the collapsed state, `collapsed: true` starts collapsed until the user opened it once (ExtJS `collapsed` + `stateful`) |
| Comments, Files (legacy files), History | GO.neo (`CommentsPanel`, `FilesPanel`, `HistoryPanel` + `HistoryDetailDialog`). `FilesPanel` takes files dropped from the desktop; with the files module's neo UI a click opens the file with the user's file handler (ModuleRegistry hook `openFile`) and "Browse files", the detail toolbar's Files button and a click on a subfolder open a file browser window rooted at the entity's folder (ModuleRegistry hook `openFolder` `{appName, windowId, rootId, folderId?}`, files `view/FileBrowserWindow.mjs`, ExtJS `GO.files.openFolder()`): the page stays on the record; without that hook `#files/folder/<id>`. A name collision asks per file (`OverwriteDialog.storeInFolder()`). Host hooks `canUpload` / `canBrowse` (record => Boolean, also on the drop path; `updateAccess()` when what they read changes, e.g. a status in a dialog); a refused upload shows "No items found" instead of the drop zone. In a GO.detail.Panel subclass pass them through `getCard('files')`; in a FormWindow add it with `addCard()` and call `setEntity()` on `formReady` / `save` with a record carrying `filesFolderId` (upload disabled until then; demo `#dev/core/FormWindow`, tests `tests/filesPanel.test.mjs`) |
| FilterPanel (saved EntityFilters) | GO.neo (`FilterPanel`, `FilterDialog`; value editors per filter `type` in `filter/filterTypes.mjs`: `string` (contains / equals / starts with / ends with; the `text` filter plain), `number` (= > >= < <=), `date` (before / after today plus N days / months / years, before / after / on a date, empty), `select` {options}, `user`, `group`, `entity` {entity, jmapFilter}, `link`; a saved value an editor can't show is kept unchanged; the entity's custom fields are added as filters. Conditions are a `GO.filter.FieldSet`: All / At least one / None (AND / OR / NOT), rows, sub groups edited in `GO.filter.SubConditionsDialog`. A Permissions card (SharePanel) in FilterDialog and VariableFilterDialog. `searchFilter(text, filters, entity)` gives a toolbar search GO's `name:value` syntax, ExtJS go.util.Filters.parseQueryString; "Input field" = EntityFilter type variable, `VariableFilterDialog` + a chips field per filter in the panel (a date filter: one GO.form.DateRangeField range), values ORed, ExtJS go.filter.VariableFilterPanel; dependent input fields: an `entity` filter with `scopeFilter: 'vesselId'` offers the entities of `filterPanel.setScope({vesselId})`, which clears all input fields (ExtJS amd pms stateFilter / resetFilters()); tests `tests/filterDialog.test.mjs`) |
| Global search | GO.neo (`SearchField`) |
| App launcher (main menu; ExtJS 6.8 `MainLayout.js` startMenu, Paper `#startMenu`) | GO.neo (`view/AppLauncher.mjs` + `AppLauncher.scss`): full-screen overlay (blur + dark backdrop, solid without blur on phones, 3-4 columns), logo of System settings → Appearance (`Neo::brandingCss()` `.go-app-launcher-logo`), search over module name + title (focused on open, not on touch devices; Enter opens the first match), tiles with the `core/moduleIcon` blob (`moduleIconUrl()`, `mtime` = session `cacheClearedAt`), counts of `Badges.mjs` (`setBadge()`), classic-only apps (D3) marked, open in a new tab; arrow keys / Home / End over the grid, ArrowUp from the first row back to the search, Escape or a click outside closes and returns focus to the button. Events `open` {name, app}, and with Shift `openBeside` {name, app, preventDefault()} for the planned dock workspace (no listener yet: opens as usual). My account → Look & feel "Main menu": launcher (default) or the old list, per user in this browser's localStorage (`getMainMenuMode()` / `setMainMenuMode()`, State key `neo-main-menu-<userId>`, stored when My account is saved, not on cancel, and not with User/set). 6.8's sub-menu modules (`inSubmenu`) are tiles with the rest, as in 6.8; neo has no sub-menus. The default logo of launcher and header, `views/neo/resources/images/logo-white.svg`, is the classic Paper artwork (outlined paths, no text) and reads "Group Office"; writing "GroupOffice" needs new artwork from Intermesh, or a logo uploaded in System settings → Appearance. The header's tooltip is the `title` setting (default "GroupOffice"). Dev demo `#dev/core/AppLauncher` |
| FormWindow (entity dialog: load, save, validation, links, custom fields) | GO.neo (`form/Dialog.mjs`; `dialog/TabbedFormDialog.mjs` for a record of a legacy controller: with `formControllerUrl` (e.g. 'zpushadmin/device') `open({remoteModelId})` loads `<url>/load` (static `loadValues(data)` maps it) and Save posts the changed values + id to `<url>/submit` (true/false as 1/0, null as '', objects as JSON), the answer's `validationErrors` mark the fields; without it the caller passes `values` and a subclass implements `save(modified, values)`) |
| PrincipalCombo, GroupCombo | GO.neo (`form/field/PrincipalCombo`, `GroupCombo`, `PrincipalList`) |
| links/ (LinkBrowser, CreateLinkButton/Field, LinkDetail, SelectSearch) | GO.neo (`src/link/`: browse/add links on saved entities; `CreateLinkButton`/`CreateLinkField` collect links for a new entity, FormWindow `hasLinks` creates them after the first save, `addLinkOnSave()`; `AddLinkButton` menu lists "new item" entries modules register as ModuleRegistry `linkWindows` (ExtJS `linkWindow`), each a `linkWindow.mjs` that opens the dialog without the module's main view; `LinkCards` in the detail views holds the generic `LinkDetail` plus the cards modules register as `linkDetailCards` (ExtJS/GOUI `linkDetailCards`, e.g. `GO.links.DetailPanel` with Link filters), whose entities `LinkDetail` leaves out; all of them are `GO.links.LinkGridCard` grids, see "Link cards" below; `CreateLinkWindow` and `LinkBrowser` have the link type list `GO.links.EntityGrid` (also in the header `SearchField`), `CreateLinkWindow` a sort button, `showDescription` and `singleSelect`; `EditLinkDialog.edit()` edits a link's description from the LinkBrowser rows; link titles and icons come from `src/links/linkTypes.mjs` plus the modules' ModuleRegistry `linkTypes` (`{Entity: {title, icon}}`, "Entity,filter" for a Search filter, title translated in the module; offered in the type list and "Has links to..." filter to users with the module); `LinkDetailWindow.open()` shows an entity's detail outside its module from the GO.detail.Panel the module registers as ModuleRegistry `detailViews`, ExtJS `linkDetail`; demo `#dev/core/Links`) |
| customfields/ (FormFieldset, DetailFieldset, Types, admin) | GO.neo (`src/customfields/`; a module's runtime field type: ModuleRegistry `customFieldTypes: () => import(...)` of a file calling `registerType(name, {formField, detailHtml, cellHtml, nameEntity, column, filter})` from `types.mjs`, loaded by `customFields.load()`; `filter(field)` gives its FilterPanel definition; admin editor types stay `customFieldsAdmin` / `registerFieldType()`) |
| permissions/SharePanel (ACL) | GO.neo (`permissions/SharePanel.mjs`, ExtJS go.permissions.SharePanel from the standard components (2026-12-14; was a hand-drawn list with its own search input and `<select>`): a `GO.grid.ListToolbar` (All / Users / Groups as `.go-segments`, "Groups" first like GO 26, tbsearch) over a `GO.grid.GridPanel` on a Group `JmapStore` (`relations: ['user', {name: 'users', limit: 3}]`, `toRecords` adds `level` / `selected` from the value, `inAcl` lists the ACL members first); columns Name (avatar, first members), Level (a `LocalCombo` cell editor that starts on one click, left out when `levels` has one level: ExtJS showLevels false, e.g. Visible to), a check column (checking grants the first level) and the people icon; the value is a hidden `ShareValueField` named `name`, so the form collects it while the toolbar search stays an unnamed field; `value`, `isDirty`, `reset()`, `getSubmitValue()` on the panel proxy it; `setAclId(aclId, value)` for a legacy ACL without a JMAP entity, e.g. a files folder, loaded and saved with `permissions/legacyAcl.mjs` `loadAcl()` / `saveAcl()` (core/aclGroup); `readOnly` without manage permission: `mayEditCell` refuses the check boxes and the level editor (classic disabled the whole grid; the search, the filter and the people icon stay), test `tests/formWindowSharePanel.test.mjs`, e2e `notes.spec.mjs`, `coreGroups.spec.mjs`; the people icon opens `groups/GroupMemberWindow.mjs` with all members, ExtJS `go.groups.GroupMemberWindow`) |
| alert() / confirm() | GO.neo (`view/ConfirmDialog.mjs`: `ConfirmDialog.ask({title, message})` yes/no, `ConfirmDialog.choose({title, message, buttons: [{id, text, cls, ui}]})` resolves the clicked id (Cancel button `id: null`, close = null), `ConfirmDialog.alert({title, message})` OK only; message is plain text). Keys as classic Ext.Msg: the primary (`ui: 'primary'`) button is the default one, focused on open and pressed by Enter (OK, Yes; a choose() without a primary button has none), Escape closes = No / null; a single-line `TextPrompt` answers OK on Enter in its field) |
| Wait dialog around one long server call (classic `Ext.MessageBox.wait`, sf/openvpn and sf/wireguard `ProgressDialog`) | GO.neo (`WaitDialog.mjs`, `GO.WaitDialog`: `WaitDialog.run({appName, windowId, title, text, icon, successText}, () => promise)`; modal, no close tool and Escape ignored while the call runs (the status text takes the focus and `trapFocus` keeps Tab inside, so keys don't reach the page behind the mask; the call starts only once the dialog is mounted and holds the focus, so neither the call nor a key reaches the page before the mask is up), title "Processing..." and text "Please wait..." by default, indeterminate bar, Material `icon`; success: `check_circle` and `successText` (default "Complete!"), closes itself after `WaitDialog.successDelay` (1.5 s) and then resolves with the call's result, `successText: null` closes as soon as the call answers; error: `error` icon, the message, closable, and the promise rejects at once with the call's error (the dialog shows it: don't `notifyError()` it again; a rejection without a reason shows "Error"); one run per `appName/windowId` at a time (the dialog is modal): a second click on the launch button before the mask is up rejects at once with "The action is already running", without a dialog or the call; tests `tests/waitDialog.test.mjs`, demo `#dev/window/WaitDialog`) |
| Window with server text (install output, status, log, config; the modules built it inline) | GO.neo (`TextWindow.mjs`, `GO.TextWindow`: `TextWindow.show({appName, windowId, title, width, height, text \| load: () => Promise<String>, mode, save: async text => {}})`, default 600×400 px, maximize tool, modal with `trapFocus`, the focus goes to the first header tool on opening (a CodeField has no editor yet then); opens at once and fills when `load` answers (a failed load is notified, the window stays empty); without `mode` an escaped, wrapping `<pre>`, with it a `GO.form.CodeField` that fills the window (`mode: 'txt'` for plain text: `json` would validate); read-only without `save`; with `save` Cancel / Save, editable and Save enabled only after `load` answered, a second click while saving does nothing, `save` without `mode` is ignored, Save runs `save(text)` inside `WaitDialog` (title of the window, "Saving...") and closes on success, stays open on an error with the message in the wait dialog; tests and demo as WaitDialog) |
| Password prompt (go.PasswordPrompt, classic `Ext.MessageBox.prompt` with an optional password) | GO.neo (`PasswordPrompt.mjs`: `PasswordPrompt.ask({appName, windowId, title, message})` resolves the password as typed (never trimmed: its field keeps the input's own value, neo's text field trims on input and on focus leave; `TextPrompt` trims, don't use it for passwords), `null` on Cancel / close; OK with an empty field shows "Required field" unless `allowEmpty: true`, which resolves `''`) |
| AboutDialog | GO.neo (`dialog/AboutDialog.mjs`, `GO.dialog.AboutDialog`: avatar menu About, legacy `core/about`) |
| Overwrite question of an upload queue (ExtJS files `sendOverwrite()`, dms MainPanel) | GO.neo (`view/OverwriteDialog.mjs`: `OverwriteDialog.ask({file, failed})` resolves `'yes'`, `'yestoall'`, `'no'`, `'notoall'` or `null` (cancelled), the legacy `overwrite` parameter; `failed` lists the files not stored (dms `response.failed`) as text; `OverwriteDialog.storeInFolder(blobs, folderId, owner)` runs `files/folder/processUploadQueue` one blob at a time with the question, used by files neo and `FilesPanel`; demo `#dev/core/Upload`) |
| prompt() (one line of text) | GO.neo (`view/TextPrompt.mjs`: `TextPrompt.ask({title, label, value, select: 'all'\|'name', validator})`, `null` when cancelled; `multiline: true` asks in a text area, ExtJS `Ext.Msg.prompt` multiline, Enter adds a line; adopt in amd/invoices CreditAllocationWindow `askCancel()`) |
| Drag and drop (native) | GO.neo (`component/dragDrop.mjs` `enableDragDrop(component, {drag, drop, handle, group, files, position, horizontal, onHover, onDrop})` + addon `WS/DragDrop`: rows and tree nodes onto, before or after drop targets of the same group (nested drop roots: the nearest of the drag's group), `handle`: an item drags only from a descendant matching it, desktop files; the worker gets a `goDrop` DOM event with `position`, `goDragHover` after a second on a target; a target with class `go-no-drop` refuses drops and isn't highlighted: `TextList`/`CheckList` `noDrop: record => …`, tree nodes `cls: ['go-no-drop']`, e.g. note books, task lists and address books the user can't write to) |
| RecurrenceField, RecurrencePicker | GO.neo (`GO.form.RecurrenceField`: presets menu + "Customize" dialog) |
| Image (blob images, zoom) | GO.neo (`view/ImageWindow.mjs`: `enableImageZoom()` + addon `WS/ImageZoom`, `ImageWindow.show()`; images load by URL with the session cookie, no `getBlobURL()` needed) |
| HtmlFieldMentionPlugin | GO.neo (`form/HtmlEditorMentionPlugin.mjs`, a neo plugin on `HtmlEditor`; default provider: users, inserts `@username`; `CommentsPanel` uses it, the server alerts mentioned users who can read the item; demo `#dev/form/HtmlField`) |
| HtmlEditorEmojiPlugin | GO.neo (`form/HtmlEditorEmojiPlugin.mjs`, ExtJS go.form.HtmlEditor.emojiPlugin: an emoji toolbar button (`emoji` command, its `cls` gives the button an id) opens `GO.menu.EmojiMenu` and inserts at the caret through `insertText()`; the addon keeps the caret on that click; e-mail composer, demo `#dev/form/HtmlField`) |
| RecipientPicker, RecipientsField (goui-docs) | GO.neo (`view/RecipientPicker.mjs`: users by group with avatar, username and total, contacts, add selected / all, `singleSelect` and `searchText` (ExtJS go.util.SelectDialog); `form/RecipientCombo.mjs`: `{name, email}` chips, Principal suggestions, typed addresses, invalid ones red; demo `#dev/core/Recipients`) |
| E-mail client, `go.showComposer` (ExtJS only: `www/modules/email`, `go/core/views/extjs3/Mail.js`) | GO.neo (legacy module `www/modules/email/views/neo` with sieve, smime, emailfavorites; see `docs/neo-email-module.md`. Core `src/Mail.mjs` `showComposer(cfg)`: the e-mail composer or a `mailto:` link (`use_desktop_composer`); the composer uses `RecipientCombo` for to/cc/bcc and `HtmlEditor` with `pasteImages`) |
| EntitySelectDialog | GO.neo (`form/multiselect/Window.mjs`: `GO.form.multiselect.Window.ask({entity, jmapFilter, value})`, a `GO.form.multiselect.Field` grid, checked ids or `null`; start page portlet settings, amd tasks `TaskPortletSettingsDialog` swaps in a subclass with its own `rowData()`) |
| Start page (legacy summary module) | GO.neo (`modules/summary/views/neo`: two columns of portlets registered by modules with the `portlets` key; a portlet (`GO.legacy.summary.Portlet`) is a neo `container/Panel` (top header: title, collapse, settings, close; dragged by it), its body the component it was in GO 26: a grid stays a grid (`GO.grid.GridPanel` with `autoHeight` + `emptyRow`, rows sized by neo's row geometry, `wrapText` for a classic row body; capped by `.go-portlet-body .go-grid` max-height, then it scrolls and loads more), a TabPanel a neo `tab/Container` (news, e-mail folders, "Show folder"), the note a TextArea; the old HTML row classes `.go-portlet-list` / `.go-portlet-row` are deprecated (amd only); announcements, note, news (RSS), appointments, tasks, birthdays; move/add/remove, layout in state `summary-active-portlets` per user as `{id, col, portletType, settings}`; a registry entry with `multiple: true` can be added several times, each instance with its own id and settings (classic `multiple` portlets), `settings` holds the defaults, `editSettings({settings, instanceId, appName, windowId})` is the settings dialog (resolves the new settings or null; the start page saves them and hands the view the merged settings, a view with `settings_` reacts), `instanceTitle(settings)` the instance's title; Dev demo portlet "Dev: several instances" (`src/dev/demo/StartPagePortlet.mjs`), tests `tests/startPagePortlets.test.mjs`; manage announcements; no drag and drop, no announcement permissions panel) |
| EntityTypeTable | missing |
| chart | GO.neo (`chart/Chart.mjs` `GO.chart.Chart` over `component/wrapper/CanvasJS.mjs` + addon `WS/CanvasJS`, library from sf/canvasjs; see "GO.chart.Chart" below; without sf/canvasjs `chart/BasicChart.mjs` `GO.chart.BasicChart` over `component/wrapper/ChartJs.mjs` + addon `WS/ChartJs`, core's Chart.js) |

## ExtJS-only core (not in GOUI yet)

Done in neo: import (`src/import/`; `ImportFileDialog` asks for the file, a subclass adds fields
between text and buttons with `createExtraItems()`, `getImportValues()` and `canUpload()` /
`syncUpload()`, like the tasks `ImportTaskDialog` with its list combo), system and module settings, user/group
administration, e-mail and PDF templates, blob upload with progress (`Uploader`, `UploadPanel`, `UploadButton`, `BlobField`),
grid export (`src/export/exportEntities.mjs`: `exportMenuItem()` / `exportEntities()`,
`ModulePanel.exportMenuItem()`; Users, notes, tasks, address book) and batch edit
(`GO.form.BatchEditDialog` + `GO.grid.BatchEditButton` in a MultiSelectToolbar: the entity's
custom fields, like ExtJS; notes, tasks, address book). A subclass adds module fields above them:
`createFormItems(records)` returns field configs that the core wraps in the checkbox rows
(`batchLabel`, `batchValue` for a fixed value such as "Remove from group"), `recordProperties` loads
what the hooks need from the selection (Entity/get), `restrictRows(rows, records)` hides rows
(hidden rows are not saved), and `static isAvailable()` returns true. Pass the subclass as
`BatchEditButton.dialog` or `ListToolbar.batchEdit`. Refusals are shown once per distinct reason
with a count; the dialog stays open. Demo: `#dev/core/BatchEdit` (`GO.dev.demo.NoteBatchEditDialog`). Downloads use `src/download.mjs`.
Bookmarks has no grid and no `Bookmark/export`, so neither applies there.

## Styles of components (2026-11-24)

neo loads a class's SCSS only with that class, so a style placed in the sheet of a panel or
dialog that happens to contain a component is missing wherever that component appears without
it (the history user cell, the domain dialog's user combo, `go-scroll` in dialogs). Rules and the
check: `www/views/neo/README.md`, "Where a style goes". Run `npm run audit-styles` in
`www/views/neo` after `build-themes` when adding or moving styles. Base components carry the
defaults: `GO.Window` pads a form placed directly in its body (a plain content container
there, e.g. a list of check boxes, gets the same padding with cls `go-pad`; elsewhere `go-pad` only
pads a `go-card`), the west panel of `ModulePanel` pads its fieldsets, the GOUI helpers
(`go-card`, `go-pad`, `go-scroll`, …)
are global in `resources/scss/go/shared/_layout.scss`. Neo's own fields get the GOUI look in their
theme overlay, for example `resources/scss/go/form/field/CheckBox.scss` draws the GOUI checkbox
(outlined dp(24) box with a tick, label padded like a field row) instead of the FontAwesome icons.
A component that restyles its checkboxes (CheckboxGroup shows them as buttons) overrides that in its
own sheet. The select-all boxes of Notes and Calendar are `GO.component.CheckBox`, a separate component.

## Module style audits: core components modules compose (2026-12-06)

Owner rule (docs/neo-code-style.md "Modules compose, core styles"): modules don't style their screens,
they compose core components. This table merges the two module audits (`docs/neo-detail-grid-audit.md` of
the amd neo branch: proposals 1-19 and A-W; of the sf neo branch: C1-C13) into one list. Users are the
modules that today carry their own CSS for it. Size: S = a class or a helper, M = a config with logic,
L = a component. Status: **batch 1** / **batch 2** / **batch 3** = built in those cards (all 2026-12-06), **sf pieces** = 2026-12-15 (section
"sf pieces and accepted module CSS"), **round 2** = 2026-12-20 (section "Round 2 pieces"), **exists** = core already had it.
Module code is not switched here; separate cards switch the modules.
Round 2 (2026-12-19): the allowlist `www/views/neo/module-css-allowlist.json`, its check
`buildScripts/auditModuleCss.mjs`: `docs/neo-code-style.md`, "Module CSS".

| Component | Classic counterpart | Users amd | Users sf | Size | Status |
|---|---|---|---|---|---|
| Detail table `tableHtml()` / `.go-detail-table` | `table.display-panel` (+ `labels`, `tr.line`, `.r`, bold-line) | crew, diary, dms, fleet, formbuilder, pms, portcall, ports, suppliers | – | M | batch 1 |
| Cell row start `go-row-start`, block cell `{html, block: true}`, `go-stack` cells | `clear: left`; forms went one column on phones | formbuilder (`.go-fb-row-start`), all details | tours | S | batch 1 |
| Text classes `.go-success/-warning/-danger/-info`, `.go-muted`, `.go-hint`; `.go-yes/-no/-other` global | `.success/.danger/.warning`, %font-caption | crew, diary, dms, fleet, formbuilder, iot, pms, portcall | mcp (C3), openvpn | S | batch 1 |
| Status text / chip `statusHtml(text, tone, {chip})` | mcp, openvpn chips | – | mcp, openvpn (C2) | S | batch 1 |
| Status dot `dotHtml(tone, title)` | openvpn / wireguard grid column | iot devices | openvpn, wireguard (C5) | S | batch 1 |
| Colour swatch `swatchHtml(color, {round, title})` | job status / tag colour cells | crew, fleet, invoices, pms | – | S | batch 1 |
| `GO.detail.Card` reactive `title` | panel `setTitle()` | – | named in the card brief from the sf audit ("Card has no title setter") | S | batch 1 |
| `GO.form.Fieldset` `framed: true` | `x-fieldset` (bordered) | crew, dms, formbuilder, iot | tours (step editor) | S | batch 1 |
| Field row `fieldRow(items, {minItemWidth})` | `compositefield`, column layout, GOUI `.flow` | crew, diary, dms, fleet, formbuilder, iot, pms, portcall; core TaskDialog | – | S | batch 1 |
| West fields `westFields(items)` (ModulePanel.mjs) | west tbar combo | crew, fleet, formbuilder, iot, pms | – | S | batch 1 |
| Text block `.go-pre` (`.go-pre-scroll`) | `<pre>` in QrDialog, JSON cards | formbuilder, iot | wireguard (C9) | S | batch 1 |
| `.go-table` in `go/shared/_text.scss` (was HistoryDetailDialog only) | GOUI table | formbuilder | – | S | batch 1 |
| `.go-toolbar-title` ellipsis | tbtitle | all with record titles in a toolbar | – | S | batch 1 |
| Empty state `GO.component.EmptyState` | `emptyText`, GOUI `emptyStateHtml` | fleet, formbuilder, iot | openvpn, workspaces (C6) | – | exists (a72b681cc4) |
| Display field: neo `form/field/Display`, `labelPosition: 'inline'` (demo `#dev/form/DisplayField`) | `displayfield` | crew, dms, pms | mcp connector URL | – | exists |
| Field hint `.go-field-hint` | ExtJS hint | formbuilder | ntfy test result | – | exists |
| Detail sub-heading `headingHtml()` / `{heading}` in cellsHtml | `.display-panel-heading` | crew, fleet, pms | – | S | batch 2 |
| Detail icon list `iconListHtml(rows)` (`{icon, avatar, value, label, title, cls, data}`; `avatar`: trusted `avatarHtml()` markup in place of the icon, classic `.icons .avatar`) | `<div class="icons">` | core CreateModifyPanel ("Info" card); amd/invoices InvoiceDetail payments and payment orders (`invoiceDetailRules.mjs`, style.css `go-invoices-icons` goes); addressbook ContactDetail could follow | – | S | done |
| Detail name header `nameHeaderHtml()` (title, subtitle, large avatar, aside); also the Panel head slot and profile card | `go-detail-view-avatar`, namePanel, chat `profileTpl` | crew, suppliers; core ContactDetail | mcp (C4), chat (C13) | M | batch 2 |
| Equal widths `go-cols-5`, `-7` … `-11`; responsive `go-detail-stack` card | – (classic one column on phones) | formbuilder | – | S | batch 2 |
| Read-only tag chip `tagHtml(name, color)` | tags outside ChipsField | diary | – | S | batch 2 |
| Fieldset divider between siblings (`go-fieldsets-divided` on the parent) | `_ext.scss` fieldset ~ fieldset | crew, dms | – | S | batch 2 |
| FormGroup `pad` (inset + row divider), `addButtonText` | go.form.FormGroup | formbuilder, iot, pms, portcall | – | M | batch 2 |
| RadioGroup / CheckboxGroup `columns`, CheckboxGroup `plain` | Ext `columns` | formbuilder | – | M | batch 2 |
| GridPanel: `.go-row-menu` nesting bug (⋮ cursor only in empty grids) | – | crew (workaround) | – | S | batch 2, fixed |
| GridPanel: row tints (`rowCls` + `go-row-*`), row accents (`go-row-accent`, `-success` / `-warning` / `-danger`: a 4dp stripe on the row's left edge, 2026-12-07), pointer with `navigateOnRowClick`, `actionColumn()`, `iconText`/`link` renderers, `rowDisabled`, `go-grid-no-lines`; footer summary (`gridSummary`), checkbox column (`type: 'check'`, `multiSelect`) and index letter (`groupBy`) existed | RowActions, actioncolumn | crew, diary, dms, invoices, pms, portcall, suppliers | – | L | batch 2 |
| Toolbar: Button `enableToggle` (pressed look), `go-toolbar-text`, `go-toolbar-separator`, `go-toolbar-compact` / `-md` (texts hidden below 576 / 860px); gap dp(8) existed | buttongroup, tbtext | diary, fleet, invoices, iot, portcall | openvpn, wireguard (C7); core bookmarks | M | batch 2 |
| Notice / info box `GO.component.Notice` (info, success, warning, danger) | `.info` | dms, invoices, pms | – | S | batch 2 |
| Link button `go-link-button`, `a[role=button]` pointer, routeLink `{icon}` | – | crew, diary, portcall | – | S | batch 2 |
| Clickable cell with a trailing action (cellHtml `{id, action}`) | tours step row | – | tours (C1) | S | batch 2 |
| Principal chip `principalHtml()`, generic avatar rules (`go-avatar-large`, img, icon), presence dot (`{online}`) | `.go-history-user`, `presence-online` | crew, suppliers | chat (C11) | S | batch 2 |
| QR code display `.go-qr` | QrDialog, OTP | – | wireguard (C8) | S | batch 2 |
| Round icon button `go-round-button`, plain button `go-plain-button` (profile card: name header) | call actions, chat rows | – | webrtc (C10), chat (C12) | M | batch 2 |
| CardRow `.go-card-row` (equal cards in a row, stacked when narrow) | `.iot-output-row` | iot | – | S | batch 2 |
| Smaller, done: scrollable ConfirmDialog message, grab cursor `go-grab` | – | dms, crew | – | S | batch 2 |
| CodeField `fit` (fills the parent's height; GO.TextWindow uses it) | layout 'fit' | dms | – | S | batch 3 |
| FilesPanel `fileActions` + `fileAction` event | – | crew (DialogFilesPanel preview) | – | S | batch 3 |
| TreePanel node `iconCls` (tones) and `muted` | `x-tree-node-el.red` icons | dms (trash), pms (status) | – | S | batch 3 |
| Two-line combo item | – | dms (DocumentPathList) | – | – | no component: `go-hint` line in the item html (done in dms, batch 2) |
| FilePreview `paper` | – | dms (DocumentPreviewCard) | – | S | batch 3 |
| BlobField `clearable: false`, no label element without `labelText` | – | portcall (DocumentSetDialog) | – | S | batch 3 |
| multiselect Window `hint` | – | portcall (VesselSelectDialog) | – | S | batch 3 |
| CheckList `secondaryField` | CountryGrid second column | ports (CountryList) | – | S | batch 3 |
| Map `layerControl: false`, a map with `go-card` keeps its corners | – | ports, iot | – | S | batch 3 |
| Settings panel nested in a fieldset (no second padding / scroller) | – | pms (SystemSettingsPanel) | – | S | batch 3 (CSS only) |
| `signatureHtml()` / `.go-signaturefield-img`; `.go-ejs*` in shared CSS | – | formbuilder, pms | – | S | batch 3 |
| `splitView()` (main, splitter, side; stacked below 720px) | Preview tab on mobile | crew (verification dialog), pms (DmsBrowser) | – | M | batch 3 |
| Scheduler group rows (`bookable: false`, resource `cls` on the row) and `eventFields.point` | vis-timeline `type: 'point'` | diary, crew | – | M | batch 3 |
| ModulePanel east keeps `min(40rem, 45%)`, the center shrinks | ExtJS east region width | pms, fleet (at 1024px) | – | S | batch 3 |
| `go-card-row` with `GO.detail.Card` children, `go-round-button go-primary` | – | iot | webrtc (Video) | S | batch 3 |
| Text field / TextArea `suffix()` / `prefix()` (GO.form.AffixTrigger) | Material suffix | pms (ChecklistAnswersField unit) | – | S | batch 3 |
| Round button pressed (`go-round-button` with `pressed` / `enableToggle`) | call toggles (muted, camera off) | – | webrtc (`.go-round-button.pressed` rule) | S | sf pieces |
| FormGroup row `FormGroup.row(items)` (fields dp(8) apart, wrapping) | – | – | esign (SendDialog `signerRow`), aiemail (PresetListField), aiassistant (`.aia-prompt-list .go-arrayfield-item`) | S | sf pieces |
| Button / chip row `go-button-row` (keep their width, wrap, dp(8) both ways) | classic aiemail preset chips | – | aiemail (ReplyDialog preset buttons' `margin`) | S | sf pieces |
| A trigger's `hidden` reaches a rendered field, also by `set()` | – | – | aiassistant (mic `display: none !important`) | S | sf pieces |
| Stat tile+ `statHtml(value, label, {unit, note, noteTone, noteIcon, fill})`, `statsHtml(tiles)` / `.go-stat-row` | sf-dashboard-kpi, pr-kpi-tiles | – | dashboard, presenter | S | round 2 |
| Item list `itemListHtml(rows, {cls})` + `itemListListeners()`: headings, lead, sub, trailing, colour accent (hex or hue), clickable rows, action | agenda / tasks / my day lists | – | dashboard, presenter | M | round 2 |
| Text: `go-pre-line`, `go-ellipsis`, `go-icon-inline`; `.go-form-error`, EmptyState text and grid `emptyText` keep `\n` | pr-pre-line, fints-ellipsis, inline glyph rules | invoices, tasks, crew, iot | presenter, dashboard | S | round 2 |
| Card row spans `go-card-full` / `-half` / `-third` (stacked when the row is narrower than 720px) | pr-w-* | iot | presenter | S | round 2 |
| DatePicker `markedDays` (`marked` day) | month widget busy days | – | dashboard | S | round 2 |
| CheckList `iconBefore` | board list icon before the name | – | dashboard | S | round 2 |
| `GO.form.IconButtonTrigger` (`icon`, `tipText`, `handler`) | ic-touch-app / ic-pan-tool triggers | – | tours, aiassistant | S | round 2 |
| `go-hide-phone` (top-bar item and anything else left out on phones) | `body.go-phone … {display: none}` | – | tours, aiassistant, workspaces | S | round 2 |
| Row tones round 2: `go-row-neutral`, `go-row-muted`, `go-row-text-danger/-warning/-info`; on `tableHtml()` rows also `go-row-bold` | getRowClass text colours | invoices, tasks | – | S | round 2 |
| GridPanel `rowColor: record => hex` (`go-row-color`, `--go-row-color`) | payment state colours from settings | invoices | – | S | round 2 |
| Scheduler `backgrounds[]` `tone` / `color` | – | crew | – | S | round 2 |
| `go-avatar-xsmall` (18px; `principalAvatarHtml(p, ['go-avatar-xsmall'])`) | – | crew | – | S | round 2 |
| `go-details` (`<details>` disclosure), `go-spinner`, `go-pad` anywhere (gap: existing `go-gap-sm`) | native details, own spin keyframes, own padding | invoices | – | S | round 2 |
| Comment bubble in `go/shared` + `commentHtml({own, avatar, meta, html, attachments, tone})` | GOUI CommentList | tasks (MessageCard) | – | S | round 2 |

### Batch 1: what modules write instead of their own CSS

Theme: `go/shared/_text.scss` (text, status, swatch, `.go-pre`, `.go-table`), `go/shared/_detail-grid.scss`
(detail table, row start, stack), `go/shared/_field.scss` (field row), `apps/go/form/Fieldset.scss` (framed),
`apps/go/modules/ModulePanel.scss` (west fields). Demos `#dev/detailgrid`, `#dev/form/Fieldset`; tests
`tests/coreComponents.test.mjs`. Colours are tokens (`--c-success/-warning/-danger`, `--fg-main`,
`--fg-secondary-text`), so dark mode follows.

- **Detail table** (pms `.go-pms-detail-table`, crew, suppliers, ports, portcall tables): a PropertyList of it drops
  its body padding like cells; in a cell use a block value. `{text}` is always escaped, `{html}` is trusted;
  `lines: false` drops the row dividers, the head keeps its own.

      import {cellsHtml, tableHtml} from '../../../../../views/neo/src/detail/cells.mjs';
      card.setHtml(tableHtml([t('Name'), {text: t('Days'), cls: 'r'}],
          rows.map(r => [r.name, {text: r.days, cls: 'r'}]), {totals: [t('Total'), {text: sum, cls: 'r'}]}));
      card.setHtml(tableHtml(null, [[t('Port'), port.name]], {cls: 'labels'}));   // label/value rows, dp(200) labels
      ['s12 pad', t('Signers'), {html: tableHtml(heads, rows), block: true}]      // inside cellsHtml()
      tableHtml(heads, [{cells: [{text: note, colspan: heads.length}]}, {cells, cls: 'go-row-warning'}])  // colspan, row tint

- **Row start, block, stack** (formbuilder `.go-fb-row-start`): `['s6 pad go-row-start', label, value]`;
  `{html, block: true}` for a list or table value; `'s4 pad go-stack'` goes full width in a card under 480px.
- **Text** (crew expiry, fleet, diary totals, dms, pms overdue, portcall conflict, iot `iot-alert`, mcp muted):
  `<span class="go-danger">…</span>`, `go-success`, `go-warning`, `go-info`; absent value `go-muted`; a secondary
  line `go-hint`; bold is `<strong>`. Grid renderers keep `go-yes/go-no/go-other`, now usable in details too.
- **Status** (mcp `.go-mcp-ok/-bad/-hint`, openvpn `.go-openvpn-expiry`): `import {statusHtml, dotHtml, swatchHtml} from '…/views/neo/src/Format.mjs'`;
  `statusHtml(t('Expired'), 'danger')`, `statusHtml(t('Read-only'), 'neutral', {chip: true})`. Tones: success,
  warning, danger, info, neutral.
- **Dot** (openvpn `.go-openvpn-dot`, wireguard `.go-wireguard-status`, iot devices): `renderer: ({value}) => dotHtml(value ? 'success' : 'neutral', value ? t('Online') : t('Offline'))`.
- **Swatch** (pms job status, crew status and record type, fleet tags, invoices state dot): `swatchHtml(record.color)`,
  `{round: true}` for a dot; only hex colours reach the style.
- **Card title**: `this.getReference('tourCard').title = record.name` instead of rebuilding the header.
- **Framed fieldset** (formbuilder group, iot notification and output rows, crew dialogs, dms chapters, tours steps):
  `fieldset(t('Step {n}'), items, {framed: true})`; collapsible works as before.
- **Field row** (crew certificate/contract, diary export, fleet vessel row, dms risk rows, pms answers, portcall
  offsigners, iot dialogs, formbuilder ItemRow/OptionRow): `import {fieldRow} from '…/views/neo/src/form/fieldRow.mjs'`;
  `fieldRow([dateFrom, dateTo])`, `fieldRow(items, {minItemWidth: '10rem'})`; fields with `labelPosition: 'inline'`
  read best side by side; a field wraps once it would get narrower than `minItemWidth` (16rem), an item
  keeps its width with `style: {flex: 'none'}` (the row has no neo layout). Replaces hbox containers with own gap and `@media` wrap rules.
- **West fields** (crew `.go-crew-company`, fleet `.go-fleet-company`, formbuilder `.go-formbuilder-company`, iot
  `.go-iot-vessel`, pms `.go-pms-west-fields`): `import ModulePanel, {westFields} from '…/modules/ModulePanel.mjs'`;
  `westFields([companyCombo({labelPosition: 'inline', width: null})])` as the first west item.
- **Text block** (wireguard `.go-wireguard-config`, formbuilder JSON/values, iot config hint):
  `{ntype: 'component', tag: 'pre', cls: ['go-pre', 'go-pre-scroll'], text: config}` (`go-pre-scroll` caps at 30rem).
- **`.go-table`**: a plain data table in a dialog (formbuilder answer tables); in a detail card use `tableHtml()`.
- **Toolbar title**: `.go-toolbar-title` now ends a long title in an ellipsis; no module rule needed.

### Batch 2: what modules write instead of their own CSS

Theme: `go/shared/_components.scss` (avatars, principal, tag, Notice, QR, card row, plain / link / round
buttons, toggle look, toolbar items), `go/shared/_detail-grid.scss` (heading, name header, `go-cols-N`,
`go-detail-stack`, clickable cells), `apps/go/grid/GridPanel.scss`, `apps/go/form/{FormGroup,CheckboxGroup,Fieldset}.scss`.
Demo `#dev/modulecomponents` (admins, debug); tests `tests/coreComponents2.test.mjs`, browser spec
`e2e/moduleComponents.spec.mjs` (`NEO_SCREENSHOTS=<folder>` saves the page light and dark). Text that a module
passes as `text` / title is escaped, `{html}` and `avatar` / `aside` markup are trusted.

- **Icon list** (classic `<div class="icons">`: invoice payments and payment orders, contact e-mail / phones):
  `iconListHtml([{icon: 'payment', value, label, title, data: {allocationId}}])`; the icon in a column of its own,
  value and label under each other, a row without `icon` leaves the column empty (a list's icon on its first row only).
- **Sub-heading** (crew certificate categories, pms `.go-pms-checklist-name`, fleet PMS headings):
  `cellsHtml([..., {heading: t('Checklist')}, ...])` or `headingHtml(text)`; starts a new row, inset like the cells.
- **Name header** (crew MemberDetail, suppliers detail header, mcp `.go-mcp-call-head`, chat profile card, address book
  ContactDetail, maildomains DomainDetail): `card.setHtml(nameHeaderHtml({avatar: avatarHtml(name, ['go-avatar-large']),
  title: name, subtitle: rank, aside: routeLink(route, t('Open'), {icon: 'open_in_new'})}) + cellsHtml(cells))`.
- **Equal columns / responsive** (formbuilder `width: 100/n %`, `Neo.config.hasTouchEvents`): cells
  `'s1 pad go-cols-5'` (5, 7–11); the card `cls: ['go-detail-stack']` puts every cell under the other below 480px
  of card width, instead of asking for a touch device.
- **Clickable cell** (tours `.sf-tours-step-row`, `.sf-tours-step-play`):
  `['s12 pad', null, step.title, {id: index, action: {icon: 'play_arrow', title: t('Play'), name: 'play'}}]`;
  a `click` listener with `delegate: '.go-cell-clickable'` reads `data.path` (the `.go-cell-action` node is in the
  path for a click on the button). The button is hidden until hover or focus, shown on touch screens.
  shortcut: the cell itself is mouse only, the keyboard reaches the action button; give the primary action a
  button (or a routeLink in the value) where keyboard users need it.
- **Tags** (diary grid and detail tags, locations): `tagHtml(tag.name, tag.color)`.
- **Principals** (crew voyage detail, planning; chat avatars): `import {principalHtml, principalAvatarHtml} from
  '…/views/neo/src/form/PrincipalList.mjs'`; `principalHtml(user)`, `principalAvatarHtml(user, [], {online:
  Rtm.isOnline(user.id)})` for the presence dot. Avatars: `go-avatar-large` (4.8rem), `img.go-avatar` covers.
- **Avatars** (any photo-or-fallback avatar, GOUI `Avatar`): `avatarHtml(name, ['go-avatar-small'], {blobId,
  size, color, icon})` from `Format.mjs`, or `avatarVdom(name, {blobId, size, color, icon, cls})` for a VDOM node.
  The photo (`api/thumb.php`, `thumbUrl(blobId, size)`, default 64px) wins; without one an `icon` (e.g. `business`
  for an organization) or the initials, on `color` (hex, with or without `#`; anything else is ignored) or
  `avatarColor(name)`. The name is the tooltip. Don't build `thumb.php` URLs or `<img class="go-avatar">` yourself;
  principals use `principalAvatarHtml()`, contacts `contactAvatarHtml()` (addressbook `util.mjs`), both on top of it.
- **Rendered HTML** (e-mail bodies; any HTML written by people): `cls: ['go-html-formatted']` on the wrapper
  (`go/shared/_content.scss`), classic Paper `.go-html-formatted`: h1-h6 sizes and margins, `p` .8rem margins,
  lists with 2em indent, `blockquote` 1em 40px, underlined links in `--fg-main`, line height 1.5. Markdown keeps
  `go-markdown`.
- **File type icon** (e-mail attachments; classic `.filetype-<ext>`): `<span class="go-filetype
  go-filetype-${ext}"></span>` (`go/shared/_components.scss`), the coloured Papirus images of
  `resources/images/filetype`, 2.4rem; an unknown extension shows `unknown.svg`. Pass the extension lower case
  with only `[a-z0-9]`.
- **Notice** (dms form update bar, pms batch note / carry-out block, invoices pay headline):
  `{module: Notice, type: 'warning', text: t('…')}` (`import Notice from '…/views/neo/src/component/Notice.mjs'`);
  types info, success, warning, danger; `icon` overrides. `.go-systemsettings-info` stays for the settings panels.
- **Toolbar** (diary DateRangeBar, fleet settings, iot dashboard, invoices BankPaymentSelectorDialog, openvpn /
  wireguard `@container` icon-only rules): `{module: Button, icon: 'map', text: t('Map'), enableToggle: true,
  handler() {showMap(this.pressed)}}` (the handler gets the DOM event, the button is `this`; for a segmented
  choice keep `.go-segments`), `{ntype: 'component',
  cls: ['go-toolbar-text'], text}`, `{ntype: 'component', cls: ['go-toolbar-separator']}`, toolbar
  `cls: ['go-toolbar-compact']` (below 576px) or `'go-toolbar-compact-md'` (below 860px); the toolbar must get its
  width from its parent.
- **Buttons** (portcall View event and downloads, webrtc call actions, chat whole-row buttons):
  `cls: ['go-link-button']`, `cls: ['go-round-button', 'go-success']`, a plain `<button class="go-plain-button">`
  in markup or `{ntype: 'component', tag: 'button', cls: ['go-plain-button']}`. A link with an icon:
  `routeLink(route, escapeHtml(text), {icon: 'map'})`; `<a role="button">` gets the pointer.
- **Card row** (iot `.iot-output-row`): a container with `cls: ['go-card-row']` around `go-card`s.
- **QR code** (wireguard `.go-wireguard-qr`): `{ntype: 'image', cls: ['go-qr'], src}` (Neo.component.Image; a
  plain component drops `src`), or `<img class="go-qr">` in markup; white quiet
  zone in both themes.
- **Grid** (crew `.go-row-menu` workaround: delete it; invoices states, portcall CrewChangeGrid, suppliers cards,
  pms JobGroupChooseDialog, invoices pair button, suppliers numbers, pms DmsBrowser):
  `rowCls: r => r.overdue ? 'go-row-danger' : null` (also `-success`, `-warning`, `-info`),
  a left-edge stripe with `go-row-accent` (primary) or `go-row-accent-success` / `-warning` / `-danger` (classic amd
  invoices AI rows), beside a tint,
  `rowDisabled: r => !r.selectable`, `GridPanel.actionColumn({icon: 'link', title: t('Pair'), handler: (record,
  grid) => …, hidden: r => r.paired})` (`buttonText: t('Subscribe')`: a text button instead of the icon, always shown; calendar subscribe dialog), `{dataField: 'name', icon: r => r.icon, renderer: ColumnRenderers.iconText}`,
  `{dataField: 'number', route: r => 'suppliers/supplier/' + r.id, renderer: ColumnRenderers.link}` (or `href` for
  http(s) / mailto), grid `cls: ['go-grid-no-lines']`. `navigateOnRowClick` now shows the pointer itself. A
  disabled row ignores clicks and shows no action button; the arrow keys can still select it (noted in
  GridPanel.scss). A link or action button in a row does not also fire `navigate`.
- **FormGroup** (formbuilder record rows and "Add …" buttons, iot notification / output rows, pms answers,
  portcall offsigners): `{module: FormGroup, pad: true, addButtonText: t('Add notification'), buildField}`; the
  button adds `addValue()` (an empty row) and stays below the rows.
- **Radio / Checkbox columns** (formbuilder `RadioGroupField`, CheckboxGroup type): `columns: 3`; CheckboxGroup
  `plain: true` for real checkboxes instead of toggle buttons.
- **Fieldset divider** (crew MemberDialog, MemberVoyageDialog, dms envelope chapters): `cls: ['go-fieldsets-divided']`
  on the container whose fieldsets follow each other (framed fieldsets keep their gap instead).
- **Grab cursor** (crew RankListPanel, core ModuleSortWindow): `cls: ['go-grab']` on what is dragged.
- **ConfirmDialog**: a long message scrolls (max 60vh); dms dropped values need no own rule.

### Batch 3: what modules write instead of their own CSS

Theme: the components' own sheets (`apps/go/form/{CodeField,BlobField,AffixTrigger}.scss`, `form/multiselect/Window.scss`,
`list/CheckList.scss`, `tree/TreePanel.scss`, `detail/FilesPanel.scss`, `preview/FilePreview.scss`, `map/Map.scss`,
`scheduler/Scheduler.scss`, `modules/ModulePanel.scss`) and shared `go/shared/_layout.scss` (`splitView()`),
`_content.scss` (`.go-ejs*`, `.go-signaturefield-img`), `_settings-panel.scss`, `_components.scss`. Demo
`#dev/modulecomponents3` (admins, debug); tests `tests/coreComponents3.test.mjs` (+ `scheduler`, `tree`), browser spec
`e2e/moduleComponents3.spec.mjs` (`NEO_SCREENSHOTS=<folder>` saves the page light and dark).

- **CodeField fit** (dms `.go-dms-editor-card .go-codefield` height rules): `{module: CodeField, fit: true, mode: 'text',
  hideLabel: true}` in a parent with a height (a flex column such as a dialog card); `editorHeight` is then ignored.
- **FilesPanel per-file actions** (crew `DialogFilesPanel` rewriting the list html, `.go-crew-file-row`): drop the
  override; `fileActions: [{name: 'preview', icon: 'visibility', title: t('Preview'), hidden: f => f.extension === 'folder'}]`
  and `listeners: {fileAction: ({action, file}) => …}` (`file` is the files/folder/list row).
- **Tree node status** (dms `.go-dms-trash .go-tree-icon`, pms `.go-pms-status-*`): node `iconCls: 'go-danger'`
  (`go-success`, `go-warning`, `go-info`), `muted: true` for a greyed italic label (still selectable). pms:
  `{red: 'go-danger', orange: 'go-warning', green: 'go-success', 'status-disabled': 'go-info'}`, muted for disabled.
- **Two-line combo item**: not a component; the item html gets a second `<div class="go-hint">` line (dms
  DocumentPathList does so since batch 2).
- **FilePreview paper** (dms `.go-filepreview-frame iframe {background: #fff}`): `{module: FilePreview, paper: true}`.
- **BlobField in a row** (portcall `.go-portcall-document-row .go-blobfield*`): `{module: BlobField, clearable: false}`
  without `labelText` (no label element; a long name ends in "…").
- **Window hint** (portcall `.go-portcall-portlet-hint` item): `EntitySelectDialog.ask({…, hint: t('Leave empty to show all assets.')})`.
- **CheckList second value** (ports `CountryList` + `.go-ports-iso`): `{module: CheckList, displayField: 'name',
  secondaryField: 'isoName'}`, drop the createItemContent override.
- **Map** (ports `.go-ports-detail-map` overflow and `.leaflet-control-layers`, iot `.go-iot-map-view …`):
  `{module: Map, cls: ['go-card'], layerControl: false}`; the map clips to its corners itself.
- **Settings panel in a fieldset** (pms `.go-pms-systemsettings .go-fieldset > .go-systemsettings-panel`): nothing to
  set; a `go-systemsettings-panel` or `go-entity-list-panel` directly in a `.go-fieldset` loses its padding and scroller.
- **Signature in a detail** (formbuilder `.go-fb-signature-img`, pms): `import {signatureHtml} from
  '…/views/neo/src/form/SignatureField.mjs'`; `{html: signatureHtml(answer)}` (image, else "Signed", else '').
  `.go-ejs*` (editorJsToHtml() output) moved from the EditorJsField sheet to `go/shared/_content.scss`, so a detail
  without an editor field gets them: formbuilder drops its copy.
- **Split view** (crew `.go-crew-verification-*` + `@media`, pms `.go-pms-dms-browser-body` `@media`):
  `import {splitView} from '…/views/neo/src/component/splitView.mjs'`;
  `splitView(form, {module: PdfViewer, reference: 'preview'}, {stateId: '…-preview-panel', sideWidth: 600})`,
  pms `splitView(preview, list, {sideFirst: true, sideWidth: 400, stateId})`. Stacked below 720px of the split's own
  width (`stackedMainHeight` / `stackedSideHeight`, default 50vh / 40vh), the split scrolls.
- **Scheduler** (diary `.go-diary-point*`, crew `.go-crew-planning-company/-vessel`): `eventFields: {…, point: r =>
  !r.endDate}` draws a dot centred on the start with the title on hover (no end and no one-minute trick needed);
  resources with `bookable: false` are bold group rows, and a resource's `cls` now reaches its row (it did not before).
- **Card row of detail cards** (iot dashboard: `.go-card-row > *` lost to `.go-detail-card {flex: none}`): fixed in
  core; a container with `cls: ['go-card-row']` needs `layout: null` (a neo vbox would stack the cards).
- **Round button primary** (sf/webrtc Video's own rule): `cls: ['go-round-button', 'go-primary']`.
- **Suffix / prefix** (pms ChecklistAnswersField unit as a component after the Comment field): `import {suffix, prefix}
  from '…/views/neo/src/form/AffixTrigger.mjs'`; `{module: TextField, name: 'comment', triggers: [suffix(question.unit)]}`,
  `triggers: [prefix('€')]`. The text sits inside the field box after (before) the input, so the field keeps the
  width of its neighbours; secondary colour, not in the value, named in the input's `aria-describedby`, stays on a
  read-only field. For a field that already has triggers, add it to them. The same works on neo's TextArea (it
  extends TextField, so it hosts triggers; no core class needed; also added later: "Text field triggers"): pms's Comment with the unit after it is
  `{module: TextArea, name: 'comment', triggers: [suffix(question.unit)]}`; a CSS rule in `AffixTrigger.scss` puts the
  unit top right on the first line (the textarea's top padding and line height), the text wraps before it.
- **ModulePanel east width**: see "GO.modules.ModulePanel widths" below.
- **Detail table head** (note on f25c415264): a very long unbreakable head word can widen a `tableHtml()` table beyond
  its card; accepted (heads keep words whole), the cells still wrap.

### sf pieces and accepted module CSS (owner decision 2026-12-15)

Source: sf neo branch `docs/neo-detail-grid-audit.md` section 4 (sf commit e0fa86ffb). A follow-up sf card drops the
workarounds named in brackets.

**Accepted module CSS**: exceptions to "Modules compose, core styles"; each sheet says so in a comment.

- sf/chat: the chat's own screens (channel list, timeline, hover bar, reactions, URL/attachment cards, typing/huddle
  bar, composer, detail).
- sf/aiassistant: chat content and composer (rules on core widgets go).
- sf/mediaplayer: player surface and control bar.
- sf/webrtc: call surface, video grid, phone full screen; the controls are `go-round-button`.
- sf/workspaces: core-adjacent shell CSS (dock min sizes, top-bar workspace tabs, narrow mode).
- Layout-only sizes: drivelog ChartCard height and TripDialog `flex: none`, announcements HtmlEditor `minHeight`,
  aiinstructions editor / Knowledge dialog row.

**Core pieces** (theme `go/shared/_components.scss`, `apps/go/form/FormGroup.scss`; demo `#dev/modulecomponents`):

- **Pressed round button** (webrtc `.go-round-button.pressed` rule): a `go-round-button` with `pressed: true` (set by
  the module, or `enableToggle`) shows its glyph in the selected tint, as `go-toggle`.
- **FormGroup row** (esign `signerRow` hbox with `style: {gap: '0 8px'}`, aiemail PresetListField the same,
  aiassistant `.aia-prompt-list .go-arrayfield-item {gap}`): `buildField: () => FormGroup.row([FormGroup.dragHandle(),
  {module: PrincipalCombo, …, flex: 1, style: {minWidth: '180px'}}, FormGroup.removeButton()])`; hbox, centred,
  wrapping, the fields dp(8) apart; `{layout: {align: 'start'}}` merges into the layout, other keys go to the
  FormContainer. A field wraps when it would get narrower than its own `minWidth`.
- **Button row** (aiemail ReplyDialog preset buttons' `style: {margin: '0 8px 8px 0'}`): the container
  `{ntype: 'container', cls: ['go-button-row'], layout: null, items: buttons}`; the buttons keep their width and wrap,
  dp(8) apart both ways (no `flex` needed on them).
- **Trigger `hidden`** (aiassistant mic `display: none !important` by the field's class `aia-mic-active`): `trigger.hidden
  = true / false` and `trigger.set({hidden})` both reach a rendered field ("Text field triggers" below), so the mic
  can follow the focus by its own `hidden`.

### Round 2 pieces: what modules write instead of their own CSS (2026-12-20)

Demo `#dev/modulecomponents4`, unit tests
`tests/coreComponents4.test.mjs`, browser spec `e2e/moduleComponents4.spec.mjs` (`NEO_SCREENSHOTS=<folder>` saves the
page light and dark). Text is escaped, `{html}` and avatar / attachments markup are trusted; colours of the data are
hex only (`hexColor()`), so user data never reaches a style.

- **Stat tile+** (sf dashboard KPI, presenter KPI): `statHtml('42', t('Open'), {unit: 'h', note: '+12 %', noteTone:
  'success', noteIcon: 'trending_up'})`; a KPI widget body `statHtml(v, '', {fill: true})` (no tint, centred in its
  host's height); a report's tiles `statsHtml([{value, label, ...options}])` wrap at 14rem.
- **Item list** (dashboard agenda, month day list, tasks, my day; presenter agenda): `el.html = itemListHtml([{heading:
  t('Today')}, {id, lead: '09:00', title, sub, trailing, color, action: {icon, title, name}}])` and
  `domListeners: itemListListeners(({id, action}) => …)`. `color` is a hex colour or a theme hue (`purple`, `blue`, …:
  the My day birthday / mail sections); `cls: 'go-item-list-plain'` drops the lead column's 8.8rem width.
- **Text**: `go-pre-line` keeps `\n`; `.go-form-error`, `GO.component.EmptyState` text and grid `emptyText` keep them
  by themselves. `go-ellipsis` (full text in `title`); `<i class="go-icon go-icon-inline go-muted">lock</i>` in a line.
- **Card row spans**: children `go-card-full` / `go-card-half` / `go-card-third` of a `go-card-row`; a row with spans
  is a size container (`go-card-row`) and stacks halves and thirds below 720px; no `!important` needed.
- **DatePicker** `markedDays: ['2026-12-24']` (reactive) marks busy days; an item `{date, label}` (or a `dayLabel(date)` config function) gives the day a title and aria-label. The days are keyboard reachable: one day has tabindex 0 (roving: the value, else today, else the 1st), arrows move a day/week and page the month, Enter/Space fire `select` and the focus stays. Space is cancelled per day cell id (`registerPreventDefaultKeys`), the other keys by the table's `data-neo-worker-keys`.
- **CheckList** `iconBefore: true` puts the `iconField` icon before the name (sf/dashboard board list).
- **Icon trigger**: `{module: IconButtonTrigger, type: 'pick', icon: 'touch_app', tipText: t('Pick'), handler: field
  => …}` or a subclass with `onTriggerClick()`. (`GO.form.IconTrigger` of AffixTrigger.mjs is the decorative lead icon.)
- **Phones**: `cls: ['go-hide-phone']` on a top-bar item (insertTopbarItems) or anything else.
- **Rows**: `rowCls` / `tableHtml()` row `cls` `go-row-neutral`, `go-row-muted`, `go-row-text-danger|warning|info`,
  `go-row-bold`; GridPanel `rowColor: record => settings.colorOf(record.state)` tints with 18 % of a data colour (a
  custom field row colour wins).
- **Scheduler** `backgrounds: [{resourceId, startDate, endDate, tone: 'warning'}]` or `color: 'E53935'`.
- **Avatars**: `principalAvatarHtml(p, ['go-avatar-xsmall'])` in a timeline bar.
- **Folding section**: `detailsHtml(t('Birthdays'), itemListHtml(rows), {color: 'purple', open: true, cls, data})`
  (`src/detail/cells.mjs`) writes `<details class="go-details">`; `color` (hex or a theme hue, as `itemListHtml()`)
  draws a stripe along the whole section, folded, open or empty. Anything else, or no colour, draws none.
- **Markup helpers**: `<details class="go-details"><summary>…</summary>…</details>`; `<span class="go-spinner"></span>`
  in a `role="status"` host; `go-pad` insets any container (a card and a dialog body's child keep their own); a flex
  gap is `go-gap-sm`.
- **Comments** (amd tasks MessageCard): `commentHtml({own, avatar: avatarHtml(name), meta: {html}, html: message,
  tone: internal ? 'success' : null})`; the message is sanitized there. The bubble rules moved from
  `CommentsPanel.scss` to `go/shared/_components.scss` unchanged.

## GO.modules.ModulePanel widths (2026-11-25)

`GO.modules.ModulePanel` follows the module's own width (`container-type: inline-size`,
`@container` rules in `modules/ModulePanel.scss`), with GOUI's breakpoints: above 1200px west,
center and east; 577–1200px center and east with the west as a drawer over them (GOUI
`.main-3-col .west` below `$breakpointMedium`), open while it is the `go-active` panel; up to 576px
one card (`go-mobile-cards`). `showWestButton()` shows in medium and narrow; `hideWestButton()` only
activates the center there and hides the sidebar (`setWestHidden(true)`) only above 1200px, so
closing the drawer doesn't leave the wide layout without its sidebar. Selecting a record
(`activatePanel('east')`) closes the drawer too.

`westTitleBar(title, items)` is the west panel's title bar (classic west panel header, e.g. sf/aiassistant
"Conversations"): an h4 title, the module's buttons and `hideWestButton()`; use it instead of a toolbar that
only holds the close sidebar button. The first toolbar of the west panel (also one level down, a
`go-nav-check-list`) and the center toolbar (also the one in a `go-mstb-host`) share one fixed height,
dp(64) (`ModulePanel.scss`), so their bottom edges line up in every module; a `GO.component.TableTitle`
subtitle stays on one line for it.

A view whose east panel is empty until a record opens (a planning board, a list without a
selected row) sets `eastHidden: true`, or calls `setEastHidden(true)` later: the east panel and the
center splitter are hidden and the center flexes over the free width (`flex: 1 1 0%` on its
`wrapperStyle`; the neo flex layout only sets `flex` on an item that already has a
`wrapperStyle`, so an item config `flex` does nothing there). `activatePanel('east')` shows the
east again and the center gets back its fixed or saved splitter width; hiding the east while it is
the active phone card shows the center. Dev demo `#dev/layout`, "Module layout".

The east keeps at least `min(40rem, 45%)` of the module (2026-12-06, before 140dp), and the center's fixed or saved
splitter width shrinks for it down to its 300dp minimum: a center width saved on a 1600px screen no longer squeezes
the detail to two 70px columns at 1024px (classic gave the east region its own width). Measured on the addressbook
at 1024px with a 900px saved center: center 623px, east 400px.

### Regions (2026-12-07)

A module sets the `regions` config instead of overriding `createItems()`: per region (`west`, `center`, `east`)
`width` in dp (0: the region flexes) and `minWidth` (dp or a CSS length) over the defaults (west 300/140, center
`centerWidth`/300, east flex/`min(40rem, 45%)`); `west: false` or `east: false` leaves the panel and its splitter
out. The center splitter resizes the center, or, when only the east has a width (a flexing conversation beside a
280dp channel info, sf/chat), the east (`resizeTarget: 'next'`, state id `<stateName>-east-splitter`).
`createItems()` adds `go-west`/`go-center go-active`/`go-east` to the constructed panels, so the `cls` a panel's
class declares (NoteDetail's `go-notes-detail`) stays; before, the item config's `cls` replaced it. Calendar
(`{west: {width: 274, minWidth: 274}, center: {width: 0}, east: false}`) and History use it; `panels` still
finds the regions of a subclass that builds its own five items.

A module whose center is a wide grid (many columns, classic center flex + east 400, e.g. sf/drivelog trips) sets
`regions: {center: {width: 0}, east: {width: 400}}`: the default 500dp center (it can shrink to 300dp) shows only a few columns. The
default stays the GOUI layout (center 500, east flexes) for list-and-detail modules like notes.

`showCenterButton()` (the phone "close") belongs in the detail panel's own toolbar, like the back arrow in the
classic detail toolbar. Since 2026-12-20 ModulePanel puts it there itself (`addDetailBackButtons()` on the first mount:
first in the `toolbar` of every GO.detail.Panel of the east, unless the module put one with `go-show-center` anywhere in
the east); a
module adds it only to another east panel (email's message) or to a detail it creates after the first mount. A separate east toolbar `['->', showCenterButton()]` (crew) is
hidden above 576px (a toolbar with only `go-for-small-device` buttons and empty items such as
`'->'`; before 2026-11-28 its padding put 14px above the detail toolbar), but on a phone it is an
extra row above the detail toolbar that classic doesn't have. Measured 2026-11-28 (wide, desktop
density 8.64px): classic detail tbar 55.3px with 34.5px buttons, neo 56.3px (dp(64) + 1px border)
with 41.5px (dp(48)) buttons, so the toolbar itself matches; at the 10px mobile density 64 vs 65.

### Routing: one route() in ModulePanel (2026-12-16)

The shell calls `mainView.route(path)` for `#<module>/<path>` (`''` for `#<module>`). `GO.modules.ModulePanel` handles
it for every module; a module does **not** override `route()`. In order:

1. `routeReady` (a promise member, default null): awaited first, also when it rejects; a destroyed view stops there.
   Files sets it to its first folder load, calendar to the end of `init()`.
2. `pathRoutes` (static config `{pattern: handler}`): paths that are no entity record. The pattern is a RegExp source
   for the whole path, the handler a method name or a function, called with the match (`handler(match)`,
   `match[1]` the first group, `match.input` the path). Examples: tasks `{'^(\\d+)$': ...}` (the classic `#tasks/5`),
   calendar `'^(month|list|week|day|year)/(\\d{4}-\\d{2}-\\d{2})$': 'routeSpan'`, email `'^\\d+(?:/|$)': 'routeMailbox'`.
3. The module's ModuleRegistry `routes` (`{Note: id => 'note/' + id}`, the same map search, links, alerts and
   reminders resolve with `resolveRoute()`): `parseRecordRoute(path)` turns each into `^note/(\d+)$` and calls
   `showRecord(id, entity)`.
4. Anything else: `onUnknownRoute(path)`, a hook that does nothing by default. For the module root (`''`) route() first
   calls `leaveRecordRoute()`: drops `pendingRecordId` and, while a phone shows the east panel, activates the center
   (Back from a record, classic `routeDefault()`). An override (email: its default folder, calendar: its start view)
   so cannot skip the phone part (2026-12-20; before, 61 overrides in sf/amd skipped it). A `pathRoutes` handler whose
   path shows no record calls `leaveRecordRoute()` itself (email: a folder without a message).

`showRecord(id, entity)` (the notes behaviour, now shared): `activatePanel('east')`; when the `routeGrid` reference
(default `grid`) has the row, `selectRow()` + `showInDetail(record)`; else `pendingRecordId = id` and
`fetchIntoDetail(id)` (`routeDetail`, default `detail`: `load(id)` unless it already asked for it; "Not found" when
it is gone). The first pending id hooks the grid store's `load`, which selects it when it shows up
(`selectPendingRecord()`). A module with its own store `load` handler that keeps the detail in step calls
`selectPendingRecord()` from it (notes and addressbook register it directly) and sets `pendingRecordId` itself after
a create, so the new row gets selected.

Overridable pieces, the only ones a module overrides:
- `showInDetail(record)` / `fetchIntoDetail(id)`: how the detail gets a record (tasks and addressbook fetch with
  their names and properties, maildomains loads by id also for a grid row).
- `showRecord(id, entity)`: when the record is no row of the grid (files: a folder opens, a file is shown in its
  folder; calendar: the event opens over the period).
- `onUnknownRoute(path)`: the module root (the phone part already ran in route()).

A selection in the grid puts its route in the address with `setRecordRoute(id[, entity])` (`recordRoute()` builds
`<module>/<registry path>`), so the record route has one definition, the registry. Back (`showCenter()`), a deleted
record (`leaveDeletedRecords()`, also for a push), and the phone cards (`activatePanel()`) stay in ModulePanel as
before; GO.detail.Panel `getRoute()` gives the record's route for them.

A hand-written `route()` override is allowed only for a main view that is no `ModulePanel` (a plain container,
e.g. openvpn; the shell calls `route?.()`, so no empty `route()` is needed) or a path no regex can split (none in
core: email's raw-delimiter mailboxes go through a `pathRoutes` handler). Tests: `tests/modulePanel.test.mjs`
"route()". Core modules on it: notes (reference), tasks, calendar, maildomains, addressbook, files, email;
marketplaceserver and summary dropped their empty `route()`.

## CSS grid in a flex-filled panel (2026-11-25)

A grid that gets its height from the layout (`flex: 1` in a vbox) shares that height among its
implicit `auto` rows when the items' minimum is small (an explicit `min-height`). The rows then end
shorter than their content and the next row overlaps the previous one (the summary start page in one
column). Give such a grid `grid-auto-rows: max-content; align-content: start`.

## neo.mjs upgrades

`neo.mjs` is pinned in `views/neo/package.json` (14.3.0 since 2026-12-28; read the release
notes' "Upgrading from" section and diff `src/` of both versions). After a
bump run `npm install`, `npm run build-themes` and check what we patch or override against the
new neo source. Compare with the old version side by side: a second container on another port
with a worktree of the previous commit (same database, a clone of the data folder) and
screenshots of the same pages (`magick compare -metric AE -fuzz 3%`); a 13.4 → 14 diff of a page
was below 0.1 % of its pixels after the fixes. A variable GO sets that neo stopped reading fails
silently: list the custom properties set in `resources/scss/go` that neither the new neo CSS nor GO reads
but the old neo did (14.1: the `--cmp-list-item-surface-*` list backgrounds).

14.3 (2026-12-28):

- Lists: `autoDestroyStore` is gone. A list destroys the store it built from a config; a store instance passed in
  belongs to whoever created it. No GO class sets the config any more.
- Timeline keys (Scheduler, Gantt): arrows move the focus between bars, Ctrl + Left / Right moves a bar, Ctrl + Shift +
  Left / Right resizes it, and only when the bar node carries `data-keyboard-step`. `GO.scheduler.Scheduler` and `GO.gantt.Gantt`
  answer neo's `canKeyboardStep(record)` with their per record lock (`isEventEditable()` / `isTaskEditable()`).
- Dialog: a close requested while the opening animation fails was forgotten and the dialog stayed; `GO.Window`
  `animateShow()` closes it then. Closing a modal dialog calls `Neo.main.DomAccess.syncModalMask` (stubbed in unit tests).
- Modal dialogs: neo makes everything outside the top modal dialog `inert`, except floating components whose
  `parentComponent` is in it (`Neo.main.ModalScope`). GO menus and main-thread nodes have no such owner and could not be
  clicked or focused: `src/main/ModalScope.mjs` gives whatever is painted above the dialog that owner.
- `Neo.board.CardItems`: `registerCardItem()` is a method of the default export, no named export.
- `String` model fields turn 0 and false into '0' and 'false' (they stayed a number and a Boolean before).
- Dock: `onDockZoneDocumentChange()` takes one object `{descriptor, document, source}` (sf/workspaces).

14.1 (2026-12-01):

- Theme folders: `theme-neo-light` / `-dark` became one `theme-neo` (`light-dark()` values; GO uses its light
  scheme, `generateGoTheme.mjs`), the component bindings moved to `theme-base` (`[class*="neo-theme-"]`), the
  `--sem-*` / `--cmp-*` families are gone and every engine variable got the `--neo-` prefix. GO's SCSS was
  renamed with neo's `buildScripts/util/rename-theme-variables.mjs --root .` (run it from `views/neo`; `--check`
  lists leftovers, the two dynamic templates in `src/dev/demo/Layout.mjs` are GO tokens). `release.mjs` ships
  `theme-base`, `auditDarkMode.mjs` scans `theme-base` + `theme-neo`.
- Cascade layers: neo puts each built sheet in a layer by its folder (`LAYER_ORDER` in
  `buildScripts/util/themeCssLayers.mjs`: a theme's `Global.css` → `neo.roles`, widget sheets → `neo.theme`,
  `css/src` → `neo.rules`, `css/src/apps` → `neo.apps.rules`), and an unlayered sheet beats every layer.
  GO's sheets were written for unlayered 14.0 (selector weight, then order), so `buildScripts/layerGoTheme.mjs`
  (last step of `build-themes`) moves theme-go and `src/apps/go` into `neo.rules`, and `Neo.php` declares the
  layer order (`CSS_LAYERS`, `tests/neoLayers.test.mjs` compares it with neo's) and imports Font Awesome and
  the modules' `style.css` into `neo.rules` too (`auditDarkMode.mjs` follows the imports).
  `generateGoTheme.mjs` empties `dist/development/css/theme-go` and `src/apps/go` first: neo's build leaves
  the sheets of an older build there, without a layer. `release.mjs` keeps the theme map's new `schemes`. Unlayered Font Awesome `.fa {display}` showed the hidden tab
  icons; the `src/apps` sheets in `neo.apps.rules` let `.go-icon {font-size}` beat
  `.neo-theme-go .go-field-tool .go-icon`; module sheets unlayered gave `.go-field {margin}` over neo's
  `.neo-form-container > :last-child`.
- Roles (`design-tokens/Core.scss`, `Semantic.scss`): control sizes come from `--neo-control-height-*` and
  rem-based `--neo-font-size-*`, written for a 16px root (GO's is 10px × font scale). GO maps the heights to
  14.0's `--height-24/32/48` (dp), `--neo-font-size-small` / `-code` to 14px (checkbox and radio icons); the
  switch pins `--neo-switchfield-height: 24px` (a literal in 14.0).
- Dialog (`dialog/Base.scss`): 14.1 paints the containers of a `.neo-dialog` with the dialog background;
  GO sets `--neo-container-background-color: transparent` there and restores 14.0's mask colour.
- Text fields (`form/field/Text.scss`): textarea padding (`--neo-textarea-input-padding`), no 4px
  `padding-inline` on an inline label, wrappers sized to the box (14.1 sets `height: 100%`), and 14.0's
  floated label (`scale(.7)`; 14.1 shrinks `font-size` to `.7em` and sets it lower).
- Grid: `viewConfig` is `view` now and a leftover `viewConfig` throws. `GO.grid.GridPanel` maps a caller's
  `viewConfig` (also `null`) to `view` and keeps a view class shorthand (`toViewConfig()`) (sf/mcp
  `callLogList`, amd/diary `EventSelectorDialog` still pass it; `tests/gridViewConfig.test.mjs`).
- Tree grid helper lines sit under the expander chevrons (upstream fix, accepted). The VDom worker is off by
  default (`useVdomWorker`), GO keeps the default.
- Tests: `Navigator` keeps `subscriptions` in an instance field (`navCheckList.test.mjs` sets it);
  `dialog.Base` loads its Resizable plugin through `trap()`, which rejects with `Neo.isDestroyed` when the
  dialog closes in the same tick (`waitDialog.test.mjs` waits a tick).
- Unchanged in 14.1, checked: DomEvents (`getTargetData`, `getSelectionPath`, `getPathFromElement`,
  `onMouseEnter/Leave`, `onScroll`, `testPathInclusion`; `domEventListener` adds pointerenter/leave, GO
  wraps it), Text `afterSetAutoComplete`, Button `syncNativeDisabledState`, Dialog `close` (GO calls super),
  `closeOrHide`, `getFocusReturnTarget`, `onKeyDownEscape`, `getFirstField`, grid Body `createRowPool` /
  `isEditorEvent`, Row `createVdom`, Store `beforeSetData` / `afterSetData`, RecordFactory, `dock/Workspace.mjs`.
- Result: module pages, dark theme, dialogs, grid scroll and workspace drag ≤ 0.14 % of pixels against 14.0.

14.2 (2026-12-16; `gh release view 14.2.0 -R neomjs/neo`):

- Grid rendering moved from `grid.Body` to `grid.View`: the store binding (`bindStore`, `onStoreLoad`),
  `createViewData()`, `updateAvailableRows()`, `updateScrollHeight()`, `getAriaRowOwns(body, rowIndex)`, the row window
  (`mountedRows`, `startIndex`, `scrollTop`, `bufferRowRange`). A body only projects the View's window
  (`renderWindow({mountedStart, mountedEnd, poolSize})`) and reads `store` / `view` from its grid (getters, a
  `body: {store}` config throws). Repaint a grid with `grid.view.createViewData(false, true)`, never through a body.
  The keep-position logic of a refresh load is `GO.grid.View` (was `GO.grid.Body`), GridPanel passes it as
  `view.module`. The grouping hooks of GridPanel wrap `body.renderWindow()` and `view.updateAvailableRows()` /
  `view.getAriaRowOwns()`; neo sizes the pool by the mounted range, which counts the 0px rows of collapsed groups,
  so the pass clamps it to the viewport's rows.
- Content-sized rows (`contentSizedRows`) load their plugin lazily: `view.rowGeometry` is null at construction and
  arrives with `rowGeometryChange`, which fires while neo still attaches the plugin (a `setRowHeights()` then is lost).
  GridPanel lays out its groups on that event after `view.contentSizedRowsReady` (`onRowGeometryChange()`).
- Cells sit at `style.insetInlineStart` (RTL), no longer `style.left` (summary lines copy it).
- `component.focus()` takes one options object `{children, id, modality, preventScroll, restoreFrom}` (or an id);
  overrides read `restoreFrom` from it (`HtmlEditor`, `menu/List`, AutocompleteField's focus return target).
- `selection.ListModel` delegates its click by the item selector, no longer through the list's
  `getInteractiveItemIndex()`; `GO.list.ListModel` checks it again (row menu icon, tree caret / check box, nav gear,
  open swipe row) and is the default of `GO.list.TextList`, CheckList, NavGrid and the tree's model.
- Cell editing commits through `writeEdit({dataField, record, value})` (a test stand-in needs it).
- `grid.Container#refreshRegionColumns()` is gone: a header drag commits through `grid.columns.moveHeaders()`, which
  GridPanel wraps to keep the column order in the state (`onColumnsMoved()`).
- A menu item with a boolean `checked` is a neo checkable command now (toggles itself, keeps the menu open, draws a
  tick). `GO.menu.List` keeps `checked` away from neo: its check item stays the check box icon plus a handler.
- Repaint after renderer data loaded (names) with `createViewData(false, true)` (or `GridPanel.refreshRows()`):
  without force neo skips rows whose record and index did not change.
- Not used by GO, checked: Markdown `onHeadline`, Gantt, `Stylesheet#hasStyleSheet`, DomAccess focus helpers,
  `theme-classic` / `theme-cyberpunk` internals.
- amd/sf neo views still on the old API: amd `pms` RiskAssessmentReportGrid and `diary` FilterableEventGrid
  (`body.createViewData()`), sf `webrtc` CallWindow (`focus(id, true)`).

- Themes (14): neo ships plain CSS, `generateGoTheme.mjs` compiles GO's SCSS into
  `resources/css` before neo's build (README "GO look"). neo 14 reads new variable families
  that GO sets in `go/button/Base.scss` and `go/toolbar/Base.scss`: `--button-primary-*` for
  `ui: 'primary'`, `--button-*-pressed` (14 recolours a pressed button; 13.4 changed only its
  border) and `--toolbar-button-*` (a toolbar sizes its buttons).
- `sf/workspaces/views/neo/Workspace.mjs` (`GO.sf.workspaces.Workspace`, sf-mono) wraps `Neo.dashboard.dock.Workspace`; check its
  overrides against the new dock: `applyDockZoneOperation` (adds a dragged-in module to the catalog
  before the drop's operation), `resolvePane`, `getPreservedItemIds`, `getDockProjectionOptions` (the
  drag affordances' cross-zone seams), `beforeRefreshDockWorkspace`, the reconciler quirk handled in
  `syncCards()` (an added pane is activated silently, the old card stays visible until the next
  update) and the tab button → pane lookup in `onPaneClick()` (tab buttons don't keep `dockItemId`).
  Then, with sf/workspaces installed, drag a module from the top bar, maximize, close and switch
  workspaces in the browser.
- `src/data/setData.mjs`: neo skips an assignment equal to the last assigned `data`, also when
  the store changed since (`add()`, `remove()`); the helper then replaces the records itself.
- `Neo.php` build id carries the installed neo.mjs version (`NeoTest::testBuildIdCarriesTheNeoVersion`).
- Toggle buttons start with `pressed: false`: 14's default is `null` (a plain button, no
  `aria-pressed`).

- `src/main/DomEvents.mjs` (main thread, loaded by `src/main/boot.mjs`, the page's entry in
  `Neo.php`, before neo's `Main.mjs`): a `<form>` exposes its named fields as properties, so in a
  `form.Container` with a field named `id` (`name`, `hidden`, `style`, `getAttribute`, ...) `form.id`
  is the `<input>`; neo put that element into the event data, `postMessage` failed and every DOM event
  inside the form (click, input, drag) was lost. The override wraps `getTargetData()`,
  `getSelectionPath()`, `getPathFromElement()` (a field named `parentNode` looped it) and
  `domEventListener`, `onMouseEnter`, `onMouseLeave` (they read `target.id` / `fromElement.id`
  themselves and are bound when Main starts, hence the boot order; the event is wrapped only when a
  form is its target / fromElement / toElement, the Clipboard addon tracks events by identity), and
  reads a form through its prototype getters (`unshadowed()`); `idOf()` there is shared with
  `addon/DragDrop.mjs`. Not covered, no GO form has such fields: `onScroll` / wheel read
  `scrollTop` etc. of the raw target, `testPathInclusion()` reads `classList`, the IntersectionObserver
  addon reads `target.id` of an observed form. Check those methods after a bump. Tests
  `tests/domEventsForm.test.mjs` (jsdom has no named-field properties, the test defines them).
- `src/form/textAutoComplete.mjs`: replaces `Text.afterSetAutoComplete` (string values).
- `src/form/textTrim.mjs`: Text config `trim` (default true, neo's trimming unchanged). `trim: false` keeps the
  value exactly as typed (' kg' stays ' kg' while typing, after a blur and a reset), for values where spaces
  matter; an emptied field is still `emptyValue` (null unless set to ''). Wraps `onInputValueChange`, `onFocusLeave` and `getInputElValue`; their `trim: false` branches are
  14.1's bodies without the trim, compare after a bump. Tests `tests/textTrim.test.mjs`.
- `src/form/noNativeSubmit.mjs`: every `button.Base` root `<button>` gets `type="button"` (via
  `syncNativeDisabledState`; 14 sets it only on the plain button, not on tab headers, table headers
  or the split button, which then submit a FormWindow: native validation of hidden required fields,
  Enter "clicks" the first tab) and `form.Container` renders `novalidate`. A raw `{tag: 'button'}`
  in a vdom needs `type: 'button'` itself. Tests `tests/noNativeSubmit.test.mjs`.
- Enter submits a form (ExtJS `go.form.Dialog` hidden submit button, GOUI `<form>`): neo forms
  don't submit natively (`onsubmit="return false;"`, app in a worker), so a form binds
  `keys: {Enter: submitOnEnter('submit' | 'up.onLogin')}` (`src/form/submitOnEnter.mjs`); FormWindow
  does it for every entity dialog. A plain `keys: {Enter: 'up.x'}` does nothing: 14's
  `KeyNavigation` looks the string up on the component itself and has no `up.` search (only
  `handler` does). Enter submits only from an `<input>` without modifiers and outside an IME
  composition (keyCode 229), not when a component between the input and the form binds Enter in
  `keys` (pickers open their list) or returns true from `ownsEnterKey(data)`: ChipsField,
  AutocompleteField, calendar SuggestField, HtmlField (link bar), ColorField (colour input only),
  DurationField (takes its value on `change`, which arrives after the keydown). A field that uses
  Enter through a DOM keydown listener, or commits its value only on `change`, must add
  `ownsEnterKey()`. A `submit()` override must refuse a second call before its first `await`
  (Enter repeats; see calendar `EventDialog.submit()`). Tests `tests/submitOnEnter.test.mjs`.
- `src/Window.mjs`: overrides `close`, `closeOrHide`, `getFocusReturnTarget` (14 returns the
  focus through it on close and on destroy; 13.4 only via `revertFocus`), `onKeyDownEscape`,
  `afterSetHidden`, `getFirstField` (14 focuses the first field on open; skip inactive cards).
  Escape goes through `onEscape()` (`keys` config and the body-Escape patch): 14 cancels a
  header drag on Escape, and that Escape must not also close (keydown and `drag:cancel` arrive
  in either order). `DialogResizable` no longer copies the size into `style`: 14 resizes `style`
  itself (`styleConfig: 'style'`). Popout `wrapperStyle` uses `'0px'`: 14's `initVnode()` turns a
  falsy `left`/`top` into `'initial'`.
- GO.Window base (2026-12-07, Codex audit items 7, 8, 10):
  - **First open centred** (GOUI `Window` measured, centred and constrained on show): `initVnode()` gives a dialog
    without its own position neo's translate centring (`left/top: 50%`, `transform: translate(-50%, -50%)`, as neo
    centres its sheets); the first mount then runs neo's `constrainToBoundary()`, which moves and shrinks a dialog
    larger than the page into it (px, `transform: 'none'`). A move, a resize and maximize already write
    `transform: 'none'` (neo 14), so nothing jumps; `DialogResizable.onDragStart()` drops the transform from the clone of
    the dialog's vdom in the resize proxy (else the clone sits half a dialog up and left in it). `left: 0` is an anchor.
    A sheet or a maximized first mount leaves the constrain to a later mount (none without
    `keepInBoundary`: a dialog larger than the page that first opens maximized is not shrunk on restore). A numeric
    `0` anchor still becomes `'initial'` in neo's `initVnode()`: write `'0px'`. Not centred: a dialog with `left` or `top` in `wrapperStyle` or
    `style` (an anchor), one with an `animateTargetId` (neo's `animateShow()` grows it to the centre), and a saved
    size (`restoreSize()` centres that one itself and sets `transform: 'none'`). Subclasses set only `width` /
    `height` (`min(..., 100vw)`); a `left: calc(50vw - Npx)` with a capped width went off the left edge on a narrow
    page (IMAP ServerDialog). The converter (`scripts/neo-converter`) writes only the size too. A centred dialog whose
    content grows later stays centred (the transform), until the user moves it. Spec `e2e/window.spec.mjs`.
  - **`keys` merge by key** (`mergeKeys()`, a `merge` descriptor on the config): a subclass or instance that binds
    Enter keeps the inherited `Escape: 'onEscape'`; `{Enter: null}` drops an inherited binding (sf/tours TourDialog
    keeps a form dialog's Enter off that way), `keys: null` all of them. Names match case-insensitively, like neo's
    KeyNavigation (an own `ESCAPE` replaces the inherited `Escape`). The body-Escape patch still calls `onEscape()`.
  - **`ownerComponent`** (or `dialog.registerOwner(owner)` after creation, which returns the dialog): destroying the
    owner (a module view, a detail, a field) closes the dialog through `close()` (mask and DOM go); a dialog that
    closes first leaves it; an owner already destroyed closes it at once. One `destroy()` interceptor per owner
    (`util/Function.intercept`). GridField `rowDialog` results that are no GO.Window still close with the field. Modules no longer
    keep a `dialogs` set: their `trackDialog(dialog)` is `return dialog.registerOwner(this)`. Tests
    `tests/windowBase.test.mjs`. Also Email and Files (`www/modules/*/views/neo`).
- Drag out of the page (`src/view/DialogDragZone.mjs`, `dragZoneConfig` of `GO.Window`, modelled on
  neo's `desktop/WindowDragZone.mjs`): a dialog with a visible popout tool (`canPopOut()`) may be dragged
  past the page edge (`allowOverdrag`). Once under half of it is inside and the drag keeps moving out,
  `popOut(rect)` opens its window at that point and the main `DragDrop.startWindowDrag()` moves the
  window with the pointer until release. Dragged back in the same drag until over 60% of it covers the
  page, `returnDuringDrag()` closes the window (`GO.Window.cancelPopOut()`: not adopted yet) and turns the
  window drag back into the proxy drag (`setConfigs({isWindowDragging: false})`).
  The popup adopts the dialog only after release (`pendingAdopt`, `endPopOutDrag()`): adopting during
  the drag moves the drag zone to the popup's `windowId` (`afterSetWindowId`), and the proxy's
  `removeNode` then goes to the wrong window, leaving a transparent proxy in the opener. `window.open()`
  needs the user activation of the pointerdown: a drag held for longer (Chrome: ~5 s) gets the popup
  blocked, and the dialog stops at the edge again (`keepInPage()`).
- Return to the page (`GO.Window.returnToPage()`, the "popin" header tool that `headerTools('popout')` adds
  hidden and a popped out dialog shows): reverse of `adoptWindow()`, which saves what it changes in
  `pageState`. The dialog lands where its window is, in its window's size, kept inside the page. Every
  `popOut()` makes a new `popup` object with its own id (`<dialog id>-<n>`: window name, `?neoPopup=`,
  pending entry) and its callbacks check `me.popup === popup`: the closing window
  (`PopupView.destroy()` → `onClose`) must not close a dialog that went back, and a cancelled attempt
  still opening must not close or take over the next. The landing rect inverts `openPopup()`: neo's
  `windowOpen()` (`useTotalHeight`) makes the dialog size the window's outer size. When the page window
  goes away, the dialog stays in its window and the tool hides. Dragging back counts the coverage of
  the area that fits into the page (a dialog wider than the page can return). `style` and `wrapperStyle`
  merge shallowly: a key goes away only when set to `null`. Dragging the popup window itself back cannot
  return it (the browser owns its title bar).
- `src/form/HtmlEditor.mjs` `focus()` forwards neo 14's `restoreFrom` to the editor addons
  (`HtmlEditor`, `MarkdownEditor`), which focus only if the focus got lost meanwhile.
- `resources/scss/go/dialog/Base.scss`: keeps a `.neo-floating` dialog `position: fixed` against neo's
  `position: relative` on `.neo-masked` and (13.4+) `.neo-store-loading`.
- Configs redeclared with a trailing `_` in a subclass: neo refuses them ("Invalid config ... already
  defined as reactive by a parent class") once neo declares the same config higher up. 13.4 moved
  `required_` to `form.field.Base`, so `GO.form.Field` and `HtmlEditor` only hook `afterSetRequired`.
- `src/grid/GridPanel.mjs` group headers (`groupBy`): neo's grid has no group rows. The grid turns on
  `contentSizedRows`, gives the first row of a group the height of row + header
  (`view.setRowHeights()`, keyed by record id) and wraps instance methods of neo's Body
  (`createRowPool`, `isEditorEvent`) and Row (`createVdom`, which appends the header band as the
  row's last child). Check these against Body.mjs / Row.mjs after a bump. 14's silent
  `createVdom(true)` marks the body dirty (`hasSilentVdomChanges`); the wrapper restores the flag
  when it updates the row itself. Summary lines (`groupSummary`, `gridSummary`) are bands the same way: the
  row that ends a group or the grid grows by one line per summary, and `decorateSummaryRow()` copies the
  `left` / `width` of the row's rendered cells (`data.field`) into the summary cells, so the line follows
  column moves, widths and horizontal buffering.
- `src/grid/GridPanel.mjs` empty state: neo's grid container builds its vdom children from its items
  (ARIA wrapper, scrollbars), so the empty state is no child node but `::before` (icon) and
  `::after` (text) of the root, from its `data-empty-icon` / `data-empty-text` attributes
  (class `go-grid-empty`, `grid/GridPanel.scss`). It is shown when `store.isLoaded && store.count === 0`
  after `load` / `filter` (neo re-fires add/remove as `load`), so not before the first load, not
  between the store's `beforeLoad` and its `load` / `loadError` (`emptyLoading`: a store that
  fires `beforeLoad` must end with one of those), and not after a `loadError` until the next load
  (the old empty records are no answer). Not `store.isLoading`: neo's `beforeSetData()` sets it
  and an equal empty array never clears it. `JmapStore` and `JsonStore` (email `MessageStore`,
  files `FolderStore`) fire `beforeLoad`. The CSS puts
  it 30px down (the header height of `GO.grid.GridPanel.CHROME_HEIGHT`). A grid sized by `fitToRows()` shows
  none: its owner shows its own text (HistoryPanel, maildomains DomainGridCard). A plain neo Store
  whose `data` is set to `[]` again (equal to the last assignment) fires no `load`:
  set the data with `setDataAndFireLoad(store, records)` (`src/data/setData.mjs`; `JmapStore`,
  `JsonStore`) or fire it yourself. Records equal to the old ones fire no `load` either and leave
  `store.isLoading` true (neo's `beforeSetData()` sets it, the skipped `afterSetData()` would
  clear it); the helper resets it. `TextList`
  re-renders on a store swap to an empty store (neo only does that for a store with records).

## GO.board.Board (2026-11-27)

`src/board/Board.mjs`, a thin layer over neo 14 `Neo.board.Container` (`node_modules/neo.mjs/src/board/`; examples
`examples/board/wipLimits`, `swimlanes`). Generic: it knows no entity, the user (tasks) passes functions.

neo's board projects ONE store into columns by `statusField`, one card per record (cards keyed by record key). GO
needs a record in several columns (task categories), so the board keeps its own projection store
(`GO.board.CardModel`): one row per (source record, column key), id `<sourceId>::<columnKey>`, fields `sourceId`,
`status` (column key), `order`, plus the display fields of `cardData()`. It is rebuilt from the source store on
`load`, `loadMore` and `recordChange`, not while the board is hidden: the caller sets `boardColumns` and calls
`rebuild()` when it shows the board.

| Config | What |
|---|---|
| `sourceStore` | the data, e.g. a `GO.data.JmapStore`; not loaded by the board |
| `boardColumns` | `[{key, title, color, dropDisabled}]` in order; `color` CSS colour; `dropDisabled` refuses drops (tasks "Overdue") |
| `columnsOf(record)` | column keys of a record (`[]` = not shown, several = a card per column) |
| `compare(a, b)` | order inside a column (source records); no manual order |
| `cardData(record)` | display fields: `title`, `tags` `[{name, color}]`, `assignee` (name, avatar), `due` (text), `overdue`, `icons` `[{icon, cls, title}]` (Material Symbols), `progress` (0-100, null = no bar), `color` (card accent) |
| `canDrag(record)` | false: the card goes back on drop (no write permission) |
| `dropPatch(record, fromKey, toKey)` | the JMAP patch for a drop, null refuses it |
| `entity` | JMAP entity the patch is sent to (`client.set`) |

Events: `cardSelect {records}` (click; neo's `selectionChange`), `cardOpen {record}` (double click, Enter, F2),
`cardMenu {record, card, target}` ("..." button; the caller shows `GO.menu.List.showAt({target})`), `dropError {error}`.
`moveRecord(record, fromKey, toKey)` runs the same path as a drop (the "Move to column" menu, keyboard / touch).

Cards of a record `canDrag()` refuses are not armed (`GO.board.SortZone`), so they can't be picked up. The moves of
one drag are sent per record as one patch after the drag: `dropPatch()` of a second card of the same record sees the
first card's change (two category cards of one task dragged together). A moved card keeps its `compare()` order.
neo's container `moveTo(fromIndex, toIndex)` reorders items: don't override it.

Drag only between columns: a drop inside its own column, onto a `dropDisabled` column, of a record `canDrag()`
refuses, or with a null patch writes nothing and re-projects (the card goes back). A drop moves the card at once,
then `client.set()`s the patch; a refusal re-projects from the source and fires `dropError`. Success needs nothing:
the JMAP push reloads the source store.

Gotchas: a `flex` change of an hbox child after construction is not applied (the layout sets it once): set
`style.flex` (tasks board widens the center that way). A neo Model drops undeclared fields, so a list store that
feeds columns needs the field (`TaskList.groups`).

Colours: neo's board sheets name no colour, only `--neo-board-*` tokens. theme-go is theme-neo-light re-scoped, so
without an overlay the board keeps neo-light's fixed light palette in GO dark mode. `resources/scss/go/board/Container.scss`
maps the tokens to GO's `--bg-*` / `--fg-*` / `--hue-*` (also the drag proxy, which renders outside the board).

Not used: neo's `CardEditor` (cards are records of another entity; `GO.board.Card` turns the title edit into
`cardOpen`), column reordering (`columnsResortable: false`), swimlanes (`laneField`: later).

## GO.scheduler.Scheduler (2026-11-27)

`src/scheduler/Scheduler.mjs`, a thin layer over neo 14 `Neo.scheduler.Container` (`node_modules/neo.mjs/src/scheduler/`,
`src/timeline/`; examples `examples/scheduler/*`). Generic like `GO.board.Board`: it knows no entity, the caller passes
the resources and field mappings. First user: amd/crew Crew Planning.

| Config | What |
|---|---|
| `resources` | `[{id, parentId, name, bookable, cls, collapsed}]`, a tree by `parentId` (null = top level), in display order with every parent before its children (a child listed first ends up a top-level row); ids are compared as strings, unique across levels (prefix them: `vessel-5`, `rank-5-3`) and never `root` (the TreeStore's own root key). Projected into a `Neo.data.TreeStore`: `isLeaf` is derived from the children, `collapsed` defaults to false |
| `store` | default `{module: TreeStore, model: GO.scheduler.ResourceModel}` (`name`, `bookable`, `cls`); for more resource fields pass your own `TreeModel` subclass the same way (neo drops undeclared fields) |
| `resourceColumns` | neo's resource columns; `type: 'tree'` on the first one gives the expand/collapse arrows (`GO.grid.TreeColumn`, see below); default one tree column "Name" on `name` |
| `events` | a `GO.data.JmapStore` (rebuilt on `load`, `loadMore`, `recordChange`; the scheduler does not load it) or an array of plain objects |
| `eventFields` | `{startDate, endDate, resourceId, title, cls, tooltip}`: each a field name of the source record or a function `record => value`; defaults are the same names (`tooltip`: none). `tooltip` is plain text for the bar's `title` attribute; an empty one leaves it out. See also `point` and `color`. A record without `id` or resource, or ending before it starts, is left out. Dates are instants (ISO with offset or Z, Date, ms) and are shown in the user's time zone (`DateUtil.toUserTime()`) |
| `readOnly` | true: no drag, no resize handles, no EventEditor, no keyboard moves (Ctrl + Left / Right, with Shift the length) and `moveEvent()` returns null. Switching it off again turns drag, resize and the editor on; false at construction leaves neo's `barDraggable`, `resizableBars` and `editable` as passed |
| `eventEditable` | `record => Boolean`, by source record; default null: every bar. A refused bar has no drag, no resize handles and no keyboard moves, and `moveEvent()` returns null for it; it still opens by click and Enter. When its answer changes without a change of the events (rights loaded later), call `rebuildEvents()` |
| `lockResource` | true: `moveEvent()` refuses another resource, also from a drag: the whole move is refused, its dates too. Moves on the event's own row work |
| `eventRenderer(record, descriptor)` | `{html, cls}` merged into neo's bar node: `html` replaces the label (escape it yourself), `cls` (string or array) is added. A string (also `''`) sets the label text. Don't pass neo's own `barRenderer`: the wrapper sets it to run `eventRenderer` (neo's returned object would replace the whole bar node) |
| `timeAxis` | neo's `Neo.timeline.TimeAxis` config (`start`, `end`, `tickUnit`, `pxPerMinute` …) in wall time of the user's zone (or `timeZone`); it becomes a `GO.scheduler.TimeAxis` in that zone (see below; its own `timeZone` is overruled) unless it names a `module`. `start` and `end` are the range; start it on the 1st of a month for month ticks (they are anchored to `start`) |
| `timeZone` | IANA zone of the bars, bands, axis range and `slotClick` dates instead of the user's (diary: one vessel's day in its own zone); an unknown name falls back to the user's with a console warning. Changing it re-shows the bars. See "Time zones other than the user's" |
| `backgrounds` | `[{resourceId, startDate, endDate, cls, inherit}]`: bands behind the bars of a row, rendered by `GO.scheduler.TimelineColumn` next to neo's non-working bands. Dates are instants like the events; a band ending before it starts is left out. `inherit: true` paints the row and every descendant (crew: a port call on the vessel row and its rank rows; the company row gets none). `cls` (string or array) is added to `go-scheduler-background` (default colour: primary at 14 %). Bands are at least 2 px wide (a 30-minute crew change line stays visible) and take no pointer events, so a click on a band is a slot click |
| `zoom` | a preset applied at construction and on change: neo's `hour`, `day`, `week` plus `month` (day ticks, month header), `quarter` (week ticks, month header) and `year` (month ticks, a header per 3 months counted from the axis start month, so calendar quarters only when the range starts in January, April, July or October). `zoomTo(presetOrConfig)` takes the same names or a neo axis config; presets are in `Scheduler.zoomPresets`. Header labels use neo's formatters in the user's GO language (`Translate.language()`, also passed to neo's header, which otherwise keeps `Neo.config.locale`); `timelineColumnConfig: {locale}` overrides it |
| `growRange` | true: when the view comes within one view width of the axis start or end (on scroll, when the view is measured or resized, and after a zoom), the axis grows by whole months (two view widths, at least one month), the date at the left edge stays in place and `rangeChange` fires. `scrollToDate(date)` first grows the range to contain `date` (plus one month). Default false: the axis keeps `timeAxis.start` / `end` |

The normalised events live in a `Neo.timeline.store.Events` (`eventStore`): `{id, resourceId, startDate, endDate, title,
cls}`, because neo's lookup reads those literal field names. `getSourceRecord(eventId)` returns the record it came from.

Events:

- `eventClick {record, eventRecord}`: a click on a bar; `record` is the source record, also when read-only. With
  `editable: false` (neo's own editor off) and not `readOnly`, Enter on a focused bar fires it too, so one handler opens
  the caller's dialog by mouse and keyboard. For a user who may change nothing but should open bars from the keyboard,
  use `eventEditable: () => false` instead of `readOnly: true`. A finished drag or resize fires no `eventClick` or
  `slotClick`, also when the bar snaps back: neo captures the pointer to the document root (`Pointer.mjs`). A press on
  a refused bar never becomes a drag, so a release on the same bar is a click.
- `eventChange {action, changeSource, record, startDate, endDate, resourceId, previous, updates}` (neo's): after a drag,
  resize, key step or `moveEvent()` changed the event. See "Saving a changed event".
- `slotClick {resource, date}`: a click on the empty track (or a background band) of a row whose `bookable` is not
  false; `resource` is the row's record, `date` the clicked moment as wall time of the user's zone (`fromUserTime()`
  for the instant), not snapped. `getSlotTarget(data)` does the bar / row / x → date part (`TimeAxis.xToDate()` of
  `clientX` minus the track's left edge).
- `rangeChange {start, end}`: the axis grew (`growRange`); wall-time Dates. Load the events of the new window here.

The axis runs on instants with its calendar in the shown zone (`src/scheduler/TimeAxis.mjs`, 2026-11-29): neo's
`TimeAxis` `timeZone` is set to `timeZone` (or the user's; `DateUtil.effectiveTimeZone()`), so the axis is linear in
real time and neo draws ticks, labels, days and the now line in that zone. The browser's own DST nights no longer
drop or double an hour (a UTC vessel in an Amsterdam browser keeps its 02:00 hour on 2026-03-29); the shown zone's
own nights have 23 and 25 hours. Bars and bands are the source instants. The Scheduler's own API stays on wall-time
Dates of the zone: `timeAxis` `start` / `end` / `now` (also set later on the instance:
`scheduler.timeAxis.set({start, end})`, `timeAxis.now = …`), `scrollToDate()`, `slotClick` and `rangeChange`. A
text there is read by neo: a day key (`'2026-11-01'`) is midnight in the zone, an ISO text its instant.
Read back from the axis (`timeAxis.start`, `offsetToDate()`, `xToDate()`), from the `eventStore` and from neo's
`eventChange` (drag, resize, editor), dates are instants (`toUserTime(date, timeZone)` for the wall time); pass
instants to the axis with `timeAxis.setInstants({start, end})`. Changing `timeZone` keeps the wall time of the
range and of `now`. An axis instance or a config with its own `module` is the caller's and takes instants.
Follow-up: amd/crew `zoomBy()` passes `axis.offsetToDate()` (an instant) to `scrollToDate()` (a wall time), so the
middle moves by the difference between the user's and the browser's offset (0 when they are the same zone); it
wants `toUserTime()` there.

Interaction permissions are the caller's: pass `readOnly: true` when the user may not change the events, `eventEditable`
when that depends on the event. The server checks them again.

Saving a changed event: `eventChange` comes after the projected event (`record`) changed; the source record
(`getSourceRecord(record.id)`) still has the old dates. The caller sends its JMAP `set` there and calls
`rebuildEvents()` when that fails, which puts the bar back; after a success the source store's reload or the caller's
new `events` array brings the saved dates. The same contract as `GO.gantt.Gantt`. Turning `readOnly` off again also turns
neo's editor on: a caller with its own dialog sets `editable: false` after it.

Events of whole days: map the start to midnight in the shown zone and the end to midnight **after** the last day, with
`snapMinutes: 1440` (the `month`, `quarter` and `year` presets have it) and `minimumDuration: 1440`. A drag, resize or
key step then keeps whole days: neo adds hours, so across a DST change (a day of 23 or 25 hours) the end would land at
23:00 or 01:00; `wholeDayChanges()` puts both ends on midnights and keeps the number of days. For the last day back:
`toUserTime(endDate, timeZone)` minus one day. A move past the axis is refused. An event with a time of day, and `moveEvent()`
from code, keep the exact dates. neo's own editor still refuses the 23-hour day with `minimumDuration: 1440`: use a
dialog of your own (`editable: false`).

Theme: neo's scheduler and timeline sheets carry fixed light colours (`--neo-scheduler-*`, `--neo-timeline-*`), so
`resources/scss/go/scheduler/Container.scss` and `go/timeline/{Column,TimeAxisHeader,EventEditor}.scss` point them at
GO tokens and dark mode (`body.dark`) follows: header surface `--bg-low` like a GO grid header, gridlines and
non-working borders `--fg-divider`, non-working shading `--fg-text` at 5 %, now line `--hue-red`, default bar
`--c-primary` at 22 % over `--bg-lowest` with `--fg-text`. A caller that sets its own `--neo-timeline-bar-background`
per record also sets `--neo-timeline-bar-color` (crew `style.css`: fixed pastels with black or white text).

Grid cell values are escaped. neo writes a cell renderer's string into the cell as HTML, and its default renderer
(a column without `renderer`) returns the raw value; `Neo.grid.column.Tree` does the same with its label. So in
`GO.grid.GridPanel` and `GO.scheduler.Scheduler` the plain column (`type: 'column'`, the default) maps to `GO.grid.Column`
(`src/grid/Column.mjs`) and `type: 'tree'` to `GO.grid.TreeColumn` (`src/grid/TreeColumn.mjs`); both escape the value.
For trusted HTML the caller built and escaped itself (an avatar, a badge), set `htmlValue: true` on the column. A column
with its own `renderer` returns markup and escapes the values itself (`escapeHtml()`); for an entity-encoded legacy
value (files, e-mail stores) that is `escapeHtml(decodeEntities(value))`, not the raw value. A grid of your own on
`Neo.grid.Container` gets neo's unescaped classes; use `module: Column` / `module: TreeColumn` there. GO's own
`GO.tree.TreePanel` escapes its labels already.

neo's `String` field type (`RecordFactory`) deletes anything between `<` and `>` from the value (`R&D <Test>` shows
`R&D`). GO turns that off for every model (`src/data/stringFieldsKeepTags.mjs`, imported by `apps/go/app.mjs`): a
`String` field keeps its value as neo's `Html` type does, and still turns a number other than 0 into a string. So a record value can
hold any markup: escape it wherever it becomes HTML. neo's own List (also the default drop-down of a neo ComboBox, whose
default store types its fields `String`) renders `displayField` as HTML: use `GO.list.TextList` (`GO.form.ComboBox` and
`GO.form.LocalCombo` do by default, also when a caller's `listConfig` only adds options such as `displayRenderer`,
`groupField` or `cls`: `comboListConfig()` in `TextList.mjs` adds the module unless the config names its own `module` or
`className` (`Neo.create()` ignores `ntype`), so don't restate it; a neo ComboBox needs `listConfig: {module: TextList}`, tests
`tests/comboListConfig.test.mjs`). A test that needs the raw
value imports the patch itself (`tests/stringFieldsKeepTags.test.mjs`). `GO.menu.List` types its item `text` as `Html`
(`GO.menu.Model`, `src/menu/List.mjs`); it is rendered as text.

Don't escape what goes into vdom `text` (a vdom node's `text`, a component's `text` config, a `GO.menu.List` item's
`text`): neo sets it as text and escapes it itself, so `escapeHtml()` there shows `R&amp;D` for "R&D". Escape only
strings that become HTML: a renderer's return value, vdom `html`, a template string. Module titles
(`ModuleRegistry`) are HTML (the app launcher renders them so; bookmarks escape their names): as vdom text use
`htmlToText(title)`.

Not built yet: drag on the empty track to create an event (`slotClick` gives the row and date), and leaving days out of
the axis. Dev demo: `#dev/core/Scheduler` (bands, zoom buttons, slot click, growing range, tooltips; after "Toggle
readOnly" the travel bars stay fixed and the others move and resize on their own row). Tests: `tests/scheduler.test.mjs`,
`e2e/scheduler.spec.mjs`.

## GO.gantt.Gantt (2026-12-18)

`src/gantt/Gantt.mjs`, a layer over neo 14.2 `Neo.gantt.Container` (`node_modules/neo.mjs/src/gantt/`; examples
`examples/gantt/*`), with `src/gantt/DragZone.mjs`, `src/gantt/Column.mjs` and `src/gantt/DependencyLayer.mjs`. Generic like `GO.scheduler.Scheduler`:
the caller maps its records to tasks and links. **No neo.mjs patch**: every gap is closed in these subclasses. Demo
`#dev/core/Gantt` (SfProjectTask-shaped records, a finish-to-start stand-in scheduler, a "server" that saves after
600 ms or refuses). First user: sf/projects plan view.

| Config | What |
|---|---|
| `tasks` | a `GO.data.JmapStore` (not loaded by the gantt; reprojected on `load`, `loadMore`, `recordChange`) or an array |
| `taskFields` | `{id, parentId, sortOrder, name, start, finish, percentDone, isMilestone, manual}`: a field name or `record => value`; defaults are those names. `start`/`finish` are instants, `finish` the exclusive end. A record without a valid start is left out with its descendants; a missing parent makes a root task; a `parentId` cycle is left out |
| `dependencies` | `record => [{fromId, toId, type, lag}]` (`type` FS/SS/FF/SF, else FS; `lag` in minutes); links whose ends are not rows are dropped, one per pair |
| `taskColumns` | neo task columns; the first `type: 'tree'`. `column` and `tree` escape (GO.grid.Column, GO.grid.TreeColumn) |
| `scheduler` | `{preview(records, change) => {id: {start, finish}}, analyse(records) => {critical, deadlineMissed}}` (Sets or arrays of ids). `preview()` runs on each new snapped position **while dragging** and on the drop (`change` = `{id, start, finish}`); the returned tasks are drawn there. `analyse()` runs on each projection. Either may be absent |
| `lagLabel` | `lag => '-2 d'`: the text at a link with a lag (signed minutes, never called for 0; escaped); null: neo's minutes ("-960m"). Set a new function when what it counts with changes (the working minutes of a day): the labels are drawn again |
| `nonWorking` | `{days: [0, 6], dates: ['2027-01-01'], workingDates: ['2027-01-09']}` (Sunday 0, dates in the axis zone): the shading. `workingDates` are not shaded although their weekday or `dates` says non-working (a worked Saturday); a caller's own axis instance must be a `GO.scheduler.TimeAxis` for them. null: neo's weekend |
| `canEditTask(record)` | false: no drag cursor, resize handles or link terminal on the bar, no pointer drag, keyboard or code move, no link from or to it |
| `readOnly` | all of that for every task; `taskOpen` and `taskSelect` still fire. Off again restores the caller's `barDraggable` / `resizableBars` |
| `showCritical`, `deadlines(record)`, `projectDeadline` | red critical bars; a task's deadline tick in its row; a dashed project deadline line in every row. A missed deadline (`analyse().deadlineMissed`) underlines the bar |
| `zoom` | `day` (day ticks, hour snap), `week` (week ticks, day snap), `month` (month ticks, day snap); `Gantt.zoomPresets` |
| `timeAxis` | without `start`+`end` the axis grows to the tasks (a week before, two after) and to at least 2560 px at the current zoom, never shrinking (a push does not move the view); with both the range is the caller's. A `GO.scheduler.TimeAxis` in `timeZone` (or the user's) |

Events: `taskMove {record, start, finish, proposal}`, `taskResize {record, start, finish, edge, proposal}`, `linkCreate {fromId, toId, from,
to}`, `linkRemove {fromId, toId, from, to, type, lag}` (Delete on a selected link), `taskOpen {record}` (double click,
Enter), `taskSelect {record|null}` (row selection). `record`/`from`/`to` are source records, ids the mapped
`taskFields.id`. A title-only edit fires nothing. **The gantt never writes its source**: the caller sends JMAP, the push changes the source, and that ends the
preview. A request that fails without changing the source: call `gantt.clearPreview(proposal)` with the event's
`proposal`; it clears only while the preview still shows that proposal, so a refused earlier save leaves the preview of
a later drag or a later pending save. `clearPreview()` without an id clears whatever is drawn.

Task keys: neo's stores key a row by `Gantt.taskKey(sourceId)`: the id as a string, `'root'` (neo's synthetic tree root)
and ids starting with `~` escaped with a leading `~` (`Gantt.taskIdOf()` reverses it). `getSourceRecord()`,
`selectRow()` and `drawnSpans` take keys; events carry source records and mapped ids. Link ids are
`JSON.stringify([fromKey, toKey])`, so no two pairs share one.

Gestures belong to their source: `sourceGeneration` grows when `tasks` is replaced or its store fires `load` (another
plan may reuse task ids), which cancels a drag, resize or link gesture in progress and a link endpoint armed with the
L key, and a drop whose gesture started before proposes nothing. A drag's own cleanup calls `clearDragPreview()`, which
leaves a preview that shows a proposal sent meanwhile (a keyboard move). `readOnly` cancels the gesture before neo's drag zone goes (its teardown skips the GO drag end,
which clears the preview). neo's gantt drag zone awaits the main thread before it has a snapshot and ignores a release
meanwhile: `GO.gantt.DragZone` remembers that release (or Escape) and ends the gesture with its proxy once the start is
back, without a preview; a start that settles after a newer gesture began leaves that gesture alone, and one whose
zone was destroyed meanwhile only removes its proxy and the chart's `neo-is-dragging`. neo's structural writers (`addTask`, `deleteTask`, `indentTask`, `outdentTask`,
`convertTaskToMilestone`) return `{status: 'refused', reason: 'projection'}` and `canIndentTask()` etc. false.

How it sits on neo (the spike, 2026-12-18; line numbers neo 14.2.0, `N` = `node_modules/neo.mjs`):

- Every date edit (drag, resize, Ctrl + ArrowLeft/Right, code) goes `moveTask` → `isServiceTask` → `consultScheduleService`
  (`N/src/gantt/Container.mjs` 1320, 1251, 963) when `schedule` has `moveTask`. The wrapper sets `schedule = {moveTask,
  linkTasks}` and overrides `consultScheduleService()`: the edit-lock check, the hold, the event, `{status: 'pending'}`.
  `commitTimelineEdit()` then returns false and nothing is written. A resize proposal carries only the changed date key.
- Drawn links (drag terminal or the L key) reach `schedule.linkTasks(edge)` → `proposeLink()` → `linkCreate`. neo draws
  FS/0 only; the pointer checks `DependencyStore.getFinishToStartRefusal` (self, duplicate, cycle) but the L key does not,
  so `proposeLink()` runs it for both. Type and lag are the caller's dialog. `dependencyCreation` is the wrapper's
  function (both ends editable). Without `schedule.unlinkTasks` neo's Delete on a selected link removes it from the
  store, and a later projection with the same links would not bring it back: `proposeUnlink()` fires `linkRemove` instead.
- **Live preview**: neo computes no successors during a drag. The hook is `chart.drawnSpans` (Map task key →
  `[startMs, endMs]`, read by the gantt Column's `getDrawnSpan()` and the DependencyLayer); mutate it, never replace it,
  and repaint as `CascadeMotion.paint()` does (`dependencyLayer.project()` + `view.onStoreRowsChange({fields, keys})`).
  `GO.gantt.DragZone.dragMove()` passes neo's snapped `pendingDrop` to `previewDrag()`; the same span runs
  `preview()` once. The drop keeps the drawn spans ("pending" alone would put the bar back) until `syncTasks()`
  or `clearPreview()`.
- Escape: neo's `onDragCancel` → `dragEnd({cancelled: true})`, no edit; the GO zone clears the preview.
- Per-task lock: `getBarDragContext()` (null refuses move, resize and link drags), `consultScheduleService()` (keyboard,
  code), `canLinkTasks()` via `dependencyCreation`, `GO.gantt.Column.buildBarVdom()` drops `neo-draggable`, the handles
  and the terminal.
- Double click / Enter: `openEventEditor()` fires `taskOpen` and returns null; `editable` stays true (neo checks it before).
- Off: `taskContextMenu` (neo's add/delete/indent write the store), `cellEditing`, `headerMenu`, `addColumnControl`,
  `barTooltip`, and `animateCascade` (forced: its `CascadeMotion.end()`, also run on zoom, clears all of `drawnSpans`). `useWorkingTime` stays off (it rewrites every task); the caller's scheduler owns working time.
- Projection: neo's `TaskStore` (a TreeStore) gets the rows in tree order on the first load, later record by record:
  `insertNode(row, {parentId, afterId|index: 0})` and `moveNode({nodeOrKey, targetParentId, options})` placed after the
  previous wanted sibling, then `remove` (deepest first; inserts and moves go first, so a child leaving a removed parent
  keeps its row), then one `updateRows()` of changed values. Every projection re-renders the mounted rows (a lock,
  deadline or critical change has no row value). Rows keep their expansion and the view its scroll
  (browser-checked). The wanted children of each parent are read once per projection and kept in step with the moves
  (a push on a plan of thousands of roots stays linear). `insertNode()` costs about a pass over the store each, so more
  than `Gantt.maxRowInserts` (20) new rows next to kept ones replace the rows at once (expansion reset). New TaskStore nodes default to `collapsed: true`: rows set false. The store keeps `isLeaf`.
  Links are rebuilt only when their signature changed.
- Markers live in the row track (`GO.gantt.Column.cellRenderer()`, `getRowMarkers()`): neo's bars clip their content
  (`overflow: hidden`). Critical and missed-deadline classes come from the wrapper's `barRenderer`.

- Shading is by whole day: `GO.scheduler.TimeAxis.workingDates` takes days out of neo's `isNonWorkingDate()`, which
  `getNonWorkingRanges()` (rows and header) asks per day. neo observes `nonWorkingDays` / `nonWorkingDates` only, so the
  gantt repaints rows and header itself when `nonWorking` changes.
- Not built: shading of the hours outside working time. neo's `hour` zoom preset is inherited, but the
  axis only knows whole days. It needs the calendar's intervals per weekday and exception date in `nonWorking`, and
  a `getNonWorkingRanges()` of `GO.scheduler.TimeAxis` that cuts each day into them in the axis zone (DST nights) with a
  key per range (neo builds the DOM ids of the bands from the key, today the day), used at that zoom only.

Theme: `resources/scss/go/gantt/Container.scss` maps `--neo-gantt-*` to GO tokens (links `--fg-secondary-text`, summaries
`--fg-text` mix, milestones `--hue-orange`); `--neo-timeline-*` come from `go/timeline/Column.scss`. Critical, late and
deadline styles: `src/apps/go/gantt/Gantt.scss`; the marker box: `src/apps/go/gantt/Column.scss`. Dark mode checked.

Tests: `tests/gantt.test.mjs` (projection, links, in-place updates, insert/move/remove, lock, readOnly, events, drag
preview and cancel, analysis, markers, refused structural writers, proposal ids, gestures across a source load, read-only
and a late start, reserved and ambiguous ids, lag label, worked dates); `e2e/ganttLabelsShading.spec.mjs` (lag label and
shading on the demo, light and dark). Browser (demo, 2026-12-18): drag preview moves the successors before the drop,
the "server" save replaces it, a refusal puts the bars back, Escape fires nothing, a locked bar does not move, a push
keeps a collapsed row and the horizontal scroll, dark mode, month zoom fills the width. Synthetic `left_click_drag` does
not start neo's drag (it needs a pause after `pointerdown`); a stepped PointerEvent sequence does.

## Time zones other than the user's (2026-11-28)

The UI works with wall-time Dates of the user's GO zone (`DateUtil.mjs`, top comment). For a record that lives in
another zone (a vessel, a port call) the helpers take an optional IANA zone; null or an unknown name (console
warning) is the user's zone:

- `DateUtil`: `toUserTime(instant, timeZone)`, `fromUserTime(wall, timeZone)`, `toIsoLocal(wall, timeZone)` (the
  zone's offset at that instant, DST-correct via `tzOffset()`), `toIsoAt(instant, timeZone)`, `resolveTimeZone(name)`
  checks a name. A wall-time Date cannot tell the two occurrences of a repeated DST hour apart (it maps to the first;
  a skipped hour moves forward), so code that has the instant formats it with `toIsoAt()`: DateTimeField does, and an
  untouched value in the repeated hour stays as it is.
- `GO.form.DateTimeField` `timeZone`: the inputs show and edit the wall time there, the value is ISO 8601 with
  that zone's offset (`2026-06-15T16:00:00+08:00`). An untouched value round-trips unchanged (no `userChange`).
  Setting another zone on a filled field keeps the instant and re-shows it (classic diary `setTimezone()`); a value
  without an offset (`withTimeZone: false`) keeps its wall time. `getValueAsDate()` and min/max compare in the
  field's zone.
- `Format.formatDateTime(value, timeZone)`, `formatUserDateTime(value, timeZone)`: the classic
  `go.modules.amd.diary.helpers.formatDateTime(value, vesselTimeZone)`, for grid columns and detail cards.
- `GO.scheduler.Scheduler` `timeZone` (see its table); its now line follows it.
- The browser's own DST gap and fold (2026-11-29): a local Date cannot hold 02:30 on the spring-forward night of
  the browser's zone, so a wall-time Date of another zone collapses there (UTC 02:30 and 03:30 both become 03:30 in
  an Amsterdam browser). Code that keeps a value works on text instead: DateTimeField takes its time input from the
  value text and composes through `wallTextToIso(text, timeZone)`, min/max compare the instants, `toIsoAt()` and
  `Format.formatDateTime()` / `formatUserDateTime()` read the wall time from UTC fields. Still on local Dates (API):
  `toUserTime()`, `getValueAsDate()`, `formatDate()` of a Date, and the Scheduler's public dates (`timeAxis`
  start/end/now, `slotClick`, `rangeChange`): a slot click in the browser's lost hour gives the hour after. The
  Scheduler's bars and bands are exact: its axis runs on instants (see "GO.scheduler.Scheduler"). Tests: `tests/timeZone.test.mjs` sets
  `process.env.TZ` at runtime (Node applies it to Date).

## Deferred cards: GO.tab.DeferredCard (2026-12-21)

A card that imports, creates and prepares its panel only when it first shows (`src/tab/DeferredCard.mjs`):
`{module: DeferredCard, header, load: () => import(...), prepare: async panel => ...}`. The card is an empty
vbox container until `materialise()` (once; a failed import may be retried, the card masks itself "Loading...").
`GO.tab.SettingsCards` materialises the card it activates (`materialiseCard(index)`, a failure fires `cardError`).

- Why not neo's own lazy card (`module: () => import(...)`): it replaces the card by the loaded class, so there is
  no wrapper (`.go-settings-card` CSS), no config known only after the import (lookups) and no step after creation
  (the dialog's `load()`).
- Users: System settings (all cards; `ModuleRegistry.getSettingsPanels()` names the modules' cards without importing
  them). My account does not use it: its cards are parts of one User form, which loads its values into the fields
  that exist when it loads; a card created later would miss them.
- E2E: a card's panel exists before its load ends; `openCard()` (settingsHelpers) waits for the loaded panel, and
  `domQuiet(page, id)` waits for a settled DOM before typing right after a load (else the load's value overwrites it).
- Open time on go-cards :8030 as admin (open call to Save enabled, 5 warm runs): 14.2-17.7 s before, 0.66-0.94 s after.

## neo user settings (2026-11-27)

Per-user settings of the neo client go in an own `neo_<module>_user_settings` table, never in an upstream table
(`tasks_user_settings`, `core_user`, `go_state`): see `docs/neo-upstream-sync.md`. First one: `neoTasksSettings`.

1. Table in `www/go/core/webclient/neo/install/updates.php`: `userId INT(11) NOT NULL` primary key with a foreign
   key to `core_user (id) ON DELETE CASCADE`, settings columns nullable or with a default.
2. Property class in `www/go/core/webclient/neo/model/` (example `TasksUserSettings`: public `$userId`, the
   settings, `defineMapping()` with `addTable()`).
3. One line in `Schema::USER_PROPERTIES`: `'neo<Module>Settings' => [Class::class, 'neo_..._user_settings']`.
   `Schema::onUserMapping()` adds it with `Schema::addProperty()`: `Relation::one($cls, true)` (auto create) keyed
   `id => userId`, only when the table exists.

This list is for core neo only. A module declares its own properties, see the next section.

A user without a row reads the defaults; the row is inserted when User/set changes the property
(`{"neoTasksSettings": {"boardGroupBy": "progress"}}`). Planned next: `neo_notes_user_settings`,
`neo_addressbook_user_settings`, `neo_calendar_preferences`.

## neo tables of modules (2026-11-27)

A module that needs neo-only data (sf/tours: which client a tour is for) keeps it in its own `neo_*` tables, never
in its upstream tables, so the module still runs on GroupOffice 26.x without neo.

1. **Updates** in the module's `views/neo/install/updates.php`, same format as core neo's
   (`$updates['YYYYMMDDHHMM'][] = "SQL"` or a closure). Table names `neo_<package>_<module>_*`. Never edit a
   committed entry; make each safe to rerun (`IF NOT EXISTS`). A foreign key to the module's own table is fine
   (`ON DELETE CASCADE`); never ALTER an upstream table.
2. **When they run:** `Schema::migrate()` (upgrade, every neo page render, `php cli.php core/Neo/migrate`) runs core
   neo first, then every installed, enabled, available and allowed (`allowed_modules`) module that has the file, each counted in its own
   `neo_schema` row (`module = 'package/name'`). A module installed later gets its updates on the next run.
3. **Property on the module's entity:** a `Property` class over the table (like `TasksUserSettings`, the module's own
   namespace) and a mapping listener registered in the module's `defineListeners()`, guarded so it stays inert on
   26.x where neo core is missing:

   ```php
   public function defineListeners() {
       parent::defineListeners();
       if (class_exists(\go\core\webclient\neo\Schema::class)) {
           Tour::on(Property::EVENT_MAPPING, static::class, 'onNeoTourMapping');
       }
   }

   public static function onNeoTourMapping(Mapping $mapping): void {
       \go\core\webclient\neo\Schema::addProperty($mapping, 'neoClient', TourClient::class,
           'neo_sf_tours_tour_client', ['id' => 'tourId']);
   }
   ```

   `addProperty()` adds `Relation::one($cls, true)` (auto create) only while the table exists, so the entity works
   before the migration. Listeners are cached: after adding one, clear the cache (`go()->clearCache()` or
   System settings → Tools).
4. **Uninstall:** `php cli.php core/Neo/uninstall` drops every `neo_*` table, modules included, and `neo_schema`.
   Uninstalling only the module through GroupOffice leaves its `neo_*` tables and `neo_schema` row behind (its
   `uninstall.sql` runs with foreign key checks off). Not handled yet: a reinstall then keeps the old rows.
5. **Tests:** `tests/go/core/webclient/neo/SchemaTest.php` (`Schema::migrateFiles()` with a temporary updates file).

## Form extensions: fields of another module in a FormWindow (2026-11-27)

ExtJS modules extended another module's dialog with `Ext.override(go.form.Dialog)` (amd/formbuilder renders
`entity.formBuilder.formStructure` into the crew voyage dialog). In neo a module registers `onFormWindow` in
`ModuleRegistry.register()`; `src/form/Dialog.mjs` calls it for every new window and keeps what it returns
on `form.extensions` (`src/form/formExtensions.mjs`, test `tests/formExtensions.test.mjs`):

```js
onFormWindow: win => win.entityName !== 'Voyage' ? null : {
    load: async data => {},             // add fields/cards for data (win.addCard(), win.generalTab.add())
    save: async ({data, isNew}) => {}   // change what is sent, e.g. delete data.formBuilder?.formStructure
}
```

- `load(data)` is awaited in `EntityPanel.applyData()` before the values are set: on `create()` (data = the
  initial values), `load()` and after every save (data = the saved entity). Fields it adds get their values and
  are part of the unmodified state (`originalValues`), so they count for `isModified()`/`getModified()`. It runs
  again after a save: rebuild only when the structure changed. A failing `load()` is logged, the form still loads.
- `save(event)` is awaited before `beforesave`; `event.data` is mutable. A new entity sends all values (fields +
  values without a field), an existing one only `getModified()` (nested by field name: `formBuilder.answer` →
  `{formBuilder: {answer}}`). On create the field values replace a nested initial value shallowly
  (`{...entityData, ...fieldValues}`): parts of `formBuilder` without a field are dropped. If the property must go
  whole, `save()` fills it in. A throwing `save()` stops the save and shows its message (`saveerror`).
- A dialog with a fixed `properties` list (e.g. `NoteDialog`) does not fetch the extension's property: append it
  in `onFormWindow` (`win.form.properties = [...win.form.properties, 'formBuilder']` when the list is set), the
  first fetch runs later.
- Add cards with an imported class (`module: Container`), not a lazy `() => import()`: a card that is still
  loading has no fields for `reset()` and the baseline, and they would show defaults as user changes.
- `save()` runs only in `EntityPanel.submit()`. A window that saves itself (calendar `EventDialog.saveItem()`)
  calls `load()` but never `save()`.
- Return `null` for windows the module does not extend; per-window state lives in the closure. A throwing
  `onFormWindow` is logged and skipped. Only modules the user has access to are asked (`getConfigs()`).

## Entity filters of another module (2026-12-15)

ExtJS modules pushed filter definitions into another module's entity (`go.Modules.getConfig('community',
'addressbook').entities[].filters.push(...)`, sf/invoices Customer / Vendor / Fuel station on Contact), so its filter
panel offered them. In neo a module registers `entityFilters: {Contact: () => [definitions]}` (sync or async, called
when needed, so `t()` works). `moduleFilters(entity)` in `src/filter/filterTypes.mjs` collects them from the modules
the user has access to (`getConfigs()`); a throwing module is logged and adds nothing. `extraFilters(entity)` (module
filters, then custom field filters) feeds `GO.filter.FilterPanel.getDefinitions()` (input fields),
`FilterDialog.loadConditions()` (conditions) and `searchFilter()` (the toolbar's `name: value` search), so every
FilterPanel / search with an `entity` gets them; a name the host or an earlier module already defines wins, and
failing custom fields still leave the module filters. The server must define the
filter itself (`defineFilters()` / a Filters listener). Classic's `boolean` filter type has no neo editor: use a
`select` with Yes / No options (`true` / `false`). Test: `tests/entityFilters.test.mjs`.

## FormWindow cards and row arrays (2026-11-28)

- Tabs of cards: `win.setCardDisabled(card, true)` turns the tab of a card off (e.g. child grids until the
  entity is saved: `win.setCardDisabled(card, !win.form.currentId)`), `win.setCardHidden(card, true)` hides
  it. `card` is what `addCard()` returned or its reference. When the card was active, the first visible, enabled card takes over.
- The Permissions card (a plain `addCard()` card with a `GO.permissions.SharePanel` as its own item,
  `Dialog.isPermissionsCard()`) stays last, as classic `movePermissionsPanelToEnd()`: `addCard()` after it (custom
  field cards, a module's `onFormWindow` cards) inserts before it, and an open Permissions card stays open. A panel
  class of its own that holds a SharePanel (My Account's "Visible to") is not moved (2026-12-03).
- Loading, creating and Apply set only the named fields (`EntityPanel.applyData()` → `resetNamedFields()`, classic
  `BasicForm.setValues()`): an unnamed field, such as the search box of a list in a card, keeps its text; neo's
  `reset()` would empty it. `reset()` itself keeps the neo contract (fills and clears every field)
  (2026-12-03, `tests/formWindowCards.test.mjs`).
- `EntityPanel.isSameValue()` compares an array value row by row and a row only on the keys the field
  gives (`getSubmitValue()`), ids as strings: a stored row with keys without a field (`memberId`,
  `latitude`) or a row combo that turned `1` into `"1"` after resolving its record is not a change. Maps
  (`acl`) are still compared both ways. A module needs no `setOriginalValue()` workaround for row arrays.
- A field whose value needs other comparison rules implements `isSameValue(value, original)` (a method, or a
  function in the field config). `EntityPanel.getModified()` uses it through `EntityPanel.isSameFieldValue()`, so the
  update patch and the discard question (`isModified()`) agree; other fields keep `EntityPanel.isSameValue()`. Example:
  a FormGroup of logins where `password: null` removes a stored secret, which the default takes as "not set"
  (2026-12-07, `tests/formFields.test.mjs`).
- `Chips` `recordDetails` is optional (before 2026-11-28 a field without it never opened its menu).

## JmapStore filter sources: setFilter(source, filter) (2026-12-16)

- `store.setFilter(filter)` merges keys into `jmapFilter` (undefined and '' remove one): two sources of the same key
  overwrite each other. `store.setFilter('search', filter)` keeps one filter per source (`sourceFilters`), like
  classic FilterTrait `setFilter(cmpId, filter)`; `getJmapFilter()` ANDs each source as its own group with
  `jmapFilter`. null, undefined or an empty filter drops the source. A source may be an operator group itself.
- The `text` of every ANDed source is still merged into one condition (GO's w0, w1 aliases); `scopeKeys` are
  looked up in the sources too (and in the conditions of a source that is an AND group).
- Notes, tasks and addressbook put the toolbar search in `'search'` and the custom filters in `'savedFilter'`;
  west filters stay in `jmapFilter`. Tests: `tests/jmapStoreSourceFilter.test.mjs`.

## Entity/set sends ifInState (2026-12-17)

`jmap/Client.mjs` adds `ifInState` to every `<Entity>/set` it sends, as GO 26's `JmapDataSource` (ExtJS
`go.data.EntityStore.set()` has it commented out), so the server (`EntityController::defaultSet()`) refuses a set
made from data older than the type's state with `stateMismatch`.

- The state sent is `#setStates`, not the push baseline `#states`: it also moves on the client's own sets (a
  set's `newState` when its `oldState` is the known one), so a second save before the push does not conflict,
  while the lists still follow the own change (`#followOwnSet()`, see "Own sets reload without the push" below). States an own set moved past are
  remembered (`#passedStates`, the last 50): a push or `checkState()` that answers late with one does not move it back.
- Every `<Entity>/get` answer gives the sent state (`#afterGet()`, as 26's data source state follows its reads),
  unless an own set moved past it; before 2026-12-17 only the first fetch did, and a later ACL change (the ACL part
  of the state) left a state no read returned, which refused a new group (runtime diff C2, c31). A push does not set
  it: the lists reloading on its `stateChange` read the new state. Only a type with no state yet takes the push's.
  The state a
  push carries can differ from the one of a JMAP request: GO core's `PushDispatcher::checkChanges()` clears only
  the entity type's cache, so for an ACL entity (`AclEntity::getState()`, `<modSeq>:<userModSeq>:<ACL modSeq>`)
  the SSE process keeps an old ACL part after a change that made an ACL (a new note book), and a save with that
  state was refused although nobody else changed anything (notesGridBooks, notesEncryption, notesPhone e2e).
- Only for types in `client.watch()`: push (and `checkState()`) keeps their state current; for a type nobody
  watches the known state is the first fetch, which another user's change would make refuse every set.
- A later set of the same type in one batched request, after a set that carried a state, gets `'#ifInState': {resultOf: <previous set>, path:
  '/newState'}` (`Router::resolveResultReferences()`): it starts from the state the one before left, and fails
  (`invalidResultReference`, shown as the conflict when that one was a conflict) when that one failed. A caller's
  own `ifInState` or `#ifInState` is kept (`client.set()` passes them on). A set without a known state (a type not
  watched or not fetched yet) is sent without one and starts no chain.
- On `stateMismatch` of a set whose state the client added, `#retry()` reads `<Entity>/changes` since the sent
  state, which fires `stateChange` (the lists reload; a `JmapStore` with unsaved edits waits). When none of the
  set's records (`update` keys, `destroy` ids; a create has none) are among the changed ones and the changes are
  complete (`hasMoreChanges` false; an incomplete page's state is a cursor and is not taken), the sets of the type
  of that chain (a set that carried the state and the sets of the request chained on it; two chains of a type in one
  request, e.g. a resend and a new set, are checked each from its own state) are sent again, the first with exactly
  the state the changes were read to, the others chained on it, up to `MAX_RETRIES` (3) times: a busy type such as `Comment` (other users, the garbage collector
  removing the comments of deleted items) can move again between the `/changes` read and the resend, and with one
  resend only a comment delete or edit then failed with the conflict message (2026-12-18, the comments spec flaked
  about 1 run in 3 without a push):
  a change of another record within the push latency (1-20 s) is no conflict (runtime diff C1, c10), and a create
  shows its real error (`notCreated`, c31). Not sent again: a set chained on one with the caller's own state, a
  call with extra headers, a set naming an id of its request (`#…`, a creation id would not resolve in a new one).
  Otherwise, when refused after the last resend, a caller's own `ifInState`, or when
  `/changes` fails (then `checkState()`), the call rejects with "Someone else changed this data meanwhile, so your
  change was not saved..." (a form shows it and keeps the user's input). GOUI's `JmapDataSource` retries always,
  which overwrites a change of the same record.
- A restore of the same user's session (another tab, shared worker) keeps `#states` and `#setStates`; a user change
  clears them.
- Limits: the sent state follows every read of the type, so a stale form of record A saved after a read of record B
  (which already saw someone else's change to A) passes; and a get answering late with an older state moves it
  back, which can make the retry find a change. An open dialog warning about its own entity's change covers the
  first. A change that reached the client by push before the save (lists reloaded, an open dialog still
  stale) is not detected. Two sets of one type in separate requests in flight at once (no batch) send the same
  state: the second is refused, then sent again when the first changed other records.
- Tests `tests/clientIfInState.test.mjs`.

## Own sets reload without the push (2026-12-19)

After every successful `<Entity>/set` the client moves its push baseline (`#states`) to the set's `newState` and fires
`stateChange` as the push of that change would (`Client.#followOwnSet()`, after `change`; GOUI `DataSourceStore`
reloads on its data source's `change` the same way). Before, an own create, destroy or a change no store could patch
reached the lists only by the push; with the push connection down (go-cards: 24 Apache workers shared by all
cards, each SSE and RTM connection holds one) lists kept a deleted row or missed a new one for a minute or more
(sf card S05: epo, czechdatabox, drivelog, esg, investing, attendance). A store that patched the change is at
`newState` already and reloads nothing; the later push of that state brings no change. The sent state (`#setStates`)
moves as with a push, by `#afterSet()` only; a type with no known state takes the set's `oldState` first, so a
first load in the same request learns of the set. Lists of other watched types (relations) reload as on a push.
A push or check that answers late with a state an own set moved past (`#passedStates`) is ignored, so two quick
saves do not fire their states twice. Limit (as before): on a type's very first fetch, a parallel request's
`Entity/get` can take the baseline before the set's answer, and neither it nor its push fires. The event carries the set's `origin` (`{changed, states, origin}`). GO.form.Dialog with `loadExternalChanges` takes a
change whose origin is the dialog or a component inside it (a field that saves at once, the calendar's publish switch)
without asking "modified by someone else": the fetched entity becomes `form.serverJson`, the user's edits stay; a
deferred check stays inner only when every change it covers was (`externalPendingInner`). Limits: a foreign edit
fetched by the same check is taken silently (the form sends modified fields only, so it is not overwritten); a push
that arrives before the set's own answer carries no origin and asks, as before. A set refused per record
(`oldState === newState`) moves past no state. `client.fire()` runs each listener in a try/catch: one throwing must not keep the others from a `stateChange` that
is not sent twice. Listen to `stateChange` only; the per-component `change` workarounds (GO.tree.TreePanel
`reloadOnChanges`, GO.Badges, calendar CalendarAdapter, ListView and data.mjs) are gone, they reloaded twice. A change
the server makes itself (a server-side parse, a cron) still needs the push: a set on such stale data is refused with
"Someone else changed this data meanwhile" (pohoda), and `#retry()` then reloads the lists. Test:
`tests/jmapStoreOwnChange.test.mjs`, `e2e/jmapStoreOwnChange.spec.mjs` (push stopped by `stopPush()`).

## JmapStore: own changes patch, hidden lists wait (2026-12-17)

Before, every `stateChange` of a watched type reloaded the page (`Entity/query` + `Entity/get` of every row), also
for the store's own save and for lists nobody saw. Ported from GOUI `DataSourceStore` (`onDSChange()`,
`isOwnChange()`, `isOnlyPatched()`, `applyPatches()`, `watchForVisibility()`; goui 11c35b8, 27c988d), which neo's
first port missed because it took the ExtJS wrapper as source.

- **Client `change` event.** After every successful `<Entity>/set` the client fires `change` with
  `{entity, changes: {created, updated, destroyed, oldState, newState}, origin, patches, serverUpdated}` (GOUI
  `AbstractDataSource` `change`). `patches`: per sent id the sent properties with the server's `updated` diff over
  them; `serverUpdated`: the server's part alone; `sent`: the sent `update` object itself. `origin` comes from
  `client.call(method, args, {origin})` or `client.set(entity, args, origin)`. `queryGet()` also returns the
  `Entity/get` state, or undefined when the query's `queryState` differs (another request committed between the two:
  the ids may be older than the state). Limit: on the type's first fetch the client's push baseline (`#baseState()`)
  still takes the get's state then, so the push of that change can be missed; the next change or a pull to refresh
  repairs it.
- **Own update.** `JmapStore.loadedState` is the state of the load's `Entity/get`. A `change` of the store's entity
  patches the records in place (`record.set()`, not tracked as an edit) and takes `newState` when, as in GOUI: the
  store is loaded and not loading, `origin` is set, `oldState === loadedState`, nothing was created or destroyed,
  every updated id has a patch (an entity the server updated besides the sent ones fails this), and the origin is
  the store or holds every component bound to it (`Neo.manager.Component.hasParent()`). Extra to GOUI (GOUI leaves
  these to whoever passes the origin): no patch with `toRecords`; nor when, for any updated id (loaded or not: a row
  may come in), a changed field is a key of `getJmapFilter()` or a sort property (`getJmapSort()`, also through
  `serverSortProperties`; a dotted sort compares its top level part), a filter key or sort property is no field of
  the records (a text search, `hasEmailAddresses`, a sort by a related `category`: they may depend on any field) or
  no sort is set (the server's default order), since the list's membership or order may change (`affectsQuery()`);
  nor when a patch key is a JSON pointer (`a/b`) or the id of a relation the store resolves (the record shows the
  related entity, sent or not); nor when the server answered `updated[id]: null` (no diff, or the user can no longer
  read it after a move: GO does not tell them apart); nor while the store shows rows of another query than its
  current one (`showsCurrentQuery()`, a failed reload), which also keeps a push of a known state from being skipped. The store's own `save()` (told by
  `sent === lastSent`, not by the origin alone, which a dialog may pass too) applies only `serverUpdated`: its records
  show the sent values; when a load replaced the records while it ran (`dropCount`) it patches nothing. A field edited
  again while the save ran keeps the newer value (it is in `changes`, the next save sends it). Anything else reloads
  right after the set (see "Own sets reload without the push" below), as on a push.
- **Push of a known state.** A `stateChange` whose only watched type is the store's entity and whose state is
  `loadedState`, or one a patched own change moved past (`passedStates`, reset by a load), reloads nothing: the push
  of the own save (patched, or reloaded by the module after it as the address book does after its dialog), or a
  late push from before it (the last 50, as the client's `#passedStates`). A push without states (reconnect) still
  reloads.
- **Who passes an origin.** `save()` (trackChanges: editing grids, `GO.grid.CheckColumn`) passes the store.
  `GO.form.Dialog` / `GO.form.EntityPanel` have an `origin` config, unset by default: set it to a store only when
  the dialog cannot change which records that store lists or their order (GOUI's rule; GOUI itself passes one only
  in `CalendarList`). The contact dialog does not set it: it changes the address book and the sorted name.
- **Hidden.** On a push while the store has bound components (`Neo.manager.Component` items with `store === this`)
  and none shows (`JmapStore.shows()`: it and its parents mounted, not hidden and not an inactive card, since the
  shell's module tabs and several dialogs keep inactive cards in the DOM with `neo-inactive-item`), the store is
  marked `dirty` and observes `mounted`, `hidden` and `wrapperCls` of those components and their parents; the first
  time one shows it reloads once (`pushReload()`, so unsaved edits still wait). A load cancels the wait. A store
  without bound components reloads as before. An empty store never postpones (2026-12-19): a component hidden while
  the store has no rows (a detail card that shows only with rows, the amd links visit history, suppliers documents)
  would never show, so the reload that shows it never came; links and suppliers had set `reloadWhenHidden` for it.
  Empty means no rows at all (`allItems`: rows a local filter hides count; a `toRecords` store counts rows, not entities). A card that clears its store
  uses `emptyScope()`, not `clear()`: not loaded, so a push does not query the item shown before, and it drops a
  queued or postponed push of that item.
  `reloadWhenHidden: true` opts out (a count on a button that depends on a hidden list). `pushLoad` stays the last started push reload, so PhoneList's pull to refresh is unchanged.
  Limit: the observers cover the components bound when the push came; a list that binds the dirty store later and
  shows right away waits for one of those to show (none of GO's screens does this; bind-time tracking would fix it).
- Kept: `trackChanges` waiting (`pushPending`), `scopeKeys`, relations reloading, `loadMore()` (a page read at
  another state clears `loadedState`: no patch until the next load), the client's `ifInState` tracking.
- Tests: `tests/jmapStoreOwnChange.test.mjs` (both paths, state gap, foreign update, create/destroy, foreign origin,
  late old push, hidden and inactive card → one reload, opt-out, filter/sort/text guard, a field edited again during
  the save, a dialog origin); e2e `e2e/jmapStoreOwnChange.spec.mjs` (Notes, a book of its own: an own grid save of
  `content` reloads nothing within 12 s including its push, one of the sorted `name` reloads once; a push while
  Address book is shown marks the hidden Notes list dirty and loads nothing, returning reloads it once). Numbers
  own dialog update 84 → 43 Contacts read.

## GO.data.JsonStore: a store over a legacy controller (2026-11-29)

`src/data/JsonStore.mjs`, ExtJS `GO.data.JsonStore`: a neo Store that calls `client.legacy(url, params)`
and reads `results` / `total` (`root`, `totalProperty`). Use it for every list of a legacy controller
(`*/store`, `files/folder/list`) instead of a store of the module's own.

| Member | |
|---|---|
| `url`, `baseParams` | route and the parameters of every request; `setFilter(params)` merges (undefined, null, '' remove) and loads from the start |
| `pageSize` (50), `scrollLoad` (true) | `load()` fetches the first page, `loadMore()` the next (GO.grid.GridPanel calls it at the end of the scroll); `load({keepCount})` reloads what is loaded; on a JmapStore of the same query and page that is a refresh (`store.keepPosition` during the load event): `GO.grid.View` keeps the scroll position and gives the selected rows their new row ids (no `selectionChange`), any other load scrolls to the top (neo's grid.View does on every load); JsonStore never marks one (email reuses `keepCount` for new searches); tests `tests/gridKeepPosition.test.mjs`; `pageSize: 0` loads everything (`limit: 0`) |
| `sortMap`, `defaultSort` | header sort → `sort` / `dir`; `remoteSort: false` sorts on the client and sends `defaultSort` only |
| `meta`, event `meta` | the answer without its rows (permission_level, feedback, …), before `load` |
| `deleteRecords(keys, {deleteParam, params})` | `delete_keys` (JSON) with the reload, as `GO.grid.GridPanel.deleteSelected()`; `deleteSuccess: false` throws `deleteFeedback` |
| `canLoad()`, `toRecord(row, response)`, `getParams()` | override in a subclass (MessageStore: account and mailbox set; FolderStore: folder set); `toRecord` can be a config |

Beware: neo's own Store has a `url` config that builds an Xhr pipeline; `JsonStore.load()` never uses it.
A value set in the config of a ComboBox resolves only after `construct()` made its own store.

`GO.form.ComboBox` with `url` (instead of `entity`) queries a legacy controller through a JsonStore: the
typed text as `query`, `baseParams`, scroll paging; a preset id shows `remoteText` (used once; `setRemoteText()` after
a legacy form load's `remoteComboTexts` labels the current id) or, without it, its row of the first page.
A load that a newer one replaced resolves `null`, also when it failed (no `loadError`, no rejection). Tests:
`tests/jsonStore.test.mjs`.

## JmapComboBox "+": create the entity and select it (2026-11-28)

Classic `go.form.ComboBoxReset` `createDialog` (e.g. portcall `CrewChangeComboReset`):

    {module: JmapComboBox, name: 'crewChangeId', entity: 'AmdPortCallCrewChange',
     createDialog: () => import('./CrewChangeDialog.mjs'),   // or the class
     createValues: field => ({vesselId: vesselCombo.getSubmitValue()})}   // or an object

- The "+" trigger (`getTrigger('create')`) opens the FormWindow with `values`; on `save` the field takes
  `win.form.currentId` (the text comes from Entity/get) and queries the list again on the next open.
  Closing unsaved keeps the old value (classic reset the field).
- `mayCreate = false` hides the "+" (read-only hides it too). The combo does not know the create
  permission: the module sets `mayCreate` from the container (vessel, company) when that changes.

## JmapComboBox displayRenderer: text from several properties (2026-11-29)

Classic combos with a `tpl` / `renderer` (amd/flags `countryName (register), MID: mid`, dms folder
`parent / name`, portcall, crew crew change):

    {module: JmapComboBox, name: 'flagId', entity: 'AmdFlag', properties: ['id', 'countryName', 'register', 'mid'],
     displayRenderer: flag => `${flag.countryName} (${flag.register}), MID: ${flag.mid}`}

- `displayRenderer(entity)` returns plain text; the list (`GO.list.TextList`, which takes the same config)
  escapes it, the input shows it. It replaces `displayField` for the shown text only; typing still
  queries `filterName` (default the entity's "text" filter). Leave `typeAhead` off (default): neo's hint and blur
  selection complete from `displayField`, not from the rendered text. `GO.form.PrincipalList` uses it for
  the name next to the avatar.
- List every property it reads in `properties`: the query fetches them for the list, the list records keep
  them (model fields), and a preset id's Entity/get asks for them. Without `properties` the records hold
  `valueField` and `displayField` only.
- A preset id shows '' until Entity/get answers, the id when the entity is not found, and `remoteText`
  (with `url`) as it is: those values skip the renderer (`textValues`).
- Tests `tests/jmapComboDisplayRenderer.test.mjs`; Dev demo `#dev/form/Select` (NoteBook "name (#id)").

## JmapComboBox relations: related names in the list (2026-11-30)

Classic combos with `type: 'relation'` store fields (amd/formbuilder and amd/dms FolderCombo `parentFolder`)
show "parent / name". `relations` (as JmapStore `relations`, GO.Relations) goes to the store and to a
preset id's Entity/get:

    relations.register('AmdFormBuilderFolder', {parentFolder: {store: 'AmdFormBuilderFolder', fk: 'parentId'}});
    {module: JmapComboBox, entity: 'AmdFormBuilderFolder', properties: ['id', 'name', 'parentId'],
     relations: ['parentFolder'], listConfig: {displayRenderer: f => f.parentFolder ? `${f.parentFolder.name} / ${f.name}` : f.name}}

- The store model gets a field per relation (a path such as `customFields.user` keeps its top-level property),
  so the list records keep the related entity. With `properties`, list the fk too: GO.Relations reads it.
  A `{name, limit}` relation adds a `_meta` field too (`record._meta.users.total`), as on a preset id's entity.
- A preset id asks for its relations only while the field lives and keeps that value (`isCurrentResolve()`).
- `listConfig.displayRenderer` renders the list only; the input shows `displayField`. `displayRenderer`
  (both) can read the relation as well, since a preset id's entity gets it before it is shown.
- Not for `url` combos. Test `tests/jmapComboRelations.test.mjs`.

## JmapComboBox.setJmapFilter() during a load (2026-11-28)

Dependent combos (amd/diary: vessel → activity / code) call `setJmapFilter()` when the parent changes.
When loaded or while a query is still running it queries again with the new filter: `JmapStore.load()`
drops the older answer (`loadGeneration`), and a `doFilter()` whose load was replaced (`load()` returns
`null`, also by a push reload) opens no picker. The store counts as not loaded until the new answer, so an
open with the same text queries again instead of reusing the old filter's rows (also after the new query
failed); an open picker closes. `doFilter()` also queries again while its own query runs and after one
failed, instead of offering the rows of the previous text. Not covered: a push for the entity that arrives
while the new query runs is ignored (as for every first `JmapStore` load: the listener needs `isLoaded`).
Before, a parent of another vessel could be picked and saved. Tests `tests/jmapComboFilter.test.mjs`.

## FormWindow Apply button (2026-11-28)

- `applyButton: true` in a `GO.form.Dialog` subclass config puts Apply (reference `applyButton`) before Save,
  like the Apply of classic `go.form.Dialog`. Default off.
- Apply calls `win.apply()`: `submit()` with `closeOnSave` off for that save. `save` fires as usual; a new
  entity becomes `form.currentId`, so the next Apply or Save updates it (enable cards that need an id on `save`).
- While a save runs Save and Apply are both disabled; a second `apply()`/`submit()` returns `false`. A module
  that disables Save itself (read-only entity) calls `setSaveDisabled(true)`, so Apply goes grey too.
- A subclass that overrides `submit()` with its own steps before `super.submit()` (NoteDialog encryption) or
  closes itself (calendar EventDialog) must honour `closeOnSave` and its own second-call guard before it turns
  `applyButton` on.

## FormWindow titleField (2026-11-28)

- `titleField: 'name'` in a `GO.form.Dialog` subclass config shows "<title>: <value>" once a saved entity is loaded
  and follows the field while the user types (classic `go.form.Dialog` `titleField`). A new entity keeps the plain
  title until it is saved (Apply), an empty value shows the plain title. Text, not HTML.
- Default `null`, unlike classic (`'name'`): calendar Category/View/Calendar dialogs and the addressbook
  ContactDialog set their own titles, which a default would overwrite. Port the classic `titleField` by setting it.
- The plain title is `title` at the first update (`plainTitle`); a subclass that changes `title` itself should not
  also use `titleField`.

## FormWindow redirectOnSave and loadExternalChanges (2026-12-16)

- `redirectOnSave: true` routes to a created entity after its save (classic `go.form.Dialog` `redirectOnSave`),
  through `resolveRoute()`, only when a neo module shows the entity (ModuleRegistry `routes`; a `classic/…` route
  is skipped). Not after an update. Default `false`, unlike classic (`true`): classic turned it off per caller
  (detail AddButton, combo "+", MainLayout "+"), neo turns it on per caller instead: the module's own "new"
  (notes and addressbook `Main.openDialog()`, `TaskDialog` by config, off from linkWindow and TaskLinkCard).
- `loadExternalChanges` (default `true`, as classic): a push of the dialog's entity type gets the open entity
  (`form.properties`); when its JSON differs from the server's answer of the last load or save
  (`form.serverJson`, so the push of our own save does nothing; not `modifiedAt`, which has whole seconds) the
  debounced editors are flushed and an untouched form loads it again with `form.load(id)`. With changes of the user
  it asks first ("discard your changes and load the changes"). Always a full load, never a per-field merge: dialogs
  convert data in their `beforeload`/`load` hooks (NoteDialog encryption, TaskDialog alert rows, EventDialog end
  from duration), which a merge would skip. `form.load(id, entity)` takes the fetched entity (no second request
  in which typing would be lost). A declined revision asks no more; a push during a save, another check or while
  the form is filled is checked after it. calendar EventDialog turns it off: a reload would show the series
  instead of the opened occurrence.

## Settings card list: GO.tab.SettingsCards (2026-12-15)

`src/tab/SettingsCards.mjs`: the left card list of System settings, My account (`cardsConfig: {module:
SettingsCards}`) and a left-tab `LookupSettingsPanel`, cls `go-settings-cards` (`shared/_settings-cards.scss`).
On a phone (max-width 576px) one page at a time: the list full width; a tap (`onTabButtonClick()`) or
`showCardAt(index)` sets `cardShown` and shows the card with a back button (`chevron_left`, a persistent header
action) and the card's name in the tab bar; the dialog's Save/Cancel bar stays below both. Wider screens ignore
`cardShown`. `markInvalid(indexes)` puts an error dot after the names of invalid cards: System settings validates
every card on Save and marks each invalid one; GO.form.Dialog `focusFirstInvalid()` marks the card of the first
invalid field. Set `activeIndex` directly to switch a card without opening its page on a phone. Modules need
nothing: their cards are cards of these dialogs. Browser spec: `e2e/settingsCardsPhone.spec.mjs`.

## Module settings dialog with lookup lists (2026-11-28)

The classic amd `SettingsDialog` + `SettingsGridTrait` (one tab per Status / Type / Category / Unit grid,
each with its own small dialog) is four core classes in `src/systemsettings/`, moved from amd/crew:

- `LookupSettingsPanel` (2026-11-29): the tabs, one per definition in `lookups`; a `change` of one list
  reloads the others (they may show names from it), `load()` loads all. `tabBarPosition` `'top'`
  (default, a System settings card) or `'left'` (a `GO.tab.SettingsCards`, the System settings card list).
- `LookupSettingsDialog`: a `GO.Window` with a `LookupSettingsPanel` (left tabs) and only Close,
  because every lookup dialog saves right away. Config `lookups`.
- `LookupListPanel` (an `EntityListPanel` with `searchable: true`): the toolbar search button (tbsearch) through the filters (`searchFilters`,
  default `QUERY_FILTERS` of `ListToolbar`: plain text only; add e.g. `{name: 'name', type: 'string',
  multiple: true, title}` for `name: Work, Home` / `-name: Work`, parsed by `parseQuery()`; the entity
  must have those JMAP filters), combined with `jmapFilter`, late answers of an older search dropped, edit / delete shown by the record's `permissionLevel`
  (write / delete, so `properties` must hold it), `change {entity}` after a save or delete.
- `LookupDialog` (a `GO.form.Dialog`): the definition's `fields()`, no custom fields, `share: true`
  adds a Permissions tab (`SharePanel`, read-only below manage on an existing record).

A definition is the `LookupListPanel` config plus `itemId` and `tab`:
`entity`, `properties`, `columns`, `dialogTitle`, `fields: () => [...]`, `prepare: async list => rows`
(looked up names), `defaults` (values of a new record), `share`, `jmapSort` (default by name),
`searchFilters`. A tab
that needs more gives `panel: <LookupListPanel subclass>` with its own config, and the subclass can
return its own dialog from `createDialog(config)` (crew `RankListPanel` / `RankDialog`: drag and drop
order, more fields).

    const [{default: LookupSettingsDialog}, {lookups}] = await Promise.all([
        import('../../../../../../../views/neo/src/systemsettings/LookupSettingsDialog.mjs'),
        import('./lookups.mjs')
    ]);
    Neo.create(LookupSettingsDialog, {appName, windowId, title: t('Settings'), lookups: lookups()});

The module's System settings card shows the same tabs without a panel class of its own: register
`lookups` (async, returns the definitions) instead of `panel`; `ModuleRegistry.loadSettingsPanels()`
then gives a `LookupSettingsPanel` with them (also for `userSettings`: its `onLoad()` loads the lists).

    systemSettings: {
        title  : t('Ports'),
        iconCls: 'fa fa-city',
        lookups: () => import('./view/settingsLookups.mjs').then(m => m.lookups())
    }

- A long text column gets `cls: ['go-lookup-ellipsis']` so the row buttons stay in view.
- The helpers `lookupFilter(query, filters)`, `mayEditLookup()`, `mayDeleteLookup()` are exported by `LookupListPanel.mjs`.
- Example: amd/crew `views/neo/view/lookups.mjs` (11 tabs). Tests: `tests/lookupSettings.test.mjs`, dev demo `#dev/core/LookupSettings`.

## Entity actions in GO.grid.GridPanel (2026-11-27)

Edit / delete / row menu of a JMAP entity list belong to the core grid, opt-in with
`entityActions` (owner: generic logic in the neo grid, each module's grid keeps only its own
logic; no base class per module, no mixin). A grid without `entityActions` is unchanged.

```js
{
    module       : Grid,
    store        : {module: JmapStore, entity: 'Group', properties: ['id', 'name', 'permissionLevel'], ...},
    entityActions: {
        dialog      : () => import('./GroupDialog.mjs'),   // or the class; opened with {entityId} / {values}
        displayField: 'name',                               // name in "delete '{item}'?"
        mayEdit     : record => true,                       // on top of permissionLevel
        mayDelete   : record => Number(record.id) > 3,
        rowMenuItems: (record, {edit, delete: del}) => [edit, myItem, {separator: true}, del]
    },
    columns: [..., Grid.rowMenuColumn()]                    // the ⋮ (class go-row-menu), pinned to the row's end
}
```

Row ⋮ and row action buttons (`go-row-menu`, `go-row-action`) in any list (grid, tree, CheckList / NavGrid, hand-made
`li` rows, module lists) get their visibility from one rule, `resources/scss/go/shared/_row-menu.scss` (Global.css, every
window): with a mouse only on the hovered, selected (`neo-selected` / `selected`) or focused row, always on touch. Render
the classes inside the row and don't style their opacity or visibility yourself; test `e2e/rowMenuHover.spec.mjs`.

- `rowMenuColumn()` is `locked: 'end'` (2026-11-27): in a row wider than the grid the ⋮ stays in
  view. A locked region is a header toolbar of its own (neo `headerWrapper.getToolbars()`): the
  header right click and the width-save hook cover every toolbar, the column chooser ⋮ shows once
  (last button of the last toolbar, `HeaderButton.scss`), and the last visible **center** column
  cannot be hidden (neo's `Wrapper.updateHeaders()` skips an empty center and leaves its stale
  header); a restored state that hides them all shows the first center column again.

- Wired by the grid: double click and Enter edit, Delete / ctrl+Backspace delete the selection,
  right click and the ⋮ show the row menu (and select the row). Saving in the dialog or deleting
  reloads the store (`reloadEntities()`, `keepCount`).
- Permission: edit needs `permissionLevel` ≥ `LEVEL_WRITE`, delete ≥ `LEVEL_DELETE` (`src/Acl.mjs`)
  **when the row carries `permissionLevel`**; without it (admin-only entities such as User,
  SmtpAccount) only the hooks decide and the server checks. Request `permissionLevel` in the store
  properties for ACL entities.
- A Delete from the row menu of a selected row deletes the whole selection (classic grid);
  rows the user may not delete are left out before the question.
  Known limit (as before the move): a left click on the ⋮ also fires the row click, which narrows a
  multi-selection to that row; a right click keeps the selection.
- From code: `grid.openDialog({entityId})` / `openDialog({values})` (new), `grid.deleteRecords(records)`,
  `grid.deleteSelectedMenuItem()` for the ⋮ menu of the owner's toolbar (the toolbar is not part of
  the grid), `exportMenuItem()` (`src/export/exportEntities.mjs`) for export, `BatchEditButton` /
  `MultiSelectToolbar` unchanged.
- Lists over plain records rather than a JmapStore (`GO.list.ActionTable`: `GO.smtp.GridPanel`,
  `AuthAllowGroupGrid`, `GO.emailtemplate.GridPanel`) and `EntityListPanel` (an ActionTable on a JmapStore) share the question and the destroy through
  `destroyEntities(owner, entity, records, {displayField})` (`src/data/destroyEntities.mjs`),
  which the grid uses too. It sends Entity/set through `client.call()` (a partly failed delete is no
  exception) and returns `{destroyed: [id strings], failed: {id: SetError}}`, false when nothing was destroyed ("No", all refused, a failed
  request: notified). Every refused item is listed in one `ConfirmDialog.alert({messageHtml})` with its
  name (escaped) and the error description through `sanitizeHtml()` (set errors may carry HTML, e.g.
  amd/ports lists what uses a port). The grid clears and reloads when anything was destroyed; the
  detail (`deleteRecord()`) empties only when its record is in `destroyed`.
- Tests: `tests/entityActions.test.mjs` (gating, delete flow with a mocked client and ConfirmDialog).
- A module's own bulk delete goes through `destroyEntities()` too, never `client.set({destroy: ids})`:
  `client.set()` throws on the first `notDestroyed` and skips the UI updates for the ids that were deleted.
  The module keeps its own eligibility filter (e.g. `permissionLevel >= LEVEL_DELETE`) and runs its updates when
  the result is truthy. Notes `onDeleteSelected()`, Tasks `deleteTasks()`, Address book `deleteContacts()` and
  mail domains `DomainGridCard.deleteRecords()` do so (2026-12-07); test `tests/moduleBulkDelete.test.mjs`.
- Using it: `SystemSettingsUserGrid` (row menu adds Login as / Archive through `rowMenuItems`), `SystemSettingsGroupGrid`
  (system groups via `mayDelete`).

Not migrated yet (own copies of the row menu / delete question, follow-up cards):

- `SystemSettingsCronGrid` (legacy `core/cron/store` delete_keys, not Entity/set: keeps its own `remove()`).
- community/maildomains `DomainGridCard` (edit goes to its owner through an `edit` event, title
  from `recordTitle()`): `entityActions` without `dialog` plus `rowMenuItems` firing `edit`.
- community/multi_instance `GO.community.multi_instance.view.Main`: delete now through `destroyEntities()`; no row menu.
- files `GO.legacy.files.view.Main`, zpushadmin `GO.legacy.zpushadmin.view.Main` (legacy controllers, not Entity/set), calendar
  `ResourcesDialog`/`SubscribeDialog`/`CheckRows`, addressbook `AddressBookTree`, email
  `AccountTree`, site `SiteTree`, `CheckList`, `EntityDialog`: menus of lists/trees, not
  entity grids; leave them.
- amd/crew `CrewEntityGrid` (amd branch neo): drop it for `entityActions` on its grids; only the
  member Add and `loadNames()` stay in crew.
- sf modules: grep `showRowMenu|deleteRecords|go-row-menu|'Confirm delete'` in their `views/neo`.

## List wiring on GO.grid.GridPanel (2026-11-27)

Opt-in, from amd/crew `entityList.mjs` `wireList()` and the notes / tasks / addressbook mains:

- `navigateOnRowClick: true`: the grid fires `navigate` {record} on a plain row click (no ctrl / ⌘ /
  shift, not on the row ⋮). neo's selection model handles the click first, so with `multiSelect` the
  row is the only selected one; a click on the row already shown fires it again (a phone after
  "close"). Used by notes, tasks, addressbook (show in the detail) and crew (route).
- Scroll loading needs no option: the grid calls `store.loadMore()` on its body's `scrollEdge`
  while the store has `scrollLoad` (JmapStore; tasks switches it off for the board). Lists still
  wiring it themselves (history, multi_instance, maildomains, DuplicateDialog, files, email) do no
  harm (`loadMore()` returns while a load runs); drop the line when touching them.
- A store's `loadMore()` appends inside `store.asContinuation(() => store.add(...))` (neo 14): the `load`
  event then carries `postChunkLoad: true` and the grid keeps its scroll; a plain `add()` scrolls it to
  the top (JmapStore, files `FolderStore`, email `MessageStore`).
- `notifyLoadError: true`: a `loadError` of the grid's store becomes `notifyError(grid, error)`
  (not after the grid is destroyed). Other stores of the view (trees, lists) keep their own listener.

## Store ownership in GO.grid.GridPanel (2026-12-07)

- A store the grid makes from its `store` config (an object or a class) is the grid's own: `beforeSetStore()`
  notes it, `afterSetStore()` destroys it when the grid gets another store or lets go of it in `destroy()`
  (neo's grid container only sets `store = null`). A loaded JmapStore would otherwise keep following pushes.
- A store instance passed in is the caller's and is never destroyed by the grid.
- Owners need no `destroy()` that takes `getReference('grid').store` and destroys it; such leftovers are
  harmless (neo's `destroy()` runs once, the second call is ignored) but can go. Tests:
  `tests/gridStoreOwnership.test.mjs`.
- Work that outlives the grid copes with a destroyed store: `JmapStore.save()` answered after the grid closed
  resolves or rejects with the request and keeps nothing (`tests/cellEditing.test.mjs`); an Export submenu
  opened before the store was replaced exports nothing (`exportMenuItem()`, `tests/exportStaleStore.test.mjs`).

## Column sizing on GO.grid.GridPanel (2026-11-28)

The cells (and header buttons) carry the background, so the columns must fill the grid's width,
or rows, hover and selection stop after the last column. `GO.grid.GridPanel.visibleColumns()` sizes the copies
it hands to neo:

| Classic config | neo |
|---|---|
| none, and no column has `flex` | the last visible center column with a header text gets `flex: 1`, `minWidth` = its width |
| ExtJS `autoExpandColumn: 'name'` | grid config `autoExpandColumn: 'name'`: that column `flex: 1`, `minWidth` = its width |
| ExtJS `viewConfig.forceFit: true` | grid config `forceFit: true`: every text column flexes by its width (`flex: width`, also a configured flex column) |
| a grid created hidden (flex gets no width there, files Trash) | `autoExpandColumn: false`: no column fills |
| a column with `flex` | kept; no column is added to fill |

Columns without header text (row ⋮, check boxes, icons), locked columns and columns the user resized
(state) keep their width; dragging a filling column below its minWidth drops the minWidth. A
narrower grid scrolls once the minWidths do not fit. go:neo-port: carry `autoExpandColumn` /
`forceFit` over as these grid configs; don't hand-pick a flex column for it. Both work as a subclass's
`static config` default too, also when the subclass passes its columns through `construct()`.

The header column chooser (⋮, right click) is one menu per grid: the same ⋮ again closes it
(`toggleColumnMenu()`, also when the press already closed it through focus leave),
Escape and a click outside close it (`showHeaderMenuList()`; `GO.menu.List` `onClose`). A floating
menu is closed with `hidden = true`, never `destroy()`, which leaves its DOM behind. The header ⋮
over a text-less last column (the row ⋮) is centred on the row ⋮ (`HeaderButton.scss`).

## List toolbar: GO.grid.ListToolbar (2026-11-27)

The toolbar of an entity list is core too (`src/grid/ListToolbar.mjs`), next to a GO.grid.GridPanel
with `entityActions`: start items, search, end items (Add), ⋮, and the MultiSelectToolbar over
it (batch edit, delete). A component, not a grid config: the toolbar sits above the grid in the
host's vbox and names its grid in `gridRef` (2026-12-07, GOUI MultiSelectToolbar took its table too):
a reference looked up from the toolbar's parents (the nearest one that has it), the grid itself, or a
resolver `(toolbar) => grid`. It is bound with `setGrid()` a microtask after the toolbar was created (the
siblings created in the same run exist then) and again when it is added to another container (not on mount: a
hidden MultiSelectToolbar never mounts), only while it has no living grid: a grid bound with `setGrid()` stays.
`setGrid(grid)` in the host's `onConstructed()` still works (EntityList keeps it: sync).
`GO.grid.MultiSelectToolbar` has the same `gridRef`; `resolveGrid()` / `bindGridRef()` of
`MultiSelectToolbar.mjs` do it, `GO.grid.SelectAllCheckbox.grid` resolves through `resolveGrid()` too.
The community screens with an own MultiSelectToolbar (notes, tasks, addressbook, maildomains, email) and
the system settings user / group grids use `gridRef: 'grid'`.

```js
items: [{
    module       : ListToolbar,
    reference    : 'listToolbar',
    gridRef      : 'grid',                         // the grid below (reference, component or resolver)
    flex         : 'none',
    toolbarCls   : ['go-users-tbar'],             // default go-bg-mid go-border-bottom
    searchFilters: QUERY_FILTERS,                  // default; tbsearch filters, null: no search
    applySearch  : filter => me.setDocumentFilter(filter), // default null: store.setFilter(filter)
    exportFormats: ['xlsx', 'csv', 'json'],        // ⋮ Export of what the grid shows; null: none
    startItems   : [...], endItems: [addButton],
    moreItems    : ({export: exp, delete: del}) => [importItem, exp, del], // default [export, sep, delete]
    multiSelectItems: [...], batchEdit: true
}, {module: Grid, reference: 'grid', multiSelect: true, entityActions: {...}, ...}]
```

- Search: `searchFilter(text, searchFilters, entity)` (GO "name: value" syntax, custom fields of the
  entity) → `store.setFilter()`; only the latest search counts. The filter keys are `text` and
  `search`, so other keys the host sets (`showDisabled`, …) stay. A list with its own filter rules (dms:
  no query without a folder) passes `applySearch`, which gets the filter instead of the store (only
  the latest search calls it; ordering its own async work is up to it).
- Delete (⋮ "Delete" = `grid.deleteSelectedMenuItem()`, the bulk button = `grid.deleteRecords()`)
  goes through the grid's entity actions; the bulk button is disabled while no selected row may be
  deleted. A list whose delete does more (clears its detail, legacy controller) keeps its own toolbar.
- `GO.grid.BatchEditButton` `entity` is reactive now: it hides itself again and checks the custom
  fields when the entity is set later (ListToolbar sets it from `grid.store.entity` in setGrid()).
- ⋮ visibility (2026-12-07): `showMore` (reactive; also in `EntityList.toolbar`): `true` (default) shown,
  `false` hidden, `'auto'` shown only while `moreMenuItems()` has an item other than a separator (hidden while no
  grid is bound; a `moreItems` that returns `[]` without delete rights hides it). 'auto' is checked when the grid is
  bound, when `showMore` is set and on `syncMoreButton()` (`EntityList.syncMoreButton()` too), which a host calls
  when what its moreItems returns changed (rights loaded). Don't hide the `moreButton` reference yourself: with
  `true` setGrid() leaves `hidden` alone (old screens that do it keep working), every other value overwrites it.
- References inside: `moreButton`, `multiSelectToolbar`, `deleteSelectedButton`, `batchEditButton`
  (the host's `getReference()` finds them; neo searches down).
- Tests: `tests/listToolbar.test.mjs`.
- Using it: `SystemSettingsUserGrid` (Show disabled, Add, ⋮ with defaults / import / export / delete /
  permissions), `SystemSettingsGroupGrid` (Add, Group defaults; gained ⋮ Delete and the multi select toolbar).

Own copies of the same toolbar (not a straight replacement, follow-up cards): community/notes
`GO.community.notes.view.Main`, tasks `GO.community.tasks.view.Main`, addressbook `GO.community.addressbook.view.Main` (own delete that clears the detail,
table title, west button), maildomains `DomainGridCard`, multi_instance `GO.community.multi_instance.view.Main`,
bookmarks `GO.community.bookmarks.view.Main`, history `GO.community.history.view.Main`, zpushadmin `GO.legacy.zpushadmin.view.Main`, files `GO.legacy.files.view.Main`,
email `GO.legacy.email.view.Main`, `GO.emailtemplate.GridPanel` (ActionTable), dev demos `MultiSelect`/`GridExport`.
amd/crew has no toolbar copy any more: its lists use GO.grid.ListToolbar (amd neo b346f57d9).
`entityList.mjs` still holds the row click `navigate`, scroll loading and the load error notify,
which are core Grid options now (section above): a crew follow-up drops them; `showAddFor()` and
`loadNames` stay in crew.

## Default entity list: GO.grid.EntityList (2026-11-29)

`src/grid/EntityList.mjs` is the list a module drops in: GO.grid.ListToolbar (start items, search,
Add, end items, ⋮ export (JSON by default; `toolbar.exportFormats` for entities with xlsx/csv converters) + delete selected, the multi select toolbar) over a
GO.grid.GridPanel (multiSelect, navigateOnRowClick, notifyLoadError) of a JmapStore (pageSize 50,
scrollLoad; autoSort off is JmapStore's default), bound in onConstructed(). Lifted from amd crew `entityList.mjs`
(`listItems()`, `wireList()`, `showAddFor()`). No ExtJS counterpart (ExtJS modules combine
go.grid.GridPanel with their own tbar), so it keeps its own name.

    {module: EntityList, reference: 'list', toolbar: {searchFilters, exportFormats: ['csv']},
     tbarStart: [...], tbarEnd: [...], loadNames, onNamesChange,
     grid: {stateId, entityActions: {dialog, displayField}, store: {entity, model, properties}, columns}}

- Add is hidden until `mayAdd` is true: the module sets it from its rights, or calls
  `await list.addFor(entity, ids)` with the container(s) a new row goes in; it shows Add when one of
  them has `permissionLevel` ≥ create and returns the first such id in the order of `ids` (classic: the first
  checked container), not of Entity/get's answer (put a non-null id in `addValues`). Only the
  latest call counts; an older one returns null. Add opens `entityActions.dialog` with a copy of `addValues`; override `onAdd()` for more.
  `addDenied: 'disable'` disables Add instead of hiding it while `mayAdd` is false (classic portcall); default `'hide'`.
- ⋮ Export and delete selected are disabled while the store has no scope (`JmapStore.hasScope()` false,
  i.e. `scopeKeys` without a value): core export reads the store filter as it is. Done in ListToolbar.moreMenuItems(),
  so own `moreItems` get the disabled items too.
- `selectWhenLoaded(id)` (deep link / route): selects the row once the rows of the scoped query are in: now when
  the store is loaded, not loading and scoped, else after the next `load` / `loadMore` / `loadError` that leaves it so
  (an unscoped load is no answer); through `grid.selectTraitRecords()`, so `selectionChange` fires. A newer call (also
  with null) and destroy cancel the wait. Resolves the record, or null (not loaded, cancelled). Lifted from amd
  portcall `PortCallMain.selectRouteRow()`.
- The list fires `navigate` {record} of the grid. `loadNames` (async (records, {fresh})) runs for the rows a
  loaded store already holds when the list is built and after each full load (`fresh: true`: the rows were
  replaced), and after a load more (`fresh: false`); not for the `load` {postChunkLoad} the add of a load more
  fires before `loadMore`, nor for a local sort; the closing load {postChunkLoad, total} of neo's chunked add
  counts as more. A failing `loadNames` is logged. Then the rows render again. `onNamesChange` ((fn) => remover) runs it again (`fresh: false`).
- `grid.module` may be a GridPanel subclass with `columns` in its static config: the instance config's
  `columns` win, the static ones are used when it has none (a static `customFieldsEntity` also adds
  `customFields` to the store's properties). A dialog whose lazy import fails is notified
  (`openDialog()` resolves null), not an unhandled rejection.
- A store config in `grid.store` gets the list's JmapStore defaults; the grid makes it and destroys it (see
  "Store ownership" below); a store instance is not destroyed.
  `reference`s and the Add in `endItems` are the list's own: extra toolbar items go in `tbarStart` / `tbarEnd`.
- Title: a ModulePanel center list (a config with `tbarStart`) gets `moduleTitle` (the ModuleRegistry `title`); the
  list shows it as a TableTitle after the show sidebar button unless its final `tbarStart` has a title (TableTitle,
  an h1-h6 `tag`, class `go-toolbar-title` / `go-toolbar-heading`). Classic GO 26 left that bar empty in e.g.
  sf/ares. A nested ModulePanel created without `moduleName` (amd/catalog sections) gets none; `moduleTitle: null`
  in the center config opts out.
- A search outside the list (sf/chat: the module header searches the shown tab): `externalSearch: true` builds no
  ListToolbar (no Add, no ⋮, no `listToolbar` / `addButton` references); `list.search(text)` parses it by
  `toolbar.searchFilters` and sets it through `toolbar.applySearch` (or the store), as the toolbar does; with a toolbar
  it runs through the toolbar; `list.cancelSearch()` (ListToolbar
  `cancelSearch()`) drops the answer of a running search before the caller sets a filter that replaces it (2026-12-04).
- References: `listToolbar`, `addButton`, `grid` (`getGrid()`), and those of ListToolbar.
- Tests: `tests/entityList.test.mjs`, `tests/gridListWiring.test.mjs` (static columns, failed dialog import). Dev demo:
  `#dev/core/EntityList` (bookmarks, admin only; a static-columns grid subclass, `addDenied: 'disable'`, the store
  scoped to the first category by a Scope button (⋮ off before it), selectWhenLoaded() of its first bookmark, loadNames
  calls logged below).
- Not switched yet (follow-up cards, per module): amd crew lists (`entityList.mjs` can become
  EntityList subclasses; crew's `showAddFor()` is `addFor()`), and the own toolbar copies listed in
  the ListToolbar section above.

## Text formatting helpers (2026-11-29)

The user's number formats sit in `userFormat` (`src/Format.mjs`) next to the date formats: `decimalSeparator`,
`thousandsSeparator`, `firstWeekday`, `currency`, `shortDateInList`. `client.setUser()` copies them from the User (they are in
`USER_PROPERTIES`); an empty thousands separator is kept.

- `src/Format.mjs` (go.util.Format, go.util.textToHtml): the one number formatter is `formatNumber(value, decimals=2)`
  ("1.234,50"; '' for null or not a number; `parseNumber()` reads it back), `valuta(amount, decimals)` (currency + no-break space + number, plain text:
  escape it in HTML), `duration(seconds, padHours, showSeconds)`, `durationSplit()`, `timeRemaining()`,
  `minutes("2:04")`, `age("Y-m-d")`, `textToHtml(text)` (escaped, URLs / e-mail addresses as
  `a.normal-link` in a new tab, `<br>`; a small regex in place of the vendor Autolinker).
- `src/util/Object.mjs` (go.util.Object): `applyPath(obj, 'a.list[].b', v)`, `fetchPath(obj, 'a.list[1].b')`.
- `src/util/QuoteStripper.mjs` (go.util.QuoteStripper): `new QuoteStripper(html).getBodyWithoutQuote() / getQuote()`.
- `src/util/latestLookup.mjs` (no ExtJS counterpart, came from amd/fleet `VesselCrewDialog`): an async lookup a pick
  starts (`run(isCurrent => …)`), made stale by a later pick or a clear (`drop()`); a Save awaits only the current one
  (`await wait(() => alive)` → `{waited, ok}`). Tests: `tests/latestLookup.test.mjs`.
- `src/grid/DateColumn.mjs`: GO.grid.GridPanel column types with the ExtJS xtypes, `{type: 'datecolumn', dateOnly,
  shortDate}`, `{type: 'numbercolumn', decimals}`, `{type: 'valutacolumn', decimals}`. A column class's static
  `columnDefaults(config)` goes under the config in `GridPanel.visibleColumns()`, so the header button gets the
  right alignment and the width too (a column's own `cellAlign` / `width` wins).
- `src/grid/ColumnRenderers.mjs` (go.grid.ColumnRenderers and the legacy GO.grid.ColumnRenderers):
  `{renderer: ColumnRenderers.coloredYesNo}`; `Text` reads `maxLength`, `cutWholeWords`, `showTooltip` from its
  column. Colours are the classes `go-yes` / `go-no` / `go-other` (GridPanel.scss).
- Custom field Number and FunctionField show detail values and cells with `formatNumber()`; FunctionField shows zero
  and negative results in the detail too, like ExtJS.
- Tests: `tests/formatHelpers.test.mjs`. Dev demo: `#dev/format` (admin only).

## Entity detail: GO.detail.Panel (2026-11-28)

`src/detail/Panel.mjs`, the right pane of an entity (GOUI `DetailPanel`, ExtJS `go.detail.Panel`).
A module detail extends it and keeps only its own body:

```js
class NoteDetail extends Panel {
    static config = {className: 'GO.community.notes.view.NoteDetail', entityName: 'Note',
        cards: ['customFields', 'comments', 'files', 'links', 'history']}
    createBody()         {return [{ntype: 'component', reference: 'body'}]}
    renderRecord(note)   {/* fill the body; null: empty it */}
}
```

- A newly shown record (not a reload of the same one; again after the detail emptied) calls `User/setActiveItem`
  {entity, id, title} once logged in, as classic `go.detail.Panel.load()`: AI assistants know what "this contact" is.
- Toolbar: `createToolbarItems()` (default `['->']`, items left of Edit), then Edit, add / browse
  link buttons (`hasLinks: false` drops them) and ⋮ from `createMoreMenu()`: Print (the scroller,
  title `getTitle(record)`; grids in it print all their loaded rows as tables, `gridHtml()` in `src/print.mjs`,
  not the rows a buffered grid has on screen; renderers get hydrated records, `cellCls` and the renderer's `cls`
  stay, so `go-print-hide` on a cell works, and a static `cellCls: 'go-print-hide'` drops the whole column; vdom
  renderer output and a component column (its components, destroyed after) print as their tags, classes and text; the table replaces only the rows and column headers, the
  grid's search toolbar and footer text stay; the print frame is sandboxed without scripts), Copy link with `copyLink: true` (GO's URL + `?webclient=neo#` + `getRoute(record)`,
  default the ModuleRegistry `routes` of `entityName` through `resolveRoute()`, then "Link copied to
  clipboard"), Download PDF only when the subclass overrides `getDownloadUrl(record)`,
  Delete (id `delete`). Edit and Delete follow `canEdit(record)` / `canDelete(record)`
  (permissionLevel ≥ write / delete; override to refuse more, e.g. legacy encrypted notes).
- ⋮ rebuilt on open: a subclass that overrides `loadMoreMenu(record, items)` (`items` is a fresh
  `createMoreMenu()`; return the items, also as a Promise, null keeps the menu closed) gets the menu
  built again each time it opens: a disabled "Loading..." item shows meanwhile, Delete then follows
  `canDelete()` again, and the answer is dropped when another record shows, the menu was closed or
  opened again meanwhile; another record closes the open menu; a failing hook shows the error. The same record
  (entity and id) set again keeps the menu; while the items load, `loadMoreMenu()` is then asked again with the newer
  object. Once the menu is open only the items with the ids `delete` and `copyLink` follow a newer object: give a
  host-built Delete the id `delete`.
  Known gap: an outside click in the few ms while the final list builds is lost (the menu opens). It rides on `GO.button.Button`'s
  `beforeShowMenu(button)` (runs before the menu opens; may set a new `menu`; false keeps it closed).
  Without the override the menu stays the one built once (portcall's query and output actions use it).
- Body: `createBody()` items go into the `scroller` above the standard cards; `createBottomItems()`
  below it (tasks "Continue task"). `cards` lists the standard cards in their order:
  `customFields` (DetailFieldsets), `comments`, `files`, `links` (LinkCards), `history`; each is a
  reference of that name. The same record keeps the cards' content while it reloads. An item config in
  `cards` puts the entity's own card between the standard ones (ContactDetail: the action date between comments
  and files); the panel leaves it to `renderRecord()`. `GO.detail.Card` `tools: [...]` adds buttons to a card's
  title row without a subclass (DomainDetail: Check DNS).
- Hooks for records that are not one JMAP entity (2026-12-16): `fetchRecord(id)` gives `load()` its record
  (default `entityName`/get; zpushadmin `DeviceDetail` asks the legacy `zpushadmin/device/display`);
  `getEntityName(record)` is the entity of the record for links and cards (default `entityName`; files
  `FileDetail`: File or Folder, null for a virtual folder: shown without links and cards; a card is pointed
  again when the entity changes under the same id); `getCustomFieldValues(record)` hands the custom fields card
  the values instead of a JMAP get (FileDetail: the display response). A host-built ⋮ (files' item menu,
  addressbook's contact menu) is a `loadMoreMenu()` that calls a `menuItems` function the host sets.
- Record: the host passes it with `setRecord(record)` (grid row; the grid reloads on push and passes
  it again) or the panel gets it with `load(id)` (`entityName`, `properties`): a later call wins, a
  missing record shows "Not found" (`notFound`), a change of a `watch` entity (default
  `[entityName]`) loads it again. `setRecord()` cancels a pending load and that reload.
- Events: `edit {record}`, `delete {record}` (the host confirms and deletes, as notes and tasks do
  for their grid too). A detail without such a host overrides `onDelete()` to call
  `deleteRecord()` (destroyEntities, empties the detail, fires `deleted {record}`).
- `GO.detail.PropertyList` (`src/detail/PropertyList.mjs`): a collapsible card of label / value lines
  (`setLines([[label, value|{html}]])`, null hides it) or trusted HTML (`setHtml()`), filled by its
  detail; moved from amd/crew.
- Extras (demo `#dev/detailextras`, tests `tests/detailExtras.test.mjs`): `scrollToTop: true` adds
  `GO.detail.ScrollToTopButton` to the toolbar; card `createModify` (`GO.detail.CreateModifyPanel`, "Info":
  created / modified avatar, date and caption as classic 26, users from the default GO.Relations `creator` / `modifier`) also replaces `history` for users without the history module (a hand-built detail takes `getCard('history').module`); an item of the
  body or a card with `addMenuItems` (array, or a function of the record) adds them to the "Add link" menu
  (`getAddMenuItems()`); `GO.detail.ReadMore` cuts long text at 40rem behind a "More" button. The custom
  field cards get an edit tool (`GO.customfields.EditFieldSetDialog`, one set) when the host sets
  `editable` on DetailFieldsets (the Panel does by `canEdit()`), and DetailFieldsets adds a
  `GO.customfields.CustomFieldRelationGrid` per custom field pointing at the entity with "Show information
  panel". Encrypted custom fields render `clipboard.mjs` `copyValueHtml()`: value on hover, click copies
  (`copyOnClick(component)` on the detail and the grid body).
- Tests: `tests/detailPanel.test.mjs`.
- Classic 12-column grid: detail markup keeps the classic `<p class="s6 pad"><label>Term</label>value</p>`
  (`s1`–`s12` = 8.33 %–100 % wide, floated, padding `0 dp(16) dp(8)`; `pad` = dp(16) left/right;
  a cell's own `> label` = classic caption: secondary colour, sp(15), block; an `hr` after a cell is
  a divider that ends the rows; the element holding the cells gets `display: flow-root`, so a
  `go-card` inside one html component keeps its height). Shared sheet `go/shared/_detail-grid.scss`, scoped to `.go-detail-scroller` and
  `.go-detail-card`, so module details with their own scroller (amd/crew) get it too. Floats as in
  classic (rows of mixed heights line up the same); narrow screens keep the % widths, as classic
  does. Dev demo `#dev/detailgrid` (`src/dev/demo/DetailGrid.mjs`).
- On it: community notes `NoteDetail` (GO.community.notes.view.Main deep links use `load(id)`), tasks `TaskDetail`,
  addressbook `ContactDetail` (⋮ = Main's contact menu, address book name loaded after the first render),
  calendar `EventDetail` (`setItem(item)`: record = the occurrence's data, `getEntityName()` null for events
  without a key, RSVP and add bars at the top of the body, ⋮ Delete = `CalendarItem.remove()`), maildomains
  `DomainDetail` (`load(id)`, watch MailDomain / MailBox / MailAlias, `deleteRecord()`, no links as GOUI),
  files `FileDetail` (legacy File/Folder, see the hooks above), zpushadmin `DeviceDetail` (2026-12-16, parity
  audit B1). Not yet: amd/crew `MemberVoyageDetail` (crew card: `PropertyList` → `GO.detail.PropertyList`,
  `load()`, `getDownloadUrl()`, `deleteRecord()`).

## Related entities: GO.Relations (2026-11-29)

`src/Relations.mjs` (ExtJS `go.Relations`, the `relations` of the entities in Module.js,
`Entity.findRelation()`, `Ext.data.Types.RELATION`). A module declares its entities' relations once,
in the shape of its ExtJS Module.js, from its `Index.mjs`:

    import relations from '…/views/neo/src/Relations.mjs';
    relations.register('AmdCrewMember', {vessel: {store: 'AmdVessel', fk: 'vesselId'}});

- `GO.data.JmapStore` and `GO.detail.Panel` take `relations: ['creator', 'vessel']` (ExtJS store fields of
  `type: 'relation'`, detail panel `relations`). The related entity lands on the record
  (`record.vessel.name`); a store needs a model field for it (`{name: 'vessel'}`, no type), neo drops
  undeclared fields. `creator` / `modifier` (Principal by `createdBy` / `modifiedBy`) work for every
  entity without a declaration. Paths (`customFields.user`, nested `{customFields: {user: …}}`), an
  array of ids (an array of entities, unreadable ones left out) and `{name, limit}` (first ids only, all
  counted in `record._meta[name].total`) work as in ExtJS. Deleted or unreadable: `null`.
- `relations.get(entity, records, names)` is the plain call for data loaded another way (CommentsPanel):
  one Entity/get per related entity for all records, no cache (ExtJS had the entity store cache).
- Changes: a store and a detail loaded by id reload when a related entity changes (the push only says
  which entity changed, not which ids, so any change). `GO.detail.Panel.setRecord()` with `relations`
  shows a copy of the host's record with them (the host record stays as it is) and resolves them again
  on such a change.
- On it: the core HistoryPanel, the history module grid and CommentsPanel (`creator`). Not on it: the
  custom field cells of grids (`customfields/gridColumns.mjs` `loadNames()` caches names per
  field type across loads; ExtJS added `customFields.*` relations from the field definitions), the tasks
  `EntityCache` (also a cache of lists and categories the west panel fills).
- `lookupPrincipal(owner, id)` in `src/links/links.mjs` (ExtJS `go.lookupPrincipal()`): opens the address
  book contact of a principal ("Contact:5", or the contact of a user id), a notice when there is none.
- Test: `tests/relations.test.mjs`.

## Route links in component html (2026-11-28)

- A bare `<a href="#crew/amdcrewmember/5">` in a component's html resolves against neo's
  `<base href="/views/neo/apps/go/">` and loads that folder (403). An App worker DOM listener can't
  stop it (preventDefault comes too late), so the main thread does: `GO.main.addon.History`
  listens on the document of every window (`listenRouteLinks()` in `src/history.mjs`, called by
  `Viewport` and `PopupView`).
- Write links with `src/links/routeLink.mjs`: `routeLink(route, html)` (html already escaped) and
  `entityLink(entity, id, text)` (route by `resolveRoute()`, plain escaped text without one) give
  `<a class="go-route-link" role="link" tabindex="0" data-route="…">`: a click or Enter sets the
  window's hash. No component listener needed; `.go-route-link` has `cursor: pointer` in the theme.
- An `a[href^="#"]` is caught too (preventDefault, then the hash; a bare `#` only prevented), so
  older hash links such as the contact custom field (`customfields/types.mjs`) work as they are.
  `target="_blank"` opens a new tab at the page's URL. Modifier and middle clicks and links in an
  editor (contenteditable) are left alone. In a popup window (PopupView) a link sets the popup's hash,
  which no view handles yet (as the amd copies' `Neo.Main.setRoute`). Tests `tests/routeLink.test.mjs`.
- amd modules (crew `view/routeLink.mjs`, ports `PortDetail`, pms `ComponentDetail`, portcall
  `PortCallDialog`) still carry their own copies; they can switch to the core helpers and drop
  their listeners and `.go-route-link` CSS (same class name).

## Phone number menu: phoneActions (2026-11-30)

`src/phoneMenu.mjs` replaces ExtJS `go.util.callto()` and the modules that override it (sf/ntfy, amd/voip).
`phoneClick(owner, {target, entity, id, number, name})` calls the number (`util.mjs` `callto()`) when no
module the user has access to registers `phoneActions`; with any it shows a `GO.menu.List` at `target`
(the DOM id of the link): Call, Copy to clipboard (`clipboard.mjs` `writeText()` + "Phone copied to
clipboard"), then the module items. Handlers get `({entity, id, number, name}, owner)`, the number stripped to
digits and `+` (`phoneDigits()`, as ExtJS `ContactDetail.js`); `owner` lets a handler `notify(owner, …)` in the
window of the click (classic `go.Notifier.flyout`). A second click on the same link closes the menu;
a failing handler (rejected promise) shows the error. When the owner was destroyed while the action was pending
(the contact view closed), core shows neither the error nor the copy toast; a handler that toasts itself checks
`owner.isDestroyed` the same way.

```js
ModuleRegistry.register({..., phoneActions: [{text: t('Send to my phone'), icon: 'notifications',
    handler: async ({number, name}, owner) => {
        await client.call('sf/ntfy/Ntfy/sendCallToMe', {number, name});
        owner.isDestroyed || notify(owner, t('Sent to your phone'))
    }}]});
```

The address book's `ContactDetail` uses it for its phone links (click, Enter and Space); a link needs an
`id` for the menu to anchor to.

## Bottom-anchored list: GO.list.MessageList (2026-11-30)

`src/list/MessageList.mjs` (no ExtJS counterpart; classic sf/chat builds its DOM by hand in `MessageView.js`
`loadChannel()` / `loadOlderMessages()` and `MainPanel.js` `onMessageChanges()`). For chat, comments and other
messenger-like views. Dev demo `#dev/list/MessageList`, tests `tests/messageList.test.mjs`.

- Rows are view data `{id, ...}`, oldest first; `rowRenderer(row, previous)` returns the row HTML (escape user
  data). `previous` is the row above, for grouping and date separators; on a prepend the old first row is
  rendered again with its new previous row (classic's "continuation" fix-up). Ids are unique: a row whose id is
  in the list is dropped, so a load-older page may repeat the boundary rows. A page with nothing new ends
  loading, so `loadOlder` must make progress: sf/chat's `before` is a strict `createdAt <` that skips rows
  sharing the boundary second; ask with `<=` and the list drops the repeats, but a whole page of one second
  would then stop too early: page by a `(createdAt, id)` cursor, or skip past the repeats in `loadOlder`.
- `setRows(rows, {scrollToId, hasMoreOlder})` replaces the rows (channel switch) and shows the bottom or the row
  `scrollToId` at the top (the "New" separator, a row of its own). A pending `loadOlder` result for the old
  rows is dropped.
- Load older: scrolled within `loadOlderThreshold` (100) px of the top, `loadOlder(oldestRow)` → `Promise<rows>`,
  one call at a time; a page with nothing new sets `hasMoreOlder` false. No virtualisation.
- `appendRows(rows, {forceBottom})`: the list follows only when the user was within `bottomThreshold` (150) px
  of the bottom, measured **before** the append (classic measures after the insert); `forceBottom` for the
  user's own rows. `scrollToRow(id)`.
- A destroy without unmount (`Container.removeAt()`) unregisters too; registrations and addon calls of an
  earlier mount are dropped (`mountGeneration`).
- `rowClick` `{row, target, event}`: `target` is the neo path entry (`data`, `cls`, `tagName`) of the innermost
  element with `data-*` between the clicked node and the row, else the row. The root is `role="log"`, tabindex 0.

Scroll anchoring decision: main thread, `GO.main.addon.BottomAnchor` (`WS/BottomAnchor`). A ResizeObserver on
the list body corrects `scrollTop` after layout and before paint: after `keepPosition()` (sent before the
prepend reaches the DOM) it restores the distance from the bottom, otherwise it sticks to the bottom when the
user was there (late images in the newest rows too, and the scroller itself shrinking). The pending
`keepPosition` is consumed by the next resize of any kind; a dropped prepend cancels it (`keep: false`). Not a worker measure + restore: the update is painted
before the restore message arrives (a visible jump; seen in the demo before the addon worked: the first row
moved 216 → 2110 px). Not CSS `overflow-anchor`: it can't stick to the bottom, browsers differ, and it would
fight the addon, so the scroller sets `overflow-anchor: none`.

Gotcha: `afterSetMounted(true)` runs before the element is in the DOM; `registerAnchor()` awaits
`promiseUpdate()` after `importAddon()` (as `GO.form.CodeField`), else `getElementById` finds nothing.

## Browser media: GO.WebRtc, GO.component.Video (2026-11-30)

Made for audio and video calls (also for microphone capture such as sf/aiassistant voice
input). `MediaStream` and `<video>.srcObject` exist only in a browser window and can't be posted to a worker, so:

- **`GO.main.addon.WebRtc`** (`src/main/addon/WebRtc.mjs`, `WS/WebRtc`): owns every capture of the window
  (getUserMedia, stream `'local'`), turns tracks on / off per kind, stops all of them, and shows streams in
  `<video>` elements by **stream key** (`'local'`, later a peer key): a video shows its stream as soon as it exists.
  One session per window, identified by the worker's token: a call with an older token can't stop or change a
  newer session; a capture that resolves after `stopAll()` (permission prompt still open) stops its stream at once.
  Events go to the App worker as the custom DOM event `webRtc` `{token, event, …}` on the window's main view.
  It loads nothing from a URL and knows no server: ICE / TURN servers come from the module as data.
- **Peer connections** (card A2, same two classes): `createPeer(key, iceServers)` (a key the caller chooses, such as
  a user id, never `'local'`; `iceServers` are `RTCIceServer` objects `{urls, username, credential}` from the module's
  config; the peer sends the local tracks; the same key again closes the old one first), `createOffer(key)` /
  `createAnswer(key)` → SDP string or null (both set the local description), `setRemoteDescription(key, type, sdp)`,
  `addIceCandidate(key, candidate)` (candidates before the remote description wait in a queue per peer and are
  added in order once it is set; one that comes while it is being set is queued too), `closePeer(key)` /
  `closePeer()` (all; the capture keeps running; `stop()` closes them as well). Events: `iceCandidate`
  `{key, candidate: {candidate, sdpMid, sdpMLineIndex, usernameFragment}}` (`toJSON()`, end of gathering is not
  sent), `track` `{key, kind}` (the received stream is kept under the peer key, so `GO.component.Video` with
  `stream: key` shows it), `connectionState` `{key, state}`. `pc.close()` fires no state change: the caller knows it
  closed. Everything is per session token: calls of an old token, replies that come after the session ended and
  events of a closed peer (in the addon) are dropped; a peer needs the capture (`createPeer` is false while the
  permission prompt is open). An event the addon sent just before a `closePeer()` / `createPeer()` of the same key
  can still reach the worker: events carry no peer generation, so card W2 must not trust a state of a key it has
  just closed or replaced. An offer, answer or remote description still running when its peer closes resolves
  null / false (the browser leaves it unsettled). The
  signalling itself (who offers, relaying SDP / ICE, a buffer before the peer exists) is the module's (card W2).
- **Devices and screen share** (card A3, same two classes): the **active video source** is the shared screen, else
  the camera; the preview (`'local'`, not mirrored while it shows the screen: `data-screen` on the `<video>`), new
  peers, every peer's video sender (`replaceTrack`, the sender `addTrack` returned) and `setTrackEnabled('video')`
  follow it, and the video toggle is kept across a switch and given to a new screen. `videoInputCount()`,
  `switchCamera()` → `{ok}` / `{ok: false, code}` (next `videoinput` by `getSettings().deviceId`, `notFound` with
  fewer than two; opens the new camera first and, on `NotReadableError` (phones open one camera at a time), stops
  the old one and tries again; if that fails too, `trackEnded` {kind: 'video'}). `bindScreenShare(buttonId)`: the
  addon listens to clicks on that element itself (one capture-phase listener on the document, so a re-rendered
  button still works) and calls `getDisplayMedia({video: true})` inside the click, as the user activation may not
  survive a round trip through the App worker (Safari is strict; Chromium accepts it within 5 s); each click
  toggles, false without `getDisplayMedia` (hide the button). Events `screenShareStarted`, `screenShareEnded`
  {reason: `stopped` (the button) or `ended` (the browser's own stop)}, `screenShareFailed` {code} (a cancelled
  picker is `denied`). A picker answer after the session ended is stopped. An audio-only call has no video sender:
  sharing / switching change only the preview and later peers (classic limit, row 12). A second `capture()` in a
  running session keeps camera off, but running peers keep sending the old (stopped) tracks: capture once per call
  (open since A1). If a sender refuses the screen (`replaceTrack`), every peer goes back to the camera and
  `screenShareFailed` {code: 'failed'} fires. Every replacement is awaited, raced with the peer's close (a closing
  peer's `replaceTrack()` may never settle; its failure is ignored). A switch keeps the old camera running until
  every peer took the new one (camera off meanwhile covers it too): a refusal brings the old one back everywhere,
  `{ok: false, code: 'failed', failed: [keys]}` (also the peers that then refuse the old one); if the old one was
  already closed or ended (`NotReadableError` path) the new one stays, `{ok: true, failed}`. A switch while sharing
  asks no peer. A refusing peer that closed before the others finished does not count. A new camera that ended
  during the switch brings the old one back, or fails the switch when the old one is closed. Known limit: overlapping
  passes (stop sharing, then a switch before the first pass settles) can list in `failed` a peer that a later pass
  fixed; the list is advisory.
  Stopping a share stops the screen at once (privacy); a peer that refuses the camera is listed in
  `screenShareEnded` {reason, failed} and shows no picture. `stopAll()` turns the video toggle back on, so
  overlapping captures of the next session start with the camera on. Verified in headless
  Chromium (`--use-fake-device-for-media-stream=device-count=2`, `--auto-select-desktop-capture-source=Entire
  screen`) on the dev demo: switch with camera off, share via a real click, camera on while sharing, browser stop,
  button stop, a rejected picker, hang up.
- **`GO.WebRtc`** (`src/WebRtc.mjs`, App worker, one per shared worker): `capture({windowId, audio, video})` →
  `{ok, audio, video, token}` or `{ok: false, code}`; `setTrackEnabled(kind, enabled)` (false without such a
  track); `stop(reason, token)` (pass the capture's token: a late stop of an old call leaves a newer one);
  of overlapping captures in one window the last one wins; `ownerWindowId`;
  `on('ended' | 'trackEnded' | …)`; `errorText(code)`. The first capture makes its window the **owner**; a capture
  from another window while a session runs is `busy`. The session ends (`ended` `{reason}`) on `stop()`, a failed
  first capture, the owner window leaving (`goWindowLeft` from `apps/go/app.mjs` on pagehide, or neo's
  `disconnect`; the window is still told to stop, as a cancelled unload keeps it alive), `logout` and `userChanged`, also while a permission prompt is open (the capture then resolves
  `aborted`). Codes: `insecure` (no HTTPS; localhost counts as secure), `noMediaDevices`, `denied`, `notFound`,
  `inUse`, `failed`, `aborted`, `busy`, `ownerGone`.
- **`GO.component.Video`** (`src/component/Video.mjs`): `<video autoplay playsinline>` with `stream` (key),
  `muted` (neo sets the live property), `mirror` (camera preview) and `pip`: an overlay in the bottom right corner
  of its positioned parent that the pointer drags (main thread, pointer events, clamped to the parent; the
  position is not kept). Attaches on mount (after `promiseUpdate()`), detaches on unmount / destroy, mount token as
  `GO.form.SignatureField`. In a window that is not the owner it shows nothing: a window showing a stream may not
  pop out.
- Tests: `tests/webRtc.test.mjs`: the worker side with a fake addon, and the addon's peer part with a fake
  `RTCPeerConnection` (importing a main thread addon that uses DomAccess / DomEvents under mocha: set the App
  worker's remote proxies `Neo.main.DomAccess` / `DomEvents` aside and give a jsdom window while it loads, see the
  top of the file). Dev demo `#dev/core/WebRtc` (admin, debugger on): two peers in one window (loopback, no ICE
  servers), mute, camera off, switch camera, share screen, close one peer, hang up. Headless Chromium needs `--use-fake-ui-for-media-stream
  --use-fake-device-for-media-stream` and, to connect with host candidates only,
  `--disable-features=WebRtcHideLocalIpsWithMdns` (with mDNS candidates it stays `connecting`).

## Left to build (2026-11-19)

1. ~~**Notes Markdown + image zoom**~~ — done: `MarkdownField`, `src/Markdown.mjs`, `ImageWindow`.
2. ~~**Grid export + batch edit**~~ — done: `src/export/exportEntities.mjs`, `GO.form.BatchEditDialog`.
   ~~**Create link while creating**~~ — done: `CreateLinkButton` in FormWindow (notes, tasks, contacts, calendar events).
3. ~~**Upload with progress**~~ — done: `jmap/Uploader.mjs` + `UploadPanel` (progress, abort, size limit).
4. ~~**HtmlField mentions** and **RecipientPicker**~~ — done: `HtmlEditorMentionPlugin` (comments), `RecipientCombo` + `RecipientPicker` (used by the e-mail composer).
5. ~~**Drag and drop**~~ — done: `enableDragDrop()` (files, e-mail, address book, tasks, notes onto note books), sortable lists (`position: 'between'`, `dropIndex()`, module sorting), `GO.tree.TreePanel` node drag and drop.
6. ~~Small fields~~ — done: AutocompleteField, MapField, ListField, CheckboxGroup, ColorMenu, Month/WeekPicker (Dev demos).
7. ~~Chart~~ (done: `GO.chart.Chart`), EntityTypeTable. ~~Alerts/notifications, reminders, session activity watcher, start page~~ — done: `src/alerts/`, module `alerts` renderers (calendar invitations, tasks), `modules/summary/views/neo` (the files portlet waits for that module; e-mail has `portlet-email`).
8. ~~**E-mail client**~~ — done: `www/modules/email/views/neo` + sieve, smime, emailfavorites, core `src/Mail.mjs`. Files ↔ e-mail (Email files, Email download link, Save to personal folder) done too; see `docs/neo-email-module.md` → Status.
9. Gaps found by the Dev demos of the GOUI docs pages (2026-11-24, `src/dev/demo/`):
   - Window: no `alert()` / `error()` dialog like GOUI `Window.alert()` / `Window.error()`
     (there are `ConfirmDialog.ask()` / `alert()`, `TextPrompt.ask()`, `notifyError()`); no collapsible
     window (GOUI `collapsible`).
   - Form fields: no GOUI radio types button / list (`GO.form.RadioGroup` is the box type);
     no GOUI checkbox type "button" outside `CheckboxGroup`; text fields have no leading `icon`,
     `prefix` / `suffix` or field `buttons`. Boolean switch, radio group and the password
     generator: done (see "Small fields of the ExtJS core" below).
   - Table: no footer / summary row (GOUI `setFooter()`, `footerRenderer`), no checkbox select
     column (GOUI `checkboxselectcolumn`). Sticky columns: neo's `locked: 'start' | 'end'`.
   - Buttons: no `accent` / `danger` colours (GO.button.Button has ui ghost / primary /
     secondary), no checkbox items in menus.
   - Patching: no runtime patch of an already set up class (GOUI `Component.patch()`);
     `Neo.overwrites` must exist before the class is imported.
   - HtmlField warns "HtmlEditor: node not found" when it is on the first page loaded by a
     deep link (e.g. `#dev/form/HtmlField` in a new tab); navigating there does not.

## Gotchas from the parity audit (2026-11-19)

- A `Neo.tooltip.Base` with a `delegate` matches only vdom nodes of its component: targets in
  a component's raw `html` never fire `targetOver` (`DomEvent.verifyMouseEnterLeave()` looks
  in the vdom). Render them as vdom (`demo/Tooltip.mjs`).
- `GO.component.Splitter` in a vbox needs `direction: 'horizontal'` (neo's default is
  'vertical', a 5px column that resizes widths).
- A vbox with `align: 'stretch'` gives items without `flex` a flex of 1: in a scrolling page
  fixed-height items shrink or get stretched. Give them `flex: 'none'` (`itemDefaults`); an
  item that sets its own `style` may lose the `flex` the layout writes into it, so a page that
  must not shrink its items puts `flex: '0 0 auto'` into their style (`demo/Page.mjs`).

- A local store without a model whose `id` values are strings ('create', 'update', …) gets
  generated ids (-1, -2, …) and a CheckList on it crashes with `isRecord` of undefined. Give
  such stores a model with `{name: 'id', type: 'String'}` (see `community/history/views/neo/view/Main.mjs`).
- A `change` listener on a checkbox that hides or shows a sibling also runs while the form
  loads and can drop the checkbox's tick. Listen to `userChange` and sync once in the load
  hook (calendar `PreferencesPanel.mjs`).
- `GO.list.ActionTable` is a `GO.grid.GridPanel` (2026-12-14, port components, not screens): a container
  around a `GO.list.ActionTableGrid` on a plain Store, fitted to its rows (`fitToRows()`, one row with
  `emptyText`), keeping its config API so its ~100 callers (core, community, amd, sf) needed no change.
  `columns` map onto grid columns: `field` → `dataField` (a column without field or a second one on a field
  gets `goColumn<i>`), `flex: true` → a double share of the width (`forceFit`: the text columns share it like
  table cells), `align: 'end'` → `cellAlign: 'right'`, `cls` → `cellCls`, `hidden: true` → hidden but offered
  by the header ⋮ (every column with a header but the first is hideable), `type: 'check'` → `GO.grid.CheckColumn`
  (`afterEdit` → `check`, `readOnly` → the grid's `mayEditCell`), `render` → `{text}` (never HTML), `vdom` →
  cell children. `actions` → `GridPanel.actionColumn()` each (`disabled(record)` renders a disabled button,
  shown on hover like every action column); `render`, `vdom`, `rowCls`, `hidden`, `disabled` and the events get
  the caller's plain record (`getRecord(key)`). The store holds only the row key (`goRowKey`, the row's
  `data-record-id`, so `enableDragDrop()` on the table finds rows by `.go-actiontable-row` and `recordId`) and
  the column fields; `records =` replaces them and renders again even when equal. A change of `columns` or
  `actions` replaces the grid (its store fields change). Built in `construct()`: a grid added in
  `onConstructed()` misses its parent while an outer container still creates its items.
- ActionTable icon cell: `vdom: record => record.isDefault ? {tag: 'i', cls: ['go-icon'], text: 'check'} : ''`; an array
  of nodes works too. neo's grid row merges a single node that has a `text` or `html` into the cell `div` (its tag is lost,
  the cell's font wins, the icon shows as its name), so `ActionTable.cellContent()` hands it on as an array. A
  GridPanel `renderer` has no such help: return an array there. Demo `#dev/modulecomponents`.
- ActionTable sorting: a column with `sortable: true` (by its `field`) or `sortable: '<JMAP sort property>'`
  has a sortable header; `ActionTableGrid.onSortColumn()` does not sort the store but sets the table's `sort`
  (ascending, the same column again reverses, the arrow by `GridPanel.syncSortCss(sorters)`) and fires
  `sort {sort}`; the owner queries again (`EntityListPanel`: `jmapSort`). The entity must support that sort
  property. `deleteKey: true`: Delete or ctrl/⌘+Backspace on the selected row fires `deleteKey {record}`.
- `EntityListPanel` (System settings lists) is the GO 26 go.grid.GridPanel card (2026-12-14: on a JmapStore): a
  `GO.grid.ListToolbar` (`startItems` = `createToolbarItems()`, `'->'`, the tbsearch `SearchButton` when `searchable`
  (`searchConfig: {reference: 'search'}`: its `value` is the last searched text, so `getReference('search')?.value`
  in a subclass's own `load()` keeps working), `endItems` = Add (reference `addButton`); no ⋮, batch edit or delete
  selected), the ActionTable (reference `table`) with `jmapStore`, a ⋮ per row (`action: 'menu'` → `showRowMenu()`:
  Edit, separator, Delete, disabled per `mayEdit()` / `mayDelete()`, run through `onAction()`), double click edits.
  The store (`EntityListStore`, a JmapStore: `entity`, `properties`, `relations`, `jmapFilter`, `jmapSort`) follows
  server pushes (another admin's change shows without a reload) and drops late answers itself. The search
  (`searchFilter()` of ListToolbar, custom fields too) goes into the store filter as an AND group
  (`storeFilter(jmapFilter, search)`: `goSearch`, a fixed filter that is an operator group becomes `goFilter`), so
  neither replaces a key of the other. `load()` copies `jmapFilter` / `jmapSort` into the store (a subclass may change
  them first, davclient: the owner) and loads it; a load error is notified (`loadError`), `authDomains` reloads the
  domains once each store load has all its pages (also a push). Related names come from `relations` (apikeys: `Key.user`, oauth2client:
  `Oauth2Client.defaultClient`, registered in the panel file); `prepareRecords(list)` still runs (async, after the
  relations, in place of the list, on load and loadMore) for the subclasses that look names up themselves (amd
  lookup `prepare`; it must keep one row per entity, as the next page starts at the loaded count). Paging as GO 26
  (verified on :8026 2026-12-14: an autoHeight settings grid, scrollLoader on, no showMoreLoader, no maxHeight, limit
  40; with limit 2 on a 5-row grid it queried positions 0, 2, 4): the store has `scrollLoad` and `pageSize` 40, and
  ActionTable `onStoreLoad()` calls `loadMore()` after every load and loadMore while `hasMore()` (a grid fitted to its
  rows never reaches a scroll edge, as ScrollLoader's pixelsLeft is always 0 there), so the pages follow each other
  until the list is complete (`loadNextPage()`: once per load generation and position, so a page that brings nothing
  ends the chain; never for rows set by hand, `settingRows` covers loadRows() from its clear() on). Header sort and search reload from position 0 on the server and page on; saves and
  deletes reload with `load({keepCount: true})` (as many rows as are loaded, in one query), pushes too
  (`pushReload()`); a row a push moves out comes with the next page. The table is not capped by neo's
  `.neo-grid-container {max-height: 100vh}` (`_settings-panel.scss`): it grows with its rows and the card scrolls,
  as in GO 26. No total is shown (GO 26 settings grids have no `totalDisplay`). Without `entity` there is no store. The System settings dialog calls `load()` right after it
  made the card, before the ActionTable has its grid: `load()` then sets `loadPending` and `onGridChange()` (the
  table's `gridChange`) runs it; that first `load()` resolves before the rows are there.
- Compatibility for subclasses with a query of their own (`load()` overridden, `table.records =` set: cron's legacy
  store, amd RankListPanel / CategoryGrid / ChartGrid / diary / dms / fleet / pms CompanyGrid, sf CodebookGrid /
  SourceMappingList): `records =` on an ActionTable with `jmapStore` still shows them, and sets the store's
  `isLoaded` false, so no push reload replaces them with the store's query; `loadCounter` and `onSearchChange()`
  stay for them. ActionTable `jmapStore`: the grid's store is that JmapStore (`toRecords` makes the rows by id,
  `toRows(list, false)`, keeping the caller's entities for `render` / `vdom`); `records` then reads the loaded
  records (resthours spec, VesselSettingsList; `recordMap` keeps only the shown rows), `load {records}` (a query's
  rows only, not those `records =` puts in) / `loadError {error}` are relayed, a column change (`createGrid()`) runs
  the old store's query (filter, sort; also one still running) on the new store and fires `gridChange` (also once
  from `onConstructed()`: the toolbar binds the grid). A `jmapStore` config without `module` is a JmapStore.
  Known limit: `records =` while a query of the store is still running is replaced by its answer (no subclass mixes
  its own query with the store's). Tests
  `tests/entityListPanel.test.mjs`, `tests/lookupSettings.test.mjs`, `e2e/actionTableGrid.spec.mjs` (push from a
  second session), demo Dev → Lookup settings.
- Subclasses with their own search `TextField` (reference `search`, `onSearchChange()` kept for them: amd buoys
  ChartGrid, diary SettingsListPanel) and plain "Search" fields over other lists (amd sync PickerDialog, catalog
  SupplierOverviewDialog / LinkedEmailsWindow) are per-screen follow-ups to `SearchButton`; the Modules card
  (`SystemSettingsModuleGrid.mjs`) uses it. amd tasks `e2e/tasks.spec.mjs` still clicks the old
  `input.go-actiontable-check`; sf invoices `e2e/invoices.spec.mjs` types into the `search` reference, now a button.
- Legacy `update` / `create` actions of an `AbstractModelController` save on every POST: load
  their form with `client.legacy(route, params, {method: 'GET'})`, a POST with only the id
  would save the record (core/cron/update would empty the job's `params`).
- Two classes in one file: don't nest a className under the other's
  (`GO.x.Dialog.Field` makes `GO.x.Dialog` a namespace object, and `Neo.setupClass()` of the
  dialog then returns `{}`: "Class created with object configuration missing className").
- `client.user.confirmOnMove` is loaded (`USER_PROPERTIES`); moves of contacts and files ask
  only when it is set.
- Rich hover info: a `Neo.tooltip.Base` with `componentId` and a string `delegate` such as
  `'[data-uid]'`, its `html` set in `targetOver` (calendar `CalendarView.createTooltip()`).
  Don't keep it in a property called `tooltip`: that is a reactive Component config and
  assigning to it recurses until the stack overflows. A function `delegate` must return
  `undefined` for no match; `null` crashes `DomEvent.verifyDelegationPath()`.
- A neo `ComboBox` is 150px wide by default; give it `width: null` to stretch in a vbox.
- `PrincipalCombo`'s value is the list record (`id`, `name`), without `email`: fetch the
  Principal when you need the address (calendar `EventDetail.onOrganizerChange()`).

## Child components inside a field (2026-12-16)

A form field (neo `form/field/Base`) is no container, but it can still hold real components: create them with
`parentId: field.id`, the field's `appName` and `windowId`, and put `component.createVdomReference()` in the field's
vdom (as neo's text field does with its triggers). neo mounts and renders them with the field (the `parentId`);
the field must hand them a new `windowId` in `afterSetWindowId()` and destroy them in `destroy()`. They are not
form fields, so they never land in the form values. Used by GO.form.HtmlEditor / MarkdownField (the formatting
toolbar, `toolbarComponent`), GO.form.SignatureField (Mask / Clear) and GO.customfields.SelectOptionsField
(a GO.tree.TreePanel and a toolbar).

- The editor toolbars are a neo Toolbar with `keyboardNavigation: true` (arrow keys, one Tab stop). Their buttons
  carry `data-cmd` in their vdom: the main-thread addons still run the command of a click by delegation on the
  field's root, and keep the editor's selection on mousedown. A colour button holds its `<input type="color">`
  (opened through `openInput()`); the image button is a GO.component.UploadButton.
- GO.component.UploadButton is a GO.button.Button with a hidden file input inside; a click (Enter, Space) opens it
  through `openInput(owner, inputId)` (`component/FileInput.mjs`, the addon WS/FileChooser). The input's own click
  bubbles up to the button: the handler ignores a click whose target is the input.
- GO.menu.List's `upload` items use the small GO.component.FileInput (a hidden input mounted in the body), not an
  UploadButton: Button imports menu/List, so an UploadButton there is an import cycle (`Cannot access 'Button'
  before initialization`, depending on which module loads first).
- A GO.button.Button `handler` is called with the click data and the button as `this`: an arrow function does not
  get the button (`handler() {fn(this)}`).

## Gotchas from drag and drop and the small fields (2026-11-19)

- neo's `List` has a `draggable_` config that turns on its own pointer DragZone: a subclass
  config of the same name (GOUI Tree `draggable`) breaks native drag and drop. `GO.tree.TreePanel`
  calls it `dragNodes`.
- neo lists (menus too) fire `select` for their selection: a list subclass needs another name
  for its own event (`GO.menu.ColorMenu` fires `colorSelect`).
- `{...record}` of a neo Record is empty: the fields are getters. Copy them by name.
- Headless Playwright drives native drag and drop with `dragTo()`, but with `mouse.move()` the
  last move often sends no `dragover`: move once more before `mouse.up()`.
- A floating menu takes the focus when it mounts (`focusOnMount: true`): suggestions shown while
  typing need `focusOnMount: false` and their own close on the field's focus leave
  (`AutocompleteField.onFocusLeave()`).
- neo's `getItemRecordId()` takes the part after the first `__` of a row id: ids that contain
  `__` resolve wrongly. Strip the exact `<list id>__` prefix (`GO.tree.TreePanel.nodeIdOf()`).

## Default webclient (2026-11-20)

neo is the default webclient; the classic client stays reachable (`?webclient=classic`, the
user menu switch, `$config['webclient'] = 'classic'`) and modules only it has open there from
neo's apps menu, links, search, alerts and `#<entity>/<id>` hashes. Plan, decisions and what was
built: `docs/neo-switch.md`; neo side in `www/views/neo/README.md` (Run, `src/classicApps.mjs`,
module contract).

## Third-party DOM libraries in a module (Syncfusion, 2026-11-20)

A library that needs the real DOM (Syncfusion ej2) runs in a main-thread addon of the module,
next to its views: `go/modules/community/syncfusion/views/neo/addon/Syncfusion.mjs`. neo resolves
`WS/<name>` addons in `views/neo/src/main/addon/`, so a module addon is imported with a relative
name: `Neo.Main.importAddon({name: 'WS/../../../../../go/modules/<pkg>/<module>/views/neo/addon/<Name>', windowId})`.
This works in the release build too, the same way as the core addons (`WS/TabScroll`): the release keeps
`environment: 'development'` and the URLs, and `buildScripts/release.mjs` minifies the module's `views/neo` with
`keep_classnames` (checked 2026-12-08 on a release copy with sf/aiassistant and community/syncfusion). The path must
stay inside `www` and point into a shipped module folder (`go/modules/<pkg>/<module>` or `modules/<module>`, not
`promodules`, which the package moves): `tests/moduleAddons.test.mjs` checks every `WS/` name of core and the mounted
modules. Module addons on 2026-12-08: community/syncfusion `Syncfusion`; sf/aiassistant `ChatComposer`, `VoiceInput`;
sf/aiinstructions `InstructionsEditor`; sf/instances `Terminal`; sf/tours `TourPlayer`, `TourAuthoring`; sf/webrtc
`Ringer`; amd none. The worker component gives the addon a DOM id,
listens for custom DOM events the addon sends (`DomEvents.sendMessageToApp`, e.g. `syncfusionSave`
on the dialog) and does the JMAP calls itself; Blobs and Files come back from addon remotes by
structured clone. Details and gotchas: `go/modules/community/syncfusion/views/neo/PORTING.md`.

A library several modules use belongs in neo core as a `views/neo` npm dependency (pinned, kept by
`buildScripts/release.mjs`), loaded by a core addon that fails soft when it does not load: core runs without
the optional modules (`GO.main.addon.CodeMirror` loads `codemirror@5` from `views/neo/node_modules`; sf/codemirror's
copy stays for the classic client). A field whose holder is box content rendered by `renderControl()`
(`GO.form.Field`) must `await me.promiseUpdate()` before the addon looks up the holder: on
`mounted` the box content can still be on its way to the DOM.

## GO.pdf.PdfViewer (2026-11-28)

`src/pdf/PdfViewer.mjs` with the main thread addon `src/main/addon/PdfJs.mjs` (`WS/PdfJs`) and the DOM-free
`src/pdf/pdfPages.mjs` (page selection, title, zoom steps; `tests/pdfPages.test.mjs`). Moved from amd/libs, whose
classic `PdfViewPanel` and vendored `views/extjs3/lib/pdfjs` stay for the classic client.

```js
import PdfViewer from '<relative>/views/neo/src/pdf/PdfViewer.mjs';

{module: PdfViewer, reference: 'preview', flex: 1, toolbarItems: [{module: Button, text: t('Analyze'), handler: 'up.onAnalyze'}]}

preview.setSource(client.apiUrl + 'download.php?blob=' + blobId, 'application/pdf'); // or 'pdf', 'image/png', 'jpg' …; null clears
preview.pages = [3, 4, 5];                                    // null: the preview again
preview.on('load', ({numPages, title}) => …);                 // also 'loadError {error}'
```

- pdf.js is `pdfjs-dist` in `views/neo/package.json` "dependencies" (pinned; `PDFJS_VERSION` in the addon busts the
  cache, keep it in step). Not the other copies: the root `www/node_modules/pdfjs-dist` (classic `FilePanel.js`)
  is removed from a neo-only release, `community/pdfeditor/views/pdf.js` belongs to an optional module.
  `buildScripts/release.mjs` keeps its `build`, `cmaps`, `iccs`, `standard_fonts` and `wasm`.
- A PDF shows its first `previewPages` (10) pages or the pages of `pages` (at most `maxListedPages`, 200). Every
  page gets a placeholder of the first page's size; the addon draws a page when it comes within 1500px of the view
  (IntersectionObserver) and drops its canvas when it leaves. One canvas has at most 16.7 million pixels and 8192
  per side (`MAX_CANVAS_PIXELS`, `MAX_CANVAS_SIDE`): on a high density screen at a high zoom it renders below device
  resolution instead of failing blank.
- Zoom buttons 25 % … 400 % (`ZOOM_STEPS`), the relative scroll position is kept; `pageScale` (1.5) is the pdf.js
  scale at 100 %. An image (`image/*` or an extension) is an `<img>` at zoom × view width.
- Fit to width (2026-12-16): a PDF opens at the zoom where its first page fits the pages area (`fitZoom()` in
  `pdfPages.mjs`, whole percents, at most 100 %): the addon's `load({fitScale})` measures the host and returns
  `{pageWidth, zoom}`, so the pages are drawn once at that zoom. A `resize` dom listener on the pages area fits again
  (rotation, a dragged splitter) until the user zooms with the buttons (`zoomedByHand`, kept for the viewer's life).
  Not in `thumbnails` mode. The label shows the real zoom (e.g. 38 %); `nextZoom()` steps from between the steps.
  The pages area has `scrollbar-gutter: stable`: a scrollbar that comes and goes with the fitted height would
  otherwise change the width and fit again in a loop. A page list set later is not re-measured (its first page may
  be wider: shortcut in `fitToWidth()`).
- The toolbar title shows only the page list or the preview limit: a whole PDF has none, its host already names it
  (dms card "PDF"). On a phone (`@container` ≤ 576px, the viewer is an inline-size container) the pages area has
  .4rem padding, and a `GO.detail.Card` body holding a `.go-filepreview` drops its side padding.
- The source is a same-origin URL (relative ones are resolved against GO's root, not neo's `<base href>`); pdf.js and
  `<img>` send the session cookie.
- A PDF loads once the viewer is in the DOM; a viewer in a hidden card redraws when it is shown again (neo removes
  inactive cards from the DOM). Only the latest source counts: the addon answers an older load `{superseded: true}`,
  and a failed load clears the old pages, shows a message and fires `loadError`.

## GO.pdf.PdfPageExportDialog (2026-11-28)

`src/pdf/PdfPageExportDialog.mjs`, with `parsePageRange()` in `src/pdf/pdfPages.mjs` (`tests/pdfPages.test.mjs`) and
`printUrl()` in `src/print.mjs` (addon `src/main/addon/Print.mjs`). Moved from amd/libs, whose classic dialog stays.

```js
import PdfPageExportDialog from '<relative>/views/neo/src/pdf/PdfPageExportDialog.mjs';

Neo.create(PdfPageExportDialog, {appName, windowId, src: viewer.src, numPages,   // numPages from the viewer's 'load'
    pageExportUrl: (range, inline) => …,   // URL of the selected pages as one PDF; inline for printing
    saveHandler  : range => …,             // optional: "Save as", the primary action (dms: SavePagesDialog)
    emailHandler : range => …})            // optional: "Send by email" (dms: preparePagesEmail + Mail.showComposer())
```

- The range is printer style ("1,3,5-7", the order entered, repeats allowed, at most 500 pages), checked like
  amd/dms `util/PageRangeParser.php`; empty means all pages and goes to the host as "1-N". The server parses it again.
- Thumbnails are a `GO.pdf.PdfViewer` with `pages` set to the selection, `pageScale` 1 at zoom 25 %, laid out as a
  grid by its `thumbnails` config; they follow the field half a second after the last valid change. The dialog loads
  the PDF again from `src`.
- Print loads the inline URL into a hidden frame and prints it (`printUrl()`); a browser that refuses (Firefox) gets
  the PDF in a new tab. The dialog stays open. Download, save and e-mail close it; Enter saves when there is a
  `saveHandler`, else downloads.

## GO.preview.FilePreview (2026-11-28)

`src/preview/FilePreview.mjs` with the DOM-free `src/preview/previewKinds.mjs` (kind by extension, the name's
extension or the MIME type; `registerPreview()`; `tests/filePreview.test.mjs`).

```js
import FilePreview from '<relative>/views/neo/src/preview/FilePreview.mjs';

{module: FilePreview, reference: 'preview', flex: 1}

preview.setFile({src: client.apiUrl + 'download.php?blob=' + blobId, name: 'Report.pdf'}); // or extension, type
preview.setFile({src, extension: 'md', htmlUrl});   // Markdown HTML the host renders and trusts, in a frame
preview.setFile(null);
```

- The kind comes from `extension`, else the extension of `name`, else `type`; never from `src` (download URLs have
  none). PDF and image go to `GO.pdf.PdfViewer` (zoom, lazy pages); text is fetched and shown escaped in a `<pre>`
  (at most `TEXT_LIMIT` characters); Markdown is fetched and rendered by `Markdown.mjs` (sanitised), or with
  `htmlUrl` the host's page is shown in an `<iframe>` (relative image URLs resolve against that page); audio and
  video are native players; anything else shows an icon, the name and Download (`download.mjs`).
- Sheets and docx (`src/preview/officePreviews.mjs`, registered when FilePreview loads): xls / xlsx show the first
  sheet (only it is parsed) as an escaped table of formatted cell texts, at most `SHEET_ROW_LIMIT` (1,000) rows and
  `SHEET_COLUMN_LIMIT` (100) columns (a sparse sheet would otherwise give thousands of empty cells), with a note when
  cut; the first row is the header when all its cells are text by SheetJS cell type (a date or "$5.00" is not); docx is converted by mammoth and sanitised (`Format.sanitizeHtml()`, which keeps base64
  raster images). The libraries run on the main thread (addons `WS/SheetJs`, `WS/Mammoth`, loaded on first use) from
  copies vendored in `views/neo/lib/` (SheetJS 0.20.3 from cdn.sheetjs.com, mammoth 1.13.0 `mammoth.browser.min.js`
  from npm; the classic client keeps its amd/libs copies). Not npm dependencies of views/neo: SheetJS 0.20 is not on
  the npm registry (npm's `xlsx` 0.18.5 has known CVEs) and mammoth has dependencies, which `release.mjs` refuses.
  Update a library by replacing its file and the `?v=` in `officePreviews.mjs`.
- `docxToHtml(url, windowId, signal)` (officePreviews.mjs): sanitised HTML of a docx for importers (dms "Content from
  docx"); `url` is a same-origin URL or a `blob:` URL of that window. An abort only stops before the addon call: the
  main thread's fetch and parsing run to the end, FilePreview drops the result.
- Extension point: `registerPreview(kind, {extensions, types, render})`, `render({url, src, name, extension, type, signal, windowId})`
  returns HTML that the renderer has sanitised; `signal` aborts when another file is shown. Built-in kinds come first and cannot be replaced.
- Only the latest file shows: each load takes a token, a fetch for an older file drops its result.
- `GO.preview.FilePreviewWindow` (`src/preview/FilePreviewWindow.mjs`, classic sf/chat `AttachmentWindow`, 2026-11-30):
  modal window over FilePreview for an ordered list, `FilePreviewWindow.show({appName, windowId, files: [{src, name,
  contentType}], index})`; previous / next buttons with "2 / 5", ← → (not inside a player or a field), Escape,
  Download. Media don't autoplay (classic chat did): paging with the arrow keys must not start sound. The arrows also
  work with the focus on body through `GO.Window`'s `onBodyKeyDown(data)` hook (any dialog can define it). Demo: "Open
  all in a window" on `#dev/core/FilePreview`.

## GO.chart.Chart (2026-11-28)

`src/chart/Chart.mjs` (`GO.chart.Chart`) on top of the generic pair `src/component/wrapper/CanvasJS.mjs`
(`Neo.component.wrapper.CanvasJS`, App worker) and `src/main/addon/CanvasJS.mjs` (`Neo.main.addon.CanvasJS`,
main thread), modelled on neo's `AmChart` / `AmCharts`. The pair has no GO code (candidate for an upstream PR);
`src/main/canvasJsOptions.mjs` turns formatter names into functions (`tests/canvasJsOptions.test.mjs`).
Demo `#dev/core/Chart`.

```js
{module: Chart, style: {height: '360px'},
 chartConfig: {zoomEnabled: true, exportEnabled: true,
     axisX  : {labelFormatter: 'date'},          // date, dateTime, time, number (Intl, user language + time zone)
     toolTip: {contentFormatter: {formatter: 'template', template: '{name}: {y:number} °C, {x:dateTime}'}},
     legend : {itemclick: 'toggleSeries'}},
 chartData: [{type: 'line', xValueType: 'dateTime', click: 'event', dataPoints}],
 listeners: {chartEvent: ({name, dataPoint, dataSeriesIndex}) => …, loadError: ({error}) => …}}

chart.chartData = series;                // draws again; a new chartConfig creates the chart again
chart.setProperty('axisY.maximum', 20);  // one option of the drawn chart
chart.exportChart({format: 'jpg', fileName: 'Temperature'});  // downloads the drawn chart (png, 'Chart' by default); false until drawn
chart.updateChart(series, {'axisX.stripLines': lines, axisY: axes, axisY2: null});  // data + options, one redraw
```

- Options are JSON: functions can't cross the worker. Options CanvasJS calls (`FUNCTION_KEYS`: labelFormatter,
  contentFormatter, indexLabelFormatter, itemclick, click, mouse*, rangeChanged/-ing) take a formatter name or
  `{formatter, ...options}`; `'event'` comes back as `chartEvent`. A module needing its own formatter adds it to
  `formatters` of `canvasJsOptions.mjs` from a main thread addon.
- CanvasJS loads only from sf/canvasjs (`go/modules/sf/canvasjs/views/canvasjs.min.js`, licensed copy shared with
  the classic client); no CDN fallback. While sf/canvasjs is not installed (`ModuleRegistry.isInstalled()`, as
  classic loads it for every user) the chart requests nothing and shows "the CanvasJS module is not available".
  Bump the `?v=` in `Chart.mjs` with the library.
- Theme: light2 / dark2 picked and followed by the addon from `body.dark` (Preferences.applyTheme, also "system");
  background transparent. Culture: translated export menu texts and GO's month / day names.
- The chart draws again on every size change of its element (ResizeObserver; not while it has no size).
- The wrapper awaits `promiseUpdate()` before `create`: on `mounted` the chart element was not always in the DOM
  yet (create found no host on about half of the first loads).
- `'up.onX'` handlers are looked up on the firing component first: a wrapper method named like a parent's handler
  (`onChartEvent`, `onLoadError`) is called instead and recursed. Hence `onCanvasJsEvent` / `handleLoadError`.
- Module addons load in the release build as well (see "Third-party DOM libraries in a module").
- `updateChart(data, changes)` (2026-11-30): live data with new strip lines / Y axes without creating the chart
  again; `changes` are dot paths, `null` removes (a former `axisY2`). The addon changes CanvasJS's own options
  object in place (replacing it breaks the chart). The changes stay over `chartConfig` (a remount keeps them)
  until a new `chartConfig`.
- `crosshairGroup` (2026-11-30): charts of the same group in one window sync the crosshair and tool tip on hover,
  all in the addon (no worker round trip): `axisX[0].convertPixelToValue()` of the hovered chart, then
  `toolTip.showAtX()` + `crosshair.showAt()` at the nearest point of the first series of the others. Enables
  `axisX.crosshair` (snapToDataPoint) unless set; `axisX` as an array is left alone. CanvasJS 3's
  `toolTip.showAtIndex()` is an empty function: the classic iot code calling it never showed the sibling tool tip.

## GO.map.Map (2026-11-29)

`src/map/Map.mjs` (`GO.map.Map`, App worker) with the main thread addon `src/main/addon/Leaflet.mjs`
(`GO.main.addon.Leaflet`, `WS/Leaflet`) and the DOM-free `src/map/mapOptions.mjs` (layers, markers, colours, bounds;
`tests/mapOptions.test.mjs`). Replaces amd/leaflet's classic `MapPanel` (audit "Map", decision D-B); classic keeps its
own copy. Demo `#dev/core/Map`.

```js
import LeafletMap from '<relative>/views/neo/src/map/Map.mjs';

{module: LeafletMap, reference: 'map', flex: 1, center: [54, 4.5], zoom: 5,
 layers : [{name: 'OpenStreetMap', url: client.apiUrl + 'download.php?blob=amd/leaflet/tile/{z}/{x}/{y}.png', attribution: '&copy; OpenStreetMap', maxZoom: 24, maxNativeZoom: 19},
           {name: 'Sea marks', url: '…/{z}/{x}/{y}.png', overlay: true, visible: true}],
 markers: [{id: 5, lat: 52.1, lng: 4.3, title: 'Vessel', tooltipHtml: escapeHtml(name), color: '#cb2b3e'}],
 cluster: true, mousePosition: true, measure: true,          // the defaults
 weather: null, dayNight: false, drawExport: false,          // off by default, see below
 listeners: {markerClick: ({id, marker}) => …, mapReady: …, loadError: ({error}) => …}}

map.markers   = list;              // draws them again
map.fitBounds();                   // all markers (maxZoom 15); fitBounds([[s, w], [n, e]]) a box
map.setView([52.37, 4.9], 11);     // zoom null keeps the zoom
map.isLoading = t('Loading...');   // neo's mask, above Leaflet's panes
```

- **No default tile layer.** A map without `layers` shows no tiles: a default such as openstreetmap.org would send the
  user's IP to a third party, which needs the owner's decision. Modules pass
  their own layers (fleet: amd/leaflet's tile proxy). A layer needs a `name` and an http(s), `//` or relative URL
  (one without scheme or leading slash: below `client.baseUrl`); others are left out. One base layer shows (the first with `visible`, else the
  first), overlays with `visible`; an overlay or a second base layer adds Leaflet's layer control. Layer names are
  text (escaped for the control). The map's zoom limit is the highest `maxZoom` of the layers, at least 18
  (markercluster needs one, also on a map without layers). `attribution` and `tooltipHtml`
  are HTML: the caller escapes what it did not write. Options passed on: `attribution`, `maxZoom`, `maxNativeZoom`,
  `minZoom`, `opacity`, `subdomains`.
- Markers: a marker without a valid position (null, '', out of range) is left out; ids are compared as strings;
  `color` is a hex colour (`#rgb`, `#rrggbb` or classic's six digits without `#`), anything else the default blue.
  The pin is an inline SVG (`go-map-pin`), so no marker images are needed. `title` is the marker's `aria-label`, and its
  native tooltip when there is no `tooltipHtml`. A click or Enter on a marker fires `markerClick`.
- Marker shapes (`shape`): `'pin'` (default), `'circle'` (`radius` px, default 4, `color`: an `L.circleMarker` with
  fill .8, classic's track start dot) and `'html'` (`html` the caller escaped, `size` [w, h] px default [24, 24],
  centred on the position, `rotation` degrees clockwise: a heading/COG symbol; the SVG itself is the module's, e.g.
  amd/leaflet's vessel). `lines: [{id, points: [[lat, lng], …], color, weight, opacity}]` are polylines in the pane
  `goLines` under the markers (at least two valid points; defaults blue, 3 px, opacity 1); `fitBounds()` covers them.
- Longitudes are any finite number: beyond ±180 they stay as given, Leaflet draws them on the neighbouring world copy,
  so an unwrapped track over the antimeridian stays one short line (iot rule: never wrap back to ±180). Latitude
  stays within ±90.
- Changing `layers`, `cluster`, `measure`, `mousePosition`, `weather` (a new list), `dayNight` or `drawExport` creates the map again; `markers`, `lines`, `center` and `zoom`
  only update it (changes made while Leaflet still loads are sent once the map exists). `center` / `zoom` follow the user's panning (the addon's `leafletMove`), so a map taken out of the
  DOM (neo removes hidden cards) is created again where the user left it. A ResizeObserver redraws on show and resize.
- Libraries: `leaflet` 1.9.4 and `leaflet.markercluster` 1.5.3 are pinned in `views/neo/package.json` (kept by
  `buildScripts/release.mjs`: `dist`), the measure plugin (ptma/Leaflet.Measure, MIT, the copy amd/leaflet uses) is
  vendored in `views/neo/lib/leaflet-measure/` (its CSS is force-added: `*.css` is in .gitignore); its texts come translated from the worker (`L.Measure`). The mouse
  position control is a few lines in the addon. `leaflet-draw` 1.0.4 is pinned in `package.json` (release keeps
  `dist`); Leaflet.TimeDimension 1.1.1 (MIT) with iso8601-js-period 0.2.1 (Apache 2.0) and the RainViewer layer
  (leaflet.timedimension.rainviewer 0.1.1, MIT, changed: header of `rainviewer.js`) are vendored in
  `views/neo/lib/leaflet-timedimension/` because TimeDimension has dependencies of its own, which `release.mjs`
  refuses for a runtime package. Its control CSS is amd/leaflet's Font Awesome copy (no Glyphicons from a CDN), force-added
  like the measure CSS. All plugins load with the first map of a window, also when a map does not use them. Bump the `?v=` in the addon's `SCRIPTS` / `STYLES` with a library.
- Light / dark: `resources/scss/src/apps/go/map/Map.scss` paints the controls, tooltips and attribution with the
  theme variables; in the dark scheme the layer and measure icons are inverted. Tiles keep their colours.
- `weather` (classic `enableWeatherLayers` + `enableTimeDimension`): a list of overlays the module passes, like
  `layers` (`{name, url, attribution, opacity, maxZoom, maxNativeZoom}`, checked by `normalizeWeather()` in
  `mapOptions.mjs`): always overlays, off until the user switches one on. **Core holds no third-party URL** (owner
  2026-11-29, as for tiles): amd modules pass amd/leaflet's RainViewer / openportguide addresses (fleet card), the Dev
  demo passes the public ones. `rainviewer: 'radar'` (or `'satellite'`) makes a layer a time layer whose `url` is the
  RainViewer frame list (`weather-maps.json`; the tile host comes from that list); such a layer adds
  Leaflet.TimeDimension's control bottom left that plays its frames (browser local time, as classic). Names are text
  the module translates. Default `null`. Nothing goes out before the user switches an overlay on (the vendored
  RainViewer layer fetches its frame list on its first add, not on create, and again when it is switched on after 10
  minutes; it has no default attribution: pass it with the URL). The control's own texts (Play, Backward...) are the
  plugin's English.
- `drawExport: true` (classic `drawControl`): leaflet-draw with only the rectangle (texts translated through
  `L.drawLocal`). A drawn rectangle is shown (`fitBounds`), the addon waits until no tile layer loads (at most 10 s)
  and draws on a canvas what is on screen inside it: tiles and marker images in their opacity, the SVG pins and the
  vector overlay (measured lines), in pane and layer z-order, once the last tiles faded in; downloads `map-export.png`. The map is masked meanwhile (`leafletExport`
  {state: 'start'|'error'|'end'}; an error is notified; a map removed meanwhile drops the export and its mask, each image
  has 10 s to load again). Images of a server without CORS are left out (they would make
  the canvas unreadable; GO's own tile proxy is same origin), cluster bubbles too (HTML). `exportBox()` gives the
  pixel box (`tests/mapOptions.test.mjs`). Classic exported the whole visible map after `fitBounds`; neo crops to the
  rectangle.
- `dayNight: true` (classic sf/leaflet's `L.DayLightLayer`, 2026-12-16): a "Day and night" overlay in the layer
  control, off until the user switches it on: the night side of the earth as a black polygon at half opacity (no
  outline, not clickable), over three world copies (-360…360) and closed over the pole in night. `nightPolygon(time)` in
  `mapOptions.mjs` computes it (classic's low precision sun position, same output; `tests/mapOptions.test.mjs`); the
  addon draws it again on switching on and every minute while it shows. No server or third party is asked. Generic, so
  in core (owner rule 2026-11-27); RainViewer "Satellite" stays out (RainViewer serves no satellite frames).
- Not in the base (amd/leaflet plugins, with their first users): AIS track symbols, GRIB, GPS
  jamming, FreieTonne, popups with HTML templates.

## GridTrait: shared grid and list behaviour (2026-11-29)

`GO.grid.GridTrait` (`src/grid/GridTrait.mjs`, ExtJS go.grid.GridTrait) is a neo mixin
(`mixins: [GridTrait]`) of `GO.grid.GridPanel` and `GO.list.TextList` (so `CheckList` and `GO.NavGrid`'s
list). It holds what does not depend on how rows render: total count, "Show more...", the record that
takes the place of deleted ones (`nextRecordAfter()`, `selectNextAfterDelete()`), `navigate` 300ms after the
arrow keys rest on one row, and the select-all API (`selectAllRecords()`, `clearSelection()`,
`allRecordsSelected()`). Each host supplies `getSelectedRecords()`, `getTraitSelectionModel()`,
`selectTraitRecords(records)` and `updateTraitDisplay()` and calls `initGridTrait()` / `destroyGridTrait()`.

- neo's `applyMixins()` copies the mixin's methods over the host's own methods of the same name: names in
  the mixin are specific (`*Trait*`, `*Records`), never a name a host or neo already has.
- GridPanel renders `totalDisplay` ("N items") and `showMore` in neo's grid `footerToolbar` (`go-grid-footer`,
  height = one row, counted by `fitToRows()`). `totalDisplay` without `showMore` is only the classic "N items" tab
  over the bottom right corner of the rows (`go-grid-total-tab`, absolute, footerHeight 0, hidden under the
  pointer); a module shows the count there, not in its toolbar subtitle (address book); TextList renders `showMore` as an `li.go-list-more` with a button
  (not a list item: selection and arrows skip it). A plain store keeps `totalCount` 0: the total is
  `max(totalCount, count)`.
- `deleteRecords()` remembers the next record before the delete, reloads, selects it with `selectRow()` and fires
  `navigate` {record, afterDelete: true} (`navigateOnRowClick`). Only when a deleted row was still selected when
  the server answered (a row the user picked or Ctrl-clicked to the selection during the request, or picked during
  the reload, stays selected; the deleted rows and the rest of the old selection leave). Then it fires
  `deleted` {entity, ids, next} (next: the row actually selected, null: none). `GO.grid.EntityList` relays it and,
  unless the grid navigated to next, calls `ModulePanel.leaveDeletedRecords(entity, ids)`: a detail still showing
  a deleted record empties, the hash goes back to the module root (only while it still is that record's hash; a
  visible detail filled by `setRecord()` empties also when the hash is the module root) and a
  phone on the east panel shows the center. `selectRow()` stops once the grid got another store.
- `GO.grid.RowSelectionModel` (multiSelect) overrides `onNavKeyRow()`: neo's multi select model adds the next row
  on an arrow key; GO moves a single selection like ExtJS, so `navigate` works in multiSelect grids too.
- State (GOUI Table format): `columnSort` (column keys), `sort` as JMAP `{property, isAscending}` (server names via
  `serverSortProperties`, mapped back on restore), and GO's own `groupBy` with `enableGrouping`. The stored sort is
  applied unless the user sorted already (`sortTouched`); header arrows follow through `syncSortCss()`, which sets
  the button classes without `isSorted` (its afterSet fires `sort` and would sort again).
  `saveColumnState()` awaits the running restore (`stateRestoring`): a sort or resize during startup is merged
  into the stored state instead of saving the defaults over it. A restore whose `stateId` changed while it read
  the storage applies nothing; `switchState()` returns to the configured sort and groupBy (`defaultSort`,
  `defaultGroupBy`) when the new state has none.
- A header drag (neo SortZone) moves neo's columns silently through `columns.moveHeaders()`; GridPanel wraps it
  (non-enumerable, the collection is serialized) and `onColumnsMoved()` takes the order into `allColumns` and the state. Without it a later hide/show reset the order.
- `enableGrouping` turns on `contentSizedRows` at construction (group bands need it); `setGroupBy(field|null)`
  puts the group sorter first. A group picked from the header menu renders with that column's renderer; dotted
  fields (`customFields.x`) are read by path (`GridPanel.fieldValue()`); icon columns (no text) and columns with
  `sortable: false` offer no grouping.
- `selectTraitRecords(records, onSelected)` fires `selectionChange` (one row through `selectRow(grid, id,
  onSelected)`); `navigate` after a delete fires from `onSelected`, so its listener sees the new selection.
- Custom field row color: `customfields/types.mjs` `rowStyle(field, value)` for Select options with render mode
  "row", hex colors only (admin input goes into a style). The row hook (`groupBody()`/`groupRow()`) is installed
  with `groupBy`, `enableGrouping` or `customFieldsEntity`; the style is merged into neo's row style (position).
- Tests: `tests/gridTrait.test.mjs`; Dev demo Table (total, select-all box, group by menu, state, navigate log).

## Cell editing in GO.grid.GridPanel (2026-11-29)

ExtJS `go.grid.EditorGridPanel`, `go.form.GridField`, `go.data.Store.save()` and legacy `GO.grid.CheckColumn`.

- `cellEditing: true` on a `GO.grid.GridPanel` creates `GO.grid.CellEditing` (`src/grid/CellEditing.mjs`, a subclass
  of neo's `grid/plugin/CellEditing.mjs`, imported lazily like neo does). GridPanel overrides `afterSetCellEditing()`
  for that; the subclass keeps neo's ntype, so neo's Row finds it as `grid-cell-editing`. A column opts in with
  `editable: true`; `editor` is its field config (neo TextField without one): `NumberField`, `GO.form.ComboBox`,
  `GO.form.LocalCombo`, any neo field. Double click, Enter or F2 edits; Enter / Tab commit, Escape cancels.
- `mayEditCell: (record, dataField) => Boolean` on the grid refuses a cell (ExtJS beforeedit); the check column asks
  it too. After a commit that changed the value the grid fires `afterEdit {record, dataField, value, oldValue,
  editorValue}` (ExtJS afteredit). The editor commits `getSubmitValue()` (a combo's id); `editorValue` is the
  editor's `value` (a combo's entity), read before neo destroys the editor, so a listener can copy its name into
  the field a renderer shows.
- With `cellEditing` GridPanel fires no `enterKey` (Enter edits the cell), and with `entityActions` a double click
  on an editable cell edits it instead of opening the dialog (`isEditableCellEvent()`).
- `GO.grid.CheckColumn` (`type: 'check'`): a click in the cell toggles the boolean and fires `afterEdit`; no
  `cellEditing` needed. `disabledField` (default `disabled`), `readOnly`. It listens to the grid's `cellClick` and
  removes the listener in `destroy()` (GridPanel recreates columns when they are shown or hidden). It never gets
  the auto-fill flex (`visibleColumns()`), though it has a header text.
- `GO.data.JmapStore` `sortTieBreaker` (`'id'`): `getJmapSort()` appends it to a non-empty sort of a paged store (`pageSize`; direction of the last sorter) unless the sort holds it, so rows with equal sort values don't repeat or vanish between pages. An empty sort stays empty (server `defaultSort()`); the grid state saves only the user's sorters. Set `null` for entities without an `id` column (`Token`, `OauthAccessToken`, `VesselAisLastPosition`, `VesselAisNavStatus`, `AsteriskChannel`) or give their own unique column; also `null` for a paged `CalendarEvent` store sorted by `start` (its controller allows only a `start` sort for free/busy events and `expandRecurrences`). Classic `go.data.Store` sends no tie-breaker.
- `GO.data.JmapStore` `trackChanges: true` remembers the top level fields `record.set()` changed (store
  `recordChange`, calculated model fields left out); `save()` sends them as Entity/set `update`, keeps them when
  the call fails, `hasChanges()`. Saves run one after the other: a save collects the changes when its turn comes,
  so the last edit is written last; a record a local filter hides is saved too (`allItems`).
  With `relations`, a relation named as its fk (`customFields.user`, Group `users`: the entity replaces the id) is
  sent as its id again (`GO.Relations.toIds()`); one the user did not change is sent as the server had it (an
  unreadable entity resolved to null, a `limit` to its first ids; `relationData` keeps the loaded values), and
  a partly failed set keeps only the changes of the records the server did not update (`error.response`).
  Opt-in: History and Board set display fields on their records. load() clears them, not neo's `load` event
  (a local sort and an added row fire it too); with `trackChanges` it empties the store first (under `isLoading`: no load event of its own),
  since neo ignores data equal to the last data, edited records or not. A failed save restores its changes only
  when no load or lost scope dropped them meanwhile (`dropChanges()`). A push reload waits while changes are unsaved or a save runs (`pushReload()`,
  reloads once the save is done), and drops its answer when a record was edited while it ran
  (`load({push: true})`, then waits like that again). `emptyScope()` drops the changes with the records. Keys stay native (an untyped id
  keeps a number). Added or removed
  records are not created or destroyed: an editor grid of new rows is a `GO.form.GridField` of the dialog.
- `GO.form.GridField` (`src/form/GridField.mjs`): a container field (`isContainerField`, nestedFields.mjs) with a
  GridPanel over a plain store (generated row key `goRowKey`, stripped from the value), "+" adds `newRow` and edits
  its first editable cell, a bin column removes a row. Value: the rows with `fields` (default the columns'
  dataFields), in row order: its columns don't sort. An open edit is not in `getSubmitValue()`: it commits when
  the focus leaves it, and `validate()` commits it (an invalid draft makes the field invalid). `reset([])` goes
  through `setDataAndFireLoad()`: neo skips `store.data = []` after rows were added. The grid destroys the
  store it created, not a store instance passed in `gridConfig`.
- Rows edited in a dialog (crew VoyageContractGrid, dms risk hazards, pms job reports): `rowDialog` (a class created
  with `{appName, windowId, row, isNew, onSubmit}`, or a function called with that and `field`) puts a primary Add
  in a toolbar above the grid, the row ⋮ (`GridPanel.rowMenuColumn()`, no id: form rows have none) has Edit /
  Delete, a double click edits. Every `onSubmit(values)` of one dialog goes to the same row: the first one of a
  new row adds it, the next ones update it (Apply, then Save), a row removed meanwhile comes back as new; after
  the rows were replaced (`valueGeneration`: reset, another entity loaded) it is ignored. The dialog gets a copy of the row.
  Dialog mode has no cell editing. A
  function may return a Promise of the values instead (null: cancelled). Delete asks with `confirmDelete()` of
  `data/destroyEntities.mjs` (destroyEntities' wording, `displayField`, default `name`). Open dialogs close with
  the field. `sortable: true`: `enableDragDrop` rows `between`, the grid gets `useInternalId: false` so
  `data-record-id` is the row key; `moveRow(key, targetKey, position)` reorders as a user change.
- Row search (2026-12-15, sf/bitwarden CollectionGrid; ExtJS tbsearch with `store.filterBy` on local rows):
  `searchFields: ['name']` (rowDialog) puts a `GO.toolbar.SearchButton` (reference `search`) before Add, also as
  `search` into `toolbarItems({add, search})`. `searchRows(text)` sets a `filterBy` store filter (contains, case
  ignored; `fields` = searchFields with `reapplyOnRecordChange`, so an edited row, or one named by a later read,
  shows or hides again) next to the store's other filters, which stay. Everything that is the value or finds a row
  reads the unfiltered rows: `getRecords()` / `getRecord(key)` (`allItems` of the store), used by
  `getSubmitValue()`, `moveRow()` (re-applies the search after `setDataAndFireLoad()`), the dialog's `onSubmit`,
  `deleteRow()`, `isEmptyAndRequired()`; modules use them, not `store.items`. Add (`addRow()`) and a new value
  clear the search (`SearchButton.clearSearch()`, no event; it also stops a search still being typed): neo filters
  out an added row that does not match.
- Add and remove policies, hooks (2026-12-07; instead of finding Add by its icon or the bin column by its
  shape): `mayAdd` (reactive, default true) hides Add, or disables it with `addDenied: 'disable'`; `addText` labels
  it. `mayRemove`: `false` (no bin column, the row ⋮ Delete disabled; fixed rows) or `(row, record) => Boolean`
  per row (the bin shows only on those rows). The Add handler, the bin click and ⋮ Delete (`deleteRow()`) check
  them; `addRow()` / `removeRow()` / `openRowDialog()` don't (the field's own code calls them). With `rowDialog`:
  `toolbarItems: ({add}) => Object[]` builds the bar above the grid (default `['->', add]`, reference `toolbar`),
  `rowMenuItems: ({edit, delete}, record) => Object[]` the row ⋮ (default edit, separator, delete;
  `rowMenuItemsOf(record)` gives them). Add is the `addButton` reference in both modes.
- Tests: `tests/cellEditing.test.mjs`; Dev demo `table/CellEditing`.

## Summary lines in GO.grid.GridPanel (2026-11-29)

ExtJS `Ext.grid.GroupSummary` / `Ext.grid.GridSummary` (legacy `grids/GroupSummary.js`; amd catalog grids,
amd tanks section subtotals).

- `groupSummary: true`: a subtotal line below the last row of each group, while the grid is grouped
  (`groupBy` and the store's first sorter). `gridSummary: true`: a total line below the last row.
- A column takes part with `summaryType` (`'sum'`, `'count'`, `'min'`, `'max'`, `'average'` from
  `GridPanel.summaryTypes`, or a function `(value, record, dataField, data) => value` like ExtJS
  `GridSummary.Calculations`; it may keep own keys in `data`) and/or `summaryRenderer`
  (`({value, data, records, type: 'group'|'grid', column}) => HTML`). Without a renderer a number shows in the
  user's format, other values escaped. Empty values ('' / null / not a number) are skipped by the built-ins.
- Values cover the loaded records (a `scrollLoad` store: the pages loaded so far) and follow loads, filters
  and record changes (cell editing).
- Limit: the total is a band of the last row, so it scrolls with the rows; ExtJS GridSummary pinned it below
  them. Pin it in a footer if a long grid needs the total always in view.
- Tests: `tests/gridSummary.test.mjs`; Dev demo `table` ("Totals").

## Collapsible groups in GO.grid.GridPanel (2026-11-30)

ExtJS `GroupingView` collapsing and `startCollapsed` (amd/suppliers detail invoices).

- `collapsibleGroups: true`: a click on a group header, or Enter on it (`role="button"`, `tabindex`,
  `aria-expanded`, the classic `keyboard_arrow_down` / `keyboard_arrow_right` arrow), collapses or expands the group.
  `startCollapsed: true` collapses a group the first time it loads. `toggleGroup(value, collapse?)` and
  `expandGroup(value)` from code; `expandGroup()` before the load (a `load` listener that runs before the grid's own)
  also works, so "start collapsed, open the newest" is one call after the load.
- A collapsed group keeps its header and subtotal: its first row is header + subtotal without cells
  (`go-grid-group-collapsed`), its other rows stay in the store at 0px (`go-grid-group-hidden`). The grid total goes
  on the last shown row.
- State is kept per group value (`knownGroups`, `collapsedGroups`): a store reload with the same groups keeps it;
  another group field (`setGroupBy()`, state restore) or store starts over. Not saved in the grid state.
- State keys: `GridPanel.groupKey()` (a string, `null` apart from the text "null"); another grid state
  (`switchState()`) starts over too.
- Row pool: 0px rows put neo's `RowGeometry.minHeight` at 0, which sizes the row pool by pixels; `groupBody()` wraps
  the body's `updateAvailableRows()` so the pool holds what the viewport can show (smallest shown row: a header band).
  neo puts store row i in pool slot `i % pool`, which would need a slot per hidden row: while there are hidden rows,
  the wrapped `createViewData()` collects the shown rows' `updateContent()` calls (hidden ones are dropped at once)
  and `placeRows()` (run from the wrapped `updateScrollHeight()`, which follows neo's row loop) gives them the slots,
  a row keeping the record it shows; `body.getRow(record)` looks the row up in the body's record -> row map
  (`goRowByRecord`, kept by `trackRow()`), null for a record the store (its filtered projection) no longer holds, and
  `getAriaRowOwns()` finds the locked regions' rows through it. 3000 rows in three collapsed groups: 18
  pooled rows. neo's `body.getRowId(index)` / `getCellId(index, field)` still assume `i % pool`; nothing in GO calls them.
- `autoHeight: true` (+ `maxAutoHeight` px, null = no limit, or a CSS max-height): a grid, grouped or not, takes the
  height of its shown rows and bands: `fitHeight()` reads the view's `RowGeometry.totalHeight` after every
  `updateGroups()` (load, toggle, row height change, an empty or cleared store too) and after neo's
  `view.refreshRowGeometry()` (a measured `wrapText` row); `autoHeight` turns on content-sized rows and the group
  listeners also without `groupBy`. Like `fitToRows()` no empty state, unless `emptyRow`: then an empty loaded grid keeps
  one row for its emptyText (at the top with `hideHeaders`). The height is rounded up to whole px: neo writes a
  fractional `height` without a unit, which the browser ignores (the grid stayed at its old height). For grids in
  detail cards (amd/suppliers invoices) and start page portlets; `fitToRows()` still sizes by a row count.
- Limits: a `wrapText` column's measuring can give a hidden row a height again (blank
  space). Arrow keys still move the selection through hidden rows. Space does not toggle (it would scroll the body).
- Tests: `tests/gridSummary.test.mjs` ("collapsible groups", pool and autoHeight too); Dev demo `table` ("Totals",
  3000 rows, autoHeight up to 400px).

## Core options from the sf neo ports (2026-12-06)

The sf neo ports of bakalari, asterisk and drivelog (sf branch `neo`, port docs `bakalari/docs/neo-bakalari-port.md`,
`asterisk/docs/neo-asterisk-port.md`, `docs/neo-drivelog-port.md` of the sf repo) listed 13 core gaps. One was there
already, the rest are small options of existing components. Tests: `tests/sfPortGaps.test.mjs`.

| Gap (port) | Core now | The port can drop |
|---|---|---|
| `client.call()` takes no headers (bakalari) | `client.call(method, args, {headers})`: the call goes in a request of its own with the extra headers; they cannot replace the session's (`Content-Type`, `X-CSRF-Token`) | `bakalari/views/neo/view/AccountDialog.mjs`: the own `fetch` of `jmap.php` |
| Week grid with periods aligned across days (bakalari) | existing: `tableHtml()` with the periods as rows and the days as columns lines a period up across days (classic CSS subgrid); a lesson is `{html: cellHtml('pad', null, subject, {id})}`, `scroll: true` for a narrow card | `bakalari/views/neo/view/TimetablePanel.mjs`: the card row (optional, a layout choice) |
| Bold unread row (bakalari) | `rowCls: r => r.read ? null : 'go-row-bold'` (GridPanel.scss, font-weight 600 like the email list) | `bakalari/views/neo/view/BakalariMain.mjs` (item list): the `<strong>` title renderer |
| Two-line combo item with a badge (bakalari) | `SelectField` options take `detail` (second, muted line in the list) and `badge` (count at the end); the menu gets `go-menu-detail-below` | the child `SelectField` in `BakalariMain.mjs`: `label · school (unread)` text |
| Keyboard on clickable cells (bakalari) | `cellHtml(…, {id})` cells have `tabindex="0"` (and `role="button"` without an action button) and a focus ring; `clickableCellListeners(handler)` gives the click and Enter listeners, `handler({id, action, event})` | `bakalari/views/neo/view/ItemDetail.mjs`, `TimetablePanel.mjs`: own click listeners on `.go-cell-clickable` |
| ModulePanel center width fixed at 500 (asterisk) | `centerWidth` (dp, default 500) until the user drags the splitter; the east keeps its minimum | `asterisk/views/neo/view/AsteriskMain.mjs`: optional, `eastHidden` may stay |
| `groupRenderer` gets only the first record (asterisk) | `groupRenderer({value, record, records})`: `records` are the group's loaded records; with a groupRenderer the headers render again after every load and record change | `AsteriskMain.callHeaderHtml()`: reading the store itself |
| No required `*` on TextField / ComboBox (asterisk) | a neo text field or combo with `required: true` marks its label `*` like `GO.form.Field` (`:has(input:required)` in `go/form/field/Text.scss`) | nothing to drop: required fields of every port get it |
| Free-text combo with suggestions (drivelog) | `AutocompleteField` `forceSelection: false`: the typed text is the value, the suggestions only help, Enter keeps the text | `drivelog/views/neo/view/SuggestField.mjs` (Trip, Fueling dialogs) |
| Wide table does not scroll sideways (drivelog) | `tableHtml(…, {scroll: true})`: columns as wide as their content (no per-character breaks), a sideways scroller (`go-detail-table-scroll`) | `drivelog/views/neo/view/TaxSummaryPanel.mjs`: pass `scroll: true` |
| `NavGrid.displayField` is text (drivelog) | `TextList` / `CheckList` `itemRenderer(record)` returns trusted HTML; NavGrid: `listConfig: {itemRenderer}`. `CheckList` now also follows `displayRenderer` | `DrivelogMain.mjs`: the `navName` text field of the west vehicles |
| Menus have no check items (drivelog) | `GO.menu.List` item `checked: true\|false`: check box icon in place of `icon`; the handler toggles, the next menu shows it. No `menuitemcheckbox` / `aria-checked`: neo's menu has no `menu` role to hold them | `DrivelogMain.archivedItem()`: the icon swap |
| `detail/Card` ignores `items` (drivelog) | configured `items` go into the body after `createBody()`'s: `{module: Card, title, items}` | `FuelInvoiceWindow.mjs` (and other `fieldset()` blocks where a collapsible card fits better) |

Notes:

- `clickableCellListeners()` skips Space on purpose: it scrolls the detail (as on the GridPanel group headers).
- A `groupRenderer` re-renders the rows' bands on every group update (like summary lines); grids without one keep
  rendering only when the groups change.

## Core options from the sf neo ports, second round (2026-12-07)

Gaps the sf neo ports of smartemailing, pohoda and drivelog left in their docs (`smartemailing/docs/neo-smartemailing-port.md`
s.4, `pohoda/docs/neo-pohoda-port.md` row 20, `docs/neo-drivelog-port.md` s.4 of the sf repo), plus a Client bug noted
by the sf workaround card. One test file per row.

| Gap (port) | Core now | The port can drop | Tests |
|---|---|---|---|
| A 200 answer with JSON that is no response list (`{}`) threw outside the `try` of `Client.#send()`: no call promise settled (sf workaround card) | every call of the request rejects with "Malformed response from the server"; also for entries that are no `[method, args, id]` with a string method and id (args may be any JSON: `Task/countMine` answers a number); an `error` without args rejects its own call | nothing (no port worked around it) | `clientMalformed.test.mjs` |
| `SelectField` has no create trigger, `ComboBox.createDialog` is for JMAP entities only (smartemailing) | `SelectField` `onCreate: async field => ({value, text}) \| null` shows a "+" in the box (`createText` its tooltip, default "Add"); the option joins `options` when its value is missing and becomes the value as a user change, then `create ({option})` fires; cancel (null), a throw or a field locked meanwhile change nothing | `smartemailing/views/neo/view/ListMappingDialog.mjs` (`createListButton`), `FieldMappingDialog.mjs` (`createFieldButton`): the ghost button in the `fieldRow` and setting the value by hand (keep setting the hidden `…Name` field from the `create` event or the onCreate closure) | `selectFieldCreate.test.mjs` |
| `AutocompleteField`: no keyboard pick, a late menu after blur, no `maxLength` (drivelog) | ArrowDown hands the focus to the first suggestion (opening the menu with the focus when it is closed or shows older text; a menu not mounted yet takes it as it mounts, an answer after the focus left opens nothing); neo's menu navigation picks with Enter, the focus goes back to the input after a pick and after Escape. The focus leaving the field (not into the menu) drops the lookup still running, so its answer opens nothing. `maxLength` sets the input's `maxlength` (0 too). Demo `#dev/modulecomponents` (also the SelectField "+"), e2e `sfPortGaps2.spec.mjs` | `drivelog` Fueling dialog: nothing to drop, set `maxLength: 3` on the currency field (the validator may stay) | `autocompleteKeyboard.test.mjs` |
| No window focus event for App worker views (pohoda) | neo already reports it: `Neo.currentWorker` fires `windowFocus ({windowId})` on a window `focus`, and `Neo.apps[windowId]` fires `visibilitychange ({hidden, visibilityState})`. `onWindowFocus(component, fn)` (`src/windowFocus.mjs`) keeps the reports of the component's own window and stops with its destroy (at the next focus) or the returned function: `onWindowFocus(this, () => store.load())` | nothing to drop: pohoda can add the classic reload on focus (row 20 of its port doc becomes done) | `windowFocus.test.mjs` |

## FormWindow classes (2026-12-07)

- `go-form-window` comes from `baseCls` of `GO.form.Dialog` (with neo's `neo-dialog`, `neo-panel`, `neo-container`);
  neo's `beforeSetCls()` unites `cls` with `baseCls`, so it stays when a subclass or caller sets its own `cls`.
- A subclass sets only its own classes: `cls: ['go-notes-dialog']`, never `['go-form-window', …]`. A subclass that
  sets its own `baseCls` must keep `go-form-window` and the neo dialog classes in it. Test `tests/formWindowCls.test.mjs`.

## FormWindow Permissions card: addSharePanel() (2026-12-07)

`GO.form.Dialog.addSharePanel(options)` adds the Permissions card (GOUI `FormWindow.addSharePanel()`): a
`GO.permissions.SharePanel` (reference `sharePanel`, the form field `acl`) bound with `setEntity()` on `formReady`.
For a new entity the default ACL arrives after the form took its unmodified state; the method takes it as
unmodified (`form.setOriginalValue('acl', …)`), so an untouched new form asks no discard question. Call it from
`onConstructed()` of a dialog over an ACL entity; don't override it to build the card again.

| Option | |
|---|---|
| `entity` | entity whose ACL is shown, default `entityName` |
| `levels` | level options `[{value, name}]` (`SharePanel.levels`), e.g. calendar's `CALENDAR_LEVELS()`, wopi's Read/Write |
| `readOnly` | `'manage'` (default since 2026-12-07: a saved entity without manage permission is read-only, as classic, and the server refuses an ACL change below manage anyway (`EntityController::checkAclChange()`); a new one is the creator's; `properties` of the form get `permissionLevel`), `true`, `false` (always editable: a controller that overrides `canUpdate()` without that check, e.g. FieldSet with `mayChangeCustomFields`), or `({currentId, entityData, dialog}) => Boolean`. With a policy the panel is read-only until the ACL has loaded |
| `title` | card title, default "Permissions" |

Not covered, still module code: a panel bound again after Apply created the entity, and ACLs a folder or component
inherits from its parent (amd/dms `FolderDialog`, amd/pms `ComponentDialog` with `aclOverwritten`). Test
`tests/formWindowSharePanel.test.mjs`.

A read-only panel shows each row's level as text in the select's column (no field, no chevron); the search, the
All/Users/Groups filter and the members button stay, they change nothing. A visually hidden "Level: " ("Level: None" for no access) keeps the select's accessible name.

## Core gaps from the tanks and resthours ports (2026-12-07)

### Menus in a busy modal dialog

neo's focus manager (`Neo.manager.Focus`) pairs a focusout with its focusin within `maxFocusInOutGap` (50 ms); a focusout
whose focusin the App worker has not handled by then counts as a leave. A modal dialog with a big form (the resthours
editor's day grid) keeps the worker busy long enough: a mousedown on a menu item moves the focus from the checked item to
the clicked one, the late pair read as "focus left the menu", the root menu unmounted and the click never ran the
handler (about half the picks of a `SelectField` or a `showAt()` menu). `GO.menu.List#onFocusLeave()` ignores such a leave
of a root menu: it comes from the focusout, `oldPath` (where the focus was) and `relatedTarget` (where it goes) are
both the menu, its items or open submenus. A paired move out of the menu reports the focusin's data instead (`oldPath`
the destination, `relatedTarget` the item left) and still closes it, as does a move to the field that opened it. Tests: `tests/menuList.test.mjs` "focus move between its items", `e2e/menuInDialog.spec.mjs`
(fails without the fix). Other floating pickers that close on a focus leave can meet the same race.

### Date or time of a date-time

`formatUserDateTime(value, timeZone, part)` (`src/Format.mjs`) takes `part` `'date'` or `'time'`: one part of the same
wall time in the user's format (a list with a Date and a Time column). Replaces tanks' `splitUserDateTime()`, which
cut the full text at its first space. Test `tests/timeZone.test.mjs`.

### Replacing grid columns after construction

`GO.grid.GridPanel#setColumns(columns)` replaces the configured columns (an `EntityList`: `list.getGrid().setColumns()`),
e.g. a column per record loaded later (tanks totals: one per active content). Custom field columns stay at the end; a
column whose key (`stateKey` or `dataField`) was shown keeps its hidden flag and dragged width, an order the user
dragged stays (the kept columns in the dragged order, new ones at their configured place), and a center column
stays visible; with a `stateId` the stored state applies to the new columns as on construction (`stateRestoring`
covers the whole replacement, so a state save due meanwhile waits); summary lines are computed again for the new
`summaryType`s; `switchState()` returns to the new set. Tests
`tests/gridListWiring.test.mjs` "setColumns()". Replaces tanks' rebuild of its whole `EntityList`.

### Grid column header groups

`GO.grid.GridPanel` takes ExtJS-style grouped headers: a `columns` entry `{text, columns: [...]}` (optional `id`,
`locked`) is a header group. `GridPanel.flattenGroups()` resolves it into its columns, each carrying the group as
`headerGroup` (nested groups take the outer one, as in neo; the group id is made unique per grid, an `id` of the config
is its prefix), so neo 14's own group row (`Neo.grid.header.GroupRow`) draws the group above them while hiding, widths,
the state and the column menu stay per column; the menu names a grouped column with its group ("Fuel ROB"). A line
under the group text shows its span (`GridPanel.scss`). `setColumns()` takes groups too. Demo `#dev/table` "Header
groups", tests `tests/gridListWiring.test.mjs` "header groups". Replaces tanks' group-in-the-header-text.

### Fill bar with a limit mark

`fillBarHtml(percent, {limit, tone, title})` (`src/Format.mjs`, styles `go/shared/_text.scss` `.go-fill-bar`): a bar
filled to `percent` (clamped 0–100) with a vertical mark at `limit` percent (classic tanks' sounding card: the fill
against `maxFillingPercent`); `tone` (success, warning, danger, info) colours the fill, the primary colour otherwise;
`role="meter"` with `title` as its name. Composes into detail cells and card html like `statusHtml()`. Demo
`#dev/detailgrid`, test `tests/coreComponents.test.mjs`. Replaces tanks' native `<progress>`.
`label` (plain text, escaped) puts a short text on the bar's line, after it (`.go-fill-bar-line`, classic dmarcreport
`progress-label`: `fillBarHtml(rate, {tone, label: rate + '%'})`); without it the bar is the block it was. sf/dmarcreport
`Dashboard.mjs` `rateHtml()` should use it instead of the toned % below the bar.

### Enter in a field: its own handler, Enter to next

A field's "Enter pressed" hook is its `keys` config: `keys: {Enter: (data, field) => ...}` runs on Enter in the field,
and `isSubmitEnter()` then leaves the dialog's save alone (a field with its own Enter binding owns the key).
`focusNextOnEnter({onLast})` (`src/form/submitOnEnter.mjs`) is such a handler for Enter to next (classic tanks'
sounding cards): the focus moves to the next visible (`isVisible`: with its parents), enabled, editable field of the
closest form container, into its input or, without one (`SelectField`), its first focusable child; after the last
one it calls `onLast(field)`. Modifiers and an IME composition's Enter are left alone. Test
`tests/submitOnEnter.test.mjs`. Not checked in a browser: no core screen uses it yet (tanks' cards are the first).

### Picks fire userChange

neo sets a date field's `value` from its calendar and a combo's from its list and fires only `change`, which also
fires on a form load or reset, so `userChange` listeners saw typing but never a pick. `src/form/pickUserChange.mjs`
(loaded by `apps/go/app.mjs`, like `textTrim.mjs`) patches neo's `Neo.form.field.Date#onDatePickerChange()` and
`Neo.form.field.ComboBox#onListItemSelectionChange()`: a pick that changes the value also fires `userChange` (after
the combo's `select`; a combo compares the `valueField` keys, so a record and the loaded entity of the same id are
the same value; an empty selection is no pick). Every GO date field and combo (`GO.form.DateField`, `GO.form.ComboBox`, `LocalCombo` and their
subclasses) gets it; `change` and `select` are unchanged. A listener on both `select` and `userChange` of a combo
now runs twice per pick: none in core. Test `tests/pickUserChange.test.mjs`. Replaces resthours' `PickDateField`
and its member combo's `select` listener.

### General card items at their own height

The General card of `GO.form.Dialog` is a vbox with `align: 'stretch'`; neo's flexbox gives an item without `flex`
`flex: 1` there, so short fields grow to fill the card. Existing dialogs rely on that (a lone list or editor fills) or
set `flex: 'none'` per item, so the default stays. `generalItemDefaults: {flex: 'none'}` (the card's `itemDefaults`)
keeps every item at its own height; an item's own `flex` still wins. Test `tests/formWindowCls.test.mjs`. Replaces
resthours' `fixedHeight()` helper.

### NumberField without thousand separators

`GO.form.NumberField` `thousandsSeparator: false` (with `decimals: 0`) shows a year as 2026, not 2.026 for a user
with "." as thousand separator; typing reads back as before. `formatNumber(value, decimals, thousands)` takes the same
switch as its third argument. Test `tests/smallFields.test.mjs`. Replaces the `SelectField` resthours' calendar dialog
uses for its Year.

### Slot matrix / paint grid: assessed, not built

resthours is the only user: `DayGrid` (366 lines, the editor's paintable day × half-hour table) and the detail's
read-only matrix, both on module CSS. A core component is not small: rows × slots with a value per slot, a header
of slot groups (hour pairs), a stroke that paints every slot the pointer enters (`mousedown` / `mouseenter` /
`mouseup`), keyboard painting for accessibility, a read-only mode, and touch drag-painting, which needs a main-thread
addon (pointer capture and `elementFromPoint()`: the App worker cannot find the cell under a moving finger). Proposal,
once a second module needs it (crew rotas, planning): `GO.component.SlotMatrix` with `rows: [{id, label, slots}]`,
`slotCount`, `slotGroups` (header groups), `slotCls(value)` mapping a value to a tone class from
`go/shared` (work / rest / split as `go-slot-*` on GO tokens), `readOnly`, events `paint {rows}` and `rowMenu {row,
target}`, extra cells before and after the slots as renderer columns. Until then the module keeps its shortcut.

### Shortcuts amd neo can drop (follow-up, not done here)

- tanks `view/TotalsList.mjs`: `splitUserDateTime()` → `formatUserDateTime(value, null, 'date' | 'time')`; the
  group text in the header (`[group, head, unit].join(' ')`) → a `{text: group, columns: [...]}` header group; the
  EntityList rebuild when the contents change → `list.getGrid().setColumns(columns)`.
- tanks `view/SoundingCard.mjs`: the native `<progress>` → `fillBarHtml(pct, {limit, tone})` (the chips can stay).
- tanks Enter to next card (deviation "No Enter-to-next-card"): `keys: {Enter: focusNextOnEnter()}` on the card inputs.
- resthours `view/PickDateField.mjs` → core `GO.form.DateField` (a pick fires `userChange`); the editor's member
  combo `select` listener → `userChange`.
- resthours `view/fixedHeight.mjs` → `generalItemDefaults: {flex: 'none'}` on the settings dialogs.
- resthours calendar Year `SelectField` → `NumberField` with `decimals: 0, thousandsSeparator: false` (if a free
  year is wanted; the list of years may stay).
- resthours docs "Menus over a modal dialog (flaky)" and the e2e spec's `userChange` call instead of a menu click:
  fixed in core (`GO.menu.List#onFocusLeave()`); the spec can click the menu item again.

## Core gaps from the sf ports: dmarcreport, epo, wakatime, sftp, mailqueue, editorjs, chat (2026-12-07)

Gaps from the "Core gaps" sections of the sf neo ports (sf branch `neo`, `<module>/docs/neo-<module>-port.md`, chat
`views/neo/PORTING.md`). The shortcuts the modules can drop are listed at the end.

### Meter bar and stat tile

- Meter (a value bar in a grid cell or a detail cell): core has it, `fillBarHtml(percent, {tone, title, limit})`
  (above). A grid column renderer returns it as HTML: `renderer: ({value}) => fillBarHtml(value, {title: value + '%'})`.
  Tone from the value is module logic (dmarcreport `rateTone()`), passed as `tone`. Its track uses `--bg-low`, so it
  follows dark mode (the native `<meter>` / `<progress>` track stays light).
- Stat tile: `statHtml(value, label, {tone})` (`src/Format.mjs`, styles `go/shared/_text.scss` `.go-stat`): a large
  value over its secondary-colour label on a `--bg-low` block (classic dmarcreport `dashboard-card`); `tone` colours
  the value. One tile per detail cell: `['s4 pad', null, {html: statHtml(formatCount(n), t('Messages'))}]`. Demo
  `#dev/detailgrid`, test `tests/coreComponents.test.mjs`.

### NavGrid single select: click the selected row to clear

`GO.NavGrid` `toggleOnClick: true` (with `singleSelect: true`): a click on the selected row clears the selection
(classic `simpleSelect`): `selectionChange {ids: []}`, then the click's `itemClick` (a phone still shows the center).
neo's own `ListModel.toggleOnClick` works only without `singleSelect`. Test `tests/navCheckList.test.mjs`
"toggleOnClick".

### NavGrid: a click on the check box only checks (`itemClickOnBox: false`)

With `itemClickOnBox: false` `GO.NavGrid` fires no `itemClick` for a click on a row's check box (`.go-check`), only
the selection change; a click on the row's text still fires it. Ports that switch a phone to the center on
`itemClick` (`activatePanel('center')`: epo, sftp, instances) set it, so the user can check several rows first, as
classic did (its check column was no row click). Default true, as before: sf drivelog's `onVehicleClick` opens the
vehicle detail on a box click too. Test `tests/navCheckList.test.mjs` "itemClickOnBox".

### TimeField "H:i"

`GO.form.TimeField` `asInteger: false, withSeconds: false`: the value is "H:i" ("07:30", ExtJS timefield format
'H:i'); a stored "H:i:s" is read and cut to "H:i". Default `withSeconds: true` keeps "H:i:s". Test
`tests/smallFields.test.mjs`.

### Phone back button goes to the module root

`ModulePanel#showCenter()` (the `showCenterButton()` handler, `handler: 'up.showCenter'`) shows the center and, while
the window's hash is still the route of a record an east detail shows (`getRoute({id})`), replaces it with the module
root (`replaceRoute(…, {ifHash})`, no history entry); an east without a detail that has `getRoute()` (email's message) leaves the
last path route() ran (`routedPath`) the same way. With a detail only its record route is left: a detail shown by a
selection keeps the list's route (files: `#files/folder/12`) in the address. As classic's narrow back did: a reload shows the list, not the
detail again. The detail keeps its record; a click on the same row routes to it again. `setEastHidden(true)` still only
switches the panel. Test `tests/modulePanel.test.mjs` "showCenter()". Every ModulePanel port gets it (dmarcreport,
epo, …); ports with an own back handler that calls `activatePanel('center')` should call `showCenter()`.

### Files card after a folder created elsewhere

`GO.detail.Panel` keeps a card's content when the same record shows again (a reload); a card with `folderChanged(record)`
returning true reloads anyway. `FilesPanel#folderChanged()` compares the record's `filesFolderId` with the folder it
lists, so after `files/folder/checkModelFolder` and an upload elsewhere (epo's file drop) a `detail.reload()` is
enough. Files stored into a folder the card already lists still need `detail.getReference('files').reload()`
(nothing tells the card). Test `tests/detailPanel.test.mjs` "folder changed".

### Scheduler event colour

`GO.scheduler.Scheduler` `eventFields.color` (a source field or `record => …`): a hex colour, with or without '#' (GO
stores it without), per event; the bar's border takes it and its fill is the colour mixed 22 % into `--bg-lowest`, like
the built-in tones, so light and dark both work (`Scheduler.colorStyle()`, neo's `--neo-timeline-bar-*` variables on the
bar). A point's dot takes it too. Anything that is no hex colour is ignored, so data never reaches the style
(`hexColor()` of `Format.mjs`, now exported). Demo `#dev/modulecomponents3`, test `tests/scheduler.test.mjs`
"colorStyle()". The calendar has its own colours (calendar / category); this is the scheduler only.

### Detail card without a title

`GO.detail.Card` `header: false`: no title row (no title, tools or collapse button), the body only, always expanded
(`collapsed`, `setCollapsed()` and a saved state are ignored), e.g. wakatime's summary card whose stat cells name themselves:
`{module: Card, header: false, items: [...]}`. Test `tests/sfPortGaps.test.mjs` "header: false".

### String filter without wildcards

A string filter definition with `wildcards: false` (classic go.filter) is exact: `usesWildcards(def)` honours it, so
the filter dialog shows a plain text field (no operator), a variable filter and the search box send the value as
typed (no `%…%`). `wildcards: true` on "text" turns them on; non-string types (`entity` with `wildcards: true` in amd
ports / epo) keep their search behaviour. Test `tests/filterDialog.test.mjs` "wildcards: false".

### Charts without sf/canvasjs: GO.chart.BasicChart

`GO.chart.Chart` draws with CanvasJS, which only sf/canvasjs ships (licensed). `GO.chart.BasicChart`
(`src/chart/BasicChart.mjs`, owner decision 2026-12-07) draws with the Chart.js copy core already ships for the classic
`go.chart.*` (`views/Extjs3/javascript/vendor/chart.js`, v4.4.0 UMD, MIT; served as a static file,
`?v=4.4.0` busts the cache; no copy of the library). A sibling of `GO.chart.Chart`, not a backend switch inside it: the
option sets differ too much (CanvasJS `dataPoints`, strip lines, crosshair groups, `updateChart()`). Existing
`GO.chart.Chart` screens are unchanged.

```js
{module: BasicChart, type: 'stackedBar',          // bar, stackedBar, line, pie, doughnut
 labels: ['Mon', 'Tue'],
 series: [{name: t('Mail'), values: [3, 5]}, {name: t('Calls'), values: [1, 0], color: '#E57373'}],
 title: t('Daily activity'), axisXTitle: t('Date'), axisYTitle: t('Count'),   // not for pie / doughnut: the axis titles
 padding: 20,                                     // px around the chart (classic: padding on the panel)
 legend: true,                                    // a legend click hides / shows the series (pie: the slice)
 tooltipFormat: {formatter: 'template', header: '<strong>{label}</strong>', template: '{name}: {y:number}', shared: true},
 listeners: {chartEvent: ({name, seriesIndex, index, label}) => …, loadError: ({error}) => …}}

// a line over stacked bars, a negative bar hatched, y labels in €
{module: BasicChart, type: 'stackedBar', labels: ['01/2026', '02/2026'], series: [{name: t('Crew'), values: [12000, -1800], hatch: 'negative'},
     {name: t('Owner payments'), values: [15000, 5000], type: 'line', color: '#2E7D32'}],
 axisYFormat: {formatter: 'template', template: '{value:number} €'}}

chart.set({labels, series});                      // draws again, one redraw
chart.type = 'line';                              // a new type creates the Chart.js chart again
```

- `tooltipFormat` (not `tooltip`: that is neo Component's own config) takes a formatter of the CanvasJS registry
  (`formatters` in `src/main/canvasJsOptions.mjs`: template, number, date …), one registry for both libraries. Fields:
  `{name}` the series, `{label}` the x label (pie: the slice), `{y}` / `{value}` the value. `header` becomes the tool
  tip title; the HTML is shown as text (Chart.js draws tool tips on the canvas). `shared: true`: all series of a label
  in one tool tip (bar / line). null: Chart.js' own.
- `axisXFormat` / `axisYFormat`: axis label format with the same formatter registry (classic CanvasJS
  `axisY.suffix: ' €'` / `labelFormatter`), e.g. `{formatter: 'template', template: '{value:number} €'}` or
  `{formatter: 'number', maximumFractionDigits: 0}`. `{value}` is the number (y) or the label (category x), `{label}`
  the label. Not for pie / doughnut.
- Mixed series: a series' `type: 'line'` in a bar / stackedBar chart is drawn as a line on top of the bars and is not
  stacked on them (classic CanvasJS `type: "line"` next to `stackedColumn`); `type: 'bar'` in a line chart is drawn as
  bars below the lines (the x axis gets Chart.js `offset`). Legend and tool tip keep the series order. Ignored for pie / doughnut.
- `hatch` (a series): `true` fills its bars with a diagonal hatch of their colour (25 % fill, the main thread draws the
  pattern, `Neo.main.addon.ChartJs` `hatch()`), `'negative'` only the bars below zero; the legend keeps the plain
  colour then (`generateLabels`: Chart.js takes the first bar's style) (classic amd invoices OverviewSummaryPanel: a credit month hatched). A series `color` may be one per value.
- `title` (16px, above the chart), `axisXTitle` / `axisYTitle` (13px) are the classic Chart.js `plugins.title` /
  `scales.*.title` (CanvasJS `title.text`, `axisX.title`, `axisY.title`) in the sizes of the CanvasJS GO charts.
- The legend is below the chart (classic wakatime `position: 'bottom'`, CanvasJS' default), 13px; axis labels 11px.
- `padding` (px, or `{top, right, bottom, left}`; default 0) is the space around the chart inside the canvas
  (Chart.js `layout.padding`): CSS padding on the component does not reach the canvas, which fills it absolutely.
  Classic screens put `padding: 20px` on the panel around the chart; use `padding: 20` instead.
- Series without `color` take the palette in turn (`--fg-main`, then `--hue-orange`, `--hue-green`, … `--hue-bluegrey`;
  a pie one per slice). Text `--fg-secondary-text`, grid `--fg-line`, pie borders `--bg-lowest`. Colours are read on the
  main thread and follow `body.dark` (and a colour preview on `body.style`) live; series hidden in the legend stay hidden on a switch.
- Legend click (`toggleSeries()` in `chartJsOptions.mjs`, Chart.js' own toggle otherwise): first takes down the
  tool tip drawn before the click (Chart.js kept it, listing the series just hidden, until the next mouse move);
  the tool tip `filter` leaves out a series that is hidden but still fading out (Chart.js counts it visible for ~1 s).
- Hover: Chart.js keeps a hovered bar / slice highlighted while the pointer is on the canvas outside the chart area
  (legend, titles, axes, padding); the inline plugin `clearHoverOutside` drops it there, as when the pointer leaves
  the canvas.
- Click: `chartEvent {name: 'click', seriesIndex, index, label}` of the bar / point / slice under the mouse (`shared`
  widens only the tool tip); a click beside them sends nothing.
- Pieces: `src/main/chartJsOptions.mjs` (DOM-free: `toChartJsConfig()` in the worker, `resolveConfig()` and
  `themeConfig()` on the main thread), `Neo.component.wrapper.ChartJs` (`src/component/wrapper/ChartJs.mjs`, no GO
  code: `chartConfig` is a Chart.js config as JSON, create / update / destroy, `promiseUpdate()` before create; Chart.js
  follows the host's size itself, `responsive`) and `Neo.main.addon.ChartJs` (loads the library once per window, an
  update while the chart is still being created is kept for it).
- Not covered (use `GO.chart.Chart`): zoom / pan, date axes, strip lines, synced crosshair, export menu, an axis label
  formatter.
- Demo `#dev/core/Chart` (section "BasicChart"), test `tests/chartJsOptions.test.mjs`, e2e `e2e/basicChart.spec.mjs`.

sf/wakatime Activity (`sf/wakatime/views/neo/view/ActivityPanel.mjs`) already draws with BasicChart when
`ModuleRegistry.isInstalled('sf', 'canvasjs')` is false or CanvasJS fails to load (`basicChart()`), as below. Left
for it (sf follow-up): the titles and the padding of the last two bullets.

- `type: 'stackedBar'`, `labels` = the day labels, `series` = `activitySeries()` mapped to `{name, values}` (values in
  label order, 0 for a missing day) instead of CanvasJS `dataPoints`; the legend toggles out of the box (no
  `itemclick: 'toggleSeries'`).
- `tooltipFormat: {formatter: 'template', header: '<strong>{label}</strong>', template: '{name}: {y:number}', shared: true}`
  (the same spec as its `toolTip.contentFormatter`).
- Click: `chartEvent` gives `{label}` directly: `name === 'click' && me.openDay(label)` instead of `dataPoint?.label`.
- `title: t('Daily Coding Activity'), axisXTitle: t('Date'), axisYTitle: t('Heartbeats')` (its CanvasJS `title.text`,
  `axisX.title`, `axisY.title`).
- Its `legend: {verticalAlign: 'bottom', fontSize: 13}` and label sizes are BasicChart's own (nothing to set).
- `padding: 20` instead of its `style: {padding: '20px'}`.

### Own delete question per entity

`setDeleteMessage(entity, message)` (`src/data/destroyEntities.mjs`) gives a JMAP entity its own "Confirm delete"
question for every core delete that goes through `destroyEntities()` (grid Delete / row ⋮, detail ⋮ Delete, settings
lists); `message` is plain text or `records => text`, null restores the generic question. A single call can pass
`{message}` to `destroyEntities()` / `confirmDelete()` instead. A module registers it once, e.g. from its `Index.mjs`.
A classic dialog title other than "Confirm delete" (`Ext.MessageBox.confirm(t('Confirm'), …)`, sf/jobqueue): `{title}`
in the same options, or `setDeleteMessage(entity, message, {title})` for every core delete of the entity. sf/jobqueue
`QueueGrid#deleteQueue()` can then keep its default-queue guard and call `destroyEntities(me, 'JobQueueQueue', [record],
{title: t('Confirm'), message: …})` instead of its own dialog and `Entity/set`.
Test `tests/entityActions.test.mjs` "own question".

### Server validation error on an empty field

neo runs a field's `validator` only on a value, so `EntityPanel#showServerErrors()` could not mark an empty, not
required field (sftp: "Enter a password to enable password login"). An empty text-based field now gets the server's
description as neo's `externalError` as well (shown by `validate()` with or without a value); a new value clears it
(neo), and `clearServerErrors()` (next submit, a load) clears it. Fields without `externalError` (neo `Select`) keep
the validator path only. Test `tests/formFields.test.mjs` "on an empty field".

### Copy to the clipboard in the click (main thread)

`writeText()` from the App worker writes after a worker round trip, which older Safari no longer counts as a user
gesture. The `ClipboardWriter` addon now listens for clicks (capture phase) and copies in the click itself what the App
worker registered for an element id (`register({id, text | scope})`); the worker's `writeText(windowId, text)` of the
same text within 5 s reports that copy instead of writing again. A button registers its text with
`setCopyValue(button, text)` (`src/clipboard.mjs`; call again when the text changes, null removes it) and keeps its
handler's `writeText()` for the answer; `copyOnClick(component)` registers the component as a scope, in which
`copyValueHtml()` elements copy their `data-go-copy`. `data-go-copy` alone copies nothing: HTML a user wrote (a note,
a mail, an HtmlEditor) may carry it, and a click there must not fill the clipboard. Clicks in editable content never
copy. Test
`tests/clipboardGesture.test.mjs`. `GO.detail.Panel` "Copy link" still writes after the round trip (its menu is built
without the record; it could move to `loadMoreMenu()`).

A menu item copies with `copyValue` (`GO.menu.List`): `{text: t('Copy connection command'), icon: 'content_copy',
copyValue: command}`. The menu registers its shown items' element ids with their text (`setCopyValueById()`) while it is
mounted, also items replaced while shown (`GO.detail.Panel#loadMoreMenu()` after "Loading..."), and forgets them on
close and destroy. Without its own `handler` the item says "Value copied to clipboard" (or that the browser refused,
`copyAndNotify()`); with one, the handler's `writeText()` of the same text gets the answer. A ⋮ item that depends on the
record goes into `loadMoreMenu(record, items)`. sf/sftp `AccountDetail` "Copy connection command" should use it
(drops its `onCopyCommand` shortcut). Test `tests/menuList.test.mjs` "copyValue items".

### GridField empty text

A `GO.form.GridField` sizes its grid to its rows (`fitToRows`, one empty row without rows), and a fitted
`GridPanel` hides its empty state (no room for the icon). `GridField` `showEmptyText: true` shows its `emptyText` in
that empty row (GridPanel `emptyRow: true`: the text without the icon, class `go-grid-empty-row`). Off by default, so
existing GridFields (default `emptyText` "Empty") look as before. Demo `#dev/cellediting` (Steps), test
`tests/gridListWiring.test.mjs` "empty state of a fitted grid".

### ListToolbar without delete selected

`GO.grid.ListToolbar` (and `EntityList` `toolbar: {...}`) `deleteSelected: false`: no Delete in the multi select
toolbar and no "Delete" in the ⋮ (a list whose rows the server refuses to delete, e.g. mailqueue); with
`showMore: 'auto'` the ⋮ hides when nothing is left. Test `tests/listToolbar.test.mjs` "deleteSelected: false".

### Multi select count after a reload

A reload that replaces the rows (a `keepCount` load after an action, mailqueue's Discard) fires no `selectionChange`,
so `GO.grid.MultiSelectToolbar` kept "2 selected" while no row was highlighted. The toolbar now also counts on the
bound grid's store `load` (`grid.getSelectedRecords()`, which drops ids the store no longer has) and hides below
`minSelected`. The selection model itself is unchanged (`deleteRecords()` still maps the old row ids). Test
`tests/listToolbar.test.mjs` "counts again after a reload" (fails without the fix). A store the grid gets later
(`grid.store = …`) is not followed.

### SMTP accounts grid: search and sort

`GO.smtp.GridPanel` (a module's SMTP accounts, classic `go.smtp.GridPanel`) has a search button (JMAP `text` filter:
hostname, from name, from e-mail, `SmtpAccount::textFilterColumns()`) and sortable Hostname / E-mail headers
(`ActionTable` `sortable`, a JMAP sort); both query the accounts again, a later load wins. Until a header is clicked
the server's order stays. Test `tests/smtpGrid.test.mjs`.

### Editor.js table tool in dark mode

Editor.js and its tools inject unlayered CSS, and theme-go's sheets sit in neo's `neo.rules` cascade layer, so a
theme rule loses to them whatever its selector; only `!important` wins. `EditorJsField.scss` sets the colour variables
of the table tool (`.tc-wrap`: background, border, secondary text; `.tc-popover`) and of Editor.js's popover
(`.ce-popover`) to GO tokens with `!important`, in dark mode only (light keeps the tools' own colours). Seen in the
browser (`#dev` Editor.js field with a table, dark). The checklist tool's unchecked box stays white (not asked).

### Styles of server-rendered Editor.js HTML

`Editor::toHtml()` of sf/editorjs renders `editorjs-*` classes (tables, captions, bordered / background images, code
blocks, lists, checklists); classic put `Editor::getHeadStyles()` in every page head, neo had none. Core
`go/shared/_content.scss` now carries those rules on GO tokens (`--fg-line`, `--bg-low` instead of `#ddd` / `#f2f2f2` /
`#fff`), so they work in dark mode too. No server change; the module needs no `views/neo/style.css` for them.

### moduleGuards e2e: a module's own sheet is no library request

`e2e/moduleGuards.spec.mjs` hides sf/canvasjs, sf/rtm and sf/editorjs from the session and fails on any request of
their files; `Neo.php` still imports the installed module's `views/neo/style.css` (`@import … layer(neo.rules)`), so a
module sheet turned the spec red. The matcher now leaves out `views/neo/style.css` (libraries under `views/extjs3/`,
`views/canvasjs.min.js` and module code still count). sf/editorjs may ship a `views/neo/style.css` now.

### Thumbnails with a width, a height and crop

`thumbUrl(blobId, size, height = size, crop = true)` (`src/Format.mjs`): `api/thumb.php` with its own height and
`crop` false (`zc=0`). thumb.php then resizes to exactly w × h (the aspect changes); height 0 keeps the aspect at
width w (`resizeToWidth`). `thumbUrl(id)` / `thumbUrl(id, 80)` are unchanged (square, cropped). Replaces chat's hand-built `api/thumb.php` URLs (`thumbUrl(id, 200, 150, true)`, `thumbUrl(id, 200, 200,
false)`). Test `tests/avatar.test.mjs`.

### Blob URLs: `blobUrl()`

`blobUrl(blobId, {inline, name})` (`src/Format.mjs`, next to `thumbUrl()`) is the one place that builds an
`api/download.php?blob=` URL: it encodes the id (module routes such as `core/moduleIcon/<pkg>/<name>` or
`community/addressbook/vcard/<id>` work encoded, download.php reads `$_GET`), `inline: true` adds `&inline=1` (an
`<img src>`, a preview, printing), `name` puts the file name in the path (`download.php/<name>?blob=`, as download.php's
own Safari webm redirect does). No blob id gives null, so `value ? url : null` guards go. Never concatenate
`client.apiUrl + 'download.php?blob='`, `client.baseUrl + 'api/download.php…'` or `session.downloadUrl` by hand, and
don't keep a module copy (`downloadUrl()`, `logoUrl()`, a local `blobUrl`). The only prefix left is the main-thread
HtmlEditor addon's `blobUrl` option (`form/HtmlEditor.mjs`): the addon runs in the main thread without `client` and
appends the encoded id itself. Test `tests/avatar.test.mjs`; e2e: bookmarks logo (inline), addressbookMore (labels
blob and vCard route), multi_instance (site config route).

### Comments: editor, dialog and link detail

Core `src/comments/`: `GO.comments.CommentEditor` (HtmlEditor with mentions and CommentLabel chips; fields `text` /
`labels`, `fieldNames: false` in a form over another entity, `getValues()` / `currentValues()` / `clear()`),
`GO.comments.CommentDialog` (edit a comment: date + editor) and `GO.comments.CommentDetail` (a comment from a link).
The comments card (`GO.detail.CommentsPanel`) uses the editor and gives own comments (administrators: every comment)
a ⋮ Edit / Delete. Map and decisions: `www/go/modules/community/comments/views/neo/PORTING.md`. Tests
`tests/comments.test.mjs`, e2e `comments/views/neo/e2e/comments.spec.mjs`.

An entity without a module tab opens in a `GO.links.LinkDetailWindow` when its module registers a `detailViews`
entry: `openEntity(owner, entity, id)` (`src/links/links.mjs`, used by `openLink()`) and the header search
(`GO.search.SearchField`) fall back to it when `resolveRoute()` gives nothing; the window then hides its "Open" button.

## Core gaps from the sf/aiassistant port (2026-12-08)

From sf `aiassistant/views/neo/PORTING.md` "Missing core pieces".

### Module main-thread addons in the release build

Nothing was missing: a module addon (`WS/../../../../../go/modules/<pkg>/<module>/views/neo/addon/<Name>`) loads in the
release build the same way the core ones do (see "Third-party DOM libraries in a module"). `tests/moduleAddons.test.mjs`
checks the paths only: every `WS/` name of core and of the modules in the checkout (incl. `promodules`) resolves to a
neo class in a folder the release ships. The loading itself was checked by hand on a release copy (minified class names,
resolved URLs); `keep_classnames` in `release.mjs` must stay (neo registers addons by `constructor.name`).

### Text field hook: `onTextField`

A module decorates every text field of the webclient with the registry hook `onTextField: field => {}`
(`src/form/textFieldHook.mjs`, loaded by `apps/go/app.mjs`). It gets each `Neo.form.field.Text` and subclass (text
area, number, combo, date, password …) once fully constructed (`onAfterConstructed()`: after the subclass's `onConstructed()`, `isConstructed` true), from
the modules the user has access to (a module whose `available()` throws is skipped, the others still run);
the hook picks its fields (`field.ntype`, `readOnly`, `field.parent`) and may add triggers
(`field.triggers = [...field.triggers || [], MyTrigger]`, text areas too: "Text field triggers" below) or listen to
`focusEnter` / `focusLeave`. A field configured `decorate: false` is skipped (opt-out, e.g. a composer with its own
mic). Classic: an `Ext.override` of `Ext.form.TextField.initComponent`. Fields made before login see only the modules
registered then. Test `tests/textFieldHook.test.mjs`. First user: sf/aiassistant field dictation (`FieldDictation`,
not ported yet; its chat composer sets `decorate: false`).

### Text field triggers: text areas, changes after construction

Any `Neo.form.field.Text`, a `TextArea` too, takes triggers at any time: in its config, from an `onTextField` hook
(constructed, not rendered) or on a rendered field: `field.triggers = [...field.triggers || [], MyTrigger]` (an
`isConstructed` trick is not needed). A trigger's later updates (`hidden`, `iconCls`, a combo's ×) reach the DOM.
Classic: a trigger on any `Ext.form.TextField` (sf/aiassistant's dictation mic on text areas, aligned 'tr-tr').
On a text area the triggers sit top right, centred on the first line as on a one line field, the text wraps before
them, also with `autoGrow` (`resources/scss/go/form/field/Text.scss`: fixed sizes, because `autoGrow` writes the
grown height into `--neo-textfield-input-height`, which neo's own textarea trigger rule uses).
A trigger shown again by `set({hidden: false})` (neural link `setProperties` too) reaches the DOM: neo 14.1 `set()`
shows a hidden component by `show()` in place of an update, and `Component.show()` works by `removeDom`: for a mounted
trigger (rooted at `document.body`) it updates nothing, while a trigger hides by its style or a class (Base `display`,
Clear `neo-is-hidden`), so that stayed in its vdom (`needsVdomUpdate`) until the field rendered again (also a
configured trigger, a combo's ▾). `textTriggers.mjs` makes a trigger's `show()` / `hide()` set `hidden`
(fixed 2026-12-15; `trigger.hidden = false` was not affected).
Core: `src/form/textTriggers.mjs` (loaded by `apps/go/app.mjs`) replaces neo 14.1 `Text.afterSetTriggers()`, which
put a `<textarea>` into its own `cn` (a cyclic vdom, "Maximum call stack size exceeded"), dropped a type-ahead
combo's hint wrapper on a later change and ran `updateTriggerVnodes()`, which hands each trigger the field's
`{componentId}` reference vnode ("createDeltas() must be called for the same node" on the trigger's next update; the
render gives the triggers their vnodes through `syncVnodeTree()`). Tests `tests/textTriggers.test.mjs`,
`e2e/textTriggers.spec.mjs` (a test module's mic on the contact dialog's Notes and combo, admin and user). First user:
sf/aiassistant field dictation (`Index.mjs` `addTrigger()`, `fieldRules.mjs` text areas, `form/MicTrigger.mjs`).

### GO.grid.GridPanel `hideHeaders`

`hideHeaders: true` (classic GridPanel `hideHeaders`) shows no header row. The grid's own header wrapper gets
`go-grid-headers-hidden` and `inert` (`syncHideHeaders()`, also from `onConstructed()`: the wrapper comes after the
configs; a nested grid keeps its header; no keyboard focus on the invisible buttons). It stays in the layout at 0 height
(`GridPanel.scss`), because neo measures the column widths (flex,
`autoExpandColumn`) from the header buttons; `display: none` gives them no width, which is why hiding it by CSS from a
module collapsed the columns. `heightForRows()` / `autoHeight` leave the 30 px header out (`GridPanel.chromeHeight()`,
`GridPanel.HEADER_HEIGHT`); switching it later fits a `fitToRows()` / `autoHeight` grid again. No sorting or column menu without the header. Demo `#dev/table/Table` "No headers", tests
`tests/gridHideHeaders.test.mjs` and `e2e/gridHideHeaders.spec.mjs`. First user: sf/aiassistant conversation list
(`ConversationGrid`, the "Title" header).

## Classic look, remaining differences (2026-12-10)

Measured with `getComputedStyle` on classic 26 (:8026) and neo side by side, 1440x900.

- **Field step in a fieldset**: neo's own `.neo-textfield {margin: 5px}` added to the `.go-fieldset` gap (1.6rem), so
  read-only fields in the About dialog stood 66px apart (classic 50px). `.go-fieldset > .neo-textfield` has no
  block margin now, neither has one in a row container of the fieldset: 56px. A `.go-field-hint` right after
  such a field moves up .6rem instead of 1.2rem. Outside a fieldset (My account's user fields) the 5px margins are the spacing: 52px.
  Fields straight in a `GO.form.Dialog` card (`.go-form-card`, e.g. the email account Record dialogs) get the same rule
  and the card the fieldset's 1.6rem gap: 69px before, 55px now (`e2e/formDialogFieldStep.spec.mjs`). In both, only a
  row of fields (`.go-field-row`, an hbox) loses the margins and its clipping: a column container without a gap keeps
  the margins (Site Meta tab), a bordered panel its overflow (Sieve conditions).
  The rest is the field itself (neo 42px, classic 38px), left as it is.
- **Toolbar headings**: an ExtJS `tbtitle` (Tasks "Assigned", "Lists", "Categories", Address book "Address books",
  every "Filters") is `.go-toolbar-title` (18sp, regular, text colour). `.go-toolbar-heading` (16sp, secondary)
  is only for GOUI's toolbar `h4` (Notes "Notebooks"). Check which one the 26 screen is before picking.
  The title of a list with `totalDisplay` is no heading: put `{module: TableTitle, reference: 'tableTitle',
  flex: 'none', title}` in its toolbar (EntityList `tbarStart`); the count goes under it. A heading there stays
  a heading next to a second title (core no longer converts it). Set `title` on selection where classic shows
  the container (Notes, Address book, DMS folder).
- **GO.NavMenu**: classic `go-nav` rows are square and full width, the icon 12dp before the text, the selected
  row's text in `--fg-main`; neo had a rounded pill with a right margin.
- **`.go-group`** (`go/shared/_common.scss`): GOUI `.group`, buttons joined into one strip with the outline border,
  rounded at the ends, the pressed one in `--bg-focus`. The Calendar view buttons (a CardMenu) and previous /
  today / next use it. `.go-segments` stays the pill of the ExtJS buttongroups (Modules, ACL overview).
- **Calendar**: the sidebar picker is GOUI's datepicker with `showWeekNbs: false`: no week column, 34dp round days,
  today outlined, the selected range filled in `--fg-main`, rounded at its ends (`head` / `tail` cells). The add
  button is a plain icon button and the period title 20sp, as in GOUI. Left as is: the picker header (classic has
  month and year dropdowns, neo previous / title / next) and the year in the period title in the secondary colour.
- **Start page portlets** (`resources/scss/go/shared/_portlet.scss`): classic `x-portlet` is a `--bg-mid` card with the
  z1 shadow, a 1px `--fg-divider` border (owner request, not in classic; Compact: the border without the shadow) and a
  1.2rem radius on a `--bg-low` page, the title 18sp regular without an icon, no divider (neo keeps
  its panel header's line above the body, none when collapsed), the body white. `.go-portlet` needs `.go-start-page` in front: neo's `.neo-container` background loads later and has
  the same specificity (the card background never showed). Left as is: the header tools (classic: collapse,
  settings, close; neo: settings, refresh and a menu to move or close, as neo has no drag and drop of portlets).
- Not changed, seen on the way: checkbox labels are `--fg-secondary-text` in neo (`--neo-checkboxfield-color`),
  `--fg-text` in classic ExtJS; History's "Actions" / "Types" are GOUI `h3` (20sp) in classic, `.go-toolbar-heading` in neo.

## Module cards in other modules' details: detailCards (2026-12-11)

`src/detail/ModuleCards.mjs` (`GO.detail.ModuleCards`) replaces the classic `Ext.override` of a detail's
`addCustomFields()` (sf/ares added its ARES card to the contact detail that way). A module registers a card class per
entity: `detailCards: {Contact: () => import('./view/ContactCard.mjs')}` (default export). `GO.detail.Panel` puts a
`moduleCards` container below its `customFields` card (without one, below the body) for its `entityName`, and the
address book's `ContactDetail` below its custom fields; both call `setEntity(entity, id, record)` on every shown
record, also a reload of the same one, and `(null, null, null)` when none. The card hides itself when it has nothing
to show. Only modules the user has access to add cards; a card whose code fails to load is left out, one whose
setEntity() throws or rejects is hidden (both logged), and neither stops the other cards or the host.

## System settings card layout (2026-12-14)

- **A list fills its card**: unless a card holds other panels, its grid or list takes the card's full width and
  height (Users, Groups, Custom fields, Default permissions, OAuth 2.0, Manage system tasks, Tools, module lists).
  No `max-width` on a list; an `ActionTable` in a card gets `flex: '1 0 auto'` (not `1`: neo makes that `1 1 0%`, the table shrinks and clips its rows) (fills the card, grows past it with its rows,
  the card scrolls). Forms are full width as well (no `max-width` on a card's fieldsets): a list inside a fieldset next to
  fields (AI Router, ESG, Bitwarden) stretches with it.
- **List card edge to edge** like Users: `.go-entity-list-panel` has no padding, intro and toolbar are padded
  `1.6rem`, the table has only a top line. A list in a fieldset next to fields keeps its frame and grows up to
  `26rem` (GO 26 `dp(260)` / `300` fixed heights), then scrolls inside. A card of tabs has no padding; a form tab is
  padded `2.4rem`. Skill: `go:neo-settings-card`.
- **Two-line rows**: a grid whose name cell has a second line (Users: user name, Groups: members) sets
  `rowLines: 2`, else the second line is cut.
- **Add button of an `EntityListPanel`**: with `addText` it is a flat button leading the toolbar (classic tbar
  "Add", after an optional `toolbarTitle`), not primary; the icon-only add stays at the right.
- **A button in a fieldset** (`go-systemsettings-action`) needs `flex: 'none'`, or the column flex box shrinks it.
- **Disabled text fields** look disabled (grey input, `--bg-low`, secondary text), as GOUI's opacity .6: a combo
  disabled by a missing module (Address book automatic e-mail linking without savemailas) must not look usable.
- **One loader** (`resources/scss/go/shared/_loading.scss`, global): the page before neo starts (`Neo.php`
  `.go-boot`), `.go-loading` cards (Viewport, MainView) and every neo load mask (`isLoading`, store masks) show the
  same GO ring with "Loading...". Don't style a mask's spinner per component: the theme replaces neo's
  `loadingSpinnerCls` node with the ring.

## Swipe actions on a list (2026-12-15)

`GO.list.plugin.SwipeActions` (`src/list/plugin/SwipeActions.mjs`) on a `Neo.list.Buffered` whose `itemConfig`
is a `GO.list.SwipeItem` subclass (`src/list/SwipeItem.mjs`, fill `paintFront(front, record)`). A grid gets it
through `phoneList` (Phone list below); demo `src/dev/demo/MobileList.mjs` (`#dev/mobilelist`, admins with the
debugger on).

- `leading` / `trailing` actions `{text, icon, color, handler, confirmText, fullSwipe, disabled}`, index 0 at the screen
  edge. `confirmText`: first tap widens the button, second runs it (delete). `fullSwipe` only for undoable
  actions (archive): past `fullSwipeRatio` of the width the edge action is armed and runs on release.
  A handler that returns `{message, undo}` gets a Toast with Undo. `disabled` (Boolean or `record => Boolean`):
  the button shows grey and dimmed (`go-disabled`, `aria-disabled`), a tap leaves the row open and runs nothing,
  a full swipe does not arm. A predicate is never called without a record (that counts as disabled).
  `text` and `icon` may also be `record => String` (e-mail: Mark as read / Mark as unread by `record.seen`); a row
  without a record (recycled) shows neither. The function is read when the panel paints, so a closed row shows the
  record's current state the next time it opens.
- Release snaps open at half the panel or on an outward flick (> 0.3 px/ms), else closed; a pan on the open
  row moves it from where it is; a tap elsewhere closes. While a row is open, a tap does not fire `itemClick`
  and does not select (the plugin wraps the list's `onItemClick()` and `getInteractiveItemIndex()`).
- It extends neo's `Neo.list.plugin.SwipeActions` (one trailing action, auto-commit) only for its row binding
  checks (`getBinding()`, `getBoundRecord()`): an action never runs on a recycled row that shows another record.
- Plugin `ntype`s must start with `plugin-` (`getPlugin()` prefixes the name): `plugin-go-list-swipe-actions`.
- The gesture dies when the touched DOM node is replaced: `SwipeItem` keeps stable vdom (buttons built once
  per action list, then only styles and texts change); a `paintFront()` must not use `html`.
- Touch only; test with trusted touch events (Playwright + CDP `Input.dispatchTouchEvent`, `hasTouch`), a real
  phone or DevTools device mode + reload. Re-measure row positions before each tap: the demo's log grows and
  pushes the list down.

## Action sheet: GO.list.ActionSheet (2026-12-16)

A phone's menu (`src/list/ActionSheet.mjs`, `list/ActionSheet.scss`): the items slide up from the bottom edge over a
dimmed mask; a tap outside, Escape or an item (after its handler) closes it. Items are `GO.menu.List` items, so a
module swaps `MenuList.showAt({target, items})` for `ActionSheet.show({appName, windowId, items})`. Demo: More on a
leftward swipe in `#dev/mobilelist`; spec `e2e/mobileList.spec.mjs`.

- It is a floating root `GO.menu.List` (role `menu`, arrow keys, the focus moves in and, as in the menu, back to the
  opener's component on close) with
  `position: fixed` along the bottom; the menu's `width: max-content` needs `width: auto` there.
- The mask is a separate floating component (z-index 1099 under the sheet's 1100) in the body: the menu's outside
  mousedown closes the sheet and the mask stays 300ms longer, so the closing tap selects nothing under it; after
  Escape or an item it goes at once (a dialog the handler opens is not under it). A shown floating component keeps
  its DOM on a plain `destroy()`, and a mount in flight inserts it after `destroy(true)`: `ActionSheet.dropMask()`.

## Phone list: GO.grid.GridPanel phoneList, GO.list.ListTile (2026-12-16)

A grid shows a `GO.list.PhoneList` (`src/list/PhoneList.mjs`, a `Neo.list.Buffered`) instead of its header and rows
while its window is at most `PHONE_WIDTH` (576px) wide. Default (2026-12-16) for every grid with `navigateOnRowClick`
that is not `autoHeight` (so every `EntityList` center grid, not link cards); others opt in with `phoneList: {...}` or
`true`, `phoneList: false` keeps the table. Own tile: notes (`view/Main.mjs`), address book (`contactTile()`, swipe
Call/Edit and Delete; Call goes through `phoneClick()` with `getTileId(record)` as the menu target); demo `#dev/mobilelist` (contacts with
avatars, 2/3 lines); spec `community/notes/views/neo/e2e/notesPhone.spec.mjs`.

- Without `tile` the row comes from the grid's columns (`columnTile()`, `src/list/columnTile.mjs`, read on every
  paint from `allColumns`; `refreshRows()` (names loaded) and column changes repaint the tiles): title and subtitle
  = the first two visible columns with a header text and a non-empty value, trailing = the first `datecolumn`, or
  ISO date value, through `shortDate()`, leading = the first GO avatar a renderer draws (`avatarHtml()`, read back by
  `avatarFromHtml()`). A cell renders through the grid's neo column instance (class renderers: number, valuta,
  `htmlValue`; the real `rowIndex`), its HTML becomes `plainText()` without avatars and `go-icon` ligatures (an
  avatar + name cell gives both); a renderer that throws falls back to the raw value. Check, selection, action
  (`actionColumn()`) and ⋮ columns are skipped. `lines: 2`, no swipe actions (opt-in). Test
  `tests/columnTile.test.mjs`; all-modules smoke `e2e/phoneListModules.spec.mjs` (390px: list shows, the first tile
  has a title, a tap changes the hash or replaces the list with the detail, no console error, also for skipped
  modules; `NEO_PHONE_MODULES=notes,tasks` limits it, also to a module another one replaces in the menu (community
  tasks next to amd tasks); the failing modules are listed in the annotations / stdout and are soft failures; `TILE_SLOTS`
  names the slots a module's own tile must show, `NO_OPEN` the lists whose tap need not open anything (history)).

```js
phoneList: {
    lines   : 2,                                   // 2 or 3: one row height for all (dp(56) / dp(72))
    section : (record, list) => 'A',               // optional: a header above each new section, null = none
    tile    : (record, list) => ({title, subtitle, subtitleIcon, body, trailing, leading}),
    leading : [...], trailing: [...]               // GO.list.plugin.SwipeActions actions
}
grid.getPhoneList()?.set({lines: 3});              // repaints; refreshTiles() when names `tile` reads changed
```

- Rows are `GO.list.ListTile` (`src/list/ListTile.mjs`, a `GO.list.SwipeItem`): `leading` an avatar
  `{name, blobId, color, icon, square}` (as `avatarVdom()`; `square: true` adds `go-avatar-square` to the photo and the
  initials/icon avatar: a slightly rounded square, `--neo-radius-small`, for organizations in the address book tile;
  only the phone list, the grid and the detail stay round) or an icon name; title + `trailing` (short date) on line 1,
  `subtitle` (with `subtitleIcon`), `body` only with `lines: 3`; one line each with an ellipsis. Empty slots get
  `removeDom`; the nodes are built once, so a swipe survives recycling. Escape hatch: `itemConfig: {module: MyTile}`
  with a ListTile subclass that overrides `paintFront()`.
- `watchPhone()` finds the viewport of a floating dialog (parent `document.body`, no viewport above it) by its
  `windowId` (2026-12-19), so a grid with `phoneList` in a dialog switches too; before, it never got a phone state.
- RecipientPicker (2026-12-19) on a phone: full screen (`go-recipient-picker-phone`), each tab a phone list whose
  `phoneTap` ticks / unticks (`picked` per tab, outlives searches, filters and tab switches; the tick replaces the
  avatar in the tile), "Add selected (n)" adds the ticks of every tab (`addPicked()`, list tabs through their members),
  singleSelect picks on the tap. Groups / address books / filters show instead of the list behind "Filter"
  (`go-recipient-picker-filtering`), the active filter as a chip button that clears it. Desktop unchanged (grid
  selection of the active tab). Specs `e2e/recipientPickerPhone.spec.mjs`, `tests/recipientPickerPhone.test.mjs`.
- The switch lives in the grid (`initPhoneList()`, `setPhone()`): the list is one more item of the neo grid
  container and the class `go-grid-phone` hides the other items (`list/PhoneList.scss`), so the grid keeps its store,
  selection model, events and references; module code keeps talking to the grid. `watchPhone(component, fn)` in
  `util/device.mjs` follows the viewport's width (not `Neo.plugin.Responsive`, which attaches twice).
- A tap selects the record in the grid (`selectTraitRecords()`, so `selectionChange`), then fires the grid's
  `phoneTap` {record} and, with `navigateOnRowClick`, `navigate`. Not `rowClick`: neo's grid selection model listens
  to the grid's rowClick and would toggle the row off again. `phoneTap` lets a module show the already selected row's
  detail again (email, files, maildomains), open a folder (files; its selectionChange skips a folder on a phone) or
  an entry's changes (history). A scrollLoad store loads more 5 rows before the end, also for a grid
  with `showMore` (no button in the list). The grid's empty state (`go-grid-empty` pseudo elements) shows over it.
- On a phone the row's selectionChange can arrive after `navigate` (selectRow() is async): a spec that goes back to
  the list right after the detail opened must retry (`expect(...).toPass()`), else the detail opens again.
- Format helpers for tiles: `shortDate(value)` (today the time, this year day + month, else the date) and
  `plainText(content, type)` (HTML / Markdown to one line, worker-safe, like PHP `Note::getSearchDescription()`;
  Markdown by regex for the common marks).
- Notes: subtitle = the first 100 characters of the content, encrypted content (`isLocked()`) shows a lock and
  "Content is encrypted"; the notebook as third line only with more than one notebook checked; Delete (confirm on
  the button, no dialog) on a leftward swipe, Edit on a rightward one (disabled without write access or for a
  legacy-encrypted note).
- Own tiles (2026-12-16, where the column tile was poor or the grid had no phone list): addressbook (`contactTile`:
  avatar with photo, name as sorted, organizations else the first e-mail; `loadNames()` repaints through
  `refreshRows()`), tasks (`taskTile`: done circle, title, progress · %, an alarm when overdue, due date, the list as
  third line; "Completed" on a rightward swipe), email (`messageTile`, opted in: sender + date sent, subject with an
  unread / flag / clip mark; the avatar is the sender's contact photo (not in sent items and drafts, whose `from` is
  the recipient), looked up only while the grid is a phone list: one `Contact/query` per page by the `sender`
  addresses with `permissionLevel` write as the classic message view, cached per address (a failed
  lookup is asked again on the next load), only with the addressbook module; no body preview: the legacy list has headers only; Delete on a leftward swipe), files
  (`fileTile`, opted in: type icon, name, size, modified), history (`LogEntryGrid.phoneTile`), maildomains (domain +
  description) and zpushadmin (user, device type · status, last attempt). The default stays for the rest; calendar,
  site and marketplaceserver have no list grid with a detail.
- Selection model `GO.list.ListModel` (`beforeSetSelectionModel()`, as `GO.list.TextList`): neo 14.2 selects by the
  item selector, so with neo's own model a tap on an open swipe row selected it; SwipeActions makes
  `getInteractiveItemIndex()` skip the open row and GO.list.ListModel honours it (`tests/phoneList.test.mjs`).
  Specs: `notesPhone.spec.mjs` (also the tap on an open row) and `e2e/mobileList.spec.mjs` (demo: avatar, 2/3 lines,
  both swipe sides, scroll loading).
- Pull to refresh (2026-12-16): neo's `Neo.list.plugin.PullToRefresh` on every phone list. The list's `refresh`
  handler: a store that never loaded loads, one whose last load failed (`JmapStore#loadFailed`) reloads through
  `pushReload()` (keeps unsaved edits); else `client.checkState(store.watchedTypes)` sends `<Entity>/get {ids: []}`
  per type and fires the push's `stateChange` for a moved state (skipping a type a push moved meanwhile; rejects when
  no type could be read), the store reloads (`pushReload()`) and the pull waits until `store.pushLoad` settles and
  no newer push reload replaced it. The ring (`go-phone-pull`, the GO loading ring on a raised disc) is an item of the grid
  next to the list, not in the list: Buffered rebuilds the list's vdom children. Specs: `notesPhone.spec.mjs` (push
  stopped with `stopPush(browser, page)` from `e2e/neuralLink.mjs`, a note made by API shows after the pull),
  `tests/clientCheckState.test.mjs`.
- Sections (2026-12-16): `phoneList.section: (record, list) => String|null` puts a header (the string) above every row
  whose section differs from the previous record's (`sectionHeaders()`); null / '' shows none, so a list not sorted
  by the key returns null. Generic: letters, dates, states. `Neo.list.Buffered` knows one `itemHeight` and recycles
  rows, so headers are not extra store records: the first row of a section is a taller `li` (`createPooledItem()`:
  height + `headerHeight` (dp(32)), the band as inline `padding-top`, the text from `data-section` painted by
  `.go-phone-list-section-start::before` in `PhoneList.scss`); the tile below keeps the card height, its swipe and
  tap. Buffered's index × itemHeight math is replaced by `rowOffset()` (headers above a row, binary search over the
  sorted header indexes): `rowTop()` / `rowAt()`, `createSpacer()`, `captureScrollAnchor()`,
  `restoreScrollAnchor()`, `getMaxScrollTop()`, `scrollToIndex()`, `calculateMountedRange()` (hands the parent the
  scrollTop of the same row without headers). An upgrade of neo that changes those methods must be checked here.
  `updateSections()` reads all sections again on a load (also the sort reload), a filter, a record change (a changed
  header rebuilds the rows), a store change, `refreshTiles()` and construction. No sticky header of the current
  section (Buffered rebuilds the list's vdom children, so an extra child would need its own overlay item in the
  grid). Address book: `contactSection(contact, store)` (`ContactGrid.mjs`) = the index column's letter (name, or
  last name when sorted by last name, not for organizations), null unless sorted by a name; used by the column and
  the phone list. Tests `tests/phoneList.test.mjs`; spec `addressbook/views/neo/e2e` (390px).
- neo 14.2 gives a DOM node one pan policy, that of its first `pan:start` listener, and only one component claims a
  touch's pan. PullToRefresh (pans only at the scroll start, `atScrollStart`) therefore comes before SwipeActions,
  and the swipe's pan listeners are added to the list's parent too (`addParentSwipe()`): on a scrolled list the
  list does not claim, the parent does and the events reach the same plugin. With SwipeActions first the pull is
  a native scroll (`pan-y`) and never reaches the plugin; without the parent a scrolled list does not swipe
  (`mobileList.spec.mjs` checks it).
- System settings lists (2026-12-19): a grid in a dialog has no viewport above it, so `watchPhone()` takes the
  viewport of the component's window (`ntype: 'viewport'`, same `windowId`); before that no grid in a dialog ever
  switched. Entity grids (`entityActions`) without `navigateOnRowClick` open their dialog on `phoneTap` (the desktop
  double click); the row menu goes on a swipe action calling `showRowMenu(record, getPhoneList().getTileId(record))`.
  A grid sized by `fitToRows()` fits its tiles (`heightForRows()` uses the list's `itemHeight`, `setPhone()` refits).
  `GO.list.ActionTable` opts in with `phoneList` (`true`: title and subtitle from the first two text columns;
  `{tile, actions, lines}`: the tile gets the caller's record); its actions become trailing swipe actions firing
  `action` with the tile as `target` (hidden ones disabled), a tap fires `rowDoubleClick`. `EntityListPanel` has
  `phoneList: true` by default, so every module card built on it (API keys, OAuth, comments labels, DAV, IMAP/LDAP
  authenticators, OIDC, WOPI, system tasks with its own tile) shows tiles. Own tiles: Users (avatar, name, user name,
  last login or "Disabled"; swipe More = the row menu), Groups (members; swipe Delete), custom fields (entities;
  field sets and fields with database name · type, all row actions as swipes), Default permissions; Auth allow groups
  uses the column tile. Left as tables (check-box editors, matrices, sort lists): group module rights
  (`GroupRights`, `GroupModuleGrid`), `SharePanel`, custom field export, module sort, ACL overview. Spec
  `e2e/settingsGridsPhone.spec.mjs`, test `tests/actionTablePhoneList.test.mjs`.
- Every grid (2026-12-20, owner: "system-wide"): `phoneList` null is on for every `GO.grid.GridPanel`; the list is
  made at once for `phoneList` / `navigateOnRowClick` grids, lazily on the first phone report for the rest (a desktop
  grid adds only the width listener). `autoHeight` grids (link cards, detail grids) size to their tiles through
  `PhoneList.heightForCount()` (rows, section headers and the gap below the last card) plus a visible footer, keep the
  "Show more..." footer visible below the tiles (`.go-grid-footer` is not hidden in `go-grid-phone`; the list is
  inserted before it) and don't page on their own when they have "Show more..." (every tile is mounted, so the
  near-the-end loader would load all pages). `ActionTable` is on unless a column is a check box (an editor). The
  multiselect field (group members, user groups) shows tiles too from its `rowData()` ({name, description, avatarId,
  icon}; UserGroupGrid gives the first members through `groupRowData()` of SharePanel): a tap checks or unchecks, a
  checked row shows `check_circle` instead of its avatar (as RecipientPicker). A multiselect field with more columns
  than name and check (sync books' default star) keeps its table. Explicit `phoneList: false`, each with its reason:
  SharePanel (level per group), GridField (cells edited in place), GroupModuleGrid and GroupRights (check box matrices),
  import ColumnSelectDialog, custom field ExportDialog and multi_instance InstanceDialog (check boxes choose), module
  sort (drag order), ACL overview (matrix). Gantt and Scheduler are not GO grids. A phone list without swipe actions
  of its own gets `defaultSwipeActions()`: one per `actionColumn()` (its handler gets the tile id as the button) and
  "More" for a `rowMenuColumn()` (`showRowMenu()` with entityActions, else the grid's `cellClick` of `rowMenu`, as
  DomainGridCard listens); leading, one per column with `goSwipe: {text, icon}`, which fires that column's
  `cellClick` (the tasks `complete` column: the Tasks portlet and task link cards complete a task with a swipe
  right). A tap selects the row, fires `phoneTap`, then: `navigate` with `navigateOnRowClick`; else,
  when the module has no `phoneTap` listener (`GridPanel.hasListener()`), `tapAsDoubleClick()`: `rowClick` and
  `rowDoubleClick` {record, data: {path: [], currentTarget: tile id}} as a desktop double click, without the selection
  model's rowClick listener (it would toggle the row off again; it is put back first). So every module grid keeps its
  row action (portlets, pickers, amd/sf grids) without code of its own; a module with a different phone action
  listens to `phoneTap` (asked before the event fires, a `once` listener is gone after it) (files, email, maildomains, RecipientPicker, LogEntryGrid, the multiselect field). neo has no
  public hasListener: the helper reads its private `Symbol('eventMap')`, guarded by a test. GridPanel can't override
  Observable methods (`addListener`, `on`): neo copies the mixin onto every class prototype over them. The selection
  model's listener comes back with `order: 'before'` (it registers with the view, before module listeners);
  a `listeners` config rowClick of the grid itself then runs after it. AnnouncementsPortlet and RssFeedGrid keep their tables
  (feeds read in full; a tile cuts them to a line). The Calendar portlet gives its own tile (the Time column's time:
  `columnTile()` formats a timestamp as a date). `goSwipe` takes `disabled(record)` like any swipe action (a
  read-only task).

## Touch scrollbars (2026-12-16)

On a touch device (`body.neo-has-touch`; `neo-theme-go` sits on `<body>` itself, so write `body.neo-theme-go.neo-has-touch`, never `body.neo-has-touch .neo-theme-go`) scrollbars are 16dp with a 4dp transparent thumb border:

- Grid: neo's own `.neo-grid-vertical-scrollbar` (framework 40px grab bar) is overridden in `resources/scss/go/grid/Container.scss`. It overlays the row end, the rows reserve no room for it, so it has `pointer-events: none`: a tap on a row ⋮ reaches the row, the bar only shows the position and the rows scroll by swipe (it cannot be dragged, also with a mouse on a touch laptop).
- Native scrollers (detail, editors, textareas): rules `:where(body.neo-theme-go.neo-has-touch) ::-webkit-scrollbar` / `::-webkit-scrollbar-thumb` in `resources/scss/go/shared/_layout.scss` (specificity 0-0-1, the `:where()` adds nothing); they set no `display`, so a scroller that hides its bar with `display: none` stays hidden. The thumb colour falls back to `color-mix()` of `--fg-text` at 45% because the grid sheet with `--neo-grid-scrollbar-thumb-color` loads per component.
- `scrollbar-width: thin` or `none` makes Chrome ignore `::-webkit-scrollbar` (`auto` keeps it): the tab header bar (`go/tab/Container.scss`, `thin`) stays thin on touch. Don't set it on a scroller that should get this look. Not covered: Firefox (no `::-webkit-scrollbar`), iOS Safari native bars (may stay overlay), the FilePreview iframe.

## Link cards: GO.links.LinkGridCard (2026-12-16)

The link cards of a detail view are grids, as in 6.8/26 (ExtJS `go.links.DetailPanel`, `TaskLinkDetail extends
TaskGrid`), not HTML lists. `src/links/LinkGridCard.mjs` is a `GO.detail.Card` around a `GO.grid.GridPanel`:

- 5 rows, then "Show more..." (`pageSize`, ExtJS `limit: 5`); the grid sizes to its rows (`autoHeight`).
- Hidden without rows; the title carries the count of all, "Links (6)" also while 5 show (classic badge).
- An `autoHeight` grid with `showMore` loads more only on "Show more..." (GridPanel skips its scroll loading:
  its end is always in view), and a grid sized to its rows (`autoHeight` / `fitToRows()`) hides the footer and
  leaves it out of its height while there is nothing more. A click on a `.go-check` (task complete) no longer fires
  `navigate`.
- A row click opens the item (`openRecord()`); the ⋮ of each row (`GridPanel.actionColumn`) shows `menuItems()`:
  Edit (`mayEdit()`, `editRecord()`), Unlink (`unlinkRecord()`), Open. `onAdd` adds "Add" to the title row.
- The card's `watch` entities reload it; the grid's store watches nothing itself. A push for the same entity
  reloads the rows shown so far (`keepCount`), another entity starts at 5 again.

A module card names its grid and filter:

```js
class JobLinkCard extends LinkGridCard {
    gridConfig() {                       // GridPanel configs: columns, store, a grid class (module), groupBy…
        return {columns: [...], store: {entity: 'AmdPmsJob', properties: [...]}, hideHeaders: false}
    }
    linkFilter({entity, entityId}) {return {link: {entity, id: entityId}}}
    openRecord(record) {openEntity(this, 'AmdPmsJob', record.id)}
    editRecord(record) {...}
    unlinkRecord(record) {...}           // ask (links.mjs confirmUnlink()), then destroy the Link
}
```

`gridConfig().store` is a JmapStore config (`module` defaults to JmapStore); `pageSize`, `scrollLoad` and `watch`
are set by the card. Headers are hidden by default (the link rows of 26 had none); a module grid with columns sets
`hideHeaders: false`. Subclasses in core: `GO.links.DetailPanel` (the core Link entity with its target's Search
record as `to`: name over description, date; extra Link filters in `filter`, e.g. calendar "Upcoming
appointments"), `GO.links.LinkDetail` (all links, a group header per type, `excludeEntities` as a server-side NOT
filter so paging counts the rest). Tasks: `TaskLinkCard` puts the module's `TaskGrid` in (`COLUMNS`, `taskStore()`
exported from TaskGrid.mjs; list, progress and categories hidden as in classic). Tests `tests/linkGridCard.test.mjs`.
`links.mjs` `renderLinks()` / `onLinkListClick()` remain for the LinkBrowser list only.


## Load masks: the classic veil and text (owner decision 2026-12-17)

Masks look like the classic client: a translucent grey veil over the content (the content stays visible, clicks land
on the veil) with the text in a centred box: "Loading...", "Saving...", "Deleting...", "Sending...". Not the opaque
layer neo draws by default.

![Note dialog saving, light](images/neo-load-mask-light.png) ![Note dialog saving, dark](images/neo-load-mask-dark.png)

- **API: neo's `isLoading`, with a text.** `cmp.isLoading = t('Saving...')` masks the component, `false` removes it.
  `true` (no text) shows the GO ring on the veil without a box: give core and module masks a text. Clear it in a
  `finally` (success and error), guarded by `isDestroyed`. A mask set after a delay only removes its own mask
  (`loadMasked` flag), never another one (`GO.grid.GridPanel` loadMask, `GO.detail.Panel` load vs "Deleting...").
- **One request under a mask: `withMask(cmp, t('Loading...'), () => request())`** (`src/util/withMask.mjs`): sets the
  text, clears it in `finally`, only when the mask is still its own; overlapping calls on one component (tree levels
  loading at once) keep it until the last ends. Modules use it for the classic `GO.request({maskEl})` and tree loader
  masks.
- **Theme**: `resources/scss/go/shared/_loading.scss` under `.neo-theme-go`, for `.neo-load-mask` and
  `.neo-store-load-mask` (StoreLoading, also with items: the veil instead of neo's corner indicator). Veil
  `color-mix(--bg-dim 50%, transparent)`, as the dialog's modal mask (classic `.ext-el-mask` is `--bg-dim`), box on
  `--bg-low` with a `--fg-line` border, radius and shadow (classic `.ext-el-mask-msg`), `cursor: wait`. The GO ring
  stops with `prefers-reduced-motion`. `dialog/Base.scss` keeps a masked dialog `position: fixed`.
- **Tests**: `tests/loadMasks.test.mjs` (text while it runs, removed on success and on error, per core container),
  `e2e/loadMaskVeil.spec.mjs` (a note dialog saving against a slowed `Note/set`: veil translucent, "Saving..." box
  centred, a click on a field hits the veil, light and dark; `NEO_SCREENSHOTS=<folder>` saves the two pictures above).

### Core masks: ExtJS vs neo

| ExtJS (GO 26) | Text | Trigger | neo |
|---|---|---|---|
| form/EntityPanel.js:58 | Loading... | go.form.Dialog loads | `form/EntityPanel.mjs` `isLoading` |
| form/EntityPanel.js:167 | Saving... | go.form.Dialog submit | `form/Dialog.mjs` submit() (every entity dialog, UserSettingsDialog) |
| windows/TabbedFormDialog.js waitMsg | Saving... | legacy dialog submit | `dialog/TabbedFormDialog.mjs` submit() |
| form/BatchEditDialog.js:117 | Saving... | batch edit | `form/BatchEditDialog.mjs` save() |
| grid/GridPanel.js loadMask | Loading... | store load | `grid/GridPanel.mjs` loadMask, after 300 ms |
| grid/GridTrait.js:428 | Deleting... | delete rows | `data/destroyEntities.mjs` (grids, details) |
| panels/DisplayPanel.js:471 (GOUI DetailPanel spinner) | Loading... | detail load | `detail/Panel.mjs` load(), after 300 ms (`LOAD_MASK_DELAY`) |
| (no mask in ExtJS) | Loading... / Saving... | settings load / save | `systemsettings/Dialog.mjs` |
| systemsettings/NotificationsPanel.js:109 | Sending... | test mail | `systemsettings/NotificationsPanel.mjs` sendTestMessage() |
| smtp/AccountDialog.js:115 | Sending... | test mail | `smtp/AccountDialog.mjs` sendTestMessage() |
| license/LicenseDialog.js:65,94 | Saving... | save / decline | `license/LicenseDialog.mjs` save() |
| users/UserDefaultsWindow.js:177 | (none) | save | `users/UserDefaultsWindow.mjs` submit(), "Saving..." |
| users/SelectDialogPanel.js:159 | Loading... | "add all" | `view/RecipientPicker.mjs` addAll() |
| defaultpermissions/ShareWindow.js:49,82 | Changing permissions... | Acl/reset (page) | `defaultpermissions/ShareWindow.mjs` reset(); submit() "Saving..." |
| customfields/EntityPanel.js:77 | Importing... | import field sets | `customfields/EntityDialog.mjs` importJson() |
| customfields/EntityPanel.js:462,472 | Deleting... | delete field (set) | `customfields/EntityDialog.mjs` remove() |
| modules/SystemSettingsModuleGrid.js:10 | Loading... | module list | `modules/SystemSettingsModuleGrid.mjs` load() |
| modules/SystemSettingsModuleGrid.js:305-497 | Saving... | enable, install, uninstall | `modules/SystemSettingsModuleGrid.mjs` busy() (until the list reloads) |
| import/ColumnSelectDialog.js:166 | Saving... | export preset | `import/ColumnSelectDialog.mjs` savePreset() |
| import/CsvMappingDialog.js:243,567 | Loading... / Importing... | mapping, import | `import/CsvMappingDialog.mjs` setStatus() (footer text and mask) |
| util.js:495 | Exporting... | export (page) | `export/exportEntities.mjs`: the owner while the ids load and the server takes the job |
| util.js:569 | Importing... | direct import (page) | `import/importFile.mjs`: the owner while Entity/import runs |
| permissions/AclOverviewGrid.js:40 | (loadMask) | load | `permissions/AclOverviewDialog.mjs` |
| login/UsernamePanel.js:126, BaseLoginPanel.js:54, ForgotDialog.js:52 | (none) / loading... | login, 2nd factor, forgot | `apps/go/view/LoginView.mjs`, "Loading..." on each form |
| usersettings/LookAndFeelPanel.js:371 | Loading... | reset state | `usersettings/LookAndFeelPanel.mjs` resetState() (until the reload) |
| MainLayout.js:1025 | Loading... | demo data (page) | `apps/go/view/MainView.mjs`: the main view |
| links/CreateLinkWindow.js:157 | Saving... | create links | none needed: the neo window closes at once, the caller links |
| AuthenticationManager.js:129 | Loading... | logout (page) | none: the page reloads to the login |
| systemsettings/GeneralPanel.js:129 | Exporting... | language export | not ported (community/dev) |
| form/KeyValueEditorGrid.js:57; legacy GO.request maskEl, multiselect Panel, UploadFile | Loading... | legacy | no neo counterpart; legacy module ports mask themselves |

Module masks (each module's own operations, e.g. addressbook export, files, e-mail, sf/amd dialogs) are follow-ups,
one card per repository: core-repo modules, sf, amd. A module that sets `isLoading = true` today shows the ring on the veil and should pass its classic text.

## View layouts: hide and order detail cards and fields for everyone (2026-12-19)

Owner decisions (card 20261212-024910): one layout per view for everyone (Odoo Studio-like), edited by admins and
by users with the `mayManage` right of the view's module; **no user layer** (users can't change it); groups later,
with Odoo semantics (shown if any configuring group shows it). Presentation only, not a security boundary.

- Store: table `neo_view_layout` (viewKey = the view's className, layout JSON `{order, hidden, hiddenFields}`),
  `go\core\webclient\neo\ViewLayout`, `core/Webclient/saveViewLayout`; every client gets all layouts with
  `core/Webclient/getState` (`viewLayouts`) into `client.session.viewLayouts`, read by `src/ViewLayout.mjs`.
- Permission: `ViewLayout::mayEdit()` parses `GO.<package>.<module>.*` and checks the module's `mayManage`. Modules
  that replace the default rights (address book: `mayChangeAddressbooks`, notes, tasks, calendar) have no `mayManage`:
  their views are admin-only. A core view (`GO.detail.*`) is admin-only.
  The module must also be allowed by config.php `allowed_modules` (`go\core\Module::isAllowed()`, which
  `Module::findByName()` doesn't apply to legacy modules). **Some real detail classNames don't name their module**
  (`GO.comments.CommentDetail`, `GO.links.LinkDetail`): for them the manager path parses a wrong module and only
  admins can edit. Letting a view declare its module is a
  follow-up card. Test `tests/go/core/webclient/neo/ViewLayoutTest.php` uses `GO.legacy.files.view.FileDetail`.
- Limits (getState() sends every layout to every user, and a manager may name any view key of the module, even one no
  view has): 200 keys per list, 64 KB per layout, 1000 layouts and 1 MB of layouts in all; `save()` counts and sums
  under a named lock (`GET_LOCK` per database), so concurrent saves can't both pass.
- `GO.detail.Panel`: scroller items are keyed by `reference` (an item without one keeps its place after the item
  before it, `orderKeys()`), other modules' cards by className. Hidden = CSS class `go-layout-hidden` (not `hidden`,
  which subclasses set from their data); a hidden standard card does not load, except `files` (the toolbar's folder
  button follows its access). `layoutTitle` names a header-less card in the editor.
- Fields: `PropertyList.setCells(cells)` instead of `setHtml(cellsHtml(cells))`; a cell with `{field: 'key'}` in its
  4th entry can be hidden. Only keyed cells are hideable, so modules opt in per detail (Contact: Company card). The
  editor lists the keyed fields the detail has shown in this session (a field never rendered, e.g. empty, is not
  listed until it is).
- Editor: ⋮ Customize layout (also appended to a host's own ⋮ items) opens `GO.detail.LayoutWindow`: show/hide and
  up/down per card, show/hide per field; the detail previews (hidden items dimmed, class `go-layout-editing`). v2
  editor: "Layout editor v2" below.
- Not done yet (follow-up cards): group layer; hiding fields in dialogs (owner: hidden fields should not be fillable
  either); grid default columns; keys on the other details' cells; live update of other open clients (they get a
  saved layout with their next session load).

## Layout v2: field cards, `detailFields`, own cards (2026-12-20)

Engine card A; the editor (canvas, drag and drop, widths, own cards UI) is card B, the module sweeps C-E.

- **Declare fields once per entity**: ModuleRegistry `detailFields: {Contact: () => import('./view/contactFields.mjs')}`,
  default export an array of `{key, label(), value(record, panel), type, show(record, panel), cell, action}`; several
  modules may add fields to one entity (`ModuleRegistry.loadDetailFields(entity)`, cached, a key twice keeps the
  first). `value()` returns text, a number, `{html}` (trusted: the module escapes) or empty (no cell), or a promise of
  one (a lookup; `panel` holds what the detail loaded besides the record, e.g. ContactDetail `getAddressBookName()`).
  `type` `date` / `datetime` / `number` / `boolean` formats a raw value. `show() === false`: no cell. `cell: false`:
  the value's HTML as it is, without grid cell and label (icon lists, the name header). `action(record, node, panel,
  event)` runs on a click, Enter or Space on an element of the value with class `go-field-action` and
  `data-field="<key>"` (its `data-*` are `node.data`): one delegated listener on the detail's scroller, so a field
  keeps its action in any card.
  Cell flags (classic cells kept as they were): `keepEmpty: true` shows the cell with an empty value instead of
  leaving it out (classic templates that always showed a cell: invoice variable symbol); `cellLabel` is the cell's own
  label while the catalogue and the editor name the field by `label`: `false` leaves it out (a note under its card's
  title), `{html: '&nbsp;'}` keeps a blank one (classic second column of settings), text or a function as `label`;
  `cls` adds classes to the cell after `go-row-start` (`'go-stack'`). A stored card `fields` list does not remove a
  default field it lacks (that field goes after its predecessor as new): removing goes through `hiddenFields`. A field card is a `GO.detail.PropertyList` with
  `fields` (`isFieldCard`); another card's `fields` config (a grid's model) is left alone.
  A `cell: false` field is a block: it ignores span and row start. `value()` reads the record and panel methods
  (cached lookups), not state that an async `renderRecord()` sets: the fields render right after it is called. Actions
  get the record the card's values came from (`card.fieldsRecord`), so a reload that reorders a list can't redirect a
  click before the new values show. A declaration's `properties` are added to a detail's own `properties` list on
  `load()`.
- **Field card**: `{module: PropertyList, reference: 'companyCard', title, columns: 2, fields: ['IBAN', {key: 'notes',
  span: 12}, {key: 'x', rowStart: true}]}`. `GO.detail.Panel` fills it in `renderFields(record)` after
  `renderRecord()` (the detail no longer calls `setCells()` for it): cells as `cellsHtml()` writes them (`s<span> pad`,
  `go-row-start`), so a declared card looks as the hand-built one did; hidden without values. Another record empties
  the field cards at once; a value of a superseded record or layout is dropped (generation counter).
- **Layout format v2**: the v1 lists plus `cards: {cardKey: {columns 1-4, fields: [key | {key, span 1-12, rowStart:
  true}], title}}`. `GO.ViewLayout.resolveFields(cardKey, layout, {defaults, known, editing})`: stored fields win; a
  field placed in another card leaves its default card; a default field the layout mentions nowhere goes after its
  predecessor; unknown keys and `hiddenFields` are left out; span = stored, else the card default's, else 12 / columns.
  `saveLayout()` treats a layout as empty only when its lists are empty and `cards` has no key.
- **Own cards** `own-<1-999>` (with `title`, plain text): the panel creates a PropertyList field card per own card of
  the layout (`syncOwnCards()`, on construction and every preview) and destroys those the layout drops; a module card
  `reference` matching the pattern is not taken over (warning).
  A card may store `columns` alone: it keeps its default fields.
- **Server** (`ViewLayout::validate()`): at most 100 cards, 20 own cards (each in `order` once, never in `hidden`,
  every `own-<1-999>` key in `order` has a card), `title` only and always on own cards (trimmed, then 1-100 characters,
  no control characters), card and field keys match `[A-Za-z0-9_.:-]{1,190}`, `columns` and `span` are integers, a field
  key once in all cards, at most `MAX_KEYS` field keys in all; anything else is rejected.
- **Security**: a layout holds keys, spans and titles, never record values: every user gets it. A field shows only what
  the user got from the API (ACL checked there), so a declaration must not fetch around it. Labels, plain values and own
  card titles are escaped on output, in the detail and the editor; only `{html}` is the module's own responsibility. A
  removed field is presentation only: the API, exports and AI tools still return it.
- **v1 compatibility**: a layout without `cards` gives every field card its default fields minus `hiddenFields`; the
  v1 LayoutWindow keeps working (field cards register their fields, `registerLayoutField(key, label, cardKey)`). A detail
  without declarations behaves as v1. Custom fields are no declared fields: `DetailFieldsets` stays one card.
- **Porting a detail**: put its label / value cells in the entity's `detailFields` file (one declaration per cell, the
  expression unchanged: `x && [...]` becomes an empty value or `show`) and give the PropertyList `fields` and `columns`
  (12 / its most common span; other spans as `span`, `go-row-start` as `rowStart`). Tables, lists and other block
  content stay hand-built. Pilot: address book `view/contactFields.mjs` + `ContactDetail` (v1 keys kept, the e-mail,
  phone and address actions as field actions; screenshots before / after pixel-identical, light, dark and 390x844).
- **Lines look** (`look: 'lines'`, card 20261220-214938): a field card of a detail that shows `setLines()` today. The
  panel fills it with `setLines()` pairs (`fieldCardLines()`), so it keeps its `<dl>`; the layout orders and removes
  its fields (a removed field stays out also while editing: a line has no dimmed look), the editor shows its tiles full
  width without Columns, width button or ⋮ Width. `keepVisible: true`: setLines()/setHtml() leave `hidden` to the
  detail (a card whose header carries its own content, the task's title and status chip). Converted: tasks
  `TaskDetail` + `view/taskFields.mjs` (HTML and screenshots before / after identical, light, dark, 390x844).
- **Sweep notes** (core repo, card 20261220-202624): only grid cells convert (and `setLines()` cards in the lines
  look, above); zpushadmin `DeviceDetail` stays v1 (devices are Z-Push data, no entity: `renderFields()` never runs for
  them), and block HTML stays hand-built (calendar event, notes, comments). A record that is no entity (a virtual folder) gets no fields from `renderFields()`: the detail can
  override it and fill its card with `fieldCardHtml(cardKey, record, catalogue, defaults)` (files `FileDetail`).
  Entities that share a detail may share one declaration file (files: File and Folder).
- **Outside a detail panel** (card 20261221-000622): `src/detail/fieldCards.mjs` renders declared fields with the
  default layout and no panel: `fieldCardHtml(fields, {columns, fields}, record, context)` / `fieldCardLines(...)`;
  `context` is the `panel` argument of the fields' `show()` / `value()`. Use it for an entity's card inside another
  entity's detail (amd catalog product in a requisition item) and in tests, never `Panel.prototype` on a stub. The
  panel's `fieldValue()`, `fieldCardValues()`, `fieldCardHtml()` and `fieldCardLines()` delegate to the same module.

## Layout editor v2: canvas, catalogue, drag and drop (2026-12-20)

Card B of layout v2. `GO.detail.LayoutWindow` (popout, maximize, close; desktop only):

- **Canvas**: field cards show their fields as tiles in a CSS 12-column grid (`go-layout-span-<n>`): label, the shown
  record's value (`Panel.fieldValue()`, the same declaration; inert, in the detail's CSS scope), width, ⋮, remove.
  A `cell: false` field, and every field of a lines-look card, is a full-width tile without width. A placed key the user's catalogue lacks (a module they
  don't have) is a dimmed "Not available to you" tile: it can move or go, and the draft keeps it. Other cards are one
  row "Fixed content" with show/hide, up/down and drag; v1 keyed cells stay hideable rows under their card
  (`setCells()` registers them with `PropertyList.layoutCardKey()`).
- **Catalogue**: "Removed" (`hiddenFields`) and declared fields placed nowhere, filtered by the search. A removed
  v1 keyed cell or a saved key nobody shows has Restore only. Add goes to the end of the field card focused last.
- **Draft**: `src/detail/layoutDraft.mjs`, pure functions over the stored layout (`placeField`, `removeField`,
  `restoreField`, `moveFieldBy`, `setSpan`, `setColumns`, `moveCard`, `moveCardBy`, `toggleCard`). A move stores only
  the target card's field list (materialised from the resolved one, removed and unknown keys included); a default
  field stays a plain key (it keeps its default span); "Card default" clears a span.
- **Drag and drop**: the HTML carries the WS/DragDrop data attributes itself (no `enableDragDrop()`: the drop roots
  are elements inside one component). Two groups: `go-layout-cards` (canvas, vertical) and `go-layout-fields` (each
  card body `horizontal`, and the catalogue with one drop zone `go-layout-catalogue-drop`). One group does not work:
  a card dragged over a card body would meet the body first and be refused, the addon does not fall back to the outer
  root. Tiles carry their key in `data-record-id` (the drop's `source.recordId` / `targetRecordId`). The `goDrop`
  listener is registered once; a popped-out (or returned) editor only imports the addons in its new window
  (`afterSetWindowId`).
- **Keyboard**: Alt+Arrow through WS/HotKeys scoped to the canvas (`within`), so the browser's Alt+Left (Back) is
  prevented; it acts on the tile or card focused last. Arrows go between tiles, Delete removes, Enter adds from the
  catalogue. An `aria-live` status says where a field went.
- **Phone**: `GO.detail.Panel` follows `watchPhone()` into `phoneLayout`; `createLayoutMenuItems()` offers nothing on
  a phone and the ⋮ menu is rebuilt when it changes. An open editor stays open. The saved layout applies on a phone
  too: stacked cells follow the card's field order.
- Not in this card: "start a new row" (kept when stored).
- **Own cards UI** (card C): `New card` under the canvas, only when the entity declares
  fields and fewer than 20 own cards exist, asks a title (`GO.view.TextPrompt`, checked by `titleError()` as the
  server does) and adds `own-<lowest free n>` with 2 columns at the end of `order`. An own card's header has Rename and
  Delete instead of show/hide; default cards can't be renamed or deleted. Delete asks when the card stores fields, then
  removes its `cards` and `order` entries and puts all its stored keys (also ones the editing user lacks) into
  `hiddenFields`; `deleteOwnCard()` returns null when that would pass `MAX_KEYS` (200) and the editor says so without
  touching the draft. The draft functions are in `layoutDraft.mjs` (`addOwnCard`, `renameOwnCard`, `deleteOwnCard`); an
  empty own card shows in the editor only (the detail hides an empty PropertyList).

## Layout gap classes and min-height default (2026-12-19)

Repeat-fix finding #6 (owner remarks, "the same thing fixed many times"): ~120 `style: {gap: '8px'}` and ~50
`style: {minHeight: 0}` set by hand. theme-go (`resources/scss/go/shared/_layout.scss`) now carries both:

- **Gap**: `cls: ['go-gap-sm']`; the sizes `go-gap-xs`, `-sm`, `-md`, `-lg` are 4 / 8 / 12 / 16px (tokens `--go-gap-*`,
  px not dp, so swept screens stay pixel-equal). `!important`, because the inline style it replaces beat the theme's
  ~200 component `gap` rules (it also beats an inline `gap` or `layout: {gap}` on the same element: use one or the other). Other values ('0 8px', 20/24px, the 1.6rem fieldset step via `layout: {gap}`) stay as
  they are. In a class's static config add the class to its existing `cls` array (an instance `cls` replaces the
  class's own `cls`; `baseCls` stays).
- **min-height: 0**: a flex item that scrolls itself (`go-scroll`, inline `overflow`) needs none: the automatic
  minimum of a scroll container is 0 by the CSS spec, so delete such `minHeight: 0`. A growing fit-layout item of a
  vbox (inline `flex: <n> 1 0%`; not one with a `height`, which gets no inline flex) gets it from the theme. Any other item that must shrink (a plain vbox holding a grid or scroller): `cls:
  ['go-shrink']`. Not a default for every growing item: neo's Flexbox gives each item of an `align: 'stretch'` vbox
  `flex: 1 1 0%`, and rows of a scrolling form must keep their content height.
- Guard: `tests/layoutGapClasses.test.mjs` fails on an inline 4/8/12/16px gap or `minHeight: 0` in core src or a core
  module; e2e `e2e/layoutGapMinHeight.spec.mjs`. sf/amd modules are swept by their own cards.

## Combo lists line up with their field (2026-12-20)

- A combo's open list puts each row's text under the field's text, and its edges on the field's edges
  (`resources/scss/go/form/field/Picker.scss`). The inset is `--go-picker-row-inset`: 16px for an inline-label field
  (neo pads that input wider), dp(14) for other label positions (`GO.form.ComboBox` and `GO.form.LocalCombo` give
  their list `go-picker-label-outside` when the picker is created; a later `labelPosition` change keeps it). A combo
  built on neo's own ComboBox (filter FieldSet) gets the inline inset. "Create new: …" lines up the same way.
- An avatar list in a field without an avatar (ContactCombo, an unpicked PrincipalCombo) keeps the avatar where
  PrincipalCombo shows it once picked, so its name starts right of the field's text: there is no field avatar to match.
- A list with an avatar or icon before the text sets `--go-picker-row-start` for the row's start padding. PrincipalList
  (and ContactList, which shares its class) puts the avatar under `GO.PrincipalCombo`'s avatar and the name under its
  text: .2rem start, the field's 2.4rem avatar, .8rem gap.
- Guard: `e2e/comboListAlignment.spec.mjs` (avatar and plain combo of the task dialog, desktop and 390x844 phone,
  within 2px).
