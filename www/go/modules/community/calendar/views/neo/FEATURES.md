# Calendar: feature checklist and e2e coverage

`PORTING.md` maps components; this file lists **behaviours** and says which ones a test proves. Made 2026-12-17 by
reading every handler, menu, JMAP call, route and right check of 26 GOUI (`views/goui/script`) and neo (`views/neo`),
then finding a test for each: the e2e specs in `views/neo/e2e/` and the mocha unit tests in `www/views/neo/tests/`.
Line numbers as of that date. The rows of `calendarEvents.spec` and `calendarSidebar.spec` were added by coverage
card M04 (2026-12-18).

Found on the way (2026-12-18): deleting only one occurrence ("This event") of a series that had no exceptions yet
failed on the server (`The path recurrenceOverrides/… doesn't exist`, a JSON pointer into a missing map); fixed in
`CalendarItem.removeOccurrence()`, which now sends the whole map then, as `patchOccurrence()` and GOUI do. And the
views did not redraw after the user's own change (an excluded occurrence, a deleted series, an occurrence's new
title) until its push came, which can take 20 s (the server spreads pushes, `ssePushSpread`): `CalendarAdapter`
now reloads the period on the client's `change` of its own set as well (board card
`20261218-000639-calendar-view-not-redrawn-after-own-seri`).

**Result (229 behaviours):**

| | rows | share |
|---|---|---|
| neo code present | 229 | 100 % |
| proven (✓): an e2e asserts it through the UI, or for a logic row a unit test asserts the logic (unit ✓: 27 rows) | 110 | **48 %** |
| touched (◐): part asserted, or the test calls a method instead of the control | 100 | 44 % |
| no test (✗) | 19 | 8 % |

So "surely ported" (proven by a test) is 48 %, 92 % counting the partial rows.

## Gaps

None. The four found on 2026-12-17 (rows 15, 37, 55, 59) were added by board card
`20261218-000639-calendar-neo-gaps-saved-filter-descripti` (2026-12-18), each with an e2e test in `calendarSidebar.spec`.

Not counted: behaviour that the core coverage cards prove for every module: the core RecurrenceField (rule editing
and its text, row 149 counts only the binding), GO.form.Dialog custom fields, the share panel (permission cards, rows
16, 187, 197), the server side of the print page (row 29 counts the menu) and the phone shell (bottom bar, back
navigation).

Legend, column e2e: ✓ = an e2e test clicks or types like a user and asserts the outcome or the JMAP end state;
◐ = an e2e touches it but asserts only part, or calls a method (`onNew`, `openEventById`, `openCategoryDialog`,
`setValues`, …) instead of using the control; ✗ = no e2e. Rows whose core is pure logic (date math, recurrence,
overlap layout, mapping, permission getters) also count a mocha unit test that asserts that logic: "unit ✓" (counted
as ✓) or "unit ◐" (counted as ◐). A unit test of a row that is not logic does not count ("unit only", ✗). A test
that only opens something does not prove a row about saving it.

Paths: `G` = `views/goui/script/`, `N` = `views/neo/` (both under `www/go/modules/community/calendar/`), core =
`www/views/neo/src/`; tests by file name and line of the test.

## Entry points and routes

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 1 | Module registers only with the `go:community:calendar` capability; tab "Calendar" in the main menu | G`Index.ts:404`, `:438` | N`Index.mjs:7`, `:12` | every spec opens the module by `openModule`; the capability gate (no module without it) not tested | ◐ |
| 2 | Route `calendar/<month\|list\|week\|day\|year>/<Y-m-d>` shows that span at that date | G`Index.ts:425` | N`view/Main.mjs:99`, `:1007` | calendarSidebar.spec:22 (week, month, year, day routes: hash and period title) | ✓ |
| 3 | Route `calendar/<days\|weeks\|split>-<n>/<Y-m-d>`, amount capped at 373 | G`Index.ts:428` | N`view/Main.mjs:100`, `:1013` | calendar.spec:410 `split-5`, calendarPhone.spec:206 `weeks-14`, calendarSidebar.spec:22 `days-5`; calendarDialogLogic.test (routeSpan caps the amount at 373) | ✓ |
| 4 | Route to one event opens it (notification click, search result): GOUI `calendarevent/<id>`, neo `calendar/event/<id>` | G`Index.ts:430` | N`Index.mjs:18`, `view/Main.mjs:1021`, `:1317` | calendar.spec:17 calls `openEventById`, the route `calendar/event/<id>` is not used | ◐ |
| 5 | Plain `#calendar` opens the preferred start view (`startView` pref, default month) | G`Main.ts:370` | N`view/Main.mjs:1030`, `:1038` | calendarPhone.spec:206 (month as start view on a phone); the `startView` preference not tested | ◐ |
| 6 | Unknown span in a route falls back to month | — | N`view/Main.mjs:1206` | calendarDialogLogic.test (setSpan: an unknown span gives month) | unit ✓ |
| 7 | Header "+" → Event (quick add): a new event at the current hour | — | N`Index.mjs:16`, `view/Main.mjs:1311` | calendarEntryPoints.spec:68 (header + → Event: the editor at a whole hour, stored) | ✓ |
| 8 | Badge on the module tab: count of open invitations (`CalendarEvent/countMine`), refreshed on CalendarEvent changes | G`Index.ts:410` | N`Index.mjs:20` | calendarEntryPoints.spec:15 (the badge counts the open invitation, one less right after Accept: own changes recount, src/Badges.mjs) | ✓ |
| 9 | "Add link" → Event on another item: event tomorrow at this hour in the default calendar, title = item name, linked on save | G`Index.ts:339`, `EventWindow.ts:402` | N`linkWindow.mjs:20` | calendarEntryPoints.spec:68 (Add link → Event on a contact: tomorrow, linked); the default calendar not asserted | ◐ |
| 10 | "Add link" → Event from a contact adds the contact as participant (organizer first) | G`Index.ts:353` | N`linkWindow.mjs:49` | calendarEntryPoints.spec:68 (the contact and the organizer as participants); their order not asserted | ◐ |
| 11 | "Add link" without a writable calendar: error "There are no calendars to add an appointment." | — (GOUI opens "No writeable calendars", row 104) | N`linkWindow.mjs:25` | — | ✗ |
| 12 | Link cards "Upcoming appointments" / "Past appointments" in other items' details (Link filters eventsAfter / eventsBefore); neo adds a "+" to add a linked event | G`Index.ts:365` | N`linkDetailCards.mjs:13` | calendarEntryPoints.spec:68 (an upcoming and a past linked event listed in the contact's link cards); which card shows which not asserted | ◐ |
| 13 | A linked event opened outside the module: GOUI shows `EventDetail` in the link window; neo has no `detailViews` entry and opens it through the route (row 4) | G`Index.ts:364` | N`Index.mjs:18` *(route, not a detail window)* | calendarEntryPoints.spec:68 (a card row opens `calendar/event/<id>` in the editor) | ✓ |
| 14 | Saved-filter entity fields for CalendarEvent: text, title, location, calendars (write level) | G`Index.ts:307` | N`view/Main.mjs:283` | calendarEntryPoints.spec:156 (the field options of the saved filter dialog) | ✓ |
| 15 | Saved-filter field "Description" | G`Index.ts:311` | N`view/Main.mjs:305` | calendarSidebar.spec:370 (Add filter → Description contains, saved condition, checking it shows only that event) | ✓ |
| 16 | Entity permission level names for Calendar (Read free/busy … Manage) and CalendarView (Read, Write, Manage) in share panels | G`Index.ts:281`, `:294` | N`view/shareCard.mjs:6`, `:18` | — | ✗ |

## Toolbar, period navigation and date picker

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 17 | "New event" button: new event at the current hour, user's default duration (all day when none), in the selected calendar; opens the editor | G`Main.ts:215` | N`view/Main.mjs:308`, `:1301`, `view/CalendarView.mjs:911` | calendarEvents.spec:52 (toolbar "New event", Save: stored in the chosen calendar, Delete); start time and duration not asserted | ◐ |
| 18 | View buttons Day, 5 Days, Week, Month, Year, Split, List; the current span's button pressed | G`Main.ts:264`, `:688` | N`view/Main.mjs:72`, `:337`, `:1235` | calendarSidebar.spec:22 (Month, Year, Day, 5 Days buttons switch the route); the pressed button not asserted | ◐ |
| 19 | View button "Timeline" (`timeline-1`) | — | N`view/Main.mjs:80` | calendarSidebar.spec:600 (the Timeline button → `timeline-1`) | ✓ |
| 20 | Phone/medium: view buttons as one menu button | G`Main.ts:273` | N`view/Main.mjs:352` | calendarSidebar.spec:600 (600 px wide: the view menu button → Month) | ✓ |
| 21 | Previous / Today / Next; fast clicks step on | G`Main.ts:282`, `:619` | N`view/Main.mjs:361`, `:1168` | calendarSidebar.spec:22 (Next, Previous twice, Today: route and title) | ✓ |
| 22 | Next/previous step per span: day ±1, days ±n (5-day week ±7), week/split ±7, month/list ±1 month, year ±1 year, timeline ±1/±7 | G`Main.ts:623` | N`view/Main.mjs:1168` | calendarSidebar.spec:22 (week ±7, month → first of the next month, year +1); day, days and timeline steps not tested | ◐ |
| 23 | Period title per span: "F Y" (month, list, week, split), "Y", "j M - j M" (days), "W.. - W.." (weeks), "j F" (day); weeks rounded up to whole weeks; 5 days start on the first weekday | G`Main.ts:674` | N`view/Main.mjs:1221` | calendarSidebar.spec:22 ("February 2027", "2027", "1 January"); the days and weeks titles not tested | ◐ |
| 24 | Click/Enter on the period title opens a date picker; a picked day is shown in the current span | — | N`view/Main.mjs:323`, `:1133` | calendarPhone.spec:32 (tap, also another month) | ✓ |
| 25 | Side date picker: a day shows that date in the current span | G`Main.ts:137` | N`view/Main.mjs:163`, `:1333` | calendarSidebar.spec:600 (a click on a date: the week of that date) | ✓ |
| 26 | Side date picker range: up to 7 days → `days-N` (or `split-N`; timeline → `timeline-1/7`), more → `weeks-N` | G`Main.ts:142` | N`view/Main.mjs:164`, `:1340` | calendarSidebar.spec:600 (a drag over 3 days → `days-3`); calendarDialogLogic.test (onPickerRange: days, split, timeline, weeks) | ✓ |
| 27 | Side date picker highlights the shown period, no week numbers | G`Main.ts:133`, `:731` | N`view/Main.mjs:160`, `:1291` | calendarSidebar.spec:600 (7 selected cells for the week, no week numbers) | ✓ |
| 28 | Hide / show the side bar (state kept) | G`Main.ts:196`, `:597` | N`view/Main.mjs:219`, `:307` | calendarSidebar.spec:829 (closed and still closed after a reload, opened again) | ✓ |
| 29 | ⋮ → Print → Current view, List, Day, Workweek, Week, Month: opens the print page (`print`, `printRange`, `printList`); "Print week and workweek in a grid" pref picks the grid print | G`Main.ts:293`, `:477` | N`view/Main.mjs:906`, `:948` | calendarDialogLogic.test (openPdf: the print URL of every entry, grid variants); calendarViews.spec:206 (Print → Current view in the timeline) | unit ✓ |
| 30 | ⋮ → Resources… opens "Manage resources" (for everyone) | G`Main.ts:313` | N`view/Main.mjs:925` | calendar.spec:651, :689 call `openResourcesDialog` instead of the ⋮ entry | ◐ |
| 31 | ⋮ → "Show declined events" toggles the `showDeclined` preference and redraws | G`Main.ts:320` | N`view/Main.mjs:927` | calendarSidebar.spec:792 (a declined invitation hidden and shown, the preference saved) | ✓ |
| 32 | Invitations (inbox) button, shown only while there are open invitations (`CalendarEvent/query` inbox) | G`Main.ts:227`, `Index.ts:412` | N`view/Main.mjs:314`, `:1502` | calendarEntryPoints.spec:15 (the inbox lists the open invitation) | ✓ |
| 33 | Invitations list: per invitation colour, title, owner ("Unknown owner"), compact date, recurrence text, Accept / Maybe / Decline; list reloads after an answer | G`Main.ts:231` | N`view/InvitationsDialog.mjs:59`, `:102` | calendarEntryPoints.spec:15 (compact date and recurrence text, Accept → Save only); colour and owner not asserted | ◐ |
| 34 | Swipe left/right on the views goes to the next/previous period (not in list/timeline; vertical swipe ignored) | G`Main.ts:383` | N`view/Main.mjs:1066`, `:1098` | calendarPhone.spec:32 (swipe left/right changes the month, a vertical move does not) | ✓ |
| 35 | Swipe slides the new period in (animation); a pinch or a long-press drag cancels the swipe | — | N`view/Main.mjs:1078`, `:1118`, `:467` | calendarPhone.spec:32 (slide classes), calendarPhone.spec:317 (a long-press drag leaves the week) | ✓ |

## Sidebar: calendars

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 36 | List of subscribed calendars (also free/busy only), colour check box, grouped by resource group, webcal icon | G`Index.ts:76`, `CalendarList.ts:54` | N`view/Main.mjs:221`, `:649` | calendarSidebar.spec:88 (a new calendar listed); groups, webcal icon, free/busy only not asserted | ◐ |
| 37 | Calendar description as tooltip on the name (links clickable) | G`CalendarList.ts:92` | N`view/Main.mjs:232` (core `data-tooltip-interactive`, `src/main/addon/HtmlTooltip.mjs`) | calendarSidebar.spec:439 (hover: text escaped, link; pointer onto it, link opens a tab) | ✓ |
| 38 | Checking a calendar shows/hides its events; saved as per-user `isVisible` (neo: batched, 2 s after the last change) | G`CalendarList.ts:197` | N`view/Main.mjs:231`, `:715`, `:754` | calendarSidebar.spec:252 (check box click saves `isVisible`); the events shown/hidden not asserted | ◐ |
| 39 | Visible calendars come from `isVisible` on load and after pushes | G`CalendarList.ts:182` | N`view/Main.mjs:610` | calendar.spec:278 (a visible calendar checked on load); push not tested | ◐ |
| 40 | Select-all check box (indeterminate when some) | G`CalendarList.ts:119` | N`view/Main.mjs:199`, `:662` | calendarSidebar.spec:646 (indeterminate with the default calendar only; all, then none, saved) | ✓ |
| 41 | Home button: show only the default calendar | G`CalendarList.ts:123` | N`view/Main.mjs:208`, `:779` | calendarSidebar.spec:646 (Home: only the default calendar) | ✓ |
| 42 | Right click on a calendar's box: Select all / Select none / Deselect others | — | N`view/Main.mjs:235`, `:817` | calendarSidebar.spec:252 (right click on the box: Deselect others, Select all, Select none; `isVisible` saved) | ✓ |
| 43 | Click on a calendar row: GOUI row selection (only that calendar visible); neo makes it the target of new events (highlighted) when the user may write all | G`CalendarList.ts:62` | N`view/Main.mjs:232`, `:769` *(differs)* | calendar.spec:278 calls `selectCalendar` instead of a row click | ◐ |
| 44 | Target calendar of new events, paste and drag-create stays among the visible writable-all ones, else the default calendar | G`CalendarList.ts:224` | N`data.mjs:53`, `view/Main.mjs:637` | calendarSelectedCalendar.test (keeps, moves to a visible writable one, falls back to the default); e2e ◐ calendar.spec:278 (`setCalendarVisible`) | unit ✓ |
| 45 | Calendars ⋮: Create calendar… (mayChangeCalendars), Subscribe to calendar…, Add calendar from link… (mayChangeCalendars), Compose new view… (mayChangeViews) | G`CalendarList.ts:135` | N`view/Main.mjs:873` | calendarSidebar.spec:88 (Create calendar…), calendarSidebar.spec:205 (Compose new view…); Subscribe, Add calendar from link and the rights not tested | ◐ |
| 46 | Row ⋮ Synchronize (DAV calendars): `DavAccount/sync`, events reload | G`CalendarList.ts:262` | N`view/Main.mjs:849`, `:1617` | — | ✗ |
| 47 | Row ⋮ Reload (webcal calendars): `Calendar/reload` | G`CalendarList.ts:275` | N`view/Main.mjs:850`, `:1635` | — (a webcal calendar needs a public address: the server downloads it on save and refuses local hosts) | ✗ |
| 48 | Row ⋮ Edit…: hidden for a resource unless mayChangeResources or mayAdmin; disabled without mayReadItems; opens Calendar or Resource dialog | G`CalendarList.ts:242`, `:286` | N`view/Main.mjs:853`, `:1543` | calendarSidebar.spec:88 (row ⋮ Edit…, rename saved); the hidden/disabled rules not tested | ◐ |
| 49 | Row ⋮ Delete…: hidden for DAV calendars or without mayChangeCalendars, disabled without mayAdmin; confirm, `Calendar/set destroy` | G`CalendarList.ts:246`, `:292` | N`view/Main.mjs:857`, `:1649` | calendarSidebar.spec:88 (row ⋮ Delete…, confirm names the calendar, destroyed, gone from the list); the hidden/disabled rules not tested | ◐ |
| 50 | Row ⋮ Unsubscribe (not for the personal calendar): `isSubscribed false` | G`CalendarList.ts:251`, `:296` | N`view/Main.mjs:861` | calendarSidebar.spec:694 (no Unsubscribe for the personal calendar; Unsubscribe saves isSubscribed false, the row goes) | ✓ |
| 51 | Row ⋮ Export: downloads the calendar ICS; GOUI hides it without mayAdmin, neo disables it | G`CalendarList.ts:256`, `:300` | N`view/Main.mjs:867` | calendarSidebar.spec:694 (Export requests the ICS); disabled without mayAdmin not tested | ◐ |
| 52 | Row ⋮ Import… (not for resources): ICS import dialog (row 155) | G`CalendarList.ts:257`, `:303` | N`view/Main.mjs:868`, `:1586` | calendar.spec:779 calls `importIcs` instead of the ⋮ entry | ◐ |
| 53 | Calendar list disabled while a saved view is open | G`Main.ts:425` | N`view/Main.mjs:1432` | calendarSidebar.spec:243 (the list is disabled while a view shows, enabled after Close views) | ✓ |

## Sidebar: other providers, categories, views, filters

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 54 | "Other": Holidays, Tasks (with the tasks module), Birthdays (with addressbook and the system setting) with colour boxes; toggling saves `<type>sAreVisible` | G`ProviderList.ts:28`, `Main.ts:752` | N`view/Main.mjs:241`, `:671`, `:788` | calendarSidebar.spec:739 (a provider box saves `<type>sAreVisible`), calendarSidebar.spec:493; the module conditions not tested | ◐ |
| 55 | Select-all check box for "Other" | G`Main.ts:161` | N`view/Main.mjs:249`, `:837` | calendarSidebar.spec:492 (half checked, all, none; preferences saved) | ✓ |
| 56 | Categories list: global, own and those of the shown calendars, colour boxes | G`Main.ts:409`, `CategoryList.ts:39` | N`view/Main.mjs:682`, `data.mjs:41` | calendarCategories.test (filter: shown calendars + global + own; sidebar: global and shown calendars' ones) | unit ✓ |
| 57 | Checking categories filters the events (`inCategories`) | G`Main.ts:113` | N`view/Main.mjs:796`, `:804` | calendarSidebar.spec:139 (checking the category shows only its event, unchecking shows both) | ✓ |
| 58 | A checked category that leaves the list (its calendar hidden, deleted elsewhere) stops filtering | G`CategoryList.ts:86` | N`view/Main.mjs:688`, `:598` | calendar.spec:843 calls `setCategoryFilter` and `setCalendarVisible` instead of the check boxes | ◐ |
| 59 | Select-all check box for categories | G`Main.ts:166` | N`view/Main.mjs:268`, `:864` | calendarSidebar.spec:538 (half checked, all: events without a category hidden, none) | ✓ |
| 60 | "+" Create category, only with mayChangeCategories | G`Main.ts:170` | N`view/Main.mjs:254`, `:558` | calendarSidebar.spec:139 (sidebar "+", Save, listed; `isGlobal` set by `setValues`); the right not tested | ◐ |
| 61 | Collapse button for the category list (state kept) | G`Main.ts:179` | N`view/Main.mjs:262` | calendarSidebar.spec:739 (collapsed, still collapsed after a reload) | ✓ |
| 62 | Category ⋮ Edit / Delete (only with mayChangeCategories; enabled with the category's mayAdmin); delete confirms | G`CategoryList.ts:61` | N`view/Main.mjs:697`, `:895` | calendarSidebar.spec:139 (row ⋮ Delete, confirm, destroyed); Edit and the rights not tested | ◐ |
| 63 | Saved views list; click opens the view: its calendars, its "Display as" span, calendar list locked, view bar with the name | G`Main.ts:533`, `:419` | N`view/Main.mjs:185`, `:1364` | calendarSidebar.spec:205 (click on the view row: bar title, only its calendar shown); "Display as" and the locked list not asserted | ◐ |
| 64 | "Close views" restores the visible calendars and the route from before the first view | G`Main.ts:585`, `:437` | N`view/Main.mjs:182`, `:1395` | calendarSidebar.spec:205 ("Close views": back to the own calendars and the route) | ✓ |
| 65 | Checking a calendar while a view is open leaves the view on this route | — | N`view/Main.mjs:1419` | calendarManage.spec:61 (the sidebar Home button leaves the view, the route stays); the list itself is locked while a view shows (row 53) | ◐ |
| 66 | View ⋮ Edit / Delete, enabled with the view's mayAdmin | G`Main.ts:561` | N`view/Main.mjs:192`, `:1446` | calendarManage.spec:61 (⋮ Edit opens the view, Delete removes it); mayAdmin not tested | ◐ |
| 67 | Saved filter panel (CalendarEvent) filters the events | G`Main.ts:185` | N`view/Main.mjs:278`, `:1472` | calendarSidebar.spec:371 (the saved Description filter filters the events) | ✓ |

## Providers and event data

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 68 | Events of the period from the shown calendars (`period` filter), reloaded on push | G`Main.ts:757` | N`CalendarAdapter.mjs:305`, `:76` | calendarPhone.spec:126 (an event created elsewhere shows without a reload); calendarEvents.spec:298 (a reload while the period loads keeps its holidays); every view spec shows the period's events | ✓ |
| 69 | Events of the personal calendar sort first; declined ones hidden unless `showDeclined` | G`Main.ts:768`, `:774` | N`CalendarAdapter.mjs:329`, `:334` | calendarProviders.test (personal calendar first; declined hidden only with showDeclined false) | unit ✓ |
| 70 | Recurring events expand into occurrences in the range, overrides and exclusions applied | G`CalendarItem.ts:222` | N`CalendarItem.mjs:169`, `util/Recurrence.mjs` | calendarItem.test (expand: occurrences, moved, excluded), calendarRecurrence.test (rules) | unit ✓ |
| 71 | Event times shown in the user's zone (event `timeZone` converted), all-day events not | G`CalendarItem.ts:145`, `:155` | N`CalendarItem.mjs:125`, `util/date.mjs` | calendarRecurrence.test (an event in another zone shows at the user's time, saved back in its zone) | unit ✓ |
| 72 | Holidays (`core/Holiday/fetch`, user's holiday set) as all-day items with region in the title | G`Main.ts:790` | N`CalendarAdapter.mjs:342` | calendarProviders.test (Holiday/fetch arguments, region in the title, nl → NL, en_uk → GB) | unit ✓ |
| 73 | Tasks (`showInCalendar`) on due/start day, completed on progressUpdated; open/done icon; click opens the task | G`Main.ts:831`, `:866` | N`CalendarAdapter.mjs:383`, `:20` | calendarProviders.test (due/start day, completed on progressUpdated with task_alt); the open() target not asserted | unit ◐ |
| 74 | Birthdays of non-organisation contacts: "{name}'s birthday (age)", cake icon; click opens the contact | G`Main.ts:902` | N`CalendarAdapter.mjs:429` | calendarProviders.test (title with the age, cake, a range over New Year); the open() target not asserted | unit ◐ |
| 75 | System setting "Enable birthday calendar" off drops the Birthdays provider | G`Main.ts:902` | N`view/Main.mjs:561` | calendar.spec:217 sets the setting by JMAP, asserts no Birthdays row; the System settings switch is not used | ◐ |
| 76 | Same event in several shown calendars drawn once (uid + times), calendars as stripes / stacked colours | G`CalendarView.ts:356`, `:417`, `:434` | N`view/CalendarView.mjs:313`, `:352`, `:373` | calendar.spec:711 (one line, two stripes, `merged`); calendarMergeDuplicates.test | ✓ |
| 77 | Event of a linked calendar (key "L…") is read only, not draggable | G`CalendarItem.ts:183` | N`CalendarItem.mjs:115` | unit only: calendarItem.test (linked calendar read only); not logic | ✗ |
| 78 | Day decorators of other modules (icon, text, tooltip per day in week head and month cell) | — | N`CalendarAdapter.mjs:64`, `:218`, `view/CalendarView.mjs:161` | unit only: calendarDayDecorators.test (loading, races, URL checks); not logic | ✗ |
| 79 | `showCategoryColor` and `multiLine` preference changes redraw the views | G`Main.ts:342`, `:371` | N`view/Main.mjs:556`, `:600` | calendarPreferences.spec:13 (multiline after the My account save, no reload); showCategoryColor not tested | ◐ |

## Event rendering, selection and tooltip

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 80 | Event box: title or "(Busy)"/"(Private)"/"(Nameless)", " @ location" (URL → "Web"), time (start - end when multi-day), category dots, icons (repeat, attachment, reminder, tentative, group, lock) | G`CalendarView.ts:290`, `CalendarItem.ts:335` | N`view/CalendarView.mjs:212`, `CalendarItem.mjs:308` | calendarItem.test (icons); the title variants, location and time not asserted | unit ◐ |
| 81 | Event classes: all day, declined/cancelled, undecided (needs action), multiday | G`CalendarView.ts:327` | N`view/CalendarView.mjs:241` | calendarItem.test (cancelled, tentative, declined getters); the classes not asserted | unit ◐ |
| 82 | Event colour: calendar colour, or the category colour when one calendar is shown and the event has one category | G`CalendarItem.ts:294`, `:298` | N`CalendarItem.mjs:269`, `:278` | calendarProviders.test (category colour only with the preference, one calendar and one category) | unit ✓ |
| 83 | Hover tooltip (`showTooltips` pref): title, calendar, date lines, recurrence text, participants with status, location (links, maps:), categories, description, created/modified; none for busy-only / private | G`CalendarView.ts:319`, `CalendarItem.ts:618` | N`view/CalendarView.mjs:91`, `CalendarItem.mjs:424`, `:468` | calendarInPast.test (location links, maps:); the rest of the tooltip not asserted | unit ◐ |
| 84 | Human-readable date lines ("l j F Y", "until", "All day", times) | G`CalendarItem.ts:707` | N`CalendarItem.mjs:504` | calendarItem.test (humanReadableDate: one day, several days, all day) | unit ✓ |
| 85 | Compact date ("D, date, time - time") | G`CalendarItem.ts:686` | N`CalendarItem.mjs:480` | calendarProviders.test (compactDate) | unit ✓ |
| 86 | Participant status icon: accepted/maybe/declined/awaiting, "Invite not sent yet" (1.0), error schedule status | G`Index.ts:130`, `:137` | N`CalendarItem.mjs:23`, `:34` | calendarProviders.test (participantStatusIcon) | unit ✓ |
| 87 | Click selects an event (highlight) | G`CalendarView.ts:332`, `:492` | N`view/CalendarView.mjs:445`, `:454` | calendarEvents.spec:52 (click selects, Delete removes it), calendarEvents.spec:101 (selected key after a right click) | ✓ |
| 88 | Double click opens the event (editor, or detail when the user may not change it); nothing for busy-only | G`CalendarView.ts:345` | N`view/CalendarView.mjs:471` | calendarEvents.spec:52 (double click opens the editor with the event); the read-only detail and busy-only not tested | ◐ |
| 89 | Delete key removes the selected event (not busy-only / read only) | G`WeekView.ts:33`, `MonthView.ts:28` | N`view/CalendarView.mjs:483`, `view/DayList.mjs:157` | calendarEvents.spec:52 (Delete key, confirm Yes, destroyed), calendarEvents.spec:339 (still selected after a reload, Delete removes it) | ✓ |
| 90 | Permission getters: mayChange (writeOwn, owner, not private of another), mayMove (writeAll), isOwner, calendarPrincipal (owner aliases / resource), busy only, shows as private | G`CalendarItem.ts:534`–`:605` | N`CalendarItem.mjs:322`–`:415` | calendarItem.test (rights: owner, invitation, writeOwn, private, free/busy, resource principal, linked) | unit ✓ |

## Views: week / day

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 91 | Day columns with head (weekday, date), today/past/weekend marks, "Wk n" head, "All day" row, hour labels in the user's time format | G`WeekView.ts:248` | N`view/WeekView.mjs:134` | calendarViews.spec:17 (7 heads, today, "Wk n", All day, 24 hour lines) | ✓ |
| 92 | Click on a week number in the week head goes to that week | — | N`view/WeekView.mjs:192` | calendarViews.spec:17 (the week number of the work week → the week route) | ✓ |
| 93 | Now line with the time, moved every minute, shown when today is in view | G`WeekView.ts:235`, `:279` | N`view/WeekView.mjs:29`, `:177` | calendarViews.spec:17 (the now line with its time today, none in another week); the minute move not tested | ◐ |
| 94 | Opens scrolled to the morning (a quarter of the day), keeps the scroll on redraw | G`WeekView.ts:298` | N`view/WeekView.mjs:63`, `:202` | calendarViews.spec:17 (scrolled to a quarter of the day); the scroll kept on redraw not tested | ◐ |
| 95 | Hour height from the `weekViewGridSize` preference | G`WeekView.ts:296` | N`view/WeekView.mjs:138` | calendarViews.spec:17 (`--hour-height` from weekViewGridSize) | ✓ |
| 96 | Overlapping timed events side by side in lanes, short events with a minimum drawn height | G`WeekView.ts:389`, `:376` | N`view/WeekView.mjs:435`, `:87` | calendarWeekView.test (calculateOverlap: back to back, short items side by side) | unit ✓ |
| 97 | All-day / multi-day events as lines in the all-day row, row stacking, height grows with rows | G`CalendarView.ts:388`, `:453`, `WeekView.ts:301` | N`view/CalendarView.mjs:274`, `:399` | calendarViews.spec:65 (a line over three days, a second one in a second row, the row grows) | ✓ |
| 98 | Right click on an empty time slot: menu for that time (snapped); on the all-day row: for that day | G`WeekView.ts:48` | N`view/WeekView.mjs:213`, `:223` | calendarViews.spec:65 (right click at 14:00 → Appointment at 14:00; on the all-day row → that day) | ✓ |

## Views: month, year

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 99 | Month grid of whole weeks (stops at the next month), weekday heads (today's highlighted), today/past/other-month/weekend marks, "1 M" on the first | G`MonthView.ts:105` | N`view/MonthView.mjs:184`, `:227` | calendarViews.spec:127 (35 days, other-month and weekend marks, "1 Apr", 7 heads) | ✓ |
| 100 | Week number per row (`showWeekNumbers` pref; neo default on), click → week view | G`MonthView.ts:133` | N`view/MonthView.mjs:39`, `:252` | calendarSidebar.spec:22 (week number click → week route) | ✓ |
| 101 | Day number click → day view | G`MonthView.ts:136` | N`view/MonthView.mjs:253` | calendarSidebar.spec:22 (day number click → day route) | ✓ |
| 102 | "+ n more" per day for events that do not fit; click → day view; recomputed on resize | G`MonthView.ts:157`, `:47` | N`view/MonthView.mjs:238`, `:257`, `:126` | calendarViews.spec:127 ("+ n more" on a full day, its click opens the day); the resize not tested | ◐ |
| 103 | Right click on a day: menu for that day (no time) | G`MonthView.ts:38` | N`view/CalendarView.mjs:490` | calendarEvents.spec:187 (right click on a month day: the paste entry) | ✓ |
| 104 | Year view: 12 month tables, dot per event per day with "title - time" tooltip; caption click → month, week number → week, day → day | G`YearView.ts:49`, `:122` | N`view/YearView.mjs:53`, `:68`, `:87`, `:96` | calendarSidebar.spec:22 (Year button, title, next year); dots and clicks not asserted | ◐ |

## Views: split, timeline, list (schedule)

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 105 | Split view: a row per shown calendar (name, colour), sorted by name, over the days of the week, "Wk" head; rows of a fixed height with 5 events per day and "+ n more" (→ day) from 7 on, the view scrolls under its head | G`SplitView.ts:78` | N`view/SplitView.mjs:86` | calendarViews.spec (order, "+ 2 more" → day, six events fit, scroll), calendarSplitView.test; colours not asserted | ✓ |
| 106 | Split view: calendars not in the subscribed list are fetched for their row | G`SplitView.ts:98` | N`view/SplitView.mjs:75` | calendarViews.spec:206 (a saved split view shows a calendar the user did not subscribe to) | ✓ |
| 107 | Split view: mouse down in a row makes its calendar the target of new events | G`SplitView.ts:21` | N`view/SplitView.mjs:40` | calendar.spec:410 (mouse drag in a row: the editor has that row's calendar) | ✓ |
| 108 | Timeline: a row per shown calendar or resource over the hours of a day (`timeline-1`) or week (`timeline-7`), scrolled sideways, opens at the morning | — | N`view/TimelineView.mjs:46`, `:66`, `:218` | calendar.spec:445 (resource row, its event over 10:00 - 12:00) | ✓ |
| 109 | Timeline: drag over the hours creates an event in that row's calendar; drag of an item moves it by the hour (all day by the day) | — | N`view/TimelineView.mjs:155`, `:177` | calendar.spec:445 (drag 14:00 - 16:00 in the row: calendar, resource, times); moving an item not tested | ◐ |
| 110 | Timeline "Print → Current view" prints the day or week | — | N`view/Main.mjs:915` | calendarViews.spec:206 (Print → Current view in `timeline-1` prints the day) | ◐ |
| 111 | List view: days with their events, time "Full day"/"All day" or start - end, title or "(Busy)", calendar stripes, today marked | G`ListView.ts:58`, `:92` | N`view/DayList.mjs:192`, `util/schedule.mjs:66`, `view/ScheduleTile.mjs:26` | calendarPhone.spec:126 (rows by day, "All day", location); calendarSchedule.test | ✓ |
| 112 | List view range: GOUI one month with empty days greyed; neo an endless list loading a month at a time while scrolling, month headers, today's empty row "No events" | G`ListView.ts:29` | N`view/ListView.mjs:118`, `:380`, `util/schedule.mjs:43`, `:90` | calendarPhone.spec:126 (month headers, loads September above and March below, no day twice); calendarSchedule.test | ✓ |
| 113 | Click on a list item shows it in the detail next to the list (not busy-only); too narrow: detail dialog; tasks/birthdays open in their module | G`ListView.ts:107` | N`view/Main.mjs:1486` | calendar.spec:17 (click: the side detail with the event's calendar), calendarPhone.spec:126 (tap: detail dialog) | ✓ |
| 114 | List: pull to refresh reloads the loaded months | — | N`view/DayList.mjs:248`, `view/ListView.mjs:169` | — | ✗ |
| 115 | List rows: swipe right edits, swipe left deletes; right click menu Edit / Delete; double click opens | — | N`view/DayList.mjs:62`, `:120`, `:146` | calendarPhone.spec:126 (swipe left shows Delete, not run), calendar.spec:17 (right click shows the menu); Edit, Delete and double click not run | ◐ |

## Item interactions: drag, context menu, cut/copy/paste, delete

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 116 | Drag in a week/day column creates a timed event at the snapped minute, resized by dragging; release opens the editor | G`WeekView.ts:182` | N`view/WeekView.mjs:307` | calendarEventDialog.spec:171 (a drag from 10:00 to 11:30 opens the editor of that period) | ✓ |
| 117 | Drag a timed event moves it (snap `weekViewGridSnap`), also to another day; time label follows | G`WeekView.ts:99`, `:108` | N`view/WeekView.mjs:256`, `:326` | calendar.spec:528 (mouse drag a day and an hour later, stored start) | ✓ |
| 118 | Drag the top/bottom 4 px of a timed event resizes it | G`WeekView.ts:171` | N`view/WeekView.mjs:283` | calendar.spec:528 (lower edge drag, stored duration PT2H) | ✓ |
| 119 | Touch: long press picks an item up and drags it; grips on the selected item resize it | — | N`view/CalendarView.mjs:734`, `view/WeekView.mjs:490` | calendarPhone.spec:317 (long press moves, grip resizes, a quick move scrolls) | ✓ |
| 120 | Drag over days (month, all-day row) creates an all-day (or default-duration) event over those days | G`CalendarView.ts:98`, `:148` | N`view/CalendarView.mjs:554` | calendarViews.spec:159 (a drag over three month days: an all-day event over them) | ✓ |
| 121 | Drag an event to another day keeps its time and duration | G`CalendarView.ts:111` | N`view/CalendarView.mjs:554`, `:632` | calendarViews.spec:159 (moved two days on, start time and duration kept) | ✓ |
| 122 | Moved event saves start/duration at once (recurring question for a series); an event dropped into a hidden calendar makes it visible | G`CalendarItem.ts:353` | N`CalendarItem.mjs:589` | calendar.spec:528 (saved at once), calendarPhone.spec:317 (a series asks); the drop into a hidden calendar not tested | ◐ |
| 123 | Event context menu: Edit (mayChange), Info, Accept/Maybe/Decline (invitee, current marked), Delete (mayMove), Cut, Copy, E-mail participants, Download ICS; none for busy-only/read only | G`CalendarView.ts:28` | N`view/CalendarView.mjs:490`, `:803` | calendarEvents.spec:101 Delete, :144 Edit, :187 Info, Download ICS, Copy; Accept/Maybe/Decline, Cut, E-mail and the rights not tested | ◐ |
| 124 | Cut disabled without mayMove; "E-mail participants" disabled without participants | — (GOUI always enabled) | N`view/CalendarView.mjs:823`, `:826` | calendarDetail.spec:81 (E-mail participants disabled without participants, Cut enabled); Cut without mayMove not tested | ◐ |
| 125 | E-mail participants opens the composer with all participants | G`CalendarView.ts:77` | N`view/CalendarView.mjs:826` | calendarDetail.spec:81 (the composer gets the participants) | ✓ |
| 126 | Download ICS: `community/calendar/ics/<key>` named "<calendar>_<Y-m-dTHi>_<title>.ics" | G`CalendarItem.ts:465` | N`CalendarItem.mjs:660` | calendarEvents.spec:187 (the URL has `community/calendar/ics/<id>`); the file name not asserted | ◐ |
| 127 | Copy keeps title, times, participants, alerts, categories, privacy, busy, location, description, calendar | G`CalendarItem.ts:1061` | N`CalendarItem.mjs:999` | calendarItem.test (copy: title kept, id and uid dropped), calendarEvents.spec:187 (pasted copy saved); the other properties not asserted | ◐ |
| 128 | Empty-slot menu: Appointment (new event at that date/time), Paste (disabled without clipboard), "Paste '{title}' at {date}", "Paste at original time ({time})" when it differs | G`CalendarView.ts:174` | N`view/CalendarView.mjs:850`, `:890` | calendarEvents.spec:187 ("Paste 'title' at …" from the day menu); Appointment, the disabled Paste and "original time" not tested | ◐ |
| 129 | Paste opens the editor at the new start in the target calendar; all-day row ↔ time slot switches all day (P1D / keeps duration) | G`CalendarItem.ts:1089`, `:1103` | N`CalendarItem.mjs:1016`, `:1035`, `view/EventDialog.mjs:299` | calendarEvents.spec:187 (pasted on Friday at the copied time, saved); calendarItem.test (pasteGetStart, all-day switch) | ✓ |
| 130 | Delete a single event: schedule question when it has participants, else "Are you sure…?"; destroy | G`CalendarItem.ts:1176`, `:525` | N`CalendarItem.mjs:1113`, `:733` | calendarEvents.spec:52 ("Are you sure", Yes, destroyed); the participants question only in calendarItem.test (not logic) | ◐ |
| 131 | Removing an invitation declines it (event kept); without change rights but writeAll an invitee declines | G`CalendarItem.ts:1136`, `:1143` | N`CalendarItem.mjs:1072`, `:1080` | unit only: calendarItem.test (removing an invitation declines it); not logic | ✗ |

## Recurring event choices

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 132 | Edit of an occurrence asks "This event / This and future events / All events"; "This event" hidden when the rule or privacy changed, "This and future" hidden on the first occurrence or for non-owners, "All" only on the first or for non-owners | G`CalendarItem.ts:810`, `:841` | N`CalendarItem.mjs:776`, `:795` | calendarEvents.spec:144 (Edit of an occurrence asks; only "This event" and "This and future" clicked, the hidden-button rules for the edit question only in calendarItem.test, "This event"/"This and future events" saved), calendarEvents.spec:101 (no "This and future" on the first); calendarItem.test (changed rule) | ◐ |
| 133 | "This event": override with only the changed properties (start, duration, title, free/busy, location, status, description, categories, participant diff incl. removed) | G`CalendarItem.ts:914` | N`CalendarItem.mjs:829` | calendarEvents.spec:144 (override with the new title); calendarItem.test (only what differs) | ✓ |
| 134 | "This and future": series ends the day before (until), later overrides dropped, a new series from here; neo also splits a counted series | G`CalendarItem.ts:1012`, `:995` | N`CalendarItem.mjs:939`, `:907`, `:925` | calendarEvents.spec:144 (until the day before, a new series with count 2); calendarItem.test | ✓ |
| 135 | "All events" / an override already existing: patch the series / the override | G`CalendarItem.ts:887`, `:822` | N`CalendarItem.mjs:815` | — | ✗ |
| 136 | Delete of an occurrence: "This event" (excluded override), "This and future events" (until the day before; first occurrence / invitee: hidden), "All events" | G`CalendarItem.ts:1185`, `:1211`, `:1218`, `:1234` | N`CalendarItem.mjs:1116`, `:1138`, `:1156`, `:1164` | calendarEvents.spec:101 (This event excluded, This and future: until, All events: destroyed) | ✓ |
| 137 | Declining a recurring invitation: "Decline this instance" / "Decline entire series" | G`CalendarItem.ts:1150` | N`CalendarItem.mjs:1089` | calendarDetail.spec:32 (Decline this instance declines the occurrence, Decline entire series the series) | ✓ |
| 138 | An already declined recurring invitation is removed as a whole | G`CalendarItem.ts:1176` | N`CalendarItem.mjs:1108` | calendarDetail.spec:32 (Delete of a declined series removes it) | ✓ |
| 139 | Schedule question type: new / update (time, title, description, location, participants, rule changed) / cancel (owner deletes) / delete (invitee) / status (invitee changes participants); Cancel, Save only, Send (`sendSchedulingMessages`) | G`CalendarItem.ts:469`, `:776` | N`CalendarItem.mjs:670`, `:701` | calendarItem.test (shouldSchedule: new, update, cancel, delete, status; "Send" sends) | unit ✓ |
| 140 | Schedule question warns "This event is in the past!" when the (series) end is past | G`CalendarItem.ts:489`, `:742` | N`CalendarItem.mjs:711`, `:535`, `:545` | calendarInPast.test (isInPastWith: saved end, changed end, never-ending rule, all day) | unit ✓ |

## Event dialog

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 141 | Opens for a new event or one the user may change, else the read-only detail; title "Event"; links on save; custom fields | G`CalendarItem.ts:387`, `EventWindow.ts:76` | N`CalendarItem.mjs:626`, `view/EventDialog.mjs:41`, core `form/Dialog.mjs:564` | calendarEvents.spec:52 (new event opens the editor, Save); the read-only fallback, links and custom fields not tested | ◐ |
| 142 | Title field with placeholder "Enter a title, name or place", focused (text selected) on open | G`EventWindow.ts:200`, `:510` | N`view/EventDialog.mjs:106`, `:335` | calendarEventDialog.spec:26 (the placeholder, the focus) | ✓ |
| 143 | Calendar picker: calendars the user may add to, plus the event's own | G`EventWindow.ts:203` | N`form/WritableCalendarCombo.mjs`, `view/EventDialog.mjs:115` | calendar.spec:17 (writable calendars, the event's own) opened by `onNew`/`openEventById`; calendarPickers.test | ◐ |
| 144 | Changing the calendar: categories follow it, its default reminder shows, a new event's organizer follows the calendar owner, a resource calendar books that resource | G`EventWindow.ts:217` | N`view/EventDialog.mjs:426`, `:453`, `:464` | calendar.spec:309 sets the calendar by the combo's `set` (resource booked); categories, reminder, organizer not tested | ◐ |
| 145 | All day switch: date-only fields, full-day reminder options, default reminder updated | G`EventWindow.ts:263` | N`view/EventDialog.mjs:118`, `:360` | calendarEventDialog.spec:26 (date-only start, the day reminders at 9:00, and back); the date-only fields not asserted | ◐ |
| 146 | Start moved past the end: end moves with the old duration (or the default duration) | G`EventWindow.ts:123` | N`view/EventDialog.mjs:373` | calendarDialogLogic.test (onStartChange: the end keeps the duration; default PT45M; all day) | unit ✓ |
| 147 | End before the start: start moves back keeping the duration | G`EventWindow.ts:159` | N`view/EventDialog.mjs:400` | calendarDialogLogic.test (onEndChange) | unit ✓ |
| 148 | End validation: "Invalid date", "The end time must be greater than the start date" | G`EventWindow.ts:180` | N`view/EventDialog.mjs:415` | calendarDialogLogic.test (validateEnd texts) | unit ✓ |
| 149 | Recurrence field (core) bound to the start date; rule text | G`EventWindow.ts:85`, `:132` | N`view/EventDialog.mjs:146`, `:331` | calendarDialogLogic.test (the recurrence start follows the start); the rule text not tested | unit ◐ |
| 150 | "Exceptions" button when the series has overrides: list of exceptions (date, Excluded/Override) with undo (delete) | G`EventWindow.ts:88`, `:411`, `CalendarItem.ts:1240` | N`view/EventDialog.mjs:153`, `view/ExceptionsDialog.mjs:49`, `:79`, `CalendarItem.mjs:1173` | calendarEvents.spec:234 (button shown, list Excluded/Override, delete undoes the exclusion) | ✓ |
| 151 | Location: multi-line, suggests contact addresses while typing, open button for a URL | G`LocationField.ts:4` | N`view/field/LocationField.mjs:14` | calendarEventDialog.spec:26 (a contact address suggested and picked); the open button for a URL not tested | ◐ |
| 152 | Online meeting button (hidden without a service, menu with several): location = meeting URL, join text appended to the description | G`OnlineMeetingService.ts:24` | N`view/EventDialog.mjs:162`, `:533` | onlineMeeting.test (location = URL, join text); jitsimeet `jitsimeet.spec` "Online meeting": the button, location = server URL + room (+ JWT), join text (the button was always hidden: `getAvailable()` left out a module without main view, fixed 2026-12-18 with `getConfigs()`); the menu of several services not tested | ◐ |
| 153 | Participants search: users, contacts, resources (also free/busy-only), 20 results, avatar, user names bold | G`ParticipantField.ts:100`, `:149` | N`view/field/ParticipantField.mjs:98`, `:113` | calendar.spec:804 (typed e-mail, the suggestion click adds the user); resources, contacts, the limit not asserted | ◐ |
| 154 | Typed e-mail address added on Enter or leaving the field | G`ParticipantField.ts:111`, `:133` | N`view/field/ParticipantField.mjs:152`, `:163` | calendarParticipantBlur.test (blur adds, non-address dropped, flush()) | unit ✓ |
| 155 | "Add attendees" button opens the recipient picker | G`ParticipantField.ts:79` | N`view/field/ParticipantField.mjs:103`, `:179` | calendarEventDialog.spec:26 (opens the recipient picker) | ✓ |
| 156 | First participant adds the calendar owner as organizer (accepted) | G`EventWindow.ts:301`, `ParticipantField.ts:236` | N`view/EventDialog.mjs:248`, `view/field/ParticipantField.mjs:303` | calendarParticipantBlur.test (addOrganiser puts the owner first); the trigger on the first participant not tested | unit ◐ |
| 157 | Participant row: type icon, name/e-mail, status icon; ⋮ Optional, Delete, Write email | G`ParticipantField.ts:38`, `:54` | N`view/field/ParticipantField.mjs:58`, `:245` | calendarEventDialog.spec:26 (type and status icons, the organizer's row, ⋮ Optional, Write email shown); Delete not tested | ◐ |
| 158 | Busy new participants marked red; a booked resource shows "Resource already booked" (`Principal/getAvailability`) | G`ParticipantField.ts:197` | N`view/EventDialog.mjs:489`, `view/field/ParticipantField.mjs:361` | unit only: calendarParticipantBlur.test (booked resource invalid); not logic | ✗ |
| 159 | "Check availability" button shown with participants; opens the availability dialog, its time goes into start/end | G`EventWindow.ts:293`, `:315` | N`view/EventDialog.mjs:177`, `:479`, `view/Main.mjs:1595` | calendarEventDialog.spec:26 (shown with a participant, the organizer's row, next day, Cancel keeps the time); Apply of a moved time not tested | ◐ |
| 160 | Save button reads "Send" with participants and an end in the future | G`EventWindow.ts:297` | N`view/EventDialog.mjs:482` | calendarDialogLogic.test (onParticipantsChange: Send / Save, Check availability) | unit ✓ |
| 161 | Description, reminder (rows 179-181), categories chips filtered to own + the calendar's, Busy/Free, Visibility Public/Private/Secret | G`EventWindow.ts:324`–`:373` | N`view/EventDialog.mjs:183`–`:211`, `view/field/CategoryField.mjs:54` | calendarEventDialog.spec:26 (description, the calendar's category, Free, Private saved) | ✓ |
| 162 | Attachments: upload several files, download, remove | G`EventWindow.ts:374`, `:392`, `:549` | N`view/EventDialog.mjs:213`, `view/field/AttachmentsField.mjs` | calendarParticipantBlur.test (AttachmentsField toMap/toList); upload, download, remove not tested | unit ◐ |
| 163 | A new event takes the calendar's default reminders unless one was chosen | G`EventWindow.ts:443` | N`view/EventDialog.mjs:59`, `:346` | calendarEventDialog.spec:26 (the calendar's reminder chosen after the calendar pick, stored in the picked calendar) | ✓ |
| 164 | An occurrence opens with its own start/end and override values (privacy and reminder not per occurrence) | G`EventWindow.ts:491` | N`view/EventDialog.mjs:270`, `:285` | calendar.spec:579 (the override's reminder), calendarEvents.spec:144 (occurrence in the editor); its own start/end not asserted | ◐ |
| 165 | Saved data: all day → date start + day duration, duration from start/end, timeZone of a new event, useDefaultAlerts | G`EventWindow.ts:451` | N`view/EventDialog.mjs:565` | calendarEvents.spec:52 (stored calendar); all day, duration, timeZone, useDefaultAlerts not asserted | ◐ |
| 166 | Save without changes just closes; save goes through the schedule / recurring questions | G`EventWindow.ts:514` | N`view/EventDialog.mjs:621`, `:649` | calendarEvents.spec:144 (Save goes through the recurring question); save without changes not tested | ◐ |
| 167 | A second Enter/click while saving does not create the event twice | — | N`view/EventDialog.mjs:602` | calendarEventDialog.spec:150 (Enter twice: one event); the second Enter can land after the close | ◐ |
| 168 | Closing the dialog of a drawn new event removes the drawn item | G`CalendarItem.ts:390` | N`view/Main.mjs:1705`, `:1725` | calendarEventDialog.spec:171 (Escape removes the drawn item) | ✓ |
| 169 | No writable calendar: "No writeable calendars" with "Show calendars…" (subscribe dialog) or "Create personal calendar" (`Calendar/first`) | G`CalendarItem.ts:411` | N`view/Main.mjs:1748`, `CalendarItem.mjs:634` | — | ✗ |

## Event detail panel and EventDetailDialog

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 170 | Detail of an item (list view side, Info, read-only open) in a dialog titled with the event title | G`EventDetail.ts:402`, `CalendarItem.ts:373` | N`view/EventDetailDialog.mjs:19`, `CalendarItem.mjs:617` | calendarEvents.spec:187 (item menu Info: EventDetailDialog with the title), calendarPhone.spec:126, :206 (tap opens it) | ✓ |
| 171 | Body: title, calendar, date lines, recurrence text, location (link), description, participants (icon, You/This, status), attachments (download), created/modified | G`EventDetail.ts:104` | N`view/EventDetail.mjs:252`, `:321` | calendarEvents.spec:187 (the title); the rest of the body not asserted | ◐ |
| 172 | Accept / Maybe / Decline bar for a participant, current one pressed and disabled | G`EventDetail.ts:54`, `:271`, `:298` | N`view/EventDetail.mjs:54`, `:233`, `:491` | calendarDetail.spec:32 (Maybe answers, is disabled, Accept stays enabled) | ✓ |
| 173 | Calendar picker (mayMove) moves the event at once; else the calendar name | G`EventDetail.ts:107`, `:122` | N`view/EventDetail.mjs:81`, `:347` | calendar.spec:17 (the list detail's picker shows the event's calendar); moving not tested | ◐ |
| 174 | Reminder editable and saved at once (shown as text when not editable) | G`EventDetail.ts:60` | N`view/EventDetail.mjs:87`, `:303`, `:373` | calendarDetail.spec:117 (15 minutes before saved at once); the text when not editable not tested | ◐ |
| 175 | "Change organizer" (origin event with participants and `mayChangeOrganizer`): new organizer owner, old one attendee; GOUI checks `mayChangeOrganize` (typo) so never shows it | G`EventDetail.ts:199`, `:278`, `:386` | N`view/EventDetail.mjs:93`, `:396`, `:424` | calendarDialogLogic.test (changeOrganizer patch; a failed save keeps the participants) | unit ✓ |
| 176 | Toolbar Edit (mayChange), add link, link browse, ⋮ Print, Delete | G`EventDetail.ts:231` | N`view/EventDetail.mjs:147`, `:155`, core `detail/Panel.mjs:357` | calendarDetail.spec:117 (Edit opens the editor, ⋮ Download ICS); add link, Print, Delete not tested | ◐ |
| 177 | ⋮ Download ICS in the detail | — | N`view/EventDetail.mjs:105` | calendarDetail.spec:117 (the ICS request) | ✓ |
| 178 | Links, comments and custom fields cards; none for keyless items (ICS, holiday, birthday) | G`EventDetail.ts:224` | N`view/EventDetail.mjs:38`, `:138` | calendarDetail.spec:117 (links and comments cards shown); custom fields and keyless items not tested | ◐ |
| 179 | Keyless event (opened .ics): "Add" button opens the editor to import it | G`EventDetail.ts:346` | N`view/EventDetail.mjs:65`, `:503` | — | ✗ |

## Reminder field

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 180 | Options None, Default (<calendar default>), at start / 5, 10, 15, 30 min, 1, 2 h, 1, 2 days, 1 week before; full day: at the start day / 1, 2 days, 1 week before (9:00) | G`AlertField.ts:36` | N`view/field/AlertField.mjs:50` | calendarDialogLogic.test (the option values, the full-day options at 9:00) | unit ✓ |
| 181 | Stored offset not in the list gets its own option ("n days n hours before/after") | G`AlertField.ts:89`, `:102` | N`view/field/AlertField.mjs:83` | calendarRecurrence.test (durationText: "n hour n minutes before/after"); calendarDialogLogic.test (a custom offset -PT3H gets its option) | unit ✓ |
| 182 | "Default" label shows the calendar's default reminder as text | G`AlertField.ts:112` | N`view/field/AlertField.mjs:116` | calendarDialogLogic.test ("Default (15 minutes before)", "Default (None)") | unit ✓ |

## Calendar dialog

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 183 | Title "Create calendar" / "Edit calendar"; Name, Color (new: 356772), Description | G`CalendarWindow.ts:25`, `:49` | N`view/CalendarDialog.mjs:27`, `:139`, `view/Main.mjs:1550` | calendarSidebar.spec:88 (Create calendar…: name, Save; Edit… title by the dialog); the default colour not asserted | ◐ |
| 184 | Owner (users, "Shared" placeholder) and Description only for those who may administer it; name read only for DAV calendars | G`CalendarWindow.ts:99`, `:103` | N`view/CalendarDialog.mjs:141`, `:143` | calendarManage.spec:15 (owner and description shown to the administrator); hidden for others not tested | ◐ |
| 185 | "Events affect availability" → includeInAvailability all (own calendar) / attending / none | G`CalendarWindow.ts:35`, `:41` | N`view/CalendarDialog.mjs:120`, `:140` | calendarManage.spec:15 (off → none, on → all or attending by the owner) | ✓ |
| 186 | Sync to device; Default notifications with time / without time; "Use the notifications of the creator" (hidden for the own calendar) | G`CalendarWindow.ts:28`, `:66`, `:100` | N`view/CalendarDialog.mjs:75`–`:102`, `:144` | calendar.spec:618 (creator notifications hidden for the owner) opened by `openCalendarDialog` | ◐ |
| 187 | Permissions card with the calendar levels, read only without manage; custom fields | G`CalendarWindow.ts:85`, `:95` | N`view/CalendarDialog.mjs:119`, core `form/Dialog.mjs:392` | — | ✗ |
| 188 | An unsubscribed calendar (Subscribe dialog → Permissions) opens with only the permissions usable | G`CalendarWindow.ts:96` | N`view/CalendarDialog.mjs:147` | calendar.spec:618 (general tab disabled) opened by `openCalendarDialog` | ◐ |
| 189 | Publish switch (admins, saved calendars): saves `publish` at once, shows "Public URL" with Copy; hint about last month | G`PublishField.ts:21`, `CalendarWindow.ts:102` | N`view/field/PublishField.mjs:90`, `:120`, `:129` | calendar.spec:121 (switch click: `publishKey` stored, URL and Copy shown, off again) | ✓ |
| 190 | After saving, the calendar list reloads (colour, name) | G (store push) | N`view/Main.mjs:1537` | calendarSidebar.spec:88 (the created calendar in the list, the deleted one gone) | ✓ |

## Category dialog

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 191 | "Create category" / "Edit category": Name (required), Color, Calendar (managed calendars, "All") | G`CategoryWindow.ts:14`, `:30` | N`view/CategoryDialog.mjs:22`, `:29` | calendarSidebar.spec:139 (name, Save), calendar.spec:89 (`openCategoryDialog`, managed calendars filter) | ◐ |
| 192 | "Global category" (admins only) disables the calendar; saved global = ownerId and calendarId null | G`CategoryWindow.ts:18`, `:57` | N`view/CategoryDialog.mjs:54`, `:74`, `:76` | calendar.spec:351 sets `checked` instead of a click (calendar disabled), calendarSidebar.spec:139 `setValues` isGlobal; the saved nulls not asserted | ◐ |

## View dialog

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 193 | "Create view" / "Edit view": Name, "Display as" (Current, Day, Workweek, Week, 2/3 Weeks, Month, Split), calendars check list with colours; owner = user | G`ViewWindow.ts:30`, `:51` | N`view/ViewDialog.mjs:19`, `:23`, `:46` | calendarSidebar.spec:205 (name typed, calendars by `setValues`, saved) | ◐ |
| 194 | "2 Weeks"/"3 Weeks" store `weeks-14`/`weeks-21` (GOUI `weeks-2`/`weeks-3`, which show one week) | G`ViewWindow.ts:59` | N`view/ViewDialog.mjs:41` *(fixed)* | calendarManage.spec:61 ("2 Weeks" stored as weeks-14, the view opens in it); "3 Weeks" not tested | ◐ |
| 195 | Calendar list sorted by name, a row click toggles, the "Select all" row checks all or none; right click: Select all / none / Deselect others | G`ViewWindow.ts:84` | N`view/field/CalendarIdsField.mjs:72` | calendarManage.spec:61 (order, Select all row, Select none, Select all, Deselect others), calendarSplitView.test | ✓ |
| 196 | New view starts with the visible calendars checked | — | N`view/Main.mjs:1558` | calendarManage.spec:61 (the shown calendars checked) | ✓ |
| 197 | Permissions card with view levels | G`ViewWindow.ts:107` | N`view/ViewDialog.mjs:62` | — | ✗ |

## Resources

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 198 | "Manage resources": groups on the left (first selected), resources of the group the user manages on the right | G`ResourcesWindow.ts:59` | N`view/ResourcesDialog.mjs:36`, `:175`, `:187` | calendar.spec:651 calls `openResourcesDialog`, `selectGroup` | ◐ |
| 199 | Add group, group ⋮ Edit / Delete (mayChangeResources); deleting a non-empty group: "Could not delete non-empty resource group" | G`ResourcesWindow.ts:85`, `:110` | N`view/ResourcesDialog.mjs:66`, `:206`, `:238` | calendarManage.spec:139 (a group with a resource refused, an empty one deleted) | ✓ |
| 200 | Resource search | G`ResourcesWindow.ts:157` | N`view/ResourcesDialog.mjs:92` | calendar.spec:651 calls `loadResources` instead of typing | ◐ |
| 201 | Add resource (mayChangeResources) prefilled with the group; ⋮ Edit, Delete (mayChangeResources); double click edits; Delete key deletes | G`ResourcesWindow.ts:164`, `:188`, `:218`, `:224` | N`view/ResourcesDialog.mjs:96`, `:221`, `:118`, `:120` | calendar.spec:689 (no Add without mayChangeResources); adding, Edit, Delete not tested | ◐ |
| 202 | Resource group dialog: Name, Description, Auto-accept available resources, Default admin (required) | G`ResourcesWindow.ts:26` | N`view/ResourceGroupDialog.mjs:22` | calendarManage.spec:139 (name, description, auto accept, default administrator saved) | ✓ |
| 203 | Resource dialog: Group, Name, Color (69554f), Description, includeInAvailability all, permissions, custom fields | G`ResourceWindow.ts:7` | N`view/ResourceDialog.mjs:25`, `:33`, `:60` | calendar.spec:374 (the group of an unsubscribed resource) opened by `openCalendarDialog` | ◐ |
| 204 | Resource publish switch for admins of a saved resource | G`ResourceWindow.ts:41` | N`view/ResourceDialog.mjs:62` | calendar.spec:179 (switch shown for an administrator) opened by `openCalendarDialog`; hidden for others not tested | ◐ |

## Subscribe, webcal, ICS import

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 205 | Subscribe dialog: calendars not subscribed (also free/busy-only), search, loads more while scrolling; Subscribe button | G`SubscribeWindow.ts:20` | N`view/SubscribeDialog.mjs:27`, `:87` | calendar.spec:742 (next page while scrolling; filter set by `store.setFilter`); Subscribe not tested | ◐ |
| 206 | Subscribe ⋮ Permissions… / Delete… / Export with the same right checks (GOUI hides, neo disables; Export: GOUI also needs mayChangeCalendars) | G`SubscribeWindow.ts:78` | N`view/SubscribeDialog.mjs:104` | calendarManage.spec:197 (the administrator's ⋮ enabled); the checks for other rights not tested | ◐ |
| 207 | Closing the subscribe dialog reloads the user's calendars | G (store push) | N`view/Main.mjs:1569` | calendarManage.spec:197 (the subscribed calendar listed after the close) | ✓ |
| 208 | "Add calendar from link": Name, Color, URI → a webcal calendar | G`SubscribeWebCalWindow.ts:4` | N`view/WebcalDialog.mjs:16` | calendarManage.spec:197 (the dialog sends name, colour and URI); the server's download not tested (public hosts only) | ◐ |
| 209 | ICS import: file, calendar (subscribed, not resource, writable), "Import events as new (Ignore UID)", Start → `CalendarEvent/import`; report saved/skipped/failed with reasons; events reload | G`CalendarList.ts:303`, `:320` | N`view/ImportDialog.mjs:41`, `:123` | calendar.spec:779 (the calendar choice) opened by `importIcs`; the import not run | ◐ |

## Availability dialog

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 210 | A row per participant (avatar, name, Organizer/Available) with busy blocks of the day; previous/next day; date title | G`AvailabilityWindow.ts:40`, `:105`, `:179` | N`view/AvailabilityDialog.mjs:64`, `:110`, `:170` | calendarEventDialog.spec:26 (the event's and the organizer's rows); calendarDialogLogic.test (eventMinutes) | ◐ |
| 211 | Free periods that fit the event shown | G`AvailabilityWindow.ts:127` | N`view/AvailabilityDialog.mjs:143` | calendarDialogLogic.test (freePeriods merges the busy periods) | unit ✓ |
| 212 | Drag the event block to another time; GOUI applies while dragging, neo on "Apply" (Cancel keeps) | G`AvailabilityWindow.ts:77`, `:83` | N`view/AvailabilityDialog.mjs:84`, `:230`, `:289` | calendarDialogLogic.test (moveTo snaps and clamps); calendarEventDialog.spec:26 (Cancel keeps the time); the drag itself not tested | unit ◐ |

## Invitations in e-mail (iTIP), .ics attachments, alerts

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 213 | Message with an invitation: line "Invitation/Cancellation/Reply/Event "title" at D j M H:i" (or "Unexisting event"), with the feedback | G`Index.ts:190`, `:226` | N`itip.mjs:20`, `view/ItipPanel.mjs:61` | calendarDialogLogic.test (the invitation, cancellation, reply and unknown-event lines) | unit ✓ |
| 214 | iTIP Accept / Maybe / Decline (current one pressed), Import when the user is no participant; recurrence id picks the occurrence | G`Index.ts:200`, `:237` | N`view/ItipPanel.mjs:109`, `:152`, `:168` | calendarDialogLogic.test (the line of an occurrence uses its override); the buttons need an IMIP mail | unit ◐ |
| 215 | iTIP "Open Calendar" goes to the day of the event | G`Index.ts:243` | N`view/ItipPanel.mjs:140` | — | ✗ |
| 216 | .ics attachment: `CalendarEvent/loadICS`, opens the event detail (start/duration/calendar defaults) | G`Index.ts:154`, `:177` | N`itip.mjs:30` | — | ✗ |
| 217 | Alert "New invitation from {from}" with Accept / Maybe / Decline, which dismiss it | G`Index.ts:444`, `:462` | N`alerts.mjs:34`, `:52`, `:76` | — | ✗ |
| 218 | Alerts "Invitation updated by {from}", "New event created by {creator}" | G`Index.ts:445` | N`alerts.mjs:35` | — | ✗ |
| 219 | Reminder alert: event title, start of the (occurrence of the) event, "Started: {date}" when it started since the reminder was due; not shown once expired (`staleAt`); snooze | G`Index.ts:453` | N`alerts.mjs:42` | calendarAlerts.test, alerts.test, core `e2e/notifications.spec.mjs` (started, expired); snooze of an event not tested | ✓ |

## Preferences (My account) and System settings

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 220 | My account → Calendar card | G`Index.ts:495` | N`Index.mjs:39` | calendarPreferences.spec:13 (avatar menu → My account → Calendar) | ✓ |
| 221 | Check boxes: week numbers, tooltips, declined events, multiline (beta), category colour (+hint), print week in grid | G`PreferencesPanel.ts:51` | N`view/PreferencesPanel.mjs:34` | calendarPreferences.spec:13 (multiline and print in a grid saved); the other boxes not tested | ◐ |
| 222 | Default calendar (subscribed, not DAV) and Personal calendar (own, writable, not resource) | G`PreferencesPanel.ts:58`, `:129` | N`view/PreferencesPanel.mjs:43`, `:95` | calendarPreferences.spec:13 (both show the user's calendars) | ◐ |
| 223 | Raster size, height, start view, default duration selects | G`PreferencesPanel.ts:62`–`:94` | N`view/PreferencesPanel.mjs:55`–`:72` | calendarPreferences.spec:13 (raster, start view, default duration saved); the height select not tested | ◐ |
| 224 | "Process e-mail in: <e-mail>": auto add invitations / auto apply updates, each showing its "mark read and archive" box when on | G`PreferencesPanel.ts:97`, `:127` | N`view/PreferencesPanel.mjs:74`, `:105` | calendarPreferences.spec:13 (the archive option shows with its option, both saved) | ✓ |
| 225 | System settings → Calendar, only for module managers/admins: "Enable birthday calendar" | G`Index.ts:500`, `SystemSettings.ts:7` | N`Index.mjs:45`, `view/SystemSettingsPanel.mjs:20` | calendar.spec:217 (the panel opens in System settings); the switch is set by JMAP | ◐ |

## Phone layout

| # | Behaviour | 26 GOUI | neo | test | e2e |
|---|---|---|---|---|---|
| 226 | Narrow window: side bar as overlay with a menu/close button | G`Main.ts:122`, `:212` | N`view/Main.mjs:219`, `:307` | calendarSidebar.spec:829 (700 px wide: the overlay closes and opens) | ✓ |
| 227 | Phone start view is the month, whatever the preference | — | N`view/Main.mjs:1038` | calendarPhone.spec:206 (month as start view, no route) | ✓ |
| 228 | Phone month: compact rows with dots, a tap selects the day, its agenda below ("No events"); another month's day → that month | — | N`view/MonthView.mjs:84`, `:94`, `:150`, `:177` | calendarPhone.spec:206 (dots, tap selects, agenda, next month's day) | ✓ |
| 229 | Floating "+" button for a new event on the shown day (toolbar "+" hidden) | — | N`view/Main.mjs:449`, `:1301` | calendarPhone.spec:32, :206 (toolbar "+" hidden, floating "+" adds on the selected day) | ✓ |
