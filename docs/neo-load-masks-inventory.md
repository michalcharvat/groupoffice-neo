# Load masks: inventory of the classic clients vs neo

Owner decision 2026-12-17: masks look like the classic client (veil + centred text box). Rule, API and the core
table: `docs/neo-core-components.md` "Load masks". This file lists every mask of the core-repo modules, sf, amd and
GOUI, and the module follow-ups.

Generated 2026-12-17. Sources: core (neo-ui), `~/Projects/groupoffice26-neo-sf` and `-amd` (branch neo), GOUI from `~/Projects/groupoffice26`.

## How to read

- Patterns: `.mask(`, `loadMask`, `Ext.LoadMask`, `showMask`, `maskEl` (legacy `GO.request({maskEl})`, which masks with `maskText`, default "Loading..."; no caller sets `maskText`). `unmask()` lines, commented-out lines, ext-js libs and locale files skipped.
- **neo now** says what the neo counterpart shows while the operation runs. `isLoading='...'` = text mask; `isLoading=true` = spinner without text.
- **Module rows** (core-repo modules, sf, amd): the neo class is matched by file name (`X.js` -> `views/neo/**/X.mjs`), then the `isLoading` assignments in that file are compared with the ExtJS text. "disabled button only (heuristic)" means the neo file sets `disabled` on something but has no `isLoading`; the specific operation was not traced. "no same-named neo class" means the port lives under another name (often `view/Main.mjs`); the module-wide `isLoading` texts are listed as a pointer. A `(loadMask)` grid whose neo class extends `GO.grid.GridPanel` gets the core delayed "Loading..." mask.

## Counts

| Group | Mask calls | Table rows |
|---|---|---|
| Core ExtJS | 47 | 36 |
| Core-repo modules (ExtJS) | 110 | 88 |
| sf (ExtJS) | 75 | 68 |
| amd (ExtJS) | 213 | 169 |
| GOUI (core + modules) | 63 | 29 |

The GOUI count leaves out `Component.ts` internals, doc comments and one commented-out call (15 grep hits).

## 1. Core ExtJS

In `docs/neo-core-components.md`, "Load masks" (with what neo does after the change).

## 2. Core-repo modules (ExtJS)

Paths are relative to `www/`.

| Place | Text | Trigger | neo now | Category |
|---|---|---|---|---|
| go/modules/community/addressbook/views/extjs3/AddressBookTree.js:193 | Loading... | load | `view/AddressBookTree.mjs`: nothing found | MODULE (addressbook) |
| go/modules/community/addressbook/views/extjs3/LabelsDialog.js:206 | Exporting... | export | `view/LabelsDialog.mjs`: disabled button only (heuristic) | MODULE (addressbook) |
| go/modules/community/addressbook/views/extjs3/Module.js:483 | Importing... | import | no same-named neo class; module neo isLoading: none | MODULE (addressbook) |
| go/modules/community/addressbook/views/extjs3/BirthdaysPortlet.js:91 | (loadMask) | grid/store load | `view/BirthdaysPortlet.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (addressbook) |
| go/modules/community/addressbook/views/extjs3/SelectDialogPanel.js:333 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (addressbook) |
| go/modules/community/addressbook/views/extjs3/MainPanel.js:286 | Saving... | save | no same-named neo class; module neo isLoading: none | MODULE (addressbook) |
| go/modules/community/addressbook/views/extjs3/ContactContextMenu.js:79 | Exporting... | export | no same-named neo class; module neo isLoading: none | MODULE (addressbook) |
| go/modules/community/bookmarks/views/extjs3/ManageCategoriesGrid.js:55 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: true | MODULE (bookmarks) |
| go/modules/community/bookmarks/views/extjs3/BookmarksDialog.js:35 | Loading... | load | no same-named neo class; module neo isLoading: true | MODULE (bookmarks) |
| go/modules/community/marketplace/views/extjs3/RegisterWindow.js:70 | Please wait... | request | `view/RegisterWindow.mjs`: other isLoading in file: 'Loading…' | MODULE (marketplace) |
| go/modules/community/marketplace/views/extjs3/CatalogGrid.js:617,970,1036 | Installing / Updating / Downloading {name}… | install / update / download package | `view/CatalogGrid.mjs` busy(): `isLoading='Installing/Updating/Downloading {name}…'` | MODULE (marketplace) |
| go/modules/community/marketplace/views/extjs3/LoginWindow.js:78,121 | Please wait... | request | `view/LoginWindow.mjs`: other isLoading in file: 'Loading…' | MODULE (marketplace) |
| go/modules/community/multi_instance/views/extjs3/MainPanel.js:259,302 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (multi_instance) |
| go/modules/community/tasks/views/extjs3/ChooseTasklistDialog.js:24 | (none) | request (GO.request maskEl / bare mask) | no same-named neo class; module neo isLoading: none | MODULE (tasks) |
| go/modules/community/otp/views/extjs3/Module.js:50 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (otp) |
| go/modules/community/tasks/views/extjs3/TaskGrid.js:5 | (loadMask) | grid/store load | `view/TaskGrid.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (tasks) |
| go/modules/community/tasks/views/extjs3/TaskGrid.js:79 | Saving... | save | `view/TaskGrid.mjs`: nothing found | MODULE (tasks) |
| go/modules/community/tasks/views/extjs3/TaskDetail.js:254,297 | Saving... | save | `view/TaskDetail.mjs`: disabled button only (heuristic) | MODULE (tasks) |
| go/modules/community/tasks/views/extjs3/MainPanel.js:527 | Saving... | save | no same-named neo class; module neo isLoading: none | MODULE (tasks) |
| modules/smime/PublicCertsGrid.js:44 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (smime) |
| modules/smime/PublicCertsGrid.js:74 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (smime) |
| modules/smime/PluginMessagePanel.js:93 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (smime) |
| modules/zpushadmin/views/Extjs3/DeviceDialog.js:31 | Loading... (GO.request maskEl default) | load | `view/DeviceDialog.mjs`: nothing found | MODULE (zpushadmin) |
| modules/sieve/Overrides.js:44 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (sieve) |
| modules/sieve/SieveGrid.js:97 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (sieve) |
| modules/sieve/CriteriumGrid.js:240 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (sieve) |
| modules/sieve/ActionGrid.js:53 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (sieve) |
| modules/site/views/Extjs3/HtmlEditorContentTreePanel.js:14 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (site) |
| modules/site/views/Extjs3/SelectFile.js:32 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (site) |
| modules/site/views/Extjs3/SiteTreePanel.js:13 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (site) |
| modules/files/FilesGrid.js:10 | (loadMask) | grid/store load | `view/FilesGrid.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (files) |
| modules/files/FileBrowserButton.js:18 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/FilesDetailPanel.js:202 | Saving... | save | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/FilesDetailPanel.js:329 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/FileBrowserMenuItem.js:23 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/TreePanel.js:20 | Loading... | load | `view/TreePanel.mjs`: nothing found | MODULE (files) |
| modules/files/PortletFolderBrowserGrid.js:24 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/OpenFileWindow.js:71 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/ContextMenu.js:46 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/ContextMenu.js:49 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/ExpireDateDialog.js:66 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/ThumbsPanel.js:83 | Loading... | load | `view/ThumbsPanel.mjs`: nothing found | MODULE (files) |
| modules/files/TreeFilePanel.js:19 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/ImageViewer.js:132 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/VersionsGrid.js:67 | (loadMask) | grid/store load | `view/VersionsGrid.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (files) |
| modules/files/TemplatesWindow.js:55 | (loadMask) | grid/store load | `view/TemplatesWindow.mjs`: disabled button only (heuristic) | MODULE (files) |
| modules/files/BookmarksGrid.js:35 | (loadMask) | grid/store load | `view/BookmarksGrid.mjs`: nothing found | MODULE (files) |
| modules/files/PortletExpiredFilesGrid.js:24 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/FileBrowser.js:1341,1399,1447,2263 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/FileBrowser.js:1869 | Saving... | save | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/FileBrowser.js:2291 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (files) |
| modules/files/views/Extjs3/TrashGrid.js:10 | (loadMask) | grid/store load | `view/TrashGrid.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (files) |
| modules/reminders/RemindersGrid.js:58 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (reminders) |
| modules/reminders/ReminderDialog.js:127 | (loadMask) | grid/store load | `view/ReminderDialog.mjs`: disabled button only (heuristic) | MODULE (reminders) |
| modules/email/FoldersDialog.js:31 | Loading... | load | `view/account/FoldersDialog.mjs`: disabled button only (heuristic) | MODULE (email) |
| modules/email/FoldersDialog.js:69,148,225,255 | Loading... (GO.request maskEl default) | load | `view/account/FoldersDialog.mjs`: disabled button only (heuristic) | MODULE (email) |
| modules/email/TemplateGroupGrid.js:7 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/MessagesGrid.js:113 | (loadMask) | grid/store load | `view/MessagesGrid.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (email) |
| modules/email/CopyMailToDialog.js:32 | Loading... | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/CopyMailToDialog.js:147 | Processing... | process | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/MessagePanel.js:548 | Loading... | load | `view/message/MessagePanel.mjs`: disabled button only (heuristic) | MODULE (email) |
| modules/email/MessagePanel.js:746,793 | Loading... (GO.request maskEl default) | load | `view/message/MessagePanel.mjs`: disabled button only (heuristic) | MODULE (email) |
| modules/email/MessagePanel.js:759,802 | Saving... | save | `view/message/MessagePanel.mjs`: disabled button only (heuristic) | MODULE (email) |
| modules/email/LinkAttachmentDialog.js:29 | (none) | request (GO.request maskEl / bare mask) | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/LinkAttachmentDialog.js:124 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/AddressListGrid.js:182 | Loading... | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/MailboxContextMenu.js:32,74,111,157,199 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/EmailComposer.js:111,896 | Loading... | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/EmailComposer.js:447 | (none) | request (GO.request maskEl / bare mask) | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/ImapAclDialog.js:34 | (loadMask) | grid/store load | `view/account/ImapAclDialog.mjs`: nothing found | MODULE (email) |
| modules/email/UnknownRecipientsDialog.js:128 | (loadMask) | grid/store load | `view/message/UnknownRecipientsDialog.mjs`: disabled button only (heuristic) | MODULE (email) |
| modules/email/AccountsGrid.js:82 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/AccountsTree.js:430,541 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/AliasesGrid.js:47 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/EmailClient.js:681 | Loading... | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/EmailClient.js:912,1194,1482,1494 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/EmailClient.js:1267 | Importing... | import | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/FilterGrid.js:21 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/PortletSettingsDialog.js:21 | Loading... | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/PortletSettingsDialog.js:51 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/LinkedMessagePanel.js:129 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/email/AccountContextMenu.js:27 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: coreT('Loading...';draft ? coreT('Saving...';true | MODULE (email) |
| modules/summary/CalendarPortlet.js:101 | (loadMask) | grid/store load | `view/CalendarPortlet.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (summary) |
| modules/summary/CalendarPortletSettings.js:57 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (summary) |
| modules/summary/AnnouncementsGrid.js:69 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (summary) |
| modules/summary/AnnouncementsViewGrid.js:67 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (summary) |
| modules/summary/WebFeedsGrid.js:95 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (summary) |
| modules/summary/rssFeedPortlet.js:61 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (summary) |

## 3. sf modules (ExtJS)

| Place | Text | Trigger | neo now | Category |
|---|---|---|---|---|
| sf/sqlmanager/views/extjs3/SqlViewGrid.js:320 | Deleting... | delete | `view/SqlViewGrid.mjs`: nothing found | MODULE (sf/sqlmanager) |
| sf/sqlmanager/views/extjs3/form/AiSqlBuilder.js:130 | Generating SQL… | generate/printout | `view/AiSqlBuilder.mjs`: disabled button only (heuristic) | MODULE (sf/sqlmanager) |
| sf/sqlmanager/views/extjs3/grid/ScrollLoader.js:89,133,173 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: coreT('Loading...';true | MODULE (sf/sqlmanager) |
| sf/payments/views/extjs3/Util.js:21 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: none | MODULE (sf/payments) |
| sf/payments/views/extjs3/Util.js:23 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (sf/payments) |
| sf/payments/views/extjs3/SystemSettingsPanel.js:252 | Loading... | load | `view/SystemSettingsPanel.mjs`: nothing found | MODULE (sf/payments) |
| sf/bakalari/views/extjs3/ItemDetail.js:54 | Loading... | load | `view/ItemDetail.mjs`: nothing found | MODULE (sf/bakalari) |
| sf/maildownloader/views/extjs3/MailboxContextMenu.js:14,41 | (none) | request (GO.request maskEl / bare mask) | `view/MailboxContextMenu.mjs`: nothing found | MODULE (sf/maildownloader) |
| sf/investing/views/extjs3/AccountGrid.js:4 | (loadMask) | grid/store load | `view/AccountGrid.mjs`: nothing found | MODULE (sf/investing) |
| sf/invoices/views/extjs3/OptimizerPanel.js:277 | Loading... | load | `view/OptimizerPanel.mjs`: nothing found | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/AuditPanel.js:231 | Loading... | load | `view/AuditPanel.mjs`: isLoading='Loading...' | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/OverviewPanel.js:272 | Loading... | load | `view/OverviewPanel.mjs`: isLoading='Loading...' | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/IncomeTaxPanel.js:225 | Loading... | load | `view/IncomeTaxPanel.mjs`: disabled button only (heuristic) | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/PortfolioGrid.js:200 | Loading... | load | `view/PortfolioGrid.mjs`: isLoading='Loading...' | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/evidence/CashJournalPanel.js:155 | (loadMask) | grid/store load | `view/evidence/CashJournalPanel.mjs`: disabled button only (heuristic) | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/evidence/CashJournalPanel.js:321 | Loading... | load | `view/evidence/CashJournalPanel.mjs`: disabled button only (heuristic) | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/evidence/YearEndPanel.js:420 | Loading... | load | `view/evidence/YearEndPanel.mjs`: disabled button only (heuristic) | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/evidence/OpenItemsPanel.js:207 | Loading... | load | `view/evidence/OpenItemsPanel.mjs`: disabled button only (heuristic) | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/tax/RegistrationDeductionPanel.js:515 | Loading... | load | `view/tax/RegistrationDeductionPanel.mjs`: nothing found | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/tax/BadDebtPanel.js:345 | Loading... | load | `view/tax/BadDebtPanel.mjs`: disabled button only (heuristic) | MODULE (sf/invoices) |
| sf/invoices/views/extjs3/tax/ReportPanel.js:158 | Loading... | load | `view/tax/ReportPanel.mjs`: disabled button only (heuristic) | MODULE (sf/invoices) |
| sf/aiemail/views/extjs3/ReplyDialog.js:210,240 | Generating… | generate/printout | `view/ReplyDialog.mjs`: isLoading='Generating…' | MODULE (sf/aiemail) |
| sf/aiemail/views/extjs3/EmailClient.js:57 | Loading... | load | no same-named neo class; module neo isLoading: t('Generating…';t('Loading...' | MODULE (sf/aiemail) |
| sf/airouter/views/extjs3/AccountGrid.js:108 | Testing... | connection test | `view/AccountGrid.mjs`: nothing found | MODULE (sf/airouter) |
| sf/esign/views/extjs3/DetailSection.js:141 | Please wait... | request | `view/DetailSection.mjs`: disabled button only (heuristic) | MODULE (sf/esign) |
| sf/esign/views/extjs3/SignDialog.js:78 | Loading... | load | `view/SignDialog.mjs`: disabled button only (heuristic) | MODULE (sf/esign) |
| sf/esign/views/extjs3/SignDialog.js:114 | Signing... | sign | `view/SignDialog.mjs`: disabled button only (heuristic) | MODULE (sf/esign) |
| sf/esign/views/extjs3/RequestDetail.js:123 | Please wait... | request | `view/RequestDetail.mjs`: disabled button only (heuristic) | MODULE (sf/esign) |
| sf/esign/views/extjs3/RequestGrid.js:20 | Please wait... | request | `view/RequestGrid.mjs`: nothing found | MODULE (sf/esign) |
| sf/esign/views/extjs3/SendDialog.js:138 | Loading... | load | `view/SendDialog.mjs`: disabled button only (heuristic) | MODULE (sf/esign) |
| sf/esign/views/extjs3/SendDialog.js:216 | Uploading... | upload | `view/SendDialog.mjs`: disabled button only (heuristic) | MODULE (sf/esign) |
| sf/esign/views/extjs3/SendDialog.js:307 | Saving... | save | `view/SendDialog.mjs`: disabled button only (heuristic) | MODULE (sf/esign) |
| sf/czechdatabox/views/extjs3/MessageDetail.js:435 | Verifying... | verify | `view/MessageDetail.mjs`: disabled button only (heuristic) | MODULE (sf/czechdatabox) |
| sf/czechdatabox/views/extjs3/DataBoxSearchField.js:227 | Searching... | search | `form/DataBoxSearchField.mjs`: nothing found | MODULE (sf/czechdatabox) |
| sf/czechdatabox/views/extjs3/NewBoxWizard.js:237 | Testing... | connection test | `view/NewBoxWizard.mjs`: disabled button only (heuristic) | MODULE (sf/czechdatabox) |
| sf/czechdatabox/views/extjs3/NewBoxWizard.js:334 | Creating... | create | `view/NewBoxWizard.mjs`: disabled button only (heuristic) | MODULE (sf/czechdatabox) |
| sf/czechdatabox/views/extjs3/MessageDialog.js:397 | Checking recipient... | check | `view/MessageDialog.mjs`: nothing found | MODULE (sf/czechdatabox) |
| sf/czechdatabox/views/extjs3/MessageDialog.js:420 | Sending... | send | `view/MessageDialog.mjs`: nothing found | MODULE (sf/czechdatabox) |
| sf/czechdatabox/views/extjs3/MainPanel.js:277 | Synchronising... | synchronise | no same-named neo class; module neo isLoading: none | MODULE (sf/czechdatabox) |
| sf/czechdatabox/views/extjs3/BoxAccountsGrid.js:215 | Testing... | connection test | `view/BoxAccountsGrid.mjs`: nothing found | MODULE (sf/czechdatabox) |
| sf/czechdatabox/views/extjs3/BoxAccountsGrid.js:312 | Changing password... | change password | `view/BoxAccountsGrid.mjs`: nothing found | MODULE (sf/czechdatabox) |
| sf/presenter/views/extjs3/AiPromptDialog.js:65 | Generating... this can take a minute. | generate/printout | `view/AiPromptDialog.mjs`: nothing found | MODULE (sf/presenter) |
| sf/presenter/views/extjs3/PresenterView.js:132 | Loading... | load | `view/PresenterView.mjs`: other isLoading in file: 'loading ? coreT('Loading...' | MODULE (sf/presenter) |
| sf/presenter/views/extjs3/PresenterView.js:258 | Generating PDF... | generate/printout | `view/PresenterView.mjs`: other isLoading in file: 'loading ? coreT('Loading...' | MODULE (sf/presenter) |
| sf/sharedsecrets/views/extjs3/SecretDetail.js:141 | Please wait... | request | `view/SecretDetail.mjs`: disabled button only (heuristic) | MODULE (sf/sharedsecrets) |
| sf/sharedsecrets/views/extjs3/ShareDialog.js:210 | Encrypting… | encrypt | `view/ShareDialog.mjs`: other isLoading in file: 'busy ? t('Encrypting…' | MODULE (sf/sharedsecrets) |
| sf/dmarcreport/views/extjs3/MainPanel.js:149 | Fetching reports... | fetch | no same-named neo class; module neo isLoading: none | MODULE (sf/dmarcreport) |
| sf/leaflet/views/extjs3/MapPanel.js:119 | (none) | request (GO.request maskEl / bare mask) | no same-named neo class; module neo isLoading: none | MODULE (sf/leaflet) |
| sf/leaflet/views/extjs3/MapPanel.js:323 | Saving... | save | no same-named neo class; module neo isLoading: none | MODULE (sf/leaflet) |
| sf/dashboard/views/extjs3/BoardPanel.js:222 | Loading... | load | `view/BoardPanel.mjs`: disabled button only (heuristic) | MODULE (sf/dashboard) |
| sf/dashboard/views/extjs3/BoardPanel.js:887 | Saving... | save | `view/BoardPanel.mjs`: disabled button only (heuristic) | MODULE (sf/dashboard) |
| sf/dashboard/views/extjs3/WidgetEditor.js:155,474 | Loading... | load | `view/WidgetEditor.mjs`: nothing found | MODULE (sf/dashboard) |
| sf/dashboard/views/extjs3/widget/Base.js:404 | Exporting... | export | `widget/Base.mjs`: nothing found | MODULE (sf/dashboard) |
| sf/generator/views/extjs3/ModelPropertyGridPanel.js:21 | (loadMask) | grid/store load | `view/ModelPropertyGridPanel.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (sf/generator) |
| sf/generator/views/extjs3/TableEntityGridPanel.js:24 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: t('Loading...' | MODULE (sf/generator) |
| sf/generator/views/extjs3/TableGridPanel.js:21 | (loadMask) | grid/store load | `view/TableGridPanel.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (sf/generator) |
| sf/poi/views/extjs3/MapPanel.js:41 | Loading... | load | `view/MapPanel.mjs`: nothing found | MODULE (sf/poi) |
| sf/poi/views/extjs3/MainPanel.js:148 | (none) | request (GO.request maskEl / bare mask) | no same-named neo class; module neo isLoading: coreT('Loading...' | MODULE (sf/poi) |
| sf/openvpn/views/extjs3/CertificateGrid.js:53 | Loading... | load | `view/CertificateGrid.mjs`: isLoading='Loading...' | MODULE (sf/openvpn) |
| sf/bitwarden/views/extjs3/MemberGrid.js:25 | (loadMask) | grid/store load | `view/MemberGrid.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (sf/bitwarden) |
| sf/bitwarden/views/extjs3/SystemSettingsPanel.js:56,88,120 | Synchronizing... | synchronise | `view/SystemSettingsPanel.mjs`: nothing found | MODULE (sf/bitwarden) |
| sf/bitwarden/views/extjs3/GroupGrid.js:20 | (loadMask) | grid/store load | `view/GroupGrid.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (sf/bitwarden) |
| sf/esg/views/extjs3/SystemSettingsPanel.js:108 | Importing... | import | `view/SystemSettingsPanel.mjs`: nothing found | MODULE (sf/esg) |
| sf/esg/views/extjs3/MainPanel.js:307 | Please wait... | request | no same-named neo class; module neo isLoading: none | MODULE (sf/esg) |
| sf/instances/views/extjs3/InstanceGrid.js:118 | Exporting... | export | `view/InstanceGrid.mjs`: nothing found | MODULE (sf/instances) |
| sf/instances/views/extjs3/InstanceDialog.js:39 | Saving... | save | `view/InstanceDialog.mjs`: nothing found | MODULE (sf/instances) |
| sf/wireguard/views/extjs3/DeployStatePanel.js:103 | Deploying... | deploy | `view/DeployStatePanel.mjs`: nothing found | MODULE (sf/wireguard) |
| sf/yubicoauthenticator/views/extjs3/Module.js:47 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (sf/yubicoauthenticator) |

## 4. amd modules (ExtJS)

| Place | Text | Trigger | neo now | Category |
|---|---|---|---|---|
| amd/maps/views/extjs3/MainPanel.js:191,196,318 | (none) | request (GO.request maskEl / bare mask) | no same-named neo class; module neo isLoading: == text;text | MODULE (amd/maps) |
| amd/maps/views/extjs3/MapPanel.js:44 | Loading... | load | `view/MapPanel.mjs`: other isLoading in file: '== text', 'text' | MODULE (amd/maps) |
| amd/vessels/views/extjs3/VesselEquipmentGrid.js:14 | (loadMask) | grid/store load | `view/VesselEquipmentGrid.mjs`: nothing found | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/VesselsTanksGrid.js:14 | (loadMask) | grid/store load | `view/VesselsTanksGrid.mjs`: nothing found | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/EquipmentGrid.js:14 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: == text;t('Checking Files';t('Importing ...';t('Updating image...';tCore('Loading...';text | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/VesselsCranesGrid.js:30 | (loadMask) | grid/store load | `view/VesselsCranesGrid.mjs`: nothing found | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/Manager/DesignGrid.js:26 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: == text;t('Checking Files';t('Importing ...';t('Updating image...';tCore('Loading...';text | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/MapPanel.js:128 | (none) | request (GO.request maskEl / bare mask) | `view/MapPanel.mjs`: other isLoading in file: '== text', 'text' | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/ContactsGrid.js:31 | (loadMask) | grid/store load | `view/ContactsGrid.mjs`: nothing found | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/Manager/ImportGrid.js:21 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: == text;t('Checking Files';t('Importing ...';t('Updating image...';tCore('Loading...';text | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/VesselDetail.js:729 | Updating image... | update image | `view/VesselDetail.mjs`: isLoading='Updating image...' | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/Manager/CheckIacsFilesDialog.js:75 | Importing ... | import | `view/CheckIacsFilesDialog.mjs`: isLoading='Importing ...' | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/Manager/CheckIacsFilesDialog.js:97,116 | (loadMask) | grid/store load | `view/CheckIacsFilesDialog.mjs`: other isLoading in file: 'Checking Files', 'Importing ...' | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/Manager/CheckIacsFilesDialog.js:137 | Checking Files | check | `view/CheckIacsFilesDialog.mjs`: isLoading='Checking Files' | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/Manager/ManageReasonGrid.js:40 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: == text;t('Checking Files';t('Importing ...';t('Updating image...';tCore('Loading...';text | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/Manager/ManageStatusGrid.js:43 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: == text;t('Checking Files';t('Importing ...';t('Updating image...';tCore('Loading...';text | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/VesselsRoomsGrid.js:14 | (loadMask) | grid/store load | `view/VesselsRoomsGrid.mjs`: nothing found | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/Manager/ManageClassesGrid.js:41 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: == text;t('Checking Files';t('Importing ...';t('Updating image...';tCore('Loading...';text | MODULE (amd/vessels) |
| amd/vessels/views/extjs3/Manager/DefinitionsGrid.js:12 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: == text;t('Checking Files';t('Importing ...';t('Updating image...';tCore('Loading...';text | MODULE (amd/vessels) |
| amd/tasks/views/extjs3/TaskPortlet.js:78 | (loadMask) | grid/store load | `view/TaskPortlet.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (amd/tasks) |
| amd/tasks/views/extjs3/PrintoutDialog.js:387,429 | Generating... | generate/printout | `view/PrintoutDialog.mjs`: disabled button only (heuristic) | MODULE (amd/tasks) |
| amd/tasks/views/extjs3/TaskDetail.js:693 | Saving... | save | `view/TaskDetail.mjs`: disabled button only (heuristic) | MODULE (amd/tasks) |
| amd/tasks/views/extjs3/TaskGrid.js:5 | (loadMask) | grid/store load | `view/TaskGrid.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (amd/tasks) |
| amd/suppliers/views/extjs3/SupplierMergeDialog.js:104 | Saving... | save | `view/SupplierMergeDialog.mjs`: disabled button only (heuristic) | MODULE (amd/suppliers) |
| amd/invoices/views/extjs3/TransferListItemGrid.js:27 | Saving... | save | `view/TransferListItemGrid.mjs`: nothing found | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/TransferListItemGrid.js:295 | Deleting... | delete | `view/TransferListItemGrid.mjs`: isLoading='Deleting...' (core destroyEntities) | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/CollectivePairDialog.js:129 | Saving... | save | `view/CollectivePairDialog.mjs`: isLoading='Saving...' | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/CreditAllocationDialog.js:143 | Loading... | load | `view/CreditAllocationDialog.mjs`: isLoading='Loading...' | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/CreditAllocationDialog.js:219 | Saving... | save | `view/CreditAllocationDialog.mjs`: isLoading='Saving...' | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/InvoiceImportMappingDialog.js:318 | Importing... | import | no same-named neo class; module neo isLoading: t('Analyzing document...';t('Linking...';t('Re-matching...';t('Saving...';tCore('Loading...' | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/InvoicePortlet.js:251 | (loadMask) | grid/store load | `view/InvoicePortlet.mjs`: nothing found | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/FintsBackfillDialog.js:421 | Loading... | load | `view/FintsBackfillDialog.mjs`: disabled button only (heuristic) | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/DialogFilePanel.js:102,312 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: t('Analyzing document...';t('Linking...';t('Re-matching...';t('Saving...';tCore('Loading...' | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/DialogFilePanel.js:197 | Saving... | save | no same-named neo class; module neo isLoading: t('Analyzing document...';t('Linking...';t('Re-matching...';t('Saving...';tCore('Loading...' | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/TransferListPortlet.js:89 | (loadMask) | grid/store load | `view/TransferListPortlet.mjs`: nothing found | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/InvoiceVerificationDialog.js:683 | Analyzing document... | analyse document | `view/InvoiceVerificationDialog.mjs`: isLoading='Analyzing document...' | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/InvoiceItemGrid.js:886 | Deleting... | delete | `view/InvoiceItemGrid.mjs`: nothing found | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/OverviewPrintoutDialog.js:114 | Preparing overview. Please wait... | prepare printout | `view/OverviewPrintoutDialog.mjs`: disabled button only (heuristic) | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/PaymentDetail.js:413 | Linking... | link | `view/PaymentDetail.mjs`: isLoading='Linking...' | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/MainPanel.js:952 | Uploading documents... | upload | no same-named neo class; module neo isLoading: t('Analyzing document...';t('Linking...';t('Re-matching...';t('Saving...';tCore('Loading...' | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/MainPanel.js:2126 | Importing... | import | no same-named neo class; module neo isLoading: t('Analyzing document...';t('Linking...';t('Re-matching...';t('Saving...';tCore('Loading...' | MODULE (amd/invoices) |
| amd/invoices/views/extjs3/InvoiceBatchEditDialog.js:141 | Saving... | save | `view/InvoiceBatchEditDialog.mjs`: nothing found | MODULE (amd/invoices) |
| amd/windfarms/views/extjs3/ChartViewPanel.js:45 | Loading... | load | `view/ChartViewPanel.mjs`: isLoading='Loading...' | MODULE (amd/windfarms) |
| amd/catalog/views/extjs3/frontoffice/DeliveryNoteDetail.js:199 | Receiving all items... | receive items | `view/deliverynote/DeliveryNoteDetail.mjs`: disabled button only (heuristic) | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/frontoffice/RequisitionDialog.js:110 | Please wait... | request | `view/requisition/RequisitionDialog.mjs`: nothing found | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/frontoffice/AddToRequisitionDialog.js:89 | Adding to requisition... | add | `view/AddToRequisitionDialog.mjs`: disabled button only (heuristic) | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/NewRequisitionItemDialog.js:253 | Adding item... | add | `view/requisition/NewRequisitionItemDialog.mjs`: disabled button only (heuristic) | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/DeliveryNoteDetail.js:201 | Receiving all items... | receive items | `view/deliverynote/DeliveryNoteDetail.mjs`: disabled button only (heuristic) | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/ProductDialogFilePanel.js:83,293 | Loading... (GO.request maskEl default) | load | no same-named neo class; module neo isLoading: me.writeTexts.at(-1;t('Creating purchase order...';t('Processing...';t('Saving...';tCore('Loading...';true | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/ProductDialogFilePanel.js:178 | Saving... | save | no same-named neo class; module neo isLoading: me.writeTexts.at(-1;t('Creating purchase order...';t('Processing...';t('Saving...';tCore('Loading...';true | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/PurchaseOrderDetail.js:238 | Creating delivery note... | create | `view/purchaseorder/PurchaseOrderDetail.mjs`: nothing found | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/PurchaseOrderDetail.js:343,403 | Generating purchase order... | generate/printout | `view/purchaseorder/PurchaseOrderDetail.mjs`: nothing found | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionItemGrid.js:184 | Adding item to quotation... | add | `view/requisitionitem/RequisitionItemGrid.mjs`: nothing found | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/AddProductsToRequisitionDialog.js:163 | Adding to requisition... | add | `view/AddProductsToRequisitionDialog.mjs`: disabled button only (heuristic) | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSplitterDialog.js:46 | Creating quotation(s)... | create | no same-named neo class; module neo isLoading: me.writeTexts.at(-1;t('Creating purchase order...';t('Processing...';t('Saving...';tCore('Loading...';true | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionDetail.js:371,389 | Loading... | load | `view/requisition/RequisitionDetail.mjs`: nothing found | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionDetail.js:472,491 | Creating delivery note... | create | `view/requisition/RequisitionDetail.mjs`: nothing found | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionPanel.js:202,233,265 | Analysing... | analyse document | no same-named neo class; module neo isLoading: me.writeTexts.at(-1;t('Creating purchase order...';t('Processing...';t('Saving...';tCore('Loading...';true | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/OrderDialog.js:312 | Loading... | load | `view/sales/OrderDialog.mjs`: disabled button only (heuristic) | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionDialog.js:144 | Please wait... | request | `view/requisition/RequisitionDialog.mjs`: nothing found | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/AddToRequisitionDialog.js:115 | Adding to requisition... | add | `view/AddToRequisitionDialog.mjs`: disabled button only (heuristic) | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:587,1963 | Loading... | load | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:3865 | Creating quotations... | create | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:4162,4210,4245 | Removing item... | remove item | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:4996 | Accepting items... | accept | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:5059,5477 | Creating purchase orders... | create | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:5196 | Creating offer... | create | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:5383 | Checking for existing orders... | check | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:5540 | Accepting offer... | accept | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:5578 | Cancelling acceptance... | accept | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:5607 | Accepting item... | accept | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:5631 | Cancelling item acceptance... | accept | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:5725,5760 | Creating delivery note... | create | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionSupplierOverviewDialog.js:5884 | Creating purchase order... | create | `view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs`: other isLoading in file: 'me.writeTexts.at(-1' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/PurchaseOfferDetail.js:258 | Processing... | process | `view/purchaseoffer/PurchaseOfferDetail.mjs`: isLoading='Processing...' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/PurchaseOfferDetail.js:279 | Creating purchase order... | create | `view/purchaseoffer/PurchaseOfferDetail.mjs`: isLoading='Creating purchase order...' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/ProductCloneDialog.js:48 | Cloning product... | clone | `view/ProductCloneDialog.mjs`: disabled button only (heuristic) | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionMoveItemsDialog.js:294 | Please wait... | request | `view/requisition/RequisitionMoveItemsDialog.mjs`: nothing found | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/SupplierResponseDialog.js:612 | Loading... | load | `view/quotation/SupplierResponseDialog.mjs`: isLoading='Loading...' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/SupplierResponseDialog.js:1224 | Saving... | save | `view/quotation/SupplierResponseDialog.mjs`: isLoading='Saving...' | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/QuotationDetail.js:476,533 | Generating quotation... | generate/printout | `view/quotation/QuotationDetail.mjs`: nothing found | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionCreateQuotationsDialog.js:204 | Loading... | load | `view/requisition/RequisitionCreateQuotationsDialog.mjs`: nothing found | MODULE (amd/catalog) |
| amd/catalog/views/extjs3/backoffice/RequisitionCreateQuotationsDialog.js:524 | Creating quotations... | create | `view/requisition/RequisitionCreateQuotationsDialog.mjs`: nothing found | MODULE (amd/catalog) |
| amd/crew/views/extjs3/MemberDocumentPickerDialog.js:193 | Generating… | generate/printout | `view/MemberDocumentPickerDialog.mjs`: disabled button only (heuristic) | MODULE (amd/crew) |
| amd/crew/views/extjs3/CertificatePortlet.js:88 | (loadMask) | grid/store load | `view/portlet/CertificatePortlet.mjs`: nothing found | MODULE (amd/crew) |
| amd/crew/views/extjs3/MemberVoyageRecordDialog.js:92 | Loading... | load | `view/MemberVoyageRecordDialog.mjs`: isLoading='Loading...' | MODULE (amd/crew) |
| amd/crew/views/extjs3/MemberVoyageDetail.js:408 | Generating attachment... | generate/printout | `view/MemberVoyageDetail.mjs`: isLoading='Generating attachment...' | MODULE (amd/crew) |
| amd/crew/views/extjs3/MemberDetail.js:717 | Analyzing document... | analyse document | `view/MemberDetail.mjs`: isLoading='Analyzing document...' | MODULE (amd/crew) |
| amd/crew/views/extjs3/TimelinePanel.js:11,154,197,198,204,332 | (loadMask) | grid/store load | `view/TimelinePanel.mjs`: disabled button only (heuristic) | MODULE (amd/crew) |
| amd/crew/views/extjs3/BirthdayPortlet.js:97 | (loadMask) | grid/store load | `view/portlet/BirthdayPortlet.mjs`: nothing found | MODULE (amd/crew) |
| amd/crew/views/extjs3/MemberCertificateVerificationDialog.js:262 | Analyzing document... | analyse document | `view/MemberCertificateVerificationDialog.mjs`: isLoading='Analyzing document...' | MODULE (amd/crew) |
| amd/crew/views/extjs3/DialogFilePanel.js:83,293 | Loading... (GO.request maskEl default) | load | `view/DialogFilePanel.mjs`: disabled button only (heuristic) | MODULE (amd/crew) |
| amd/crew/views/extjs3/DialogFilePanel.js:178 | Saving... | save | `view/DialogFilePanel.mjs`: disabled button only (heuristic) | MODULE (amd/crew) |
| amd/crew/views/extjs3/PrintoutMemberDialog.js:117 | Generating... | generate/printout | `view/PrintoutMemberDialog.mjs`: disabled button only (heuristic) | MODULE (amd/crew) |
| amd/certificates/views/extjs3/DialogFilePanel.js:77,285 | Loading... (GO.request maskEl default) | load | `view/DialogFilePanel.mjs`: disabled button only (heuristic) | MODULE (amd/certificates) |
| amd/certificates/views/extjs3/DialogFilePanel.js:170 | Saving... | save | `view/DialogFilePanel.mjs`: disabled button only (heuristic) | MODULE (amd/certificates) |
| amd/pms/views/extjs3/DmsBrowserDialog.js:276 | Loading... | load | `view/DmsBrowserDialog.mjs`: nothing found | MODULE (amd/pms) |
| amd/pms/views/extjs3/DueJobPortlet.js:100 | (loadMask) | grid/store load | `view/portlet/DueJobPortlet.mjs`: nothing found | MODULE (amd/pms) |
| amd/pms/views/extjs3/JobBatchEditDialog.js:354 | Saving... | save | `view/JobBatchEditDialog.mjs`: nothing found | MODULE (amd/pms) |
| amd/pms/views/extjs3/JobReportPortlet.js:102 | (loadMask) | grid/store load | `view/portlet/JobReportPortlet.mjs`: nothing found | MODULE (amd/pms) |
| amd/pms/views/extjs3/ChecklistGrid.js:159 | Copying Records... | copy | no same-named neo class; module neo isLoading: mask;true | MODULE (amd/pms) |
| amd/pms/views/extjs3/JobReportDialog.js:641 | Approving... | approve | `view/JobReportDialog.mjs`: other isLoading in file: 'mask' | MODULE (amd/pms) |
| amd/pms/views/extjs3/JobReportDialog.js:698 | Declining... | decline | `view/JobReportDialog.mjs`: other isLoading in file: 'mask' | MODULE (amd/pms) |
| amd/pms/views/extjs3/JobReportDialog.js:788 | Loading... (GO.request maskEl default) | load | `view/JobReportDialog.mjs`: other isLoading in file: 'mask' | MODULE (amd/pms) |
| amd/pms/views/extjs3/JobReportDialog.js:1296 | Sending... | send | `view/JobReportDialog.mjs`: other isLoading in file: 'mask' | MODULE (amd/pms) |
| amd/pms/views/extjs3/CounterUpdateAllDialog.js:160 | Saving... | save | `view/CounterUpdateAllDialog.mjs`: disabled button only (heuristic) | MODULE (amd/pms) |
| amd/pms/views/extjs3/HistoryPrintoutDialog.js:119 | Generating... | generate/printout | `view/HistoryPrintoutDialog.mjs`: nothing found | MODULE (amd/pms) |
| amd/pms/views/extjs3/WorkflowCommentDialog.js:154 | (none) | request (GO.request maskEl / bare mask) | `view/WorkflowCommentDialog.mjs`: disabled button only (heuristic) | MODULE (amd/pms) |
| amd/pms/views/extjs3/WorkflowCommentDialog.js:179 | Sending... | send | `view/WorkflowCommentDialog.mjs`: disabled button only (heuristic) | MODULE (amd/pms) |
| amd/pms/views/extjs3/PrintoutJobDialog.js:74 | Generating... | generate/printout | `view/PrintoutJobDialog.mjs`: nothing found | MODULE (amd/pms) |
| amd/pms/views/extjs3/PrintoutJobReportDialog.js:71 | Generating... | generate/printout | `view/PrintoutJobReportDialog.mjs`: disabled button only (heuristic) | MODULE (amd/pms) |
| amd/pms/views/extjs3/PrintoutDialog.js:115 | Generating... | generate/printout | `view/PrintoutDialog.mjs`: disabled button only (heuristic) | MODULE (amd/pms) |
| amd/pms/views/extjs3/JobReportDetail.js:498 | Approving... | approve | `view/JobReportDetail.mjs`: disabled button only (heuristic) | MODULE (amd/pms) |
| amd/pms/views/extjs3/DialogFilePanel.js:77,288 | Loading... (GO.request maskEl default) | load | `view/DialogFilePanel.mjs`: nothing found | MODULE (amd/pms) |
| amd/pms/views/extjs3/DialogFilePanel.js:173 | Saving... | save | `view/DialogFilePanel.mjs`: nothing found | MODULE (amd/pms) |
| amd/pms/views/extjs3/JobPanel.js:323 | Moving... | move | no same-named neo class; module neo isLoading: mask;true | MODULE (amd/pms) |
| amd/pms/views/extjs3/ComponentTree.js:1126 | Moving... | move | no same-named neo class; module neo isLoading: mask;true | MODULE (amd/pms) |
| amd/pms/views/extjs3/JobReportReopenDialog.js:92 | (none) | request (GO.request maskEl / bare mask) | `view/JobReportReopenDialog.mjs`: disabled button only (heuristic) | MODULE (amd/pms) |
| amd/iot/views/extjs3/DeviceCloneDialog.js:103 | Loading... (GO.request maskEl default) | load | `view/DeviceCloneDialog.mjs`: other isLoading in file: 'Cloning device...' | MODULE (amd/iot) |
| amd/iot/views/extjs3/DeviceCloneDialog.js:104 | Cloning device... | clone | `view/DeviceCloneDialog.mjs`: isLoading='Cloning device...' | MODULE (amd/iot) |
| amd/formbuilder/views/extjs3/SignatureField.js:106,160,322 | (none) | request (GO.request maskEl / bare mask) | no same-named neo class; module neo isLoading: none | MODULE (amd/formbuilder) |
| amd/libs/views/extjs3/PdfViewPanel.js:82 | Loading PDF, please wait... | load | no same-named neo class; module neo isLoading: none | MODULE (amd/libs) |
| amd/buoys/views/extjs3/BuoyPortlet.js:83 | (loadMask) | grid/store load | `view/BuoyPortlet.mjs`: nothing found | MODULE (amd/buoys) |
| amd/buoys/views/extjs3/MapPanel.js:81 | (none) | request (GO.request maskEl / bare mask) | `view/MapPanel.mjs`: nothing found | MODULE (amd/buoys) |
| amd/links/views/extjs3/GenerateDialog.js:107 | Generating... | generate/printout | `view/GenerateDialog.mjs`: disabled button only (heuristic) | MODULE (amd/links) |
| amd/links/views/extjs3/MainPanel.js:213,302,395 | Loading... | load | no same-named neo class; module neo isLoading: none | MODULE (amd/links) |
| amd/stabilityvalidator/views/extjs3/LoadingConditionDialog.js:521 | Calculating... | calculate | `view/LoadingConditionDialog.mjs`: disabled button only (heuristic) | MODULE (amd/stabilityvalidator) |
| amd/diary/views/extjs3/FilterableEventGrid.js:172 | Deleting... | delete | `view/FilterableEventGrid.mjs`: disabled button only (heuristic) | MODULE (amd/diary) |
| amd/diary/views/extjs3/EventPortlet.js:86 | (loadMask) | grid/store load | `view/portlet/EventPortlet.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (amd/diary) |
| amd/diary/views/extjs3/MainPanel.js:206 | Generating... | generate/printout | no same-named neo class; module neo isLoading: none | MODULE (amd/diary) |
| amd/diary/views/extjs3/TimelinePanel.js:15,23,24,44,45,51,187,188 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: none | MODULE (amd/diary) |
| amd/portcall/views/extjs3/PortCallPortlet.js:86 | (loadMask) | grid/store load | `view/portlet/PortCallPortlet.mjs`: nothing found | MODULE (amd/portcall) |
| amd/portcall/views/extjs3/CrewChangeOffsignersDialog.js:68 | Loading... | load | `view/CrewChangeOffsignersDialog.mjs`: other isLoading in file: 'Assigning crew change to offsigners...' | MODULE (amd/portcall) |
| amd/portcall/views/extjs3/CrewChangeOffsignersDialog.js:115 | Assigning crew change to offsigners... | sign | `view/CrewChangeOffsignersDialog.mjs`: isLoading='Assigning crew change to offsigners...' | MODULE (amd/portcall) |
| amd/portcall/views/extjs3/CrewChangePortlet.js:114 | (loadMask) | grid/store load | `view/portlet/CrewChangePortlet.mjs`: nothing found | MODULE (amd/portcall) |
| amd/portcall/views/extjs3/CrewChangeDetail.js:495,572 | Generating attachment... | generate/printout | `view/CrewChangeDetail.mjs`: isLoading='Generating attachment...' | MODULE (amd/portcall) |
| amd/portcall/views/extjs3/DynamicMenu.js:89,90,92,94,95,100 | (loadMask) | grid/store load | no same-named neo class; module neo isLoading: t('Assigning crew change to offsigners...';t('Generating attachment...';t('Loading...' | MODULE (amd/portcall) |
| amd/dms/views/extjs3/DocumentPortlet.js:71 | (loadMask) | grid/store load | `view/DocumentPortlet.mjs`: isLoading='Loading...' (core GO.grid.GridPanel loadMask) | MODULE (amd/dms) |
| amd/dms/views/extjs3/DocumentFormDialog.js:263 | Saving... | save | `view/DocumentFormDialog.mjs`: isLoading='Saving...' | MODULE (amd/dms) |
| amd/dms/views/extjs3/DocumentDetail.js:468 | Loading... | load | `view/DocumentDetail.mjs`: isLoading='Loading...' | MODULE (amd/dms) |
| amd/dms/views/extjs3/DocumentFileTemplateDialog.js:144 | Uploading... | upload | `view/DocumentFileTemplateDialog.mjs`: nothing found | MODULE (amd/dms) |
| amd/dms/views/extjs3/FileViewPanel.js:44 | Loading, please wait... | load | no same-named neo class; module neo isLoading: t('Importing...';t('Saving...';t('Uploading...';tCore('Loading...' | MODULE (amd/dms) |
| amd/dms/views/extjs3/SheetViewPanel.js:88 | Loading, please wait... | load | no same-named neo class; module neo isLoading: t('Importing...';t('Saving...';t('Uploading...';tCore('Loading...' | MODULE (amd/dms) |
| amd/dms/views/extjs3/DocumentDialog.js:252 | Uploading... | upload | `view/DocumentDialog.mjs`: isLoading='Uploading...' | MODULE (amd/dms) |
| amd/dms/views/extjs3/DocViewPanel.js:50 | Loading, please wait... | load | no same-named neo class; module neo isLoading: t('Importing...';t('Saving...';t('Uploading...';tCore('Loading...' | MODULE (amd/dms) |
| amd/dms/views/extjs3/MainPanel.js:516 | Importing... | import | no same-named neo class; module neo isLoading: t('Importing...';t('Saving...';t('Uploading...';tCore('Loading...' | MODULE (amd/dms) |
| amd/dms/views/extjs3/MainPanel.js:650 | Merging... | merge | no same-named neo class; module neo isLoading: t('Importing...';t('Saving...';t('Uploading...';tCore('Loading...' | MODULE (amd/dms) |
| amd/dms/views/extjs3/MainPanel.js:894 | Saving... | save | no same-named neo class; module neo isLoading: t('Importing...';t('Saving...';t('Uploading...';tCore('Loading...' | MODULE (amd/dms) |
| amd/dms/views/extjs3/ImageViewPanel.js:61 | Loading, please wait... | load | no same-named neo class; module neo isLoading: t('Importing...';t('Saving...';t('Uploading...';tCore('Loading...' | MODULE (amd/dms) |
| amd/dms/views/extjs3/ConvertDocumentTypeDialog.js:110 | Converting... | convert | `view/ConvertDocumentTypeDialog.mjs`: disabled button only (heuristic) | MODULE (amd/dms) |
| amd/sync/views/extjs3/replica/SourcePanel.js:323 | Connecting... | connect | `view/SourcePanel.mjs`: isLoading='Connecting...' | MODULE (amd/sync) |
| amd/sync/views/extjs3/replica/ModuleUpdateGrid.js:262 | Checking for updates... | check | `view/ModuleUpdateGrid.mjs`: isLoading='Checking for updates...' | MODULE (amd/sync) |
| amd/sync/views/extjs3/replica/ModuleUpdateGrid.js:468 | Loading... | load | `view/ModuleUpdateGrid.mjs`: isLoading='Loading...' | MODULE (amd/sync) |
| amd/sync/views/extjs3/replica/SourceDialog.js:43 | Verifying connection... | verify | `view/SourceDialog.mjs`: isLoading='Verifying connection...' | MODULE (amd/sync) |
| amd/fleet/views/extjs3/MapPanel.js:151 | (none) | request (GO.request maskEl / bare mask) | `view/MapPanel.mjs`: other isLoading in file: '== text', 'text' | MODULE (amd/fleet) |
| amd/amdmaps/views/extjs3/SettingsDialog.js:28 | Please wait | request | `view/SettingsDialog.mjs`: isLoading='Please wait...' | MODULE (amd/amdmaps) |
| amd/amdmaps/views/extjs3/VesselHistoryExportDialog.js:141 | Please wait... | request | `view/VesselHistoryExportDialog.mjs`: disabled button only (heuristic) | MODULE (amd/amdmaps) |
| amd/amdmaps/views/extjs3/ItemImportMappingDialog.js:346 | Importing... | import | no same-named neo class; module neo isLoading: me.busy.size ? tCore('Loading...';tCore('Please wait...' | MODULE (amd/amdmaps) |
| amd/amdmaps/views/extjs3/MapPanel.js:193 | Uploading... | upload | `view/MapPanel.mjs`: nothing found | MODULE (amd/amdmaps) |
| amd/amdmaps/views/extjs3/MapPanel.js:216 | (none) | request (GO.request maskEl / bare mask) | `view/MapPanel.mjs`: nothing found | MODULE (amd/amdmaps) |
| amd/amdmaps/views/extjs3/MainPanel.js:313 | Loading ... | load | no same-named neo class; module neo isLoading: me.busy.size ? tCore('Loading...';tCore('Please wait...' | MODULE (amd/amdmaps) |
| amd/tanks/views/extjs3/CopyTanksDialog.js:103 | Loading... (GO.request maskEl default) | load | `view/CopyTanksDialog.mjs`: nothing found | MODULE (amd/tanks) |
| amd/tanks/views/extjs3/CopyTanksDialog.js:104 | Copying... | copy | `view/CopyTanksDialog.mjs`: nothing found | MODULE (amd/tanks) |
| amd/resthours/views/extjs3/MembersGrid.js:248,324 | Deleting... | delete | `view/MembersGrid.mjs`: isLoading='Deleting...' (core destroyEntities) | MODULE (amd/resthours) |
| amd/resthours/views/extjs3/MembersGrid.js:391 | Loading... | load | `view/MembersGrid.mjs`: nothing found | MODULE (amd/resthours) |
| amd/resthours/views/extjs3/HolidayCalendarDialog.js:176 | Loading... | load | `view/HolidayCalendarDialog.mjs`: nothing found | MODULE (amd/resthours) |
| amd/resthours/views/extjs3/RestHoursEditDialog.js:903 | Loading... | load | `view/RestHoursEditDialog.mjs`: disabled button only (heuristic) | MODULE (amd/resthours) |
| amd/chartering/views/extjs3/DialogFilePanel.js:78,279 | Loading... (GO.request maskEl default) | load | `view/DialogFilePanel.mjs`: disabled button only (heuristic) | MODULE (amd/chartering) |
| amd/chartering/views/extjs3/DialogFilePanel.js:168 | Saving... | save | `view/DialogFilePanel.mjs`: disabled button only (heuristic) | MODULE (amd/chartering) |

## 5. GOUI

All GOUI masks are `Component.mask(promise?, delay=300)`: a spinner (`Mask {spinner:true}`) after 300 ms, never a text (`goui/script/component/Component.ts:1315`). Paths are relative to `~/Projects/groupoffice26/www`.

| Place | Text | Trigger | neo now | Category |
|---|---|---|---|---|
| views/goui/groupoffice-core/script/auth/Login.ts:282 | (spinner) | login submit | `apps/go/view/LoginView.mjs` onLogin(): `'Loading...'` | CORE (login) |
| views/goui/groupoffice-core/script/auth/AuthManager.ts:26 | (spinner, root) | client.authenticate on start | no direct counterpart found | CORE (auth) |
| views/goui/groupoffice-core/script/components/DetailPanel.ts:150 | (spinner) | load entity | `src/detail/Panel.mjs`: `'Loading...'` after 300 ms | CORE (DetailPanel) |
| views/goui/groupoffice-core/script/components/FormWindow.ts:226 | (spinner) | load entity | `src/form/EntityPanel.mjs`: `isLoading='Loading...'` | CORE (FormWindow) |
| views/goui/goui/script/component/form/DataSourceForm.ts:212 | (spinner) | load entity | `src/form/EntityPanel.mjs`: `isLoading='Loading...'` | CORE (DataSourceForm) |
| views/goui/goui/script/component/form/Form.ts:190 | (spinner) | submit handler | `src/form/Dialog.mjs`: `'Saving...'` | CORE (Form) |
| views/goui/goui/script/component/List.ts:423 | (spinner) | store load (onBeforeStoreLoad) | `src/grid/GridPanel.mjs` loadMask `'Loading...'` | CORE (List/Table) |
| views/goui/goui/script/data/AbstractDataSource.ts:808 | (spinner, root) | confirmDestroy delete | `src/data/destroyEntities.mjs`: `'Deleting...'` | CORE (data source) |
| views/goui/groupoffice-core/script/components/links/LinkBrowser.ts:97 ; links/AddButton.ts:55 | (spinner) | create links after search select | `src/links/LinkBrowser.mjs` / `CreateLinkButton.mjs`: nothing | CORE (links) |
| views/goui/groupoffice-core/script/customfields/Types.ts:783 | (spinner) | attachments custom field upload | `src/form/AttachmentsField.mjs`: no isLoading | CORE (customfields) |
| go/modules/community/bookmarks/views/goui/script/BookmarksDialog.ts:47 | (spinner) | fetch page title/icon on URL change | `view/BookmarkDialog.mjs` fetchPageInfo(): `isLoading=true` | MODULE (bookmarks) |
| go/modules/community/bookmarks/views/goui/script/BookmarksDialog.ts:117 | (spinner) | upload logo | `view/BookmarkDialog.mjs`: no mask on upload | MODULE (bookmarks) |
| go/modules/community/calendar/views/goui/script/CalendarItem.ts:814,890,967 | (spinner, root) | save/patch/delete event (drag, resize, dialog) | `view/Main.mjs` mask callback: `isLoading='Saving...'` | MODULE (calendar) |
| go/modules/community/calendar/views/goui/script/CalendarList.ts:264,277 | (spinner) | DAV sync / reload calendar | `view/Main.mjs`: `isLoading='Synchronize…'` / `'Reload…'` | MODULE (calendar) |
| go/modules/community/calendar/views/goui/script/CalendarList.ts:328 | (spinner) | CalendarEvent/import | `view/ImportDialog.mjs`: `isLoading='Importing...'` | MODULE (calendar) |
| go/modules/community/calendar/views/goui/script/EventWindow.ts:551 | (spinner) | attachment upload | `view/EventDialog.mjs`: no isLoading | MODULE (calendar) |
| go/modules/community/comments/views/goui/script/CommentList.ts:88 | (spinner) | comment store load | core `src/detail/CommentsPanel.mjs`: no isLoading | MODULE (comments) |
| go/modules/community/comments/views/goui/script/CommentDialog.ts:37 ; CommentsPanel.ts:170 ; CommentEditor.ts:73,86,180 | (spinner) | image/attachment upload in comment | core `src/detail/CommentsPanel.mjs`: no isLoading | MODULE (comments) |
| go/modules/community/davclient/views/goui/script/AccountWindow.ts:54 | (spinner on icon) | sync one collection | `view/AccountDialog.mjs` syncCollection(): `isLoading=true` | MODULE (davclient) |
| go/modules/community/davclient/views/goui/script/SystemSettings.ts:40 | (spinner) | sync account | `view/AccountsPanel.mjs` onAction(): `isLoading=true` | MODULE (davclient) |
| go/modules/community/maildomains/views/goui/script/DomainDetail.ts:125 | (spinner on card) | refresh DNS check | `view/DomainDetail.mjs`: `card.isLoading='Loading...'` | MODULE (maildomains) |
| go/modules/community/maildomains/views/goui/script/ImportDkimKeyDialog.ts:31 | (spinner) | import DKIM key | `view/ImportDkimKeyDialog.mjs`: button disabled only | MODULE (maildomains) |
| go/modules/community/maildomains/views/goui/script/DnsSettingsPanel.ts:27 | (spinner) | save DKIM settings | `view/DnsSettingsPanel.mjs` save(): `isLoading=true` | MODULE (maildomains) |
| go/modules/community/notes/views/goui/script/NoteDialog.ts:172 | (spinner, root) | image upload | `view/NoteDialog.mjs`: no isLoading | MODULE (notes) |
| go/modules/community/syncfusion/views/goui/script/EditorWindow.ts:78,414 | (spinner, no delay) | load editor / save document | `view/EditorWindow.mjs` start()/save(): `isLoading=true` | MODULE (syncfusion) |
| go/modules/community/tasks/views/goui/script/TaskDetail.ts:237 | (spinner) | update task (progress/assign) | `view/TaskDetail.mjs`: no isLoading | MODULE (tasks) |
| go/modules/community/tasks/views/goui/script/TaskGrid.ts:57 | (spinner) | toggle task complete | `view/TaskGrid.mjs`: nothing | MODULE (tasks) |
| go/modules/business/{approval,forms,projects3,registration,reports,supportclient}/views/goui (approval DisapproveWindow:16; forms FormDetail:102, DefaultFieldWindow:54, FormParticipantDetail:44,232, Participant:122, FormFieldDetail:157, SendWindow:90,115; projects3 ProjectTasksDetail:80,112; registration ColumnView:122, ColumnViewDay:482, ReportWindow:323; reports Main:238,535,659,712,746,760, EntityFilters:436; supportclient MainPanel:100,257, CommentEditor:71, SupportCreateWindow:98,127) | (spinner) | various | not ported (business modules are not shipped in neo) | MODULE (business) |
| go/modules/nuw/projectsdsgvo/views/goui/script/DsgvoDialog.ts:140 | (spinner) | save | not ported (nuw) | MODULE (nuw/projectsdsgvo) |

## Module follow-ups (neo counterpart has no matching text mask)

Grouped per module and neo file. A "(no same-named class)" entry means the port has to be found in that module's `views/neo` first.

### Core repo modules (100 calls): done 2026-12-17

Card 20261217-164348. Every row checked against the neo code (the file-name match was only a pointer). Masks use the
classic text through `isLoading` or `withMask()` (`src/util/withMask.mjs`); tests `tests/moduleLoadMasks.test.mjs`
(each operation: text while it runs, removed on success and on error) and the tasks e2e
`views/neo/e2e/loadMaskText.spec.mjs` ("Assign me" under a slowed `Task/set`).

Now masked (neo place <- ExtJS):

- **addressbook** `view/Main.mjs` deleteAddressBook() "Loading..." (classic text kept) <- AddressBookTree.js:193;
  mergeSelected() "Saving..." <- MainPanel.js:286; sendVCard() "Exporting..." <- ContactContextMenu.js:79;
  `view/LabelsDialog.mjs` download() "Exporting..." <- LabelsDialog.js:206; vCard attachment import (email
  `message/attachments.mjs` importVCard(), on the message panel) "Importing..." <- Module.js:483
- **bookmarks** `view/BookmarkDialog.mjs` fetchPageInfo() "Loading..." (was `true`) <- BookmarksDialog.js:35
- **davclient** (GOUI masked without text) `AccountsPanel` / `AccountDialog` sync `t('Sync') + '…'` (was `true`)
- **maildomains** (GOUI no text) `DnsSettingsPanel` save() of the DKIM map "Saving..." (was `true`)
- **marketplace** `LoginWindow` onOk() / onResend(), `RegisterWindow` onOk() "Please wait..." (was "Loading…")
  <- LoginWindow.js:78,121, RegisterWindow.js:70; `RepositoryDialog` repository check "Please wait..." (was `true`)
- **syncfusion** (GOUI no text) `EditorWindow` start() "Loading...", save() "Saving..." (were `true`)
- **multi_instance** `view/Main.mjs` loginAsAdmin(), toggleEnabled() "Loading..." <- MainPanel.js:259,302
- **tasks** `TaskGrid` / `Main` toggleComplete() "Saving..." on the grid <- TaskGrid.js:79; `Main`
  onMergeSelected() "Saving..." <- MainPanel.js:527; `TaskDetail` saveTask() (progress, "Assign me") "Saving..."
  <- TaskDetail.js:254,297 (own mask only: the detail's load mask stays)
- **otp** `otp.mjs` saveWithPassword({mask}) "Loading..." while the secret is requested, not while the password
  prompt is open (OtpSettingsPanel passes itself; the enforced setup at login has no component) <- Module.js:50
- **smime** `messagePlugin.mjs` "Verify" and `PublicCertsDialog` showDetails() "Loading..." <- PluginMessagePanel.js:93,
  PublicCertsGrid.js:74
- **zpushadmin** `DeviceDetail` resync() "Loading..." <- DeviceDialog.js:31
- **sieve** `SieveRulesPanel` loadRules() on the table <- SieveGrid.js:97
- **site** `SiteTree` loadNodes() <- SiteTreePanel.js:13, HtmlEditorContentTreePanel.js:14; `ContentPanel`
  siteFolderId() (files button, insert file) <- SelectFile.js:32 "Loading..."
- **files** `view/TreePanel.mjs` loadNodes() <- TreePanel.js:20, TreeFilePanel.js:19; `Main` runPaste() "Saving..."
  while the server pastes (not while the overwrite question is open) <- FileBrowser.js:1869; `fileHandlers.mjs`
  openWith() <- OpenFileWindow.js:71; email "Open with" of an attachment <- FileBrowser.js:2291; core
  `detail/FilesPanel.mjs` openFolder() <- FilesDetailPanel.js:329, FileBrowserMenuItem.js:23, FileBrowserButton.js:18
- **email** `Main` copyTo() (a drop on a folder) "Loading..." <- AccountsTree.js:541; createFolder / renameFolder /
  moveFolderTo / markFolderRead / emptyFolder / deleteFolder on the module (message actions blocked meanwhile) <- MailboxContextMenu.js:32,74,111,157,199,
  AccountContextMenu.js:27, AccountsTree.js:430; changeFlag() <- EmailClient.js:912 (not the silent mark-read on
  opening a message); `FoldersDialog` loadNodes / onCheck / setAll / addFolder <- FoldersDialog.js:31,69,148,225,255;
  `FolderPickerDialog` loadNodes() <- CopyMailToDialog.js:32; openCopyMailToDialog() "Processing..." (email's
  translation) <- CopyMailToDialog.js:147; `attachments.mjs` saveToFolder() <- EmailClient.js:1194, saveToItem()
  <- LinkAttachmentDialog.js:124; `PortletFoldersDialog` tree and check <- PortletSettingsDialog.js:21,51;
  `RecordsPanel` (aliases, filters), `ImapAclDialog`, `AccountsDialog`, `TemplateGroupsDialog` loads <- AliasesGrid.js:47,
  FilterGrid.js:21, ImapAclDialog.js:34, AccountsGrid.js:82, TemplateGroupGrid.js:7; `LegacyFormWindow` submit()
  "Saving..." (was `true`)
- **summary** `AnnouncementsDialog`, `FeedsDialog` loads, `RssFeedGrid` refresh() <- AnnouncementsGrid.js:69,
  WebFeedsGrid.js:95, rssFeedPortlet.js:61

Covered elsewhere or nothing to mask:

- Core `GO.grid.GridPanel` loadMask (store loads): bookmarks ManageCategoriesGrid, reminders RemindersGrid /
  ReminderDialog, files TemplatesWindow, PortletFolderBrowserGrid / PortletExpiredFilesGrid (FileListPortlet), summary
  AnnouncementsViewGrid (AnnouncementsPortlet); neo store veil (StoreLoading, ring): files ThumbsPanel, BookmarksGrid.
- Core counterparts done by the core card: addressbook SelectDialogPanel "add all" (`RecipientPicker`), email
  EmailComposer.js:111 recipients of a picked address book / list (core recipient picker), EmailComposer.js:896
  (`ComposerWindow` form "Loading...").
- Other indicator: files FileBrowser.js:1341,1399,1447 (compress / decompress / download as zip) run in
  `WaitDialog` with "Processing..."; email MessagePanel.js:548 / LinkedMessagePanel.js:129 show "Loading..." in the
  emptied message pane (`showLoading()`); a detail `FilesPanel` upload shows "Uploading..." in its status line
  (FilesDetailPanel.js:202).
- Not in neo: files ContextMenu.js:46,49 ("Save as PDF", files/file/convert), ExpireDateDialog.js:66 (the neo dialog
  only asks the date), ImageViewer.js:132 / FileBrowser.js:2263 (neo `ImageWindow` shows the image, no request),
  email AddressListGrid.js:182 (address list members: gap, see email PORTING.md), MessagePanel.js:746-802
  (savemailas, business module).
- No load: tasks ChooseTasklistDialog.js:24 (a bare mask that disables the grid while "Import list ID from CSV" is
  ticked), email LinkAttachmentDialog.js:29 and EmailComposer.js:447 (bare masks), UnknownRecipientsDialog.js:128
  (local store), sieve CriteriumGrid / ActionGrid (local stores of the rule dialog), sieve Overrides.js:44
  (isSupported decides whether the account dialog shows the tab: the core account dialog's plugin check).

### sf (65 calls)

- **sqlmanager**
  - `sf/sqlmanager/views/neo/view/SqlViewGrid.mjs` <- SqlViewGrid.js:320 "Deleting..."
  - `sf/sqlmanager/views/neo/view/AiSqlBuilder.mjs` <- AiSqlBuilder.js:130 "Generating SQL…"
  - (no same-named class; pick in sqlmanager/views/neo) <- ScrollLoader.js:89,133,173 "(loadMask)"
- **payments**
  - (no same-named class; pick in payments/views/neo) <- Util.js:21 "Loading... (GO.request maskEl default)"; Util.js:23 "Loading..."
  - `sf/payments/views/neo/view/SystemSettingsPanel.mjs` <- SystemSettingsPanel.js:252 "Loading..."
- **bakalari**
  - `sf/bakalari/views/neo/view/ItemDetail.mjs` <- ItemDetail.js:54 "Loading..."
- **maildownloader**
  - `sf/maildownloader/views/neo/view/MailboxContextMenu.mjs` <- MailboxContextMenu.js:14,41 "(none)"
- **investing**
  - `sf/investing/views/neo/view/AccountGrid.mjs` <- AccountGrid.js:4 "(loadMask)"
- **invoices**
  - `sf/invoices/views/neo/view/OptimizerPanel.mjs` <- OptimizerPanel.js:277 "Loading..."
  - `sf/invoices/views/neo/view/IncomeTaxPanel.mjs` <- IncomeTaxPanel.js:225 "Loading..."
  - `sf/invoices/views/neo/view/evidence/CashJournalPanel.mjs` <- CashJournalPanel.js:155 "(loadMask)"; CashJournalPanel.js:321 "Loading..."
  - `sf/invoices/views/neo/view/evidence/YearEndPanel.mjs` <- YearEndPanel.js:420 "Loading..."
  - `sf/invoices/views/neo/view/evidence/OpenItemsPanel.mjs` <- OpenItemsPanel.js:207 "Loading..."
  - `sf/invoices/views/neo/view/tax/RegistrationDeductionPanel.mjs` <- RegistrationDeductionPanel.js:515 "Loading..."
  - `sf/invoices/views/neo/view/tax/BadDebtPanel.mjs` <- BadDebtPanel.js:345 "Loading..."
  - `sf/invoices/views/neo/view/tax/ReportPanel.mjs` <- ReportPanel.js:158 "Loading..."
- **aiemail**
  - (no same-named class; pick in aiemail/views/neo) <- EmailClient.js:57 "Loading..."
- **airouter**
  - `sf/airouter/views/neo/view/AccountGrid.mjs` <- AccountGrid.js:108 "Testing..."
- **esign**
  - `sf/esign/views/neo/view/DetailSection.mjs` <- DetailSection.js:141 "Please wait..."
  - `sf/esign/views/neo/view/SignDialog.mjs` <- SignDialog.js:78 "Loading..."; SignDialog.js:114 "Signing..."
  - `sf/esign/views/neo/view/RequestDetail.mjs` <- RequestDetail.js:123 "Please wait..."
  - `sf/esign/views/neo/view/RequestGrid.mjs` <- RequestGrid.js:20 "Please wait..."
  - `sf/esign/views/neo/view/SendDialog.mjs` <- SendDialog.js:138 "Loading..."; SendDialog.js:216 "Uploading..."; SendDialog.js:307 "Saving..."
- **czechdatabox**
  - `sf/czechdatabox/views/neo/view/MessageDetail.mjs` <- MessageDetail.js:435 "Verifying..."
  - `sf/czechdatabox/views/neo/form/DataBoxSearchField.mjs` <- DataBoxSearchField.js:227 "Searching..."
  - `sf/czechdatabox/views/neo/view/NewBoxWizard.mjs` <- NewBoxWizard.js:237 "Testing..."; NewBoxWizard.js:334 "Creating..."
  - `sf/czechdatabox/views/neo/view/MessageDialog.mjs` <- MessageDialog.js:397 "Checking recipient..."; MessageDialog.js:420 "Sending..."
  - (no same-named class; pick in czechdatabox/views/neo) <- MainPanel.js:277 "Synchronising..."
  - `sf/czechdatabox/views/neo/view/BoxAccountsGrid.mjs` <- BoxAccountsGrid.js:215 "Testing..."; BoxAccountsGrid.js:312 "Changing password..."
- **presenter**
  - `sf/presenter/views/neo/view/AiPromptDialog.mjs` <- AiPromptDialog.js:65 "Generating... this can take a minute."
  - `sf/presenter/views/neo/view/PresenterView.mjs` <- PresenterView.js:132 "Loading..."; PresenterView.js:258 "Generating PDF..."
- **sharedsecrets**
  - `sf/sharedsecrets/views/neo/view/SecretDetail.mjs` <- SecretDetail.js:141 "Please wait..."
  - `sf/sharedsecrets/views/neo/view/ShareDialog.mjs` <- ShareDialog.js:210 "Encrypting…"
- **dmarcreport**
  - (no same-named class; pick in dmarcreport/views/neo) <- MainPanel.js:149 "Fetching reports..."
- **leaflet**
  - (no same-named class; pick in leaflet/views/neo) <- MapPanel.js:119 "(none)"; MapPanel.js:323 "Saving..."
- **dashboard**
  - `sf/dashboard/views/neo/view/BoardPanel.mjs` <- BoardPanel.js:222 "Loading..."; BoardPanel.js:887 "Saving..."
  - `sf/dashboard/views/neo/view/WidgetEditor.mjs` <- WidgetEditor.js:155,474 "Loading..."
  - `sf/dashboard/views/neo/widget/Base.mjs` <- Base.js:404 "Exporting..."
- **generator**
  - (no same-named class; pick in generator/views/neo) <- TableEntityGridPanel.js:24 "(loadMask)"
- **poi**
  - `sf/poi/views/neo/view/MapPanel.mjs` <- MapPanel.js:41 "Loading..."
  - (no same-named class; pick in poi/views/neo) <- MainPanel.js:148 "(none)"
- **bitwarden**
  - `sf/bitwarden/views/neo/view/SystemSettingsPanel.mjs` <- SystemSettingsPanel.js:56,88,120 "Synchronizing..."
- **esg**
  - `sf/esg/views/neo/view/SystemSettingsPanel.mjs` <- SystemSettingsPanel.js:108 "Importing..."
  - (no same-named class; pick in esg/views/neo) <- MainPanel.js:307 "Please wait..."
- **instances**
  - `sf/instances/views/neo/view/InstanceGrid.mjs` <- InstanceGrid.js:118 "Exporting..."
  - `sf/instances/views/neo/view/InstanceDialog.mjs` <- InstanceDialog.js:39 "Saving..."
- **wireguard**
  - `sf/wireguard/views/neo/view/DeployStatePanel.mjs` <- DeployStatePanel.js:103 "Deploying..."
- **yubicoauthenticator**
  - (no same-named class; pick in yubicoauthenticator/views/neo) <- Module.js:47 "Loading..."

### amd (177 calls)

- **maps**
  - (no same-named class; pick in maps/views/neo) <- MainPanel.js:191,196,318 "(none)"
  - `amd/maps/views/neo/view/MapPanel.mjs` <- MapPanel.js:44 "Loading..."
- **vessels**
  - `amd/vessels/views/neo/view/VesselEquipmentGrid.mjs` <- VesselEquipmentGrid.js:14 "(loadMask)"
  - `amd/vessels/views/neo/view/VesselsTanksGrid.mjs` <- VesselsTanksGrid.js:14 "(loadMask)"
  - (no same-named class; pick in vessels/views/neo) <- EquipmentGrid.js:14 "(loadMask)"; DesignGrid.js:26 "(loadMask)"; ImportGrid.js:21 "(loadMask)"; ManageReasonGrid.js:40 "(loadMask)"; ManageStatusGrid.js:43 "(loadMask)"; ManageClassesGrid.js:41 "(loadMask)"; DefinitionsGrid.js:12 "(loadMask)"
  - `amd/vessels/views/neo/view/VesselsCranesGrid.mjs` <- VesselsCranesGrid.js:30 "(loadMask)"
  - `amd/vessels/views/neo/view/MapPanel.mjs` <- MapPanel.js:128 "(none)"
  - `amd/vessels/views/neo/view/ContactsGrid.mjs` <- ContactsGrid.js:31 "(loadMask)"
  - `amd/vessels/views/neo/view/CheckIacsFilesDialog.mjs` <- CheckIacsFilesDialog.js:97,116 "(loadMask)"
  - `amd/vessels/views/neo/view/VesselsRoomsGrid.mjs` <- VesselsRoomsGrid.js:14 "(loadMask)"
- **tasks**
  - `amd/tasks/views/neo/view/PrintoutDialog.mjs` <- PrintoutDialog.js:387,429 "Generating..."
  - `amd/tasks/views/neo/view/TaskDetail.mjs` <- TaskDetail.js:693 "Saving..."
- **suppliers**
  - `amd/suppliers/views/neo/view/SupplierMergeDialog.mjs` <- SupplierMergeDialog.js:104 "Saving..."
- **invoices**
  - `amd/invoices/views/neo/view/TransferListItemGrid.mjs` <- TransferListItemGrid.js:27 "Saving..."
  - (no same-named class; pick in invoices/views/neo) <- InvoiceImportMappingDialog.js:318 "Importing..."; DialogFilePanel.js:102,312 "Loading... (GO.request maskEl default)"; DialogFilePanel.js:197 "Saving..."; MainPanel.js:952 "Uploading documents..."; MainPanel.js:2126 "Importing..."
  - `amd/invoices/views/neo/view/InvoicePortlet.mjs` <- InvoicePortlet.js:251 "(loadMask)"
  - `amd/invoices/views/neo/view/FintsBackfillDialog.mjs` <- FintsBackfillDialog.js:421 "Loading..."
  - `amd/invoices/views/neo/view/TransferListPortlet.mjs` <- TransferListPortlet.js:89 "(loadMask)"
  - `amd/invoices/views/neo/view/InvoiceItemGrid.mjs` <- InvoiceItemGrid.js:886 "Deleting..."
  - `amd/invoices/views/neo/view/OverviewPrintoutDialog.mjs` <- OverviewPrintoutDialog.js:114 "Preparing overview. Please wait..."
  - `amd/invoices/views/neo/view/InvoiceBatchEditDialog.mjs` <- InvoiceBatchEditDialog.js:141 "Saving..."
- **catalog**
  - `amd/catalog/views/neo/view/deliverynote/DeliveryNoteDetail.mjs` <- DeliveryNoteDetail.js:199,201 "Receiving all items..."
  - `amd/catalog/views/neo/view/requisition/RequisitionDialog.mjs` <- RequisitionDialog.js:110,144 "Please wait..."
  - `amd/catalog/views/neo/view/AddToRequisitionDialog.mjs` <- AddToRequisitionDialog.js:89,115 "Adding to requisition..."
  - `amd/catalog/views/neo/view/requisition/NewRequisitionItemDialog.mjs` <- NewRequisitionItemDialog.js:253 "Adding item..."
  - (no same-named class; pick in catalog/views/neo) <- ProductDialogFilePanel.js:83,293 "Loading... (GO.request maskEl default)"; ProductDialogFilePanel.js:178 "Saving..."; RequisitionSplitterDialog.js:46 "Creating quotation(s)..."; RequisitionPanel.js:202,233,265 "Analysing..."
  - `amd/catalog/views/neo/view/purchaseorder/PurchaseOrderDetail.mjs` <- PurchaseOrderDetail.js:238 "Creating delivery note..."; PurchaseOrderDetail.js:343,403 "Generating purchase order..."
  - `amd/catalog/views/neo/view/requisitionitem/RequisitionItemGrid.mjs` <- RequisitionItemGrid.js:184 "Adding item to quotation..."
  - `amd/catalog/views/neo/view/AddProductsToRequisitionDialog.mjs` <- AddProductsToRequisitionDialog.js:163 "Adding to requisition..."
  - `amd/catalog/views/neo/view/requisition/RequisitionDetail.mjs` <- RequisitionDetail.js:371,389 "Loading..."; RequisitionDetail.js:472,491 "Creating delivery note..."
  - `amd/catalog/views/neo/view/sales/OrderDialog.mjs` <- OrderDialog.js:312 "Loading..."
  - `amd/catalog/views/neo/view/requisition/supplieroverview/RequisitionSupplierOverviewDialog.mjs` <- RequisitionSupplierOverviewDialog.js:587,1963 "Loading..."; RequisitionSupplierOverviewDialog.js:3865 "Creating quotations..."; RequisitionSupplierOverviewDialog.js:4162,4210,4245 "Removing item..."; RequisitionSupplierOverviewDialog.js:4996 "Accepting items..."; RequisitionSupplierOverviewDialog.js:5059,5477 "Creating purchase orders..."; RequisitionSupplierOverviewDialog.js:5196 "Creating offer..."; RequisitionSupplierOverviewDialog.js:5383 "Checking for existing orders..."; RequisitionSupplierOverviewDialog.js:5540 "Accepting offer..."; RequisitionSupplierOverviewDialog.js:5578 "Cancelling acceptance..."; RequisitionSupplierOverviewDialog.js:5607 "Accepting item..."; RequisitionSupplierOverviewDialog.js:5631 "Cancelling item acceptance..."; RequisitionSupplierOverviewDialog.js:5725,5760 "Creating delivery note..."; RequisitionSupplierOverviewDialog.js:5884 "Creating purchase order..."
  - `amd/catalog/views/neo/view/ProductCloneDialog.mjs` <- ProductCloneDialog.js:48 "Cloning product..."
  - `amd/catalog/views/neo/view/requisition/RequisitionMoveItemsDialog.mjs` <- RequisitionMoveItemsDialog.js:294 "Please wait..."
  - `amd/catalog/views/neo/view/quotation/QuotationDetail.mjs` <- QuotationDetail.js:476,533 "Generating quotation..."
  - `amd/catalog/views/neo/view/requisition/RequisitionCreateQuotationsDialog.mjs` <- RequisitionCreateQuotationsDialog.js:204 "Loading..."; RequisitionCreateQuotationsDialog.js:524 "Creating quotations..."
- **crew**
  - `amd/crew/views/neo/view/MemberDocumentPickerDialog.mjs` <- MemberDocumentPickerDialog.js:193 "Generating…"
  - `amd/crew/views/neo/view/portlet/CertificatePortlet.mjs` <- CertificatePortlet.js:88 "(loadMask)"
  - `amd/crew/views/neo/view/TimelinePanel.mjs` <- TimelinePanel.js:11,154,197,198,204,332 "(loadMask)"
  - `amd/crew/views/neo/view/portlet/BirthdayPortlet.mjs` <- BirthdayPortlet.js:97 "(loadMask)"
  - `amd/crew/views/neo/view/DialogFilePanel.mjs` <- DialogFilePanel.js:83,293 "Loading... (GO.request maskEl default)"; DialogFilePanel.js:178 "Saving..."
  - `amd/crew/views/neo/view/PrintoutMemberDialog.mjs` <- PrintoutMemberDialog.js:117 "Generating..."
- **certificates**
  - `amd/certificates/views/neo/view/DialogFilePanel.mjs` <- DialogFilePanel.js:77,285 "Loading... (GO.request maskEl default)"; DialogFilePanel.js:170 "Saving..."
- **pms**
  - `amd/pms/views/neo/view/DmsBrowserDialog.mjs` <- DmsBrowserDialog.js:276 "Loading..."
  - `amd/pms/views/neo/view/portlet/DueJobPortlet.mjs` <- DueJobPortlet.js:100 "(loadMask)"
  - `amd/pms/views/neo/view/JobBatchEditDialog.mjs` <- JobBatchEditDialog.js:354 "Saving..."
  - `amd/pms/views/neo/view/portlet/JobReportPortlet.mjs` <- JobReportPortlet.js:102 "(loadMask)"
  - (no same-named class; pick in pms/views/neo) <- ChecklistGrid.js:159 "Copying Records..."; JobPanel.js:323 "Moving..."; ComponentTree.js:1126 "Moving..."
  - `amd/pms/views/neo/view/JobReportDialog.mjs` <- JobReportDialog.js:641 "Approving..."; JobReportDialog.js:698 "Declining..."; JobReportDialog.js:788 "Loading... (GO.request maskEl default)"; JobReportDialog.js:1296 "Sending..."
  - `amd/pms/views/neo/view/CounterUpdateAllDialog.mjs` <- CounterUpdateAllDialog.js:160 "Saving..."
  - `amd/pms/views/neo/view/HistoryPrintoutDialog.mjs` <- HistoryPrintoutDialog.js:119 "Generating..."
  - `amd/pms/views/neo/view/WorkflowCommentDialog.mjs` <- WorkflowCommentDialog.js:154 "(none)"; WorkflowCommentDialog.js:179 "Sending..."
  - `amd/pms/views/neo/view/PrintoutJobDialog.mjs` <- PrintoutJobDialog.js:74 "Generating..."
  - `amd/pms/views/neo/view/PrintoutJobReportDialog.mjs` <- PrintoutJobReportDialog.js:71 "Generating..."
  - `amd/pms/views/neo/view/PrintoutDialog.mjs` <- PrintoutDialog.js:115 "Generating..."
  - `amd/pms/views/neo/view/JobReportDetail.mjs` <- JobReportDetail.js:498 "Approving..."
  - `amd/pms/views/neo/view/DialogFilePanel.mjs` <- DialogFilePanel.js:77,288 "Loading... (GO.request maskEl default)"; DialogFilePanel.js:173 "Saving..."
  - `amd/pms/views/neo/view/JobReportReopenDialog.mjs` <- JobReportReopenDialog.js:92 "(none)"
- **iot**
  - `amd/iot/views/neo/view/DeviceCloneDialog.mjs` <- DeviceCloneDialog.js:103 "Loading... (GO.request maskEl default)"
- **formbuilder**
  - (no same-named class; pick in formbuilder/views/neo) <- SignatureField.js:106,160,322 "(none)"
- **libs**
  - (no same-named class; pick in libs/views/neo) <- PdfViewPanel.js:82 "Loading PDF, please wait..."
- **buoys**
  - `amd/buoys/views/neo/view/BuoyPortlet.mjs` <- BuoyPortlet.js:83 "(loadMask)"
  - `amd/buoys/views/neo/view/MapPanel.mjs` <- MapPanel.js:81 "(none)"
- **links**
  - `amd/links/views/neo/view/GenerateDialog.mjs` <- GenerateDialog.js:107 "Generating..."
  - (no same-named class; pick in links/views/neo) <- MainPanel.js:213,302,395 "Loading..."
- **stabilityvalidator**
  - `amd/stabilityvalidator/views/neo/view/LoadingConditionDialog.mjs` <- LoadingConditionDialog.js:521 "Calculating..."
- **diary**
  - `amd/diary/views/neo/view/FilterableEventGrid.mjs` <- FilterableEventGrid.js:172 "Deleting..."
  - (no same-named class; pick in diary/views/neo) <- MainPanel.js:206 "Generating..."; TimelinePanel.js:15,23,24,44,45,51,187,188 "(loadMask)"
- **portcall**
  - `amd/portcall/views/neo/view/portlet/PortCallPortlet.mjs` <- PortCallPortlet.js:86 "(loadMask)"
  - `amd/portcall/views/neo/view/CrewChangeOffsignersDialog.mjs` <- CrewChangeOffsignersDialog.js:68 "Loading..."
  - `amd/portcall/views/neo/view/portlet/CrewChangePortlet.mjs` <- CrewChangePortlet.js:114 "(loadMask)"
  - (no same-named class; pick in portcall/views/neo) <- DynamicMenu.js:89,90,92,94,95,100 "(loadMask)"
- **dms**
  - `amd/dms/views/neo/view/DocumentFileTemplateDialog.mjs` <- DocumentFileTemplateDialog.js:144 "Uploading..."
  - (no same-named class; pick in dms/views/neo) <- FileViewPanel.js:44 "Loading, please wait..."; SheetViewPanel.js:88 "Loading, please wait..."; DocViewPanel.js:50 "Loading, please wait..."; MainPanel.js:516 "Importing..."; MainPanel.js:650 "Merging..."; MainPanel.js:894 "Saving..."; ImageViewPanel.js:61 "Loading, please wait..."
  - `amd/dms/views/neo/view/ConvertDocumentTypeDialog.mjs` <- ConvertDocumentTypeDialog.js:110 "Converting..."
- **fleet**
  - `amd/fleet/views/neo/view/MapPanel.mjs` <- MapPanel.js:151 "(none)"
- **amdmaps**
  - `amd/amdmaps/views/neo/view/VesselHistoryExportDialog.mjs` <- VesselHistoryExportDialog.js:141 "Please wait..."
  - (no same-named class; pick in amdmaps/views/neo) <- ItemImportMappingDialog.js:346 "Importing..."; MainPanel.js:313 "Loading ..."
  - `amd/amdmaps/views/neo/view/MapPanel.mjs` <- MapPanel.js:193 "Uploading..."; MapPanel.js:216 "(none)"
- **tanks**
  - `amd/tanks/views/neo/view/CopyTanksDialog.mjs` <- CopyTanksDialog.js:103 "Loading... (GO.request maskEl default)"; CopyTanksDialog.js:104 "Copying..."
- **resthours**
  - `amd/resthours/views/neo/view/MembersGrid.mjs` <- MembersGrid.js:391 "Loading..."
  - `amd/resthours/views/neo/view/HolidayCalendarDialog.mjs` <- HolidayCalendarDialog.js:176 "Loading..."
  - `amd/resthours/views/neo/view/RestHoursEditDialog.mjs` <- RestHoursEditDialog.js:903 "Loading..."
- **chartering**
  - `amd/chartering/views/neo/view/DialogFilePanel.mjs` <- DialogFilePanel.js:78,279 "Loading... (GO.request maskEl default)"; DialogFilePanel.js:168 "Saving..."

