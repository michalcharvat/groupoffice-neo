# Synchronization (sync): component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). The module has no
GOUI client in 26: the 26 column is the classic module root (`Settings.js`; 6.8's version also had the legacy
calendar and tasks panels, which 26 only shows with those legacy modules, gone in 26).

| 6.8 / 26 ExtJS (module root) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `SyncModule.php` + `scripts.txt`, `Settings.js` `go.Modules.register` (`userSettingsPanels`) | `Index.mjs` (`ModuleRegistry.register`, `userSettings`) | |
| core `go.User.checkForNewDevices()` (ActiveSync 2FA: confirm a new device after login) | `Index.mjs` `onMainView` `checkForNewDevices()` | after login |
| `Settings.js` `GO.sync.SettingsPanel` | `view/SettingsPanel.mjs` `GO.legacy.sync.view.SettingsPanel` | My account → Synchronization |
| `Settings.js` e-mail account combo `GO.email.SelectAccount` | the e-mail module's `GO.legacy.email.form.SelectAccount` (`modules/email/views/neo/form/SelectAccount.mjs`) | SettingsPanel |
| `Settings.js` note book and address book pickers (`go.form.multiselect.Field` with a "Default" `GO.grid.RadioColumn`, one per entity) | `view/SyncBooksField.mjs` `GO.legacy.sync.view.SyncBooksField` (core `GO.form.multiselect.Field` with a default star), configured per entity | SettingsPanel (note books, address books) |

## Decisions

- **One SyncBooksField for every book list**: ExtJS built the same multiselect + RadioColumn panel per entity;
  neo has one component, `entity` and `idField` say which books (`UserNoteBook` / `UserAddressBook` values).
- **Not the owning modules' pickers**: notes' `NoteBookGrid` and addressbook's `AddressBookCombo` pick one book or
  filter a view; the sync value is a list with a default per user, which only this module stores.
- Not ported, as in 26: the legacy calendar and tasks panels (`GO.base.model.multiselect.panel`; GO 26 has no legacy
  calendar / tasks modules) and 6.8's community tasks task-list picker (commented out in 26 `Settings.js`).
