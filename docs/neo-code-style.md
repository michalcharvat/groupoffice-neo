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

Core: `GO.groups.GroupCombo`, `GroupChips`, `GroupUserGrid` (`docs/neo-core-porting.md`). Core modules: notes `NoteBookCombo`, tasks `TasklistCombo`, addressbook `AddressBookCombo` and `OrganizationChips`,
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
