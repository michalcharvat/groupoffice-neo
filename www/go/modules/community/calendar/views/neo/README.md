# Calendar – neo.mjs UI

Port of the GOUI calendar (`../goui/script`) to the neo webclient (`www/views/neo`). Component map 6.8 → 26 → neo
and its decisions: `PORTING.md`.
Styles: theme-go, `www/views/neo/resources/scss/src/apps/go/calendar/` (class
`GO.calendar.X` → `X.scss`, `GO.calendar.field.X` → `field/X.scss`; shared mixins in
`_cal.scss`). Rebuild with `npm run build-themes` in `www/views/neo`.

## Files

| Path | GOUI | What |
|---|---|---|
| `Index.mjs` | `Index.ts` | ModuleRegistry entry: routes (`CalendarEvent` → `event/<id>`), quick add, My account card |
| `data.mjs` | `Index.ts` stores | user (`calendarPreferences`, time zone, first weekday, e-mail aliases), module rights (session capability), subscribed calendars (+ owner principals), categories, views, resource groups; reloads on push, fires `change` |
| `util/date.mjs` | `DateTime`, `DateInterval` | local "wall time" dates, ISO weeks, user time zone conversion (`toUserTime`); parsing (`parseDate`), ISO durations (`addDuration`, `diffDuration`) and day/month names come from neo core `src/DateUtil.mjs` / `src/Format.mjs` |
| `util/Recurrence.mjs` | core `Recurrence` (ical.js) | own RRULE expander: daily/weekly/monthly/yearly, interval, count, until, byDay (nth), byMonthDay, byMonth, byYearDay, byWeekNo, bySetPosition |
| `CalendarItem.mjs` | `CalendarItem.ts` | view model: expand recurrences/overrides, permissions (`mayChange`, `mayMove`, `calendarPrincipal`), save/patch (this / this and future / all), schedule question, delete, RSVP, cut/copy/paste. Dialogs via `CalendarItem.ui` (set by Main) |
| `CalendarAdapter.mjs` | `CalendarAdapter.ts` + `Main.registerProviders()` | providers event, holiday, task, birthday; tasks/birthdays open through the other module's route |
| `view/Main.mjs` | `Main.ts`, `CalendarList.ts` | layout, toolbar, routes, sidebar (core GO.component.DatePicker, views, calendars, other, categories, filters), dialog openers |
| `view/CalendarView.mjs` | `CalendarView.ts` | base of the views: event vdom, selection, context menus, day drag (month, all day row) |
| `view/WeekView.mjs`, `MonthView`, `YearView`, `SplitView`, `ListView` | same names | the views |
| — | — | `view/TimelineView.mjs` (a SplitView): a row per shown calendar or resource over the hours of a day (`timeline-1`) or a week (`timeline-7`), scrolled sideways; drag over the hours creates, drag of an item moves it by the hour |
| — | — | `view/DayList.mjs`, `ScheduleTile`, `util/schedule.mjs`: the day list of the schedule view (`ListView`, an endless list since 2026-12-16) and the month agenda, see `docs/neo-calendar-phone.md` |
| `view/EventDialog.mjs`, `EventDetail.mjs`, `EventDetailDialog.mjs`, `ExceptionsDialog.mjs` | `EventWindow`, `EventDetail` | editor and detail |
| `form/CalendarCombo.mjs`, `form/WritableCalendarCombo.mjs` | `combobox` over Calendar, `select` over `writeableCalendarStore` | calendar pickers (JMAP; the event's calendar from `calendarData`) |
| `view/field/*` | `AlertField`, `ParticipantField`, `LocationField`, `PublishField`, … | form fields (native select, suggestions, chips, colour, publish switch) |
| `view/CalendarDialog`, `CategoryDialog`, `ViewDialog`, `WebcalDialog`, `SubscribeDialog`, `ImportDialog`, `Resource*Dialog`, `AvailabilityDialog`, `InvitationsDialog`, `PreferencesPanel` | the GOUI windows | admin dialogs |

## Notes

- **Views render plain vdom** and handle all mouse input with delegated DOM listeners
  (`data-uid`, `data-date`, `data-day`, `data-action` attributes). Geometry for drag &
  drop comes from the `rect` of the path nodes neo sends with every mouse event; mousemove
  is a `local: true` listener.
- **Saving an event bypasses `DataSourceForm.submit()`**: `EventDialog.submit()` sends the
  modified values through `CalendarItem` (schedule question, recurring choice,
  `sendSchedulingMessages`).
- **Push**: `CalendarEvent` changes reload the period (adapter). Per-user calendar
  properties (colour, visibility) don't always arrive as a push: dialogs reload
  `calendarData` after saving.
- **Day decorators of other modules** (ModuleRegistry `calendarDayDecorators`, e.g. sf/openweather's forecast):
  `CalendarAdapter.loadDecorators()` / `decorations(date)`, drawn by `CalendarView.dayDecorations()` in the
  WeekView head and the MonthView day cell (`.go-cal-day-deco`). Contract and rules: `docs/neo-small-modules.md`,
  "Calendar day decorators".
- **Not ported**: e-mail iTIP buttons and `go.openIcs` (ExtJS e-mail module), alert
  panel buttons.
- **Swipe**: neo sends touch coordinates only with `touchmove` (`deltaX`/`deltaY` since the
  previous move), so `Main` sums them between `touchstart` and `touchend`.
- **Touch drag**: items are `neo-draggable`; neo's drag sensor arms on a long press and sends `drag:*`, which
  `CalendarView.onSensorDragStart/Move/End/Cancel()` feed into the mouse drag code (`docs/neo-calendar-phone.md`).
- **Phone**: swipe slide animation, date picker on the period title, floating + button, month with agenda, and the
  recurrence / touch findings for the phone cards: `docs/neo-calendar-phone.md`; spec `e2e/calendarPhone.spec.mjs`.
- Test user: no calendar admin rights, so categories / views / resources dialogs were
  only checked to open; the server refuses categories without `mayChangeCategories`.
