# Address book: feature checklist and e2e coverage

`PORTING.md` maps components; this file lists **behaviours** and says which test proves each. Made 2026-12-17 (card
M02 of docs/neo-test-coverage.md) by reading every handler, menu, route, right and permission check of the classic
client (`views/extjs3`: the 6.8 and 26 one, the address book has no GOUI client) and of neo, as
`community/notes/views/neo/FEATURES.md`.

Legend: ✓ an e2e test does it through the UI and asserts the outcome (component state and the server's end state);
◐ a test covers part of it, or calls a method instead of the control; ✗ no test; **U** a unit test proves the logic.

Paths: `N` = `views/neo/`, tests by file name (`views/neo/e2e/` of this module, `www/views/neo/tests/` for unit).

**Result (73 behaviours):**

| | rows | share |
|---|---|---|
| e2e asserts it through the UI (✓) | 46 | **63 %** |
| e2e asserts part of it (✓ with ✗ or ◐ parts, ◐) | 21 | 29 % |
| only a unit test (**U**) | 3 | 4 % |
| no test (✗) | 3 | 4 % |

Open rows: 20, 43 and 46 are core (share panel C11, export C10, batch edit C04). Rows 45, 53, 54, 58, 66, 68 and the
open parts of 16 and 22 got their tests in addressbookActions.spec, addressbookTree.spec and addressbookContacts.spec
(board card "addressbook: remaining untested rows", 2026-12-18).

Found on the way (2026-12-17): "Remove from group" (Delete while a group is shown) left the contacts in the group's
list, because neo patches an own change instead of requerying; fixed in `Main.deleteContacts()` (ExtJS removed them
from the store), asserted by addressbookContacts.spec "contact menu".

## Module entry points

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Capability gate `go:community:addressbook`, module opens | N`Index.mjs` | ◐ every spec opens it; no test without the capability (core moduleGuards.spec covers the gate) |
| 2 | Route `addressbook/contact/<id>`, also a contact outside the grid's page | N`Index.mjs`, N`view/Main.mjs` `fetchIntoDetail()` | ◐ addressbook.spec (create, show, edit, delete: `openDetail` by route), addressbookMore.spec (header search, portlet) (◐: not a contact outside the grid's page) |
| 3 | Header "+" → Contact (quick add), the new contact routed and shown | N`Index.mjs` `quickAdd`, `Main.onQuickAdd()` | ✓ addressbookMore.spec "entry points" |
| 4 | Header search result opens the contact | N`Index.mjs` `routes` | ✓ addressbookMore.spec "entry points" |
| 5 | "Add link" → Contact on an organization: a person employed by it, in the organization's book | N`linkWindow.mjs` | ✓ addressbookDialogDetail.spec "person" |
| 6 | "Add link" → Organization (or a contact on another item): linked on save | N`linkWindow.mjs` | ✓ addressbookDialogDetail.spec "person" (Contact→Contact link) |
| 7 | My account → Address book and Profile cards | N`Index.mjs` `userSettings` | ✓ addressbookTree.spec "start in" (Address book card), addressbook.spec "profile card" |

## West: views, address books, groups

| # | Behaviour | neo | test |
|---|---|---|---|
| 8 | Views All contacts / Starred / Organization / Contacts filter the grid | N`view/Main.mjs` `onNavChange()` | ✓ addressbookTree.spec "views" |
| 9 | Start in: all, starred, default book, last selected (remembered on each book click) | `Main.loadInitial()`, N`util.mjs` `settings.rememberLast()` | ◐ addressbookTree.spec "start in" (remember); **U** addressbookUtil.test (rememberLast) (◐: only "last selected"; all, starred, default not tested) |
| 10 | Tree search lists the matching books | N`view/AddressBookTree.mjs` `search()` | ✓ addressbookTree.spec "views" |
| 11 | A click on a book shows only it, checks only it, its name is the title | `Main.onTreeNodeSelect()` | ✓ addressbookTree.spec "views" |
| 12 | Check boxes: more books together (title lists them); none checked = all contacts, "All contacts" | `Main.onTreeCheckChange()`, `updateTitle()` | ✓ addressbookTree.spec "views" |
| 13 | The caret shows a book's groups; a click on a group shows its members, the group is the title | `AddressBookTree.loadNodes()`, `Main.onTreeNodeSelect()` | ✓ addressbookTree.spec "views" |
| 14 | Book ⋮: Edit (manage), Delete (manage + mayChangeAddressbooks), Add group (write); dimmed without the right | `Main.getTreeMenu()`, `deleteAddressBook()` | ✓ addressbookTree.spec "⋮ menus", "read-only book" |
| 15 | Add group: a group in that book | N`view/GroupDialog.mjs` | ✓ addressbookTree.spec "⋮ menus" |
| 16 | Group ⋮: Edit, Delete (asks); deleting the shown group shows the book again | `Main.deleteGroup()` | ✓ addressbookTree.spec "⋮ menus" (rename, delete, the shown group) |
| 17 | New follows the create right of the selected book (else the default, else the first writable) | `Main.updateNewButton()` | ◐ addressbookTree.spec "read-only book" (◐: not the fallback without a selected book) |
| 18 | "+" adds an address book, only with mayChangeAddressbooks | `Main.createWest()` | ✓ addressbookTree.spec "⋮ menus" (as administrator); ✗ hidden without the right |
| 19 | A new book gets the default salutation template; Advanced tab | N`view/AddressBookDialog.mjs` | ◐ addressbookTree.spec "⋮ menus" (◐: the template value, not the Advanced tab opened) |
| 20 | Address book permissions (share panel) | `AddressBookDialog` `addSharePanel()` | ✗ (core share panel: C11) |
| 21 | Drag contacts onto a book: moved, they lose their groups; a book without write refuses | `Main.onTreeDrop()`, `moveContacts()` | ◐ addressbookContacts.spec "drag" (two selected onto another book) (◐: the loss of groups not asserted; no read-only target) |
| 22 | Drag contacts onto a group: added; from another book they move to the group's book | `Main.dropOnGroup()` | ✓ addressbookContacts.spec "drag" (same book, from another book) |
| 23 | Saved filters (FilterPanel) narrow the grid, ANDed with books and search | `Main.onSavedFilterChange()`, N`filters.mjs` | ◐ recipientPicker.spec (the same filters in the picker); core FilterPanel: C09 |
| 24 | The tree follows changes of other sessions (push), keeping the checks | `AddressBookTree.reloadKeepingChecks()` | ◐ addressbookTree.spec (a renamed or deleted book/group shows in the tree) |

## Center: contacts grid and menus

| # | Behaviour | neo | test |
|---|---|---|---|
| 25 | A row click shows the contact in the detail and routes to it | `Main.onContactSelectionChange()` | ✓ addressbook.spec (detail, route back after delete), addressbookDialogDetail.spec |
| 26 | Toolbar search, also `name:value` | `Main.onSearch()` | ◐ addressbookContacts.spec "multi select" (◐: plain text only, not name:value) |
| 27 | Columns: the name follows "sort names by" (Last, First); organizations their own column state; index letter | N`view/ContactGrid.mjs`, N`util.mjs` `renderName()`, `indexChar()` | **U** addressbookUtil.test; ✓ addressbook.spec phone letters; ✗ desktop columns |
| 28 | ⋮ Import: vCard / JSON into the selected book (CSV, Excel: core mapping dialog) | N`view/ImportDialog.mjs` | ✓ addressbookMore.spec (vCard); CSV mapping: core C10 |
| 29 | ⋮ Look for duplicates: equal name and type, merge selected | N`view/DuplicateDialog.mjs` | ✓ addressbookMore.spec |
| 30 | Import and Export need create permission on the selected book; Export needs mayExportContacts | `Main.getMoreMenuItems()` | ✓ addressbookTree.spec "read-only book" |
| 31 | ⋮ Export → Labels: a PDF of the grid's contacts, settings remembered | N`view/LabelsDialog.mjs` | ◐ addressbookMore.spec (PDF downloaded) (◐: only that a PDF downloads) |
| 32 | Contact menu Export (vCard): one contact's card; more: Contact/export | `Main.exportVCard()` | ✓ addressbookMore.spec (one contact) |
| 33 | Contact menu Star / Unstar | `Main.contactMenuItems()`, `setStarred()` | ✓ addressbookContacts.spec "contact menu" |
| 34 | Contact menu Move to (books with create right) | `Main.moveContacts()` | ✓ addressbookContacts.spec "contact menu" |
| 35 | Contact menu Add to group (groups of the contacts' book) | `Main.addToGroup()` | ✓ addressbookContacts.spec "contact menu" |
| 36 | Contact menu Remove from group (the server's groups, not a stale record) | `Main.removeFromGroup()` | ✓ addressbookContacts.spec "contact menu"; ◐ addressbook.spec (stale record, by method) |
| 37 | Delete with a group shown asks Remove from group / Delete | `Main.deleteContacts()` | ✓ addressbookContacts.spec "contact menu" |
| 38 | Delete asks, deletes what the user may, empties the detail and the route | `Main.deleteContacts()` | ✓ addressbookContacts.spec; ◐ addressbook.spec (by method) |
| 39 | Multi select toolbar: Star | N`view/Main.mjs` `createCenter()` | ✓ addressbookContacts.spec "multi select" |
| 40 | Merge selected (toolbar): one contact with the values of all, opened in the dialog | `Main.mergeSelected()` | ✓ addressbookContacts.spec "multi select" |
| 41 | Enter and double click edit (write permission) | `Main.onConstructed()` | ✓ addressbookContacts.spec "multi select" |
| 42 | Delete key deletes the selection after asking | `Main.onConstructed()` | ✓ addressbookContacts.spec "multi select" |
| 43 | ⋮ Export CSV / Excel / HTML / JSON / vCard of the grid's query (column choice, background job) | `exportMenuItem()` | ✗ (core export: C10) |
| 44 | Contact menu Send e-mail: the composer to the first address of each contact | `Main.emailContacts()` | ◐ addressbookContacts.spec "drag" (two contacts in the composer) (◐: the names in the composer, not the addresses) |
| 45 | Contact menu Send (vCard), Print | `Main.sendVCard()`, `detail.onPrint()` | ✓ addressbookActions.spec "Send (vCard), Print" |
| 46 | Batch edit of the selection | MultiSelectToolbar `BatchEditButton` | ✗ (core batch edit: C04) |

## Contact dialog and detail

| # | Behaviour | neo | test |
|---|---|---|---|
| 47 | New → Contact / Organization in the selected book | `Main.openDialog()` | ✓ addressbookDialogDetail.spec |
| 48 | Organization: no gender, department, employer; LOB; Business tab; title "Organization: …" | N`view/ContactDialog.mjs` `setOrganization()` | ✓ addressbookDialogDetail.spec "organization" |
| 49 | Person: the name parts show while the name is edited and build the name | `ContactDialog.onFieldChange()`, N`view/fields.mjs` | ✓ contactDialog.spec, addressbookDialogDetail.spec "person" |
| 50 | Typed lists: e-mail, phone, address (country), date, URL | N`view/fields.mjs` | ◐ addressbookDialogDetail.spec (address, e-mail) (◐: address and e-mail only) |
| 51 | ICD: the schemes of the first address's country and the international ones | N`view/icd.mjs`, `ContactDialog.updateIcdOptions()` | ✓ addressbookDialogDetail.spec "organization"; **U** addressbookUtil.test |
| 52 | Employer (organizations chips): pick or create by name | N`form/OrganizationChips.mjs` | ✓ addressbookDialogDetail.spec ("Add link" preset); **U** findOrCreateOrganization.test |
| 53 | Default address book not found: asks for one and saves it as the default | `ContactDialog.onAddressBookNotFound()` | ✓ addressbookActions.spec "default book" |
| 54 | Moving a contact to another book in the dialog drops its groups | `ContactDialog` `beforesave` | ✓ addressbookActions.spec "a move in the dialog" |
| 55 | The saved new contact shows in the detail (redirectOnSave) and is selected | `Main.openDialog()` `save` | ✓ addressbookDialogDetail.spec |
| 56 | Detail: name, job, e-mail, phone, addresses, dates, address book, gender; Company card (IBAN, VAT, …); Notes | N`view/ContactDetail.mjs` `renderContact()` | ◐ addressbookDialogDetail.spec "organization" (address, IBAN, VAT, book) (◐: part of the fields) |
| 57 | Detail: an e-mail address opens the composer | `ContactDetail.onBodyClick()` | ✓ addressbookDialogDetail.spec "person" |
| 58 | Detail: a phone number calls (phone menu), an address opens the map | `ContactDetail.onBodyClick()` | ✓ addressbookActions.spec "phone and address" |
| 59 | Detail: action date saved at once | `ContactDetail.onActionDateChange()` | ✓ addressbookDialogDetail.spec "organization" |
| 60 | Detail: online profile links (bare user names → profile URL) | N`util.mjs` `transformUrl()` | **U** addressbookUtil.test |
| 61 | Detail ⋮ is the contact menu; edit button; custom fields, links, comments, files, history cards | `Main` `detail.menuItems`, core detail cards | ✓ addressbook.spec (edit button); core cards: C08 |

## Settings, start page, other modules

| # | Behaviour | neo | test |
|---|---|---|---|
| 62 | My account → Address book: default book, start in | N`view/SettingsPanel.mjs` | ◐ addressbookTree.spec "start in" (◐: start in only, not the default book) |
| 63 | My account → Profile: the profile contact's fields, the Contact field sets whose filter matches | N`view/ProfilePanel.mjs` | ✓ addressbook.spec "profile card" |
| 64 | System settings: personal address books; automatic e-mail linking, its address books only for exclude/include | N`view/SystemSettingsPanel.mjs` | ◐ addressbookSettings.spec (◐: opened by the helper, not the header menu) |
| 65 | Start page: Upcoming birthdays (30 days), age; a click opens the contact | N`view/BirthdaysPortlet.mjs` | ✓ addressbookMore.spec "entry points" |
| 66 | Birthdays portlet settings: its address books | `BirthdaysPortlet.openSettings()` | ✓ addressbookActions.spec "birthdays portlet" |
| 67 | Custom field types Contact / Multiple Contacts: show for, allow new, address books | N`customFieldsAdmin.mjs` | **U** addressbookUtil.test; ✗ through the field dialog |
| 68 | Contact field sets: enable for contacts / organizations / address books | N`customFieldsAdmin.mjs` | ◐ addressbookActions.spec "custom fields" (◐: Organizations with a book; Contacts, All and reopening not tested) |
| 69 | ContactCombo for other modules: write permission, type, address book, "+" | N`form/ContactCombo.mjs` | **U** contactCombo.test, customFieldContact.test |
| 70 | GroupCombo, AddressBookCombo, AddressBookChips for other modules | N`form/*` | ◐ **U** addressbookGroupCombo.test (◐: GroupCombo only; AddressBookCombo, AddressBookChips untested) |
| 71 | Select people (RecipientPicker contacts tab): books, groups, type, saved filters | core `RecipientPicker`, N`view/AddressBookTree.mjs` | ✓ recipientPicker.spec |
| 72 | E-mail address suggestions with the department | core RecipientCombo | ✓ recipientSuggestions.spec |
| 73 | Phone: letter headers, square organization avatar, swipe Call / Edit / Delete | `Main` `phoneList` | ✓ addressbook.spec "on a phone" |
