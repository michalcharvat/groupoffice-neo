# Mail domains, neo.mjs UI

Port of the GOUI client (`../goui/script`). Registered in `Index.mjs` (main view, global
search route `#maildomains/<id>`, System settings card).

Component map (6.8 → GOUI → neo) and the porting decisions: `PORTING.md`.

| File | GOUI |
|---|---|
| `view/Main.mjs` | `MainPanel`: list (show inactive, PTR status, search, add) \| detail. The list is the center panel, the detail the east panel, west stays hidden |
| `view/DomainTable.mjs`, `MailboxTable.mjs`, `AliasTable.mjs` | same names |
| `view/DomainDetail.mjs` | `DomainDetail`: header card, DNS card, mailboxes and aliases (`DomainGridCard` around a table), edit, export, delete |
| `view/DnsSettingsPanel.mjs`, `view/dkim.mjs` | `DnsSettingsPanel`: SPF/DMARC/MX with status and message, DKIM keys (enable, delete, add, copy TXT) |
| `view/DomainDialog.mjs`, `MailboxDialog.mjs`, `AliasDialog.mjs` | same names; quotas are MB in the form, bytes on the server |
| `form/AutoExpungeField.mjs` | `autoExpungeField()` |
| `view/ImportDkimKeyDialog.mjs`, `MailboxExportDialog.mjs` | same names |
| `view/SystemSettingsPanel.mjs` | `SystemSettings` (mail host), card interface of the System settings dialog |
| `view/util.mjs` | status icons, renderers, audit and ⋮ columns, principal names, module settings |
| styles | `views/neo/resources/scss/src/apps/go/community/maildomains/view/Main.scss` (theme-go) |

## Differences to GOUI

- DKIM selector of an existing key is read only (GOUI: renaming creates a new key anyway).
- Alias recipients: chips plus an "Add mailbox" combo (GOUI: autocomplete in the chips field).
- Export: all mailboxes of the domain (GOUI: the loaded rows). `MailBox/export` without `background` answers with
  the file (`blob`); the dialog shows it as a download link (GOUI downloads it at once).
- The detail and the list reload after their own changes (push may not run).

## Notes

- Needs the module's composer packages (`composer install` in the module folder,
  `vendor/` is gitignored) for the DNS check (`mlocati/spf-lib`).
- `MailDomain/checkPtr` and the DNS check fail on a dev box without a configured mail host
  (System settings → Mail domains); the UI shows the server's error.
