# neo: detail layout editor v2 - field catalogue, add/remove fields, drag and drop, columns

Design, 2026-12-20. Status: proposed; open questions for the owner in section 11.
Follows v1 (board card `20261212-024910-neo-customizable-detail-panel-layout-car`, done).

## 1. Goal

An admin or module manager arranges the fields of a detail view for everyone: remove a field, add it back or add a
field the default layout does not show (each custom field too), drag fields within and between cards, drag cards,
and add or remove columns of a card. The editor shows the same layout as the detail. A detail that declares nothing
keeps working as in v1.

## 2. Owner decisions (quoted)

2026-12-20, after the v1 review:

> "Nepotřebuji přímo v detailu jen se to nabízelo. Dialog jak jsi ho navrhl je ok ale když už máme hide tak musíme
> mít k show a proto jsem říkal že budeme mít pole která půjdou zase vložit. Mazáním bych je odebíral a přidáním je
> zobrazil. Layout bychom mohli mít ten na detailu (proto jsem navrhoval detail). Nicméně pokud to samé bude v
> dialogu tam ok. Ale teoreticky by to mohl být jen jeden nový panel na detailu který by šel otevřít v novém okně.
> Reorder se bude hodit DnD polí na místo. Teoreticky bychom mohli měnit i layout počtu sloupců - přidat odebrat
> sloupec"

English: "I don't need it directly in the detail, it just suggested itself. The dialog as you designed it is fine,
but since we have hide we must also have show, which is why I said there will be fields that can be inserted again.
Deleting would remove them and adding would show them. The layout could be the one on the detail (that's why I
suggested the detail). But if the same is in the dialog, that's fine. In theory it could be just one new panel on
the detail that could be opened in a new window. Reorder: drag and drop of fields into place will be useful. In
theory we could also change the number of columns - add or remove a column."

> "Na telefonu to nepůjde. To zobrazení je malé."

English: "It won't work on the phone. The view is small."

> "Layout na telefonu neplatí pokud se nevleze proto máme flex layout který bude na telefonu pod sebou a na
> desktopu jak je navržen. Na telefonu by se drželo pořadí sloupců"

English: "The layout doesn't apply on the phone if it doesn't fit; that's why we have a flex layout that is stacked
on the phone and as designed on the desktop. On the phone the order of the columns would be kept."

What follows from them:

- No in-place edit mode of the detail. The editor is the v1 dialog (`GO.detail.LayoutWindow`), grown into a
  WYSIWYG editor that can move into its own browser window (section 4.1).
- Removing a field hides it; a catalogue offers every field that can be added (removed ones, fields the default
  does not show, each custom field).
- Drag and drop of fields within and between cards, and of cards.
- Add and remove columns of a card.
- The editor is desktop only: on a phone ⋮ Customize layout is not offered.
- A card's fields are a flex layout of columns. Where the columns don't fit (phone), they stack: column 1, then
  column 2, ...; within a column the layout's order. Removed fields stay removed on the phone. So fields are stored
  per column (section 5).

## 3. Current state (v1, verified in code)

- `src/ViewLayout.mjs`: `getLayout(viewKey)` from the session (`core/Webclient/getState` `viewLayouts`),
  `mayEditLayout()`, `saveLayout()` (`core/Webclient/saveViewLayout`), `orderKeys()` (a key unknown to the layout
  goes after its predecessor in the default order).
- Server `go/core/webclient/neo/ViewLayout.php`, table `neo_view_layout` (viewKey, layout JSON, modifiedBy,
  modifiedAt). Lists `order`, `hidden`, `hiddenFields`, nothing else accepted; key pattern `[A-Za-z0-9_.:-]{1,190}`;
  caps: 200 keys per list, 64 KB per layout, 1000 layouts, 1 MB in all (named lock). `mayEdit()`: admin, or
  `mayManage` on the module named by the view key `GO.<package>.<module>.*`, and `allowed_modules`.
- `src/detail/Panel.mjs`: scroller items keyed by `reference` (`layoutKey`), ordered and hidden by the layout
  (`applyViewLayout()`); other modules' cards (`moduleCards`) hidden by className; `previewLayout()` and
  `setEditingLayout()` (hidden items dimmed) for the editor; `registerLayoutField()` collects keyed fields as they
  are shown.
- `src/detail/PropertyList.mjs` `setCells()`: a cell `[cls, label, value, {field}]` can be hidden (`hiddenFields`).
- `src/detail/LayoutWindow.mjs`: an HTML list of cards (show/hide, up/down) and of keyed fields (show/hide). The
  detail behind previews the draft. Reset / Cancel / Save.
- Custom fields: `GO.customfields.DetailFieldsets` builds one card per field set (`GO.customfields.DetailPanel`,
  stateId `cf-detail-<id>`) from `customFields.getFieldSets(entity)` (FieldSet/get: the sets the user may read),
  hidden when the set's filter does not match (`matchesFilter`); rows are split column first by the set's `columns`
  (`columnsHtml()`). v1 treats the whole block as one card `customFields`.
- `Entity/get` returns the values of **all** custom fields of an entity, whatever the field set's ACL
  (`go/core/orm/CustomFieldsModel.php` `toArray()`). The set's ACL only decides what the clients show.
- Cells (`src/detail/cells.mjs`) float in the classic fixed 12-column grid (`s1`-`s12` as % widths,
  `resources/scss/go/shared/_detail-grid.scss`); `go-stack` / `go-detail-stack` make cells full width under 480 px
  of card width (container query). There is no per-card column setting.
- Drag and drop: `src/component/dragDrop.mjs` `enableDragDrop()` (addon WS/DragDrop) with `position: 'between'`,
  `horizontal`, `accept` per kind of row, `dropIndex()`, `dropInGroups()`; the custom fields admin
  (`customfields/EntityDialog.mjs`) drags fields between field sets with it.
- Dialogs move into their own browser window with the popout tool (`headerTools('popout', 'maximize', 'close')`,
  `GO.Window.popOut()`; one shared App worker, so the detail behind keeps previewing).
- Phone: `src/util/device.mjs` `isPhone(windowId)` / `watchPhone()`, `PHONE_WIDTH` 576.

How the detail panels render fields today (researcher survey 2026-12-20, three repos):

| | details | cells (single-line literals) | keyed cells | `cellsHtml` calls | details with `customFields` card |
|---|---|---|---|---|---|
| core | 8 | 14 | 7 (ContactDetail) | 17 | 5 (Task, Event, Note, Contact, File) |
| sf | 39 | 396 | 12 (projects ProjectDetail, own `cell(field, …)` helper) | 91 | 13 |
| amd | 67 | 626 (+154 in windfarms' own catalogue) | 0 | 126 | 10 |

- 76-79 % of the sf/amd cells read exactly one property path, but only about 19 % show it raw: most wrap a
  formatter (`dateText()`, `entityLink()`, `x || '-'`). About 40 % are conditional (`x && [...]`). No cell found that
  depends on a permission (grep only).
- Widths: `s6` dominates, `s12` second (sf 108, amd 163), `s4`/`s3` rare, `go-row-start` rare.
- Helper files build many cells (amd catalog `productCards.mjs`, esbjobs `projectCells.mjs`, windfarms
  `detailSections.mjs`: a declarative catalogue of 154 cells `[cls, label, field, format, condition, fallback]`).
- Tables (`tableHtml`, amd 44 in details) and lists stay hand-built content.

## 4. UI

### 4.1 Where: the dialog, not a panel on the detail

Options: (a) the v1 dialog grown into the editor, with the popout tool; (b) a new panel on the detail that opens in
a new window; (c) an edit mode of the detail itself.

**Chosen: (a).** The owner accepted it ("Dialog jak jsi ho navrhl je ok", "pokud to samé bude v dialogu tam ok").
`GO.Window` already moves a dialog into its own browser window (popout tool): that is the "open in a new window" of
(b) without a new kind of panel. The detail stays as it is for every other user and never carries editor state;
(b) would add a card that must be hidden from everyone who may not edit and kept out of the layout itself. (c) was
dropped by the owner.

The window: `headerTools('popout', 'maximize', 'close')`, about `min(1100px, 100vw - 32px)` x
`min(760px, 100vh - 32px)`, modal as in v1. Two areas side by side:

```
+-- Customize layout ------------------------------------ [popout][max][x] --+
| The layout applies to everyone. It hides data from view only ...           |
| +-- Layout ---------------------------------------+ +-- Fields ----------+  |
| | :: Contact             [- column][+ column][eye]| | [search.........]  |  |
| | +--------------------+ +--------------------+   | | Removed            |  |
| | | :: E-mail      [x] | | :: Phone       [x] |   | |  :: Birthday  [+]  |  |
| | | :: Address     [x] | | :: Website     [x] |   | | Contact            |  |
| | +--------------------+ +--------------------+   | |  :: Job title [+]  |  |
| | :: Company             [- column][+ column][eye]| | Custom: Sales      |  |
| |   ...                                           | |  :: Region    [+]  |  |
| | :: Comments (fixed content)               [eye] | |                    |  |
| +-------------------------------------------------+ +--------------------+  |
| [Reset]                                              [Cancel] [Save]       |
+----------------------------------------------------------------------------+
```

- **Layout (canvas)**: the cards of the detail in the draft's order. A field card shows its columns side by side,
  a tile per field: drag handle, label, the value of the record the detail shows (rendered by the same field
  definition and the same core CSS as the detail), a remove button (x). An empty value shows a dimmed "-", so an
  empty field can still be placed. A card that is not a field card (comments, files, history, links, a hand-built
  PropertyList, other modules' cards) is one row "fixed content" with hide/show and drag, as in v1. v1 keyed cells
  of a hand-built card stay hideable rows under it, as in v1.
- Card header: drag handle, title, `Remove column` / `Add column` (1 to 4 columns), hide/show.
- **Fields (catalogue)**: search over labels; groups "Removed", the entity's declared fields not in the layout, one
  group per custom field set the user may read. Each item: drag handle, label, `Add`. A field in the layout is not
  in the catalogue: a field is in one place only.
- The detail behind still previews the draft (v1 `previewLayout()`); the canvas is where it is edited.
- Popout: `enableDragDrop()` loads WS/DragDrop for the component's current `windowId`; a popped-out dialog changes it.
  The editor enables drag and drop again after a `windowId` change (and after returning to the page). Tests drag in
  the popped-out window and close it after the opener switched records. If that turns out to need more than a
  re-enable on `windowId` change, the popout tool is dropped from card B and maximize stays (follow-up card).
- Reset (default layout), Cancel, Save as in v1.

### 4.2 Removing and adding

- x on a tile, or Delete on a focused tile: the field goes to `hiddenFields` and appears under "Removed".
- `Add` (or Enter on a catalogue item): the field goes to the end of the first column of the card focused last
  (default: the first field card); a drag puts it where it is dropped. It leaves `hiddenFields`.
- A removed v1 keyed cell (`setCells()` of a hand-built card) has no definition the panel could render elsewhere: its
  catalogue entry only has `Restore`, which takes it out of `hiddenFields` back into its own card. It is not
  draggable onto the canvas.

### 4.3 Drag and drop

`enableDragDrop()` on the canvas and on the catalogue, one `group`, `position: 'between'`:

- `accept: {'.go-layout-tile': '.go-layout-tile, .go-layout-column-end', '.go-layout-card-row': '.go-layout-card-row'}`.
  A tile drops before or after another tile (within a column) or on the end of a column (`go-layout-column-end`,
  the whole area of an empty column). A card drops before or after another card.
- Catalogue items are tiles too. The catalogue has its own drop zone covering the whole list
  (`go-layout-catalogue-drop`, in the `accept` targets of `.go-layout-tile`), so a canvas tile dropped there is
  removed even when the catalogue is empty (with `accept` set, WS/DragDrop offers only matching targets, not the
  root).
- `onDrop` changes the draft only; canvas and detail re-render from it. The draft logic is pure functions
  (`src/detail/layoutDraft.mjs`) so it is unit tested without DOM.

### 4.4 Keyboard (alternative to drag and drop)

- Tiles and card rows are focusable (Tab into the canvas, arrow keys between tiles).
- Alt+ArrowUp / Alt+ArrowDown move a tile within its column; Alt+ArrowLeft / Alt+ArrowRight to the end of the
  previous / next column, past the first / last column into the previous / next field card. On a card row
  Alt+ArrowUp/Down moves the card (the v1 up/down buttons stay too).
- Each tile has a ⋮ menu: Move up, Move down, Move to ▸ (card, column), Remove. Catalogue items: Add to ▸
  (card, column). The focus follows the moved tile; an `aria-live` region says where it went ("Birthday: Contact,
  column 2, position 3").

### 4.5 Columns

- `Add column` appends an empty column (at most 4). `Remove column` removes the last column and appends its fields to
  the column before it (nothing lost; at least 1 column).
- In the detail a field card renders its columns as a flex row (`.go-detail-columns` with one `.go-detail-column`
  each, `flex: 1 1 0`, `min-width: 0`). A field is as wide as its column; rows of different columns are not aligned
  (each column is its own list).
- Full-width content (notes, a long description) belongs in a one-column card. The sweeps put trailing `s12` cells
  of a card into a one-column card without header right below (open question 3).

### 4.6 Phones

- ⋮ Customize layout is not offered on a phone. The ⋮ menu is built synchronously (`createLayoutMenuItems()`), so
  the panel follows the phone state with `watchPhone()` and keeps it in a flag the menu reads; `isPhone()` (a
  promise) is not called there. An editor open when the window shrinks to phone width stays open (no data loss).
- The saved layout applies on the phone: same cards, same order, same removed fields. Columns that don't fit stack in
  column order, `.go-detail-columns` turns into `flex-direction: column` in two cases, both in core SCSS
  (`_detail-grid.scss`), no module CSS:
  - the phone breakpoint: `body.go-phone` (`watchPhoneBodyCls()`, `PHONE_WIDTH` 576, set in popped-out windows too),
    so a 550 px window stacks even when a card body is wider than 480 px;
  - a narrow card on the desktop: the card body is an inline-size container and `@container (width < 480px)`
    stacks it (the threshold of `go-detail-stack` today).

## 5. Data model: layout format v2

v2 adds one key to v1; nothing else changes.

```json
{
  "order":        ["contactCard", "companyCard", "customFields", "comments"],
  "hidden":       ["history"],
  "hiddenFields": ["BIC", "customFields.Region"],
  "cards": {
    "contactCard":  {"columns": [["emailAddresses", "addresses"], ["phoneNumbers", "urls"]]},
    "companyCard":  {"columns": [["IBAN", "vatNo"], ["customFields.Size"]]},
    "cf-detail-12": {"columns": [["customFields.Branch"], []]}
  }
}
```

- `cards.<cardKey>.columns`: the card's columns, each an ordered list of field keys; 1 to 4 columns; a column may
  be empty. Columns, not a flat list with a count: a flat list in a wrapping grid interleaves rows; per column the
  phone keeps the column order (owner, section 2).
- Field keys: a declared field's `key` (section 6); a custom field `customFields.<databaseName>`. Both fit the v1
  key pattern.
- Card keys: v1 keys (`reference`); field set cards `cf-detail-<fieldSetId>` (their stateId today).
- **Resolving a card** (core, `ViewLayout.mjs` `resolveColumns(card, layout, context)`):
  0. Index every explicitly placed key (all `cards[*].columns`) first.
  1. Start from `cards[key].columns` if stored, else the card's default columns.
  2. From default columns drop keys placed explicitly in any other card (a field moved to a later card is not
     reclaimed by its source). Then drop keys that are unknown, not shown for this user (section 8), or in
     `hiddenFields`. The server already rejects a key placed twice.
  3. A default field of this card that the layout does not mention anywhere (a field added by a module update) is
     inserted after its predecessor in its default column (`orderKeys()` per column), so new fields show up, as new
     cards do in v1. A stored layout with fewer columns than the default puts it in the last column.
- `hiddenFields` keeps its v1 meaning: removed fields.
- **Editing changes the stored layout, not the resolved one.** The editor's draft is a clone of the stored layout;
  each action changes only the keys it moves. Resolving (step 2) filters for rendering only. So a manager who can't
  see a custom field set, or whose session lacks a module that declares fields, does not wipe their placements by
  saving an unrelated change. The canvas shows such placements as a dimmed "not visible to you" tile that can be
  moved or removed but shows no value.
- **Empty layout**: `saveLayout()` sends null (delete) today when no top-level value has a `length`; a `cards` object
  has none, so a columns-only change would delete the layout. v2 treats a layout as empty only when its lists are
  empty and `cards` has no key. Test: save `{cards: {companyCard: {columns: [[], []]}}}`, reload, it is still there.
- **v1 compatibility**: a v1 layout is a v2 layout without `cards`: every card has its default columns minus
  `hiddenFields`. No data migration and no version key. ContactDetail's v1 keys stay the field keys of the pilot, so
  stored v1 `hiddenFields` keep hiding them.
- **Server** (`ViewLayout::validate()`): `cards` is an object of at most 100 card keys (key pattern), each exactly
  `{columns}`; `columns` a list of 1 to 4 lists of keys; at most `MAX_KEYS` field keys in all cards together; a field
  key at most once in the whole of `cards`. Anything else is rejected as in v1. Byte and count caps stay.

## 6. Field catalogue API for modules

One core place: the ModuleRegistry key `detailFields`, per entity (like `detailCards`), loaded on first use. A module
declares the fields of its entity once; another module may add fields to an entity it extends.

```js
// Index.mjs
detailFields: {Contact: () => import('./view/contactFields.mjs')}

// view/contactFields.mjs
export default [
    {key: 'jobTitle', label: () => t('Job title'), value: c => c.jobTitle},
    {key: 'birthday', label: () => t('Birthday'), type: 'date', value: c => c.dates?.find(d => d.type === 'birthday')?.date},
    {key: 'vatNo',    label: () => t('VAT number'), value: c => c.vatNo},
    {key: 'vatReverseCharge', label: () => t('Reverse charge VAT'), value: c => c.vatReverseCharge ? t('Yes') : t('No'),
        show: c => !!(c.IBAN || c.vatNo || c.registrationNumber || c.debtorNumber || c.buyerReference || c.vatReverseCharge)},
    {key: 'notes', label: () => t('Notes'), value: c => c.notes}
]
```

A field: `key` (unique per entity), `label()` (translated at render), `value(record, panel)` → text, number,
`{html}` (trusted; the module escapes, as with cells today) or empty (no cell); optional `type` (`date`,
`datetime`, `number`, `boolean`) formats a raw value with the existing `Format` helpers; `show(record, panel)`
(false: no cell, also for a field only some users may see); `properties` (JMAP properties the value needs, for a
detail with a `properties` list). `panel` gives the value what the detail loaded besides the record (a looked-up
name), so values that use local variables of `renderRecord()` today move to the panel.

A detail lays fields out in a field card:

```js
{module: PropertyList, reference: 'companyCard', title: t('Company'),
 fields: [['IBAN', 'vatNo', 'registrationNumber', 'buyerReference'], ['BIC', 'vatReverseCharge', 'debtorNumber']]}
```

`fields` (the default columns; a flat list is one column) makes the PropertyList a **field card**: the panel fills it
from the resolved columns after `renderRecord()` and hides it when no field has a value; the detail no longer calls
`setCells()` for it. A card without `fields` works as in v1 (hand-built, fixed content, v1 keyed cells hideable).

**Custom fields** need no declaration. Every custom field of a set the viewer may read is a catalogue field
(`customFields.<databaseName>`, label = field name, value = the type's `detailHtml()`). A field set card becomes a
field card whose default columns are its fields split by the set's `columns` setting (as `columnsHtml()` does now).
So custom fields can be removed, reordered and moved on every detail with a custom fields card, declared or not (28
of 114 details). A custom field placed in another card leaves its set card; the set's filter (`matchesFilter`) still
decides whether it shows.

**Custom field values where they are placed**: today `DetailFieldsets` fetches `customFields` and the set filters'
properties, and the panel releases hidden cards. In v2 the panel fetches them itself (one `Entity/get` of `id`,
`customFields` and `getFilterProperties()`, or `getCustomFieldValues(record)` for legacy entities) whenever a visible
card holds a custom field, whether the set block is visible or hidden, and hands the values to `DetailFieldsets`, so
there is one request. On reload the panel reconciles placed custom fields against the **current** readable sets and
clears the HTML of any field whose set disappeared (fixing `DetailFieldsets.reload()`, which today returns early
without clearing when no readable set is left and falls back to the old set object when one is dropped).

**Notes custom fields** (types with `noValue`, no `databaseName`) are not catalogue fields: they stay fixed inside
their set card, rendered as today, and don't count as values.

**Render contract**: the panel renders field cards in `renderFields(record)` after `renderRecord()`; a `value()` may
return a promise (lookups, custom field `detailHtml()`). Each card is filled when all its values resolved; a result
for a record or draft that is no longer shown is dropped (a generation counter, as `DetailFieldsets` and `load()`
have). The canvas uses the same function, so the editor and the detail show the same values.

**Actions in values** (links, `mailto:`, a phone number, an address that opens the map): declared fields carry them as
clickable cells (`cells.mjs` `{id, action}`); the panel listens once on the scroller (delegated, click and Enter), not
per card, so a field keeps its action in any card. The pilot moves ContactDetail's `contactCard` listeners there and
tests Enter on an address in another card.

**A detail without declarations** keeps v1: cards order and hide, v1 keyed cells hide; custom fields as above. Its
catalogue holds removed v1 keyed cells and custom fields.

**Not derived from entity properties**: the client knows no entity schema, raw property names have no translated
label, and records carry internal properties (`aclId`, `vcardBlobId`, `filesFolderId`). Only declared fields are
offered (open question 2).

**Later, dialogs and grid columns** (out of scope): `detailFields` is per entity, not per view, so the same
declarations (key, label, type, value) can generate grid columns (renderer = `value`, as `customFieldsEntity` does
for custom fields) and name the fields a dialog may hide (key = the form field `name` where they match).

## 7. Migration plan

1. **Core (card A)**: engine, format v2, server validation, `detailFields`, field cards, custom field set cards as
   field cards, ContactDetail as pilot (its cards become field cards, its v1 keys kept). The v1 editor keeps working
   on it: field cards register their fields (`registerLayoutField()`), so v1 show/hide still works until card B.
2. **Editor (card B)**: the canvas, catalogue, drag and drop, keyboard, columns, popout, phone rule.
3. **Sweeps (cards C, D1-D2, E1-E3)**, one per repo part, start after A (they don't need B):
   - Per detail, each PropertyList card filled by `cellsHtml()` / `setCells()` / `setLines()` with label/value cells
     becomes a field card; its cells move into the entity's `detailFields` file, one declaration per cell, the
     expression unchanged (`x && [...]` becomes an empty value or `show`). Values that use locals of
     `renderRecord()` read them from the panel.
   - Default columns keep the look: `s6` pairs read row by row become two columns (cells 1, 3, 5 / 2, 4, 6);
     `s4` triples three columns; a run of `s12` cells at the end goes into a one-column card without header below;
     `s12` in the middle splits the card the same way. Small row alignment differences between columns are
     accepted (screenshots before/after in each card).
   - Such a continuation card names its source: `layoutParent: 'companyCard'`. It has no key of its own in `order` and
     `hidden`: it is hidden with its parent and moves with it (directly after it), so a stored v1 layout that hid or
     moved the source card still applies to the split. Its fields are a separate field card (own `cards` entry
     `<parent>~2`), so fields can move between the two.
   - Tables, lists, timelines, charts and other block content stay hand-built (fixed content).
   - Existing helpers convert once: amd windfarms `detailSections.mjs` maps 1:1 onto `detailFields` (field,
     format → `type`, condition → `show`); sf ProjectDetail's `cell(field, …)` helper and the amd helper files
     (catalog `productCards.mjs`, esbjobs `projectCells.mjs`) become the declaration files.
   - A detail whose cards hold only tables stays as it is (v1 behaviour); the sweep lists them.
4. Docs: `docs/neo-core-components.md` (detail rows: field cards, `detailFields`, layout v2), the go:neo skill's
   detail section, and a short "how to declare detail fields" in the module port docs, so new ports declare fields
   from the start.

## 8. Security

- Who edits: unchanged v1 rule, client `mayEditLayout()` and server `ViewLayout::mayEdit()` (admin, or `mayManage`
  of the view's module and `allowed_modules`). The layout applies to everyone. Phones get no menu item (UI only;
  the server rule is the guard).
- Nothing becomes visible that the user could not see before:
  - Declared fields show only values of the record the user got from `Entity/get` (ACL checked by the server), and
    only when `show()` allows.
  - Custom fields: `Entity/get` returns the values of all fields whatever the set's ACL, and a layout is shared, so
    a manager could place a field of a restricted set into a card everybody sees. **A custom field is shown (detail,
    canvas and catalogue) only when its set is among `customFields.getFieldSets(entity)` of the viewer (FieldSet/get,
    ACL) and the set's filter matches the record.** e2e with a user without read access to a set.
  - Revoking access while a record stays open: on the FieldSet state change the panel reconciles placed fields
    against the new readable sets and clears stale HTML (section 6). e2e: revoke a set's read access while the
    detail is open, the field disappears.
  - No raw entity properties in the catalogue.
  - **The API is not the boundary for custom fields today.** `Entity/get` returns every custom field value of a
    readable entity (`CustomFieldsTrait::getCustomFieldModels()` is cached per entity type, unfiltered;
    `CustomFieldsModel::toArray()`), so a user without read access to a set can read its values through the API in
    classic, GOUI and neo alike. v2 does not change that and must not make it worse (rules above). Filtering values
    by the set's ACL at serialization is a core security change, outside this design: open question 5.
- Server: the v1 caps stay (keys, bytes, layouts, total bytes); v2 adds the limits of section 5 and rejects anything
  else. A layout holds names only, never values.
- Presentation only, as in v1: removed fields still come through the API, exports and AI tools (the editor says so).
- XSS: labels and text values are escaped by `cellsHtml()`; `{html}` stays the module's responsibility as today;
  custom field HTML comes from the type's `detailHtml()` as today. The canvas renders through the same functions.

## 9. Tests

- PHPUnit `ViewLayoutTest` (extend): `cards` accepted and returned; rejected: 0 or 5 columns, a non-list column, an
  unknown card property, a field key twice, too many keys, a bad key, too many cards; v1 layouts still accepted; a
  non-manager still Forbidden (the guard test fails without the guard).
- Mocha `tests/viewLayout.test.mjs` (extend): `resolveColumns()` with a v1 layout, a stored v2 layout, a new default
  field after its predecessor, unknown keys dropped, a key in two cards kept in the first, fewer stored columns than
  default; custom field of an unreadable set never resolved; set filter applied.
- Mocha `tests/layoutDraft.test.mjs`: add, remove, drop before / after / on column end, keyboard moves across
  columns and cards, add / remove column (fields move to the previous column).
- e2e (Playwright, contacts pilot, admin): remove a field and find it under Removed, add it back by button and by
  drag; drag a field to another card and column; Alt+Arrow and ⋮ Move to; add and remove a column; move a custom
  field into the Company card; Save, reload, the detail shows it; Reset. As a user without the manage right: no menu
  item; a placed custom field of a set they can't read does not show. Phone-sized window: no menu item, the saved
  layout's columns stack in column order and removed fields stay removed.
- From the Codex review (section 10), each in the layer named: mocha: a columns-only layout is not sent as null;
  a destination-only override wins over the source's defaults in both card orders; an edit by a manager with
  partial visibility keeps the placements they can't see; a continuation card follows its parent's hidden / order of
  a stored v1 layout; a Notes custom field stays in its set; a superseded record's late value is dropped. e2e:
  revoke a set's read access with the detail open; a custom field moved out of a hidden set block still shows after
  reload; an address moved to another card opens by Enter; drop the first removed field on the empty catalogue;
  drag in the popped-out editor; a 550 px window stacks the columns and has no menu item.
- Screenshots: editor light and dark (desktop); the resulting detail light and dark (desktop) and at 390x844.
- Sweeps: per card a mocha test that every key in a detail's `fields` is declared, and before/after screenshots of
  each converted detail (light desktop + 390x844).

## 10. Codex review (2026-12-20, gpt-6.2-astra, read-only)

14 findings, all accepted; the fixes are in the sections named.

1. Custom field values of restricted sets are in the `Entity/get` response: accepted as a fact (verified), outside
   v2's scope; section 8 and open question 5.
2. Revoked access leaves stale custom field HTML: section 6 (reconcile), section 8 (e2e).
3. `saveLayout()` would delete a columns-only layout: section 5 (empty layout).
4. A manager with partial visibility would wipe others' placements: section 5 (editing changes the stored layout).
5. Split cards lose a v1 card's hidden/order: section 7 (`layoutParent`).
6. A default card reclaims a field moved to a later card: section 5 (step 0 and 2).
7. Removed v1 keyed cells can't be placed elsewhere: section 4.2 (Restore only).
8. A custom field moved out of a hidden set block loses its data: section 6 (the panel fetches).
9. Notes custom fields have no key: section 6 (stay fixed in their set).
10. Contact actions break when moved: section 6 (delegated actions).
11. No async render contract: section 6 (render contract).
12. Empty catalogue can't take a drop: section 4.3.
13. Popout needs drag and drop re-enabled in the new window: section 4.1 (with a fallback).
14. 480 px container vs 576 px phone breakpoint, and `isPhone()` is async: section 4.6.

Rejected: none.

## 11. Open questions for the owner

1. **Card order of custom field sets and other modules' cards.** v1 moves the whole custom fields block and the block
   of other modules' cards as one; inside them cards can only be hidden. Should each field set card (and each other
   module's card) be its own movable card? Recommendation: not in v2. Fields can already leave their set; making the
   blocks flat touches `DetailFieldsets` and `ModuleCards` loading. A follow-up card if it is missed.
2. **Raw entity properties in the catalogue** (fields no module declared). Recommendation: no. Without a declaration
   there is no translated label and no formatting, and internal ids would be offered.
3. **Full-width fields.** A field is as wide as its column. The sweeps put trailing `s12` cells (notes, descriptions)
   into a one-column card without header below their card, so the default look stays. Alternative: a full-width
   area at the bottom of every field card (one more list in the format). Recommendation: the headerless card;
   it keeps the format "columns only" and the phone rule simple.
4. **New empty cards.** Should the editor let an admin create a new titled card (e.g. "Billing") to group fields?
   Recommendation: not now; v2 moves fields between the module's cards. Easy to add later (a card key of the
   layout's own with a title).
5. **Custom field values of restricted field sets reach the API.** Upstream GroupOffice returns them to anyone who may
   read the entity (section 8). Recommendation: a separate security card (core, topic branch, PR to Intermesh), first
   asking Intermesh whether field set permissions are meant to protect values or only to declutter the UI; v2 does
   not wait for it.
