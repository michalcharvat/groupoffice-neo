# Journal — neo core

What happened and why in the neo web client core: incidents, investigations, verdicts.
Code changes are in CHANGELOG-neo.md; current rules in docs/neo-*.md; open work on the session board.

## 2026-12-16 — Touch scrollbar of lists was a 40px bar over the rows
- **Where:** dev :8027, phone view (address book list, contact detail)
- **Refs:** cbeee1e284 · [neo-core-components.md: Touch scrollbars](neo-core-components.md#touch-scrollbars-2026-12-16)
- **Cause:** neo.mjs gives `.neo-grid-vertical-scrollbar` 40px on `body.neo-has-touch` as a grab bar; it overlays the row end and took taps on the row ⋮. A first override missed because `neo-theme-go` is on `<body>`, not below it.
- **Done:** 16dp grid bar with `pointer-events: none`; native scrollers (detail, editors, textareas) the same 16dp look so lists and details match (the native overlay bar on the detail was too thin).
- **Not done:** pure native scrollbars everywhere: once any `::-webkit-scrollbar` rule applies (the framework has them for the grid bar on touch) Chrome draws a custom bar, so a native look is unreachable there. Keeping the grid bar draggable (owner chose `pointer-events: none`; draggable would need room for the bar: the last column padded or a separate gutter). Firefox, iOS Safari native bars, FilePreview iframe (Codex review P3).
