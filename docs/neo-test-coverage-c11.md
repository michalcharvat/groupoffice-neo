# neo test coverage C11: core custom fields, permissions, groups, users

Card `20261217-135335-neo-coverage-c11-core-custom-fields-perm`, part of `docs/neo-test-coverage.md`. Scope:
`www/views/neo/src/{customfields,permissions,groups,users}` (34 files). The checklist is the HERE / REPLACED rows of
`docs/neo-core-member-diff.md` whose neo side is a file of the scope, plus the functions the coverage report listed as
uncovered (baseline map: unit run of this card + the full e2e run of the triage card 20261217-181529). Each row names
the test that asserts the behaviour (unit tests in `www/views/neo/tests/`, e2e specs in `www/views/neo/e2e/`).

New in this card: unit `customFieldConditions`, `customFieldTypes` (types, DateTimeField, grid column names); e2e
`customFieldsAdmin` (4 tests), `systemSettingsUsers` (5 tests), `groupModules`.

## Member diff rows

| class → scope file | behaviour | test |
|---|---|---|
| go.customfields.SystemSettingsPanel → customfields/SystemSettingsPanel | the entities with custom fields and their module; a double click or Edit opens the entity | e2e/customFieldsAdmin (builds…, every type…); e2e/actionTableGrid |
| go.customfields.EntityPanel / EntityDialog → customfields/EntityDialog | "Add field set", the types menu of a field set row, Move up saves the order, a double click edits, Delete after the confirmation (gone on the server and from the list), "Import" of a JSON file (the set and its fields back), Export. Not asserted: the texts of the confirmation, the "Deleting..." / "Importing..." masks and "Import messages", Move down, drag and drop | e2e/customFieldsAdmin "an administrator builds, orders, exports, deletes and imports …" |
| go.customfields.ExportDialog → customfields/ExportDialog | the field sets checked, only the checked ones exported, a JSON download | e2e/customFieldsAdmin |
| go.customfields.FieldSetDialog → customfields/FieldSetDialog | name, "Show as tab" (then "Show on tab" off), the row shows "Tab", saved as isTab | e2e/customFieldsAdmin |
| go.customfields.FieldDialog + type dialogs → customfields/FieldDialog, fieldTypes | "Type: <label>", the name fills the database name, the database name cleaned, required / conditionally required exclusive, an unparsable "Required condition" refused ("The value was not formatted correctly"), per type a settings field of its own (the "every type" test opens each type of a fixed list and checks one field per type), Notes without database name, Notes / Function / Template without prefix | e2e/customFieldsAdmin (builds…, every type…) |
| go.customfields.type.Select options → customfields/SelectOptionsField, type/OptionDialog | Add option (Enter saves), a double click edits, an unchecked option is saved disabled | e2e/customFieldsAdmin; tests/selectOptionsField |
| Text.js checkRequiredCondition() → customfields/conditions, FormFieldSet.applyConditions() | AND / OR / brackets, "is (not) empty", = != < > <= >= (numbers as numbers), checkbox 1 / 0, select by id or text; a conditionally hidden field hides, a conditionally required one blocks the save | tests/customFieldConditions; e2e/customFieldsAdmin "conditions of custom fields …" |
| type/*.js renderDetailView, createFormFieldConfig, getColumn → customfields/types, fields/DateTimeField | detail and cell HTML per type, escaped (Text, TextArea, EncryptedText "Point to view value", Number / Function in the user's format, Date, DateTime, Checkbox / YesNo, Select / MultiSelect paths and disabled options, User / Group / Contact names, MultiContact links, Html sanitized, Notes, Attachments links / thumbnails, Data JSON, module types and the fallback); the form field per type (label with prefix / suffix, hint, required, regex check, maxLength, decimals) | tests/customFieldTypes; tests/customFieldContact, customFieldMultiSelect, customFieldPhoneSelectColors |
| CustomFields.getColumns / Text.getRelations → customfields/gridColumns | a column per field (hidden in grid), names of user / group / contact cells loaded per load, renamed or deleted names follow, a failed load keeps them | tests/customFieldTypes "custom field grid columns"; e2e/customFieldColumnsMarkdownImages |
| CustomFieldRelationGrid.js → customfields/CustomFieldRelationGrid | the entities pointing at the shown one, under the field's panel title, collapsed without expandByDefault, linked; no card without rows | e2e/customFieldsAdmin "a contact field with \"Show information panel\" …" |
| DetailPanel edit tool → customfields/DetailFieldsets, EditFieldSetDialog | the set card's edit tool opens a dialog with only that set's fields (conditions apply), saves them, the card shows the new value | e2e/customFieldsAdmin "conditions of custom fields …" |
| form/Dialog.js getCustomFieldSets → customfields/form | read-only sets left out | e2e/customFieldReadOnlySets (card 20261217-110825-…-form-dialog-leaves-out-read-onl); tests/customFieldReadOnlySets |
| phone one column | detail field sets one column on a phone | card 20261217-110825-neo-core-custom-fields-on-phone-one-colu |
| detail columns | the "columns" of a set in the detail | card 20261217-111937 (tests/customFieldDetailColumns) |
| go.groups.GroupDialog, GroupModuleGrid → groups/GroupDialog, GroupModuleGrid | a new group with a member, the Modules card (admin): a module on ("Use"), its rights drop-down (notes: "Change note book"), saved as Module.permissions; a change of only the modules saves; Admins locked; "Members" | e2e/groupModules; e2e/coreGroups |
| go.groups.SystemSettingsGroupGrid → groups/SystemSettingsGroupGrid | Add, the members' names in the row, Delete after the confirmation, no Delete for a system group, "Group defaults" opens the default permissions of Groups | e2e/groupModules |
| go.users.UserGroupGrid → users/UserGroupGrid | a group's first members "and {count} more" (`groupCell`); the empty text is the grid default | tests/formWindowSharePanel (groupCell) |
| GroupMemberWindow, GroupUserGrid, GroupChips, GroupCombo | members list (read-only), group chips without personal groups | e2e/coreGroups |
| go.users.CreateUserWizard → users/CreateUserWizard, password | invalid user name refused, the recovery e-mail follows the e-mail, too short / unconfirmed password not saved, "Generate password" fills both and shows it, Everyone + default groups, the new user's account dialog opens, the password logs in | e2e/systemSettingsUsers |
| go.users.SystemSettingsUserGrid → users/SystemSettingsUserGrid | Archive (confirm, disabled on the server, leaves the list), "Show disabled", "You can't archive yourself", "Login as this user" (confirm, the session becomes the user), User defaults, Permissions overview; search, ⋮, multi select, Edit / Delete | e2e/systemSettingsUsers; e2e/listToolbarUsers |
| go.permissions.AclOverviewGrid → permissions/AclOverviewDialog | rows with levels ("Read only" … "Manage"), Groups / All, the module filter | e2e/systemSettingsUsers |
| go.users.UserDefaultsWindow → users/UserDefaultsWindow | Cancel and Escape ask before discarding, No keeps the change, Save stores it | e2e/systemSettingsUsers; e2e/coreGroups (its fields) |
| go.permissions.SharePanel → permissions/SharePanel, legacyAcl | levels, add / remove groups, members of a group | notes e2e (note book permissions), e2e/coreGroups, systemSettingsLists; tests/formWindowSharePanel, legacyAcl; card 20261217-110826 (TabbedFormDialog permissions) |

## Uncovered functions after this card and why

Measured 2026-12-18 on :8034, scope specs only (see `docs/neo-test-coverage.md`, "After C11"). In that run
`groupModules` stopped at its first save (fixed since: the test now waits for `formReady`), so the groups files below
are lower than with a passing run.

| file | uncovered | why |
|---|---|---|
| customfields/EntityDialog | drag and drop (`onDrop`, `drop`), the "Move down" handler, error paths of a move | the order is asserted through Move up; drag and drop has no e2e in this card |
| customfields/FormFieldSet | listeners of conditions on field types not used in the specs, `.catch` of a failed load | the conditions themselves: tests/customFieldConditions, e2e conditions test |
| customfields/SelectOptionsField | the tree's drag and drop callbacks in the browser, expand / collapse of nested options, `isDirty` | the drop logic itself: tests/selectOptionsField; nested options are not part of the e2e field sets |
| customfields/types | five `formField` functions (lines 269, 275, 336, 382, 415) | the detail and cell HTML of every type are asserted (tests/customFieldTypes), not every type's form item |
| customfields/customFields, fieldTypes, form, ExportDialog, OptionDialog, FieldDialog | error callbacks, Cancel handlers, `beforeSave` of Attachments fields | no-op or error paths; no Attachments field in the specs |
| groups/GroupDialog, GroupModuleGrid, SystemSettingsGroupGrid | save of the modules, `syncRows`, row menu Delete, Group defaults | the `groupModules` failure above; the spec covers them and passes on its own |
| permissions/SharePanel, AclOverviewDialog | `setAclId` of a legacy ACL, the module filter's `change` | legacy ACLs: card 20261217-110826 |
| users/SystemSettingsUserGrid | Import users (`openImport`), cell renderers of hidden columns | the import is a classic (legacy) dialog |
| users/UserDefaultsWindow | load / save error, `closeOrHideAction` | error paths |

## Found on the way

- The server's custom fields export (`go\core\controller\FieldSet::exportToJson()`) leaves out a field's
  `relatedFieldCondition` and `conditionallyRequired`/`conditionallyHidden`, so an import loses the conditions. That
  is GroupOffice core (the classic client exports through the same method), not neo.

