# DAV client: component map 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module is new in 26 and has only a
GOUI client (`views/goui/script`); 6.8 has no davclient.

| 26 GOUI (`views/goui/script`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Index.ts` (`modules.register`, `addAccountSettingsPanel` with the calendar capability) | `Index.mjs` (`ModuleRegistry.register`, `userSettings` only with `go:community:calendar`) | |
| `SystemSettings.ts` (the account list, inline "keep the calendars?" window) | `view/AccountsPanel.mjs` `GO.community.davclient.view.AccountsPanel` (core `GO.systemsettings.EntityListPanel` over DavAccount); its delete question `GO.community.davclient.view.KeepDataDialog` in the same file | My account → DAV Accounts |
| `AccountWindow.ts` (`FormWindow`) | `view/AccountDialog.mjs` `GO.community.davclient.view.AccountDialog` (core `GO.form.Dialog`) | AccountsPanel |

## Decisions

- **Names.** GOUI's `SystemSettings` is a My account card, not a System settings one: neo names it
  `AccountsPanel`. GOUI `FormWindow`s are `Dialog`s in neo (`AccountWindow` → `AccountDialog`), as in every module.
- **KeepDataDialog stays in AccountsPanel.mjs**: only the delete of AccountsPanel asks it (GOUI: an inline window).
- No pickers: the refresh interval is a local list (`GO.form.LocalCombo`), the collections a table of the account.
- **Collections are no form field.** GOUI's `mapfield` becomes a `GO.list.ActionTable`: "Remove from sync" takes the
  row out of the table and Save sends the map without it (`beforesave`); the dialog counts it as a change before
  closing (`isModified()`). "Sync now" reloads the account, as in GOUI, so a removal not saved yet comes back.
- **Busy while syncing.** GOUI masks the list (account sync) or the collection's icon (collection sync); neo masks
  the panel or the dialog (`isLoading`) and ignores another sync meanwhile. Delete on a focused account row deletes
  it (GOUI table `delete`; core `EntityListPanel` `deleteKey`).
