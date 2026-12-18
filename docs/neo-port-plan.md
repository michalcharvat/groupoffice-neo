# neo: by-component conversion plan (all modules)

Owner decision 2026-12-07: modules are ported to neo **by component, not by page**. The rule is in
`docs/neo-code-style.md` ("Port by component, not by page"); the reference module is notes
(`www/go/modules/community/notes/views/neo/PORTING.md`); the skill is `go:neo-port`.

## What one module card does

1. `views/neo/PORTING.md`: the 6.8 `views/extjs3` → 26 `views/goui` → neo component map, plus a Decisions section.
2. One neo component per reusable source component, same name, in `form/`, `view/`, `model/`. Pages only assemble them.
3. Behaviour stays as in the classic client. No new features in a port card.
4. A missing core piece becomes a core card; the module keeps a `shortcut:` comment until it lands.
5. Tests, e2e, browser walk light + dark as admin and as neotest, Codex review over the diff.

Order: a module whose component another module needs goes first. At most 5 cards run in parallel (coordinator cap).

## Waves and state

| Wave | Repository / branch | Modules | State |
|---|---|---|---|
| 0 | core (neo-ui) | notes (reference), tasks, addressbook, bookmarks, oauth2client | done before 2026-12-07 |
| 1 | core (neo-ui) | calendar, email, files, maildomains, sieve + smime, summary + site | done 2026-12-07 (Sieve dialogs not walked, see below) |
| 1 | core (neo-ui) | settings/auth batch: apikeys, otp, imapauthenticator, ldapauthenticator, oidc, pwned, history, comments | done 2026-12-07 |
| 1 | core (neo-ui) | integration batch: davclient, dokuwiki, jitsimeet, wopi, syncfusion, pdfeditor, serverclient, multi_instance, emailfavorites, dev, customcss, reminders, sync, zpushadmin | done 2026-12-07 |
| 1 | core (neo-ui) | core screens: users, groups, system settings, custom fields (`docs/neo-core-porting.md`) | done 2026-12-07 |
| 2 | sf (branch neo) | all sf neo modules (epo, instances, drivelog, sqlmanager, recruitment, jobqueue, chat, tours, webrtc, smartemailing, czechdatabox, wakatime, sftp, sftpclient, asterisk, bakalari, pohoda, mcp, wireguard, ntfy, openvpn, workspaces, dmarcreport, aiemail, mailqueue, small modules) | done 2026-12-07 (c90909869) |
| 3 | amd (branch neo) | entity pickers (suppliers, tanks, fleet, flags, formbuilder, equipment, pms, crew `form/` combos) | done 2026-12-07 (f6b2ba421) |
| 3 | amd (branch neo) | by-component cards merged by 2026-12-11: amdmaps, buoys, catalog, chartering, crew, emspilot, esbjobs, ihm, invoices, maps, news, pms, printers, projects, stabilityvalidator, submarinecable, sync, tasks, vessels, voip, windfarms, yards | done |
| 3 | amd (branch neo) | no by-component merge yet: amd, certificates, diary, dms, equipment, fleet, flags, formbuilder, iot, links, portcall, ports, resthours, suppliers, tanks, templates, winmail (some got their pickers in the entity pickers card) | open; by use: dms, fleet, certificates, portcall, tanks first |

Every amd neo module has a `PORTING.md`; it lists what is left in that module. `fields.mjs` factories remain in
chartering and vessels.

## Open gaps found by the waves

Missing or wrong core components (candidate core cards), plus module bugs and test limits the waves ran into.

- Addressbook: no neo `GroupCombo` for AddressBookGroup (smartemailing); customfield type Contact has no inline combo.
- Email: no multi-account chips picker (dmarcreport uses `OptionsChips` over email/account/store);
  `GO.legacy.email.form.FolderCombo` cannot replace its folders after construction (pohoda keeps a SelectField).
- Files: no file/folder picker for other modules (customcss "Select file"); not ported: thumbnails, compress,
  templates, SelectFile/SelectFolder fields, File custom field, portlets.
- Comments: edit/delete, a reusable comment editor, Comment link detail.
- Forms: user chips picker; `GO.form.Chips` dropdown jumps to the viewport top when it fits neither below nor above;
  `GO.form.LanguageCombo` submits null for a stored code it does not list; core e2e sfPortGaps2 AutocompleteField
  keyboard test fails on base.
- maildomains `SystemSettingsPanel` duplicates `GO.systemsettings.Panel`.
- zpushadmin detail has no Print; jitsimeet adds blank lines to an empty event description.
- tours `ModuleNavGrid` does not restore checks after a reload (pre-existing).
- mcp: the disabled Delete kebab item could use core `showMore: false` (owner decision).
- Calendar: revisit the `calendarData` exception; upstream bug: ResourceGroup/set without `defaultOwnerId`.
- Sieve dialogs were not walked (no ManageSieve in greenmail).
