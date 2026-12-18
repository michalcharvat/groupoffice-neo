# E-mail: component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). E-mail is a legacy
module: its classic client is the ExtJS in the module root (`*.js`, `views/Extjs3/`), the same files in 6.8 and 26;
it has no GOUI client.

| 6.8 / 26 ExtJS | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `scripts.txt`, `EmailClient.js` (`GO.moduleManager.addModule`) | `Index.mjs` (`ModuleRegistry.register`) | |
| `EmailClient.js` | `view/Main.mjs` `GO.legacy.email.view.Main` (`GO.modules.ModulePanel`) | route `#email` |
| `MessagesGrid.js` | `view/MessagesGrid.mjs` `GO.legacy.email.view.MessagesGrid` (`GO.grid.GridPanel`), `data/MessageStore.mjs` | Main center |
| `AccountsTree.js` | `view/AccountTree.mjs` `GO.legacy.email.AccountTree` | Main west |
| `MessageContextMenu.js` (incl. "Copy email to...", forward one or more as attachment, "Add senders to" To/CC/BCC, labels only with `permittedFlags`) | `Main.showMessageMenu()`, MessagePanel ⋮ | Main grid, toolbar, MessagePanel |
| `AccountContextMenu.js`, `MailboxContextMenu.js` | `Main.getAccountMenu()`, `getFolderMenu()` | Main tree |
| `MessagePanel.js` | `view/message/MessagePanel.mjs`, `messageHtml.mjs`, `messageApi.mjs` | Main east, MessageDialog |
| `MessageDialog.js` | `view/message/openMessageWindow.mjs` (`GO.legacy.email.message.MessageDialog`: a mailbox message or an attached message) | Main, EmailPortlet, MessagePanel |
| `LinkedMessagePanel.js` (a saved `LinkedEmail` by id) | — | gap: belongs to the savemailas module (`LinkedEmail`, capability go:legacy:savemailas), which has no neo UI yet |
| `LinkedMessagePanel.setMessage(data)` (message data another module already has) | `MessagePanel#setMessage()`, `openMessageDataWindow()` in `view/message/openMessageWindow.mjs`: read only like an attached message, reload shows the same data | amd/invoices IncomingDocumentDetail (to adopt) |
| `AddressContextMenu.js` | `view/message/addressMenu.mjs` | MessagePanel |
| `AttachmentContextMenu.js` (incl. "Open with": files module `openFileWith`; inline images, `MessagePanel.onImageContextMenu`, with "Copy image": core `clipboard.mjs` `writeImage()`), `AllAttachmentContextMenu.js`, `LinkAttachmentDialog.js` | `view/message/attachments.mjs`, `MessagePanel.onContentMenu()` | MessagePanel |
| `UnknownRecipientsDialog.js` | `view/message/UnknownRecipientsDialog.mjs` (contact: addressbook `ContactCombo`, book: `AddressBookCombo`) | ComposerWindow after send |
| `EmailComposer.js` | `view/composer/ComposerWindow.mjs`, `compose.mjs`, `composerUtil.mjs`, `ComposerAttachmentsField.mjs`, `CloseDialog.mjs` | `showComposer` (`Index.mjs`, ModuleRegistry) |
| `RecipientCombo.js` | core `src/form/RecipientCombo.mjs` (also used outside e-mail) | ComposerWindow To/CC/BCC |
| `TemplateSelectionDialog.js`, `TemplateGridPanel.js` (more than 10 templates: a searchable, paged grid) | `view/composer/TemplatePickerDialog.mjs` `GO.legacy.email.composer.TemplatePickerDialog` (all templates, filtered locally by name and group) | ComposerWindow template button above 10 templates |
| `SearchDialog.js` | `view/SearchDialog.mjs` | Main search options |
| `CopyMailToDialog.js` (copy to a folder of any account, "Copy email to...") | `view/account/accountActions.mjs` `openCopyMailToDialog()`; `view/FolderPickerDialog.mjs` is the move picker of one account | Main and MessagePanel message menus |
| `AccountsDialog.js`, `AccountsGrid.js` | `view/account/AccountsDialog.mjs` | Main west "Accounts" |
| `AccountDialog.js` | `view/account/AccountDialog.mjs` (sieve port and TLS: the sieve module's neo `Index.mjs`) | AccountsDialog, tree menu |
| `AliasesDialog.js`, `AliasesGrid.js`, `FilterGrid.js`, `LabelsGrid.js` | `view/account/RecordsPanel.mjs` (a card of AccountDialog per list) | AccountDialog |
| `AliasDialog.js` | `view/account/AliasDialog.mjs` | AccountDialog aliases |
| `FilterDialog.js` | `view/account/FilterDialog.mjs` | AccountDialog filters |
| `views/Extjs3/LabelDialog.js` | `view/account/LabelDialog.mjs` | AccountDialog labels |
| `FoldersDialog.js`, `FolderDialog.js` | `view/account/FoldersDialog.mjs`, `FolderDialog.mjs` | AccountDialog, tree menu |
| `ImapAclDialog.js`, `ImapAclUserDialog.js` | `view/account/ImapAclDialog.mjs`, `ImapAclUserDialog.mjs` | tree folder menu |
| `MoveOldMailDialog.js` | `view/account/MoveOldMailDialog.mjs` | tree folder menu |
| `FilterDialog.js`, `MoveOldMailDialog.js`, sieve `ActionCreatorDialog.js` folder combos (`GO.email.subscribedFoldersStore`, MoveOldMailDialog: email/folder/store) | `form/FolderCombo.mjs` `GO.legacy.email.form.FolderCombo` (`GO.form.LocalCombo` over `accountApi.folderNames()`; `setFolders()` after an account change) | FilterDialog, MoveOldMailDialog, sieve ActionDialog, sf/pohoda SystemSettingsPanel (follow-up card) |
| `SelectAccount.js` | `form/SelectAccount.mjs` `GO.legacy.email.form.SelectAccount` (`GO.form.ComboBox` over email/account/store) | sync `SettingsPanel` |
| account chips (core `go.form.Chips` over a JsonStore of email/account/store, configured per screen, e.g. sf/dmarcreport) | `form/AccountChips.mjs` `GO.legacy.email.form.AccountChips` (`GO.form.Chips` over email/account/store, `baseParams`) | sf/dmarcreport SystemSettingsPanel (follow-up card) |
| `Settings.js` | `view/settings/UserSettingsPanel.mjs` | My account → E-mail |
| `SystemSettingsPanel.js` | `view/settings/SystemSettingsPanel.mjs` | System settings → E-mail |
| `TemplatesGrid.js` | `view/template/TemplatesGrid.mjs` | UserSettingsPanel, SystemSettingsPanel |
| `EmailTemplateDialog.js` | `view/template/EmailTemplateDialog.mjs`, `TemplateAttachmentsField.mjs`, `autodata.mjs` | TemplatesGrid |
| `TemplateGroupDialog.js`, `TemplateGroupGrid.js` | `view/template/TemplateGroupsDialog.mjs` | TemplatesGrid |
| `TemplateCombo.js` | `view/template/TemplateCombo.mjs` `GO.legacy.email.settings.TemplateCombo` | UserSettingsPanel |
| `Portlet.js`, `PortletPanel.js` (folder tabs over a `GO.email.MessagesGrid`) | `view/portlet/EmailPortlet.mjs` (a neo `tab/Container`: a closable tab per folder with its `GO.legacy.email.view.MessagesGrid`, own column state; closing takes the folder off, a double click opens the message) | start page |
| `PortletSettingsDialog.js` | `view/portlet/PortletFoldersDialog.mjs` | EmailPortlet |
| `AddressListDialog.js`, `AddressListGrid.js` | — | gap: "Add / delete senders to/from address list" of the message menu (business/newsletters `AddressList`, only with that module); picking a list as recipients works (core RecipientCombo), changing its members from a message does not |
| `FindContactDialog.js`, `ContactsGrid.js` | — | not needed: only a commented-out caller in `UnknownRecipientsDialog.js`; "Add to existing contact" uses `ContactCombo` |
| `AddressbookDialog.js` (`GO.email.AddressbookDialog`, 6.8 only) | — | not needed: listed in 6.8 `scripts.txt` but nothing opens it, and 26 no longer has it |

## Decisions

- **One component per source component, not one class per menu.** The ExtJS context menus are built by their only
  host (Main for messages, accounts and folders) as `GO.menu.List` items; no other page builds them again.
- **MessagesGrid owns its columns and store.** The renderers, the two-line row and the MessageStore moved from
  Main into `MessagesGrid`; Main still loads it (folder, search, unified inbox) and renames the
  "Message" header to "To" in Sent and Drafts (`setColumnText()`). GridPanel reads the store, `multiSelect` and
  `rowLines` only from the instance config, so MessagesGrid passes them in `construct()`.
- **Two-line rows fixed.** Main set `rowHeight: 52`, which GridPanel resets to one line (35px) once it
  has measured the theme, so sender and subject were squeezed into one row height. MessagesGrid sets
  `rowLines: 2` (two text lines, as ExtJS) instead: a deliberate change back to the classic row height.
- **Contact pickers through the address book.** "Add to existing contact" uses `ContactCombo` with
  `isOrganization: null` (contacts and organizations, as before) and no "+" (`createDialog: null`); the address
  book of new contacts uses `AddressBookCombo` (write permission, as before). The contact list now sorts by the
  user's "sort names by" and shows ContactCombo's rows (avatar, e-mail, organizations), the only visible change.
- **SelectAccount over the legacy store.** The sync settings no longer load the accounts and feed a LocalCombo:
  `SelectAccount` queries email/account/store (write permission, the edited user via `permissionLevelUserId`)
  and pages like ExtJS SelectAccount; typing filters it (ExtJS `editable: true`). A saved account off the first
  page shows its name through email/account/display, as ExtJS. `emptySubmitValue: 0`: no account (also after
  clearing) is saved as 0, the NOT NULL default of sync_settings.account_id.
- **FolderCombo.** The folder pickers of FilterDialog, MoveOldMailDialog and the sieve ActionDialog configured the
  same LocalCombo inline; `FolderCombo` takes the names the caller loaded (`folders`) and keeps the saved folder
  selectable (`current`). AccountDialog's four special-folder combos stay its own: they offer "none" ('') and refresh
  their options after a subscription change.
- **Kept inline, not duplicates.** AccountDialog's user picker (administrators) reads `username` for the IMAP
  login, which core `PrincipalCombo` does not return; its default-template combo lists
  email/template/accountTemplatesStore with the "user default" entry, another list than `TemplateCombo`.
  Both exist once.
- **Class names.** The neo classes are `GO.legacy.email.*` (package `legacy`, docs/neo-code-style.md):
  `GO.legacy.email.account.*`, `GO.legacy.email.message.*` from the first port; new components follow
  `GO.legacy.email.view.*` / `GO.legacy.email.form.*`.
