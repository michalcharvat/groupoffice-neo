# neo fields: selectOnFocus, allowNew, minChars as in classic

Every neo field carries the `selectOnFocus`, `allowNew` and `minChars` of its classic counterpart, apart from the
items under "Open for the owner". Core neo has all three; a port sets them per field or per combo class, where
classic set them.

Reference (owner decision 2026-12-15): amd and sf modules follow their classic `views/extjs3` (26 = 6.8 there).
Core and its modules follow 26; where 26 changed a value from 6.8, 26 wins (list below).

## The options

| Option | Classic | neo core | Port |
|---|---|---|---|
| `selectOnFocus` | `Ext.form.TextField` default false; entering the field selects its text, also read-only | every text field (`src/form/textSelectOnFocus.mjs`), default false; read-only and disabled fields select nothing; a `SelectField` has no text input to select, `AutocompleteField` and the chips fields (`ChipsField`) have no option | `selectOnFocus: true` where classic had it, on the class when the classic class had it |
| `allowNew` | `go.form.ComboBox` default undefined: "Create new: <typed>" saves an entity with the typed text, with `createDialog` it opens that dialog | `ComboBox` `allowNew` (true or the extra values), entity combos only; `Chips` `createNew(text)` | `allowNew` on the combo, `createNew` on chips; core `ContactCombo` has it on (classic default) and drops it with `createDialog: null` |
| `minChars` | `go.form.ComboBox` / `GO.form.ComboBox` 3 for remote combos, 0 for `mode: 'local'` | `ComboBox` `minChars`, default 0 | the classic number where classic set one explicitly |

A classic `false` / `null` / `0` is the neo default and needs nothing, except `allowNew: false` on a classic
`ContactCombo` (its default is on): the neo field passes `createDialog: null`.

## Checker

`scripts/neo-field-options-check.py` lists every classic site with a non-default value (and every `allowNew: false`)
and finds the neo counterpart: a classic class by its neo class (className or file name, then the PORTING.md map
row), a classic field by `name` / `hiddenName` (neo `name` or `reference`), `fieldLabel` (`labelText`) or
`emptyText` (`placeholderText`), in the neo file named like the classic one first.

    python3 scripts/neo-field-options-check.py                  # core modules
    python3 scripts/neo-field-options-check.py --framework      # the core client (map: docs/neo-core-map.md)
    python3 scripts/neo-field-options-check.py --pkg amd        # or sf; NEO_AMD / NEO_SF pick another checkout
    python3 scripts/neo-field-options-check.py --core68         # core sites whose value 26 changed from 6.8
    python3 scripts/neo-field-options-check.py --all ...        # also the ok sites

Status per site: `ok`; `MISSING` (counterpart found without the option, with the neo places); `ON` (classic turned
`allowNew` off, neo offers it); `UNMATCHED` (no counterpart found); `n/a` (the map row says not needed / none / dead,
a classic Chips' inner combo, `editable: false`, a neo `SelectField` for `selectOnFocus`); `checked` (in `scripts/neo-field-options-checked.txt`, with the
reason: a neo helper the checker cannot read, a different component, a decision). A new port runs it for its module
and either sets the option or adds a checked line with the reason. Options are compared by value where it is a
number (`minChars`), and a field's own `false` / `null` overrides its class.

State 2026-12-15: core 41, core client 64, amd 148, sf 66 classic sites, none open.

## Open for the owner

- **minChars of every remote combo.** Classic `go.form.ComboBox` (and `GO.form.ComboBox`) query only from the third
  typed character unless a combo sets `minChars` or is local; neo `ComboBox` queries from the first. The card kept
  the neo default 0; the explicit classic values are ported. A neo default of 3 for entity combos would match classic
  everywhere (checked lines `core/form/ComboBox.js`, `core/form/Combo.js`).
- **Read-only fields that select their text.** Classic selected the text of a read-only field with `selectOnFocus`
  (copy a value): the sftpclient public key, the smartemailing webhook URL, the app password secret. Core
  `textSelectOnFocus` skips read-only fields, so these do not select (checked lines).
- **selectOnFocus on `AutocompleteField` and chips.** amd/invoices `TaxRateCombo` and sf/invoices `NaceField` are core
  `AutocompleteField`s, amd/portcall `OverviewSettingsPersonalDetailChips` a core `OptionsChips`; neither has
  `selectOnFocus` (checked lines). A core option would close the gap.

## Core: 26 differs from 6.8

From `--core68` (2026-12-15); 26 wins, so neo follows the right-hand side.

- addressbook `ContactCombo.js`: 26 added `selectOnFocus: true` on `OrganizationCombo` (the organizations chips input).
- addressbook `ContactDialog.js`, `SettingsProfilePanel.js`: 6.8 gave the organizations chips an `allowNew` object,
  26 gives them an `OrganizationCombo` (which inherits ContactCombo's default `allowNew`); neo `OrganizationChips`
  creates a typed organization (`textInputToValue` with `findOrCreateOrganization()`: in the contact's address book
  in the contact dialog, in the user address book `userAddressBookId` in the profile, as classic `newAddressBookId`).
- calendar: 6.8's ExtJS calendar had `selectOnFocus` in `AttendanceWindow`, `CalendarDialog`, `EventDialog`,
  `SelectCalendar`, `SelectCalendarDialog`, `Settings`; 26 is GOUI (no `selectOnFocus`), only the CalendarEvent
  saved-filter combo in `Index.ts` keeps it (neo has no CalendarEvent filters).
- notes `NoteBookCombo.js`: 6.8 `selectOnFocus: false`, 26 drops the line (same default).
- tasks `ProjectCombo.js`: 26 adds `selectOnFocus: false` (default); `TaskListGroupingCombo.js`: 26 sets `allowNew`
  to `{role}` in `initComponent` (neo: `allowNew: true`, the server's default role is list, the only neo caller).
