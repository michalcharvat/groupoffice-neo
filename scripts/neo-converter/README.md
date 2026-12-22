# ExtJS to neo converter

Writes the skeleton of a port (dialogs, combos, columns, simple detail lines) with TODO blocks for the rest, and lists
what a later classic change means for a neo file. It does not replace porting by hand: behaviour, phone layout, push
and permission gates stay manual.

## Files and rules

`scripts/neo-converter/` (node, `acorn` from `www/views/neo/node_modules`, no new dependency):

| File | Does |
|---|---|
| `rules.mjs` | The rule table: xtype / `go.*` class → neo module and import, config key renames, keys dropped on purpose, base class → handler, TODO kinds |
| `convert.mjs` | `node scripts/neo-converter/convert.mjs <module dir> [--out <dir>] [--package amd]`. Parses each classic file (scripts.txt order), converts it by the rules and writes `view/<Name>.mjs` (`Module.js` → `Index.mjs`). Anything without a rule becomes a `// TODO(neo-converter) [kind] reason` block with the original code |
| `measure.mjs` | `node scripts/neo-converter/measure.mjs <package checkout> [--set a\|b\|all] [--json]`. Converts ports and links (set b: crew, pms, dms) and compares every config entry with the hand port (set a by a fixed file map, set b by file name; files without a match are left out of the comparison) |
| `delta.mjs` | `node scripts/neo-converter/delta.mjs <module dir> <classic file> [<rev before> [<rev after>]]` (without `<rev after>`: the working tree). What a classic change means for the neo file, config by config |
| `convert.test.mjs`, `port-check.test.mjs` | `node --test scripts/neo-converter/` (dialog, TODO, grid, detail, measure, delta, robustness; delta over two revs and in `neo-port-check.sh`) |
| `step2.test.mjs` | The rules of hardening step 2, one test each |
| `step3.test.mjs` | The skeletons of step 3, one test each |

Rules it has:

- **Base classes**
  - `go.form.Dialog` → `FormWindow`: `createFormItems()`; `properties` comes from the form's field names;
    `wrapperStyle` from `width`/`height`; `className` and `cls` follow the house naming.
  - `go.grid.GridPanel` → `Grid` subclass: `go.data.Store` becomes a `JmapStore` (entity, properties, sorters);
    `viewConfig.emptyText` becomes `emptyText` and `emptyIcon`.
  - `go.detail.Panel` → `GO.detail.Panel`:
    - XTemplate rows become `LinesCard` lines in `renderRecord()`. A row with `{field}`, `{a}, {b}` or a
      simple `{[values.x …]}` converts; a `<tpl if>` row or one that calls `Ext`/`this` stays TODO.
    - `addLinks()` / `addHistory()` / … become `cards`.
    - Toolbar buttons that core already builds (Edit, links, Print, Delete) are dropped, and Delete becomes
      `onDelete() {this.deleteRecord()}`.
  - `go.form.ComboBox(Reset)` / `go.form.Chips` → an exported factory, e.g.
    `export const portCombo = config => ({module: JmapComboBox, entity, …, ...config})`.
  - `go.Modules.register` → `ModuleRegistry.register({package, name, title, capability, mainView})`.
- **Form items**
  - `textfield`, `textarea`, `numberfield`, `hidden`, `xcheckbox`, `datefield` become neo fields with the house
    style: `labelPosition: 'inline'`, `flex: 'none'`.
  - A `fieldset` with a title becomes the core `fieldset()`. One without a title is flattened into its parent.
  - A local `combo` over an `ArrayStore` becomes a `SelectField` with options.
  - `formgroup` becomes an `ArrayField` of `ContainerField` rows with a remove button, followed by an Add button.
  - `new go.modules.community.addressbook.ContactCombo` → `JmapComboBox` over Contact.
  - The module's own combo classes and xtypes are found by scanning the module and become calls of their factory.
- **Keys**
  - Renamed: `fieldLabel` → `labelText`, `hiddenName` → `name`, `boxLabel` → `valueLabel`,
    `emptyText` → `placeholderText`, `itemId` → `reference`.
  - Translated: `allowBlank: false` → `required: true`; `allowDecimals: false` → `stepSize: 1`;
    `allowNegative: false` → `minValue: 0`.
  - `t('X', 'module', 'package')` → `t('X')` with the module's translator, and `dp(n)` → `n`.
  - `iconCls: 'ic-*'` → `icon` through the classic glyph map: 953 `ic-*` classes from the Paper theme's built CSS,
    plus the module's `themes/*/style.css` (neither module has one).
  - Dropped: `anchor`, `redirectOnSave`, `stateId` and `maximizable` (both kept on a `go.Window`), `stateful` and the combo plumbing
    (`triggerAction`, `mode`, `forceSelection` …).
- **Columns**
  - `header` → `text`, translated even when it is a plain string; `dataIndex` → `dataField`; `align` →
    `cellAlign`.
  - `checkcolumn` gets a check renderer. `datecolumn` gets a date-time renderer, aligned right.
  - A column `renderer` stays TODO.

### Grids, combos, dialog items and detail templates

| Rule | What it does |
|---|---|
| Grid `initComponent` | `Ext.applyIf` like `Ext.apply`; `var tbar = […]`, `var selModel = …`, `var actions = this.initRowActions()` are read where the config uses them; `this.editDialogClass = X` is the edit dialog. A local nobody reads stays a TODO |
| Grid `tbar` → `ListToolbar` | The grid becomes a container: core `ListToolbar` over a `Grid` (`reference: 'grid'`, `setGrid()` in `onConstructed()`). `tbsearch` filters → `searchFilters` (`'text'` → the Query filter, names → string filters, `modified`/`created(at)` → date ones); no tbsearch → `searchFilters: null`; items before `'->'` → `startItems` (`tbtitle` → `TableTitle`); Add (`ic-add`) → `endItems` + `onAdd()` with its handler as TODO, its other keys (`hidden`, `disabled`) TODOs; the ⋮ menu → `moreItems`, an item whose handler is only `go.util.exportToFile(…, 'csv')` → core `exp` + `exportFormats` |
| `sm` / `selModel` → `multiSelect` | `CheckboxSelectionModel` and `RowSelectionModel` without `singleSelect` → `multiSelect: true`; the checkbox column goes. A model with listeners or a computed `singleSelect`, and `multiSelectToolbarEnabled: false`, stay TODOs |
| Row menu → `entityActions` | `initRowActions()` (RowActions with ⋮) + `showMoreMenu()` with a plain Edit (opens a dialog) and Delete (`destroy`) → `entityActions: {dialog: () => import('./X.mjs')}` and `Grid.rowMenuColumn()`; other menu items → `rowMenuItems` with a TODO each. A `showMoreMenu()` with code around the menu, or an Edit / Delete with a condition of its own (end status, module rights, another delete call), stays a TODO: core's entity actions check only `permissionLevel` |
| `viewConfig` | `forceFit: true` → `forceFit`; `scrollOffset`, `autoFill` dropped |
| Combos | A plain combo gets `clearable: false` (classic has no clear trigger; `rules.mjs` `PLAIN_COMBO_CLEARABLE`), a Reset combo keeps neo's default; a use of a Reset combo with a plain sibling over the same entity and the same `allowBlank` calls the sibling with `clearable: true`; the store in `initComponent` (`Ext.apply(this, {store})`, `this.store = …`) is read; `baseParams.filter` → `jmapFilter`, other `baseParams` (`viewType`) → `queryArgs`, one literal `filters` entry → `jmapFilter`; a second `jmapFilter`, and `queryArgs` on chips (AutocompleteChips has none), stay TODOs; `autoLoad`, `remoteSort` dropped; `go.permissionLevels.write` → `LEVEL_WRITE` of core `src/Acl.mjs` |
| Registry of other modules' factories | `scanRegistry()` scans the modules next to the converted one; `new go.modules.amd.ports.PortCombo(…)` (or its xtype) → `portCombo(…)` imported from that module's `views/neo/fields.mjs` (or `view/fields.mjs`). A module without such a file yet (fleet) leaves a TODO at the use. The factory is assumed under its converter name in that file |
| Dialog items | `new Ext.form.TextField({…})` and the other field classes read as their xtype (`rules.mjs` `CLASS_XTYPES`); `gonumberfield`, `datetimefield`, `colorfield`, `displayfield`; `selectfield` options → `SelectField`; `decimals` → `stepSize`; `checked` → `value`; an item with a name and no xtype → `TextField` (Ext's defaultType); a container without layout only groups (its items join the parent), a `column` / `hbox` layout → hbox container, `columnWidth` → `flex`; `defaults` other than sizes and a computed layout stay TODOs |
| `initFormItems` | `var x = <item>` / `me.x = <item>` / `this.x = <item>` are read where the returned array (or `return items`) uses them; `addPanel(new go.permissions.SharePanel())` → `addSharePanel()` with a TODO (core builds the permissions card; check its options) and `addPanel({title, items})` → `addCard()` in `onConstructed()`, its fields in `properties`; `me.x = …` items like `this.x = …`; a local assigned twice stays code |
| `reference` | `this.x = <field>` gets the field's `name` as reference, else x without a widget suffix (`timezoneField` → `timezone`), as both hand port sets name them |
| Detail templates | `{[…]}` is rewritten on its AST: `values.a.b` → `record.a?.b`, `htmlEncode()` anywhere goes (LinesCard escapes), an outer `nl2br()` and `{x:nl2br}` → `{html}` with `<br>`, `go.util.Format.dateTime()` → `formatUserDateTime()`; a replaced call keeps its precedence (parentheses). An expression with markup in a string, an object (it could be a trusted `{html}`) or a bare variable stays a TODO (the prototype stripped the tags and wrote broken text) |

### Skeletons

The wiring (handlers, routes, selection) of these stays a TODO.

| Classic base | neo skeleton |
|---|---|
| `go.Window` (164 classes in the corpus) | `GO.Window` subclass: `title`, `modal`, `stateId`, `resizable`; `width` / `height` → `wrapperStyle` (only width: from 10vh, the window grows with its content); `maximizable` / `closable` → `headerTools(…)` (a height alone or a size that is code stays a TODO); `containerConfig` with a vbox (every GO.Window hand port of the corpus outside set b sets it, 38 of 38). `items` and `buttons` (members, `this.x =`, `Ext.apply(this, …)`) go into `construct()`: a `FormPanel` becomes a `FormContainer` (reference from the name, `formPanel` → `form`), the buttons a `go-dialog-buttons` toolbar with `'->'` in front unless classic has one or `buttonAlign` is left / center. Button handlers and `closeAction` (GO.Window always closes) stay TODOs; Ext layout / animation keys go |
| `go.systemsettings.Panel` (54) | `GO.systemsettings.Panel` subclass: `package` / `module` → `modulePackage` / `moduleName` (written from the module when classic has none: core's defaults would load core's settings); the items as `createFields()` with names `settings.<key>` (a `FormPanel` inside is flattened: the panel is the form). Its `title` and `iconCls` go to `Module.js` (a title or icon that is code or set in `initComponent` stays a TODO): `systemSettingsPanels: [cls]` → `systemSettings: {title, icon, panel: () => import('./view/<Class>.mjs')}` (an `ic-*` class → Material `icon`, any other class → `iconCls`; the import follows where the converter writes the panel, a second class of a file is a named export); an empty `systemSettingsPanels` / `userSettingsPanels` list goes |
| `go.NavGrid` (31) | `GO.NavGrid` subclass: the store (as a grid's `JmapStore`) and `singleSelect`. `menuItems` and `beforeshowmenu` (the classic ⋮ with its checks) stay TODOs for `rowMenu` |
| `go.form.FormGroup` subclass (50) | `GO.form.FormGroup` subclass: `name`, `addButtonText`, `sortable`, `pad`; `itemCfg.items` → `buildField: () => ({module: FormContainer, …, items: [...row, FormGroup.removeButton()]})`, with `FormGroup.dragHandle()` in front when `sortable` |
| `go.modules.ModulePanel` (81) | `GO.modules.ModulePanel` subclass (`MainPanel.js` → `view/Main.mjs` `GO.<package>.<module>.view.Main`, as `outPath()` writes it): `id` → `stateName`; the module's own classes it creates fill the columns: its `go.NavGrid`s → `createWest()`, its first grid → `createCenter()` (`reference: 'grid'`), its first detail → `createEast()` (`reference: 'detail'`), imported from where the converter writes them (catalog `frontoffice/` imports `../backoffice/…`). Every `initComponent` statement and method stays a TODO: the wiring (selection → filter, row → detail, routes) is manual |

## A later classic change

The flow that works:

1. Run `node scripts/neo-converter/delta.mjs <module dir> <classic file> <commit>^ <commit>` on the changed
   classic file (`scripts/neo-port-check.sh` prints this command per waiting file; with only the first rev the
   other side is the working tree). It converts both versions and lists the difference config by config.
2. Carry the listed items into the neo file, in the hand port's notation, and keep its hand-written parts.

Example (simulated: links `LinkDialog.js` gets a `label` text field and a taller note):

```
~ class:GO.amd.links.view.LinkDialog properties: ['id', 'code', 'target', 'isActive', 'trackHistory', 'note'] → ['id', 'code', 'target', 'label', 'isActive', 'trackHistory', 'note']
+ field:label {module: TextField, name: 'label', labelText: t('Label'), labelPosition: 'inline', flex: 'none'}
~ field:note height: 100 → 160
```

What does not work: a text 3-way merge (`git merge-file` with converter(old) as base, converter(new) as theirs
and the hand port as ours) conflicts on the whole `createFormItems()` and on the class config. The hand port
writes the same configs in another notation (`...inline`, other key order, `properties` of its own), so no
context lines match. The config-level delta does not depend on notation.

A change in imperative code (a listener, a server call) shows as the TODO block going (`-`) and coming back with
the new original code (`+`). That tells you where to look, not what to write. Two uses of the same factory in one
file are told apart by their order (`factory-use:portCombo#2`), so a reordering shows as changes.

This fits the existing `Port-to: neo` trailer of `go:port`: for a classic commit waiting for a neo port, the
delta of each changed classic file is the to-do list.
