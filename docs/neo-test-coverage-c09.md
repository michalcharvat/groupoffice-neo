# neo test coverage C09: core filter, list, tree

Card `20261217-135335-neo-coverage-c09-core-filter-list-tree`, part of `docs/neo-test-coverage.md`. Scope:
`www/views/neo/src/{filter,list,tree}` (20 files). The checklist is the HERE / REPLACED / DONE rows of
`docs/neo-core-member-diff.md` whose neo side is a file of the scope, plus the functions the coverage report listed
as uncovered. Each row names the test that asserts the behaviour (unit tests in `www/views/neo/tests/`, e2e specs in
`www/views/neo/e2e/` and the modules' `views/neo/e2e/`).

New in this card: e2e `savedFilters` (saved filter dialog with a sub group, check, edit, delete; input field dialog,
OR of its values, delete; read-only filter). Before it no test opened GO.filter.FilterDialog,
VariableFilterDialog or SubConditionsDialog through the UI.

## Member diff rows

| class → scope file | behaviour | test |
|---|---|---|
| go.filter.FilterAddButton → filter/FilterPanel | "Add filter" (+) menu: Filter opens "New filter", Input field opens "Input field" | e2e/savedFilters |
| go.filter.FilterGrid → filter/FilterPanel | the user's saved filters by name in a check list; a checked filter filters the module's list (`filterChange`) | e2e/savedFilters (one checked filter); two checked filters ANDed: no test |
| go.filter.FilterGrid → filter/FilterPanel | row menu Edit opens "Edit filter" with the saved name and conditions; an edit of a checked filter re-filters the list | e2e/savedFilters |
| go.filter.FilterGrid → filter/FilterPanel | row menu Delete asks "Are you sure you want to delete '{item}'?", Yes destroys the EntityFilter, the list is no longer filtered | e2e/savedFilters |
| go.filter.FilterGrid → filter/FilterPanel | no checked filter → the list is not filtered any more | e2e/savedFilters (after the delete all three notes are back; `getFilter()` returning undefined itself is not asserted) |
| go.filter.FilterGrid → filter/FilterPanel | Edit / Delete disabled below manage; a filter shared read-only still filters | e2e/savedFilters ("a filter shared read-only") |
| go.filter.FilterPanel → filter/FilterPanel | fixed filters and input fields ANDed into one `filterChange` | no test: the specs use one fixed filter or one input field at a time |
| go.filter.VariableFilterDialog → filter/VariableFilterDialog | the filter combo of the module's filters, saved as EntityFilter type "variable" named after the filter; title "Input field" | e2e/savedFilters |
| go.filter.VariableFilterPanel → filter/FilterPanel, filterTypes | a field per input field, labelled with the filter title; Enter adds a typed value as a chip; the values of one field match with OR | e2e/savedFilters (two chips of one field); two fields ANDed: no test |
| go.filter.VariableFilterPanel → filter/FilterPanel | the field's ⋮ menu Delete asks, Yes destroys it, the field goes and its values no longer filter | e2e/savedFilters |
| go.filter.VariableFilterPanel `getFilterCmp` (amd pms) → filterTypes `variableField(def, scope)`, FilterPanel `setScope()` | a scoped entity input field queries only the scope's entities | tests/filterDialog ("limits a scoped entity filter by the scope": the field's `jmapFilter`); what the field offers in pms: no spec |
| go.filter.variabletypes.number → filterTypes | operator select (=, >, <=, …) and number filter the list; an empty number removes the condition | e2e/numberVariableFilter; tests/filterDialog (card 20261217-110825) |
| go.filter.variabletypes.string → filterTypes | typed values + Enter | e2e/savedFilters |
| go.filter.types.subconditions, SubConditionsDialog → filter/types/subconditions, FieldSet | "Add sub group" opens "Conditions"; Ok applies the group; the row shows the group's description ("All: Name: %beta%") instead of ExtJS's "Edit" | e2e/savedFilters; tests/filterDialog (`describe()` of nested groups); the "Empty" text of an empty group and Cancel: no test |
| go.filter.FieldSet / Conditions → filter/FieldSet | All / At least one / None (AND / OR / NOT); conditions an editor cannot show kept unchanged; operator editors (contains, equals, starts / ends with; number; date) | e2e/savedFilters (None + sub group saved as NOT); tests/filterDialog |
| go.filter.FilterDialog → filter/FilterDialog | no name: the Name field is marked and nothing is saved; no condition: "Add at least one condition."; saved as `{operator, conditions}` with `%x%` wildcards | e2e/savedFilters; Save disabled while the conditions and the ACL load, and Cancel: no test |
| Entity.js `filters` → ModuleRegistry `entityFilters`, filterTypes `moduleFilters()` | filters other modules add to an entity; a Number custom field as a filter | tests/entityFilters (module filters); e2e/numberVariableFilter (custom field) |
| toolbar/SearchButton.js filters → filterTypes `parseQuery()`, `suggestedFilters()` | "name:value" search, filter-name suggestions | community/notes e2e/notesSearchSuggestions; tests/listToolbar |
| grid/GroupingView.js, form/ComboBox.js `groupField` → list/TextList | group headers in a list; "Create new: …" | tests/jmapComboAllowNew (Create new); tests/comboListConfig only checks that `groupField` reaches the list: rendered group headers have no test |
| NavGrid.js row checker → list/CheckList | colour, check box, row menu ⋮, a click on a name selects only that row | tests/coreComponents3 (colorField), tests/navCheckList; e2e/navGridSavedSelection, navGridSearch, savedFilters (row menu) |
| "No items to display" → list/ActionTable | empty text of the action tables | no assertion of the text (actionTableGrid only waits for an empty list) |
| legacy:grids/RowAction.js → list/ActionTable | the ⋮ row menu of an action table (Edit, Delete) | e2e/actionTableGrid; an ordinary row action that neither navigates nor opens the menu: no test here (grid: C04) |
| go.tree.EntityLoader → tree/EntityLoader | `entityLoader({entity, text, node, filter})`: Entity/query + get per level, parent filter, paging | tests/coreHelpers |
| go.tree.Node → tree/TreePanel | node `badge` (escaped, hidden at 0), `nodeMenu` ⋮ fires `menu`, updateNode() | tests/tree |
| amd TreeStateTrait → tree/TreePanel | `stateId`: expanded and selected ids saved and restored level by level | tests/tree ("stateId") |
| TreePanel drag and drop | grid rows dropped onto a tree node: contacts onto a book (move) and a group (add); tree nodes moved within the tree | community/addressbook e2e/addressbookContacts (rows onto the tree); tests/tree (drag attributes, multi drag, moveNode); moving nodes within a tree through the UI: no carrier yet |
| phone list → list/PhoneList, ListTile, SwipeItem, plugin/SwipeActions | tiles with title / subtitle / avatar, tap opens the record, swipe left reveals Delete (asks), swipe right Edit, dimmed without access; scroll loading | community/notes e2e/notesPhone; e2e/phoneListModules, mobileList (its paging check runs only when the demo has more than one page); tests/phoneList, listTile, swipeActions; a full swipe that commits without a tap: no test |
| phone menu → list/ActionSheet | More of a swiped row opens a sheet, a disabled item keeps it open, Escape / a tap outside close it | e2e/mobileList (dev demo; no module uses ActionSheet yet) |
| chat history → list/MessageList | rows stick to the bottom, older rows load on scroll up, position kept on prepend | tests/messageList |

Cards with their own tests in this scope: `20261217-110825-neo-core-number-operator-filter-in-the-v` (number input
field).

## Uncovered functions (step 1) and what asserts them now

Step 1 (unit + the scope's carrier specs, before this card): core/filter 68.4 % lines / 62.6 % functions, core/list
94.2 / 93.6, core/tree 95.6 / 90.3. List and tree were above the target already; the filter folder was the gap:
FilterDialog, VariableFilterDialog and SubConditionsDialog ran in no test (0 % functions), FilterPanel's menus,
row menu, dialogs and delete only in unit tests of the logic.

| file: functions uncovered before | what asserts them now, or why they stay uncovered |
|---|---|
| FilterDialog: construct, load, loadConditions, loadShare, showError, getRecordValues, onSave, the Cancel / Save handlers | e2e/savedFilters (new, edit, required name, "Add at least one condition.", saved value) |
| VariableFilterDialog: construct, createGeneralItems, loadConditions, getRecordValues | e2e/savedFilters ("input field") |
| subconditions: construct, onOk, the Ok / Cancel handlers | e2e/savedFilters (sub group, Ok); Cancel has no spec |
| FieldSet: addSubGroup, editSubGroup, onFieldChange, the field combo `change`, Add condition / Add sub group / Remove handlers | e2e/savedFilters (field picked, sub group added and described); the Add condition and Remove buttons and a click on a sub group's row (edit it again) have no spec |
| FilterPanel: add menu, rowMenu, openDialog, openVariableDialog, deleteFilter, the input field's ⋮ menu (Delete), userChange | e2e/savedFilters; the input field's ⋮ Edit has no spec |
| FilterPanel: destroy, the store `loadError` handlers | a failing EntityFilter load: no carrier, logic only (notifyError) |
| filterTypes: text type `field` / `read` (filters with `wildcards: false`), select `accepts`, link type, entity type `accepts` / `read` | still uncovered as listed in report.json; tests/filterDialog covers "wildcards: false" and an entity picker's `field` / `read`, not `accepts`; the link type ("Has links to...") in a saved filter: no spec |
| TreePanel: enableDragDrop callbacks (onHover, onDragStart / End, onDrop), onDragHover | still uncovered: no carrier screen drags tree nodes within a tree (addressbookContacts drags grid rows onto the tree, which the grid's drop zone handles); the drop logic is in tests/tree (moveNode, multi drag, drag attributes). A spec belongs with the first module that lets users move tree nodes (files folders, sf/amd trees) |
| TreePanel: showMenu, readState, the menu / load-more clicks | tests/tree (row menu, paging, stateId) run the logic with a stubbed main thread; e2e community/addressbook addressbookTree (⋮ menus) |
| PhoneList: onStoreFilter, getTileId, the scroll loader | still uncovered: onStoreFilter, getTileId; the scroll loader runs in e2e/mobileList when the demo has more than one page |
| ActionTable: loadError, mayEditCell (readOnly), loadMore on scroll | still uncovered: a failing load, a read-only ActionTable, paging by scrolling (actionTableGrid loads its 45 rows without scrolling) |
| TextList: onEmptyLoadError, a checked field changed in place | logic paths without a user path in the carrier screens |
| SwipeActions: the full-swipe commit animation callbacks | still uncovered: notesPhone reveals Delete and taps it. A full swipe (past the threshold of a `fullSwipe` action) commits without a tap; no spec does that yet |
| ActionSheet: the mask's mount-in-flight branch | e2e/mobileList; the branch needs a sheet destroyed while its mask mounts |

Found while writing the tests and fixed with a test: `GO.form.RadioGroup` had an internal component with
`reference: 'error'`. `getReference('error')` of a dialog around it (FilterDialog with its FieldSet, `GO.form.Dialog`
in the calendar's EventDialog) found that one before the button bar's, so the dialog's error ("Add at least one
condition.") showed under the radio buttons. Renamed to `radioError` (tests/filterDialog "the FieldSet's RadioGroup
does not take the dialog's `error` reference", tests/smallFields).

Also fixed with a test: the Filters panel showed a saved filter or input field the user had just added, and dropped a
deleted one, only once the server's push for it arrived (JmapStore leaves creates and destroys to the push). With a
late or missing push the new filter was not there to check, and a deleted one stayed. `FilterPanel.reloadFilters()`
now loads the list (or the input fields) after its own dialog saves and after a delete; e2e/savedFilters runs with
the push stopped (`stopPush()`) and failed without the fix (a deleted filter stayed in the list).

`e2e/mobileList` failed in the baseline run on its second tap on "Avatar": Chrome takes two taps on the same spot
within ~300 ms as a double tap (the viewport can zoom) and sends no click. The spec now waits 400 ms between two taps
on the same button.

## Numbers

Final run 2026-12-18 on go-cards :8036 (rebuilt on a native arm64 image at 02:43; an earlier run under Rosetta
with a full opcache timed out in most specs and was discarded): the mocha unit tests (2,405 passing) and 17 carrier
spec files (53 tests: 49 passed, 4 failed: `phoneListModules` (a core spec: the calendar tile tap opens nothing, the
amd buoys view does not open), addressbook `addressbookContacts` "contact menu", `addressbookTree` "⋮ menus", notes
`notesPhone` "swipe right edits" (its cleanup reported "Note left behind"). Their causes are not
analysed here (module specs, phone list); the `phoneListModules` calendar and buoys failures are in the baseline too.

| scope | files | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|
| baseline 2026-12-17 | 20 | 4112 | 75.4 | 67.7 | 89.2 | 84.1 |
| after C09 | 20 | 4126 | 75.4 | 75.0 | 94.4 | 89.6 |
| core/filter after (baseline step 1) | 6 | 1219 | 55.0 | 82.5 | 93.3 (68.4) | 83.3 (62.6) |
| core/list after | 11 | 1686 | 76.0 | 85.0 | 94.3 | 93.6 |
| core/tree after | 3 | 1221 | 94.8 | 53.8 | 95.6 | 90.3 |

Spec files: `savedFilters numberVariableFilter dateRangeFilter mobileList phoneListModules actionTableGrid
navGridSearch navGridSavedSelection listToolbarUsers` (core) and notes `notes notesPhone notesGridBooks
notesSearchSuggestions`, addressbook `addressbookTree addressbookContacts addressbook`, tasks `tasks`.
