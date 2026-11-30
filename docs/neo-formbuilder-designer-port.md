# neo: amd/formbuilder form designer port, analysis and card split (2026-11-30)

The owner noted on 2026-11-30 that amd/formbuilder "still looks unported": neo has the form **runtime** (the forms of
FormTrait hosts, the read-only detail card and the form picker, `formbuilder/views/neo/PORTING.md`), but no main view.
This page plans the rest: the designer module (folders, form list, form dialog with groups, items and rules, preview,
copy / import / export). The model is `docs/neo-portcall-port.md`. Module code goes to the amd-mono branch `neo`
(`~/Projects/groupoffice26-neo-amd`); core neo pieces go to `neo-ui` in this repository.

Sources read:

- `amd/formbuilder/views/extjs3`: `Module.js`, `MainPanel.js` (836 lines: layout, company, tree, grid, copy, import,
  export), `FolderTree.js` + `FolderTreeLoader.js` + `FolderTreeSelectionModel.js`, `FormGrid.js`, `FormDialog.js`,
  `FormGroup.js`, `FormGroupItems.js`, `fields/*.js` (33 designer editors, 2,453 lines), `GroupRuleDialog.js`,
  `EditorJsSettingsDialog.js`, `FieldTypeCombo.js`, `ModuleCombo.js`, `EntityCombo.js`, `EntityDisplayNameCombo.js`,
  `FolderCombo.js`, `FolderDialog.js`, `FolderCopyDialog.js`, `FolderDetail.js`, `FormDetail.js`, `FormCombo.js`,
  `FormChips.js`
- `formbuilder/Module.php` (`getDependencies()`), `model/Form.php` / `model/Folder.php` (`defineFilters()`,
  `canCreate()`), `controller/Folder.php` (`rebuildTree`, `getPath`, `copySubtreeTo`), `controller/Entity.php`
  (`displayField`)
- `formbuilder/views/neo` as it is on amd `neo` (runtime cards 14, 16-18 done)
- the views of other amd modules that use formbuilder (crew, diary, dms, fleet, pms, tasks), extjs3 and neo
- GO.neo: `ModuleRegistry.mjs`, `grid/EntityList.mjs`, `form/FormGroup.mjs`, `form/fieldset.mjs`, `form/Dialog.mjs`
  (`applyButton`), `tree/TreePanel.mjs` (`dragGroup`, `dropOn`), `download.mjs`; amd/dms `DmsMain.mjs` (grid rows
  dropped on folders)

A Codex review (gpt-6.2-astra) checked this page against the sources; its 12 findings are worked in. Nothing was run in a browser. Points marked "unverified" are for a card to prove first.

## 1. Inventory by behaviour

Rows of the runtime (field rendering, answers, picker) are done and not repeated here; see `PORTING.md`.

| # | Area | Behaviour (ExtJS source) | GO.neo | Class |
|---|---|---|---|---|
| 1 | Registration | `go.Modules.register('amd','formbuilder')`, 5 entities (Folder, Form, Submission, Module, Entity) with `text` filters; no settings panels, no portlets, no link windows. **The panel is added only for admins and module managers** (`initModule`: `isAdmin \|\| mayManage`) | `ModuleRegistry.register` gets `mainView`, `routes`, `quickAdd` next to the existing `onFormWindow`. Core has no way to show an app only with a right: `getAvailable()` lists every module with read and a `mainView`. Registry `available()` already gates the whole module (hooks too); what is missing is a gate for the **app only**, keeping the runtime hook for readers. The module icon is still `fa fa-wpforms`: card 1 gives it a Material Symbol | port + core **G** |
| 2 | Routes | `#formbuilder`; the Form entity's classic hash (`getRouterPath`, `#amdformbuilderform/<id>`) from the grid's `navigate`; `#amdformbuilderfolder/<id>` asks `amd/formbuilder/Folder/getPath` and opens and selects that path in the tree (`Module.js`) | `mainView.route(path)`: `form/<id>` opens the detail, `folder/<id>` expands the path; registry `routes` for `AmdFormBuilderForm` and `AmdFormBuilderFolder`; the classic hashes map to them. Classic reaches the Form hash through the inherited `go.modules.ModulePanel.route()` (`views/extjs3/modules/ModulePanel.js` 36-82): it opens the detail and selects the row when it is listed | port |
| 3 | Layout | Responsive at 1000 px. West (700 px, itself responsive): side nav (300 px: company, Show all, folder tree, filter panel) and the form grid. Center: form detail. Narrow: the grid's ☰ shows the side nav, the tree's → shows the grid, the detail's ← routes to `#formbuilder` (`MainPanel.js` 1-126) | `ModulePanel` subclass: west = side nav, center = form list, east = detail; core narrow buttons | port |
| 4 | Company context | fleet `CompanyComboReset`; the pick is kept in `Ext.state` (`amd-formbuilder-selected-company`) and filters the tree (`companyId`) and the grid (`companyId`, which also lists global forms, `Form.php` 85); clearing it shows only global forms and folders (`MainPanel.js` 31-71, 317-338) | fleet `views/neo/fields.mjs` `companyCombo()`, kept in core `State` | port |
| 5 | Show all | Checkbox kept in `Ext.state` (`amd-formbuilder-show-all`): ticked, the grid lists every form (`parentId: null`); unticked, the selected folder again (`updateViewAllState`) | `CheckBox` + `State`. Show all drops only the folder condition: company and saved filters still apply | port |
| 6 | Folder tree | "Root" first (forms without a folder, `rootOnly`), then folders by name, lazy per level (`parentId`), 1000 per level with "Show more..." at the top level; a trash folder (`type: trash`) gets a red delete icon. A selected folder lists its forms and those of its subfolders (`parentId`). The synthetic Root is `rootOnly: true` in a query but `null` as a stored `folderId` / `parentId`: classic keeps the sentinel `ROOT` as the panel's folder and passes it into Add Folder and Import (`MainPanel.js` 159-163, 305-310, 742-744): normalise it. Expanded nodes, selection and height saved in `Ext.state` (`amd-formbuilder-folder-tree`). Folder pushes reload the changed level; a deleted folder leaves (`FolderTree.js`, `FolderTreeLoader.js`) | formbuilder's own `view/FolderTree.mjs` (made for the picker on core `GO.tree.TreePanel`: Root, levels, Show more, push reload) gets a main-view mode. The picker's query sends only `parentId` and keeps `id`, `name`, `parentId` (`FolderTree.mjs` 76-89, `formPicker.mjs`): the main view adds the company filter on every level and keeps `permissionLevel` (row 10). Expansion and selection through core `TreePanel` `stateId`, the height apart. The trash icon only if a folder has a `type`: the folder table has no such column (`install.sql`), so it is likely dead | port |
| 7 | Folder actions | Tree toolbar: **Add** (FolderDialog with `parentId` = current folder and `companyId`; the server allows create only with mayManage, `Folder.php` `canCreate`), **Rebuild** (button for admins only; the `Folder/rebuildTree` endpoint allows mayManage), → (narrow). Node ⋮: **Edit** (module manage; after save the parent level reloads), **Copy to company...** (module level ≥ write: formbuilder gives managers 50 and readers 10, so in practice managers only; the endpoint checks read on the source, create under the target and skips unreadable forms, `Folder.php` 232-255), **Delete** (module manage, confirm) (`MainPanel.js` 139-213, `FolderTree.js` `showFolderMoreMenu`) | `TreePanel` node menu, `ConfirmDialog.ask()`, `client.call()`; the Copy item gated by mayManage | port |
| 8 | Folder dialog | `go.form.Dialog` over `AmdFormBuilderFolder`, 800 × 600: Name (required), Parent folder (`FolderCombo`: "parent / name" labels, 50 per page, query arg `viewType: 'combo'`: without it `Folder/query` adds `parentId: null` and lists only the top level, `controller/Folder.php` 35-48), Company (`FolderDialog.js`) | `GO.form.Dialog`, `GO.form.ComboBox` with `viewType: 'combo'` and the parent names resolved for the labels, fleet `companyCombo()`; test a second-level folder in both copy dialogs | port |
| 9 | Folder copy | `FolderCopyDialog` (460 × 320): source folder (shown), target company (required; a pick empties and rescopes the folder combo), target parent folder (a "Root" option first, disabled until a company is picked), "Regenerate field identifiers" (on); `AmdFormBuilderFolder/copySubtreeTo`; the server's error message in an alert | `GO.Window` + `FormContainer`, `ComboBox.setJmapFilter()`, `notifyError()` | port |
| 10 | Drag forms to a folder | Grid rows dropped on a folder node (`gridToTreeGroup`, append only): never on "Root" or a folder below write permission; confirm "move the item(s)?", then `folderId` set on each form; rows that left the listed folder are removed; "Failed to add document to the folder" when one was not updated (`MainPanel.js` 214-268) | core `enableDragDrop()` on the grid + `TreePanel` `dropOn` / `dragGroup`, as amd/dms `DmsMain.mjs` 209, 1220-1230 | port |
| 11 | Filter panel | `filterpanel` for entity `Form` (saved filters) below the tree | core `filter/FilterPanel.mjs` | port |
| 12 | Form list | `FormGrid`: ID (hidden), Name (auto expand), Created at (hidden), Modified at, Created by / Modified by (hidden, names); newest modified first; empty text with icon `description`; column state `amd-formbuilder-form-grid`; no multi-select actions. Toolbar: ☰ (narrow), search (`text`, `name`, `modified`, `created`), **Import JSON** and **Add** (both only with mayManage; Add prefills the selected folder and the company). Double click / Enter edit only with write on the row, but the row ⋮ shows Edit and Delete to everyone (the server refuses); a row click opens the detail. Row ⋮: Edit, Delete (confirm), Copy, Export JSON (`FormGrid.js`, `MainPanel.js` 357-448) | core `GO.grid.EntityList` (`entityActions`, `mayAdd` from module mayManage as `Form::canCreate()`, search, `rowMenuColumn()`). Request `permissionLevel`: core allows Edit / Delete when it is missing (`GridPanel.mjs` 2080-2094); neo gates the ⋮ Edit / Delete by write / delete on the row (a deviation: classic showed them always). Test a manager with only read on one form. The search names `modified` / `created` are not filters of Form (core has `modifiedAt` / `createdAt`, `Entity.php` 907, 922): map them, as portcall's list did | port |
| 13 | Form dialog | `go.form.Dialog` over `AmdFormBuilderForm`, 800 × 600, `closeWithModifications`: Name (required), Folder (`FolderCombo`), Company, the groups (row 14), a Permissions tab (`SharePanel`). Buttons: **Collapse all** (folds or unfolds every group), Apply, Save (`FormDialog.js`) | `GO.form.Dialog` with `addSharePanel()` and core `applyButton`; Collapse all needs collapsible fieldsets (core **F**) | port + core |
| 14 | Groups | `itemGroups` `FormGroup`, sortable by drag (order column `order`). A group row is a collapsible fieldset titled by its name ("Group Title" while empty): Group Title, Columns (integer, default 1), Show As Tab, At the end Signing, the items (row 15). Row buttons: delete, add a group after this one, **rules** (row 18). A group's `rules` stay an array on the row (the classic `setValue` / `getValue` overrides keep them from being flattened) (`FormGroup.js`) | core `FormGroup` (`sortable`, `dragHandle()`, `removeButton()`) with a row `FormContainer` that keeps `rules` and `id` as row values (formbuilder `RecordRow.mjs` pattern) | port + core F |
| 15 | Items | Per group an items `FormGroup`, sortable; **rows can be dragged into another group** (moved; Alt copies; a moved or copied row loses its `id`). "Add item" is a menu of every type with its icon (internal types left out). A new item gets `dataIndex` `form_field_<random>`; a PageBreak also a hidden name `page_break_<random>`. A plain reorder keeps the row's `id`; a move to another group and every Alt copy (also within the group) drop it (`FormGroupItems.js` 62-85). Row buttons: delete, settings (only for types with settings: EditorJs), add another item of the same type after this one (hidden for the Unknown placeholder). An item of a type the client does not know (crew's CertificateCheck without crew) is an **Unknown** row that keeps its value unchanged (`FormGroupItems.js`, `fields/Unknown.js`) | core `FormGroup`; drag between two FormGroups is missing in core (core **D**); a formbuilder designer type registry next to the runtime one in `fieldTypes.mjs` | port + core D |
| 16 | Type editors, common | Every editor has hidden `type` and `dataIndex`, Field Label (`name`), Hint (`options.hint`) and, for answer types, Required. Each card takes its types' keys from `fields/<Type>.js` one by one (the list in row 17 is a guide, not the contract); a form saved in neo must keep every key classic writes (`fields/Base.js`, `fields/*.js`) | one row builder in the designer registry | port |
| 17 | Type editors, per type | Text: default, max length, prefix, suffix. TextArea: default, max length, `options.grow`. Checkbox: default (checked). Display: default text. File: `options.accept`. Number: default, min, max, decimals allowed, precision, negative allowed, prefix, suffix. Date / DateTime: default, "current date" default. Select / Radio / CheckboxGroup / Chips: option rows (label, value; CheckboxGroup a default; Radio / CheckboxGroup columns and vertical). Checklist: question rows (text, suffix, bold, predefined comment). Group: sub-field rows (`fieldLabel`, `type` from `FieldTypeCombo`, `required`, hidden `name` / `dataIndex`), auto number, layout (horizontal / vertical). Entity: Module (`AmdFormBuilderModule`, enabled, translated names) → Entity (`AmdFormBuilderEntity`, only entities the client knows; stores the `clientName` in `options.entityId`) → Display Name (`AmdFormBuilderEntity/displayField`); a parent change clears the fields below it. Contact: address book (only books with **write** permission, `AddressbookComboReset.js` 15-19), persons / organizations. ImageStatic: an image (`filebuttonfield` `idOnly` → `options.blobId` is a **string blob id**; core `BlobField` gives `{id, name}`, which the runtime shows as "No image selected": adapt to the id). EditorJs: settings dialog with an Editor.js template (`options.defaultValue`, JSON-encoded, flushed before Save). Signature, NameSignature, CrewSignature, CrewOnBoard, Image, YesNo, YesNoNa, SelectScore, SelectCondition, Label, Caption: the common fields only; PageBreak: hidden name. Unknown: keeps its raw value untouched (`fields/*.js`, `EditorJsSettingsDialog.js`) | core fields (`TextField`, `NumberField`, `DateField`, `CheckBox`, `FormGroup`, `ComboBox`, `BlobField`, `EditorJsField`); `EditorJsField` only with the `go:sf:editorjs` capability, as the runtime | port |
| 18 | Group rules | `GroupRuleDialog` (800 wide): rule rows of Field (every item with a dataIndex and a name in any group, shown "name (type)"), Operator (Equals, Not equals, Is empty, Is not empty), Value; Save hands the rows to the group, Cancel drops them (`GroupRuleDialog.js`) | `GO.Window` with a `FormGroup` of `SelectField` / `TextField` rows; the operators are the ones `formRules.mjs` evaluates | port |
| 19 | Form detail | `FormDetail`: Edit (write; opens the form dialog); a **preview** of the form as the runtime renders it (fieldsets, tab groups as tabs with a "General" tab for the rest); a collapsible panel with the entity as JSON; **Get values** shows the preview's values as JSON (`FormDetail.js`) | core `detail/Panel` with formbuilder's `FormFieldset` / `createFormItem()` (runtime) in a `FormContainer`; JSON in an escaped `<pre>` | port |
| 20 | Copy form | Row ⋮ Copy: name "Copy of …" (required), target company (required), target folder (company-scoped `FolderCombo` with a "Root" option), "Import as copy (new field identifiers)" (on). Before the create: a form with the same name, company and folder → "Name conflict". The copy drops system fields (`stripFormSystemFields`); with new identifiers every `dataIndex` gets a new `form_field_<uuid>` and the group rules are remapped (`remapConditionDataIndex`). Classic remaps a group's rules before the later groups got their new ids, so a rule in group A on a field of group B keeps the old id (classic bug; the backend `Form.php` 234-255 does two passes): neo maps every dataIndex first, then the rules; node test with a cross-group rule; the list reloads (`MainPanel.js` 450-676) | `GO.Window` + `FormContainer`; the strip / remap rules as pure functions with node tests | port |
| 21 | Export JSON | Row ⋮: the form without system fields as `<name>.json` (`onExportJson`) | core `downloadContent()` (`src/download.mjs`, amd/templates pattern) | port |
| 22 | Import JSON | Toolbar: a dialog with "Import as copy" (off), then a `.json` file; refused without `name` and an `itemGroups` array ("Invalid form file" / "Invalid form structure"); system fields dropped, the selected folder and company set, with "copy" the name gets "Copy of" and new identifiers; ACL entries of groups that don't exist here are dropped (`Group/get`; when that call fails the whole ACL is dropped and the import goes on); create, reload (`MainPanel.js` 678-810) | core `UploadButton` `files` + `file.text()` in a small dialog (amd/templates JSON pattern); the same pure functions as row 20 | port |
| 23 | Folder detail | `FolderDetail.js` (link to `#amdformbuilderfolder/<id>`, Edit, links, history, print) is loaded but no code creates it, and the Folder entity declares no links | — | gap (dead code in classic, not ported) |
| 24 | Form chips for hosts | `FormChips` (`formIds` over `AmdFormBuilderForm`, by name) used by crew Rank, fleet VesselRank, tasks Tasklist, pms Job / Job batch edit, diary Activity / SubActivity. In neo crew, pms and diary each build their own chips over `AmdFormBuilderForm` | one `formChips()` export in formbuilder `views/neo`; the hosts import it (with their capability guard) | port (cleanup) |
| 25 | Designer type of another module | crew registers `CertificateCheck` into `go.modules.amd.formbuilder.fields` when crew is installed (`crew/views/extjs3/FormBuilderCertificateCheckField.js`); its runtime half is done in crew `views/neo/view/certificateChecks.mjs` | crew registers a designer type through formbuilder's designer registry (row 15) | port |

Icons (owner rule: outlined Material Symbols; Font Awesome Pro only via sf/fontawesome, which formbuilder does not
depend on): the classic type icons are Font Awesome Pro (`fa-input-text`, `fa-list-radio`, `fa-pen-field` …) and the
module icon is `fa-wpforms`. The designer uses the nearest Material Symbol per type with a `// classic: fa-…` comment;
the toolbar and menu glyphs keep classic's Material names (`add`, `file_upload`, `edit`, `delete`, `content_copy`,
`download`, `settings`, `unfold_less`, `description`, `folder`).

## 2. Dependencies

`getDependencies()` lists amd/fleet and sf/editorjs. The views also use community/addressbook (Contact editor) and
core Group (import), and amd/crew adds a designer type.

| Module | What the designer uses | In neo | Must come first? |
|---|---|---|---|
| amd/fleet | `CompanyComboReset` (west, dialogs, copy), entity `AmdFleetCompany` | fleet `views/neo/fields.mjs` `companyCombo()` exists | No |
| sf/editorjs | `EditorField` in the EditorJs settings dialog | core `GO.form.EditorJsField` + addon (runtime card 17) | No; the settings button only with `go:sf:editorjs` |
| community/addressbook | `AddressbookComboReset` in the Contact editor | addressbook neo UI exists; a core `ComboBox` over `AddressBook` is enough | No |
| amd/crew | registers `CertificateCheck` into the designer | crew neo exists; runtime half done | No: card 11 adds the designer half after the registry exists |
| core | `Group/get` (import ACL), `SharePanel` | yes | No |

**Other modules that use formbuilder**: the runtime is ported (with open browser checks in `PORTING.md`) and used by
the neo hosts crew, diary, dms and pms; amd/tasks loads forms only in classic (no tasks neo UI). The dms form picker is done. Hosts link to forms only through `formIds` chips (row 24); nothing outside formbuilder routes into the designer,
so registering the routes changes no host.

**Data rule.** The upstream schema stays as it is; every write goes through the existing JMAP API
(`AmdFormBuilderForm/set`, `AmdFormBuilderFolder/set`, `copySubtreeTo`, `rebuildTree`), the calls classic makes.
No `neo_*` table is needed: the company, Show all and the tree state are per-user UI state (core `State`).

## 3. Generic pieces that belong in neo core

| Piece | Today | Core card |
|---|---|---|
| An app shown only with a module right (row 1: classic adds the panel only for mayManage) | `getAvailable()` lists modules with any access; `available()` gates the whole module, hooks included | **G**: `neo-ui: registry app gate by a module right` |
| `FormGroup` rows dragged into another `FormGroup` of the same group, Alt copies (row 15; classic `go.form.FormGroup` `ddGroup`) | core `FormGroup` sorts its own rows only, `addValue()` only appends | **D**: `neo-ui: FormGroup rows dragged between FormGroups` |
| Collapsible fieldset with a title that follows a field, and fold / unfold all (rows 13, 14) | core `fieldset()` has no collapse | **F**: `neo-ui: collapsible fieldset` |

Already in core and reused: `GO.grid.EntityList`, `GO.tree.TreePanel` (`dropOn`, `dragGroup`), `enableDragDrop()`,
`GO.form.Dialog` `applyButton`, `addSharePanel()`, `FilterPanel`, `downloadContent()`, `UploadButton`, `EditorJsField`,
`ConfirmDialog`, `State`.

## 4. Cards

Every card stays at M or below; each card's browser check compares with `?webclient=classic`, as admin and as a
non-admin module manager (formbuilder mayManage, write on one company's forms), and once as a user with read only
(no app, as classic). A form saved by neo must read back in the classic designer unchanged (same `itemGroups`, rules,
options), and the other way round.

**Core** (project groupoffice26-neo, base `neo-ui`):

| Card | Size | Scope | After |
|---|---|---|---|
| G. `neo-ui: registry app gate by a module right` | S | registry key (e.g. `mainViewRight: 'mayManage'`): without the right the app is not in the header, its quickAdd is hidden and its route says no access; the module's hooks (`onFormWindow`) and settings cards stay for every reader. Test: a read-only user | — |
| D. `neo-ui: FormGroup rows dragged between FormGroups` | M | `dragGroup` on `FormGroup`: a row dropped before / after a row of another FormGroup of the same group moves there; Alt / ⌥ copies (also within one FormGroup); a hook adjusts the value (classic: reorder keeps `id`, move and copy drop it); both fire `change` and are dirty; nested FormGroups keep sorting their own rows. Also an indexed insert (`addValue(value, index)`) for "add after" | — |
| F. `neo-ui: collapsible fieldset` | S | `fieldset()` `collapsible` / `collapsed`, a settable title, and a helper that folds or unfolds every collapsible fieldset of a container | — |

**amd** (project `~/Projects/groupoffice26-neo-amd`, base `neo`):

| # | Card | Size | Rows | After |
|---|---|---|---|---|
| 1 | `amd/formbuilder: neo main view skeleton` | M | 1, 3-5: registry `mainView` (G) with a Material icon, `ModulePanel` with west company combo + Show all (State), empty tree / list / detail / filter slots, narrow buttons; `PORTING.md` rows from section 1. No quickAdd yet | G |
| 2 | `amd/formbuilder: neo folder tree and routes` | M | 2, 6, 11: `FolderTree` main-view mode (company on every level, `permissionLevel`, Root normalised, state), folder filter on the list slot's store, `FilterPanel` wired, routes (classic hashes, `getPath`) | 1 |
| 3 | `amd/formbuilder: neo folders` | M | 7-9: tree toolbar Add / Rebuild, node ⋮ Edit / Copy to company / Delete with their rights, `FolderDialog`, `FolderCopyDialog`, the folder combo (`viewType: 'combo'`, "parent / name") for card 4 too | 2 |
| 4 | `amd/formbuilder: neo form dialog and groups` | M | 13, 14, 18: dialog fields, share tab, Apply, Collapse all, groups `FormGroup` (rules and ids kept per row), `GroupRuleDialog`; items area as an empty slot | F, 3 |
| 5 | `amd/formbuilder: neo designer items` | M | 15, 16: designer type registry, items `FormGroup` per group, Add item menu with icons, new dataIndex / PageBreak name, sort, drag between groups, add after, settings button slot, Unknown placeholder that keeps any type it does not know, the common editor | D, 4 |
| 6 | `amd/formbuilder: neo designer basic types` | M | 17: Text, TextArea, Number, Date, DateTime, Checkbox, Display, File and the common-only types, each with every key of its `fields/<Type>.js` | 5 |
| 7 | `amd/formbuilder: neo designer option types, Checklist and Group` | M | 17: Select, Radio, CheckboxGroup, Chips option rows; Checklist questions; Group sub-fields with a type combo | 5 |
| 8 | `amd/formbuilder: neo designer Entity, Contact, ImageStatic, EditorJs` | M | 17: Module → Entity → Display Name combos, address book combo (write), image as a blob id, EditorJs settings dialog | 5 |
| 9 | `amd/formbuilder: neo form list` | M | 12: `EntityList`, columns, search with mapped date filters, Show all / Root / folder filters, Add with prefill + quickAdd, Edit gated by write, row ⋮ Edit / Delete (Copy and Export in card 11). Before cards 6-8 are done, a neo save must keep every not yet ported type unchanged (Unknown): test it | 2, 5 |
| 10 | `amd/formbuilder: neo form detail and preview` | M | 19: detail with Edit, preview through the runtime pieces, JSON panel, Get values | 2, 4 |
| 11 | `amd/formbuilder: neo copy, export and import JSON` | M | 20-22: Copy dialog with name check, Export JSON, Import JSON; strip / two-pass remap as pure functions with node tests | 9 |
| 12 | `amd/formbuilder: neo drag forms to folders` | S | 10 | 3, 9 |
| 13 | `amd/crew: neo CertificateCheck designer type` | S | 25 | 5 |
| 14 | `amd/formbuilder: neo formChips for host modules` | S | 24: one export; crew, pms, diary (and fleet if it builds one) switch to it | — |

Cards 6, 7 and 8 are independent of each other; 3 and 10 can run in parallel after their prerequisites.

## 5. Open points for the owner and the coordinator

- **Read-only users** (row 1): classic gives them no panel; with card G neo does the same. The runtime and the
  picker stay available to them.
- **Folder detail** (row 23): dead code in classic, not ported.
- **Duplicate dataIndex** (formbuilder journal 2026-11-27, "Still left"): a designer-side uniqueness check would close
  it. Classic has none; card 5 keeps that behaviour unless the owner asks for the check.
- **Type icons**: Material Symbols instead of classic's Font Awesome Pro glyphs (owner rule), mapped per type in card 5.

## 6. Additions for go:neo-port

These go into the skill (`~/Projects/go-skills/skills/neo-port/SKILL.md`); this task only writes this page.

- **Inventory:** check `initModule` for a right on `addPanel` (formbuilder: managers only): neo needs registry
  support (card G) or the app shows for every reader.
- **Inventory:** a classic file that nothing creates (formbuilder `FolderDetail.js`) is a gap with "dead code", not a
  port row.
- **Mapping row:** `go.form.FormGroup` with `ddGroup` shared by several FormGroups (rows move between them; plain reorder keeps the row `id`, a move to another FormGroup and every Alt copy drop it) → core
  `FormGroup` `dragGroup` (card D); `sortable` alone sorts within one.

## 7. Board cards

Created 2026-11-30, all `--no-auto` (the coordinator starts them); `--after` follows the tables in section 4.

Core: G `20261130-024343-neo-ui-registry-app-gate-by-a-module-rig`,
D `20261130-024343-neo-ui-formgroup-rows-dragged-between-fo`, F `20261130-024343-neo-ui-collapsible-fieldset`.

amd: 1 `20261130-024429-amd-formbuilder-neo-main-view-skeleton`, 2 `20261130-024430-amd-formbuilder-neo-folder-tree-and-rout`,
3 `20261130-024430-amd-formbuilder-neo-folders`, 4 `20261130-024430-amd-formbuilder-neo-form-dialog-and-grou`,
5 `20261130-024430-amd-formbuilder-neo-designer-items`, 6 `20261130-024431-amd-formbuilder-neo-designer-basic-types`,
7 `20261130-024432-amd-formbuilder-neo-designer-option-type`, 8 `20261130-024432-amd-formbuilder-neo-designer-entity-cont`,
9 `20261130-024432-amd-formbuilder-neo-form-list`, 10 `20261130-024433-amd-formbuilder-neo-form-detail-and-prev`,
11 `20261130-024433-amd-formbuilder-neo-copy-export-and-impo`, 12 `20261130-024433-amd-formbuilder-neo-drag-forms-to-folder`,
13 `20261130-024433-amd-crew-neo-certificatecheck-designer-t`, 14 `20261130-024434-amd-formbuilder-neo-formchips-for-host-m`.
