# Mail domains: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). In 6.8 the module was the legacy
`www/modules/postfixadmin` (ExtJS 3, `GO.postfixadmin.*`); 26 replaced it with this module and its GOUI client
(`views/goui/script`) and keeps only postfixadmin's backend. The neo port follows GOUI; differences to GOUI:
`README.md`.

| 6.8 ExtJS (`modules/postfixadmin`) | 26 GOUI (`views/goui/script`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|---|
| `PostfixadminModule.php`, `scripts.txt` | `Index.ts` | `Index.mjs` (`ModuleRegistry.register`: main view, route `#maildomains/<id>`, System settings card) | |
| `MainPanel.js` | `MainPanel.ts` | `view/Main.mjs` `GO.community.maildomains.view.Main` (`GO.modules.ModulePanel`) | route `#maildomains` |
| `DomainsGrid.js` | `DomainTable.ts` | `view/DomainTable.mjs` `GO.community.maildomains.view.DomainTable` (`GO.grid.GridPanel`) | Main center |
| — (domain dialog tabs) | `DomainDetail.ts` | `view/DomainDetail.mjs` `GO.community.maildomains.view.DomainDetail` (`GO.detail.Panel`, no links as GOUI; domain `PropertyList`, DNS `Card` with a Check DNS tool) | Main east |
| `MailboxesGrid.js` | `MailboxTable.ts` | `view/MailboxTable.mjs` `GO.community.maildomains.view.MailboxTable` (`GO.grid.GridPanel`) | DomainDetail (in a DomainGridCard) |
| `AliasesGrid.js` | `AliasTable.ts` | `view/AliasTable.mjs` `GO.community.maildomains.view.AliasTable` (`GO.grid.GridPanel`) | DomainDetail (in a DomainGridCard) |
| — | `DomainDetail.ts` `createMailboxesTab()` / `createAliasTab()` | `view/DomainGridCard.mjs` (title, search, add, ⋮ menu, multi delete around a table) | DomainDetail |
| `DomainDialog.js` | `DomainDialog.ts` | `view/DomainDialog.mjs` | Main, DomainDetail |
| `MailboxDialog.js` | `MailboxDialog.ts` | `view/MailboxDialog.mjs` | DomainDetail |
| `AliasDialog.js` | `AliasDialog.ts` | `view/AliasDialog.mjs` | DomainDetail |
| — | `AutoExpungeField.ts` (`autoExpungeField()`) | `form/AutoExpungeField.mjs` `GO.community.maildomains.form.AutoExpungeField` (`GO.form.FormContainer`, value `"<days>d"` / `"0"`) | DomainDialog, MailboxDialog |
| — | `DnsSettingsPanel.ts` | `view/DnsSettingsPanel.mjs`, `view/dkim.mjs` | DomainDetail |
| — | `ImportDkimKeyDialog.ts` | `view/ImportDkimKeyDialog.mjs` | DnsSettingsPanel |
| `DomainExportDialog.js` | `MailboxExportDialog.ts` | `view/MailboxExportDialog.mjs` | DomainDetail ⋮ Export |
| — | `SystemSettings.ts` | `view/SystemSettingsPanel.mjs` `GO.community.maildomains.view.SystemSettingsPanel` (a core `GO.systemsettings.Panel`: module load, read-only keys, changed settings only) | System settings → Mail domains |
| store `fields` per grid | `MailDomain.ts` (interfaces, `mailDomainStatus()`) | `model/MailDomain.mjs`, `model/MailBox.mjs`, `model/MailAlias.mjs`; status in `view/util.mjs` | the tables |

No picker of a mail domain entity exists in 6.8 or GOUI, and no other module picks one: neo has none either.

## Decisions

- **Tables are GOUI's names.** `MailboxTable`, `AliasTable` and `DomainTable` keep the GOUI class names (6.8 called
  them `*Grid`); each owns its store, columns, state id and the principal names of its owner / created by /
  modified by columns (`renderPrincipalNames()` in `util.mjs`). GO.grid.GridPanel reads `store` and `multiSelect`
  from the instance config, so the tables pass them in `construct()`.
- **The ⋮ column is the table's, the menu the host's.** GOUI's tables open their own dialogs from the row menu; in
  neo the DomainGridCard opens the menu and DomainDetail the dialog, which needs the domain (name, default quota,
  expunge period) the table does not know. Unchanged from the earlier neo port.
- **AutoExpungeField is one form value.** It replaces the switch and days fields both dialogs built and converted
  themselves; an update sends the period only when it changed. Deliberate change: the days behind a switched off
  period no longer count as a change (off → on → other days → off was "modified" before and sent the same `"0"`
  again; now Cancel closes without asking and Save sends nothing for it). The state ids
  (`maildomains-mailboxes`, `maildomains-aliases`, `maildomains-table`) stay those of the earlier neo port, so
  saved column states are kept.
