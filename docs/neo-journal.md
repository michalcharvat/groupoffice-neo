# Journal — neo core

What happened and why in the neo web client core: incidents, investigations, verdicts.
Code changes are in CHANGELOG-neo.md; current rules in docs/neo-*.md; open work on the session board.

## 2026-12-17 — Data layer: neo reads 20-80× more data than GO 26 after a change
- **Where:** `src/data/JmapStore.mjs` (stateChange → `pushReload()`), `src/jmap/Client.mjs`; measured on contacts in a go-cards instance, GO 26 `?webclient=classic` vs neo
- **Refs:** [neo-runtime-diff-core.md](neo-runtime-diff-core.md) (card 20261217-105128, d40cbd503e) · cards 20261217-110740 (patch own updates), 20261217-120825 (one push stream)
- **Measured** (entities read after the trigger, 26 / neo): own update 0 / 84, own create 2 / 88, delete 0 / 40, foreign change 3 / 42 (8.6 kB / 37.4 kB), page 2 scrolled 2 / 57, module hidden 3 while hidden / 0 while hidden and 43 on return. Selection kept in both; scroll position not proven.
- **Cause:** (1) neo does not ask what changed: a state change of a watched type reloads the whole page, where 26 calls `Entity/changes` and gets the few changed ids; (2) no shared entity cache: every reload is `query` + `get` of all rows of the page, where 26 queries ids and gets only uncached or changed ones from GOUI `JmapDataSource`; (3) an own save is not recognised: neo reloads after the save and again 4-5 s later on the push of that same save (84 = 2 × ~42), where 26's `DataSourceStore.onDSChange` patches the row (`isOwnChange` / `applyPatches`) and loads nothing.
- **Why it happened:** `JmapStore` (8ca06e6f1a, 2026-10-15) was ported from the ExtJS `go.data.Store` / `EntityStore`, which in GO 26 are thin wrappers over GOUI `JmapDataSource`; the GOUI logic (IndexedDB cache 2023, hidden-store postponement 2026-09-25, own-update patch 2026-10-08) was never read, and "reload the page on any change" was chosen as always correct without measuring its cost. `docs/neo-core-map.md` did not list the GOUI core at all until 2026-12-17.
- **Correction:** the assumption that GO 26 ExtJS dialogs send no `ifInState` (`EntityStore.js:251` commented out) did not hold: every traced 26 contact save sent it.
- **Decision (owner):** reduce the traffic. Order: own update patch + skip the own-save push reload (20261217-110740), one push stream (20261217-120825), then `Entity/changes` + `get` of only the changed ids for foreign changes (needs only the last state per type, not an IndexedDB cache). A full shared entity cache is not planned until these are measured.

## 2026-12-16 — Phone list on neo.mjs 14.2: compatibility check
- **Where:** `src/list/PhoneList.mjs`, card container, notes on a phone, `#dev/mobilelist`
- **Refs:** [neo-core-components.md: Phone list](neo-core-components.md#phone-list-gogridgridpanel-phonelist-golistlisttile-2026-12-16)
- **Broken on 14.2:** `selection.ListModel` delegates its click by the item selector, not `getInteractiveItemIndex()`, so a tap on an open swipe row selected the row (closing it was fine). Fixed: PhoneList defaults to `GO.list.ListModel`; unit test and both phone specs fail without it.
- **Checked, unchanged on 14.2:** `list/Buffered.mjs` (items, mountedRange, createItems event, getSlotId, onStoreRecordChange), `component.parent`, the grid container's `items` / `add()` (ariaWrapper, scrollbars), Viewport `monitorSize` + `resize`, `scrollEdge` (fired by `grid.View`, relayed to the body that GridPanel listens on). The phone code uses no `focus()`, no `body.createViewData()`, no cell `left`, no menu `checked`. Specs `notes.spec.mjs`, `notesPhone.spec.mjs`, `e2e/mobileList.spec.mjs` pass at 390px with touch; scroll loading ran (50 → more of 101 contacts).
- **Spec flake (not this fix):** a CDP touch swipe (`Input.dispatchTouchEvent`) about 1 in 25 opens nothing, and now and then a row ends up selected around the swipe though no tap-on-open-row selects it (48 traced swipe + tap cycles selected nothing). The specs retry the swipe (`toPass`) and clear the selection right before the tap; still red without GO.list.ListModel. Whether a real finger swipe can select a row this way was not checked on a device.
- **Not checked:** `e2e/gridHideHeaders.spec.mjs` (failed already on 14.1); deep link highlight on a phone (known, not 14.2).

## 2026-12-16 — Phone list (GridPanel phoneList, ListTile): neo.mjs internals it relies on
- **Where:** `src/list/PhoneList.mjs`, `src/list/ListTile.mjs`, `GridPanel.initPhoneList()`, notes
- **Refs:** [neo-core-components.md: Phone list](neo-core-components.md#phone-list-gogridgridpanel-phonelist-golistlisttile-2026-12-16)
- **Relies on (check on a neo.mjs upgrade, 14.2 is coming):** `Neo.list.Buffered` pooled rows (`items`, `mountedRange`, `createItems()` and its `createItems` event, `onStoreRecordChange()`, `selectItem()`, `itemConfig` rebinding with `set(…, true)`, so a same-record rebind fires no afterSetRecord); `component.parent` of a pooled row = the list; neo grid container `add()` of an extra item next to `ariaWrapper` / scrollbars (hidden by CSS `go-grid-phone`); viewport `monitorSize` + `resize`. No `focus()` call, nothing of the grid Body buffering. SwipeActions as before (`getBinding()`, `getBoundRecord()`, `getSlotId()`).
- **Codex review:** fixed navigate firing before the async selection, `decodeEntities()` throwing on an out-of-range entity (`&#1114112;` broke a tile), disabled rows, a stale viewport rect, an empty store swap. Rejected: hiding swipe Delete on read-only notes (the server refuses, the error shows), the demo's English labels (dev demo). Open: a deep link selecting another note while on a phone doesn't move the list's highlight (selectRow() fires no selectionChange).
- **Pre-existing:** `e2e/gridHideHeaders.spec.mjs` dev table demo fails on this branch (first row 11px below the grid top); grids without phoneList run none of the new code.

## 2026-12-16 — Touch scrollbar of lists was a 40px bar over the rows
- **Where:** dev :8027, phone view (address book list, contact detail)
- **Refs:** cbeee1e284 · [neo-core-components.md: Touch scrollbars](neo-core-components.md#touch-scrollbars-2026-12-16)
- **Cause:** neo.mjs gives `.neo-grid-vertical-scrollbar` 40px on `body.neo-has-touch` as a grab bar; it overlays the row end and took taps on the row ⋮. A first override missed because `neo-theme-go` is on `<body>`, not below it.
- **Done:** 16dp grid bar with `pointer-events: none`; native scrollers (detail, editors, textareas) the same 16dp look so lists and details match (the native overlay bar on the detail was too thin).
- **Not done:** pure native scrollbars everywhere: once any `::-webkit-scrollbar` rule applies (the framework has them for the grid bar on touch) Chrome draws a custom bar, so a native look is unreachable there. Keeping the grid bar draggable (owner chose `pointer-events: none`; draggable would need room for the bar: the last column padded or a separate gutter). Firefox, iOS Safari native bars, FilePreview iframe (Codex review P3).
