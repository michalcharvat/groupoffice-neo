# neo web client: code style and JSDoc

The neo client (`www/views/neo`) follows the JSDoc convention of neo.mjs itself
(`node_modules/neo.mjs/AGENTS.md` §pre_commit_gates, "Anchor & Echo";
`learn/agentos/AGENTS_ATLAS.md` 15.6). Reference files: `node_modules/neo.mjs/src/button/Base.mjs`,
`src/button/Split.mjs`.

**Scope:** every class and method you add or change. Don't rewrite untouched files just to add tags.

## Class

```js
/**
 * @summary One sentence: what the class is.
 *
 * Intent, usage example, extension points, events (free prose, as in src/form/Dialog.mjs).
 * @class GO.form.Dialog
 * @extends GO.Window
 */
class Dialog extends Window {
```

`@class` is the `className` from `static config`; `@extends` is the parent's `className`.

**Anchor & Echo:** name the domain terms in the class docblock (the anchor) and reuse the same
words in config and method docs (the echo), so a search for a term finds the whole feature.
Point to related symbols or examples with `@see`.

### Module class names: GO.<package>.<module>.* (2026-12-18)

A module in `go/modules/<package>/<module>` names every class `GO.<package>.<module>.*`: `GO.community.notes.view.Main`,
`GO.amd.tasks.view.Main`, `GO.sf.invoices.view.Main`. The package is the folder under `go/modules/` (community,
business, nuw, amd, sf, …). A legacy module in `www/modules/<module>` is package `legacy`, as the ModuleRegistry
calls it: `GO.legacy.email.view.Main`. Core classes (`www/views/neo/src`, `apps`: `GO.form.*`, `GO.grid.*`,
`GO.Window`) keep their names.
Why: `Neo.setupClass()` silently returns the class already defined under a className, so when amd/projects and
sf/projects both defined the same `GO.projects.view.*` classes, `#projects` opened whichever main view loaded first.

A class's theme sheet follows its className (neo's `getThemeNamespace()`: `GO.community.calendar.WeekView` →
`resources/scss/src/apps/go/community/calendar/WeekView.scss`; a `view` right after `GO` is dropped).

`www/views/neo/tests/moduleNamespaces.test.mjs` guards the rule: every className defined in a packaged module's
`views/neo` starts with `GO.<package>.<module>.` (`GO.legacy.<module>.` in `www/modules`), and no className is defined twice (core and modules; with
`NEO_E2E_MODULES` set, the amd/sf checkouts too).

`www/views/neo/buildScripts/renameModuleNamespaces.mjs` renames a branch that still has old names:

```sh
# preview, then rename: the GroupOffice checkout and, for amd/sf work, the module checkouts in one run
node www/views/neo/buildScripts/renameModuleNamespaces.mjs --dry-run . ../groupoffice26-neo-amd ../groupoffice26-neo-sf
node www/views/neo/buildScripts/renameModuleNamespaces.mjs . ../groupoffice26-neo-amd ../groupoffice26-neo-sf
```

- Package and module come from the module's `Module.php` namespace (`go\modules\<package>\<module>`); a module in
  `www/modules/<module>` (no such namespace) is package `legacy`.
- It maps the classes a module defines, not its folder name: amd/tasks' `GO.amdtasks.*` becomes `GO.amd.tasks.*`.
  Only exact class names are replaced (core has `GO.comments.*` and `GO.dev.*` classes of its own); a dynamic
  `className: 'GO.x.model.' + name` is a namespace and renames the names below it.
- It rewrites the `.mjs`, `.md` and `.scss` files of every root (specs, docs, sheet comments, neural-link lookups;
  not `CHANGELOG*.md`; a `Changelog*.mjs` source file is code and is rewritten), moves the theme sheets (and the partials of a folder whose sheets all move) and fixes their relative `@use` paths.
  Only files git tracks are read and changed (`git ls-files` of each root; a root outside git: all its files), so
  ignored test results, local plans and untracked work in progress stay as they are; uncommitted changes to tracked
  files are rewritten, so commit or set them aside first.
- Inside a module, a computed lookup `'GO.x.view.' + name` becomes `'GO.<package>.<module>.view.' + name` when
  every class of the module below it gets that namespace.
- Idempotent: a second run changes nothing. After the rename, a stale `GO.<module>.<rest>` of a renamed class (a
  branch merged later) is rewritten too (not an old namespace that differed from the folder, such as
  `GO.amdtasks`: run the script on such a branch before merging the renamed one). A name two modules define, or a
  module and core, is renamed inside each module and reported, not rewritten, elsewhere. It refuses (and changes
  nothing) when a new name is already defined or a sheet's new path already exists.
- Code that reads the module from a className must allow for the package (`moduleOfClass()` in
  `src/detail/Panel.mjs`).

## Configs

A new class documents `className` and `ntype` as `@protected` members (as `src/button/Split.mjs`).
Every other config you introduce gets a block; configs you only override (`cls`, `layout`, `items`) don't:

```js
/**
 * Legend above the checkboxes
 * @member {String} label_=''
 * @reactive
 */
label_: '',
```

- `{Type} name=default`, with the trailing `_` for reactive configs, plus `@reactive`.
  A config declared as a descriptor (`[isDescriptor]: true`) leaves out `=default`.
- `@protected` for configs that are internal to the class (`className`, `ntype`, references set in the constructor).
- A class field never takes the name of a config of the class or its parents (`module`, `labelText`, `title`, ...):
  since neo.mjs 14.1 `Neo.create()` throws "Invalid class field ... it shadows the config" (2026-12-10, the module
  Permissions dialog had a `module` field). `tests/classFieldsShadowNoConfig.test.mjs` checks every class.
- No `labelText: null` on a field built on neo's `form/field/Text` (text, number and Text-based combo fields): 14.1 throws in
  `beforeSetLabelText()`. Use `hideLabel: true`. `GO.form.Field` subclasses (Chips, SelectField, some combos) accept null.

## Methods

```js
/**
 * @summary Opens the entity in a new tab, or focuses the tab when it is open already.
 * @param {Number}  id
 * @param {Boolean} [focus=true]
 * @returns {Promise<Boolean>} false when the user may not read the entity
 * @protected
 */
```

- `@summary` on every method, `afterSet*` / `beforeSet*` hooks included (one line is enough);
  hooks take `@param value` / `@param oldValue`, and `beforeSet*` also `@returns`.
- `@param` / `@returns` with types; optional parameters in `[name=default]`.
- `@protected` for methods not meant to be called from outside the class.

### Async methods and destroy() (2026-11-30)

- neo's `destroy()` deletes the instance fields (`Map`s and `Set`s too). After every `await`, a
  `finally` block and a `do … while` condition included, check `me.isDestroyed` first, before
  reading a field: `while (!me.isDestroyed && me.staleIds.has(id))`, not the other order. Otherwise
  the caller's promise rejects with a `TypeError` (seen in `GO.tree.TreePanel` reloadNode(), expand(),
  loadMore()).
- neo swallows unhandled `Neo.isDestroyed` rejections on purpose (`Neo.mjs`: `unhandledrejection` in
  browsers, a `process.emit` wrapper in Node). Many components leave one (e.g. `Store.onConstructed()`
  when the owner is destroyed in the tick it was created), so it is no bug to chase. To see any other
  unhandled rejection in mocha, wrap `process.emit` inside the test, after neo loaded (example:
  `tests/tree.test.mjs` "a destroy during a pending load …").

## Comments

- Explain intent, an invariant or a boundary: *why*, not *what*.
- No ticket or card numbers, line numbers (`Foo.mjs:120`) or history ("was X before the fix") in source comments: those belong in the commit message or in `docs/`.
- Point to a symbol (`GO.Window#onEscape()`), not a file position.

## Modules compose, core styles (2026-12-06)

Modules don't style their own screens. A neo module looks like its classic GO counterpart by
composing core components: the detail grid (`s1`–`s12`, `pad`), PropertyList and cells, cards,
the empty state (`GO.component.EmptyState`, which every GO.detail.Panel shows with nothing selected,
with the module's icon from ModuleRegistry; `emptyIcon`/`emptyText` change it). A look core lacks
becomes a new core component in theme-go, not rules in the module's `style.css`. Owner: "we don't
style single screens but components, and the modules put them together like lego."
The list of these components, built and still to build, with the snippet a module writes instead of
its own CSS: `docs/neo-core-components.md`, "Module style audits".

## Port by component, not by page (2026-12-07)

A module is ported component by component: list the classic (6.8 `views/extjs3`) and GOUI (26 `views/goui`)
components first, give every reusable one exactly one neo component with the matching name (grids, dialogs,
detail, settings panel, pickers), then assemble the pages from them; no page configures a component inline that
another page configures again. The reference is notes: `www/go/modules/community/notes/views/neo/PORTING.md`
(the 6.8 → 26 → neo component map). The rule below is one consequence of it.

A module's main view is `view/Main.mjs`, class `GO.<package>.<module>.view.Main` (2026-12-15, package since
2026-12-18), the same name in every stack: classic `MainPanel.js` → GOUI `Main.ts` → neo `Main.mjs`. The namespace
makes it unique; don't add the module name (`NotesMain`). Its theme file follows the className:
`resources/scss/src/apps/go/<package>/<module>/view/Main.scss`.
`stateName` / `stateId` keep their values (saved user state). Exception: summary's `StartPage`.

## A picker of a module entity is a module component (2026-12-07)

A picker of a module's own entity (its books, lists, categories) is a class in the module's
`views/neo/form/`, named `GO.<package>.<module>.form.<Name>` after the ExtJS / GOUI combo where there is one:
a subclass of core `GO.form.ComboBox` (or another core picker, e.g. `GO.form.Chips`) that sets the entity,
field name, label, sort, properties and the permission filter its entity needs. Dialogs, settings panels and
filters use it and override only what differs (`name`, `labelText`, `jmapFilter`); they don't configure the
entity inline again, and they don't feed a combo an array the caller loaded first (the combo queries and
pages, and shows a preset id through Entity/get). Other modules pick it the same way through the owning
module's component. No module CSS for it: the core picker carries the look.

```js
// notes/views/neo/form/NoteBookCombo.mjs
class NoteBookCombo extends ComboBox {
    static config = {
        className : 'GO.community.notes.form.NoteBookCombo',
        entity    : 'NoteBook',
        name      : 'noteBookId',
        labelText : t('Notebook'),
        labelPosition: 'inline',
        properties: ['id', 'name'],
        jmapFilter: {permissionLevel: LEVEL_CREATE},   // a note is created in a book with create permission
                                                       // (NoteDialog of an existing note: LEVEL_WRITE, a move needs it)
        jmapSort  : [{property: 'name', isAscending: true}]
    }
}
// NoteDialog:     {module: NoteBookCombo, required: true, width: 240}
// SettingsPanel:  {module: NoteBookCombo, name: 'notesSettings.defaultNoteBookId', labelText: t('Default note book')}
```

Core: `GO.groups.GroupCombo`, `GroupChips`, `GroupUserGrid` ("Core pickers: decisions" below). Core modules: notes `NoteBookCombo`, tasks `TasklistCombo`, addressbook `AddressBookCombo` and `OrganizationChips`,
bookmarks `CategoryCombo`, calendar `CalendarCombo`. Exception: the calendar's `WritableCalendarCombo` (event
dialog and event detail) lists `calendarData.writableCalendars`, with the event's own calendar added when the user
may not add to it: `Calendar/query` cannot leave out read-only webcal calendars (calendar `PORTING.md`, Decisions).

## ModulePanel owns phone navigation (2026-12-20)

The phone's way back from a record to the list lives in `GO.modules.ModulePanel`, once. A module does not copy it:

- Override the ModulePanel hooks (`onUnknownRoute()`, `showRecord()`, `showInDetail()`, `fetchIntoDetail()`) for the
  module's part only, and call `super` when the core method does work (the docs of each say which). `route()` is not
  overridden; it leaves the record for the module root itself (`leaveRecordRoute()`), so an `onUnknownRoute()` needs no
  `activatePanel('center')` or `pendingRecordId = null`.
- A `pathRoutes` handler whose path shows no record calls `this.leaveRecordRoute()`.
- The back button of an east GO.detail.Panel comes from ModulePanel (`addDetailBackButtons()`, on the first mount, and
  only while the module has none anywhere in the east): no `toolbar.insert(0, this.showCenterButton())` and no own
  `backButton()`. Keep your own only for an east panel that is no GO.detail.Panel or a detail created after the
  first mount. Its handler `showCenter()` also puts the
  module root in the address, so no own `replaceRoute()` next to it.

Why: the same fix was made by hand in dozens of modules (2026-12-19: 61 `onUnknownRoute()` overrides, one calling
`super`; 38 hand-inserted back buttons). See `docs/neo-core-components.md` "Routing".

## Check

`npm run lint-summary` in `www/views/neo` (`buildScripts/lintSummary.mjs`) lists the classes and
methods of the changed and untracked `views/neo` sources (core and modules) whose docblock has no `@summary`:
a method counts as changed when its docblock, signature or body has an added line, a class only
when its docblock or `class` line does. Base: the merge base with `neo-ui`, or a ref as argument
(`npm run lint-summary -- HEAD~1`). It exits with 1 when it finds one.

Before calling a UI change done, look at it in light **and** dark mode (My account → Look & feel,
or `body.dark`), and run `npm run audit-dark` (README, "Dark mode"): colours come from GO tokens,
not literals.

## Field options: selectOnFocus, allowNew, minChars as in classic

Every neo field carries these three options of its classic counterpart; a port sets them per field or per combo class,
where classic set them.

Reference (owner decision 2026-12-15): amd and sf modules follow their classic `views/extjs3` (26 = 6.8 there).
Core and its modules follow 26; where 26 changed a value from 6.8, 26 wins.

### The options

| Option | Classic | neo core | Port |
|---|---|---|---|
| `selectOnFocus` | `Ext.form.TextField` default false; entering the field selects its text, also read-only | every text field (`src/form/textSelectOnFocus.mjs`), default false; read-only and disabled fields select nothing; a `SelectField` has no text input to select, `AutocompleteField` and the chips fields (`ChipsField`) have no option | `selectOnFocus: true` where classic had it, on the class when the classic class had it |
| `allowNew` | `go.form.ComboBox` default undefined: "Create new: <typed>" saves an entity with the typed text, with `createDialog` it opens that dialog | `ComboBox` `allowNew` (true or the extra values), entity combos only; `Chips` `createNew(text)` | `allowNew` on the combo, `createNew` on chips; core `ContactCombo` has it on (classic default) and drops it with `createDialog: null` |
| `minChars` | `go.form.ComboBox` / `GO.form.ComboBox` 3 for remote combos, 0 for `mode: 'local'` | `ComboBox` `minChars`, default 0 | the classic number where classic set one explicitly |

A classic `false` / `null` / `0` is the neo default and needs nothing, except `allowNew: false` on a classic
`ContactCombo` (its default is on): the neo field passes `createDialog: null`. A neo combo class that turns an option on
(`AddressBookCombo`: `selectOnFocus: true`) needs the classic `false` written out.

### Checker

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

## Module CSS: what a module sheet may keep

Modules compose core components and don't style their own screens ("Modules compose, core styles").

### The allowlist and its check

`www/views/neo/module-css-allowlist.json` decides which rules a module's `views/neo/*.css` may keep:

- `keep`: `{"<package>/<module>/views/neo/<file>.css": {"<selector>": "<reason>"}}`, rule by rule, or `{"*": "<reason>"}`
  for a sheet the owner accepted whole.
  A selector is written as in the sheet, comments removed, whitespace collapsed; a rule in `@media` / `@container` /
  `@supports` is `"<prelude> | <selector>"`, `@keyframes x` its prelude.
- `pending`: `{"<sheet>": {"max": N, "reason": "…"}}`: a sheet with an open sweep card holds at most N rules that are not
  kept. A sweep lowers `max` (or removes the entry); it is never raised.

`www/views/neo/buildScripts/auditModuleCss.mjs` checks the sheets (`tests/auditModuleCss.test.mjs` runs it on this
repository's sheets, stale keeps fail too):

```sh
# from www/views/neo: check this repository's module sheets
node buildScripts/auditModuleCss.mjs
# check the checkout of another package against the same allowlist
node buildScripts/auditModuleCss.mjs <package>=/path/to/<package checkout>
```

A sweep of another package edits the allowlist here (neo-ui) in the same round: a KEEP it adds needs the owner's
acceptance, a swept sheet lowers its `max`.

## Core pickers: decisions

- **Group pickers.** Every single-group picker is `GO.groups.GroupCombo` (it already was). The multi-group pickers
  configured inline (UserDefaultsWindow, filter type `group`) became `GO.groups.GroupChips`; ExtJS had no class for
  it (each screen configured `go.form.Chips` / `go.form.multiselect.Field` on the Group store), the name follows
  the combo, like `OrganizationChips` in addressbook. The callers keep their own filters: the default groups
  without personal groups and Everyone, the filter variable every group.
- **User chips.** The multi-user pickers configured inline (filter type `user`) get
  `GO.users.UserChips`, the chips counterpart of `go.users.UserCombo`: Principal with `entity: 'User'` (enabled
  users, Principal's default), by name, the user name as detail. Its value is the user ids as numbers; the filter
  variable keeps the principal id strings (`pickerRecordToValue: null`) so saved filter values don't change type.
- **Group members.** `GO.groups.GroupUserGrid` (ExtJS `GroupUserGrid`) replaces the two inline Principal check
  lists of GroupDialog and GroupMemberWindow. GroupMemberWindow lists members only (`{groupId}`), GroupDialog
  every user with the members first (`groupMember`), as before.
- **Address book of new users.** UserDefaultsWindow now uses the addressbook module's `AddressBookCombo` (6.8:
  `addressbookcombo`). It lists the books the admin may write in, like 6.8; the inline neo combo listed every
  book. Deliberate change back to the classic behaviour.
- **Group check lists that stay apart.** `GO.users.UserGroupGrid` (a user's groups, with the first members of
  each) and the group filter of `GO.view.RecipientPicker` (names only, filters the users tab) look and act
  differently; they share `GO.form.multiselect.Field`, not a class.
- **Custom field type Contact uses addressbook `ContactCombo`** (`customfields/types.mjs`), as 6.8 used
  `contactcombo`, with the 6.8 options: `permissionLevel` read (the inline combo also listed every readable
  contact, no write filter), the field's `isOrganization` (unset: persons and organizations) and `addressBookId`,
  no "+" when `allowNew` is off. New against the inline combo: the list shows avatar, e-mail and organizations,
  the sort follows "sort names by", Contact/get reads `addressBookId` (the inline combo's `['id', 'name']` failed
  on it). MultiContact is `GO.form.Chips` over Contact in neo as in 6.8 (`xtype: "chips"`), no combo involved.
- **Core imports addressbook's `AddressBookCombo` statically** (UserDefaultsWindow). Addressbook is a community
  module in the core repository, so the file is always there; whether the field shows still depends on the
  `go:community:addressbook` capability.
