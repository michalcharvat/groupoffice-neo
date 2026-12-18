# Summary (start page): component map classic → neo

Ported by component, as notes (`www/go/modules/community/notes/views/neo/PORTING.md`, the reference). The summary
module is a legacy module (`GO\Base`, controllers under `summary/*`): its classic client is the ExtJS in the module
root; there is no GOUI client. 6.8 and 26 differ in two places: 26 registers the calendar portlet in summary
(6.8: `modules/calendar/Portlet.js`), and 26's `rssFeedPortlet.js` opens only safe links and sanitizes the feed
descriptions (neo follows 26).

| Classic ExtJS (module root) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `scripts.txt`, `SummaryModule.php` | `Index.mjs` (`ModuleRegistry.register`, the summary's own `portlets`) | |
| `MainPanel.js` | `view/StartPage.mjs` `GO.legacy.summary.StartPage` (two columns, "Add", layout state `summary-active-portlets`) | route `#summary` |
| `Portal.js`, `PortalColumn.js` | `view/StartPage.mjs` (the columns: `Neo.dashboard.Container`s, portlets dragged by their header, also to the other column) | StartPage |
| `Portlet.js` (an `Ext.Panel`) | `view/Portlet.mjs` `GO.legacy.summary.Portlet`, a neo `container/Panel` (top header: title, collapse, settings, close as the classic tools); a body that was a grid in 26 is a `GO.grid.GridPanel` with `autoHeight` | StartPage; the portlets of every module (`portlets` in their registry entry) |
| `Portlets.js` (`GO.summary.portlets[...]`) | `Index.mjs` `portlets` | StartPage "Add" |
| `AnnouncementsViewGrid.js` (a `GO.grid.GridPanel`, row body preview) | `view/AnnouncementsPortlet.mjs` `GO.legacy.summary.AnnouncementsPortlet`, a `GO.grid.GridPanel` (no header row, the title over the content in a `wrapText` column, rows as tall as their content) | portlet `portlet-announcements` |
| `AnnouncementsGrid.js` (a grid in a `go.Window` of MainPanel) | `view/AnnouncementsDialog.mjs` `GO.legacy.summary.AnnouncementsDialog` (the window with its table) | StartPage "Manage announcements" |
| `AnnouncementDialog.js` (`addPermissionsPanel`) | `view/AnnouncementDialog.mjs` `GO.legacy.summary.AnnouncementDialog`, a `GO.dialog.TabbedFormDialog` with its Permissions tab (`addPermissionsPanel()`) | AnnouncementsDialog |
| `rssFeedPortlet.js` (a `GO.grid.GridPanel` per feed, an `Ext.TabPanel` in `Portlets.js`) | `view/RssPortlet.mjs` `GO.legacy.summary.RssPortlet` (a neo `tab/Container`), `view/RssFeedGrid.mjs` `GO.legacy.summary.RssFeedGrid` (title with the preview, author hidden, date; double click opens the item), `rss.mjs` (feed parser, no DOMParser in the App worker) | portlet `portlet-rss-reader` |
| `WebFeedsGrid.js` (an editor grid in an `Ext.Window` of `Portlets.js`) | `view/FeedsDialog.mjs` `GO.legacy.summary.FeedsDialog` (the window with its table and form) | RssPortlet settings |
| `Portlets.js` `portlet-note` | `view/NotePortlet.mjs` `GO.legacy.summary.NotePortlet` | portlet `portlet-note` |
| `CalendarPortlet.js` (an `Ext.grid.GridPanel`, GroupingView by day) | `view/CalendarPortlet.mjs` `GO.legacy.summary.CalendarPortlet`, a `GO.grid.GridPanel` (`groupBy: 'day'` with the count, time, name with the details as title, calendar; no header row) | portlet `portlet-calendar` |
| `CalendarPortlet.js` gear (`GO.base.model.multiselect.dialog` over `summary/calendar`) | core `form/multiselect/Window.mjs` (`EntitySelectDialog`) over `Calendar`, saved through `summary/calendar/selectedStore`; the calendar module has no multi-calendar picker | CalendarPortlet settings |
| `CalendarPortletSettings.js` | — not needed: no caller in classic either (the gear opens the multiselect dialog) | |
| `MainPanel.js` (unread announcements open the start page) | `Index.mjs` `onMainView` | the shell after login |

## Decisions

- **Window names.** Classic `AnnouncementsGrid` and `WebFeedsGrid` are grids that only ever live in one window; the
  neo component is that window, named a dialog (`AnnouncementsDialog`, `FeedsDialog`). No other page shows those
  tables.
- **Main view name.** The main view stays `StartPage` (not `view/Main.mjs`): it is the start page of the shell, other
  code and the tests name it so, and it is no `GO.modules.ModulePanel`.
- **"Manage announcements" and "All users" (feeds)** show for administrators and users with the module's `mayManage`
  right, read through `ModuleRegistry.isAvailable('legacy', 'summary', 'mayManage')` (before 2026-12-07 both read the
  session capability inline). Classic "Manage announcements" read `GO.settings.modules.summary.write_permission`
  (`MainPanel.js`), classic "All users" `module.userRights.mayManage` (`WebFeedsGrid.js`); neo uses `mayManage` for
  both, as before this port.
- **Empty announcements portlet.** Classic hid the announcements portlet while there were none; neo shows it with
  "No announcements" (an empty portlet that disappears could not be moved or removed). Unchanged by this port.
- **Portlets of other modules** (tasks, address book, e-mail, …) are components of their modules, registered with
  `portlets`; this module only hosts them (`Portlet.mjs` documents the contract).
