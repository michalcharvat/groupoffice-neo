# Mail domains: feature checklist and e2e coverage

Behaviours of the 26 GOUI client (`views/goui/script`; 6.8 had the legacy `modules/postfixadmin`) and their neo code
and test, as `community/notes/views/neo/FEATURES.md`. Made 2026-12-18 (coverage card M07).

Legend: ✓ e2e asserts it through the UI, ◐ part asserted, ✗ no e2e. Tests: `views/neo/e2e/maildomains.spec.mjs`
("domain and mailbox dialogs"), `maildomainsDetail.spec.mjs` ("search, inactive …", "DKIM …", "an alias …",
"Export …", "System settings …", "the mailbox dialog …"); unit `www/views/neo/tests/maildomainsComponents.test.mjs`.

| # | behaviour | 26 GOUI | neo | test | |
|---|---|---|---|---|---|
| 1 | Domain list: active domains at first, "Show inactive" adds the others | `MainPanel.ts` | `view/Main.mjs` `onShowInactive()` | "search, inactive …" | ✓ |
| 2 | Toolbar search | `MainPanel.ts` | `view/Main.mjs` `onSearch()` | "search, inactive …" | ✓ |
| 3 | PTR status of the mail server in the toolbar (OK / error with the IPs) | `MainPanel.ts` | `view/Main.mjs` `checkPtr()` | "search, inactive …": "PTR OK" or "PTR error" shown (the card's server has no PTR) | ◐ |
| 4 | Add a domain (owner, limits, quotas in MB, default expunge period) | `DomainDialog.ts` | `view/DomainDialog.mjs` | "domain and mailbox dialogs" | ✓ |
| 5 | A new domain is selected and shown | `MainPanel.ts` | `view/Main.mjs` `openDialog()` | "domain and mailbox dialogs" | ✓ |
| 6 | A click on a row shows the domain, its route in the address; a deep link `#maildomains/<id>` opens it | `MainPanel.ts`, `Index.ts` | `view/Main.mjs`, `Index.mjs` `routes` | "search, inactive …" | ✓ |
| 7 | Double click on a row opens its dialog | `DomainTable.ts` | `view/Main.mjs` | "search, inactive …" | ✓ |
| 8 | Edit the domain (detail): only the changed period is sent | `DomainDetail.ts` | `view/DomainDetail.mjs` `onEdit()` | "domain and mailbox dialogs" (calls `onEdit`, then the dialog) | ◐ |
| 9 | Detail header: status, domain, description, owner, quota, used quota | `DomainDetail.ts` | `view/DomainDetail.mjs` `renderHeader()` | "search, inactive …" | ✓ |
| 10 | Check DNS: the server checks SPF, DMARC, MX, DKIM, "DNS check completed" | `DomainDetail.ts` | `view/DomainDetail.mjs` `onCheckDns()` | "search, inactive …" | ✓ |
| 11 | SPF / DMARC / MX records with status and GOUI's message when missing or wrong | `DnsSettingsPanel.ts` | `view/DnsSettingsPanel.mjs` `showRecords()` | — (needs DNS records of a real domain) | ✗ |
| 12 | DKIM: Add generates key "mail<n>" with its DNS TXT record, off | `DnsSettingsPanel.ts` | `onAddKey()` | "DKIM …" | ✓ |
| 13 | DKIM: Enabled switches a key | `DnsSettingsPanel.ts` | `setEnabled()` | "DKIM …" | ✓ |
| 14 | DKIM: import a PEM private key under a selector; an unreadable key shows the server's error | `ImportDkimKeyDialog.ts` | `view/ImportDkimKeyDialog.mjs` | "DKIM …" | ✓ |
| 15 | DKIM: delete a key (asked), the others stay | `DnsSettingsPanel.ts` | `deleteKey()` | "DKIM …" | ✓ |
| 16 | DKIM: copy the TXT record to the clipboard | `DnsSettingsPanel.ts` | `copyDns()` | — | ✗ |
| 17 | Mailboxes card: add a mailbox, the domain's expunge period as default | `MailboxDialog.ts` | `view/MailboxDialog.mjs`, `DomainDetail#openMailboxDialog()` | "domain and mailbox dialogs" | ✓ |
| 18 | Mailbox dialog: passwords must match (and the minimum length), quota in MB (bytes on the server) | `MailboxDialog.ts` | `validatePassword()`, `toEntity()` | "the mailbox dialog …" | ✓ |
| 19 | Edit a mailbox (⋮ Edit): user name without the domain and read only, password optional | `MailboxDialog.ts` | `toForm()`, `onReady()` | "the mailbox dialog …" | ✓ |
| 20 | Mailboxes card: search, select several, delete (asked), "No items to display" | `DomainDetail.ts` | `view/DomainGridCard.mjs` | "the mailbox dialog …" | ✓ |
| 21 | Auto expunge field: off or days, one value `"<days>d"` / `"0"` | `AutoExpungeField.ts` | `form/AutoExpungeField.mjs` | "domain and mailbox dialogs"; unit | ✓ |
| 22 | Aliases card: add an alias, "@domain" after the address, mailboxes picked from "Add mailbox" and typed addresses | `AliasDialog.ts` | `view/AliasDialog.mjs` | "an alias …" | ✓ |
| 23 | Edit an alias (double click): the address without the domain, read only; Active | `AliasDialog.ts` | `view/AliasDialog.mjs` | "an alias …" | ✓ |
| 24 | "*" makes the catch all alias "@domain" | `AliasDialog.ts` | `view/AliasDialog.mjs` | "an alias …" | ✓ |
| 25 | ⋮ Delete of an alias row (asked) | `AliasTable.ts` | `view/DomainGridCard.mjs` | "an alias …" | ✓ |
| 26 | ⋮ Export: the domain's mailboxes as CSV (optionally with new passwords) | `MailboxExportDialog.ts` | `view/MailboxExportDialog.mjs` | "Export …": the link's CSV lists the mailbox; reset passwords not tested | ◐ |
| 27 | ⋮ Delete the domain (asked with its name), the list and address follow | `DomainDetail.ts` | `GO.detail.Panel` `deleteRecord()`, `view/Main.mjs` | "search, inactive …" | ✓ |
| 28 | System settings card "Mail domains": mail host, loaded and saved | `SystemSettings.ts` | `view/SystemSettingsPanel.mjs` | "System settings …" | ✓ |

Found on the way (2026-12-18): Export waited a minute for a core Alert and then only said "The export has started in
the background": `MailBox/export` without `background` answers with the file at once and makes no Alert (fixed: the
dialog shows the reply's file, as GOUI). The DNS check needs the module's composer packages (`composer install` in the
module folder).
