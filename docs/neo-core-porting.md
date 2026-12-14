# Core screens: component map 6.8 → 26 → neo (2026-12-07)

The core screens (System settings and its cards, My account, the pickers they share) ported **by component, not
by page**, like the modules (`docs/neo-code-style.md`, "Port by component, not by page"; reference
`www/go/modules/community/notes/views/neo/PORTING.md`). One section per area: the classic component, its GOUI
counterpart in 26 and the neo component that pages assemble. A source component neo does not need has one line
with the reason.

- **6.8**: `~/Projects/groupoffice68/www/go/core/views/extjs3/<area>/` (ExtJS 3). 26 has the same files except
  the ones marked *26 only*.
- **26 GOUI**: `www/views/goui/groupoffice-core/script/` (submodule). GOUI 26 has no core screens of its own (System
  settings, My account, users and groups stay ExtJS in 26); it has only the shared pieces named below. "—" = none.
- **neo**: `www/views/neo/src/<area>/`, className `GO.<area>.<Name>` (ExtJS name with `GO.` for `go.`).

The row-by-row status of every ExtJS file (done / partial / not needed) stays in `docs/neo-core-map.md`; this file
is the component view: which neo component a page uses for each reusable piece.

## Users (`users/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `SystemSettingsUserGrid.js` | — | `users/SystemSettingsUserGrid.mjs` `GO.users.SystemSettingsUserGrid` | System settings → Users |
| `CreateUserWizard.js`, `CreateUserAccountPanel.js`, `CreateUserPasswordPanel.js` | — | `users/CreateUserWizard.mjs` `GO.users.CreateUserWizard` (the account and password panels are its cards: no other user) | SystemSettingsUserGrid "Add" |
| `UserDefaultsWindow.js` | — | `users/UserDefaultsWindow.mjs` `GO.users.UserDefaultsWindow` (+ `GO.users.UserDefaultsPanel`) | SystemSettingsUserGrid |
| `UserGroupGrid.js` | — | `users/UserGroupGrid.mjs` `GO.users.UserGroupGrid` | UserSettingsDialog (groups tab) |
| `UserCombo.js` (`go.users.UserCombo`, `…Reset`) | `components/PrincipalCombo.ts` | `PrincipalCombo.mjs` `GO.PrincipalCombo` with `principalEntity: 'User'` (no own class: the GOUI one is the same combo) | custom field type User, module dialogs |
| `UserGrid.js`, `SelectDialogPanel.js` | `components/picker/RecipientPicker.ts` | `view/RecipientPicker.mjs` `GO.view.RecipientPicker` (its users tab: group filter + user grid; their only user) | "Select people" |
| user chips (`go.form.Chips` over the Principal store with `entity: 'User'`, configured per screen) | — | `users/UserChips.mjs` `GO.users.UserChips` (value: user ids as numbers; the user name below each name in the menu) | filter type `user` (variables, principal ids as strings as before), sf/chat ChannelDialog (follow-up card) |
| — | — | `users/password.mjs` (neo only): password rules from the core Module settings | AccountSettingsPanel, GO.form.PasswordGeneratorField |

## Groups (`groups/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `SystemSettingsGroupGrid.js` | — | `groups/SystemSettingsGroupGrid.mjs` `GO.groups.SystemSettingsGroupGrid` | System settings → Groups |
| `GroupDialog.js` | — | `groups/GroupDialog.mjs` `GO.groups.GroupDialog` | SystemSettingsGroupGrid |
| `GroupUserGrid.js` | — | `groups/GroupUserGrid.mjs` `GO.groups.GroupUserGrid` (a `GO.form.multiselect.Field` of Principals: avatar, name, description) | GroupDialog (members, `name: 'users'`), GroupMemberWindow (`checkable: false`) |
| `GroupMemberWindow.js` | — | `groups/GroupMemberWindow.mjs` `GO.groups.GroupMemberWindow` | SharePanel "View members" |
| `GroupModuleGrid.js` | — | `groups/GroupModuleGrid.mjs` `GO.groups.GroupModuleGrid` (ListToolbar + GridPanel on a Module JmapStore: a check per module; once checked, its rights in the Permissions column, a drop-down of checks like GO 26 ModulePermissionCombo) | GroupDialog → Modules |
| `ModulePermissionCombo.js` | — | not needed: GroupModuleGrid's Permissions cell opens the rights as a menu of checks, no other user | |
| `GroupCombo.js` (`…Reset`) | `components/GroupCombo.ts` | `groups/GroupCombo.mjs` `GO.groups.GroupCombo` (Reset = the combo's clear trigger) | AuthAllowGroupDialog, AclOverviewDialog, GroupRights, custom field type Group, filter type `group` (single) |
| group chips (`go.form.Chips` / `go.form.multiselect.Field` over the Group store, configured per screen) | — | `groups/GroupChips.mjs` `GO.groups.GroupChips` | UserDefaultsWindow (default groups), filter type `group` (variables) |

## System settings (`systemsettings/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `Dialog.js` | — | `systemsettings/Dialog.mjs` `GO.systemsettings.Dialog`; the core cards are listed in `cards.mjs`, module cards come from ModuleRegistry `systemSettingsPanels`, titles from `moduleTitles.mjs` | user menu → System settings |
| `Panel.js` | — | `systemsettings/Panel.mjs` `GO.systemsettings.Panel` (base of every settings card over the `Module` entity; field helpers in `fields.mjs`) | GeneralPanel, AppearancePanel, NotificationsPanel, AuthenticationPanel, UserDefaultsPanel, module cards |
| `GeneralPanel.js`, `AppearancePanel.js`, `NotificationsPanel.js`, `AuthenticationPanel.js` | — | same names, `GO.systemsettings.*` (auth server fields in `authServerFields.mjs`) | Dialog |
| `SearchPanel.js` (*26 only*) | — | `systemsettings/SearchPanel.mjs` `GO.systemsettings.SearchPanel` | Dialog (admins) |
| `AuthAllowGroupGrid.js` (row editor) | — | `AuthAllowGroupGrid.mjs` + `AuthAllowGroupDialog.mjs` (the row editor as a dialog, with GroupCombo) | AuthenticationPanel |
| — (module lookup lists: amd/sf) | — | `EntityListPanel.mjs`, `LookupListPanel.mjs`, `LookupDialog.mjs`, `LookupSettingsPanel.mjs`, `LookupSettingsDialog.mjs` `GO.systemsettings.*` (neo only: one list component instead of a grid per module); the edit dialog title carries the record (`titleField`, default `name`, like the classic lookup dialogs' `titleField: "name"`) | oauth, app passwords, cron; modules apikeys, oidc, ldapauthenticator, comments, davclient, amd/sf lookup cards |
| — | — | `ModuleTiles.mjs` `GO.systemsettings.ModuleTiles` | SystemSettingsModuleGrid, ModuleSortWindow |

## Modules (`modules/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `SystemSettingsModuleGrid.js` | — | `modules/SystemSettingsModuleGrid.mjs` `GO.modules.SystemSettingsModuleGrid` | System settings → Modules |
| `GroupRights.js` | — | `modules/GroupRights.mjs` `GO.modules.GroupRights` (adds groups with GroupCombo) | SystemSettingsModuleGrid |
| `ModuleSortWindow.js` | — | `modules/ModuleSortWindow.mjs` `GO.modules.ModuleSortWindow` | SystemSettingsModuleGrid |
| `ModulePanel.js` | `components/MainThreeColumnPanel.ts` | `modules/ModulePanel.mjs` `GO.modules.ModulePanel` | most module main views (some, e.g. bookmarks, extend a Container) |

## Custom fields (`customfields/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `SystemSettingsPanel.js` | — | `customfields/SystemSettingsPanel.mjs` `GO.customfields.SystemSettingsPanel` | System settings → Custom fields |
| `EntityDialog.js`, `EntityPanel.js` | — | `customfields/EntityDialog.mjs` `GO.customfields.EntityDialog` (the panel is its content: no other user) | SystemSettingsPanel |
| `FieldSetDialog.js` | — | `customfields/FieldSetDialog.mjs` `GO.customfields.FieldSetDialog` | EntityDialog |
| `FieldSetCombo.js` | — | inline in FieldSetDialog (parent field set): its only user in 6.8, 26 and neo | |
| `EditFieldSetDialog.js` | — | `customfields/EditFieldSetDialog.mjs` | DetailFieldsets edit tool |
| `FieldDialog.js` + `type/*Dialog.js` | — | `customfields/FieldDialog.mjs` + `registerFieldType()` in `fieldTypes.mjs` (per type items), `type/OptionDialog.mjs`, `SelectOptionsField.mjs` (`type/SelectOptionsTree.js`) | EntityDialog |
| `ExportDialog.js` | — | `customfields/ExportDialog.mjs` | EntityDialog |
| `CustomFields.js`, `type/*.js` (form field, column, detail per type) | `customfields/CustomFields.ts`, `Types.ts` | `customFields.mjs`, `types.mjs` (`TYPES`), `form.mjs`, `gridColumns.mjs`, `conditions.mjs`; the type User uses PrincipalCombo, Group GroupCombo, Contact addressbook ContactCombo | every entity dialog, grid and detail |
| `FormFieldSet.js` | `customfields/FormFieldset.ts` | `customfields/FormFieldSet.mjs` `GO.customfields.FormFieldSet` | GO.form.Dialog |
| `DetailPanel.js` | `customfields/DetailFieldset.ts` | `customfields/DetailFieldsets.mjs` `GO.customfields.DetailPanel` | GO.detail.Panel |
| `type/TreeSelectField.js` | `customfields/TreeSelectField.ts` | `TYPES.Select` (partial: a flat select, `docs/neo-core-map.md`) | |
| `type/DateTime.js`, `type/MultiSelect.js` | — | `fields/DateTimeField.mjs`, `form/Chips.mjs` (local `options`) | TYPES |
| `CustomFieldRelationGrid.js` | — | `customfields/CustomFieldRelationGrid.mjs` | GO.detail.Panel |

## Default permissions (`defaultpermissions/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `SystemSettingsPanel.js` | — | card `defaultpermissions` in `systemsettings/cards.mjs` around DefaultPermissionsPanel (no own class: the ExtJS one only wraps it) | System settings (admins) |
| `DefaultPermissionsPanel.js` | — | `defaultpermissions/DefaultPermissionsPanel.mjs` | the card |
| `ShareWindow.js` | — | `defaultpermissions/ShareWindow.mjs` (with GO.permissions.SharePanel) | DefaultPermissionsPanel |

## Permissions (`permissions/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `SharePanel.js` | `permissions/SharePanel.ts` | `permissions/SharePanel.mjs` `GO.permissions.SharePanel` | GO.form.Dialog `addSharePanel()` (GroupDialog, SmtpAccount, every ACL owner of the modules), default permissions |
| `AclOverviewGrid.js` | — | `permissions/AclOverviewDialog.mjs` `GO.permissions.AclOverviewDialog` (filters: GroupCombo, module) | System settings → Permissions |
| `ShareWindow.js` | — | not needed: no 26 user; a GO.form.Dialog with SharePanel covers it | |

## Cron (`cron/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `SystemSettingsCronGrid.js` | — | `cron/SystemSettingsCronGrid.mjs` | System settings → Scheduled tasks |
| `CronDialog.js`, `ParametersPanel.js` | — | `cron/CronDialog.mjs` (the parameters are its fieldset: no other user) | SystemSettingsCronGrid |
| `NewCronDialog.js` | — | `cron/NewCronDialog.mjs` | SystemSettingsCronGrid |
| `PeriodGrid.js` | — | not needed: no user in core, amd or sf | |
| `Stores.js` | — | not needed: the grid and dialog call `core/cron/*` through `client.legacy()` | |

## E-mail templates (`emailtemplate/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `GridPanel.js` | — | `emailtemplate/GridPanel.mjs` `GO.emailtemplate.GridPanel` (`templateModule`) | amd pms, iot, fleet settings; base of GO.pdftemplate.GridPanel |
| `TemplateDialog.js` | — | `emailtemplate/TemplateDialog.mjs` | GridPanel |
| `TemplateFieldset.js` | — | `templateItems()` in `emailtemplate/templateItems.mjs` (a function: modules put the fields in their own form with a prefix) | TemplateDialog, module forms |

## PDF templates (`pdftemplate/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `GridPanel.js` | — | `pdftemplate/GridPanel.mjs` (subclass of GO.emailtemplate.GridPanel) | module settings (no core user) |
| `TemplateDialog.js`, `BlocksField.js` | — | `pdftemplate/TemplateDialog.mjs` (the blocks tab is part of it: no other user) | GridPanel |

## SMTP accounts (`smtp/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `GridPanel.js` | — | `smtp/GridPanel.mjs` | sf mailqueue settings |
| `AccountDialog.js` | — | `smtp/AccountDialog.mjs` | GridPanel |
| `AccountCombo.js` | — | `smtp/AccountCombo.mjs` `GO.smtp.AccountCombo` | sf mailqueue settings |

## License (`license/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `LicenseDialog.js` | — | `license/LicenseDialog.mjs` | user menu, SystemSettingsModuleGrid "Trial license" |

## OAuth (`oauth/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `SystemSettingsPanel.js`, `ClientGrid.js` | — | `oauth/SystemSettingsPanel.mjs` (a GO.systemsettings.EntityListPanel of OauthClient: the grid is the shared list) | System settings → OAuth |
| `ClientDialog.js` | — | `oauth/ClientDialog.mjs` (+ `GO.oauth.RedirectUriField`) | SystemSettingsPanel |
| — | `auth/OAuthConsent.ts` | `view/OAuthConsentDialog.mjs` | the consent page (Viewport) |
| — | — | `usersettings/AuthorizedClientsField.mjs` | My account |

## Import and export (`import/`, `export/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `util.js` `go.util.importFile` | — | `import/importFile.mjs` + `import/ImportFileDialog.mjs` | SystemSettingsUserGrid, addressbook, notes, tasks import |
| `CsvMappingDialog.js` | — | `import/CsvMappingDialog.mjs` (+ `MappingEditor.mjs` for fixed values) | ImportFileDialog |
| `ColumnSelectDialog.js`, `SpreadSheetExportGrid.js` | — | `import/ColumnSelectDialog.mjs` (the grid is its check list: no other user) | exportEntities |
| `util.js` `go.util.exportToFile` | module main panels "Export" menu | `export/exportEntities.mjs` | GO.modules.ModulePanel `exportMenuItem()`, GO.grid.ListToolbar, addressbook |

## My account (`usersettings/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `UserSettingsDialog.js` | — | `usersettings/UserSettingsDialog.mjs` (module tabs from ModuleRegistry `userSettingsPanels`) | user menu, SystemSettingsUserGrid |
| `AccountSettingsPanel.js`, `LookAndFeelPanel.js`, `VisibleToPanel.js`, `NotificationPanel.js` (*26 only*) | — | same names, `GO.usersettings.*` | UserSettingsDialog |
| `AppPasswordsFieldset.js`, `AppPasswordDialog.js` (*26 only*) | — | `AppPasswordsPanel.mjs`, `AppPasswordDialog.mjs` | AccountSettingsPanel |

## Charts (`chart/`)

| 6.8 / 26 ExtJS | 26 GOUI | neo | Used by (neo) |
|---|---|---|---|
| `ChartComponent.js`, `BarChart.js`, `LineChart.js`, `PieChart.js` (Chart.js; `options` passed through, e.g. sf/wakatime Activity: `plugins.title`, `scales.x/y.title`) | — | `chart/BasicChart.mjs` `GO.chart.BasicChart` (one class, `type` bar / stackedBar / line / pie / doughnut; no free Chart.js `options`, named configs instead): `title`, `axisXTitle`, `axisYTitle`; legend below, classic font sizes; `padding` (classic: CSS padding on the panel around it); `axisXFormat` / `axisYFormat` (axis label formatter, CanvasJS `suffix` / `labelFormatter`); series `type: 'line'` over (stacked) bars; series `hatch: true | 'negative'` (pattern fill); legend click takes down the stale shared tool tip; no hover left on the legend / padding | dev demo `#dev/core/Chart`; sf/wakatime Activity without sf/canvasjs |
| CanvasJS screens (sf/canvasjs) | — | `chart/Chart.mjs` `GO.chart.Chart` | iot, wakatime, … |

## Decisions

- **Group pickers.** Every single-group picker is `GO.groups.GroupCombo` (it already was). The multi-group pickers
  configured inline (UserDefaultsWindow, filter type `group`) became `GO.groups.GroupChips`; ExtJS had no class for
  it (each screen configured `go.form.Chips` / `go.form.multiselect.Field` on the Group store), the name follows
  the combo, like `OrganizationChips` in addressbook. The callers keep their own filters: the default groups
  without personal groups and Everyone, the filter variable every group.
- **User chips.** The multi-user pickers configured inline (filter type `user`, sf/chat ChannelDialog) get
  `GO.users.UserChips`, the chips counterpart of `go.users.UserCombo`: Principal with `entity: 'User'` (enabled
  users, Principal's default), by name, the user name as detail. Its value is the user ids as numbers; the filter
  variable keeps the principal id strings (`pickerRecordToValue: null`) so saved filter values don't change type.
- **Group members.** `GO.groups.GroupUserGrid` (ExtJS `GroupUserGrid`) replaces the two inline Principal check
  lists of GroupDialog and GroupMemberWindow. GroupMemberWindow lists members only (`{groupId}`), GroupDialog
  every user with the members first (`groupMember`), as before.
- **Address book of new users.** UserDefaultsWindow now uses the addressbook module's `AddressBookCombo` (6.8:
  `addressbookcombo`). It lists the books the admin may write in, like 6.8; the inline neo combo listed every
  book. Deliberate change back to the classic behaviour.
- **Group check lists that stay apart.** `GO.users.UserGroupGrid` (a user's groups, with the first members of
  each) and the group filter of `GO.view.RecipientPicker` (names only, filters the users tab) look and act
  differently; they share `GO.form.multiselect.Field`, not a class.
- **Custom field type Contact uses addressbook `ContactCombo`** (`customfields/types.mjs`), as 6.8 used
  `contactcombo`, with the 6.8 options: `permissionLevel` read (the inline combo also listed every readable
  contact, no write filter), the field's `isOrganization` (unset: persons and organizations) and `addressBookId`,
  no "+" when `allowNew` is off. New against the inline combo: the list shows avatar, e-mail and organizations,
  the sort follows "sort names by", Contact/get reads `addressBookId` (the inline combo's `['id', 'name']` failed
  on it). MultiContact is `GO.form.Chips` over Contact in neo as in 6.8 (`xtype: "chips"`), no combo involved.
- **Core imports addressbook's `AddressBookCombo` statically** (UserDefaultsWindow). Addressbook is a community
  module in the core repository, so the file is always there; whether the field shows still depends on the
  `go:community:addressbook` capability.
