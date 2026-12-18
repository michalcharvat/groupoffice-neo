# neo calendar on phones (2026-12-16)

Card chain for a phone calendar in the spirit of Syncfusion Flutter SfCalendar, built on the existing views of
`www/go/modules/community/calendar/views/neo/view` (no rewrite). Module notes: the module's `views/neo/README.md`.
One phone spec for all cards of the chain: `views/neo/e2e/calendarPhone.spec.mjs` (390px wide); each card extends it.

## Recurrence: how the views get occurrences (checked 2026-12-16)

- **Server**: `CalendarEvent/query` with the filter `{after: 'Y-m-d', before: 'Y-m-d'}` returns the **master events**
  (never single occurrences) whose span overlaps the range: `before` → `firstOccurrence < before`, `after` →
  `lastOccurrence > after OR lastOccurrence IS NULL` (`CalendarEvent::defineFilters()`). `firstOccurrence` /
  `lastOccurrence` are kept by `updateOccurrenceSpan()`: `until` + duration for an `until` rule, the end of the last
  occurrence for a `count` rule (iterated up to `MAX_RECUR`, 2058-01-01), NULL for an endless rule, and overrides moved before the start or after the end of the series widen the span.
  So an endless series comes back for every range after its start. No limit is sent (`limit` 0 = all) and
  `Entity/get` of the ids has no cap.
- **Client expansion**: `CalendarAdapter`'s `event` provider loads the list for one period, its `items(start, end)`
  runs `CalendarItem.expand(event, from, until)` per event. `expand()` uses the module's own RRULE expander
  (`util/Recurrence.mjs`, `loop(from, to)` walks from DTSTART each time; daily for 10 years is ~3650 steps, a
  `MAX_PERIODS` of 50000 periods ends it).
  - **Overrides** (`recurrenceOverrides`): `excluded` ones are skipped; a moved/changed one is an item at its own
    `start` (it shows in a range even when its original recurrence id is outside it); the expander skips
    recurrence ids that have an override.
  - **Multi-day** events: the loop starts `1 + span days` before `from`, so an occurrence that began before the
    range and still runs is included; every item is clipped by `item.end > from && item.start < until`.
  - **All-day** (`showWithoutTime`): no zone conversion. **Timed** events with a `timeZone` are converted to the
    user's zone in the `CalendarItem` constructor (`toUserTime`); `expand()` works with a day of margin on both
    ends because the conversion can move an occurrence across the range edge. That margin is client side only:
    the range sent to the server is `ymd(start)` / `ymd(end)` without one, so a helper that queries a page should
    widen its query by a day on both ends itself (the clip in `expand()` drops what falls outside).
  - Recurrence ids always carry a time (`ymdhis`), also for all-day events (GO convention).
- **Range**: any range works; nothing is tied to the shown view. But the adapter holds **one list for one period**
  (`load(start, end)` replaces `provider.list`, a newer load drops an older answer by `generation`, a
  `CalendarEvent` push reloads that one period).

### What the schedule view (endless list) and the month agenda need

**Works without a server change; needs a store helper.** Page by page loading of occurrences:

1. Per page `[start, end)`: `provider.load(start, end)` (or the same `CalendarEvent/query` filter incl. the
   adapter's `filter`: calendars, categories, saved filter) and `CalendarItem.expand(e, start, end)` for each event.
   Don't call `adapter.goto()`: it replaces the shown view's period.
2. **Dedupe by `item.key`** (`<eventId>/<recurrenceId>` or `<eventId>`): an endless series comes back in every page
   and a multi-day occurrence crossing a page boundary is yielded by both pages.
3. **Push**: listen for `CalendarEvent` changes (as the adapter does) and reload the loaded pages; the adapter's
   reload only covers its own period.
4. The other providers (holidays, tasks, birthdays) have the same `load(start, end)` / `items(start, end)` pair
   and can be paged the same way, but **not deduped by `key`**: tasks all have `key: '-'`, holidays and birthdays
   `''`; give them an identity per provider (task id, holiday date + title, contact id) first; the `personalCalendarId` ordering and `showDeclined` filter of the event
   provider's `items()` must be kept (copy or factor it out of `items()`).
5. A page per month (the ListView's current period) keeps the server answers small; each page query returns all
   endless series again, which is fine (they are few, expansion is client side).

The month agenda reads the shown month's items from the adapter (MonthView already loads the month) and needs no
paging; it only needs the day list of the schedule card.

## Touch drag and resize, "+N more" (checked 2026-12-16)

For card `neo-calendar-touch-drag-drop-and-resize`:

- (before card 4) `CalendarView` handles drag, resize and drag-to-create with **mouse events only**: `mousedown` / `mousemove`
  (`local: true`) / `mouseup` DOM listeners (`CalendarView.construct()`, `onDragDown/Move/Up`). There are no
  touch or pointer listeners in `CalendarView`, `WeekView` or `MonthView`. On a touch screen the browser sends
  only the compat `mousedown` + `mouseup` after a tap (no `mousemove` while the finger moves), so **touch drag,
  resize and drag-create do not work today**; a tap acts as a click.
- The period swipe (`Main.onSwipeStart/Move/End`) listens to `touchstart` / `touchmove` / `touchend` on the cards
  container without `preventDefault()`, so native vertical scrolling stays; a long-press move must cancel the swipe
  (e.g. set `Main.swipe.cancelled`) and stop the native scroll while dragging.
- MonthView has "+N more" (`MonthView` `showMore` cell, `.more` row `data-action="dayClick"`): a full cell shows
  `t('+ {n} more')`, a tap opens the day view.

## Touch drag and resize (card 4, 2026-12-16)

- **neo's drag sensor** (`Neo.main.addon.DragDrop`, `main/draggable/sensor/Pointer.mjs`): every item the user may
  change carries `neo-draggable` (`CalendarView.eventNode()`). On touch a hold of the sensor's `touchDelay` (200ms,
  neo's default, global) arms a drag; a finger that moves before it scrolls natively (pan-y) and the browser cancels
  the claim. Once armed, the sensor's non-passive `touchmove` listener stops the page from scrolling, and pointer
  capture on `<html>` brings the moves and the release as `drag:move` / `drag:end` (`targetPath` = the nodes under
  the finger, with rects). `CalendarView.onSensorDragStart()` starts the same `dragDown()` the mouse uses, so
  move, day move (month, weeks, all day row), resize and the recurring question (this / following / all) are
  the mouse path's. `drag:cancel` (the browser took the pointer) restores the stored times.
- **Mouse too**: the sensor also claims a mouse press on an item after 5px. The mouse drag began on `mousedown` and
  continues; from the sensor's `drag:start` its capture sends the moves as `drag:move` (no more `mousemove` /
  `mouseup` reach the view) and fires `mouseleave` on the view, which no longer ends a sensor drag
  (`drag.sensor`). Desktop spec: `calendar.spec.mjs` "the mouse moves and resizes an item".
- **Keep the touched node**: the touch events go to the node the finger touched down on. When the view removes it
  (an item moved to another day gets another node id), `touchmove` no longer reaches the sensor's window listener,
  the page pans and the browser cancels the drag. So during a touch drag the dragged item's first drawn node keeps
  the touched node's id (`drag.nodeId`, `eventNode()`; `update()` resets `drag.placed` per build) and neo moves
  that node instead of replacing it.
- **Resize grips**: the selected item of the week / day view shows `.go-cal-grip` start / end (`neo-draggable`
  themselves: the sensor's path starts at the claimed node, so a grip without the class never shows up in
  `drag:start`; stable ids; `touch-action: none`), only for `(pointer: coarse)` and only on an item within one day
  (a resize keeps both ends on the column's day). The grips take the middle half of the edges, so the sides of a
  short item still move it. A tap selects, a long press on a grip resizes.
- **Swipe**: a touch drag fires `touchDrag`, Main cancels its period swipe. A drag:start after the finger already
  moved more than 8px (`touchTravel`, a horizontal swipe the browser does not take) is ignored.
- **Limits**: no resize in the month / weeks views (as with the mouse); no autoscroll at the edge of the hours while
  dragging; a long press without moving does nothing (no context menu); the hold is neo's global 200ms.
  From the mouse path, so the same with the mouse (Codex review, 2026-12-16): a day move of a multi-day item grabbed on a
  later day jumps its start to the finger's day (`moveDay`); an adapter reload during a drag gives new items, so
  the kept node and the preview are lost; Escape during a drag sends `drag:cancel` only to a neo drag zone, and the
  calendar has none, so the release still saves.

## Gestures and navigation (card 1, 2026-12-16)

- **Swipe** left/right on the views goes to the next/previous period (existing `Main.onSwipe*`, 50px, mostly
  horizontal, a second finger cancels). The new period slides in from the side of the swipe: `go-cal-slide-next` /
  `go-cal-slide-prev` on the cards container, a CSS animation (`view/Main.scss`), removed after 300ms. Raw touch
  events, no neo `pan:start` listeners (no neo pan policy; see "Phone list" in `docs/neo-core-components.md` if a
  later card adds pan listeners). The cards container has `touch-action: pan-y pinch-zoom`: vertical scrolling stays
  native, a horizontal pan is never the browser's. Without it Chrome now and then took the pan, sent
  `touchcancel` and no more `touchmove` / `touchend`; `touchcancel` now resets the swipe.
- **Lost touches**: when a view redraws the node under the finger (its events arrive, a push reload), the following
  `touchmove` / `touchend` go to a detached node and never reach neo's listeners. A swipe started then is lost; the
  left-over state expires after 1s (`swipe.at`), so it does not cancel the next swipe as a "second finger".
  Limits of the time window (neo sends no finger count): a second finger after more than 1s starts a fresh swipe,
  and a swipe within 1s of a lost one is taken as a pinch. Two swipes in the same direction within 300ms
  animate once. The
  touch drag card meets the same: start a drag only on a node that stays, or redraw nothing while a touch is down.
  The phone spec waits until the month view stops changing before it swipes.
- **Period title** (`go-cal-period-title`) is a button: a tap opens a `GO.menu.ComponentMenu` with neo's
  `DateSelector` (first weekday of the user), a picked day goes there in the current view.
- **+ button** (`go-cal-fab`, round, bottom right) while the toolbar's "New event" is hidden (`go-cal-for-phone`,
  calendar at most 1000px wide): a new event on the selected day (`Main.date`) at the current hour.

## Schedule view (card 2, 2026-12-16)

The List view (`view/ListView.mjs`, route `calendar/list/<date>`) is an endless agenda, phone and desktop alike
(on desktop the event detail stays next to it).

- **Day list, reusable** (month agenda card): `util/schedule.mjs` `groupByDay(items, start, end)` (an item on every
  day it overlaps, a zero-length one on its start day; per day the items that fill the day first, then by start and
  title) and `scheduleRows(days, {start, end, today, months})` (a header per month of the range, also an empty one,
  a row per item of a day with `first` on the day's first, `empty` row for today without items; ids
  `m<YYYY-MM>` / `<YYYY-MM-DD>#<n>`, stable across reloads). `timeLabel(item, day)`: All day / start - end / only the
  start on a longer item's first day, only the end on its last. `view/DayList.mjs` (a `GO.list.PhoneList` with its
  own store, `GO.community.calendar.ScheduleTile` rows: day badge, colour bar) shows them: `setRows(rows)`, `selectItem` on a
  tap, Edit on a rightward swipe, Delete on a leftward one (disabled as in the item's context menu), headers and the
  empty row take no tap or swipe; `reload()` is the pull's hook. For the month agenda: `months: false`.
- **Paging**: a month per page, `loadPage()` runs every enabled adapter provider's `load()` a day wider on both
  ends and its own `items()` over that list (`p.items.call({...p, list}, start, end)`), so expansion, the personal
  calendar order and `showDeclined` stay the provider's. Each page shows only its own days, so a multi-day item or
  an endless series that every page returns never shows twice: **no dedupe by key needed**. `goto(date)` loads the
  month before, of and after the day, then more months after it until 20 rows follow the day (else the browser caps
  the scroll and the day cannot reach the top), then scrolls the day (a 1st: its month header) to the top. Rows
  within 5 of the mounted edge load the next month (`onCreateItems()`), not while `goto()` positions.
- **Scroll anchoring**: `Neo.list.Buffered` keeps the first visible record on a store change, but not from
  `scrollTop` 0; `showPages()` does it then. A jump (`scrollToPx(top, true)`) waits for the rows' update before it
  syncs the DOM, and for 500ms undoes scroll events that report another place: emptying or shrinking the rows makes
  the browser report a clamped scroll late, after the jump, which put the list back (flaky before, 4 of 10 runs).
- **Reloads**: own `stateChange` listener (types of the enabled providers with `watch`, which `loadPage()` also
  `client.watch()`es) and Main's `refresh()` (filters, preferences, an adapter reload) reload all loaded months; calls
  during a reload share one queued reload after it. A month that was loading while a reload was asked (`extend()`,
  `goto()`) loads again. `destroy()` drops answers still on their way. The ListView no longer calls `adapter.goto()`.
- **Desktop**: right button = the item menu of the other views (`CalendarView.showItemMenu()` called on the list),
  double click opens, Delete deletes the tapped item. A day without items from it to the end of its month scrolls
  to its month header.
- **Tap**: `Main.onListSelect()` shows the item in the side detail when it is shown (its DOM width), else in
  `EventDetailDialog` (tasks and birthdays open their module; linked-calendar items have a no-op `open()`). The period swipe of Main skips the list (its rows
  swipe). The pull ring is `listPull` in the list card (`go-phone-pull-host`, `list/PhoneList.scss`).
- **Limits**: pull to refresh is wired but rarely reachable: the list loads the month above before the top, so it
  seldom stands at `scrollTop` 0. The period title does not follow the scrolled month. A zero-length event exactly
  at midnight of the 1st is dropped by `CalendarItem.expand()`'s clip (`end > from`), as in the other views.

## Month with agenda (card 3, 2026-12-16)

On a phone (`watchPhone()`, at most 576px) the month view is compact, with the selected day's agenda below it.
The start view (route `#calendar` without a period) is the month there, and the `startView` preference applies only on
wider screens.

- **Compact**: Main calls `MonthView.setPhone()`, and `render()` makes a month compact on a phone. The "weeks"
  view shares the MonthView but keeps its lines and shows no agenda. In compact mode week rows are 52px high and draw no lines. Each day shows a
  dot per item in its colour, at most `dots` (3); the per-day items come from `groupByDay(viewModel, …)`. Week
  numbers and "+N more" are hidden. The selected day has a ring, and today keeps its filled circle.
  `calendarDayDecorators` stay small in the cell's top right corner; a second one sits next to the first, and a
  third would overlap.
- **Tap a day**: in compact mode `onViewClick()` selects the day anywhere in the cell, including its number, and
  never opens the day view. `onDragDown()` does nothing, so a tap creates no event. `selectDay` {day} sets
  `Main.date`, which the + button and the next swipe use. The route stays on the shown date, because a route change
  would reload the month. A tapped day of the previous or next month fires `monthClick`, which goes to that
  month, so `forward()` continues from there.
- **Agenda**: a `GO.community.calendar.DayList` (`monthAgenda`, cls `go-cal-month-agenda`), created by Main next to the
  MonthView in a vbox card and passed to it as `agenda`. `render()` fills it with `scheduleRows(groupByDay(viewModel,
  day, day + 1), {today: day, months: false})`. Passing the selected day as `today` shows "No events" on an empty
  day. A tap goes to `Main.onListSelect()` (opens `EventDetailDialog`). A swipe on a row edits or deletes it, and
  `onSwipeStart()` ignores touches on the agenda. A swipe on the grid changes the month.
- **CSS**: `.go-cal` is `height: 100%`, and the vbox gives the MonthView an inline `flex`, which neo does not update
  when `flex` changes at runtime. The compact class overrides both with `flex: none !important; height: auto`.
- **Start view**: `startView()` awaits `isPhone()`. A route that arrives meanwhile (`routeCount`) wins.
- **Limits**: a day with more than 3 items shows no "more" mark.
