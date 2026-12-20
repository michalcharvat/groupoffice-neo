# neo: detail layout editor v2 - field catalogue, add/remove fields, drag and drop, widths, own cards

Design, 2026-12-20. Status: proposed; one open question for the owner (section 11: how columns behave on the phone).
Follows v1 (board card `20261212-024910-neo-customizable-detail-panel-layout-car`, done).

## 1. Goal

An admin or module manager arranges the fields of a detail view for everyone: remove a field, add it back or add a
field the default layout does not show, drag fields within and between cards, set how wide a field is, set the
columns of a card, and create their own cards. The editor shows the same layout as the detail. A detail that declares
nothing keeps working as in v1. Custom fields stay one block.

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

Answers to the first round of open questions:

> Custom fields: "Otázkou je jestli skrývat ty CF - přidáváme je protože nám něco chybí takže bych logiku h nich
> neuplatňoval - max poradí a to nechme tedy v celém bloku"

English: "The question is whether to hide the custom fields at all - we add them because something is missing, so I
wouldn't apply the logic to them - at most the order, and let's leave that for the whole block."

> Full-width fields: "Ted make přece full width field taky přes p12 poloviční přes p6 atd"

English: "Today we already make a full-width field with p12 [s12], a half one with p6 [s6], and so on."

> New empty cards: "Yes, in v2"

> Custom field values in the API: "Založ na to kartu později se na to podíváme"

English: "Create a card for it, we'll look at it later." (Backlog card
`20261220-201753-core-security-custom-field-values-of-unr`, not started.)

What follows from them:

- No in-place edit mode of the detail. The editor is the v1 dialog (`GO.detail.LayoutWindow`), grown into a
  WYSIWYG editor that can move into its own browser window (section 4.1).
- Removing a field hides it; a catalogue offers every declared field that can be added (removed ones and fields the
  default does not show).
- Drag and drop of fields within and between cards, and of cards.
- Widths as the detail has them today: each field spans part of the 12-column grid (s12 full, s6 half, s4 a third).
  "Add / remove column" sets the default width of a card's fields (section 4.5).
- An administrator can create a titled card, drag fields into it, rename and delete it. Default cards can only be
  hidden and moved.
- Custom fields are not in the catalogue. The "Custom fields" block stays one card; the layout moves it (and hides it,
  as v1 does for every card), never single custom fields.
- The editor is desktop only: on a phone ⋮ Customize layout is not offered. Where a layout does not fit (phone), the
  fields stack; how exactly is the open question of section 11.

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
| | :: Contact      Columns [- 2 +]            [eye]| | [search.........]  |  |
| | +--------------------+ +--------------------+   | | Removed            |  |
| | | :: E-mail   [½][x] | | :: Phone    [½][x] |   | |  :: Birthday  [+]  |  |
| | +--------------------+ +--------------------+   | | Contact            |  |
| | +-----------------------------------------+     | |  :: Job title [+]  |  |
| | | :: Notes                     [full][x]  |     | |                    |  |
| | +-----------------------------------------+     | |                    |  |
| | :: Billing (own card) Columns [- 2 +] [rename][delete]                 |  |
| | :: Custom fields (fixed content)          [eye] | |                    |  |
| | [+ New card]                                    | |                    |  |
| +-------------------------------------------------+ +--------------------+  |
| [Reset]                                              [Cancel] [Save]       |
+----------------------------------------------------------------------------+
```

- **Layout (canvas)**: the cards in the draft's order. A field card shows its fields as tiles in the same 12-column
  grid as the detail (same core CSS): drag handle, label, the value of the record the detail shows (rendered by the
  same field definition), a width button and a remove button (x). An empty value shows a dimmed "-", so an empty
  field can still be placed. A card that is not a field card (comments, files, history, links, custom fields, a
  hand-built PropertyList, other modules' cards) is one row "fixed content" with drag and hide/show, as in v1. v1
  keyed cells of a hand-built card stay hideable rows under it, as in v1.
- Card header: drag handle, title, `Columns` stepper (1 to 4), hide/show. An own card has rename and delete instead
  of hide/show.
- `New card` at the end of the canvas: asks for a title, adds an empty own card (drop target) at the end.
- **Fields (catalogue)**: search over labels; groups "Removed" and the entity's declared fields not in the layout.
  Each item: drag handle, label, `Add`. A field in the layout is not in the catalogue: a field is in one place only.
  No custom fields (owner, section 2).
- The detail behind still previews the draft (v1 `previewLayout()`); the canvas is where it is edited.
- Popout: `enableDragDrop()` loads WS/DragDrop for the component's current `windowId`; a popped-out dialog changes it.
  The editor enables drag and drop again after a `windowId` change (and after returning to the page). Tests drag in
  the popped-out window and close it after the opener switched records. If that needs more than a re-enable on
  `windowId` change, the popout tool moves to a follow-up card and maximize stays.
- Reset (default layout, own cards gone), Cancel, Save as in v1.

### 4.2 Removing and adding

- x on a tile, or Delete on a focused tile: the field goes to `hiddenFields` and appears under "Removed".
- `Add` (or Enter on a catalogue item): the field goes to the end of the card focused last (default: the first field
  card); a drag puts it where it is dropped. It leaves `hiddenFields`.
- v1 keyed cells register with their card: `registerLayoutField(key, label, cardKey)`, so the editor lists them under
  it. A saved hidden key the current record didn't show still gets a Restore entry (label = key), as in v1.
- A removed v1 keyed cell (`setCells()` of a hand-built card) has no definition the panel could render elsewhere: its
  catalogue entry only has `Restore`, which takes it out of `hiddenFields` back into its own card. It is not
  draggable onto the canvas.
- Deleting an own card moves its fields to "Removed" (asks first when it holds fields).

### 4.3 Drag and drop

`enableDragDrop()` with one `group` and `position: 'between'`, on separate drop roots because the axis is per root:
the card list (vertical, cards), each field card body and the catalogue (`horizontal` for card bodies, where tiles sit
side by side so before / after is by x). On popout the addon is imported for the new window without registering
`onDrop` again; a test checks that one gesture makes exactly one move after popping out and returning.

- `accept: {'.go-layout-tile': '.go-layout-tile, .go-layout-card-end, .go-layout-catalogue-drop',
  '.go-layout-card-row': '.go-layout-card-row'}`. A tile drops before or after another tile, or on the end of a card
  (`go-layout-card-end`, the whole body of an empty card). A card drops before or after another card.
- The catalogue has its own drop zone over the whole list (`go-layout-catalogue-drop`): a canvas tile dropped there is
  removed, also when the catalogue is empty (with `accept` set, WS/DragDrop offers only matching targets).
- `onDrop` changes the draft only; canvas and detail re-render from it. The draft logic is pure functions
  (`src/detail/layoutDraft.mjs`), unit tested without DOM.

### 4.4 Keyboard (alternative to drag and drop)

- Tiles and card rows are focusable (Tab into the canvas, arrow keys between tiles).
- Alt+ArrowUp / Alt+ArrowDown (and Alt+ArrowLeft / Right) move a tile one place earlier / later in its card; past the
  first / last place into the previous / next field card. On a card row Alt+ArrowUp/Down moves the card (the v1
  up/down buttons stay too).
- Each tile has a ⋮ menu: Move earlier, Move later, Move to card ▸, Width ▸, Remove. Catalogue items: Add to ▸ (card).
  The focus follows the moved tile; an `aria-live` region says where it went ("Birthday: Contact, position 3").

### 4.5 Widths and columns

The detail's grid stays: 12 columns, a field spans 1 to 12 (`s12` full, `s6` half, `s4` a third, `s3` a quarter;
the owner, section 2). The editor offers the widths full, 3/4, 2/3, 1/2, 1/3, 1/4 (`s12`, `s9`, `s8`, `s6`, `s4`,
`s3`); the stored value is the span 1-12, so module defaults such as `s2` keep working.

- A card has a column count, 1 to 4. It is the default width of its fields: 1 column = `s12`, 2 = `s6`, 3 = `s4`,
  4 = `s3`. `Add column` / `Remove column` change it; fields with their own width keep it.
- A field's width button (or ⋮ Width) sets its own span; "Card default" clears it.
- Fields fill rows left to right in their order; a field that does not fit the row starts the next one. A field may
  be marked "start a new row" (classic `go-row-start`, kept for the few module defaults that use it).
- Rendering: the existing `cellsHtml()` classes (`s<span> pad`), so a declared card looks like the hand-built cards of
  today.

### 4.6 Phones

- ⋮ Customize layout is not offered on a phone. The ⋮ menu is built synchronously (`createLayoutMenuItems()`), so
  the panel follows the phone state with `watchPhone()` and keeps it in a flag the menu reads. An editor open when
  the window shrinks to phone width stays open.
- The saved layout applies on the phone: same cards, same order, same removed fields. Only the arrangement gives way:
  every field becomes full width. When: at the phone breakpoint (`body.go-phone`, `watchPhoneBodyCls()`,
  `PHONE_WIDTH` 576, set in popped-out windows too) and in a card narrower than 480 px (`@container`, as
  `go-detail-stack` today). Core SCSS only (`_detail-grid.scss`), no module CSS.
- In which order the stacked fields come is the open question (section 11):
  - **Option A, sequence order (= row order).** The fields stack in the card's order. Two `s6` fields side by side,
    E-mail (left) and Phone (right), then Notes (`s12`):

    ```
    desktop:  | E-mail      | Phone       |        phone:  E-mail
              | Notes                     |                Phone
                                                           Notes
    ```

    A card `| IBAN | BIC |` / `| VAT no. | Customer no. |` stacks IBAN, BIC, VAT no., Customer no.: left then
    right, row by row. That is the order of the cards that opt into `go-detail-stack` today. New: every field card
    stacks at the phone breakpoint; today most cards (the contact's Company card too) keep their % widths on a phone.
  - **Option B, column groups.** A card is a sequence of blocks: a column group (`columns: [[...], [...]]`, its
    columns side by side, fields stacked inside each column) or a full-width field between groups. On the phone a
    group stacks column 1, then column 2; full-width fields stay where they are. The same IBAN card stacks IBAN,
    VAT no., BIC, Customer no. In this design the columns of a group are equal (2 columns = halves), so a 1/3 field
    next to a 2/3 one is not possible (unequal column widths would be one more setting per group), and the rows of
    the columns don't line up when values wrap. The editor gets "split into columns" / "full width" per block
    instead of a width per field. A group of one row reads the same in both options.

### 4.7 Own cards

- `New card` asks for a title (plain text, at most 100 characters, escaped on output; not translated: it is the
  admin's text). The card gets a key `own-<n>`, joins `order` at the end, has 2 columns by default and is empty.
- Own cards are field cards for declared fields only. An empty own card is not shown in the detail.
- Rename and delete in the card header. Default cards can't be renamed or deleted, only moved and hidden.
- On the phone and in narrow cards own cards behave like the others.
- Lifecycle: the panel creates a `PropertyList` field card for every own card of the layout (on load and on every
  preview), before it orders the cards, and destroys those no longer in the layout (delete, Reset, Cancel). The
  editor shows empty own cards; the detail doesn't.
- Keys: `own-<n>`, n 1-999, the lowest unused number. The pattern is reserved: a module card `reference` matching it
  is a programming error (the panel warns and ignores the own card). An own card is in `order` exactly once and never
  in `hidden`.
- Delete removes the card entry and its `order` entry together and moves all its stored field keys (also those not
  available to the editing user) to `hiddenFields`. The editor checks the `MAX_KEYS` limit of `hiddenFields` before it
  changes the draft and says so when it would be exceeded.

## 5. Data model: layout format v2

v2 adds one key to v1; nothing else changes. Option A (section 4.6):

```json
{
  "order":        ["contactCard", "own-1", "companyCard", "customFields", "comments"],
  "hidden":       ["history"],
  "hiddenFields": ["BIC"],
  "cards": {
    "contactCard": {"columns": 2, "fields": ["emailAddresses", "phoneNumbers", {"key": "notes", "span": 12}]},
    "own-1":       {"title": "Billing", "columns": 2, "fields": ["IBAN", "vatNo", {"key": "debtorNumber", "rowStart": true}]}
  }
}
```

- `cards.<cardKey>`: `columns` (1-4, the default width), `fields` (ordered; a key, or `{key, span, rowStart}` with
  `span` 1-12 and `rowStart` true), and for own cards `title`. A card entry may hold only `columns` (fields stay the
  default ones).
- Option B would store `fields` as blocks instead: `[{"columns": [["emailAddresses"], ["phoneNumbers"]]}, "notes"]`
  (a key alone is a full-width field). The rest of the format is the same. If B is chosen, card A first specifies
  its validation (1-4 columns per group, duplicates across groups, at most 50 blocks), the drop and keyboard
  destinations (a column of a group, between blocks) and tests with a full-width field between groups.
- Field keys: a declared field's `key` (section 6). Card keys: v1 keys (`reference`) and `own-<n>`.
- **Resolving a card** (core, `ViewLayout.mjs` `resolveFields(card, layout, context)`):
  0. Index every explicitly placed key (all `cards[*].fields`) first.
  1. Start from `cards[key].fields` if stored, else the card's default fields (with their default spans).
  2. From default fields drop keys placed explicitly in any other card (a field moved to a later card is not reclaimed
     by its source). Then drop keys that are unknown, not shown for this user (`show()`, section 8), or in
     `hiddenFields`. The server rejects a key placed twice.
  3. A default field of this card that the layout does not mention anywhere (added by a module update) is inserted
     after its predecessor in the default order, so new fields show up, as new cards do in v1. The stored sequence is
     kept as it is (fields moved in from other cards, and every field of an own card, which has no defaults); not
     `orderKeys()`, which drops keys missing from the default list. Tests: a moved field in a default card and in an
     own card.
  4. A field's span: its stored `span`, else the `span` the card's default gives it (only exceptions carry one),
     else `12 / columns`. So `Columns` 2 → 3 turns ordinary `s6` fields into `s4`, while a field pinned to `s12`
     stays full width.
- `hiddenFields` keeps its v1 meaning: removed fields.
- **Editing changes the stored layout, not the resolved one.** The draft is a clone of the stored layout; each action
  changes only the keys it moves. Resolving filters for rendering only, so a manager whose session lacks a module that
  declares fields does not wipe its placements by saving an unrelated change. The canvas shows such placements as a
  dimmed "not available to you" tile that can be moved or removed but shows no value.
- **Empty layout**: `saveLayout()` sends null (delete) today when no top-level value has a `length`; a `cards` object
  has none, so a columns-only change would delete the layout. v2 treats a layout as empty only when its lists are
  empty and `cards` has no key. Test: save `{cards: {companyCard: {columns: 3}}}`, reload, it is still there.
- **v1 compatibility**: a v1 layout is a v2 layout without `cards`: every card has its default fields minus
  `hiddenFields`. No data migration and no version key. ContactDetail's v1 keys stay the field keys of the pilot, so
  stored v1 `hiddenFields` keep hiding them.
- **Server** (`ViewLayout::validate()`): `cards` is an object of at most 100 card keys (key pattern); a card has only
  `columns` (int 1-4), `fields` (list; key strings or objects with exactly `key`, optional `span` int 1-12, optional
  `rowStart` true) and `title` (own cards only: key `own-<1-999>`, string 1-100 characters after trim, no control
  characters); at most 20 own cards; own card keys match `own-<1-999>` and need a `title`; every own card is in `order` exactly once
and not in `hidden`, and every `own-` key in `order` has a card entry; at most `MAX_KEYS` field keys in all cards
  together; a field key at most once in the whole of `cards`. Anything else is rejected as in v1. Byte and count caps
  stay.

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

A detail lays fields out in a field card, with the widths it has today: `columns` gives the ordinary width
(2 = `s6`), a field names its own `span` only when it differs (`{key: 'notes', span: 12}`):

```js
{module: PropertyList, reference: 'companyCard', title: t('Company'), columns: 2,
 fields: ['IBAN', 'BIC', 'vatNo', 'vatReverseCharge', 'registrationNumber', 'debtorNumber', 'buyerReference']}
```

`fields` makes the PropertyList a **field card**: the panel fills it from the resolved fields after `renderRecord()`
and hides it when no field has a value; the detail no longer calls `setCells()` for it. A card without `fields` works
as in v1 (hand-built, fixed content, v1 keyed cells hideable).

**Render contract**: the panel renders field cards in `renderFields(record)` after `renderRecord()`; a `value()` may
return a promise (a lookup). Each card is filled when all its values resolved; a result for a record or draft that is
no longer shown is dropped (a generation counter, as `load()` has). When the record changes, field cards are emptied
at once (values and their actions), before the new values resolve, in the detail and the canvas, as ContactDetail
clears its links today. Test the moment before a pending lookup resolves. The canvas uses the same function, so the editor
and the detail show the same values.

**Actions in values** (links, `mailto:`, a phone number, an address that opens the map): declared fields carry them
as clickable cells (`cells.mjs` `{id, action}`); the panel listens once on the scroller (delegated, click and Enter),
not per card, so a field keeps its action in any card, own cards too. The pilot moves ContactDetail's `contactCard`
listeners there and tests Enter on an address in another card.

**Custom fields** are not in the catalogue (owner, section 2). `DetailFieldsets` stays as it is; the layout handles
the `customFields` block as one card (order, and hide as v1 does for every card).

**A detail without declarations** keeps v1: cards order and hide, v1 keyed cells hide. Its catalogue holds removed v1
keyed cells only, and it can't get own cards (nothing to put in them): `New card` is offered only when the entity has
declared fields.

**Not derived from entity properties** (owner kept the recommendation): the client knows no entity schema, raw
property names have no translated label, and records carry internal properties (`aclId`, `vcardBlobId`,
`filesFolderId`). Only declared fields are offered.

**Later, dialogs and grid columns** (out of scope): `detailFields` is per entity, not per view, so the same
declarations (key, label, type, value) can generate grid columns (renderer = `value`) and name the fields a dialog may
hide (key = the form field `name` where they match).

## 7. Migration plan

1. **Core (card A)**: engine, format v2 (fields, spans, columns, own-card entries), server validation,
   `detailFields`, field cards, ContactDetail as pilot (its cards become field cards, its v1 keys kept). The v1 editor
   keeps working on it: field cards register their fields (`registerLayoutField()`), so v1 show/hide works until B.
2. **Editor (card B)**: canvas, catalogue, drag and drop, keyboard, widths and columns, popout, phone rule.
   **Own cards (card B2)**: new / rename / delete, after B.
3. **Sweeps (cards C, D1-D2, E1-E3)**, one per repo part, start after A (they don't need B):
   - Per detail, each PropertyList card filled by `cellsHtml()` / `setCells()` / `setLines()` with label/value cells
     becomes a field card; its cells move into the entity's `detailFields` file, one declaration per cell, the
     expression unchanged (`x && [...]` becomes an empty value or `show`). Values that use locals of
     `renderRecord()` read them from the panel.
   - The card's `columns` is `12 /` its most common cell span (`s6` → 2, `s4` → 3, `s12` → 1, `s3` → 4); cells of that
     span carry no `span`, other cells carry theirs (`s12` notes → `span: 12`); `go-row-start` gives `rowStart`. So the default look does not change (Option A). With Option B the sweep must also group `s6` runs
     into two-column groups, column first, which changes the order of fields on phones and needs a check per card.
   - Tables, lists, timelines, charts and other block content stay hand-built (fixed content).
   - Existing helpers convert once: amd windfarms `detailSections.mjs` maps 1:1 onto `detailFields` (field, format →
     `type`, condition → `show`, cls → span); sf ProjectDetail's `cell(field, …)` helper and the amd helper files
     (catalog `productCards.mjs`, esbjobs `projectCells.mjs`) become the declaration files.
   - A detail whose cards hold only tables stays as it is (v1 behaviour); the sweep lists them.
4. Docs: `docs/neo-core-components.md` (detail rows: field cards, `detailFields`, layout v2), the go:neo skill's
   detail section, and a short "how to declare detail fields" in the module port docs, so new ports declare fields
   from the start.

## 8. Security

- Who edits: unchanged v1 rule, client `mayEditLayout()` and server `ViewLayout::mayEdit()` (admin, or `mayManage`
  of the view's module and `allowed_modules`). The layout and own cards apply to everyone. Phones get no menu item
  (UI only; the server rule is the guard).
- Nothing becomes visible that the user could not see before: declared fields show only values of the record the
  user got from `Entity/get` (ACL checked by the server), and only when `show()` allows. No raw entity properties, no
  custom fields in the catalogue.
- Own card titles are admin text shown to everyone: plain text, validated on the server (length, no control
  characters), escaped on output; never HTML.
- Server: the v1 caps stay (keys, bytes, layouts, total bytes); v2 adds the limits of section 5 and rejects anything
  else. A layout holds names, spans and titles only, never values.
- Presentation only, as in v1: removed fields still come through the API, exports and AI tools (the editor says so).
- XSS: labels and text values are escaped by `cellsHtml()`; `{html}` stays the module's responsibility as today. The
  canvas renders through the same functions.
- Out of scope, found during this analysis: `Entity/get` returns the values of all custom fields of a readable entity,
  whatever the field set's ACL (`CustomFieldsTrait::getCustomFieldModels()` is cached per entity type, unfiltered;
  `CustomFieldsModel::toArray()`). v2 does not touch custom fields. Backlog card
  `20261220-201753-core-security-custom-field-values-of-unr` (owner: look at it later).

## 9. Tests

- PHPUnit `ViewLayoutTest` (extend): `cards` with columns, fields, spans, `rowStart`, own cards accepted and returned;
  rejected: 0 or 5 columns, span 0 or 13, an unknown card or field property, a field key twice, too many keys, a bad
  key, too many cards, 21 own cards, an own card missing from `order`, a title that is empty, too long or has control
  characters, `title` on a default card; v1 layouts still accepted; a non-manager still Forbidden (the guard test
  fails without the guard).
- Mocha `tests/viewLayout.test.mjs` (extend): `resolveFields()` with a v1 layout, a stored v2 layout, a new default
  field after its predecessor, unknown keys dropped, a destination-only override wins over the source's defaults in
  both card orders, default spans vs `12 / columns` vs own span; a columns-only layout is not sent as null.
- Mocha `tests/layoutDraft.test.mjs`: add, remove, drop before / after / on card end, keyboard moves across cards,
  set and clear a width, add / remove column, new / rename / delete own card (fields to Removed); an edit by a
  manager without a module keeps that module's placements; a superseded record's late value is dropped.
- e2e (Playwright, contacts pilot, admin): remove a field and find it under Removed, add it back by button and by
  drag; drag a field to another card; keyboard Alt+Arrow and ⋮ Move to card; set a field to full width; add and
  remove a column; create "Billing <b>&", drag two fields in, Save, reload: title (literal text in editor and detail), order and
  fields kept; rename, Save, reload; delete, Save, reload: gone, its fields under Removed; Reset. The custom fields
  block moves and hides as one card and adds nothing to the catalogue. Drop the first removed field on the empty catalogue; drag in the popped-out editor; an address moved to
  another card opens by Enter. As a user without the manage right: no menu item, the saved layout applies. Phone
  (390x844) and a 550 px window: no menu item, fields full width in the chosen order (section 11), removed fields
  stay removed.
- Screenshots: editor light and dark (desktop); the resulting detail light and dark (desktop) and at 390x844.
- Sweeps: per card a mocha test that every key in a detail's `fields` is declared, and before/after screenshots of
  each converted detail (light desktop + 390x844).

## 10. Codex review

Round 1 (2026-12-20, gpt-6.2-astra, read-only, whole design): 14 findings, all accepted, none rejected.

1. Custom field values of restricted sets are in the `Entity/get` response: accepted as a fact (verified); out of
   scope after the owner's answer, backlog card (section 8).
2. Revoked access leaves stale custom field HTML: moot, custom fields are no longer placed (owner).
3. `saveLayout()` would delete a columns-only layout: section 5 (empty layout).
4. A manager with partial visibility would wipe others' placements: section 5 (editing changes the stored layout).
5. Split cards lose a v1 card's hidden/order: moot, no split cards (full width is a span, owner).
6. A default card reclaims a field moved to a later card: section 5 (steps 0 and 2).
7. Removed v1 keyed cells can't be placed elsewhere: section 4.2 (Restore only).
8. A custom field moved out of a hidden set block loses its data: moot (owner).
9. Notes custom fields have no key: moot (owner).
10. Contact actions break when moved: section 6 (delegated actions).
11. No async render contract: section 6 (render contract).
12. Empty catalogue can't take a drop: section 4.3.
13. Popout needs drag and drop re-enabled in the new window: section 4.1 (with a fallback).
14. 480 px container vs 576 px phone breakpoint, and `isPhone()` is async: section 4.6.

Round 2 (2026-12-20, gpt-6.2-astra, read-only, changed sections after the owner's answers): 11 findings, all
accepted, none rejected.

1. Own cards had no component lifecycle: section 4.7 (lifecycle).
2. Own card keys, order and delete underspecified: sections 4.7 and 5 (reserved `own-<n>`, exactly once in `order`,
   not hidden, delete moves all stored keys, `MAX_KEYS` check).
3. Columns from the most common span gave 6 columns for `s6`: sections 5 (step 4) and 7 (`columns` = 12 / span, only
   exceptions carry a span).
4. `orderKeys()` drops keys missing from the defaults: section 5 (step 3).
5. Stale values while a lookup is pending: section 6 (render contract).
6. Option A stacking at the phone breakpoint is new for most cards; B changes only multi-row groups: sections 4.6 and 11.
7. Option B had no validation contract: section 5.
8. One drag axis per root; popout must not register `onDrop` twice: section 4.3.
9. v1 keyed cells lost their card: section 4.2.
10. The pilot example made `buyerReference` full width: section 6.
11. The own card test deleted before saving; titles with markup: section 9.

## 11. Open question for the owner

**On the phone, in which order do the fields of a multi-column card stack?** Your two answers pull apart: "Na
telefonu by se drželo pořadí sloupců" (keep the column order) and "full width field taky přes p12 poloviční přes p6"
(widths per field as today). Section 4.6 shows both:

- **A. Width per field (s12 / s6 / s4 ...), phone stacks in row order** (E-mail, Phone, Notes; IBAN, BIC, VAT no.,
  Customer no.). Same as the details today on desktop and phone; sweeps keep every detail's look unchanged; any width
  per field.
- **B. Column groups with full-width fields between them, phone stacks column by column** (IBAN, VAT no., BIC,
  Customer no.). Keeps "column order" on the phone, but widths are per group, not per field (no 1/3 next to 2/3), the
  rows of the columns don't line up, and the sweeps change the phone order of every converted card with more than one
  row of side-by-side fields.

**Recommendation: A.** It is the width model you named (p12 / p6), it is what every detail does on the phone today, and
in our cards the fields side by side are pairs that belong together (IBAN | BIC), so row order reads right.
