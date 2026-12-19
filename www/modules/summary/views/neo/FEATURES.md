# Summary (start page): feature checklist and test coverage

`PORTING.md` maps components; this file lists **behaviours** and says which test proves each. Made 2026-12-18 (coverage
card M09) from the classic ExtJS of the module root (`MainPanel.js`, `Portal*.js`, `Portlet*.js`, `Announcements*.js`,
`rssFeedPortlet.js`, `WebFeedsGrid.js`, `CalendarPortlet.js`) and `views/neo`. Line numbers as of that date.

**Result (32 behaviours): 21 ✓, 11 ◐, 0 ✗** (follow-up card of 2026-12-19: drag and drop, the unread check after login, "Show until", "All users", the calendar groups).

Legend: ✓ an e2e test does it like a user and asserts component state and the server's end state; ◐ partly, or a unit
test proves the logic; ✗ no test. Paths: `N` = `views/neo/`; specs `views/neo/e2e/summary.spec.mjs`,
`summaryPortlets.spec.mjs`; unit `www/views/neo/tests/startPagePortlets.test.mjs`, `summaryRss.test.mjs`,
`summaryPortletLogic.test.mjs`, `moduleLoadMasks.test.mjs`.

The News test saves a real public feed (`RssFeed::validate()` fetches it, public addresses only): without internet on
the server it skips after the refusal part.

## Start page

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Route `#summary` (capability `go:legacy:summary`), one start page per window | N`Index.mjs:14` | ✓ summary.spec:15 (openModule) |
| 2 | The saved layout (`summary-active-portlets`) is restored; a new user gets the default portlets | N`view/StartPage.mjs:143` | ◐ startPagePortlets.test (restore, old `{id, col}` entries, unknown types); the default set not tested |
| 3 | "Add" lists the portlets not on the page (and every `multiple` one); a click adds it at the top of the first column and saves | N`view/StartPage.mjs:192`, `:206` | ◐ summaryPortlets.spec:106, :151, :219 (Notes, Announcements, News added through "Add", the saved layout; the place at the top not asserted) |
| 4 | × removes a portlet and saves | N`view/StartPage.mjs:246` | ✓ summaryPortlets.spec (each added portlet removed, the saved layout without it), summary.spec:15 |
| 5 | Collapse / expand of a portlet (header button) | N`view/Portlet.mjs:136` | ✓ summaryPortlets.spec:106 (body hidden, icon `expand_more`, shown again) |
| 6 | Portlets dragged by their header within and across the columns, the new order saved | N`view/StartPage.mjs:219` | ✓ summaryPortlets.spec:436 (a known layout; Announcements dragged above Notes, Notes to the empty second column; the saved order and columns, the user's layout put back) |
| 7 | Settings header button: the portlet's own settings dialog, its title from the settings | N`view/Portlet.mjs:182`, `:159` | ◐ summaryPortlets.spec:232 (News gear); `editSettings` / `instanceTitle` in startPagePortlets.test |
| 8 | Portlets of other modules (registry `portlets`) only with their module | N`view/StartPage.mjs:126` | ◐ startPagePortlets.test |
| 9 | "Manage announcements" for administrators and module managers (`mayManage`) | N`view/StartPage.mjs:78` | ✓ summary.spec:15 (admin and user) |
| 10 | Unread announcements open the start page once after login | N`Index.mjs:51` | ✓ summary.spec:186 (an announcement for the user's own group: the login at `#notes` goes to `#summary`; read, a second login stays at `#notes`) |

## Announcements

| # | Behaviour | neo | test |
|---|---|---|---|
| 11 | Portlet: the announcements the user may read that are not past "Show until", title over content, "No announcements" when empty | N`view/AnnouncementsPortlet.mjs:19` | ◐ summaryPortlets.spec:157 (the new one shows, the deleted one goes), :511 (one that ended yesterday is not shown); the empty text not tested |
| 12 | The portlet reloads after a change in "Manage announcements" (and every 3 minutes) | N`view/StartPage.mjs:271`, N`view/AnnouncementsPortlet.mjs:85` | ◐ summaryPortlets.spec:157 (after the manager's changes; the 3-minute timer not waited for) |
| 13 | "Manage announcements": a table of all announcements (title, owner, show until, modified) | N`view/AnnouncementsDialog.mjs:87` | ✓ summaryPortlets.spec:157 |
| 14 | Add: title (required), show until, HTML content | N`view/AnnouncementsDialog.mjs:102`, N`view/AnnouncementDialog.mjs:45` | ◐ summaryPortlets.spec:157 (title typed; the content set as the editor's value; Save button) |
| 15 | Edit through the row's pencil (or a double click) | N`view/AnnouncementsDialog.mjs:74` | ✓ summaryPortlets.spec:157 (pencil; the double click not tested) |
| 16 | Delete through the row's bin after a question | N`view/AnnouncementsDialog.mjs:120` | ✓ summaryPortlets.spec:157 |
| 17 | "Show until" sent and read in the user's date format | N`view/AnnouncementDialog.mjs:33`, `:73` | ✓ summaryPortlets.spec:517 (typed in the user's format, the server's `load` has it so, opened again the field shows that day) |
| 18 | Permissions tab: who may read the announcement (its ACL) | N`view/AnnouncementDialog.mjs:67` | ✓ summary.spec:120 |

## Notes

| # | Behaviour | neo | test |
|---|---|---|---|
| 19 | The user's own note is shown (`summary/note/load`) | N`view/NotePortlet.mjs:39` | ✓ summaryPortlets.spec:106 |
| 20 | Saved a second after the typing stops (`summary/note/submit`), and when the portlet goes | N`view/NotePortlet.mjs:54`, `:83` | ◐ summaryPortlets.spec:106 (typed, the server has it; the save on removal not tested) |

## News (RSS)

| # | Behaviour | neo | test |
|---|---|---|---|
| 21 | A tab per feed of the user; without feeds a tab that says how to add one | N`view/RssPortlet.mjs:40` | ◐ summaryPortlets.spec:232 (the saved feed's tab appears and goes; the tab without feeds not asserted) |
| 22 | A feed's items: title (with the text when "Summary" is on), date, newest first; the server fetches the feed | N`view/RssFeedGrid.mjs:115` | ◐ summaryRss.test (`parseFeed()`: RSS 2.0, Atom); the items of the live feed not asserted |
| 23 | A double click opens the item in a new tab, only http(s) links | N`view/RssFeedGrid.mjs:132` | ◐ summaryRss.test (`webLink()`); the window not opened in e2e |
| 24 | Settings (gear) opens the feeds dialog: the user's feeds in a table | N`view/RssPortlet.mjs:77`, N`view/FeedsDialog.mjs:146` | ✓ summaryPortlets.spec:232; all of them, not one page (Save deletes the feeds it is not sent): unit summaryPortletLogic.test |
| 25 | The form adds a feed; without a URL nothing is added | N`view/FeedsDialog.mjs:199` | ✓ summaryPortlets.spec:232 |
| 26 | Pencil puts a feed in the form, "Apply" changes it | N`view/FeedsDialog.mjs:164` | ✓ summaryPortlets.spec:232 |
| 27 | Bin removes a feed from the list | N`view/FeedsDialog.mjs:176` | ✓ summaryPortlets.spec:232 |
| 28 | Save sends the list (removed feeds are deleted), the portlet shows the tabs again | N`view/FeedsDialog.mjs:227` | ✓ summaryPortlets.spec:232 |
| 29 | A URL that is no feed: the server's reason is shown, the dialog stays open | N`view/FeedsDialog.mjs:227` | ✓ summaryPortlets.spec:232 |
| 30 | "All users" (module managers) adds the feed for every user | N`view/FeedsDialog.mjs:118` | ✓ summary.spec:15 (shown by the right), summaryPortlets.spec:621 (checked, saved: the other user has the feed; when the test user lacks the right, the server refuses it the same call) |

## Appointments (calendar)

| # | Behaviour | neo | test |
|---|---|---|---|
| 31 | Today's and tomorrow's events of the chosen calendars, grouped by day, all-day as "-"; a click opens the event (a birthday the contact) | N`view/CalendarPortlet.mjs:19`, `:142` | ✓ summaryPortlets.spec:325 (today's, an all-day ("-") and tomorrow's event under "Today" / "Tomorrow"; the click routes to `event/<id>`); birthday rows: unit summaryPortletLogic.test (open the contact), the GO 26 `portletGrid` sends none |
| 32 | Settings: "Visible calendars" picks the calendars (`summary/calendar/selectedStore`) | N`view/CalendarPortlet.mjs:151` | ✓ summaryPortlets.spec:325 (a calendar checked, Save, the server's selection) |
