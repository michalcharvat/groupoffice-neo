# neo module CSS audit, round 2 (2026-12-19)

Rule: modules compose core components and don't style their own screens (`docs/neo-code-style.md`, "Modules compose,
core styles"). Fix a look once in core, then sweep every module that styled it itself.

## The allowlist and its check

`www/views/neo/module-css-allowlist.json` decides which rules a module's `views/neo/*.css` may keep:

- `keep`: `{"<package>/<module>/views/neo/<file>.css": {"<selector>": "<reason>"}}`, rule by rule, or `{"*": "<reason>"}`
  for a sheet the owner accepted whole (sf chat, mediaplayer, webrtc, workspaces, aiinstructions; 2026-12-15).
  A selector is written as in the sheet, comments removed, whitespace collapsed; a rule in `@media` / `@container` /
  `@supports` is `"<prelude> | <selector>"`, `@keyframes x` its prelude.
- `pending`: `{"<sheet>": {"max": N, "reason": "…"}}`: a sheet with an open sweep card holds at most N rules that are not
  kept. A sweep lowers `max` (or removes the entry); it is never raised.

`www/views/neo/buildScripts/auditModuleCss.mjs` checks the sheets (`tests/auditModuleCss.test.mjs` runs it on this
repository's sheets, stale keeps fail too):

```sh
# from www/views/neo: check this repository's module sheets
node buildScripts/auditModuleCss.mjs
# check the sf and amd neo checkouts against the same allowlist
node buildScripts/auditModuleCss.mjs sf=$HOME/Projects/groupoffice26-neo-sf amd=$HOME/Projects/groupoffice26-neo-amd
```

A sweep card of sf or amd edits the allowlist here (neo-ui) in the same round: a KEEP it adds needs the owner's
acceptance, a swept sheet lowers its `max`.

## Counts (rules, before → after this card)

| Sheet | Before | After | Note |
|---|---|---|---|
| legacy/summary style.css | 32 | 0 (deleted) | theme `src/apps/go/legacy/summary/{StartPage,Portlet,NotePortlet}.scss`; empty tabs `GO.component.EmptyState`; news text `go-hint`; feeds form: core dialog padding |
| legacy/files style.css | 29 | 0 (deleted) | theme `src/apps/go/legacy/files/view/{Main,FileDetail,ThumbsPanel,TemplateDialog}.scss`; name cells `ColumnRenderers.iconText`; quota `fillBarHtml()`; lock / expired `go-danger`; drop outline: core `_drag-drop.scss`; dialog forms: core dialog padding, error line `.go-dialog-body > .go-form-error` (`_layout.scss`) |
| community/notes | 4 | 4 pending | not audited |
| community/syncfusion | 6 | 4 kept, 2 pending | editor host = third-party surface |
| sf (16 sheets) | 522 | 233 kept, 289 pending | dashboard 27 / presenter 9 / tours 10 + tour-player 23 kept after the sweep |
| amd (13 sheets) | 278 | 46 kept, 232 pending | resthours 30, formbuilder 9, iot 7 kept after the sweep |

The core piece "Portlet" (sf plan N1) is done here: the portlet look is the theme-wide `go/shared/_portlet.scss`
(`go-portlet`, `go-portlet-header`, `go-portlet-title`, `go-portlet-body`), sf/dashboard widgets take those classes.
It sat in `legacy/summary/Portlet.scss` first, which neo loads only with the summary module's Portlet class: a board
opened before the start page drew its widgets without the card (moved by the sf sweep, 2026-12-20).

## Order of work

1. Core card (neo-ui): the new core pieces of both plans below (sf N2–N8, amd N1–N10; deduplicate: `go-ellipsis`,
   `go-icon-inline`, `go-pad` anywhere, item list / stat extras).
   **Done 2026-12-20**: docs/neo-core-components.md "Round 2 pieces" (demo `#dev/modulecomponents4`). Where it differs
   from the tables below: sf N7 is `GO.form.IconButtonTrigger` (`icon`, `tipText`, `handler`; `GO.form.IconTrigger` was
   taken by the decorative lead icon); sf N8 is the class `go-hide-phone`, no `insertTopbarItems()` option; sf N5 is
   `markedDays` (Y-m-d strings, `marked` day); sf N6 spans stack below 720px (presenter had 1000px); sf N3 `color` also
   takes a theme hue name (My day purple / blue, owner 2026-12-20), groups are `{heading}` rows, clicks through
   `itemListListeners()`; amd N7 `go-gap` is the existing `go-gap-sm`; amd N10 `commentHtml()` lives in
   `src/detail/cells.mjs` (no CommentsPanel import). CheckList `iconBefore` (owner 2026-12-20, sf/dashboard board list).
   No module sheet changed here, so no `pending` max moved; the sweep cards lower them.
2. One sweep card per package right after it: sf (dashboard, presenter, tours), amd (invoices, resthours, tasks, crew,
   formbuilder, iot). Each lowers its `pending` entries here.
   **amd done 2026-12-20** (card 20261220-000636, amd branch `task/20261220-000636-amd-neo-module-css-round-2-sweep-invoice`):
   invoices 142 → 0, tasks 23 → 0, crew 21 → 0 (sheets deleted), resthours 36 → 30, formbuilder 16 → 9, iot 13 → 7;
   their `pending` entries are gone. Where it differs from the amd tables below: formbuilder's two phone keeps are
   `body.go-phone …` (the sheet had moved off `@media (max-width: 600px)` before this card) and its rule 16 (answer
   rows one per line) is core fieldRow()'s own phone rule; crew's change lines are Scheduler `tone` danger / success,
   the port call band `color` 8E24AA; iot's single value is `statHtml(v, '', {fill: true, tone})`; tasks' message
   attachments keep their FilePreviewWindow links (`a[role=button]` in core `go-comment-attachment` rows, passed
   as commentHtml() `attachments` together with the log lines, which keep their swatches that way); the invoices
   bank picker's text toggles got glyphs so `go-toolbar-compact-md` can shorten them.
   Left for core: `headingHtml()` is styled only inside `go-detail-scroller` / `go-detail-card`, so the invoices
   PaymentOrderReportDialog and DuplicateCompareDialog headings fall back to a plain bold `h4`; `commentHtml()`'s
   `go-comment-text` has no `overflow-wrap` (amd tasks wraps each bubble in `go-html-formatted` for it), and a
   `role=button` anchor (core `go-comment-media` too) lets Space scroll the page as well.
3. Round 3: the sheets still `pending` with "not audited yet".

Open owner decisions: "Open points" at the end.

## sf neo module CSS audit, round 2: dashboard, presenter, tours

Sheets of the sf checkout `/Users/mcharvat/Projects/groupoffice26-neo-sf` (branch `neo`). Rules counted per selector block, rules inside `@media`/`@container` separately, `@keyframes` as one rule (parser: comments stripped, whitespace collapsed). Core references are in the core worktree `www/views/neo` (theme `resources/scss/go/shared/*`, classes `src/*`) and `docs/neo-core-components.md`.

### sf/dashboard/views/neo/style.css

Classes read from dashboard `view/BoardPanel.mjs`, `view/BoardGrid.mjs`, `view/WidgetEditor.mjs`, `view/SqlSourceDialog.mjs`, `form/ParamField.mjs`, `widget/{Base,Kpi,Table,Text,Chart,Sankey}.mjs`, `widget/module/{CalendarAgenda,MonthCalendar,Tasks,MyDay,TicketAgentView}.mjs`. Every class in the sheet is used (dynamic ones: `sf-dashboard-kpi-${tone}` Kpi.mjs:41, `sf-dashboard-sankey-c${n}` Sankey.mjs:130, `sf-dashboard-sorted-*` Table.mjs:110, `sf-dashboard-task-badge-${kind}` Tasks.mjs:340, `sf-dashboard-myday-${name}` MyDay.mjs:226).

Before: **129** rules (CORE-EXISTS 69, DELETE 2, KEEP 27, NEW-CORE 31).

| # | selector | verdict | replacement / reason |
|---|---|---|---|
| 1 | `.sf-dashboard-board-icon.go-icon` | CORE-EXISTS | CheckList `iconField` on the BoardGrid list (`listConfig: {iconField}` with a computed `icon` = `group`/`dashboard`) instead of the itemRenderer `<i>`; note: core shows the icon after the name, classic before |
| 2 | `.sf-dashboard-board .sf-dashboard-board-title` | DELETE | duplicate: the title already has `go-toolbar-heading`, which ends in an ellipsis (`go/shared/_layout.scss` .go-toolbar-heading) |
| 3 | `.sf-dashboard-board` | KEEP | board canvas: positioning context of the absolutely placed resize handles and drag state |
| 4 | `.sf-dashboard-board .sf-dashboard-scroller` | KEEP | board canvas: container-type for the grid's one-column @container query and the canvas background (overflow can go, go-scroll is on it) |
| 5 | `.sf-dashboard-board .sf-dashboard-empty` | CORE-EXISTS | `GO.component.EmptyState` (`icon: 'dashboard'`, `text`) as the `message` item instead of a component with own html |
| 6 | `.sf-dashboard-board .sf-dashboard-empty .go-icon` | CORE-EXISTS | `GO.component.EmptyState` draws the 4.8rem icon (`_layout.scss` .go-empty-state .go-icon) |
| 7 | `.sf-dashboard-board .sf-dashboard-grid` | KEEP | board canvas: CSS grid placed by --sf-columns/--sf-margin (gridstack replacement), layout only |
| 8 | `.sf-dashboard-board .sf-dashboard-cell` | KEEP | board canvas: cell placement by --sf-x/-y/-w/-h, layout only |
| 9 | `@container (max-width: 700px) \| .sf-dashboard-board .sf-dashboard-grid` | KEEP | board canvas: one column below 700px of board width (classic gridstack breakpoint), layout only |
| 10 | `@container (max-width: 700px) \| .sf-dashboard-board .sf-dashboard-cell` | KEEP | board canvas: cells in reading order in the one-column board, layout only |
| 11 | `.sf-dashboard-board .sf-dashboard-editing-grid` | KEEP | board canvas: dotted snap grid in edit mode, drawn from the grid variables |
| 12 | `.sf-dashboard-board .sf-dashboard-dragging` | KEEP | board canvas: the cell being dragged lifted above its neighbours while the pointer moves it |
| 13 | `.sf-dashboard-board .sf-dashboard-resize-handle` | KEEP | board canvas: resize handle hidden outside edit mode |
| 14 | `.sf-dashboard-board .sf-dashboard-editing-grid .sf-dashboard-resize-handle` | KEEP | board canvas: resize corner in edit mode (pointer resize of a cell) |
| 15 | `.sf-dashboard-drag-handle` | KEEP | board canvas: touch-action none so the pointer drag of a widget works on touch screens |
| 16 | `.sf-dashboard-cell .sf-dashboard-widget, .sf-dashboard-preview-body .sf-dashboard-widget, .sf-dashboard-widget-window .sf-dashboard-widget` | NEW-CORE | N1 Portlet: widget card = portlet look (`.go-portlet` card, header, title, body); move summary's `.go-portlet` rules into the theme and give widget/Base.mjs `cls: ['go-portlet']` |
| 17 | `.sf-dashboard-widget-window .sf-dashboard-widget` | NEW-CORE | N1 Portlet: portlet inside a GO.Window (maximised widget) drops shadow and radius |
| 18 | `.sf-dashboard-widget .sf-dashboard-widget-header` | NEW-CORE | N1 Portlet: `go-portlet-header` |
| 19 | `.sf-dashboard-widget .sf-dashboard-widget-title` | NEW-CORE | N1 Portlet: `go-portlet-title` (ellipsis) |
| 20 | `.sf-dashboard-widget .sf-dashboard-widget-content` | CORE-EXISTS | `go-scroll` on the content container (min-height 0 comes with vbox flex) |
| 21 | `.sf-dashboard-widget .sf-dashboard-widget-html` | NEW-CORE | N1 Portlet: the portlet body's flex child shrinks (body owns min-height 0) |
| 22 | `.sf-dashboard-widget-loading` | CORE-EXISTS | `body.isLoading = t('Loading...')` / `withMask(body, t('Loading...'), …)` (src/util/withMask.mjs) instead of opacity .5 |
| 23 | `.sf-dashboard-widget-notice` | CORE-EXISTS | `go-empty-state` markup (`<div class="go-empty-state"><p>…</p></div>`, global in `_layout.scss`) or `GO.component.EmptyState` |
| 24 | `.sf-dashboard-widget-error` | CORE-EXISTS | `GO.component.Notice` `type: 'danger'` (or `.go-notice.go-notice-danger` markup, `_components.scss`) |
| 25 | `.sf-dashboard-widget-error p` | CORE-EXISTS | Notice text (`.go-notice-text`) has no paragraph margin |
| 26 | `.sf-dashboard-widget-retry` | CORE-EXISTS | retry as a core `Button` (`cls: ['go-link-button']`) next to the Notice instead of a raw `<button>`; `addDomListeners` delegate goes |
| 27 | `.sf-dashboard-kpi` | NEW-CORE | N2 stat tile+: `statHtml(value, label, {unit, note, noteTone, noteIcon, fill})`; `fill` centres the tile in a widget body |
| 28 | `.sf-dashboard-kpi-value` | CORE-EXISTS | `statHtml()` `.go-stat-value` (`src/Format.mjs:526`, `_text.scss:109`) |
| 29 | `.sf-dashboard-kpi-unit` | NEW-CORE | N2 stat tile+: `unit` after the value in secondary text |
| 30 | `.sf-dashboard-kpi-trend` | NEW-CORE | N2 stat tile+: `note` line under the value (trend), `noteTone` |
| 31 | `.sf-dashboard-kpi-trend .go-icon` | NEW-CORE | N2 stat tile+: `noteIcon` (trending_up/down) sized to the line |
| 32 | `.sf-dashboard-kpi-good` | CORE-EXISTS | `go-success` (`_text.scss`) or the stat `noteTone: 'success'` |
| 33 | `.sf-dashboard-kpi-bad` | CORE-EXISTS | `go-danger` or `noteTone: 'danger'` |
| 34 | `.sf-dashboard-chart` | KEEP | layout only: the chart's flex child may shrink so the chart resizes with its cell |
| 35 | `.sf-dashboard-table` | CORE-EXISTS | `GO.list.ActionTable` (src/list/ActionTable.mjs: `columns` with `sortable`, `align: 'end'`, `rowCls`, sticky grid header) for the Table widget; SqlSourceDialog test result: `tableHtml(heads, rows, {scroll: true})` (src/detail/cells.mjs:195) |
| 36 | `.sf-dashboard-table th, .sf-dashboard-table td` | CORE-EXISTS | ActionTable / `tableHtml()` cell padding and row lines |
| 37 | `.sf-dashboard-table th` | CORE-EXISTS | ActionTable sortable header (sticky grid header, pointer) |
| 38 | `.sf-dashboard-table .sf-dashboard-num` | CORE-EXISTS | ActionTable column `align: 'end'` / tableHtml `{text, cls: 'r'}` |
| 39 | `.sf-dashboard-table .sf-dashboard-sorted-asc::after` | CORE-EXISTS | ActionTable `sort` header arrow (sortHeader) |
| 40 | `.sf-dashboard-table .sf-dashboard-sorted-desc::after` | CORE-EXISTS | ActionTable `sort` header arrow |
| 41 | `.sf-dashboard-table .sf-dashboard-link-row` | CORE-EXISTS | GridPanel row pointer with `navigateOnRowClick` (ActionTable grid) or a `ColumnRenderers.link` column |
| 42 | `.sf-dashboard-table .sf-dashboard-link-row:hover` | CORE-EXISTS | GridPanel row hover |
| 43 | `.sf-dashboard-text .sf-dashboard-widget-html` | CORE-EXISTS | `cls: ['go-markdown']` on the html component (`go/shared/_content.scss:7`); padding by the portlet body (N1) |
| 44 | `.sf-dashboard-text h1, .sf-dashboard-text h2, .sf-dashboard-text h3` | CORE-EXISTS | `go-markdown` headings |
| 45 | `.sf-dashboard-text p, .sf-dashboard-text ul, .sf-dashboard-text ol` | CORE-EXISTS | `go-markdown` paragraphs and lists |
| 46 | `.sf-dashboard-text pre, .sf-dashboard-text code` | CORE-EXISTS | `go-markdown code` (`_content.scss:26`); consider core `src/Markdown.mjs` instead of the module's markdown.mjs |
| 47 | `.sf-dashboard-widget-editor .sf-dashboard-editor-form` | CORE-EXISTS | `splitView(form, preview, {sideWidth: 440, stateId})` (src/component/splitView.mjs) instead of the hbox; GO.Window pads the form |
| 48 | `.sf-dashboard-widget-editor .sf-dashboard-editor-main` | CORE-EXISTS | same: the form padding comes from the window body / splitView main |
| 49 | `.sf-dashboard-widget-editor .sf-dashboard-preview` | CORE-EXISTS | `splitView()` side (`.go-split-side` border-left, `_layout.scss:152`) |
| 50 | `.sf-dashboard-widget-editor .sf-dashboard-preview-body` | NEW-CORE | N1 Portlet: the preview shows the widget as a portlet, which keeps its own margin in a pane (no host padding) |
| 51 | `.sf-dashboard-widget-editor .sf-dashboard-preview-empty` | CORE-EXISTS | `GO.component.EmptyState` (`icon`, `text`) in the preview body |
| 52 | `.sf-dashboard-widget-editor .sf-dashboard-source-description` | CORE-EXISTS | `go-field-hint` (`_common.scss:168`) under the Data source field |
| 53 | `.sf-dashboard-widget-editor .sf-dashboard-param-label` | CORE-EXISTS | CheckboxGroup `labelText` (its legend) instead of a label component |
| 54 | `.sf-dashboard-widget-editor .sf-dashboard-checklist` | CORE-EXISTS | CheckboxGroup `columns: 2, plain: true` (batch 2) |
| 55 | `.sf-dashboard-widget-editor .sf-dashboard-param-hint` | CORE-EXISTS | `go-hint` for "Nothing to choose from." |
| 56 | `.sf-dashboard-widget-editor .sf-dashboard-param-row` | CORE-EXISTS | `fieldRow([sortBy, sortDir])` (src/form/fieldRow.mjs) instead of the hbox with own gap |
| 57 | `.sf-dashboard-widget-editor > .go-form-error, .sf-dashboard-widget-editor .go-form-error` | NEW-CORE | N4 pre-line: core `.go-form-error` keeps line breaks (white-space: pre-line); padding from the window body |
| 58 | `.sf-dashboard-widget .sf-dashboard-agenda-pager, .sf-dashboard-widget .sf-dashboard-tasks-add` | CORE-EXISTS | Toolbar `cls: ['go-border-bottom']`; core toolbar gap dp(8) |
| 59 | `.sf-dashboard-widget .sf-dashboard-agenda-page` | CORE-EXISTS | `go-toolbar-title` (ellipsis, batch 1) / `go-toolbar-text`; min-width by `style` config if needed |
| 60 | `.sf-dashboard-widget-content:is(.sf-dashboard-agenda, .sf-dashboard-month, .sf-dashboard-tasks, .sf-dashboard-myday) .sf-dashboard-widget-html` | NEW-CORE | N3 itemListHtml: the list carries its own inset and font size (no rule on the html host) |
| 61 | `.sf-dashboard-widget :is(.sf-dashboard-agenda-list, .sf-dashboard-tasks-list, .sf-dashboard-myday-body ul)` | NEW-CORE | N3 itemListHtml: `.go-item-list` resets ul |
| 62 | `.sf-dashboard-widget .sf-dashboard-agenda-day` | NEW-CORE | N3 itemListHtml: group heading row (`{heading}` like cellsHtml) |
| 63 | `.sf-dashboard-widget .sf-dashboard-agenda-list li` | NEW-CORE | N3 itemListHtml: row: flex, gap, divider line |
| 64 | `.sf-dashboard-widget .sf-dashboard-agenda-time` | NEW-CORE | N3 itemListHtml: `lead` column (time), secondary colour, no wrap |
| 65 | `.sf-dashboard-widget :is(.sf-dashboard-agenda-body, .sf-dashboard-task-body, .sf-dashboard-myday-main)` | NEW-CORE | N3 itemListHtml: main column (title + secondary line), wraps anywhere |
| 66 | `.sf-dashboard-widget :is(.sf-dashboard-agenda-meta, .sf-dashboard-task-meta, .sf-dashboard-myday-account, .sf-dashboard-myday-meta)` | NEW-CORE | N3 itemListHtml: secondary line (`sub`) in secondary text, small |
| 67 | `.sf-dashboard-widget :is(.sf-dashboard-agenda, .sf-dashboard-month, .sf-dashboard-tasks, .sf-dashboard-myday) .sf-dashboard-link-row` | NEW-CORE | N3 itemListHtml: clickable row (`data`, pointer) |
| 68 | `.sf-dashboard-widget :is(.sf-dashboard-agenda, .sf-dashboard-month) li.sf-dashboard-link-row:hover` | NEW-CORE | N3 itemListHtml: clickable row hover |
| 69 | `.sf-dashboard-widget .sf-dashboard-agenda-list li.sf-dashboard-agenda-colored` | NEW-CORE | N3 itemListHtml: `color` accent: 4px left bar from a hex colour (hexColor() filtered) |
| 70 | `.sf-dashboard-widget :is(.sf-dashboard-agenda-open, .sf-dashboard-myday-compose)` | NEW-CORE | N3 itemListHtml: row `action` button (as cellHtml `{action}`, reuse `.go-cell-action` look) |
| 71 | `.sf-dashboard-widget :is(.sf-dashboard-agenda-open, .sf-dashboard-myday-compose):hover` | NEW-CORE | N3 itemListHtml: action hover |
| 72 | `.sf-dashboard-widget :is(.sf-dashboard-agenda-open, .sf-dashboard-myday-compose) .go-icon` | NEW-CORE | N3 itemListHtml: action icon size |
| 73 | `.sf-dashboard-table tr.sf-dashboard-overdue td` | CORE-EXISTS | ActionTable / GridPanel `rowCls: r => overdue ? 'go-row-danger' : null` (TicketAgentView.rowCls returns the core class) |
| 74 | `.sf-dashboard-widget .sf-dashboard-tasks-list li` | NEW-CORE | N3 itemListHtml: task rows are item list rows |
| 75 | `.sf-dashboard-widget .sf-dashboard-task-check` | CORE-EXISTS | `.go-check` markup (`_common.scss:77`) as the row `lead` instead of a native checkbox |
| 76 | `.sf-dashboard-widget .sf-dashboard-task-check:disabled` | CORE-EXISTS | `.go-check` disabled state / no click handler on a disabled row |
| 77 | `.sf-dashboard-widget :is(.sf-dashboard-tasks, .sf-dashboard-myday) span.sf-dashboard-link-row:hover, .sf-dashboard-widget .sf-dashboard-myday li.sf-dashboard-link-row:hover .sf-dashboard-myday-subject` | CORE-EXISTS | `routeLink(route, escapeHtml(title))` for the task/birthday/mail title (`go-route-link`, underline on hover) |
| 78 | `.sf-dashboard-widget .sf-dashboard-task-done .sf-dashboard-task-title` | CORE-EXISTS | `<s class="go-muted">` for a done task title |
| 79 | `.sf-dashboard-widget .sf-dashboard-task-badge` | CORE-EXISTS | `statusHtml(text, tone, {chip: true})` (src/Format.mjs:487) |
| 80 | `.sf-dashboard-widget .sf-dashboard-task-badge-overdue` | CORE-EXISTS | statusHtml tone `danger` |
| 81 | `.sf-dashboard-widget .sf-dashboard-task-badge-today` | CORE-EXISTS | statusHtml tone `success` |
| 82 | `.sf-dashboard-widget .sf-dashboard-task-badge-tomorrow` | CORE-EXISTS | statusHtml tone `warning` |
| 83 | `.sf-dashboard-widget .sf-dashboard-myday-section` | CORE-EXISTS | `GO.detail.Card` per section (`title`, collapsible, `stateId` keeps collapsed) instead of hand-built sections |
| 84 | `.sf-dashboard-widget .sf-dashboard-myday-section.sf-dashboard-myday-birthday` | NEW-CORE | N3 itemListHtml: `color` accent on the birthday rows (or drop the tint: owner) |
| 85 | `.sf-dashboard-widget .sf-dashboard-myday-section.sf-dashboard-myday-mail` | NEW-CORE | N3 itemListHtml: `color` accent on the mail rows (or drop the tint: owner) |
| 86 | `.sf-dashboard-widget .sf-dashboard-myday-head` | CORE-EXISTS | GO.detail.Card header (title row, collapse tool) |
| 87 | `.sf-dashboard-widget .sf-dashboard-myday-toggle` | CORE-EXISTS | GO.detail.Card collapse tool |
| 88 | `.sf-dashboard-widget .sf-dashboard-myday-section.collapsed .sf-dashboard-myday-toggle` | CORE-EXISTS | GO.detail.Card collapsed state |
| 89 | `.sf-dashboard-widget .sf-dashboard-myday-section.collapsed .sf-dashboard-myday-body` | CORE-EXISTS | GO.detail.Card collapsed body |
| 90 | `.sf-dashboard-widget .sf-dashboard-myday-count` | CORE-EXISTS | count in the Card title (`Birthdays (3)`) or `statusHtml(n, 'neutral', {chip: true})` |
| 91 | `.sf-dashboard-widget .sf-dashboard-myday li` | NEW-CORE | N3 itemListHtml: my day rows |
| 92 | `.sf-dashboard-widget .sf-dashboard-myday-when` | NEW-CORE | N3 itemListHtml: `trailing` (date) in secondary text, no wrap |
| 93 | `.sf-dashboard-widget .sf-dashboard-myday-when.today` | CORE-EXISTS | `go-success` + `<strong>` in the trailing text |
| 94 | `.sf-dashboard-widget .sf-dashboard-month-grid` | CORE-EXISTS | `GO.component.DatePicker` (`showWeekNbs: false`) instead of the hand-built month grid |
| 95 | `.sf-dashboard-widget .sf-dashboard-month-wd` | CORE-EXISTS | DatePicker weekday header |
| 96 | `.sf-dashboard-widget .sf-dashboard-month-day` | CORE-EXISTS | DatePicker day cells |
| 97 | `.sf-dashboard-widget .sf-dashboard-month-day:hover` | CORE-EXISTS | DatePicker hover |
| 98 | `.sf-dashboard-widget .sf-dashboard-month-day:disabled` | CORE-EXISTS | DatePicker (no disabled days needed) |
| 99 | `.sf-dashboard-widget .sf-dashboard-month-day.sf-dashboard-month-out` | CORE-EXISTS | DatePicker days of other months |
| 100 | `.sf-dashboard-widget .sf-dashboard-month-day.sf-dashboard-month-busy` | NEW-CORE | N5 DatePicker dayCls: mark busy days (`dayCls: date => busy ? 'go-day-marked' : null` or `markedDays`) |
| 101 | `.sf-dashboard-widget .sf-dashboard-month-day.sf-dashboard-month-today` | CORE-EXISTS | DatePicker today |
| 102 | `.sf-dashboard-widget .sf-dashboard-month-day.sf-dashboard-month-picked` | CORE-EXISTS | DatePicker selected day |
| 103 | `.sf-dashboard-widget .sf-dashboard-month-day.sf-dashboard-month-today.sf-dashboard-month-picked` | CORE-EXISTS | DatePicker today + selected |
| 104 | `.sf-dashboard-widget .sf-dashboard-month-none` | CORE-EXISTS | `go-hint` "No appointments" (or the item list's empty text) |
| 105 | `.sf-dashboard-widget .sf-dashboard-sankey` | KEEP | Sankey SVG surface (module-drawn chart): size and clipping |
| 106 | `.sf-dashboard-widget .sf-dashboard-sankey svg` | KEEP | Sankey SVG surface: svg as block |
| 107 | `.sf-dashboard-widget .sf-dashboard-sankey-band` | KEEP | Sankey SVG surface: band fill opacity |
| 108 | `.sf-dashboard-widget .sf-dashboard-sankey-band:hover` | KEEP | Sankey SVG surface: band hover |
| 109 | `.sf-dashboard-widget .sf-dashboard-sankey-label` | KEEP | Sankey SVG surface: label text with a halo, from theme tokens |
| 110 | `.sf-dashboard-widget .sf-dashboard-sankey-name` | KEEP | Sankey SVG surface: node name weight |
| 111 | `.sf-dashboard-widget .sf-dashboard-sankey-value` | KEEP | Sankey SVG surface: value text colour |
| 112 | `.sf-dashboard-widget .sf-dashboard-sankey-message` | CORE-EXISTS | `go-empty-state` markup / `go-hint` |
| 113 | `.sf-dashboard-sankey-c0` | KEEP | Sankey SVG surface: series colour 0 (data palette; could take the --hue-* tokens BasicChart uses) |
| 114 | `.sf-dashboard-sankey-c1` | KEEP | Sankey SVG surface: series colour 1 |
| 115 | `.sf-dashboard-sankey-c2` | KEEP | Sankey SVG surface: series colour 2 |
| 116 | `.sf-dashboard-sankey-c3` | KEEP | Sankey SVG surface: series colour 3 |
| 117 | `.sf-dashboard-sankey-c4` | KEEP | Sankey SVG surface: series colour 4 |
| 118 | `.sf-dashboard-sankey-c5` | KEEP | Sankey SVG surface: series colour 5 |
| 119 | `.sf-dashboard-sankey-c6` | KEEP | Sankey SVG surface: series colour 6 |
| 120 | `.sf-dashboard-sankey-c7` | KEEP | Sankey SVG surface: series colour 7 |
| 121 | `.sf-dashboard-sql-dialog .sf-dashboard-sql textarea` | CORE-EXISTS | `GO.form.CodeField` (`mode: 'sql'`) instead of a TextArea with monospace |
| 122 | `.sf-dashboard-sql-dialog .sf-dashboard-sql-help` | CORE-EXISTS | `go-hint` on the help component |
| 123 | `.sf-dashboard-sql-dialog .sf-dashboard-sql-help p` | CORE-EXISTS | render the help as Markdown with `cls: ['go-markdown']` (paragraph margins) |
| 124 | `.sf-dashboard-sql-dialog .sf-dashboard-sql-code` | CORE-EXISTS | `go-markdown code` for the table/column names |
| 125 | `.sf-dashboard-sql-dialog .sf-dashboard-sql-test` | CORE-EXISTS | `cls: ['go-scroll'], style: {maxHeight: '26rem'}` (config) or `tableHtml(…, {scroll: true})` |
| 126 | `.sf-dashboard-sql-dialog .sf-dashboard-sql-value` | CORE-EXISTS | `statHtml(value, t('Value'))` |
| 127 | `.sf-dashboard-sql-dialog .sf-dashboard-sql-count` | CORE-EXISTS | `go-hint` for the row count |
| 128 | `.sf-dashboard-sql-dialog .sf-dashboard-sql-error` | NEW-CORE | N4 pre-line: `go-form-error` (or Notice danger) keeping line breaks |
| 129 | `.sf-dashboard-sql-dialog .sf-dashboard-sql-test-bar` | DELETE | duplicate: core toolbar gap dp(8) (the bar is a Toolbar) |

After: **27** rules (KEEP only).

### sf/presenter/views/neo/style.css

Classes read from presenter `view/PresenterView.mjs` (blocks 160, empty 391, card 420, error 433/466, note 450), `outputs/outputHtml.mjs` (agenda 110-132, kpi 148-166, calendar 314-362), `outputs/CalendarOutput.mjs`, `view/ParamBar.mjs` (FormContainer hbox, not a Toolbar), `view/BlockEditor.mjs:281` (`pr-bad` toggle), `view/PresenterDialog.mjs:218`.

Before: **37** rules (CORE-EXISTS 14, KEEP 9, NEW-CORE 14).

| # | selector | verdict | replacement / reason |
|---|---|---|---|
| 1 | `.pr-blocks` | CORE-EXISTS | `go-card-row` (wrap, gap; `_components.scss:148`) with `go-scroll` |
| 2 | `.pr-block` | CORE-EXISTS | `go-card-row > *` has min-width 0 |
| 3 | `.pr-blocks > .pr-w-full` | NEW-CORE | N6 card-row spans: `go-card-full` child of `go-card-row` (flex-basis 100%) instead of !important |
| 4 | `.pr-blocks > .pr-w-half` | NEW-CORE | N6 card-row spans: `go-card-half` (two per row, stacked when narrow) |
| 5 | `.pr-blocks > .pr-w-third` | NEW-CORE | N6 card-row spans: `go-card-third` |
| 6 | `@container (max-width: 1000px) \| .pr-blocks > .pr-w-half, .pr-blocks > .pr-w-third` | NEW-CORE | N6 card-row spans: the row is its own inline-size container and stacks halves/thirds below its breakpoint |
| 7 | `.go-presenter-view` | NEW-CORE | N6 card-row spans: container-type moves to the core row; PresenterView drops it |
| 8 | `.pr-empty` | CORE-EXISTS | EmptyState in the go-card-row fills the row (`> *` flex 1 1 24rem); the vbox wrapper keeps `flex: 1` |
| 9 | `.pr-error` | CORE-EXISTS | `GO.component.Notice` `type: 'danger'` (`text` keeps line breaks once N4 lands) |
| 10 | `.pr-pre-line, .pr-pre-line p, .pr-pre-line.go-grid-empty::after` | NEW-CORE | N4 pre-line: `go-pre-line` text class; EmptyState text and grid `emptyText` keep `\n` (BlockEditor sourceSummary, PresenterDialog block list, empty state) |
| 11 | `.pr-note` | CORE-EXISTS | `go-hint` (truncated note, "No data", table totals) |
| 12 | `.pr-kpi-tiles` | NEW-CORE | N2 stat tile+: `statsHtml(tiles)` / `.go-stat-row` wrapping tiles (min 14rem) |
| 13 | `.pr-kpi-tile` | CORE-EXISTS | `statHtml(value, label)` tile (`.go-stat`, Format.mjs:526) |
| 14 | `.pr-kpi-label` | CORE-EXISTS | `.go-stat-label` |
| 15 | `.pr-kpi-value` | CORE-EXISTS | `.go-stat-value` |
| 16 | `.pr-kpi-delta` | NEW-CORE | N2 stat tile+: `note` line with `noteTone` (delta ▲/▼) |
| 17 | `.pr-good` | CORE-EXISTS | `go-success` |
| 18 | `.pr-bad` | CORE-EXISTS | `go-danger` (also BlockEditor.setColumnsHint toggles `go-danger` instead of `pr-bad`) |
| 19 | `.pr-agenda-group` | NEW-CORE | N3 itemListHtml: group heading (day / week) |
| 20 | `.pr-agenda-row` | NEW-CORE | N3 itemListHtml: row with `color` accent bar |
| 21 | `.pr-agenda-time` | NEW-CORE | N3 itemListHtml: `lead` (time) |
| 22 | `.pr-agenda-text` | NEW-CORE | N3 itemListHtml: main column |
| 23 | `.pr-agenda-title` | NEW-CORE | N3 itemListHtml: title |
| 24 | `.pr-agenda-sub` | NEW-CORE | N3 itemListHtml: `sub` secondary line |
| 25 | `.pr-cal-title` | CORE-EXISTS | `go-toolbar-title` / `go-toolbar-text` on the period title |
| 26 | `.pr-cal-wrap` | CORE-EXISTS | `go-scroll` on the grid wrapper |
| 27 | `.pr-cal` | KEEP | calendar output: month event grid renderer (single user; core builds one when a second module needs it, as SlotMatrix) |
| 28 | `.pr-cal th` | KEEP | calendar output: weekday header cells of the month grid |
| 29 | `.pr-cal td.pr-cal-day` | KEEP | calendar output: day cell size and clipping |
| 30 | `.pr-cal-week td.pr-cal-day` | KEEP | calendar output: taller day cells in the week view |
| 31 | `.pr-cal-other` | KEEP | calendar output: days outside the month |
| 32 | `.pr-cal-today .pr-cal-num` | KEEP | calendar output: today's day number |
| 33 | `.pr-cal-num` | KEEP | calendar output: day number |
| 34 | `.pr-cal-ev` | KEEP | calendar output: event chip in a day cell, colour bar from the data |
| 35 | `.pr-cal-more` | KEEP | calendar output: "+n more" line in a day cell |
| 36 | `.go-presenter-param-bar` | CORE-EXISTS | `fieldRow(items)` / `go-field-row` on ParamBar (wrapping fields with core gap) instead of an hbox with own gap |
| 37 | `.go-presenter-param-label` | CORE-EXISTS | `go-toolbar-text` / field `labelText` with `labelPosition: 'inline'` instead of a label component |

After: **9** rules (KEEP only).

### sf/tours/views/neo/style.css

Classes read from tours `view/SelectorField.mjs` (trigger baseCls 67/88), `view/TourDialog.mjs` (274/284 `sf-tours-hidden`), `addon/TourAuthoring.mjs` (main-thread picker DOM 139-218, body class 176/184), `Extension.mjs:36` (top-bar help button).

Before: **14** rules (CORE-EXISTS 1, KEEP 10, NEW-CORE 3).

| # | selector | verdict | replacement / reason |
|---|---|---|---|
| 1 | `.neo-theme-go .neo-input-wrapper .neo-field-trigger.sf-tours-trigger-overlay::before` | NEW-CORE | N7 icon trigger: core trigger taking a Material glyph by config (`icon: 'touch_app'`), so no per-class `::before` content rule |
| 2 | `.neo-theme-go .neo-input-wrapper .neo-field-trigger.sf-tours-trigger-helper::before` | NEW-CORE | N7 icon trigger: `icon: 'pan_tool'` |
| 3 | `.sf-tours-dialog.sf-tours-hidden, body.sf-tours-picking .sf-tours-dialog` | CORE-EXISTS | neo Component `hideMode: 'visibility'` + `hidden = true/false` on the TourDialog around test play and around `pickElement()` (SelectorField awaits it) instead of a body class rule; verify a neo Dialog honours hideMode |
| 4 | `.sf-tours-picker-overlay` | KEEP | element picker: main-thread addon overlay over the whole page, outside any neo component |
| 5 | `.sf-tours-picker-ring` | KEEP | element picker: ring around the element under the pointer (addon DOM) |
| 6 | `.sf-tours-picker-ring.sf-tours-picker-fragile` | KEEP | element picker: ring colour for a fragile selector (addon DOM) |
| 7 | `.sf-tours-picker-bar, .sf-tours-pick-helper` | KEEP | element picker: floating bars the main-thread addon appends to body (no core component can render there) |
| 8 | `.sf-tours-picker-bar` | KEEP | element picker: hint bar position (addon DOM) |
| 9 | `.sf-tours-pick-helper` | KEEP | element picker: draggable helper box position (addon DOM) |
| 10 | `.sf-tours-pick-helper-header` | KEEP | element picker: helper box drag header (addon DOM) |
| 11 | `.sf-tours-pick-done` | KEEP | element picker: Done button inside the addon DOM |
| 12 | `.sf-tours-pick-instructions` | KEEP | element picker: instructions line (addon DOM) |
| 13 | `.sf-tours-pick-hover` | KEEP | element picker: live selector line (addon DOM) |
| 14 | `@media (max-width: 576px) \| .neo-theme-go .go-topbar .sf-tours-help` | NEW-CORE | N8 top-bar item phone-hidden: `insertTopbarItems([... {phoneHidden: true}])` or cls `go-hide-phone` in MainView.scss |

After: **10** rules (KEEP only).

### sf/tours/views/neo/tour-player.css

Loaded only by the main-thread addon `addon/TourPlayer.mjs:10` (`themeCss`, injected after `extjs3/vendor/shepherd.css` at 205); it styles Shepherd.js 11 DOM (bubble, arrow, overlay, highlight on foreign elements) and addon-built markup (`targetNotFound()` 647-654). Justified KEEP as a whole: third-party widget internals outside neo components. Rules 1/18 (`.shepherd-modal-overlay-container`) and 2/5 (`.shepherd-element`) repeat a selector, so the allowlist has 21 keys for 23 rules; merging each pair in the sheet would make it 1:1.

Before: **23** rules (KEEP 23).

| # | selector | verdict | replacement / reason |
|---|---|---|---|
| 1 | `.shepherd-modal-overlay-container` | KEEP | Shepherd modal overlay stacking and dim (third-party DOM); rules 1 and 18 share this selector |
| 2 | `.shepherd-element` | KEEP | Shepherd bubble stacking and look (third-party DOM); rules 2 and 5 share this selector |
| 3 | `.shepherd-element.sf-tours-inside` | KEEP | Shepherd "inside" placement: overrides Floating UI inline styles |
| 4 | `.shepherd-element.sf-tours-inside .shepherd-arrow` | KEEP | Shepherd "inside" placement: no arrow |
| 5 | `.shepherd-element` | KEEP | Shepherd bubble stacking and look (third-party DOM); rules 2 and 5 share this selector |
| 6 | `.shepherd-has-title .shepherd-content .shepherd-header` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 7 | `.shepherd-has-title .shepherd-content .shepherd-title` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 8 | `.shepherd-element .shepherd-content .shepherd-text` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 9 | `.shepherd-element .shepherd-content .shepherd-footer` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 10 | `.shepherd-element .shepherd-button` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 11 | `.shepherd-element .shepherd-button:hover` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 12 | `.shepherd-element .shepherd-button.primary` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 13 | `.shepherd-element .shepherd-button.primary:hover` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 14 | `.shepherd-element .shepherd-button.secondary` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 15 | `.shepherd-has-title .shepherd-content .shepherd-cancel-icon` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 16 | `.shepherd-has-title .shepherd-content .shepherd-cancel-icon:hover` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 17 | `.shepherd-element .shepherd-arrow::before, .shepherd-element.shepherd-has-title[data-popper-placement^=top] > .shepherd-arrow::before, .shepherd-element.shepherd-has-title[data-popper-placement^=bottom] > .shepherd-arrow::before, .shepherd-element.shepherd-has-title[data-popper-placement^=left] > .shepherd-arrow::before, .shepherd-element.shepherd-has-title[data-popper-placement^=right] > .shepherd-arrow::before` | KEEP | Shepherd.js tour bubble internals (third-party DOM injected by the main-thread TourPlayer addon), classic GO look on theme tokens |
| 18 | `.shepherd-modal-overlay-container` | KEEP | Shepherd modal overlay stacking and dim (third-party DOM); rules 1 and 18 share this selector |
| 19 | `.sf-tours-highlight` | KEEP | tour target highlight ring (Shepherd highlightClass on a foreign element) |
| 20 | `@keyframes sf-tours-highlight-pulse` | KEEP | tour target highlight pulse animation |
| 21 | `.shepherd-element.sf-tours-not-found` | KEEP | "Target not found" bubble centred (addon-built Shepherd markup) |
| 22 | `body.sf-tours-test-mode::before` | KEEP | test-mode badge on body while a test tour plays (addon) |
| 23 | `body.sf-tours-running .go-confirm-dialog` | KEEP | confirm dialog above the Shepherd overlay while a tour runs (stacking only) |

After: **23** rules (KEEP only).

### New core pieces needed

| id | piece | theme / class | users |
|---|---|---|---|
| N1 | **Portlet card**: move the `.go-portlet` look (card, header, title, body, collapsed; in a GO.Window without shadow) from `www/modules/summary/views/neo/style.css` into the theme | `resources/scss/go/shared/_components.scss` (`.go-portlet`, `-header`, `-title`, `-body`); optionally a `GO.component.Portlet` panel class out of summary `view/Portlet.mjs` | core summary StartPage (today module CSS), sf/dashboard widgets (Base.mjs, WidgetEditor preview, widget window) |
| N2 | **Stat tile+**: `statHtml(value, label, {tone, unit, note, noteTone, noteIcon, fill})` and `statsHtml(tiles)` / `.go-stat-row` (wrapping tiles, min ~14rem) | `src/Format.mjs` statHtml; `go/shared/_text.scss` `.go-stat-*` | sf/dashboard Kpi widget (value+unit+trend), SqlSourceDialog value; sf/presenter KPI output (label, value, delta); existing users dmarcreport, wakatime |
| N3 | **Item list**: `itemListHtml(rows, {groups})`, rows `{lead, title, sub, trailing, color, action, data, cls}` and `{heading}` rows; dividers, clickable rows (hover, pointer), 4dp colour accent (hexColor()), row action button like cellHtml `{action}` | `src/detail/cells.mjs` beside `iconListHtml()`; `go/shared/_detail-grid.scss` `.go-item-list` | sf/dashboard CalendarAgenda, MonthCalendar day list, Tasks, MyDay; sf/presenter agenda output. (Alternative: extend `iconListHtml()` with `lead`/`trailing`/`color`/groups.) |
| N4 | **Line breaks in plain text**: `.go-pre-line` text class; core `.go-form-error`, `GO.component.EmptyState` text and GridPanel `emptyText` keep `\n` | `go/shared/_text.scss`, `_common.scss` .go-form-error, `_layout.scss` .go-empty-state p, `apps/go/grid/GridPanel.scss` empty ::after | sf/presenter (empty state, block list empty text, source summary), sf/dashboard (WidgetEditor/ParamField errors, SQL error) |
| N5 | **DatePicker marked days**: `GO.component.DatePicker` `dayCls(date)` (or `markedDays: Set<ymd>`) with a core `go-day-marked` look | `src/component/DatePicker.mjs`, its SCSS under `src/apps/go/component/` | sf/dashboard MonthCalendar (busy days); could serve the calendar module mini-month |
| N6 | **Card row spans**: children `go-card-full` / `go-card-half` / `go-card-third` of `go-card-row`; the row is an inline-size container and stacks halves/thirds when narrow (no `!important` against `.go-detail-card {flex: none}`) | `go/shared/_components.scss` .go-card-row | sf/presenter blocks (PresenterView); iot dashboard rows could use it |
| N7 | **Icon trigger**: a core field trigger whose Material glyph comes from config (`icon`), e.g. `iconTrigger({icon, tooltip, handler})` / a `GO.form.trigger.Icon` class with the glyph as text or `data-icon` | `src/form/` + `go/form/field/trigger/Base.scss` | sf/tours SelectorField (touch_app, pan_tool), sf/aiassistant mic trigger (`aia-field-mic::before`) |
| N8 | **Top-bar item hidden on phones**: `insertTopbarItems()` item option (`phoneHidden: true`) or cls `go-hide-phone` under the 576px MainView breakpoint | `src/apps/go/MainView.scss` (+ MainView insertTopbarItems) | sf/tours help button, sf/aiassistant `.aia-launch`, sf/workspaces `.go-workspace-add` |

Not proposed as core (KEEP): presenter month event grid (`pr-cal*`, single user; same rule as the SlotMatrix note in docs/neo-core-components.md "Slot matrix / paint grid: assessed, not built"), dashboard board canvas and Sankey SVG, tours picker overlay and Shepherd look.

### Order of work

1. **Core card** (core repo, neo-ui): N1-N8 with demo entries in `#dev/modulecomponents`, unit tests (`tests/coreComponents*.test.mjs` style) and a row each in `docs/neo-core-components.md` "Module style audits". N1 also switches core summary to the theme portlet (summary `style.css` portlet rules go).
2. **sf/dashboard sweep** (after core): BoardGrid iconField, EmptyState, Portlet, isLoading, Notice/Button errors, statHtml+, ActionTable for Table/TicketAgentView, go-markdown, splitView + CheckboxGroup + fieldRow in the editor, itemListHtml for agenda/tasks/my day with GO.detail.Card sections, DatePicker for the month widget, CodeField/go-hint/statHtml in SqlSourceDialog. Sheet keeps the 27 KEEP rules (board canvas, chart shrink, Sankey).
3. **sf/presenter sweep** (after core): go-card-row + N6 spans, Notice, go-hint, N4 pre-line, statHtml+ for KPI, itemListHtml for agenda, go-toolbar-title/go-scroll in CalendarOutput, fieldRow in ParamBar, go-success/go-danger. Sheet keeps the 9 `pr-cal*` rules.
4. **sf/tours sweep** (after core N7, N8): icon triggers in SelectorField, `hideMode: 'visibility'` on TourDialog, `phoneHidden` help button. `style.css` keeps the 10 picker rules; `tour-player.css` stays (23 rules), optionally merging its two repeated selectors.

## amd neo module CSS sweep plan (round 2)

Audit 2026-12-19, read-only. amd checkout `/Users/mcharvat/Projects/groupoffice26-neo-amd` (branch neo), core worktree task-20261219-232429. Rule count: selector blocks after removing comments; rules inside `@media` counted separately, the `@media` block itself not; `@keyframes` counts as one rule (its `to` frame not). Usage of every class was grepped in all amd `*/views/neo/**/*.mjs` (classes built by string concatenation checked by hand: `go-invoices-dup-${tone}`, `go-crew-record-type-${id}`, `go-iot-gauge-size-*`, `go-invoices-matrix-*`, `go-invoices-ov-row-*`, `go-invoices-trust-row-${state}`, `invoices-pay-*`, `invoices-match-*` are all live). Verdict NEW-CORE names the piece id from "New core pieces needed".

### invoices/views/neo/style.css

Before: 142 rules.

| # | selector | verdict | replacement / reason |
|---|---|---|---|
| 1 | `.neo-grid-body .neo-grid-row.invoices-pay-paid:not(.neo-selected) .neo-grid-cell` | NEW-CORE N2 GridPanel `rowColor` | `rowColor: r => paymentStatusColor(r)` (hex from the settings; drop `--invoices-pay-*` on body and paymentStatusStyle.mjs) |
| 2 | `.neo-grid-body .neo-grid-row.invoices-pay-partial:not(.neo-selected) .neo-grid-cell` | NEW-CORE N2 GridPanel `rowColor` | `rowColor: r => paymentStatusColor(r)` (hex from the settings; drop `--invoices-pay-*` on body and paymentStatusStyle.mjs) |
| 3 | `.neo-grid-body .neo-grid-row.invoices-pay-overpaid:not(.neo-selected) .neo-grid-cell` | NEW-CORE N2 GridPanel `rowColor` | `rowColor: r => paymentStatusColor(r)` (hex from the settings; drop `--invoices-pay-*` on body and paymentStatusStyle.mjs) |
| 4 | `.neo-grid-body .neo-grid-row.invoices-pay-credit:not(.neo-selected) .neo-grid-cell` | NEW-CORE N2 GridPanel `rowColor` | `rowColor: r => paymentStatusColor(r)` (hex from the settings; drop `--invoices-pay-*` on body and paymentStatusStyle.mjs) |
| 5 | `.neo-grid-body .neo-grid-row.invoices-pay-duplicate:not(.neo-selected) .neo-grid-cell` | NEW-CORE N2 GridPanel `rowColor` | `rowColor: r => paymentStatusColor(r)` (hex from the settings; drop `--invoices-pay-*` on body and paymentStatusStyle.mjs) |
| 6 | `.neo-grid-body .neo-grid-row.invoices-pay-closed:not(.neo-selected) .neo-grid-cell` | NEW-CORE N2 GridPanel `rowColor` | `rowColor: r => paymentStatusColor(r)` (hex from the settings; drop `--invoices-pay-*` on body and paymentStatusStyle.mjs) |
| 7 | `.neo-grid-body .neo-grid-row.invoices-pay-anomaly:not(.neo-selected) .neo-grid-cell` | CORE-EXISTS | rowCls `go-row-danger` for anomaly (fixed red) |
| 8 | `.neo-grid-body .neo-grid-row.invoices-match-credit:not(.neo-selected, :hover) .neo-grid-cell` | NEW-CORE N1 row tones round 2 | rowCls `go-row-neutral` (grey, not on hover/selected) |
| 9 | `.neo-grid-body .neo-grid-row.invoices-match-transfer:not(.neo-selected, :hover) .neo-grid-cell` | NEW-CORE N2 GridPanel `rowColor` | `rowColor` with the classic purple constant (same path as the duplicate state) |
| 10 | `.neo-grid-body .neo-grid-row.invoices-match-resolved:not(.neo-selected, :hover) .neo-grid-cell` | NEW-CORE N1 row tones round 2 | rowCls `go-row-neutral` |
| 11 | `.neo-flex-container.neo-flex-wrap-nowrap.go-invoices-picker-toolbar` | CORE-EXISTS | `toolbarCls: [..., 'go-toolbar-compact']` (texts hide when the toolbar is narrow) instead of wrapping |
| 12 | `.go-invoices-filters > .go-invoices-filter-heading` | CORE-EXISTS | west filter groups as `GO.form.Fieldset` with a title (ModulePanel west pads fieldsets); drop the h5 + padding |
| 13 | `.go-invoices-filters > .neo-checkboxfield` | CORE-EXISTS | west filter groups as `GO.form.Fieldset` with a title (ModulePanel west pads fieldsets); drop the h5 + padding |
| 14 | `.go-icon.go-invoices-title-icon` | NEW-CORE N3 `go-icon-inline` | `<i class="go-icon go-icon-inline go-muted">` |
| 15 | `.go-invoices-link-icon` | NEW-CORE N3 `go-icon-inline` | `<i class="go-icon go-icon-inline go-muted">` |
| 16 | `.go-invoices-allocation-row` | CORE-EXISTS | iconListHtml row `cls: 'go-cell-clickable'` (pointer + hover, _detail-grid.scss); delegate on it |
| 17 | `.go-invoices-trust-row-suspect` | CORE-EXISTS | trust rows as tableHtml rows `{cells, cls: 'go-row-danger'}` |
| 18 | `.go-invoices-trust-row-skip` | CORE-EXISTS | skipped row cells `go-muted` |
| 19 | `.go-invoices-trust-row label .go-icon` | NEW-CORE N3 `go-icon-inline` | label glyph `go-icon-inline` |
| 20 | `.go-invoices-trust-remember` | CORE-EXISTS | `<a role="button">` (core pointer, theme link colour); drop own colour/underline |
| 21 | `.go-invoices-status-files` | CORE-EXISTS | `go-hint` component inside a `go-button-row` container |
| 22 | `.neo-grid-body .neo-grid-row.go-invoices-incdoc-notinvoice .neo-grid-cell` | NEW-CORE N1 row tones round 2 | rowCls `go-row-muted` |
| 23 | `.go-invoices-tl-preview .tl-preview-wrapper` | CORE-EXISTS | `tableHtml(heads, rows, {totals})` in the preview card (heads, colspan rows, `r` cells) |
| 24 | `.go-invoices-tl-preview .tl-preview-table` | CORE-EXISTS | `tableHtml(heads, rows, {totals})` in the preview card (heads, colspan rows, `r` cells) |
| 25 | `.go-invoices-tl-preview .tl-preview-table th, .go-invoices-tl-preview .tl-preview-table td` | CORE-EXISTS | `tableHtml(heads, rows, {totals})` in the preview card (heads, colspan rows, `r` cells) |
| 26 | `.go-invoices-tl-preview .tl-preview-table th.label, .go-invoices-tl-preview .tl-preview-table thead tr.column-headers th` | CORE-EXISTS | `tableHtml(heads, rows, {totals})` in the preview card (heads, colspan rows, `r` cells) |
| 27 | `.go-invoices-tl-preview .tl-preview-table .col-1` | DELETE | fixed column widths; tableHtml lays the columns out |
| 28 | `.go-invoices-tl-preview .tl-preview-table .col-2` | DELETE | fixed column widths; tableHtml lays the columns out |
| 29 | `.go-invoices-tl-preview .tl-preview-table .col-3` | DELETE | fixed column widths; tableHtml lays the columns out |
| 30 | `.go-invoices-tl-preview .tl-preview-table .col-4` | DELETE | fixed column widths; tableHtml lays the columns out |
| 31 | `.go-invoices-tl-preview .tl-preview-table .col-5, .go-invoices-tl-preview .tl-preview-table td.total` | CORE-EXISTS | amount cells `{text, cls: 'r'}` |
| 32 | `.go-invoices-tl-preview .tl-preview-table tfoot tr.blank-row td` | CORE-EXISTS | blank spacer row dropped: tableHtml `totals` draws the stronger line |
| 33 | `.go-invoices-tl-preview .tl-preview-table tfoot tr.sum-row td, .go-invoices-tl-preview .tl-preview-table tfoot tr.grand-total-row td` | NEW-CORE N1 row tones round 2 | sum rows `{cells, cls: 'go-row-bold'}` in tableHtml (N1 brings go-row-bold to tables); grand total = `totals` |
| 34 | `.go-invoices-tl-preview .tl-preview-table tfoot tr.margin-row td` | CORE-EXISTS | margin row cells `go-hint` |
| 35 | `.go-invoices-display-field` | CORE-EXISTS | `GO.form.DisplayField` (`labelPosition: 'inline'`, demo #dev/form/DisplayField) |
| 36 | `.go-invoices-display-field label` | CORE-EXISTS | `GO.form.DisplayField` (`labelPosition: 'inline'`, demo #dev/form/DisplayField) |
| 37 | `.go-invoices-banner` | CORE-EXISTS | Notice markup `go-notice go-notice-<type>` (+ `go-notice-text`) or `{module: Notice, html}` |
| 38 | `.go-invoices-banner > .go-icon, .go-invoices-banner summary > .go-icon` | CORE-EXISTS | Notice markup `go-notice go-notice-<type>` (+ `go-notice-text`) or `{module: Notice, html}` |
| 39 | `.go-invoices-banner-warning, .go-invoices-banner-lock, .go-invoices-trust-panel-review` | CORE-EXISTS | Notice `warning` (warning, lock, trust review) |
| 40 | `.go-invoices-banner-info, .go-invoices-trust-panel-ok` | CORE-EXISTS | Notice `success` (info banner, trust ok) |
| 41 | `.go-invoices-trust-panel-suspect` | CORE-EXISTS | Notice `danger` (trust suspect) |
| 42 | `.go-invoices-banner a` | DELETE | theme link colour; no override needed |
| 43 | `.go-invoices-banner a.go-invoices-dup-compare` | CORE-EXISTS | `<a role="button">` link (core pointer/colour) |
| 44 | `.go-invoices-trust-details > summary` | NEW-CORE N5 `go-details` | `<details class="go-details">` |
| 45 | `.go-invoices-trust-details > summary::-webkit-details-marker` | NEW-CORE N5 `go-details` | `<details class="go-details">` |
| 46 | `.go-invoices-trust-details > summary::after` | NEW-CORE N5 `go-details` | `<details class="go-details">` |
| 47 | `.go-invoices-trust-details[open] > summary::after` | NEW-CORE N5 `go-details` | `<details class="go-details">` |
| 48 | `.go-invoices-trust-rows .go-invoices-trust-row` | CORE-EXISTS | trust rows as `tableHtml(null, rows, {cls: 'labels'})` (dp(200) label column) |
| 49 | `.go-invoices-trust-rows .go-invoices-trust-row label` | CORE-EXISTS | trust rows as `tableHtml(null, rows, {cls: 'labels'})` (dp(200) label column) |
| 50 | `.go-invoices-ai-lock .go-icon` | DELETE | lock is a `ui: 'ghost'` Button: core ghost colours and hover |
| 51 | `.go-invoices-ai-lock:hover .go-icon` | DELETE | lock is a `ui: 'ghost'` Button: core ghost colours and hover |
| 52 | `.go-invoices-ai-hint` | CORE-EXISTS | `go-hint` |
| 53 | `.go-invoices-ai-hint .go-icon` | NEW-CORE N3 `go-icon-inline` | `go-icon-inline` |
| 54 | `.go-invoices-iban-unreadable input` | CORE-EXISTS | field `hint` / `go-field-hint` with `go-warning` text instead of a tinted input |
| 55 | `.go-invoices-ai-steps` | NEW-CORE N7 `go-pad` / `go-gap` anywhere | `go-pad go-scroll` on the AI history side |
| 56 | `.go-invoices-ai-step` | NEW-CORE N5 `go-details` | `<details class="go-details">` |
| 57 | `.go-invoices-ai-step summary` | NEW-CORE N5 `go-details` | `<details class="go-details">` |
| 58 | `.go-invoices-ai-step pre` | CORE-EXISTS | `<pre class="go-pre">` |
| 59 | `.go-invoices-totals` | NEW-CORE N7 `go-pad` / `go-gap` anywhere | `go-gap` (or fieldRow) on the totals container |
| 60 | `.go-invoices-dup-body` | NEW-CORE N7 `go-pad` / `go-gap` anywhere | `go-pad go-scroll` on the dialog body container |
| 61 | `.go-invoices-dup-verdict` | CORE-EXISTS | verdict as Notice markup (type from certainty) |
| 62 | `.go-invoices-dup-verdict > .go-icon, .go-invoices-dup-hint > .go-icon, .go-invoices-dup-table .go-icon` | NEW-CORE N3 `go-icon-inline` | `go-icon-inline` |
| 63 | `.go-invoices-dup-danger` | CORE-EXISTS | Notice `danger` / `warning` / `info` |
| 64 | `.go-invoices-dup-warning` | CORE-EXISTS | Notice `danger` / `warning` / `info` |
| 65 | `.go-invoices-dup-info` | CORE-EXISTS | Notice `danger` / `warning` / `info` |
| 66 | `.go-invoices-dup-hint` | CORE-EXISTS | `go-hint` |
| 67 | `.go-invoices-dup-table` | CORE-EXISTS | `tableHtml(heads, rows, {scroll: true})` |
| 68 | `.go-invoices-dup-table th, .go-invoices-dup-table td` | CORE-EXISTS | `tableHtml(heads, rows, {scroll: true})` |
| 69 | `.go-invoices-dup-table thead th` | CORE-EXISTS | `tableHtml(heads, rows, {scroll: true})` |
| 70 | `.go-invoices-dup-col-label` | CORE-EXISTS | tableHtml `cls: 'labels'` (label column)  |
| 71 | `.go-invoices-dup-label` | CORE-EXISTS | tableHtml `cls: 'labels'` (label column)  |
| 72 | `.go-invoices-dup-value` | DELETE | sets the default text colour |
| 73 | `.go-invoices-dup-head-title` | CORE-EXISTS | `<strong>` |
| 74 | `.go-invoices-dup-head-sub` | CORE-EXISTS | `go-hint` |
| 75 | `.go-invoices-dup-table tr.go-invoices-dup-agree` | CORE-EXISTS | row `{cells, cls: 'go-row-success'}` |
| 76 | `.go-invoices-dup-table tr.go-invoices-dup-differ` | CORE-EXISTS | row `{cells, cls: 'go-row-warning'}` |
| 77 | `.go-invoices-dup-items-title` | CORE-EXISTS | `headingHtml(t('Line items'))` |
| 78 | `.go-invoices-dup-compare` | CORE-EXISTS | `go-card-row` container |
| 79 | `.go-invoices-dup-compare > .go-invoices-dup-card` | CORE-EXISTS | `go-card-row` container |
| 80 | `.go-invoices-dup-card` | CORE-EXISTS | `go-card go-pad` |
| 81 | `.go-invoices-dup-items` | CORE-EXISTS | `tableHtml(null, rows, {lines: false})` with `{text: amount, cls: 'r'}` |
| 82 | `.go-invoices-dup-items li` | CORE-EXISTS | `tableHtml(null, rows, {lines: false})` with `{text: amount, cls: 'r'}` |
| 83 | `.go-invoices-dup-item-amount` | CORE-EXISTS | `tableHtml(null, rows, {lines: false})` with `{text: amount, cls: 'r'}` |
| 84 | `@media (max-width: 900px) \| .go-invoices-dup-compare` | CORE-EXISTS | `go-card-row` stacks the cards by itself when narrow |
| 85 | `@media (max-width: 900px) \| .go-invoices-dup-table, .go-invoices-dup-table thead, .go-invoices-dup-table tbody, .go-invoices-dup-table tr, .go-invoices-dup-table th, .go-invoices-dup-table td` | CORE-EXISTS | `tableHtml({scroll: true})` scrolls sideways when narrow; per-field stacking and `data-side` go |
| 86 | `@media (max-width: 900px) \| .go-invoices-dup-table colgroup, .go-invoices-dup-table .go-invoices-dup-corner` | CORE-EXISTS | `tableHtml({scroll: true})` scrolls sideways when narrow; per-field stacking and `data-side` go |
| 87 | `@media (max-width: 900px) \| .go-invoices-dup-table th, .go-invoices-dup-table td` | CORE-EXISTS | `tableHtml({scroll: true})` scrolls sideways when narrow; per-field stacking and `data-side` go |
| 88 | `@media (max-width: 900px) \| .go-invoices-dup-table tbody tr` | CORE-EXISTS | `tableHtml({scroll: true})` scrolls sideways when narrow; per-field stacking and `data-side` go |
| 89 | `@media (max-width: 900px) \| .go-invoices-dup-value[data-side]::before` | CORE-EXISTS | `tableHtml({scroll: true})` scrolls sideways when narrow; per-field stacking and `data-side` go |
| 90 | `.go-invoices-po-heading` | CORE-EXISTS | `headingHtml()` inside the `go-confirm-message` body |
| 91 | `.go-invoices-po-summary.go-confirm-message` | DELETE | core `go-confirm-message` pads the message |
| 92 | `.go-invoices-fints-card` | NEW-CORE N7 `go-pad` / `go-gap` anywhere | `go-pad go-gap` on the card column |
| 93 | `.go-invoices-fints-vop-info` | CORE-EXISTS | Notice `warning` with `html: textToHtml(reply)` (Format.mjs) for the line breaks |
| 94 | `.go-invoices-fints-tanbox` | NEW-CORE N7 `go-pad` / `go-gap` anywhere | `go-gap` |
| 95 | `.go-invoices-fints-tanbox-text > .go-icon` | NEW-CORE N3 `go-icon-inline` | `go-icon-inline` |
| 96 | `.go-invoices-fints-spin` | NEW-CORE N6 `go-spinner` | `<span class="go-spinner"></span>` (core ring, reduced motion in core) |
| 97 | `@keyframes go-invoices-fints-spin` | NEW-CORE N6 `go-spinner` | `<span class="go-spinner"></span>` (core ring, reduced motion in core) |
| 98 | `@media (prefers-reduced-motion: reduce) \| .go-invoices-fints-spin` | NEW-CORE N6 `go-spinner` | `<span class="go-spinner"></span>` (core ring, reduced motion in core) |
| 99 | `.neo-grid-row.go-invoices-matrix-chapterHeader .neo-grid-cell` | NEW-CORE N1 row tones round 2 | rowCls `go-row-bold go-row-neutral` |
| 100 | `.neo-grid-row.go-invoices-matrix-chapterSubtotal .neo-grid-cell, .neo-grid-row.go-invoices-matrix-monthlyTotal .neo-grid-cell, .neo-grid-row.go-invoices-matrix-total .neo-grid-cell, .neo-grid-row.go-invoices-matrix-revenueTotal .neo-grid-cell, .neo-grid-row.go-invoices-matrix-balance .neo-grid-cell` | CORE-EXISTS | rowCls `go-row-bold` |
| 101 | `.neo-grid-row.go-invoices-matrix-chapterCumulative .neo-grid-cell, .neo-grid-row.go-invoices-matrix-cumulativeCost .neo-grid-cell, .neo-grid-row.go-invoices-matrix-cumulativeRevenue .neo-grid-cell, .neo-grid-row.go-invoices-matrix-monthlyAverage .neo-grid-cell, .neo-grid-row.go-invoices-matrix-totalAverage .neo-grid-cell, .neo-grid-row.go-invoices-matrix-totalDays .neo-grid-cell` | NEW-CORE N1 row tones round 2 | rowCls `go-row-muted` |
| 102 | `.neo-grid-row.go-invoices-matrix-costCode .neo-grid-cell` | DELETE | `navigateOnRowClick: true` already gives every row the pointer |
| 103 | `.go-invoices-ov-filters` | NEW-CORE N7 `go-pad` / `go-gap` anywhere | `go-pad go-gap` on the split side |
| 104 | `.go-invoices-ov-summary h5` | CORE-EXISTS | `headingHtml()` |
| 105 | `.go-invoices-ov-summary-name` | CORE-EXISTS | `nameHeaderHtml({title, subtitle})` |
| 106 | `.go-invoices-ov-summary-head` | CORE-EXISTS | `nameHeaderHtml({title, subtitle})` |
| 107 | `.go-invoices-ov-summary-figures` | CORE-EXISTS | `statHtml(amount, label)` tiles in `s3 pad` cells (value over label) |
| 108 | `.go-invoices-ov-summary-figure` | CORE-EXISTS | `statHtml(amount, label)` tiles in `s3 pad` cells (value over label) |
| 109 | `.go-invoices-ov-summary-figure span` | CORE-EXISTS | `statHtml(amount, label)` tiles in `s3 pad` cells (value over label) |
| 110 | `.go-invoices-ov-summary-figure b` | CORE-EXISTS | `statHtml(amount, label)` tiles in `s3 pad` cells (value over label) |
| 111 | `.go-invoices-ov-summary-shares` | CORE-EXISTS | `tableHtml(null, rows, {lines: false})`: name, `{html: fillBarHtml(pct)}`, `{text: pct, cls: 'r'}`, `{text: amount, cls: 'r'}` |
| 112 | `.go-invoices-ov-summary-share` | CORE-EXISTS | `tableHtml(null, rows, {lines: false})`: name, `{html: fillBarHtml(pct)}`, `{text: pct, cls: 'r'}`, `{text: amount, cls: 'r'}` |
| 113 | `.go-invoices-ov-summary-share .name` | CORE-EXISTS | `tableHtml(null, rows, {lines: false})`: name, `{html: fillBarHtml(pct)}`, `{text: pct, cls: 'r'}`, `{text: amount, cls: 'r'}` |
| 114 | `.go-invoices-ov-summary-share .bar` | CORE-EXISTS | `tableHtml(null, rows, {lines: false})`: name, `{html: fillBarHtml(pct)}`, `{text: pct, cls: 'r'}`, `{text: amount, cls: 'r'}` |
| 115 | `.go-invoices-ov-summary-share .bar i` | CORE-EXISTS | `tableHtml(null, rows, {lines: false})`: name, `{html: fillBarHtml(pct)}`, `{text: pct, cls: 'r'}`, `{text: amount, cls: 'r'}` |
| 116 | `.go-invoices-ov-summary-share .pct, .go-invoices-ov-summary-share .amt` | CORE-EXISTS | `tableHtml(null, rows, {lines: false})`: name, `{html: fillBarHtml(pct)}`, `{text: pct, cls: 'r'}`, `{text: amount, cls: 'r'}` |
| 117 | `.go-invoices-ov-summary-share .pct` | CORE-EXISTS | `tableHtml(null, rows, {lines: false})`: name, `{html: fillBarHtml(pct)}`, `{text: pct, cls: 'r'}`, `{text: amount, cls: 'r'}` |
| 118 | `.go-invoices-ov-swatch` | CORE-EXISTS | `swatchHtml(color)` instead of the inline-styled square |
| 119 | `.go-invoices-ov-hint, .go-invoices-ov-structure-note` | CORE-EXISTS | `go-hint` |
| 120 | `.go-invoices-ov-range` | CORE-EXISTS | `fieldRow([from, to])` |
| 121 | `.go-invoices-ov-row` | CORE-EXISTS | FormGroup `pad: true` rows (or framed Fieldset) |
| 122 | `.go-invoices-ov-row-costCode` | DELETE | per-type frame dropped; the row's type icon (124) names the type |
| 123 | `.go-invoices-ov-row-text, .go-invoices-ov-row-spacer, .go-invoices-ov-row-pageBreak` | DELETE | per-type frame dropped; the row's type icon (124) names the type |
| 124 | `.go-invoices-ov-row-type` | CORE-EXISTS | `go-muted` |
| 125 | `.go-invoices-ov-row-label` | CORE-EXISTS | `go-muted` |
| 126 | `.go-invoices-ov-row-extra` | CORE-EXISTS | `fieldRow(extraFields)` (no own indent) |
| 127 | `.go-invoices-ov-flags` | CORE-EXISTS | `fieldRow()` / CheckboxGroup `columns` |
| 128 | `.go-invoices-ov-folded` | CORE-EXISTS | `go-hint` |
| 129 | `.go-invoices-ov-add-row` | CORE-EXISTS | FormGroup `addButtonText` (button below the rows) |
| 130 | `.go-invoices-ov-printout, .go-invoices-ov-picker` | NEW-CORE N7 `go-pad` / `go-gap` anywhere | `go-pad go-gap go-scroll` (go-pad today only works in a card or directly in a dialog body) |
| 131 | `.go-invoices-settings-page` | NEW-CORE N7 `go-pad` / `go-gap` anywhere | `go-pad go-gap` on the tab page |
| 132 | `.go-invoices-meaning-row` | CORE-EXISTS | `fieldRow([statusList, colorField], {minItemWidth: '20rem'})`, colour field `style: {flex: 'none'}` |
| 133 | `.go-invoices-meaning-row > :first-child` | CORE-EXISTS | `fieldRow([statusList, colorField], {minItemWidth: '20rem'})`, colour field `style: {flex: 'none'}` |
| 134 | `.go-invoices-meaning-color` | CORE-EXISTS | `fieldRow([statusList, colorField], {minItemWidth: '20rem'})`, colour field `style: {flex: 'none'}` |
| 135 | `.go-invoices-prompt-heading` | CORE-EXISTS | prompt groups as `GO.form.Fieldset` titles |
| 136 | `.go-invoices-fints-ellipsis` | NEW-CORE N4 `go-ellipsis` | `<span class="go-ellipsis" title=…>` |
| 137 | `.go-invoices-fints-notification-header .go-fieldset-legend` | CORE-EXISTS | Fieldset title + the toggle as its first field; no custom header |
| 138 | `.go-invoices-fints-mapping-rows` | CORE-EXISTS | FormGroup `pad: true` (inset + row divider) / fieldRow per account |
| 139 | `.go-invoices-fints-mapping-row` | CORE-EXISTS | FormGroup `pad: true` (inset + row divider) / fieldRow per account |
| 140 | `.go-invoices-fints-mapping-account` | DELETE | plain text; core wraps |
| 141 | `.go-invoices-fints-backfill-period` | CORE-EXISTS | `fieldRow([account, from, to, fetchButton])` (wraps when narrow) |
| 142 | `.go-invoices-fints-backfill-period > *` | CORE-EXISTS | `fieldRow([account, from, to, fetchButton])` (wraps when narrow) |

Verdicts: CORE-EXISTS 92, DELETE 13, NEW-CORE 37. Expected after: 0 rules (sheet can be deleted, with its moduleFiles() entry).

### resthours/views/neo/style.css

Before: 36 rules.

| # | selector | verdict | replacement / reason |
|---|---|---|---|
| 1 | `.go-resthours-matrix-scroll` | KEEP | rest-hours day x half-hour slot matrix (core SlotMatrix assessed, not built: neo-core-components.md 'Slot matrix') |
| 2 | `table.go-resthours-matrix` | KEEP | rest-hours day x half-hour slot matrix (core SlotMatrix assessed, not built: neo-core-components.md 'Slot matrix') |
| 3 | `table.go-resthours-matrix th, table.go-resthours-matrix td` | KEEP | rest-hours day x half-hour slot matrix (core SlotMatrix assessed, not built: neo-core-components.md 'Slot matrix') |
| 4 | `table.go-resthours-matrix thead th` | KEEP | rest-hours day x half-hour slot matrix (core SlotMatrix assessed, not built: neo-core-components.md 'Slot matrix') |
| 5 | `table.go-resthours-matrix td.go-resthours-slot` | KEEP | rest-hours day x half-hour slot matrix (core SlotMatrix assessed, not built: neo-core-components.md 'Slot matrix') |
| 6 | `table.go-resthours-matrix th.go-resthours-matrix-hour` | KEEP | rest-hours day x half-hour slot matrix (core SlotMatrix assessed, not built: neo-core-components.md 'Slot matrix') |
| 7 | `table.go-resthours-matrix .go-resthours-matrix-date` | KEEP | rest-hours day x half-hour slot matrix (core SlotMatrix assessed, not built: neo-core-components.md 'Slot matrix') |
| 8 | `table.go-resthours-matrix thead th.go-resthours-matrix-date` | KEEP | rest-hours day x half-hour slot matrix (core SlotMatrix assessed, not built: neo-core-components.md 'Slot matrix') |
| 9 | `table.go-resthours-matrix .go-resthours-matrix-tot` | KEEP | rest-hours day x half-hour slot matrix (core SlotMatrix assessed, not built: neo-core-components.md 'Slot matrix') |
| 10 | `.go-resthours-matrix-dow` | CORE-EXISTS | `go-muted` on the weekday span |
| 11 | `table.go-resthours-matrix .go-resthours-matrix-comments` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 12 | `.go-resthours-matrix, .go-resthours-daygrid, .go-resthours-swatch` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 13 | `.go-resthours-matrix tr.offboard td:not(.go-resthours-matrix-date)` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 14 | `.go-resthours-matrix tr.confirmed td:not(.go-resthours-matrix-date)` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 15 | `.go-resthours-matrix tr.weekend td:not(.go-resthours-matrix-date), .go-resthours-swatch.weekend` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 16 | `.go-resthours-matrix tr.holiday td:not(.go-resthours-matrix-date), .go-resthours-swatch.holiday` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 17 | `.go-resthours-matrix tr.offboard td.go-resthours-matrix-date` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 18 | `.go-resthours-matrix tr.confirmed td.go-resthours-matrix-date` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 19 | `.go-resthours-matrix tr.weekend td.go-resthours-matrix-date` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 20 | `.go-resthours-matrix tr.holiday td.go-resthours-matrix-date` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 21 | `.go-resthours-matrix td.go-resthours-slot.work` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 22 | `.go-resthours-matrix td.go-resthours-slot.rest` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 23 | `.go-resthours-matrix td.go-resthours-slot.split` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 24 | `table.go-resthours-matrix tr td.go-resthours-slot.blank` | KEEP | rest-hours slot matrix: columns, row washes and slot tones (SlotMatrix not built) |
| 25 | `.go-resthours-legend` | CORE-EXISTS | legend container `go-button-row go-hint` |
| 26 | `.go-resthours-legend span` | DELETE | `go-button-row` aligns its items |
| 27 | `.go-resthours-swatch` | KEEP | legend sample of the matrix slot/wash tones (color-mix tokens, not a hex swatchHtml can take) |
| 28 | `.go-resthours-daygrid .neo-grid-body .neo-grid-row .neo-grid-cell.go-resthours-slot` | KEEP | paintable slot cells of the editor DayGrid (slot tones, weekend wash, breach outline; SlotMatrix not built) |
| 29 | `.go-resthours-daygrid.go-grid .neo-grid-body .neo-grid-row .neo-grid-cell.go-resthours-slot.work` | KEEP | paintable slot cells of the editor DayGrid (slot tones, weekend wash, breach outline; SlotMatrix not built) |
| 30 | `.go-resthours-daygrid .neo-grid-cell.go-resthours-slot.rest` | KEEP | paintable slot cells of the editor DayGrid (slot tones, weekend wash, breach outline; SlotMatrix not built) |
| 31 | `.go-resthours-daygrid .neo-grid-cell.go-resthours-slot.split` | KEEP | paintable slot cells of the editor DayGrid (slot tones, weekend wash, breach outline; SlotMatrix not built) |
| 32 | `.go-resthours-daygrid .neo-grid-row.go-resthours-weekend .neo-grid-cell:not(.go-resthours-slot.work)` | KEEP | paintable slot cells of the editor DayGrid (slot tones, weekend wash, breach outline; SlotMatrix not built) |
| 33 | `.go-resthours-daygrid .neo-grid-cell.go-resthours-violation` | KEEP | paintable slot cells of the editor DayGrid (slot tones, weekend wash, breach outline; SlotMatrix not built) |
| 34 | `.go-resthours-daygrid .go-resthours-dow` | CORE-EXISTS | `go-muted` on the weekday span |
| 35 | `.go-resthours-days-footer` | CORE-EXISTS | totals as `go-toolbar-text` items in a bottom Toolbar (or GridPanel summary line) |
| 36 | `.go-resthours-days-toolbar .go-toolbar-text` | DELETE | core toolbar gap dp(8) spaces the text |

Verdicts: CORE-EXISTS 4, DELETE 2, KEEP 30. Expected after: 30 rules.

### tasks/views/neo/style.css

Before: 23 rules.

| # | selector | verdict | replacement / reason |
|---|---|---|---|
| 1 | `.neo-grid-body .neo-grid-row.amd-tasks-unseen .neo-grid-cell` | CORE-EXISTS | rowCls `go-row-bold` |
| 2 | `.neo-grid-body .neo-grid-row.amd-tasks-overdue .neo-grid-cell` | NEW-CORE N1 row tones round 2 | rowCls `go-row-text-danger` / `-warning` / `-info` (text colour, classic getRowClass) |
| 3 | `.neo-grid-body .neo-grid-row.amd-tasks-urgent .neo-grid-cell` | NEW-CORE N1 row tones round 2 | rowCls `go-row-text-danger` / `-warning` / `-info` (text colour, classic getRowClass) |
| 4 | `.neo-grid-body .neo-grid-row.amd-tasks-upcoming .neo-grid-cell` | NEW-CORE N1 row tones round 2 | rowCls `go-row-text-danger` / `-warning` / `-info` (text colour, classic getRowClass) |
| 5 | `.amd-tasks-office-lock` | NEW-CORE N3 `go-icon-inline` | `go-icon go-icon-inline go-muted` |
| 6 | `.amd-tasks-card .amd-tasks-status` | CORE-EXISTS | status Button in a `go-button-row` container (card pads); drop own margin |
| 7 | `.amd-tasks-msg-wrap` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 8 | `.amd-tasks-msg-wrap.from` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 9 | `.amd-tasks-msg-wrap.to` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 10 | `.amd-tasks-msg-wrap.note` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 11 | `.amd-tasks-msg` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 12 | `.amd-tasks-msg.from` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 13 | `.amd-tasks-msg.to` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 14 | `.amd-tasks-msg-head, .amd-tasks-msg-foot` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 15 | `.amd-tasks-msg-head span, .amd-tasks-msg-foot span` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 16 | `.amd-tasks-msg-head .amd-tasks-msg-left` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 17 | `.amd-tasks-msg-head .amd-tasks-msg-right, .amd-tasks-msg-foot .amd-tasks-msg-right` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 18 | `.amd-tasks-msg-foot .amd-tasks-msg-left` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 19 | `.amd-tasks-msg-content` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 20 | `.amd-tasks-msg-attachements` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 21 | `.amd-tasks-msg-attachements > *` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 22 | `.amd-tasks-msg-attachements .amd-tasks-msg-file` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |
| 23 | `.amd-tasks-msg-attachements .amd-tasks-msg-file:hover, .amd-tasks-msg-attachements .amd-tasks-msg-file:focus-visible` | NEW-CORE N10 comment bubble markup in shared | message as core comment markup (`go-comment`, `-own`, `-avatar`, `-body`, `-meta`, `-text`, `CommentsPanel.attachmentsHtml()`); note type = `go-comment-success` tone |

Verdicts: CORE-EXISTS 2, NEW-CORE 21. Expected after: 0 rules (sheet can be deleted, with its moduleFiles() entry).

### crew/views/neo/style.css

Before: 21 rules.

| # | selector | verdict | replacement / reason |
|---|---|---|---|
| 1 | `.go-crew-record-type-1` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 2 | `.go-crew-record-type-2` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 3 | `.go-crew-record-type-3` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 4 | `.go-crew-record-type-4` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 5 | `.go-crew-record-type-5` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 6 | `.go-crew-record-type-6` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 7 | `.go-crew-record-type-7` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 8 | `.go-crew-record-type-8` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 9 | `[class*="go-crew-record-type-"]` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 10 | `body.dark [class*="go-crew-record-type-"]` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 11 | `.go-swatch[class*="go-crew-record-type-"]` | CORE-EXISTS | colour map in JS: `swatchHtml(RECORD_COLORS[typeId])` (hex) and Scheduler `eventFields.color` (core mixes it for light/dark) |
| 12 | `.go-crew-gender` | NEW-CORE N3 `go-icon-inline` | gender glyph `go-icon-inline` before the text |
| 13 | `.go-crew-gender-male .go-icon` | DELETE | glyph colours dropped (male/female glyph names it; no core pink tone) |
| 14 | `.go-crew-gender-female .go-icon` | DELETE | glyph colours dropped (male/female glyph names it; no core pink tone) |
| 15 | `.go-crew-planning-record[class*="go-crew-record-type-"]` | CORE-EXISTS | Scheduler `eventFields.color: r => RECORD_COLORS[r.typeId]` |
| 16 | `.go-crew-planning-member` | NEW-CORE N4 `go-ellipsis` | name `go-ellipsis` in the bar (with N9 avatar) |
| 17 | `.go-crew-planning-member > span:last-child` | NEW-CORE N4 `go-ellipsis` | name `go-ellipsis` in the bar (with N9 avatar) |
| 18 | `.go-crew-planning-avatar` | NEW-CORE N9 `go-avatar-xsmall` | `principalAvatarHtml(user, ['go-avatar-xsmall'])` |
| 19 | `.neo-theme-go .go-scheduler-background.go-crew-planning-portcall` | NEW-CORE N8 Scheduler background tone/colour | `backgrounds: [{…, tone: 'warning'|'success'}]` / `color: hex` for the port call band |
| 20 | `.neo-theme-go .go-scheduler-background.go-crew-planning-latestarrival` | NEW-CORE N8 Scheduler background tone/colour | `backgrounds: [{…, tone: 'warning'|'success'}]` / `color: hex` for the port call band |
| 21 | `.neo-theme-go .go-scheduler-background.go-crew-planning-departureoffsigners` | NEW-CORE N8 Scheduler background tone/colour | `backgrounds: [{…, tone: 'warning'|'success'}]` / `color: hex` for the port call band |

Verdicts: CORE-EXISTS 12, DELETE 2, NEW-CORE 7. Expected after: 0 rules (sheet can be deleted, with its moduleFiles() entry).

### formbuilder/views/neo/style.css

Before: 16 rules.

| # | selector | verdict | replacement / reason |
|---|---|---|---|
| 1 | `.neo-theme-go .go-fb-image` | KEEP | layout-only size: caps an answer image at 240px high |
| 2 | `.go-formbuilder-group-tools` | KEEP | layout-only: fixed tools-column widths so the designer's group and item rows line up |
| 3 | `.go-formbuilder-item-tools` | KEEP | layout-only: fixed tools-column widths so the designer's group and item rows line up |
| 4 | `.go-formbuilder-item-type` | KEEP | layout-only: fixed-width type tile that aligns the designer rows (sweep: colour/size via go-hint) |
| 5 | `.go-formbuilder-item-indent` | KEEP | layout-only: designer rows indent past the type tile |
| 6 | `.go-formbuilder-item-unknown` | KEEP | layout-only: aligns the unknown-type text with the inputs |
| 7 | `.neo-theme-go .go-formbuilder-option-row > .go-arrayfield-remove` | KEEP | layout-only: remove button level with the first input line |
| 8 | `.neo-theme-go .go-formbuilder-item-fields > .go-formbuilder-item-wide` | CORE-EXISTS | label/hint fields in `fieldRow(items, {minItemWidth: '20rem'})` |
| 9 | `@media (max-width: 600px) \| .go-formbuilder-item-indent` | KEEP | layout-only phone rule: designer type tile above the fields |
| 10 | `@media (max-width: 600px) \| .go-formbuilder-item-type` | KEEP | layout-only phone rule: designer type tile above the fields |
| 11 | `@media (max-width: 600px) \| .neo-theme-go .go-formbuilder-item-fields > .go-formbuilder-item-wide` | CORE-EXISTS | designer rows as `fieldRow()` / `FormGroup.row()` (they wrap); the !important hbox overrides go |
| 12 | `@media (max-width: 600px) \| .neo-theme-go .go-formbuilder-option-row` | CORE-EXISTS | designer rows as `fieldRow()` / `FormGroup.row()` (they wrap); the !important hbox overrides go |
| 13 | `@media (max-width: 600px) \| .neo-theme-go .go-formbuilder-option-row > .go-formbuilder-option-fields` | CORE-EXISTS | designer rows as `fieldRow()` / `FormGroup.row()` (they wrap); the !important hbox overrides go |
| 14 | `@media (max-width: 600px) \| .neo-theme-go .go-formbuilder-option-row > .go-arrayfield-remove` | CORE-EXISTS | designer rows as `fieldRow()` / `FormGroup.row()` (they wrap); the !important hbox overrides go |
| 15 | `@media (max-width: 600px) \| .neo-theme-go .go-formbuilder-option-fields > *, .neo-theme-go .go-formbuilder-item-indent > *` | CORE-EXISTS | designer rows as `fieldRow()` / `FormGroup.row()` (they wrap); the !important hbox overrides go |
| 16 | `@media (max-width: 600px) \| .neo-theme-go .go-fb-fieldset .go-field-row > *` | CORE-EXISTS | answer rows `fieldRow(items, {minItemWidth: '20rem'})`: two cells no longer fit a phone |

Verdicts: CORE-EXISTS 7, KEEP 9. Expected after: 9 rules.

### iot/views/neo/style.css

Before: 13 rules.

| # | selector | verdict | replacement / reason |
|---|---|---|---|
| 1 | `.go-iot .go-iot-board, .go-iot .go-iot-board .go-card-row` | DELETE | zeroes core `go-card-row` spacing; core spacing stays |
| 2 | `.go-iot-output-icon` | NEW-CORE N3 `go-icon-inline` | `go-icon-inline` (also on the admin's Font Awesome `<i>`) |
| 3 | `.go-icon.go-iot-output-icon` | NEW-CORE N3 `go-icon-inline` | `go-icon-inline` (also on the admin's Font Awesome `<i>`) |
| 4 | `.go-iot .go-iot-sv-value` | CORE-EXISTS | `statHtml(value, label, {tone: alerting ? 'danger' : null})` |
| 5 | `.go-iot .go-iot-gauge-canvas` | DELETE | rule 6 centres the SVG; the card pads |
| 6 | `.go-iot .go-iot-gauge-canvas svg` | KEEP | gauge SVG chart surface (sizes, track and text fill of the module-drawn SVG) |
| 7 | `.go-iot .go-iot-gauge-size-single svg` | KEEP | gauge SVG chart surface (sizes, track and text fill of the module-drawn SVG) |
| 8 | `.go-iot .go-iot-gauge-size-double svg` | KEEP | gauge SVG chart surface (sizes, track and text fill of the module-drawn SVG) |
| 9 | `.go-iot .go-iot-gauge-track` | KEEP | gauge SVG chart surface (sizes, track and text fill of the module-drawn SVG) |
| 10 | `.go-iot .go-iot-gauge-text` | KEEP | gauge SVG chart surface (sizes, track and text fill of the module-drawn SVG) |
| 11 | `.go-iot-output-rows .go-iot-editor-card-title` | NEW-CORE N4 `go-ellipsis` | title `go-ellipsis` (+ `<strong>`) |
| 12 | `.go-iot-output-rows .go-card-row` | KEEP | drag-and-drop editor: the gap belongs to the drag items so a drop between cards lands next to a card |
| 13 | `.go-iot-output-rows .go-iot-editor-card` | KEEP | drag-and-drop editor: the gap belongs to the drag items so a drop between cards lands next to a card |

Verdicts: CORE-EXISTS 1, DELETE 2, KEEP 7, NEW-CORE 3. Expected after: 7 rules.
### New core pieces needed

Deduplicated; "Users" are the amd rules above that the piece replaces (other modules named where the same need is known). All of them go in theme-go `go/shared` unless said, so they load without importing a class (docs/neo-core-components.md "Styles of components").

| Id | Piece | Where | Users |
|---|---|---|---|
| N1 | Row tones round 2: `go-row-neutral` (grey tint), `go-row-muted` (secondary text), `go-row-text-danger/-warning/-info` (text colour, classic getRowClass), and `go-row-bold` / the new classes also on `tableHtml()` rows | `apps/go/grid/GridPanel.scss` + `go/shared/_detail-grid.scss` (tr rules next to `tr.go-row-success`) | invoices 8, 10, 22, 33, 99, 101; tasks 2-4 |
| N2 | GridPanel `rowColor: record => hex`: a low-alpha tint of a data colour (settings colours), not on a selected row, light/dark through color-mix, hex only (`hexColor()`), like Scheduler `eventFields.color` | `src/grid/GridPanel.mjs` + `GridPanel.scss` (`--go-row-color` on the row) | invoices 1-6, 9 (payment states from settings, match transfer) |
| N3 | `go-icon-inline`: a glyph in running text (about 1.2em, vertical-align text-bottom, small gap; colour from `go-muted` / tone classes) | `go/shared/_text.scss` | invoices 14, 15, 19, 53, 62, 95; tasks 5; crew 12; iot 2-3 |
| N4 | `go-ellipsis`: block, nowrap, hidden overflow, ellipsis (full text in `title`) | `go/shared/_text.scss` | invoices 136; crew 16-17; iot 11 |
| N5 | `go-details`: `<details>/<summary>` disclosure in markup (summary row with pointer, core expand glyph that rotates, no native marker) | `go/shared/_components.scss` | invoices 44-47, 56-57 |
| N6 | `go-spinner`: inline busy ring from the `spinner` mixin of `_loading.scss` (reduced motion included) | `go/shared/_loading.scss` | invoices 96-98 |
| N7 | `go-pad` everywhere (today only in a `go-card` or directly in a dialog body) and `go-gap` (dp(8) gap on a flex container), GOUI `.pad` / `.gap` | `go/shared/_layout.scss` | invoices 55, 59, 60, 92, 94, 103, 130, 131 |
| N8 | Scheduler `backgrounds[]` `tone` (success, warning, danger, info) and `color` (hex), like `eventFields.color` | `src/scheduler/Scheduler.mjs`, `TimelineColumn.scss` | crew 19-21 (diary overview bands could follow) |
| N9 | `go-avatar-xsmall` (18px, for a timeline bar) usable by `principalAvatarHtml()` | `go/shared/_common.scss` next to `go-avatar-small` | crew 18 |
| N10 | Comment bubble markup in shared: move the `.go-comment*` bubble rules from `CommentsPanel.scss` (loaded only with that class) to `go/shared`, export a `commentHtml({own, avatar, meta, html, attachments, tone})` helper, add `go-comment-<tone>` (an internal note: success) | `go/shared/_components.scss`, `src/detail/CommentsPanel.mjs` | tasks 7-23 (MessageCard) |

Not new, checked to exist: Notice markup classes (`go/shared/_components.scss` .go-notice, -info/-success/-warning/-danger), `tableHtml()` heads/colspan/row tints/`labels`/`totals`/`scroll`, `statHtml`, `fillBarHtml`, `swatchHtml`, `headingHtml`, `nameHeaderHtml`, `textToHtml` (src/Format.mjs, src/detail/cells.mjs), `go-cell-clickable`, `go-card-row`, `go-button-row`, `go-toolbar-compact`, `go-hint`/`go-muted`, `go-pre`, `GO.form.DisplayField`, `fieldRow()`, FormGroup `pad`/`addButtonText`/`row()`, Scheduler `eventFields.color`, GridPanel `go-row-bold`/`navigateOnRowClick` pointer.

### Order of work

1. **Core card (neo-ui)**: N1-N10 in theme-go / core classes, with demos in `#dev/modulecomponents` and tests in `tests/coreComponents*.test.mjs`; one table row each in docs/neo-core-components.md "Module style audits".
2. **One amd sweep card (amd branch neo, after 1 is merged)**: switch invoices, tasks, crew, iot, formbuilder and resthours to the pieces as in the tables above; delete every non-KEEP rule; the KEEP rules stay with a one-line comment and are listed in `allowlist-amd.json`. tasks and crew sheets end empty: delete them and their `moduleFiles()` entries. Browser check light/dark of invoices (detail, verification dialog, duplicate compare, overviews, FinTS dialogs, settings), tasks messages, crew planning, iot dashboard/editor, formbuilder designer on a phone width, resthours detail and editor.

## Open points (owner)

- amd/invoices: all 29 sheet-comment KEEPs were rejected. Looks that change: payment-order and FinTS banners become
  Notices, the duplicate-compare table scrolls sideways on phones instead of stacking per field, the per-type dashed
  frames of the overview editor go, the unreadable-IBAN input tint becomes a field hint; crew gender glyph colours go.
- amd: formbuilder designer hboxes → `fieldRow()` / `FormGroup.row()` and the iot board with core `go-card-row`
  spacing are not checked in a browser; amd N2 `rowColor` needs a check that a neo grid row takes a per-row style.
- sf/presenter `pr-cal*` month grid: KEEP (as resthours' slot matrix) or a core month-grid component.
- sf/dashboard My day section colours (birthday purple, mail blue): item list colour accents or dropped; CheckList
  `iconField` puts the icon after the name (classic before).
- sf/tours: the step editor hiding relies on a neo Dialog honouring `hideMode: 'visibility'` (unchecked).
