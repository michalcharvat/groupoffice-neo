# Calendar: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The neo port follows the 26 GOUI
calendar (`views/goui/script`); 6.8 had the legacy calendar module (`www/modules/calendar`, `GO.calendar.*`,
`GO\Base` controllers), which 26 keeps only as an install stub (`www/modules/calendar`: no JS). The 6.8 column names
the legacy class where one did the same job; the data model differs (6.8 events and participants, 26 JSCalendar
`CalendarEvent`). Files and implementation notes: `README.md`.

| 6.8 legacy (`www/modules/calendar`) | 26 GOUI (`views/goui/script`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|---|
| `CalendarModule.php` scripts | `Index.ts` (`modules.register`) | `Index.mjs` (`ModuleRegistry.register`) | |
| `Calendar.js` `GO.calendar.MainPanel` | `Main.ts` | `view/Main.mjs` `GO.community.calendar.view.Main` (`GO.modules.ModulePanel`) | route `#calendar` |
| `Calendar.js` (calendar tree / grids) | `CalendarList.ts` | `view/Main.mjs` west, core `GO.list.CheckList` (colorField, checkOnClick false, activeId) | Main |
| `CategoriesGrid.js` (admin grid) | `CategoryList.ts` | `view/Main.mjs` west (core `GO.list.CheckList`) | Main |
| — | `ProviderList.ts` (tasks, birthdays, holidays) | `view/Main.mjs` west (core `GO.list.CheckList`), providers in `CalendarAdapter.mjs` | Main |
| `ViewGrid.js`, `ViewGroupGrid.js` (views list) | `Main.ts` views | `view/Main.mjs` west (core `GO.list.CheckList`) | Main |
| `Calendar.js` `datePicker` | `Main.ts` `datepicker` | core `GO.component.DatePicker` with `enableRangeSelect` | Main west |
| `CalendarGrid.js`, `MonthGrid.js`, `ListGrid.js`, `ViewGrid.js` | `CalendarView.ts`, `WeekView.ts` (with `CalendarDayItem`: a `CalendarItem` with lane fields; neo sets them on `CalendarItem.mjs` in `WeekView` calculateOverlap()), `MonthView.ts`, `YearView.ts`, `SplitView.ts`, `ListView.ts` | `view/CalendarView.mjs` (base), `WeekView`, `MonthView`, `YearView`, `SplitView`, `ListView` (same names) | Main center |
| `ContextMenu.js`, `TaskContextMenu.js` | `CalendarView.ts` menus | `view/CalendarView.mjs` context menus | the views |
| `EventTemplate.js`, `Calendar.js` `formatQtip()` | `CalendarView.ts` tooltip | `view/CalendarView.mjs` tooltip, `CalendarItem.mjs` | the views |
| `Calendar.js` stores, event records | `CalendarItem.ts` | `CalendarItem.mjs` (view model: recurrences, permissions, save, RSVP, cut / copy / paste) | views, dialogs, detail |
| — | `CalendarAdapter.ts`, `Main.registerProviders()` | `CalendarAdapter.mjs` | Main |
| `EventDialog.js` | `EventWindow.ts` | `view/EventDialog.mjs` `GO.community.calendar.EventDialog` | Main, linkWindow, `ui.mjs` |
| `EventDialog.js` (`GO.calendar.SelectCalendar`) | `EventWindow.ts`, `EventDetail.ts` (`select` over `writeableCalendarStore`) | `form/WritableCalendarCombo.mjs` `GO.community.calendar.form.WritableCalendarCombo` (`GO.form.LocalCombo`) | EventDialog, EventDetail |
| `SelectCalendar.js` (`Settings.js`) | `PreferencesPanel.ts` (`combobox` over Calendar) | `form/CalendarCombo.mjs` `GO.community.calendar.form.CalendarCombo` (`GO.form.ComboBox`) | PreferencesPanel, CategoryDialog |
| `EventPanel.js` | `EventDetail.ts` | `view/EventDetail.mjs` `GO.community.calendar.EventDetail` (`GO.detail.Panel`, record = the item's data; cards links, comments, custom fields as GOUI; events without a key get no toolbar or cards) | Main east, EventDetailDialog |
| — | `EventDetail.ts` `EventDetailWindow` | `view/EventDetailDialog.mjs` | Main (events the user may not change), `ui.mjs` |
| `RecurrenceDialog.js` (this / all occurrences) | `CalendarItem.ts` questions | `view/ChoiceDialog.mjs`, `CalendarItem.mjs` | CalendarItem |
| `EventDialog.js` recurrence tab | core `RecurrenceField` | core `GO.form.RecurrenceField` | EventDialog, EventDetail |
| — | `EventWindow.openExceptionsWindow()` | `view/ExceptionsDialog.mjs` (core `GO.grid.GridPanel`, actionColumn undo) | Main |
| `ParticipantsPanel.js` | `ParticipantField.ts` | `view/field/ParticipantField.mjs` (core `GO.form.GridField` rows + `GO.form.AutocompleteField` input) | EventDialog |
| `EventDialog.js` (location) | `LocationField.ts`, `OnlineMeetingService.ts` (`OnlineMeetingServices` registry, `OnlineMeetingButton`) | `view/field/LocationField.mjs` (core `GO.form.AutocompleteField`: multiline, menuItem, buttons); online meeting: `view/EventDialog.mjs` button with a module's ModuleRegistry `onlineMeeting` config (replaces the registry) and addOnlineMeeting() | EventDialog |
| `EventDialog.js` (reminder) | `AlertField.ts` | `view/field/AlertField.mjs`, `alerts.mjs` (notification area) | EventDialog, EventDetail, CalendarDialog |
| `EventDialog.js` (category) | `EventWindow.ts` `autocompletechips` | `view/field/CategoryField.mjs` (core `GO.form.Chips` with `options`, `colorField`) | EventDialog |
| — | `EventWindow.ts` `mapfield 'links'` | `view/field/AttachmentsField.mjs` (core `GO.form.AttachmentsField`, the links map as its list) | EventDialog |
| `AvailabilityCheckWindow.js` | `AvailabilityWindow.ts` | `view/AvailabilityDialog.mjs` | EventDialog (via Main) |
| `AttendanceWindow.js`, `views/Extjs3/Invitation.js` (e-mail) | `Index.ts` `addEmailAction()` | `itip.mjs`, `view/ItipPanel.mjs`, `view/InvitationsDialog.mjs` (answers are `GO.button.Button`s) | e-mail message, Main inbox button |
| `CalendarDialog.js` | `CalendarWindow.ts` | `view/CalendarDialog.mjs` | Main west |
| — | `PublishField.ts` | `view/field/PublishField.mjs` `GO.community.calendar.field.PublishField` | CalendarDialog, ResourceDialog |
| `CategoryDialog.js` | `CategoryWindow.ts` | `view/CategoryDialog.mjs` | Main west |
| `ViewDialog.js` | `ViewWindow.ts` | `view/ViewDialog.mjs`, `view/field/CalendarIdsField.mjs` | Main west |
| `GroupsGrid.js`, `ResourcesGrid.js` | `ResourcesWindow.ts` | `view/ResourcesDialog.mjs` (two core `GO.grid.GridPanel`s, row ⋮ as actionColumn) | Main ⋮ Resources |
| `GroupDialog.js` | `ResourcesWindow.ts` `ResourceGroupWindow` | `view/ResourceGroupDialog.mjs` | ResourcesDialog |
| `CalendarDialog.js` (resource) | `ResourceWindow.ts` | `view/ResourceDialog.mjs` | ResourcesDialog |
| — | `SubscribeWindow.ts` | `view/SubscribeDialog.mjs` (core `GO.grid.GridPanel` over a scrollLoad JmapStore, actionColumn `buttonText` Subscribe) | Main west |
| — | `SubscribeWebCalWindow.ts` | `view/WebcalDialog.mjs` | Main west |
| — | `CalendarSubscribe.ts` | not needed: nothing imports it in 26 (subscribing goes through `SubscribeWindow.ts`, neo `view/SubscribeDialog.mjs`) | |
| `Calendar.js` `importIcs()` | `CalendarList.importIcs()` | `view/ImportDialog.mjs` | Main calendar menu |
| `Settings.js` (`GO.calendar.SettingsPanel`) | `PreferencesPanel.ts` | `view/PreferencesPanel.mjs` | My account → Calendar |
| `ColorPickerDialog.js` | core `colorfield` | core `GO.form.ColorField` | CalendarDialog, CategoryDialog, ResourceDialog, WebcalDialog |
| — | `Index.ts` `linkDetailCards`, `linkWindow` | `linkDetailCards.mjs`, `linkWindow.mjs` | detail of every linked entity, "Add link" → Event |
| — | `Index.ts` entity permissions | `view/shareCard.mjs` (`CALENDAR_LEVELS`) | CalendarDialog, ResourceDialog |
| — | `Index.ts` stores | `data.mjs` (subscribed calendars, categories, views, resource groups, preferences) | everything |
| — | core `DateTime`, `Recurrence` | `util/date.mjs`, `util/Recurrence.mjs` | everything |
| `SelectDateDialog.js` (copy an event to a date) | — | not needed: copy / paste in the views (`CalendarItem.mjs`, GOUI) replaced it | |
| `SelectCalendarDialog.js`, `SelectCalendarWindow.js` | — | not needed: nothing opens them in 6.8 any more | |
| `CustomFieldSetDialog.js` | — | not needed: custom field sets are core (System settings → Custom fields) | |
| `views/Extjs3/EventTpl.js` (`GO.calendar.EventTpl`) | — | not needed: listed in `scripts.txt` only, nothing in 6.8 uses it | |
| — | `SystemSettings.ts` (birthday calendar on / off) | `view/SystemSettingsPanel.mjs` `GO.community.calendar.view.SystemSettingsPanel`; `data.mjs` `loadSettings()` | System settings → Calendar; Main drops the birthday provider |
| `Portlet.js`, `PortletSettings.js` (start page) | — | not ported: 26 has no calendar portlet; the neo dashboard replaces start page portlets (owner 2026-12-19) | |
| `views/Extjs3/PrintCategoryCountDialog.js` | — | not ported: 26 has no category count report; neo follows 26 for core modules (owner 2026-12-19) | |

## Decisions

- **The event's calendar picker stays on `calendarData`, as one component.** GOUI's `writeableCalendarStore`
  queries `{isSubscribed: true, davaccountId: null, permissionLevel: 30}`. A JMAP `CalendarCombo` with that filter
  would also list webcal calendars (the user manages them, but `myRights.mayWriteOwn` is false: they are read only),
  and `Calendar/query` has no filter that leaves them out. `WritableCalendarCombo` lists
  `calendarData.writableCalendars` (`mayWriteOwn`) as before and adds the event's own calendar when the user may
  not add to it. It replaces the two inline LocalCombos of EventDialog and EventDetail, which each built that list.
- **CategoryDialog uses `CalendarCombo`** with `{isSubscribed: true, davaccountId: null, permissionLevel: manage}`:
  the same calendars as before (subscribed, managed). GOUI lists every managed calendar, subscribed or not.
  A category's calendar that is not in the list (unsubscribed since) is shown by name through Entity/get.
- **Resources can be published (GOUI `PublishField`, 26.0 2026-11-23).** The neo ResourceDialog had no publish
  switch; it gets the same `PublishField` as the CalendarDialog, shown to the admins of a saved resource. The field
  shows GOUI's hint and labels the URL; switching saves at once (`Calendar/set` `publish`) as before, and users
  who may not administer a published calendar still see its URL. An error is a notification now (the dialog used
  to show it in its form) and the switch goes back to the last saved state.
- **CategoryDialog's calendars keep the sidebar order** (`groupId`, `sortOrder`, `name`, as `data.mjs`): its
  `CalendarCombo` overrides `jmapSort`.
- **The sidebar lists stay in Main.** GOUI's `CalendarList`, `CategoryList` and `ProviderList` are used
  once, by `Main.ts`; their state (visible calendars, the view mode, saving visibility, the calendar menus) lives in
  Main, which renders them through core `GO.list.CheckList`. No other page shows them.
- **Other modules decorate the days through a registry key, not by patching the views.** Classic sf/openweather
  put its forecast icons into the month grid after `renderMonthView` (ExtJS override); the neo views render their
  own vdom and have no such hook. `calendarDayDecorators` (`CalendarAdapter`, `docs/neo-small-modules.md`) lets any
  module add an icon, text and tooltip per day to the week / day view head and the month view day cell. 26 GOUI has
  no counterpart.
- **The Resources dialog filters the resources, not the groups** (2026-12-14). GOUI sends
  `permissionLevel: MANAGE` for both, but `ResourceGroup` is a plain `Entity` and the server drops the unknown
  filter, so every group comes back in GOUI too. The resources are `Calendar` (ACL): neo filters them like GOUI.
  The menu entry is there for every user as in GOUI; adding, deleting and the group menu need `mayChangeResources`.
- **A changed occurrence opens with its own values** for title, location, description, free/busy, participants,
  reminders and categories. Privacy is not in that list: the server never stores it in an override
  (`RecurrenceOverride::Ignored`).
- **The ICS import picks among the subscribed calendars that are no resource** (`calendarData`) and that the user
  may add events to (`myRights.mayWriteOwn`; the free/busy-only ones are subscribed too), the one of the menu
  first. GOUI lists the sidebar store; neo already left resources out of the Import menu entry.
- **The event tooltip has no "by <creator>"**: GOUI adds it only when the event carries `creator` / `modifier`
  objects, which `CalendarEvent/get` never sends, so GOUI never shows it either.
- **The participant search shows 20 matches**, as GOUI (`ParticipantField.ts` `limit = 20`).
- **The availability dialog keeps Cancel / Apply** where GOUI applies the time while dragging; it shows the
  participants' avatars and "Organizer" / "Available" like GOUI.
- **An occurrence's reminder is shown but not saved per occurrence**, as GOUI (`patchOccurrence()` patches
  start, duration, title, freeBusyStatus, location, status, description, categoryIds and participants). A field
  the override removes (`null`) shows the series value in the dialog, as GOUI's `for (k in ev.patched)`.
- **A resource booked by choosing a resource calendar is added asynchronously**, as GOUI EventWindow; a Save in
  the same instant can go without it.
