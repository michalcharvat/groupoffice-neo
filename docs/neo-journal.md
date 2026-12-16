# Journal — neo core

What happened and why in the neo web client core: incidents, investigations, verdicts.
Code changes are in CHANGELOG-neo.md; current rules in docs/neo-*.md; open work on the session board.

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
