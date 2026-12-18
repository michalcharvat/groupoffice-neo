# Sieve: component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). Sieve is a legacy
module: its classic client is the ExtJS in the module root (`*.js`, loaded by `scripts.txt`), the same files in 6.8
and 26; it has no GOUI client. All of it lives in the e-mail account dialog (`emailAccountDialogCards`,
`docs/neo-email-module.md`).

| 6.8 / 26 ExtJS | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Overrides.js` (`GO.email.AccountDialog` override: Filters and Out of office tabs) | `Index.mjs` (`ModuleRegistry.register`, `emailAccountDialogCards` for the two tabs) | e-mail AccountDialog |
| e-mail `AccountDialog.js` `advancedItems` (`sieve_port`, `sieve_usetls`, when sieve is available; defaults `GO.sieve.sievePort` / `sieveTls`, `scripts.inc.php`) | `Index.mjs` `emailAccountDialogCards` `sieveServer` (`target: 'server'`: the two fields in the Server card's Advanced part; a new account gets the config defaults from the e-mail Account default attributes) | e-mail AccountDialog |
| `Stores.js` | `sieveApi.mjs` (sieve/sieve/* routes), `util.mjs` (field, operator and action option lists, rule texts) | every view |
| `SieveGrid.js` | `view/SieveRulesPanel.mjs` `GO.legacy.sieve.SieveRulesPanel` | card "Filters" |
| `SieveDialog.js` | `view/RuleDialog.mjs` `GO.legacy.sieve.RuleDialog` | SieveRulesPanel |
| `CriteriumGrid.js`, `ActionGrid.js` | `view/RulePartsPanel.mjs` `GO.legacy.sieve.RulePartsPanel` | RuleDialog (criteria, actions) |
| `CriteriumCreatorDialog.js` | `view/CriteriumDialog.mjs` `GO.legacy.sieve.CriteriumDialog` | RuleDialog criteria |
| `ActionCreatorDialog.js` | `view/ActionDialog.mjs` `GO.legacy.sieve.ActionDialog` (folder: e-mail `FolderCombo`) | RuleDialog actions |
| `OutOfOfficePanel.js` | `view/OutOfOfficePanel.mjs` `GO.legacy.sieve.OutOfOfficePanel`, `view/outOfOffice.mjs` (load, save params) | card "Out of office" |
| `ConditionPanel.js` | — | not needed: no caller in 6.8 or 26 (dead code; CriteriumCreatorDialog replaced it) |
| `VacationDialog.js` | — | not needed: "THIS DIALOG IS NOT (YET) IN USE"; the out of office card covers vacation |

## Decisions

- **Folders through the e-mail module.** The "move / copy to folder" action picks with e-mail `FolderCombo`
  (`GO.legacy.email.form.FolderCombo`, also used by the e-mail FilterDialog and MoveOldMailDialog) and loads the names with
  e-mail `accountApi.folderNames()`; ExtJS used `GO.email.subscribedFoldersStore`. The dialog helpers `field()` and
  `centered()` come from e-mail `RecordDialog.mjs`, which the sieve copy duplicated. No visible change: the combo
  still adds INBOX and keeps a saved folder that is gone or not subscribed.
- **One RulePartsPanel for both grids.** CriteriumGrid and ActionGrid are the same list (add, edit, delete, move);
  RuleDialog, their only host, configures it once for the criteria and once for the actions.
- **Class names.** The neo classes keep their names from the first port (`GO.legacy.sieve.SieveRulesPanel`,
  `GO.legacy.sieve.RuleDialog`, `GO.legacy.sieve.ActionDialog`, `GO.legacy.sieve.CriteriumDialog`), as the e-mail module did; a theme file
  (`resources/scss/src/apps/go/legacy/sieve/`) is named after its class.
