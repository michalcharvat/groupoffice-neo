# neo test coverage C02: core form (`www/views/neo/src/form/`)

Card `20261217-135334-neo-coverage-c02-core-form`, part of `docs/neo-test-coverage.md`. The checklist is the HERE /
REPLACED / FIXED rows of `docs/neo-core-member-diff.md` whose neo side is in `src/form`, plus the functions the
coverage report listed as uncovered. Each row names the test that asserts the behaviour (unit tests in
`www/views/neo/tests/`, e2e specs in `www/views/neo/e2e/` and the modules' `views/neo/e2e/`).

New in this card: unit `formFieldValues`, `dateRecurrenceFields`, `entityPanelSave`, a save test in
`batchEditDialog`; e2e `formFieldsTyping` (New / Edit task: duration, colour, combo ×, recurrence), `dateRangeFilter`
(History date filter).

The gap cards of the member diff in this scope add their own tests and are not repeated here:
`20261217-110825-neo-core-formgroup-starter-row-focus-on`, `…-multiselect-field-storebasepara`,
`…-small-form-field-details-blobfi`, `…-attach-insert-from-files-attach`, `…-recipientcombo-suggestions-from`,
`…-combobox-selectfirst-and-before`, `20261217-111936-neo-core-core-display-field-renderer-htm`,
`…-datepicker-month-year-lists-and`, `…-form-details-from-goui-chips-ke`, `…-autocompletechips-multi-select`,
`…-htmleditor-default-toolbar-and`, `…-formcontainer-keeps-unknown-val`,
`20261217-112135-neo-core-htmleditor-ctrl-enter-submit-an`.

## Member diff rows

| class → neo | behaviour | test |
|---|---|---|
| AttachmentsField | value `[{blobId, name}]` | e2e/addFromFiles; tests/blobEditors |
| AttachmentsField | Delete (remove button), Upload ("Attach files") | community/comments e2e/comments ("files attached with \"Attach file\" …") |
| AttachmentsField | Add from GroupOffice | tests/selectFromFiles; e2e/addFromFiles |
| AttachmentsField | Open (link to the blob) | none: a plain `<a href>` to the download URL |
| BatchEditDialog | `wrapItems` (module fields in checkbox rows), `ids`, save with `Entity/set` (a `createFormItems` override on its own: not asserted) | tests/batchEditDialog; community/notes e2e/notesGridBooks ("batch edit of the selected notes") |
| BatchEditDialog | Save disabled while saving, a refusal keeps it open, success closes | tests/batchEditDialog ("save(): Save is disabled while saving …") **new** |
| CheckboxGroup | value = array of checked values | tests/smallFields |
| Chips | `limit`, `entity`, `options`, `queryArgs` (a non-empty `jmapFilter`: not asserted), `pickerRecordToValue`, `Entity/get` of the value, create from the menu | tests/chipsColorCreate, chipsMultiSelect, customFieldMultiSelect, formFields |
| Chips | `required` (allowBlank) | tests/formFieldValues ("required (ExtJS allowBlank false): no chips is invalid") **new** |
| Chips (SuperBoxSelect) | Enter adds typed text, ArrowDown opens the menu, per-chip delete | tests/chipsColorCreate, sortableFields; community/notes e2e/notesDetailDialog |
| Chips (SuperBoxSelect) | Backspace in the empty input removes the last chip | tests/formFieldValues ("Backspace in the empty input …") **new** |
| ComboBox | `selectFirst()`, `beforeSelect` veto | tests/jmapComboSelectFirst; e2e/comboSelectFirstBeforeSelect |
| ComboBox | `listConfig` / `displayRenderer`, `groupField` | tests/comboListConfig, jmapComboDisplayRenderer, tasksComponents |
| ComboBox | allowNew "Create new" | tests/jmapComboAllowNew |
| ComboBox | forceSelection on leave (assertValue), `resolveValue` "Not found or no access!", preset id → record | tests/jmapComboErase, jmapComboSelectFirst, jmapComboDisplayRenderer |
| ComboBox | the combo's queryArgs reach `Entity/query`, event `select` | tests/jmapStoreQueryArgs, pickUserChange (`filterName` with another key than `text`: not asserted) |
| ComboBoxReset → clearCombo | the × trigger empties the combo and the server gets null | e2e/formFieldsTyping ("Edit task: × of a combo empties it …") **new**; tests/jmapComboErase |
| DateRangeField | `setRange()` / presets / value / `getRange()` / `toText()` / clear | tests/dateRecurrenceFields **new** |
| DateRangeField | the user picks presets, a custom range (From / Until dialog) and clears: the list's filter and rows follow | e2e/dateRangeFilter **new** |
| Dialog | `maximizable`, `entityName`, `hasLinks` / link buttons, closing with changes asks | community/notes e2e/notesDetailDialog |
| Dialog | `closeOnSave`, `afterSave` / `save`, Save disabled while saving | tests/formWindowApply |
| Dialog | `addCard`, loaded values reach the named fields | tests/formWindowCards |
| Dialog | `titleField`, `focusFirstInvalid`, a reload waits until the form is ready | tests/formWindowTitle, formWindowInvalid, formWindowExternalChanges |
| Dialog | read-only custom field sets, `getCustomFieldSets` | tests/customFieldReadOnlySets; e2e/customFieldReadOnlySets |
| Dialog | the error texts of a failed save | covered as the EntityPanel `saveerror` below; the toast text is not asserted |
| DurationField | value in outputFormat (`s`, `j`, `iso`, `h:I`), `maxValue` / `minValue` in minutes | tests/formFieldValues **new** |
| DurationField | typing hours and minutes (minutes stop at 59), max error, saved seconds | e2e/formFieldsTyping ("New task: typed duration …") **new** |
| DurationField, ColorField | `userChange` only for a new value | tests/formFieldValues ("change events a module listens to") **new** |
| EntityPanel | `getModified()` sends a change only the field sees; only changed fields are sent | tests/formFields, entityPanelSave **new** (`getEntityValues()` / `isModified()` on their own: not asserted) |
| EntityPanel | load, `Entity/get`, "modified by someone else"; `Entity/set` | tests/formWindowExternalChanges, formWindowCards; entityPanelSave **new** |
| EntityPanel | `beforesave` adds to the data or cancels; refused update → `saveerror` with the server's text ("Permission denied"); validation errors mark the field | tests/entityPanelSave **new** |
| BlobField | `idOnly`, `clearable`, upload on select, Remove, failure error | tests/formFieldDetails, coreComponents3, blobUpload; e2e/moduleComponents3 |
| BlobField | change after a successful upload, disabled blocks upload | none (the success path is in tests/blobUpload as value, not as event) |
| FormContainer | `getChildFields`, `applyValue(v, true)` / reset, unknown values kept | tests/formContainerKeepUnknown |
| FormGroup | rows, `addButtonText`, sortable / drag, starter row, dirty, required-group validity (a row field's shown error: not asserted) | tests/formGroupStarterRow, coreComponents2, sortableFields; e2e/formGroupStarterRow |
| MapField (FormGroup mapKey) | keyed map, new numeric keys, removed keys leave, duplicate keys invalid, required | tests/formFieldValues **new** |
| GridField | value = rows | tests/cellEditing |
| ImageField | upload, delete clears the error, upload error | tests/blobUpload |
| PasswordGeneratorField | generate trigger, tooltip and aria-label | tests/formFieldDetails; e2e/formFieldDetails |
| RadioGroup | value, required | tests/smallFields |
| RecipientCombo | suggestions from `Search/email` | tests/recipientComboMenu; community/addressbook e2e/recipientSuggestions |
| RecurrenceField | presets for the start date (nth weekday, last week), `toText()`, value copy | tests/dateRecurrenceFields **new** |
| RecurrenceField | Customize dialog (interval, weekdays, ends after n) and a preset, saved on the task | e2e/formFieldsTyping ("Edit task: …") **new** |
| TimeField | seconds / minutes / H:i:s | tests/smallFields |
| multiselect Field / Window | `idField`, `entity`, value, queryArgs, Save on Enter | tests/smallFields, multiselectQueryArgs; e2e/coreGroups |
| ColorField | 6 hex digits, `#` dropped, placeholder colour, hex box, palette, clear, Enter | tests/formFieldValues **new** |
| ColorField | the palette menu picks a colour that the server saves | e2e/formFieldsTyping **new** |
| GO.form.ComboBox (legacy) | preset id → `remoteText` | tests/jsonStore |
| DateTimeField | date + time, the max error, userChange | tests/timeZone; community/tasks e2e/alertsKeepProperties |
| HtmlEditor | Ctrl+Enter, dropped files uploaded, Enter; pasted images saved as blobs | tests/htmlEditorChat; community/notes e2e/notesDetailDialog |
| NumberField | decimals / multiplier, Number value, errors | tests/smallFields |
| NumberField | fixPrecision on leaving the field | tests/formFieldValues **new** |
| SelectCountry | "No country selected" | tests/formFieldDetails; e2e/formFieldDetails |
| SelectCountry | label Country, ISO value, forceSelection | tests/formFieldValues **new** |
| BoolCheckBox (XCheckbox) | true / false value, required = must be ticked | tests/formFieldValues **new** |

Left without an own test, as neo.mjs behaviour the class only inherits (`reset`, `hidden`, `focus`, `labelText`,
`error_`): DateRangeField reset, DateTimeField reset / hidden, FormContainer focus, RecurrenceField labelText,
BoolCheckBox error. Not tested yet: AttachmentsField Open link, BlobField change event and disabled upload,
ImageField click-to-choose, HtmlEditor `required` and Tab in lists, multiselect `rowData()` override and its
"No items to display" / window title texts.

`ListField` (155 lines) is used only by the developer demo pages (`src/dev/demo`), no module imports it: no test
was written for it.

## Coverage

`npm run coverage` (the mocha unit tests + every e2e spec of core, community, legacy, amd and sf) on go-cards :8030,
2026-12-17, branch at `ecd8560be7` plus this card's tests:

| scope | files | code lines | unit % | e2e % | either % | functions either % |
|---|---|---|---|---|---|---|
| core/form, baseline (:8038) | 65 | 8834 | 72.4 | 67.3 | 83.8 | 77.6 |
| core/form, after | 67 | 9221 | 81.1 | 76.5 | 90.8 | 86.2 |

Target (>= 85 % of code lines, >= 75 % of functions) met. The e2e part is higher partly because the sf specs ran
this time (they failed to load in the baseline run). The run: 592 e2e tests in 2.6 h, 467 passed, 64 failed, 54
skipped, 7 not run; the failures are other screens (sf dashboard / mediaplayer / presenter on hosts the card cannot
reach, the e-mail specs without the greenmail-neo SMTP host, amd crew / portcall, phone and grid core specs, the notes book west panel), none
of this card's specs. One checklist carrier failed and is fixed here: community/comments e2e/comments ("files attached …")
still clicked the editor toolbar's attach as a `label[for]`, which it no longer is since the HtmlEditor default toolbar
(a1c769a5dc, a `data-cmd="attach"` button); with that selector it passes. The unit run has the 3 known failures of
`tests/moduleBulkDelete.test.mjs`.
