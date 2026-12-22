# Address book: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The address book has no GOUI client in
26: the 26 column is the classic `views/extjs3`, which is also the 6.8 one. Differences and gotchas of the port:
`README.md`.

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` | `Index.mjs` (`ModuleRegistry.register`) | |
| `MainPanel.js` | `view/Main.mjs` `GO.community.addressbook.view.Main` (`GO.modules.ModulePanel`) | route `#addressbook` |
| `ContactGrid.js` (`enabledColumns`) | `view/ContactGrid.mjs` `GO.community.addressbook.view.ContactGrid` (`GO.grid.GridPanel`, `enabledColumns` as ExtJS) | Main center, DuplicateDialog |
| `ContactCombo.js` `ContactCombo` (`isOrganization`, `addressBookId`, `permissionLevel`, `newAddressBookId`, `setIsOrganization()`) | `form/ContactCombo.mjs` `GO.community.addressbook.form.ContactCombo` (`GO.form.ComboBox`, same options) | core custom field type Contact, other modules' dialogs (sf/epo documents, sf/instances customers, amd: their own port cards) |
| `ContactCombo.js` `ContactComboReset` | `form/ContactCombo.mjs`: every neo combo has a clear trigger | |
| `ContactCombo.js` `OrganizationCombo` | `form/OrganizationChips.mjs` `GO.community.addressbook.form.OrganizationChips` (`GO.form.Chips`) | ContactDialog, ProfilePanel |
| `SystemSettingsPanel.js` `autoLinkAddressBookIds` (`go.form.Chips` over `AddressBook`) | `form/AddressBookChips.mjs` `GO.community.addressbook.form.AddressBookChips` (`GO.form.Chips`) | SystemSettingsPanel |
| `AddressBookCombo.js` (`AddresBookCombo`, typo of the same class) | `form/AddressBookCombo.mjs` `GO.community.addressbook.form.AddressBookCombo` | ContactDialog, ImportDialog, ProfilePanel, SettingsPanel |
| — (classic modules configured a `go.form.ComboBox` over `AddressBookGroup` inline, e.g. sf/smartemailing) | `form/GroupCombo.mjs` `GO.community.addressbook.form.GroupCombo` (`GO.form.ComboBox`, `addressBookId`, `setAddressBookId()`) | sf/smartemailing ListMappingDialog (follow-up card) |
| `AddressBookTree.js`, `TreeLoader.js` | `view/AddressBookTree.mjs` (`GO.tree.TreePanel`) | Main west, core RecipientPicker |
| `ContactDetail.js` | `view/ContactDetail.mjs` `GO.community.addressbook.view.ContactDetail` (`GO.detail.Panel`: contact card with `nameHeaderHtml()` / `iconListHtml()`, Company `PropertyList`, Notes card; cards custom fields, module cards, links, comments, action date, files, history; ⋮ is Main's contact menu) | Main east |
| `ContactDialog.js` | `view/ContactDialog.mjs` | Main, ContactCombo "+", linkWindow |
| `NameField.js`, `EmailAddressesField.js`, `PhoneNumbersField.js`, `AddressesField.js`, `DatesField.js`, `UrlsField.js` | `view/fields.mjs` (field builders) | ContactDialog, ProfilePanel |
| `ICDCombo.js` | `view/icd.mjs` | ContactDialog |
| `AddressBookDialog.js`, `GroupDialog.js` | `view/AddressBookDialog.mjs`, `view/GroupDialog.mjs` | Main |
| `ContactContextMenu.js` | `Main` contact menu (`showContactMenu()`) | Main grid and detail |
| `DuplicateDialog.js` | `view/DuplicateDialog.mjs` | Main ⋮ |
| `LabelsDialog.js` | `view/LabelsDialog.mjs` | Main ⋮ |
| `BirthdaysPortlet.js`, `BirthdaysPortletSettingsDialog.js` | `view/BirthdaysPortlet.mjs`, a `GO.grid.GridPanel` as in 26 (avatar, name, address book, birthday, age; `openSettings()`) | start page |
| `SettingsPanel.js`, `SettingsProfilePanel.js`, `SystemSettingsPanel.js` | `view/SettingsPanel.mjs`, `view/ProfilePanel.mjs`, `view/SystemSettingsPanel.mjs` | My account, System settings |
| `CustomFieldSetDialog.js`, `customfield/ContactDialog.js`, `customfield/MultiContactDialog.js` | `customFieldsAdmin.mjs` | System settings → Custom fields |
| `customfield/Contact.js`, `customfield/MultiContact.js` | core `src/customfields/types.mjs` (Contact, MultiContact) | every entity with custom fields |
| `customfield/ContactRelationGrid.js` | core `src/customfields/CustomFieldRelationGrid.mjs` | ContactDetail |
| `Utils.js` | `util.mjs` | |
| `Module.js` `links` | `linkWindow.mjs` (ModuleRegistry `linkWindows`) | "Add link" → Contact / Organization |
| store `fields` | `model/Contact.mjs` | ContactGrid |
| `SelectDialogPanel.js` (the contacts tab of `go.util.SelectDialog`) | core `src/view/RecipientPicker.mjs` contacts tab (`createContactSide()`): `view/AddressBookTree.mjs` (start in the last or default address book, a group narrows to its members), core `NavMenu` organization / contact, core `GO.filter.FilterPanel` with `filters.mjs` `CONTACT_FILTERS` (shared with Main) | e-mail composer (`RecipientCombo`), calendar ParticipantField |

## Decisions

- **ContactCombo filter.** As ExtJS: write permission (`permissionLevel`), persons unless `isOrganization` is
  true or null, `addressBookId` when given; a caller's `jmapFilter` goes on top. Sort and the shown name follow the
  user's "sort names by" (organizations by name). The list row is the ExtJS template: avatar, name, first e-mail
  address, "organizations - address book" (relations `organizations`, `addressbook` as `Module.js`), in core
  PrincipalList's `go-principal-list` look. The "+" opens ContactDialog for the combo's type in `newAddressBookId`,
  else the user's default address book.
- **ContactGrid columns** are built when the grid is created: the name column and the sort follow the user's
  address book settings, which `Index.mjs` loads before the main view. DuplicateDialog uses it with the ExtJS
  DuplicateDialog columns and `stateId` `contact-duplicate` (before: its own four columns, sorted by name, pages of
  100). Its sort now follows "sort names by" and it loads 40 per scroll step, as the ExtJS ContactGrid it uses.
- **Custom field type Contact** (core `src/customfields/types.mjs`) uses `ContactCombo` as ExtJS did, with read
  permission (`docs/neo-code-style.md`, "Core pickers: decisions").
- **GroupCombo typing.** `AddressBookGroup` (`model/Group.php`) has `textFilterColumns()` `name`, so the typed
  text filters the groups (the classic inline combos listed every group). Test: `tests/go/modules/community/addressbook/model/GroupTest.php`.
