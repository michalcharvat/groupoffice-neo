# neo coverage C04: core grid, button, toolbar, menu: behaviour checklist

Card `20261217-135334-neo-coverage-c04-core-grid-button-toolba` (plan: `docs/neo-test-coverage.md`). Scope
`www/views/neo/src/{grid,button,toolbar,menu}`. Rows: the HERE / DONE / REPLACED / FIXED members of the scope's
classes in `docs/neo-core-member-diff.md`, then behaviours behind the functions no test ran (unit report and the
notes e2e run of 2026-12-17). Unit tests are in `www/views/neo/tests/`, core specs in `www/views/neo/e2e/`, module
specs in `www/go/modules/community/<module>/views/neo/e2e/`. **New** marks a test this card added.

## Member diff rows

| Behaviour | Test that asserts it |
|---|---|
| DateColumn / NumberColumn right aligned (`cellAlign`) | `tests/formatHelpers.test.mjs`, `tests/cellEditing.test.mjs` |
| Grid masks "Loading..." while its store loads (`loadMask`), Ctrl/Cmd+A selects all, "Deleting..." mask | card 20261217-110824: `tests/gridLoadMaskKeys.test.mjs`, `e2e/gridLoadMaskKeys.spec.mjs` |
| Cells escaped by default, `htmlValue` opts out (GridView `htmlEncode`) | `tests/gridListWiring.test.mjs`, `tests/stringFieldsKeepTags.test.mjs` |
| Total "items" in the title (`totalDisplay`) | `tests/tableTitle.test.mjs`, `tests/gridTrait.test.mjs` (TableTitle) |
| Collapsing groups (`collapsibleGroups`), escaped summary cells | `tests/gridSummary.test.mjs` (group header markup escaping: no test yet; no module groups a grid, `enableGrouping` is used only by the dev demo) |
| Header menu "Group by this field" / "Don't group", grouping kept in the state (`groupchange`) | `tests/gridTrait.test.mjs` (group by, state) |
| Multi select toolbar: "{count} selected", Back clears the selection | **new** `e2e/listToolbarUsers.spec.mjs` |
| Delete confirmation texts, one error dialog for refused rows | `tests/entityActions.test.mjs` |
| Legacy store paging → loadMore on scroll; `deleteRecords` (delete_keys) | `tests/jsonStore.test.mjs`; notes "more notes load on scroll" (`notesGridBooks.spec.mjs`) |
| Double click / Enter opens the dialog (entityActions), row click fires `navigate`, `selectionChange` | `tests/entityActions.test.mjs`, `tests/gridTrait.test.mjs`; notes grid "double click, Delete key" |
| Empty text "No items found" in an empty grid | **new** `e2e/listToolbarUsers.spec.mjs` (after the delete) |
| Row action buttons (`actionColumn`: `dataField`, `hidden` / `disabled` per row, no navigation on click) | `e2e/actionTableGrid.spec.mjs`, `e2e/rowMenuHover.spec.mjs`, `tests/coreComponents2.test.mjs` |
| CheckColumn `disabledField`, disabled look, `afterEdit` | `tests/cellEditing.test.mjs`, `e2e/coreGapsInvoices.spec.mjs` (business) |
| Selection check box right click "Select all / none / Deselect others"; shift+arrow range | card 20261217-111936: `e2e/gridSelectionGaps.spec.mjs`, `tests/gridSelectionGaps.test.mjs` |
| `datecolumn` smart date with full date as title, "-" when empty | card 20261217-111936: `tests/gridSelectionGaps.test.mjs` |
| Freeze columns from the header | deferred: card 20261217-111936 (freeze) adds it and its test |
| `showColumnMenu()`: one menu, no neo "Columns" button | `e2e/gridHeaderMenuName.spec.mjs` (calls the method; a module's own button is not clicked) |
| Header menu "Sort ascending" / "Sort descending", header click sorts, ⋮ of the last header toggles the column chooser | **new** notes "the header menu and a header click sort, …" (`notesGridBooks.spec.mjs`) |
| Column chooser lists the hideable columns and the custom fields | notes "columns, search, open, …" (`notesGridBooks.spec.mjs`) |
| StoreMenu: item per record (default field), `itemConfig`, `recordClick`, reload during a load | `tests/coreHelpers.test.mjs`; another `displayField` and the `load` event: no test yet (no module uses StoreMenu) |
| EmojiMenu: grid of emojis, `emojiSelect` inserts at the caret | **new** `notes/…/e2e/notesEmojiMenu.spec.mjs` |
| ColorMenu: palette, "Auto" marked without a colour, the chosen swatch marked, "Auto" clears, `colorSelect` | **new** `tasks/…/e2e/taskColorMenu.spec.mjs`; value parsing **new** `tests/colorMenu.test.mjs` |
| Menu built on each `showAt()` (GOUI `beforeshow`), focus, outside click closes | `tests/menuList.test.mjs`, `e2e/menuFocusOnOpen.spec.mjs`, `e2e/menuInDialog.spec.mjs` |
| ComponentMenu (a component as a menu): toggles, a field inside keeps it open, Escape and an outside click close it | `e2e/htmlTooltipComponentMenu.spec.mjs`, `tests/htmlTooltipComponentMenu.test.mjs` |
| Button double-click guard, `allowFastClick`; hover-switch of toolbar menus | card 20261217-111937: `tests/buttonClicks.test.mjs`, `e2e/buttonClicks.spec.mjs` |
| SplitButton (main action + menu) | `tests/splitButton.test.mjs`, `e2e/splitButton.spec.mjs` |
| CollapseButton (target, toggles `hidden`, state) | `tests/buttonClicks.test.mjs`, `tests/coreDateIntervalPatch.test.mjs` |
| SearchButton: icon + "Search", active search shown on the button, `search` with '' clears, Escape closes, filter-name suggestions | card 20261217-110825: `tests/searchButtonEscapeSuggestions.test.mjs`, `notes/…/notesSearchSuggestions.spec.mjs` |
| ListToolbar runs the text through `searchFilters` and sets the store filter | **new** `e2e/listToolbarUsers.spec.mjs`; `tests/listToolbar.test.mjs` |

## Uncovered functions turned into behaviours

| Behaviour | Test that asserts it |
|---|---|
| ListToolbar ⋮: host items + Export + Delete, Delete disabled without a selection (`showMoreMenu`, `moreMenuItems`) | **new** `e2e/listToolbarUsers.spec.mjs` |
| Multi select toolbar Delete: confirmed, the server destroyed the rows, they leave the grid | **new** `e2e/listToolbarUsers.spec.mjs` |
| Entity row menu from a right click (selects the row) and from the row ⋮: Edit opens the dialog, Delete destroys (`onRowMenuEvent`, `showRowMenu`) | **new** `e2e/listToolbarUsers.spec.mjs` |
| GridPanel header click sorts (`HeaderButton.onClick`), ⋮ toggle (`toggleColumnMenu`) | **new** notes header test (`notesGridBooks.spec.mjs`) |
