- Core: in the new web client the installation's product name ($config['product_name']) replaces GroupOffice in the About menu and dialog and other untranslated texts, like the classic client
- Core: in the new web client workspace tabs stay in place before the module tabs while those scroll
- Core: in the new web client the start screen shows a loading spinner, also before the client has started
- Core: in the new web client, an .xlsx preview (DMS documents and other file previews) shows the sheet with its formatting (column widths, merged cells, fonts, colours, borders, number and date formats, links) and a tab per visible sheet when there are several, when the ExcelJS module (sf/exceljs) is installed and available to the user; .xls files, .xlsx files over 5 MB and files ExcelJS cannot read keep the plain table of the first sheet.
- Core: in the new web client the Permissions button of a module in System settings → Modules opens its dialog again (it failed with an error since the neo.mjs 14.1 update)
- Calendar: in the new web client, other modules can show a small icon and text per day in the week and day view header and in the month view day cells (used by the weather forecast).
- Calendar: in the new web client, resource calendars can be published as an ICS file, as in the GOUI client
- Core: neo web client follows $config['debug'] like the classic client: with debug off (the default) it loads a minified copy of its code, built by the installation in the data folder (rebuild with cli.php core/Neo/build); with debug on it loads the sources for troubleshooting
- Core: neo web client: summary, email, reminders and file downloads failed with "Security token mismatch" after logging in when debug mode is off
- Files: in the new web client "Open with" shows each application's own icon, as in the classic client
- Core: in the new web client message boxes answer Enter with their default button (OK / Yes), as in the classic client
- Core: in the new web client text areas can carry field buttons (triggers) like text fields
- Core: in the new web client grids can hide their header row, and modules can extend every text field
- Core: in the new web client the code editor offers line numbers, line wrapping, bracket closing and a font setting, and the global search leaves out items of modules the user cannot open
- Core: in the new web client a module that replaces another (amd/tasks) hides only its tab and menu entries; its links, routes and start page portlet keep working
- Core: in the new web client grid column headers line up with the cell text, also in compact density
- Core: in the new web client the select-all check box in a grid header is no longer clipped in a narrow check column
- Core: in the new web client, module tabs that do not fit in the top bar scroll with arrows at both ends and the mouse wheel; the logo and the tools on the right stay in place
- Core: in the new web client a tab bar with more tabs than fit scrolls in every dialog and panel, not only in form dialogs
- Core: neo modules can replace another module (one Tasks entry instead of two) and colour their unread badge
- Core: neo charts format their axis labels, mix bars with a line and hatch a series; menu items can colour their icon
- Core: neo lookup settings dialogs show the record name in the title when editing, as in the classic client
- Core: neo menus opened with the mouse no longer show their first item selected, like classic menus.
- Address book: groups can be searched by name
- Custom CSS: in the new web client, the Select file button inserts a file URL into the CSS
- Jitsi meet: adding a meeting to an event with an empty description no longer adds blank lines
- Z-Push admin: in the new web client, the device detail can be printed again
- Core: in the new web client, a language field keeps a stored language that is not in its list
- Core: in the new web client, custom fields of type Contact use the standard contact picker, and a chips list no longer jumps to the top of the screen
- Comments: in the new web client, you can edit and delete your own comments, add a comment when creating a task, and open a comment from links and search
- Core: neo web client: BasicChart charts get a chart title, axis titles, the legend below the chart and padding like the classic charts; the tool tip no longer lists a series hidden in the legend, and a hovered column no longer stays highlighted over the legend
- Email: in the new web client, the message list shows its two-line rows again
- Core: in the new web client, simple bar, stacked bar, line and pie charts work without the CanvasJS module (on the Chart.js library core already ships)
- Core: in the new web client, a dragged column order survives column changes, the phone back button returns to the list, and the files card reloads after a change
- Core: in the new web client, read-only Permissions tabs show the levels as text, and entity dialogs make them read-only without manage permission, as in the classic client
- Core: in the new web client, picking an item of a menu or select field inside a dialog sometimes closed the menu without choosing the item
- Core: in the new web client, photo, icon and initials avatars look the same everywhere
- Core: in the new web client, the notes and mail domains details keep their own look again
- Core: in the new web client, the header shows only the logo icon; a click on it shows the whole "GroupOffice Neo" logo, and the choice is kept per user
- Core: in the new web client, select fields can create options with a + button, autocomplete fields support keyboard picking and a maximum length, lists can reload when the browser window regains focus, and a malformed server answer no longer leaves requests hanging
- Core: in the new web client, dialogs open centred and inside the page, also on narrow screens
- Core: in the new web client, combo boxes keep their plain-text drop-down when a screen adds list options, so option names with < or > are not rendered as HTML
- Core: neo grids release the data stores they create when closed, bulk deletes in Notes, Tasks, Address book and Mail domains update the list when some items cannot be deleted, and lists keep the server sort order
- Reminders: the new web client has the reminders module: create, edit and delete popup reminders for users and groups.
- Core: in the new web client, charts follow dark mode.
- Core: in the new web client, printing a list prints all its loaded rows, not only the rows on screen.
- Core: in the new web client, pressing Enter in the chat composer while an @mention is still being looked up no longer sends the message without the mention.
- Core: in the new web client, rows selected with Ctrl-click while a delete is running stay selected, and the detail of a deleted item closes.
- Core: in the new web client, scrolling a list after a failed re-sort or filter no longer skips rows.
- Core: maps in the new web client can show weather overlays that a module provides (e.g. rain radar with time playback, precipitation, wind and wave forecasts) and export a drawn area as a PNG image.
- Address book: in the new web client, a right click on an address book or group opens its menu, like the ⋮ button.
- Core: in the new web client, settings lists can offer a search box and sort by a column when its header is clicked.
- Core: in the new web client, names and other texts that contain angle brackets are shown in full ("R&D <Test>" no longer shows as "R&D").
- Core: in the new web client, a date and time shown or edited in another time zone (e.g. a vessel's) no longer moves an hour when it falls in the hour the browser's own zone skips on the night summer time starts; before, saving such a value moved it an hour later.
- Core: in the new web client, text typed in a chips field (tags, links, recipients) but not yet confirmed with Enter is saved with the dialog instead of being lost, and a chip still being looked up is waited for.
- Core: in the new web client, lists that load page by page no longer show a row twice or skip one when several rows have the same value in the sorted column.
- Core: the new web client has a map component (Leaflet, with marker clusters, coordinates under the mouse and distance and area measuring) for modules that show places; it loads map tiles only from the sources a module configures.
- Core: the new web client receives sf/rtm real-time messages like the classic client, so modules can react to them (for example a finished rescan in the DMS).
- Core: in the new web client, the search of module lookup lists (statuses, types, categories in module settings) understands "name: value" like other searches, and modules can show their settings lists in System settings without their own panel.
- Files: in the new web client, a whole folder can be uploaded with the "Upload folder" button or by dropping it from the desktop onto the file list or the folder tree; its subfolders are created as in the classic client.
- Files: in a folder upload, the files below a subfolder named "0" are no longer stored in the folder above it.
- Core: the new web client stores grid columns, panel sizes and other view settings on the server like the classic client, so they follow the user to any browser; "Reset windows and grids" resets them everywhere.
- Core, Email, Address book: in the new web client, System settings has the "Search" page to choose what the search at the top finds, the e-mail composer has an emoji button, Ctrl/Cmd+P prints the item shown in the active module, the e-mail message window remembers its size, and phone numbers and addresses of contacts open the phone or map app without disconnecting the page.
- Core: the rich text editor of the new web client can insert and edit tables, resize images and tables with a handle, and make text bigger or smaller, like the editor of the classic client.
- Core: in the new web client, links get a description when they are added and it can be edited in the link browser; the link browser, the "Add link" dialog and the header search filter by item type, the "Add link" results sort by name, ID or modification date, and the people picker shows avatars, usernames and the number of results.
- Core: in the new web client, lists and grids can show the total number of items and a "Show more..." button, select the next item after a delete, follow the arrow keys to the item's detail, group by a column from the header menu and offer a "Select all" box; grids remember their sort, column order and grouping, and color rows by a custom field option set to render as a row, like the classic client.
- Core: in the new web client, a user whose administrator requires a password change can choose a new password while logging in (before, the login stopped with "not supported"), the login message set in System settings shows on the login screen, and the default domain in System settings follows changes to the IMAP and LDAP authenticator servers.
- Syncfusion: in the new web client, the document editor follows the dark mode when its library comes from the Syncfusion CDN.
- Core: in the new web client, dark mode now also covers toasts, menus, form fields, switches, sliders, tabs, secondary buttons, the code editor and the warning, error and success colours, which stayed light or showed dark text on a dark background.
- Core: the new web client ships Font Awesome Free 7.3.1 itself (views/neo/resources/fontawesome) instead of loading it from node_modules; a module can replace it with its own Font Awesome stylesheet (views/neo/fontawesome.css), so Font Awesome Pro from a licensed module is not loaded next to the Free one.
- Core: in the new web client, a dialog that refuses to save says why ("You have errors in your form") and moves to the first invalid field.
- Core: in the new web client, the scheduler (e.g. Crew Planning) follows the dark mode instead of showing a white timeline.
- Tasks: in the new web client, the tasks board follows the dark mode instead of showing white columns and cards.
- Core: in the new web client, long lists (notes, history, files, e-mail and others) no longer jump back to the top when the next page loads while scrolling.
- Core: in the new web client, trees can remember their expanded and selected nodes across reloads, and lists can refuse to load without a required filter (used by the maintenance module next).
- Core: in the new web client, users who manage a module with system settings (without being administrators) see System settings in the user menu, with only the cards of the modules they manage, like in the classic client.
- Core: the new web client previews xls and xlsx files (the first 1,000 rows of the first sheet) and docx documents.
- Core: in the new web client, a module with a sidebar, list and detail can hide its empty detail panel until an item opens, so the list or planning board gets the full width.
- Core: in the new web client, rich text (Editor.js) fields show their content as read-only text when the Editor.js module is not installed or its editor does not load, instead of a "not available" note.
- Core: the new web client has a file preview component for PDF, images, text, Markdown, audio and video, with a Download button for other files.
- Core: in the new web client, list fields can let users reorder their rows by dragging a handle (also lists inside a row of another list), and entity chips can open their item on a click while the × still removes the chip.
- Core: the new web client has a PDF viewer for modules (preview of the first pages or a page list, zoom, image preview); pdf.js now comes with the new web client itself.
- Core, Bookmarks, Email: in the new web client, list columns show their values as text; security: a value containing HTML (for example a name typed by another user) was rendered as markup in columns without their own formatting and could run script; it no longer can. Names with "&" (such as "R&D") no longer show as "R&amp;D" in bookmarks, select fields and menus. No configuration change is needed.
- Core: security: in the new web client, names in the tree column of the resource scheduler and of lists are shown as text; HTML in a name (for example a crew planning resource) is no longer run in the browser.
- Core: in the new web client, an open menu closes on a click anywhere outside it, also on an empty part of a dialog such as the area below the System settings navigation.
- Core: in the new web client, lists keep the row ⋮ in view, rows fill the list's width, and the column menu closes on a second click, Escape or a click outside.
- Core: in the new web client, an item dialog with a list of rows (e.g. addresses) that was not changed closes without asking to discard changes.
- Core: in the new web client, chip fields that pick items (categories, link targets, custom field options and others) open their list of items again.
- Core: in the new web client, the header search, the search of lists and the link search search while typing only from 3 characters, and Enter searches right away for any text, like the classic client; one or two characters no longer send the most expensive search.
- Core: in the new web client, hovering a list cell or column header whose text is cut off shows the full text, and calendar check boxes in a light colour get a dark tick so it stays visible.
- Calendar: in the new web client, the invitations list shows the date in your date format with the end time and the recurrence, overlapping short events in the day and week view are placed next to each other, and a new event selects the calendar's default reminder #38045
- Address book: in the new web client, the organizations list of the contact dialog and of the My account profile shows the address book of each organization, so organizations with the same name can be told apart.
- Calendar: in the new web client, the contact and user lists of the Newsletters module can be added as participants and recipients from the "Select people" dialog #38301
- Core: in the new web client, clicking a tab of an item dialog no longer triggers browser form validation (an "invalid form control" error for required fields on another tab), and Enter in a field no longer jumps to the first tab.
- Core: in the new web client a file or image that fails to upload marks its field with the error and Save waits for running uploads and refuses until the file is uploaded again or removed, instead of saving the previous file.
- Tasks: in the new web client, tasks can be shown as a board with columns by status, list columns, list, assignee, priority, category or due date; dragging a card to another column changes the task, and the view and grouping are remembered per user.
- Core: in the new web client, a module view can be claimed per instance, so extensions such as workspaces can show a module more than once; calendar, e-mail and the start page stay one per window.
- Workspaces: in the new web client, a module can be dragged from the apps menu onto a workspace in the menu's top row; resting on the workspace shows it and the drag goes on to the exact place in it.
- Core: in the new web client with workspaces, the main area shows "Loading..." while the workspaces load after login or a page reload, instead of an empty area.
- Core: in the new web client, a dialog moved into its own browser window returns into the page with the "Return to page" button in that window, or when it is dragged back over the page before the mouse button is released.
- Core: in the new web client, a dialog that can open in a new window (contacts and other items) moves into its own browser window when dragged past the edge of the page, at the place where it left it.
- Core: the new web client's files of every module are revalidated by one rule in www/.htaccess, so a browser no longer runs an old module script from its cache after an update when a module lacks its own rule (installations that use .htaccess; the Debian package already had a central rule).
- Core: in the new web client, a module can tell whether a window it opened with openWindow() was closed or reloaded.
- Summary: in the new web client, start page portlets no longer overlap on phones and narrow screens; the page switches to one column by its own width, also in a workspace panel.
- Core: in the new web client, modules with a sidebar, list and detail (address book, notes, tasks and others) show the list and the detail side by side on tablets and in smaller windows, and these modules and the calendar open the sidebar as a drawer, like the classic client, instead of switching to the phone layout.
- Core, Email: in the new web client, Enter submits the login screen (logs in, and also sends the forgotten password request, saves the new password and confirms the two-factor code) and saves item dialogs like in the classic client; Enter also runs the e-mail search and confirms e-mail prompts.
- Core: the new web client stores the last open module tabs on the server like the classic client, so they follow the user to any browser and are shared between the classic and the new client.
- Core: in the new web client, the top bar shows only the modules opened in the window and keeps them after a reload.
- Core: in the new web client, module tabs keep GroupOffice's module order after a reload instead of the order in which the modules finished loading.
- Core: in the new web client, modules can add items to the apps menu, results to the header search, window-wide shortcuts and "Move to window" for module tabs, and open a module beside another (Shift+click in the apps menu).
- Core: in the new web client, modules can extend the main view with their own tabs, top-bar items and routes, and take over module views; this replaces the mainArea hook. With sf/workspaces installed, workspaces are tabs next to the module tabs.
- Core: the Debian package enables the Apache headers module, so browsers check the new web client's files for changes after an update.
- Core: OAuth authorization and consent and mailto: links continue in the new web client; security: a crafted mailto: link could change the content and the options of the classic composer when a user opened it; it no longer can. No configuration change is needed.
- Build: the release package contains a minified build of the new web client (scripts of the client and its modules, theme CSS) with only the runtime packages, which makes it much smaller (views/neo from 142 MB to 11 MB).
- Core: links to items that are missing from the search index no longer disappear: administrators see them in the links panel, and deleting such a link reaches other devices. A link no longer gives more access than the linked item: a permission below read (for example free/busy) gives no access to the link.
- Core: Module/get with only some properties returned no settings and denied access to the module for the rest of the request.
- Core: in the new web client, header module tabs shorten their labels instead of overlapping on narrow screens, header buttons are pill-shaped, the main menu button shows no focus ring after a mouse click, and the tab menu and the "open in a separate window" placeholder are translated.
- Core: in the new web client, module pages follow the width of their panel instead of the window.
- Core: in the new web client, the permissions of an item show its existing user shares when opened, and the All / Users / Groups filter works everywhere, also in the Website Manager.
- Site: in the new web client, users without write access see the content editor read-only, and a new first content item is shown in the tree.
- Core: in the new web client, links in rendered content are readable in dark mode, avatar initials ignore brackets and other characters that are not letters or digits, the Dev module is for administrators only, and no tooltip stays on a button after a dialog or the app launcher closes.
- Core: in the new web client, the "Main menu" choice in My account applies when saved, not when the dialog is cancelled.
- Build: build.sh --webclient=neo builds a package without the classic client (ExtJS, GOUI); for now only together with --test; it fails when a module has a classic UI but no neo UI, unless allowed with --allow-without-neo.
- Core: the installer, upgrade, maintenance, licence, security warning, error and calendar invitation pages have the look of the new web client, light and dark. A build without the classic web client (views/Extjs3, views/goui) now installs and runs the new web client.
- Core: in the new web client, the main menu opens a full-screen app launcher like in GroupOffice 6.8 (search, module tiles with counts, keyboard navigation). My account → Look & feel can switch back to the list.
- Site: the Website Manager is available in the new web client.
- Site: security: content, menus and menu items now check the permissions of their website. Users who could only read a website, or had no access to it, could change and delete its content and menus, and on a public website whose theme shows search results, a visitor could delete its pages through the search. No configuration change is needed.
- Core: the new web client styles each part of the screen the same way wherever it appears: dialogs have padding, checkboxes look like in the rest of GroupOffice, and the History filters, user column and row height are fixed.
- Core: the new web client runs on neo.mjs 14. Pressing Escape while moving a dialog now only cancels the move, and a toggle button shows its state to screen readers.
- Core: in the new web client, a person field with an avatar (for example the attendees in the event dialog) no longer shows a stray dropdown arrow.
- Files, Email: in the new web client, an empty folder, search or trash shows a text ("Drop files here", "No items found", "No items to display") instead of nothing.
- Core: in the new web client, grids and lists show "No items found" (or the text of the classic client) when they have no items.
- Core: in the new web client, module pages no longer run outdated cached code after an update, and the History page and the history in item details show their entries again.
- Calendar: "Create personal calendar" failed with an error for users without a calendar. In the new web client, a new event opens the event dialog, or offers to create a calendar when the user has no calendar to write in.
- Files: the detail of a file or folder in the new web client shows custom fields, comments, links and history, and a folder icon for folders.
- Syncfusion: new module to edit Word documents and spreadsheets in the browser, in the new and the classic web client. Saving creates a new version of the file. Saving a .doc, .dotx or .rtf file as .docx now needs read access to the file and the file must not be locked.
- Core: security fix. A password recovery link could redirect to another website after the new password was set. It now redirects only to pages of this GroupOffice.
- Core: the neo webclient is now the default. The classic client stays available: users switch in the user menu (remembered per browser), ?webclient=classic opens one page in it, and $config["webclient"] = "classic" keeps it as the default of an installation; $config["webclientSwitch"] = false hides the switch. Modules without a neo UI open in the classic client from the apps menu.
- Tasks: a request to the tasks API without being logged in or without access to the module got a server error instead of "Unauthorized" or "Forbidden".
- Core: a filter that combines the link or text filter with OR or NOT no longer drops items that have no such link or no search cache entry.
- Core: in the new web client, the Delete key and a row menu work in the files trash, the password prompt shows "Required" only after OK, the task dialog shows the colour as a palette menu, and opening an e-mail account again shows folders created elsewhere.
- Sieve: security fix. When the mail server of an account doesn't support filters, the error sent to the browser contained the full stack trace of the server, with file paths and possibly call arguments. It now shows only the message. Listing the alias addresses of an account for the out of office reply now needs manage permission on the account, like the filters themselves; before, users who could only use a shared account could list them too.
- Email favorites: security fix. The favorite folder list returned the ids of other users' favorites. It now returns only your own. The same applies to the list of changed favorites that clients use to stay up to date.
- Email: the "move all" and "delete all" confirmations in the message list can now be translated.
- Core: synchronizing many changes at once (JMAP changes with more changes than fit in one response) failed with "cannotCalculateChanges" and forced the client to reload everything, or returned the same page again for items with permissions.
- Core: a search that combined two text filters (for example a saved filter with a search query and the search field) found nothing. Now items must match both.
- Core: the global search and the link search could show an item several times, with a too high total, when a text filter was combined with OR or NOT.
- Core: search filters with OR or NOT gave wrong results: NOT on a search word didn't exclude items with other words, and OR left out items that another condition matched. The link search total could be too high.
- Address book: requesting contacts through the API with a limited list of properties without "addressBookId" failed with an error.
- Core: Japanese translations with broken keys work again, and "Refresh token" in the e-mail account dialog is translated.
- Core: the permissions overview (System settings → Users) showed the name of another item when items of different types had the same ID.
- Email: the new web client (neo) has an e-mail client: accounts and folders, reading, writing with templates, signatures and drafts, account settings with aliases, filters, labels and folder permissions, the e-mail settings and templates, and an e-mail portlet on the start page.
- Email: opening a message from the Sent items (or another folder than Drafts) and sending it could delete an unrelated draft with the same number in the Drafts folder.
- Email: when the IMAP password of an account is wrong, the account tree asks for the password again instead of showing a general error.
- Sieve: the server side filters and the out of office message are available in the account dialog of the new web client.
- S/MIME: signing, encrypting, decrypting and verifying messages and managing certificates work in the new web client.
- Email favorites: favorite folders show at the top of the folder tree in the new web client.
- Comments: mentioning "@username" in a comment no longer alerts a user who can't read the commented item. Before, that user got an alert with an excerpt of the comment. "@" followed by a word that isn't a username no longer alerts the author, and usernames with a dot ("@john.doe") can be mentioned.
- Core: Security: HTML custom fields could store a script that ran in the browser of everyone who opened the item, for example an administrator who opened a contact in a shared address book. A ">" in a quoted attribute value hid the script from the check. Scripts are now removed when an HTML custom field is saved, instead of refusing values that look like a script, and the detail view removes them from values that were stored before. The same check also protects notes and comments.
- Core: Security: lists that show an HTML custom field as a column could run a script stored in that field, also from values stored before this update.

23-11-2026: 26.0.62
- Core: more helpful error message when a JMAP object is not created or updated in ExtJS3
- Calendar: users with "Read free/busy" permission on a calendar can now subscribe to it and see its events as "Busy", without the title, description, location or participants. This works for every calendar, like a meeting room or a colleague's calendar: they see when it's booked but not why. Secret, cancelled and "free" events stay hidden, like in the availability window. These users can also find a resource in the participant field and book it. Calendars that are already shared with "Read free/busy" now show up in "Subscribe to calendar" for those users. #38255
- Calendar: a private event in a calendar of someone else no longer shows who takes part, also not on phones and other CalDAV apps. Phones that already synced the event keep the participants until the event changes. Private events of others are now read-only: users with write permission on the calendar, like a secretary, can no longer change, move or delete them, only set their own color and notifications. Changes made on a phone are not saved. The admins of a resource still see who takes part in a private booking of the resource and can accept or decline it, but not its title, description or location.
- Calendar: invitations and replies for a private event showed "(Private)" instead of the title, and had no description or location, when they were sent by someone else than the owner of the calendar, like the admin of a resource who accepts a booking.
- Calendar: Security: users with "Read free/busy" permission on a calendar could download the ICS file of its events, with all details, when they knew the ID of an event.
- Finance: two new module permissions, "Change payments" and "Send reminders", for read-only users like an accountant. Without "Change payments" payments can be viewed and exported but not added, changed, verified, imported or deleted, also with write permission on the business. Without "Send reminders" the debtor actions can't be processed. Groups that already have access to the Finance module get both permissions on upgrade; turn them off in the module permissions for read-only groups. #38354
- Finance: Security: importing a bank statement (MT940 or CAMT.053) didn't check the permission on the business, so users with only read permission could add payments to it. #38354
- Files: a file that you locked with "Lock" in the menu was unlocked again right away for other users, WebDAV, Collabora Online and Office Online, since locks expire in 30 minutes. A lock that you set yourself now stays until you unlock it. You can still edit the file yourself in Collabora Online or Office Online, and it stays locked after editing. Locks of WOPI, WebDAV and OnlyOffice still expire after 30 minutes without a refresh.
- WOPI: a document could only be opened read-only in Collabora Online or Office Online after an earlier editing session ended without unlocking it, for example because the editor crashed. The log showed "Un-successful WOPI::Lock with HTTP status 409 Conflict" and "Already locked". A lock now expires after 30 minutes without a refresh, also for WOPI.
- Calendar: subscribers of a shared calendar can get the notifications that the creator set on an event, instead of their own default notifications, with "Use the notifications of the creator" in the calendar settings. It's on by default for calendars without an owner, like a team calendar, and off for personal calendars and resources. In a calendar with an owner these are the notifications of the owner. A notification that you set on an event yourself still goes first. Phones with CalDAV and ActiveSync get them too; for events that already exist when you change the setting, a phone gets them when the event changes next. #37829
- Calendar: when another subscriber of a shared calendar changed an event, for example moved it, the notifications that you had set on that event were replaced by your default notifications. #37829
- Calendar: changing the default notifications of a calendar didn't change the notifications of the events that were already in it. #37829
- Calendar: a notification that was removed from an event, or that was replaced by a default notification, still went off. #37829
- Core: a date and time was saved in the time zone of the code that set it instead of in UTC. Code that ran in the time zone of a user or of the system, like the temporary OTP secret of the LDAP authenticator, saved times that were off by the time zone offset. For example, that OTP secret stayed valid for 70 minutes instead of 10 in Amsterdam.
- Document templates: tags in the file name of a template, like {contact:first_name}, {contact:last_name} and {date}, are now filled in when creating a document. Before, the file name stayed empty. #38372
- Document templates: Security: the file name of a document template was run as JavaScript in the browser of every user who created a document from it. Users who may change a template could use this to act as other users. The file name is now filled in on the server. #38372
- WOPI: GroupOffice now tells Collabora Online and Office Online when the access token of a document expires (access_token_ttl). Before, it said the token never expires. A token lasts at least 12 hours.
- Document templates: a condition like <gotpl if="contact:mentor"> in a Word template always removed its content when Word had split the tag into parts, for example after editing it. It now works however Word saves it. #38372
- WOPI: the last modified time of a document is now sent in UTC with a "Z", such as 2009-06-15T13:45:30.0000000Z. Collabora Online 26.04 logged a warning on every save because the time had an offset like +00:00.
- E-mail: when all accounts were collapsed in the folder tree, no folder was opened and an error "The following required controller action params are missing: account_id" could appear. The first account now opens with its inbox. #38381
- Core: Security: secret module settings were sent to the browser of every user with access to the module: the API keys and secrets of Mollie, MultiSafepay, PayPal, Fileconverter (Convertio) and the JWT secret of the OnlyOffice document server. They are now write only: leave the field empty in the settings to keep the stored value. Consider replacing these keys and secrets.
- IMAP authenticator: Security: the decrypted SMTP password of an IMAP server profile was sent to the browser of users who manage the IMAP authenticator module. It is now write only. If users who aren't administrators manage this module, consider changing that SMTP password.
- LDAP authenticator: Security: the decrypted bind password of an LDAP server profile, and its SMTP password, were sent to the browser of users who manage the LDAP authenticator module. They are now write only. If users who aren't administrators manage this module, consider changing the LDAP bind password.
- Support: new support list option "Customer reply notification". When the customer replies to a ticket, by e-mail or in the portal, the responsible agent gets an e-mail, or all agents of the list when nobody is assigned. Private notes and replies of agents don't notify. It's off by default; turn it on in the settings of the support list. #38317
- E-mail: a message that is only a calendar invitation now shows the paperclip in the message list, as its invitation is listed as an attachment.
- E-mail: a reply that was saved as a draft, also by an AI assistant, didn't mark the original message as answered when it was sent, and lost the In-Reply-To and References headers that keep it in the same thread. Both now work like a reply that is sent right away, when the original message is in the inbox.
- E-mail: AI assistants connected with the MCP server can read attachments of e-mails with the new "email_attachment" tool. Reading an attachment only needs read access to the e-mail account. The message stays unread.
- Support: replies can be saved as drafts. Drafts are shown in a "Drafts" panel on the ticket and are sent to the customer with the Send button. AI assistants connected with the MCP server write their replies as drafts, so you can check and edit them before you send them.
- Comments: Security: customers could read the private notes of their support tickets through the API, and find out their text with the "comment" filter of a ticket search. Comments in a section, like private notes, are now only for users who may change the item they belong to. Support agents with write permission on the ticket list still see them.
- Files: since the security update of 11 November, when moving a file or folder to the trash failed, it was still moved on disk. It then couldn't be opened and moving it to the trash again failed with "exists in move". It now stays in place, and the cause is written to the error log. Files that are affected already are in the trash folder of the file storage path, like /home/groupoffice/trash, and must be moved back to their folder by hand. #38368
- MCP: new "get_blob" tool so AI assistants can read files by their blobId, like attachments of comments and support tickets. Text and log files are read in parts or searched, gzip files are decompressed and screenshots are returned as images. Of Word, Excel, PowerPoint, OpenDocument and PDF files the text is returned, and a file inside a document can be read as it is stored, for example to check the tags of a document template. PDF files need pdftotext from the package poppler-utils on the server.
- Core: holidays didn't work for users whose holiday set is a language with a different country code, and for some it used the wrong country, for example El Salvador for Swedish in the calendar. The holiday set is now converted to the right country everywhere: calendar, ticket due dates, billing, leave days and reports. For English and Arabic, which have no country, no holidays are used and the "Could not find holidays" error is no longer logged. Choose a country specific holiday set, like "English / United Kingdom", in your account settings to see holidays. #38368
- Email: Fixed attaching file and folder from search
- Core: Added new "isolateFormFields" property to GOUI commponents for excluding nested form fields in a component from a form
- Maildomains: Fixed invalid domain error when adding aliases
- Filesearch: since the security update of 6 November, deleting a file that was in the search index failed with "Access denied", because the index checked the permissions of the file after it was already deleted. This also broke opening e-mail attachments, which removes a temporary file. The index of a deleted file is now removed without this check.
- LDAP authenticator: when the profile contact of a user was deleted, every LDAP sync added a new contact without a link to the user to the "Users" address book. The sync now creates the profile once and links it to the user. Contacts without a user that were added like this aren't removed.
- LDAP authenticator: the new "archived" key of the ldapMapping config archives users in the LDAP sync, for example when an attribute is missing. Archived users are disabled, removed from groups and shares, and their profile moves to the "Archived users" address book. See the module README.
- Calendar: Security: when you changed the description, title or location of one occurrence of a private recurring event, other users with access to the calendar could see these details in the event window and through CalDAV and ActiveSync. They now only see the time, like for the other occurrences.
- Core: images that were resized in the editor, like a logo in a signature, showed at full size when Outlook for Windows quoted the mail in a reply. Outlook ignores the CSS size of images. The editor now also sets the size in the width and height attributes of the image when you insert or resize it. Resize or insert the image again in existing signatures and templates.
- Calendar: printing the week, workweek and list views failed. The week print gave "headers already sent", the workweek print gave "Failed to parse time string (+undefined days)" when the calendar wasn't in a days view, and the list print gave a TypeError. Printing a calendar without a color of your own no longer fails either.
- Core: checking module permissions without a logged in user, like the DokuWiki authgroupoffice plugin does, failed with "Permission::findUserRights(): Argument #2 ($userId) must be of type int, null given" since 26.0.58. Without a user it now returns no permissions again.
- Calendar: deleting an event via CalDAV failed with "The supplied iCalendar datetime value is incorrect: master" when you were only invited to single occurrences of a series. The organizer now gets a decline for each of those occurrences.
- Core: users were sometimes asked to authenticate again, while they were still logged in, after the browser had been idle or asleep for a while. The server had cleaned up the session and restored it with a new security token. A restored session now gets the same security token.
- Core: options of cli.php can now also be given with a space instead of "=", like `--language nl` or `-c /etc/groupoffice/config.php`. A negative number still needs "=": `--offset=-1`.
- Calendar: importing an ICS file with an invitation that is already in GroupOffice created a second copy of the event. Such events are now skipped, like events that are already in the selected calendar.
- Calendar: Security: the "Change Organizer" permission was only checked in the web client. Users without it could still change or remove the organizer of an event they may edit through the API. The server now refuses this. Give the permission in the calendar module settings to the groups that need it.
- Calendar: after "Change organizer", the replies of attendees still went to the e-mail address of the previous organizer, with the name of the new organizer. Events that were changed before this update keep the old address until the organizer is changed again.
- Calendar: opening the .ics attachment of an invitation and clicking "Add" created a second copy of the event in the calendars of all participants. Their replies to the copy went to the user who added it, with the organizer's name. Opening the attachment now shows the event in your calendar, and a copy of an existing invitation can't be created anymore.
- Calendar: the role of attendees (required, optional, for information, chair) was lost in invitations and imported events
- Core: new System settings page "Search" to leave items like files, comments and saved e-mails out of the global search. Their keywords are removed from the search index, which saves space and makes searching faster. Existing links keep working. After checking an item again, run "Update search index" in Tools.
- Calendar: new preference "Print week and workweek in a grid with hours" prints the week and workweek as a grid with hours instead of a list per day.
- Tasks: fix icon in main panel
- Core: turning on maintenance mode could fail with "Record has changed since last read" when another request was using a login token at the same moment. Logging out the other users is now retried after a short wait.
- Core: the global search and the links panel could hang for many minutes on large installations, filling up the database server with slow queries.
- Core: the global search, the link search and the search fields of the modules start searching automatically from 3 characters. Press enter to search for shorter text.
- Core: the database stops a search or links query that takes longer than 10 seconds, so slow searches can no longer pile up on the database server. The user is asked to search with a longer text. Change the limit with $config['searchMaxExecutionTime'] in config.php (in seconds, 0 for no limit).
- Calendar: resource calendars can be exported to an .ics file. Like other calendars, this needs manage permission on the resource. #38305
- Calendar: the contact and user lists of the Newsletters module can be selected when adding participants to an event, like in the e-mail composer. #38301

16-11-2026: 26.0.61
- Email: the upgrade failed while rebuilding the cache on servers without the SourceGuardian loader, because the e-mail module loaded the encoded MCP server class.

16-11-2026: 26.0.60
- Calendar: the printed month view shows the start and end time of an event in front of its title, with leading zeros (09:00-10:30).
- Core: with a 12-hour clock, time fields saved "12:30 am" as 12:30 in the afternoon and didn't correct hours above 12. They now save 0:30, and an hour above 12 becomes 12.
- Core: time fields move on from the hours to the minutes while typing, like date fields do, as soon as the hour can't get another digit (for example "14", or "8" which becomes 08). With a 12-hour clock the minutes move on to am/pm.
- Finance: fixed the error "Cannot assign null to property FinanceDocumentItem::$priceEntryMode" when adding articles with "Add from catalog".
- Finance: a book has options to show or hide "Reverse charge VAT", the delivery date and the execution date in its documents. New books hide the dates; existing books keep showing them. A hidden field still shows when a document has a value for it.
- Finance: sales invoices can be put "On hold" in the invoice dialog or, for invoices that are already sent, in the menu of the invoice. No reminders are sent for an invoice on hold and it is left out of the customer's statement.
- Tasks: the permission "Change lists" is now only needed to create and delete task lists. Users with manage permission on a list can change its name and permissions; write permission is no longer enough for that.
- Maildomains: a domain has mailbox defaults for auto expunge and full text search, grouped with the default quota. New mailboxes get these settings.
- Calendar: a new event now selects the calendar's default reminder, also after switching "All day" on or off, instead of "Default".
- Addressbook: the organizations field of a contact and of the profile in your account settings shows the address book of each organization, so organizations with the same name in different (personal) address books can be told apart.
- MCP: AI assistants can't send e-mail, also not calendar invitations or replies to support tickets. Text written by others, like an e-mail the assistant reads, could otherwise make it send your data to someone. Colleagues still see meetings in their calendar; you send invitations to others and support replies yourself.
- Email: security: the API returned the passwords (encrypted) and the OAuth tokens of an e-mail account to every user who may read the account, for example a colleague a mailbox is shared with. With the OAuth tokens they could open the mailbox at the mail provider (Google, Microsoft). They are no longer returned. Mailboxes that use OAuth and were shared with others: disconnect and connect the account again, so new tokens are issued.
- MCP: AI assistants can search and read e-mail and write drafts in the e-mail accounts you pick per connection. They never send: you check and send the draft yourself. Shared mailboxes are only included when you pick them.
- MCP: New beta MCP module. AI assistants can communicate via MCP with GroupOffice
- Core: files added to an item through the API ("attachments") now show up in its files folder right away, count towards the disk quota and require write permission on the folder. An invalid file name, a full quota or a missing permission now returns an error on "attachments". Creating an item with attachments no longer fails. #1367
- Core: uploading or storing a file with the same content as an existing file, for example someone else's attachment, renamed that existing file, for example when files of an item were used in a template. The existing file now keeps its name.
- Calendar: the API failed with "Cannot use object of type stdClass as array" when one CalendarEvent/get asked for a recurring event's occurrence and other events, and the leave days module was installed.
- Files: when a file or folder can't be moved into a folder, an error is now returned instead of adding an entry for something that isn't there.
- Core: the API now returns an "invalidArguments" error when a filter gets a value of the wrong type, for example true for a user ID, instead of returning wrong results.
- Projects: the project filter "isResource" is renamed to "forUser". It takes a user ID or a list of user IDs. API clients that use "isResource" must change it.
- Core: relative times like "5 minutes ago" read naturally in other languages, like "vor 5 Minuten" and "il y a 5 minutes".
- Core: Several translation errors fixed
- Core: imported CSV files with only a few accented characters could get garbled characters, like "ﾃ､" instead of "ä".
- Core: the API documentation at /api/doc.php now shows the parameters and response of all methods, the standard ones like Foo/get, Foo/query and Foo/set and the custom ones of each entity.
- Calendar: events you participate in another calendar now count as busy in your availability.
- Core: the API documentation at /api/doc.php now lists the methods of every entity, the type of each property including nested types like addresses, which properties are read only, and the filters with their value type, description and default. The entities are in a searchable menu on the left.
- Core: the "Created by" and "Modified by" filters now work with a mix of user IDs and names. Filtering on links to two different items at the same time now returns the right results.
- Calendar: new preference "Show event in category color". When enabled, an event is shown in the color of its category if one calendar is selected and the event has exactly one category.
- Newsletters: users with only read permission on a list can no longer use the add and delete recipient buttons. A failed change now shows an error instead of doing nothing.
- Security: this release fixes a large number of security issues that were found in an extensive security review. Some were critical. We advise everyone to update. Please check the points below after updating.
- Core: If debugging was enabled, remove old debug logs (data/log/debug.log), because they could contain IMAP passwords.
- OpenID Connect, OAuth2 client: logins are now linked to the user ID at the identity provider. Users who logged in this way before keep working. Other existing users are only linked automatically when the provider says their e-mail address is verified and they are not an administrator and have no GroupOffice password. An administrator can link other users by adding a row with the user ID and client ID to the table "oidc_user" or "oauth2client_openid_user", or by removing the user's password. Microsoft Entra doesn't say whether an address is verified, so this applies to all its users who didn't log in before.
- OpenID Connect server: the issuer is now the host of the URL in the system settings. Make sure that URL uses the host name that the connected applications use.
- DAV client: servers in your own network or on localhost are refused. If users sync with such a server, add "$config['davclientAllowInternal'] = true;" to config.php.
- DAV: syncing calendars, task lists and address books through /dav/ now requires access to the calendar, tasks and CardDAV module.
- Email: in a shared e-mail account, sending, moving and deleting mail and changing folders require the "Use account" permission, and filters, the out of office reply and sharing folders require "Manage".
- Multi instance: update the server manager together with its instances.
- Site, Tickets: "Remember me" on websites made with the site module is removed. Users who used it on a shared computer should change their password.
- Other changes users may notice: changing your own e-mail or recovery e-mail address asks for the current password, API key tokens are only shown when the key is created, text in CSV exports that starts like a formula gets a ' in front, HTML, SVG and XML files are downloaded instead of shown in the browser, project reports require the finance permission, payment pages only return to pages of the GroupOffice server, OnlyOffice "Save as" no longer overwrites an existing file, and the unused request "files/folder/getURL" is removed (link to "#folder/<id>" instead).
- Maildomains: Fixed alias and mailbox table scrolling and configuring columns

09-11-2026: 26.0.59
- Calendar: remove scheduling objects as it was causing loops in caldav with thunderbird
- Email: Logging in via IMAP/ActiveSync no longer records unchanged passwords in the account history, and the SMTP password is now masked in the history instead of storing its encrypted value
- Calendar: an invitation from an organizer outside Group-Office that was accepted in a CalDAV client (for example Thunderbird) was treated as the attendee's own event: a cancellation from the organizer was ignored and the attendee could change it for the other local attendees. Updates from the organizer are still applied.
- Calendar: CalDAV clients could not create a new calendar without a component set or a task list; the server reported success but nothing was created
- Calendar: when an event was in more than one calendar, a CalDAV client of one user could change the file name of the event for the others, so their clients could no longer find it. Every calendar now keeps its own name for the event.
- Core: Block user agent AppleExchangeWebServices with 404 as macos users who attempted to setup GroupOffice as an Exchange server hammered on the server with lots of requests
- Calendar: Security: CalDAV free/busy requests could include busy times of calendars that the requesting user may not see, and other users' calendar lists were filtered with the wrong user's permissions. Free/busy now uses the same rules as the availability in the web interface. No configuration changes are needed.
- Calendar: CalDAV clients now get an error instead of a success response when saving an event, task or calendar fails
- Calendar: Security: over CalDAV a user with read-only access to a shared calendar or task list could add, change and delete its events and tasks and rename the calendar. Read-only calendars are now read-only in CalDAV clients. No configuration changes are needed.
- Calendar: Security: over CalDAV a user who knew the UID of an event (it's in every invitation e-mail) could add that event to their own calendar and change it for everyone, also without access to it. Attendees could change the title, time and participants of an invitation from their CalDAV client. Now only the organizer or users with write access can change an event; attendees can only change their own participation status, reminders and free/busy setting. No configuration changes are needed.
- Calendar: CalDAV no longer delivers invitations to the schedule inbox of local users. Invitations still appear in the attendee's calendar and are sent by e-mail.
- Email: Security: a logged-in user with read-only access to a shared email account could run any IMAP command on that account, for example to delete messages or folders, by putting a line break in the message search query. No configuration changes are needed.
- Files: Security: any logged in user could upload a file to any path the web server can write to, outside their own folder and outside file_storage_path, by putting "../" in the file name or sub folder name of an upload. If a directory served by the web server was writable, this could be used to run arbitrary PHP code on the server.
- Core: Security: language overrides are no longer loaded. These were PHP files in the admin's home folder (<file_storage_path>/users/admin/language/<package>/<module>/<lang>.php) that the server executed, so anyone who could write to that folder, for example through a share or WebDAV, could run code on the server. If you used them to change texts, those changes are no longer applied and the files can be deleted.
- Calendar: sort same-time events more consistently when start time is the same
- Calendar: the invitations panel now shows the date in the user's date and time format, including the year, end time and recurrence of a series
- Calendar: Security: the title of an invitation was shown as HTML in the invitations panel, so the sender of an invitation could inject HTML or script into the recipient's Group-Office. No configuration changes are needed.
- Calendar: invitations from an organizer who can't see the invited user (who added them as a contact) did not show in the invitations panel
- projects2: Fixed permissions error on adding expenses, budgets and income
- Core: in case of AclOwnerEntity, only allow destroying entities if user has manage permissions
- Tasks / Support: disable delete button if user has no manage permissions for task / support list.

06-11-2026: 26.0.58
- Core: On installations created since March 2024 the admin user had no principal, so actions of the admin that create an alert, such as an import or export, failed with a database error. The installer now creates it and the upgrade adds it where it's missing.
- Core: JSON export created an invalid file because the closing bracket was missing, and a JSON or CSV import could stop at an invalid item while reporting success. Invalid items are now reported as errors and the rest is imported. Imported items no longer get the permissions stored in the JSON file, because those group IDs can point to other groups on the importing system; they get the default permissions with the importing user as owner.
- Email: Security: a logged in user with access to the e-mail module could write an e-mail message to any path in the data directory (file_storage_path, usually /var/lib/groupoffice), overwriting files of other users. This came from an old, unused "save to file" function in the e-mail composer, which has been removed. No configuration changes are needed.
- Core: The install/clearcache.php and install/clearapcu.php scripts can no longer be called anonymously. Only the CLI can    
  trigger them.
- Core: Security: anyone who could reach /install/ could run the database upgrade again, for example to disable modules that are not covered by the license, or change the license setting. When the database is already up to date, install/upgrade.php and install/license.php now require you to be logged in as an administrator. When an upgrade is pending it can still be started without logging in. The installer now logs in the new administrator before showing the license page.
- Maildomains: Added script to correct Maildir path if they are still in the old way where home and maildir is the same.
- Calendar: add '30 minutes before' as a reminder option
- Email: Security: Check write permission when saving file to folder. Only read permission was checked.
- Files: Security: Check read permission when reading file meta data
- Calendar: Security: Check write permissions before reloading an external calendar
- File: Security: Check write permission in replace() method before overwriting data on disk
- Forms: Security: Missing ACL check on download spreadsheet.
- Email: Security: Stored XSS fixed

02-11-2026: 26.0.57
- Calendar: Deleting an invitation from your calendar now declines it instead of removing it, so opening the invitation again does not add it back in. Declined invitations can still be deleted when "Show events that you have declined" is on.
- Calendar: When a participant deleted an invitation, for example from a phone via CalDAV or with "Save only", the organizer still saw "needs action" for that participant. Deleting it now sets the participant to declined in the organizer's event.
- Core: Security: files and folders created by GroupOffice in the data directory (/var/lib/groupoffice), such as ActiveSync state, cached scripts and user files, could be world-writable (0666/0777) because Group-Office set the umask to 0. Other local accounts on the server could modify them. Group-Office now uses the umask of the web server or PHP-FPM (usually 0022). file_create_mode and folder_create_mode in config.php still apply to the files module. Existing files keep their permissions; fix them with: find /var/lib/groupoffice -xdev -perm -o+w ! -type l -exec chmod o-w {} +
- Core: west panel flyout had incorrect background color in dark mode
- Finance: require document to be "Sent" (sentAt != null) to be included in statements
- Finance: Add customer filter to payments
- Notes: Write notes in Markdown. New notes can switch between the HTML and Markdown editor and the default editor can be set in the notes settings. Existing notes keep their type.
- Notes: Zoom images when clicked
- API keys: mask access token in the history log
- Projects3: Only show projects2 migrate button to admin users
- Calendar: Fixed EXCEPTION: ErrorException: Uninitialized string offset 0 in vendor/sabre/vobject/lib/DateTimeParser.php
- Core: Fixed security issue where static methods could be called from the web
- Core: fix Entity/export with ids exports records the user may not read
- Core: Security: on installations that log in users with LDAP, anyone who knew a username could log in as that user over CalDAV, CardDAV and WebDAV with an empty password if the LDAP server allows "unauthenticated binds". This gave access to the user's calendars, address books and files, also when the user has two-factor authentication. Active Directory may allow these binds by default; OpenLDAP doesn't unless configured to. The web login and ActiveSync were not affected. Empty passwords are now always rejected. We also recommend disabling unauthenticated binds on your LDAP server. If you can't update right away, enable "Force app passwords" in System settings > Authentication to block this.
- Core: Don't use eval() in export columns
- Core: Security: a logged-in user could use batch edit, merge and link requests, to change records that have no permissions of their own. Batch edit is now limited to records that are protected by permissions, except for admins.
- Site: Security: a user with access to the site module could run PHP code on the server by giving site content a crafted title.
- Pr2analyzer: Security: a user with access to the project time report could run PHP code on the server.
- Billing: Security: a user with access to billing could run PHP code on the server when adding products as items.
- Legacy calendar time tracking: Security: a user who can name projects or tasks could run PHP code on the server when time tracking of an event was opened.
- Savemailas: Security: a logged-in user could download any folder on the server as a zip file, including other users' files, through the "zip of attachments" link of a saved e-mail. Attachment names starting with "-" could also be passed to the zip command as options.
- Core: Security: file names starting with "-", like e-mail attachment names, could be passed to the zip command as options when PHP's ZipArchive is not installed.
- Core: Security: templates (labels, e-mail, PDF and newsletter templates) could read any database table, including password hashes, and could show items the user has no permission to see. The "selectTable", "select" and "where" template filters have been removed, so templates that use them must be changed. "find", "entity" and "findEntity" now only return items the user may read.
- Core: Security: exports and saved exports accepted any PHP class name from the client, so a logged-in user could make the server create objects of any class.
- Core: Security: legacy forms accepted an unused "importController" option that a logged-in user could use to run other controllers, for example to start a projects migration.
- Site: Security: removed file uploads on the website ticket pages. The upload address was open to anyone without logging in.
- Core: Security: legacy imports could read and change any file on the server that the web server may write, for example other users' files. Over the web only uploaded files can be imported now.
- Core: Security: the JMAP API could call constructors and classes that are not API controllers, in some cases without logging in.
- Documenttemplates: Security: file names inside an uploaded template could be passed to the zip command as options.
- Core: zipping a folder left out hidden files in subfolders when PHP's ZipArchive was used.
- Calendar: Improved month print view

26-10-2026: 26.0.56
- Core: Security: CardDAV/CalDAV clients that search the user directory (like eM Client) were shown names and e-mail addresses of all users that are visible to them for any search text, and also of matching users they have no permission to see. eM Client showed these as recipient suggestions.
- Files: Fixed security issue where logged in user could read any contact name
- Core: permissionLevel filter: the admin-only guard on permissionLevelUserId / permissionLevelGroups never fires #1593
- Mollie: Fixed deadlock and possible duplicate payment when the webhook and return page run simultaneously
- Core: SSE connections of closed or hidden browser tabs are released within a few seconds instead of lingering and holding a PHP worker
- Calendar: Caldav didn't import free or busy status. Causing it always to become busy after a change.
- Calendar: prevent load error when opening link details from Ext modules

20-10-2026: 26.0.55
- Calendar: Fixed "Column entityId cannot be null" error and a "forbidden" error on the accept link in the invitation e-mail when moving a single occurrence of a recurring event with participants.
- Core: Update DE translations
- Core: Optimized SSE Push with more apcu caching
- Core: Debounce pushing more than once every 2 seconds per entity
- Core: Optimized startup request by closing session writing so they won't wait on eachother
- ActiveSync: Optimized Z-push push connection with apcu caching
- Calendar: On initial load wrong categories were displayed
- Calendar: Calendar is clearable on category edit dialog now
- Calendar: global category fix
- Calendar: Month, year and list view also merge events that appear in multiple calendars in the selection
- Calendar: Fixed "Item not found" error when importing a recurring event via an e-mail
- Projects3: Fixed several translation issues
- Calendar: Send cancellation to removed participants (resource and individual), also remove events from local calendars immediately
- Core: New "background" parameter to export in the background. This way CLI exports can still work like before.
- DAVaccounts: ownerId field because the accounts are personal and not system wide.
- Core: Sanitize uploaded file names and temp file names, safer Content-Disposition headers for downloads, nosniff on blob downloads, size limits on thumbnails
- Core: several bug fixes in Active Record export
- Core: Check if tokens are expired and if users were disabled when using them from cache.
- Core: Fix query filters with two or more possible search strings
- Core: The client IP address is read from $_SERVER['REMOTE_ADDR']. The X-Forwarded-For header is only used for the proxies in the new "trustedProxies" config option, so it can't be faked to get around login throttling and IP restrictions. When using a reverse proxy, set $config['trustedProxies'] or the real IP in your web server. See the "HTTP Proxy" page in the manual.
- Core: Registration (when "Allow registration" is enabled) only accepts username, displayName, email, password, recoveryEmail, language and timezone. Other properties, like groups, are ignored.
- Core: Controllers in a "cli" namespace, like core/cli/System, can no longer be called through the JMAP API. They are only available on the command line.
- Core: Set secure flag on remember me cookie
- Core: Remember me, refreshing a token and OpenID Connect / OAuth2 logins now also apply the rules of a password login: disabled users, IP address restrictions of groups and maintenance mode.
- Core: The client secret of OAuth2 connections is no longer sent to the browser. Leave it empty when editing a connection to keep the current secret.
- Core: Requests for a password recovery message are throttled per e-mail address and per IP address, so the lost password form can't be used to flood a mailbox.
- Dev: The debugger (Debugger/get) is only available to users who are logged in.
- Core: The OAuth2 / OpenID Connect server uses a random encryption key for each installation instead of a fixed key in the source, authorization codes can only be used once, and refresh tokens are stored, replaced every time they are used and revoked when the user is disabled or changes the password. Applications that use GroupOffice as login provider have to log in again after this update because tokens that were issued before it are no longer valid.
- Core: removed debugger output for anonymous users
- Core: The whole username must consist of the allowed characters (a-z, 0-9, -, _, ., @). Before, one allowed character was enough. This also applies to accounts that are created by OpenID Connect, LDAP or IMAP logins. Existing users are not affected until their username is changed.
- Core: clear token cache when user deletes clients
- Core: Fixed duplicate update requests when switching back to a tab that had been open for a while
- Calendar: fixed TypeError when replying via the invite link

15-10-2026: 26.0.54
- Core: update cleanup script
- Core: App passwords use same default domain logic as normal login and last used date and IP properly sync to client
- ldapauthenticator: Sync imapPassword and smtpPassword from ldap mapping
- Calendar: Categories of other users where shown in calendar
- Calendar: Make calendar / category / other selection consistent with other modules
- Support: add column defaultAddressbookId to settings table as this field was not saved
- Core: Updated DE translations. Danke, Daniel!
- Calendar: cosmetic fix in quickHTML hover text for an event
- Calendar: Improved navigating back from views to calendars with "Close views" button.
- Calendar: Loaded all event shortly
- Calendar: Don't capitalize first letter
- Calendar: category list in edit dialog was not showing all categories

12-10-2026: 26.0.53
- Calendar: Navigating was broken

12-10-2026: 26.0.52
- Core: Give users a better error message
- Calendar: Correct invalid createdBy and modifiedBy in calendar
- Calendar: optimized performance with new index
- Core: App passwords
- projects3: hide finance when no data is there
- Calendar: Category list didn't update when changing the visible calendars
- Email: New setting to enable desktop notifications for new e-mail
- Calendar: Correct resource admin and update resource admin principals on change
- Calendar: Allow resource management on resources you have manage permission for even without 'mayChangeResources'

05-10-2026: 26.0.51
- Core: Updated Italian translations. Grazie Mille, Luca P!
- Calendar: Fixed all day event creation from day or week view where end date was a day before start date.
- Caldav: When client deletes a calendar or tasklist, it's not deleted anymore but excluded from sync
- Calendar: Show time when pasting event, fix wrong end date when pasting all day event in week or day view
- Projects3: NaN bug in resource budget
- Projects3: Add first comment when creating project
- Projects3: Migrate projects2 description to first comment
- Support: set configured email account for support list as outgoing account as well.
- LDAPAuthenticator: Only try to save OTP data when it is not already available.
- Core: SSE polling interval is configurable
- oauth2: workaround MS bug where it returns 404 if http2 is used with alpn Use PHP's stream handler instead of libcurl. 
  Microsoft returns an empty 404 for some libcurl/OpenSSL builds (curl 8.14 + OpenSSL 3.5) while wget and PHP streams 
  work fine. This also avoids the old HTTP/2 + ALPN 404 bug that curl's CURLOPT_SSL_ENABLE_ALPN workaround targeted, 
  which newer Guzzle versions no longer allow in the "curl" option.
- Files / Finance: PDF preview no longer working because of pdf.js lib update
- Core: User modseq was not recorded correctly causing resyncs
- Core: GOUI DataSourceStores avoid unneeded reloads. When the change originates from the bound component, it won't reload but patches the records client side.
- Calendar: Users without 'mayChangeResources' permissions, may change resources where they have manage permissions and are admin of the group.
- Calendar: Paste at original time option

05-10-2026: 26.0.50
- Calender: fix client side error when opening calendar view
- Calendar: display 'unknown' calender name in event hover when not subscribed to said calendar
- Core: Added Login throttling to improve securitygit 
- Catalog: non-US centric money icon for cost fields
- Finance: When duplicating choose type
- Finance: Margin rounding issue
- Finance: Don't link original when duplicating
- Finance: Fixed error where status couldn't be changed
- Calendar: view jumped to zoom .8 on full hd screens
- Core / Calendar: User properties were not fetched for the alternative user when Entity::findFor() was used. This 
  caused that all users subscribed to a calendar got the default notifications of the user creating the event
- Calendar: Add categories to tooltip
- Calendar: Show calendar description when you hover it
- Calendar: Fixed printing months
- ldapauthenticator: Retry when error 1020 record has been changed is thrown by mysql during ldap sync
- WebDAV: throw exception when not having proper delete permissions
- Calendar: strip out MAILTO: in replyTo mail
- Calendar: categories can be in a recurrence override too.
- Calendar: Delete resource group fixed

28-09-2026: 26.0.49
- Oauth2Client: Don't overwrite IMAP username with the email that authenticates becasue it might be a shared mailbox
- Catalog: Allow users with manage permissions on the catalog module to alter the catalog.
- Core: escape background progress param names
- Core: Escape table name and alias in Connection::lock()
- Core: more robust path traversal check
- Otp: rate limiting on otp authentication
- Core: Fixed: getModified() discards the customFields entry it just built #1574
- Files: do not create global search for trashed files or folders
- Comments: make sure text doesn't run through status icon
- Core: apcu didn't keep values in memory on CLI. This speeds up CLI operations like LDAP sync.
- Ldapauthenticator: OTP provisioning from LDAP was broken
- Finance: Fixed "Add from catalog" causeing UI to freeze

21-09-2026: 26.0.48
- Core: Fixed link loading in link browser
- Newsletters: fix template upload
- LDAP Auth: prevent error message when certain mappings are not set
- Core: updated DE translations, thanks Jörg
- Core: display foreground and background colors in custom fieldsets details if set

14-09-2026: 26.0.47
- pdfeditor: rename Upload to upload so class finder doesn't try to load it
- Core: Fixed install error when SourceGuardian was not installed
- Tasks: Added 'Show in calendar' checkbox per task list to toggle task visibility in calendar
- Core: Fixed GOUI table column problem where the content would stretch it too wide.
- Registration: New "Export" permission to restrict exporting time
- Files / WOPI / DAV / OnlyOffice: Locks expire in 30 minutes and will be refreshed
- DAV: Handle expired lock token on unlock when file is not locked anymore
- Support / Tasks: do not display notifications tab in tasklist dialog
- History: Type error when viewing removed users in history log
- Core: unset token if CSRF fails
- Registration: Added timer button
- Email: Archive user archives e-mail account too now
- Core: Infinite principal rebuild fixed

07-09-2026: 26.0.46
- Calendar: copy/cut + paste opens event dialog instead of saving directly
- Calendar: The server handles the event->replyTo setting better. On owned calendars the calendar owner's e-mail address
  is used and on shared calendar either the participant with owner = true or the event creator's email address is used.
- History: Process has one relations to only show the differences within
- Core: GOUI table columns with large content could grow too large.
- History: Fixed user selection
- History: Added column selector for grid
- LDAP Authenticator: Fixed excessive logging when logging in

01-09-2026: 26.0.45
- Finance: New address autocomplete loaded all contacts and made the UI freeze

31-08-2026: 26.0.44
- Tasks: make subscription window resizable, sane default size.
- Address book: import embedded BASE64 encoded photo 

24-08-2026: 26.0.43
- Files: Continue saving file when saving older version fails. Fixes PDFeditor problem.
- Finance: Support for extra e-mail attachments in documents
- Projects3: When invoicing projects, a single line item will be created for time entries and a detailed specification 
  will be attached to the invoice
- ldapauthenticator: new mapping fields to retrieve imap and smtp password from LDAP
- Support: Notification settings for auto reply, agent notification and agent assigned
- Support: Status icon if a message was imported, sent or sending failed
- Support: Don't import auto submitted e-mail messages
- Core: Fix minor bugs and typos in ExtJS Repsonsive layout (Thanks Jorg)
- Finance: Handle when user is not found in status history
- Core: Window to view group members from share panel
- Core: prevent crash in ExtJs grid trait under specific circumstances
- Time registration: prevent errors when the projects3 or tasks module is not available

17-08-2026: 26.0.42
- Core: Implemented custom field type "Attachments" in GOUI.
- Calendar: Possible to add full-day event in the all-day top row of the week view
- Core: Implemented custom field type "Attachments" in GOUI. 
- Finance: Fixed switching from B2B to B2C in dialog
- Finance / Contracts / Catalog: Store price incl. and excl. and store price entered by user to solve rounding issues
- Catalog: Made it easier to show all items again after filtering on category
- Finance: Added 'paymentMeans' field to invoices for Zugferd and UBL
- Finance: Autocomplete shipping addresses from address book
- Finance: CAMT053 2019 payment import support
- Core: make UX behavior Ext.ux icons consistent with newer Ext and GOUI implementations
- Comments: Status icon for sent, received, pending and sendegit rror added. Also improves UI because mail send happens in the background
- Core: Report error when import fails on init
- Core: Remove cron output with deleted blob count
- Core: pin tcpdf to v6.11.3 as 7 breaks
- Email: Workaround Exchange Online bug.  It occasionally responds with "User is authenticated but not connected". See https://techcommunity.microsoft.com/discussions/outlookgeneral/microsoft-exchange-server-error-user-is-authenticated-but-not-connected-/3747957
- Calendar: Only load from API if ID is set. Fixes error on opening ICS file from e-mail

10-08-2026: 26.0.41
- Calendar: default DE translation for 'Event' should be 'Termin'
- Core: In Ext, show group icon in share panel, in GOUI group user list to share panel
- Email: Replace inline images contentId more than once as it could appear more than once.
- Calendar: Add transparency property to vevent export
- Calendar: Corrected created, dtstamp and last-modified dates in ics export/import
- Core: Custom fields broken for any entity whose clientName differs from its short class name (Field::tableName() throws "EntityType not found") (Issue #1534)
- Core: Tree EntityLoader crashes when a node is destroyed during async load #1536

13-07-2026: 26.0.40
- LDAPAuthenticator : fix login issue
- Tasks / Support: hide separator in tasklist grid when unnecessary
- Support: import tasklist groupings from tickets module explicitly with support role
- Updated DE translations. Danke Daniel

09-07-2026: 26.0.39
- Forms: Add recipient picker
- Comments: Context menu was not working anymore
- Finance: fixed billing migration when custom fields were changed between two migrations and fixed a failure when status no longer exists.

07-07-2026: 26.0.38
- core: garbage collection only deleted 200 items per day. If there are more changes per day it the database will grow 
  each day. Now it will run in batches of 200 till it's finished. 
- core / calendar: SSRF via webcal calendar subscription — fetchWebcalBlob() fetches user-supplied URL with no IP validation
- LDAPAuthenticator: also disable recovery email field when logged in using LDAP
- Files: make sure /tmp is only for admins
- Core: Don't use language as holiday region if not provided
- ldapauthenticator: Don't overwrite existing contact but merge new data
- savemailas: fix bug when saving to group-office

30-06-2026: 26.0.37
- Calendar: allow booking into the resource calendars directly
- Core: APCu cache only clears entries prefixed for the groupoffice instance
- Core: Create links from new items in GOUI modules was broken
- Projects2: Fixed problem where employee data could not be fetched by non-admins
- ldapauthenticator: Don't empty the contact organizations if there are none in LDAP.
- core: Don't empty contact avatarId if it's not set on it's user.
- Core: updated german thanks to Daniel from Uni Greifswald!
- Projects3: Upcoming filter included custom status
- Automation: fix foreign keys in update scripts
- projects2: sort on manager possible
- core: CTRL + A to select all in GOUI
- Core: CTRL + A in search fields sometimes selected all grid rows instead of the search text
- Serverclient: Fixed cron error
- Calendar / core: Fixed tooltips that would stick after moving an event
- Calendar: Scan email for invites, don't fail completely if one account fails
- Support / Core: stripping plain text quotes was broken
- Support: Don't import SMIME signature attachments in email messages
- Finance: Add paid stamp to template instead of css
- Bookmarks / Core: Http client only allows requests to global IP ranges
- Email: Removed email count desktop notification

22-06-2027: 26.0.36
- Core: Fixed bug where links would not be attached if creating an item from add button using a GOUI dialog
- Email: Folders are now accessible via a direct URL
- Core: Don't notify desktop with JSON bodies
- Files: Delete by path function for CLI
- Support: tasklist grouping separated for support and tasks
- Core: Style selector in HTML field
- Tasks: when projcets3 not available, do not show project column in grid

16-06-2026: 26.0.35
- Timeregistration: Added customer to export and made columns project and customer sortable
- Notes: Display issue on small (mobile) screens

15-06-2026: 26.0.34
- Support: Set customer to null when user is deleted
- Finance: Missing quotes in content-disposition filename
- Core: fixed problem where you could access controllers of not installed modules
- Files: Attempt to restore old version if moving new file somehow fails
- Timeregistration3: Added customer column to list view

08-06-2026: 26.0.33
- Core: Prefix SSE state counter key with database name so it won't conflict with multiple instances
- Kanban: Collapse sidebar
- pdfeditor: debug exceptions
- reminders: Sanitize reminder input (Fixes XSS security issue)
- onlyoffice: better error message when URL provided by ONlyOffice is different from configured
- reminders: Sanitise reminder input (Fixes XSS security issue)
- Tasks: prevent exception when sorting by project without projects3 being installed
- Comments: flickerless reload
- core: html editor clears style attributes with clear formatting too
- Kanban: smoother rendering and fixed reordering bug when dropping underneath the other cards
- Tasks / Support: make priority sortable (cherry-pick from 6.8)


01-06-2026: 26.0.32
- Core: SSE uses apcu if available to check changes every second. When an entity is modified a state counter is 
  incremented and SSE will check if the change was relevant for the user via DB queries. This keeps to amount of DB 
  queries for SSE to a minimum.
- Core: Fixed summing up values in each loops. Also strip newline straight after template tag
- Calendar: Event category selection dropdown will show category colors.
- Core: OTP field will show numeric keyboard on mobile and filter pasted codes
- Calendar: fixed incorrectly showing the event is in the past when inviting others.
- Core: disable output_buffering for SSE
- Core: Put export operations in a background process and notify when ready
- Projects3: Added expense tracking and invoicing
- Core: Optimized export performance for large datasets
- Support: Fixed sorting on customer
- Core: Title texts can be copy pasted
- Notes / Calendar / Projects3: Collapsible sidebar
- Core: In comments sort mention results and show directly when @ is pressed. Escape cancels popup properly now.
- Finance: Put invoice attachments before template attachments
- Core: Fixed AutocompleteField not submitting when emptied because it didn't know it was modified if empty.
- Files: hide portlets if user has no main access
- Tasks / Support: hide delete button if permissions do not allow deleting a task
- Tasks / Support: hide tasklist context menu items if user has no manage task lists permissions
- Core: Fixed slow browser problem when making a lot of changes to the User (by selecting task lists or note books etc.)
- Support / Supportclient: Focus editor when opening ticket

21-05-2026: 26.0.31
- Support: Migrate categories to support module
- Multi instance: Remove studio package creation as php fpm on debian is hardened and doesn't allow file creation in /usr/share/groupoffice
- Notes: Fixed overflow problem
- Core: Combobox list in GOUI misaligned
- Core: Fixed header bug in range download causing Firefox not to play mp4 files
- Core: Fixed template bug. html entity decode before evaluating expressions
- Core: Fixed template parser failing to handle some if statements with variables containing math operators
- Projects3: Added project templates
- Filesearch: Fixed results not being filtered when using it as an admin

18-05-2026: 26.0.30
- Calendar: show icons in monthview
- Calendar: removed extra hr in event context menu
- Calendar: Event locations in overview are clickable "Web" links when they start with http(s)
- Alerts: recurring events would show with the start date of the series instead of the occurrence
- Core: Upload error fix in detail panels
- Calendar: Fixed typeerror when importing ICS. Issue #1509
- Calendar: Fixed jumping calendar list when working with a read only calendar
- Comments: set comment editor in modal mode to prevent focus stealing
- Supportclient: wider default width for center panel
- Tasks: paginate tasklist grid at 50
- Billing: Fixed some orders changing to status paid when migrating
- Finance: Add shipping and invoice address to detail panel

13-05-2026: 26.0.29
- Supportclient: Fix toggle west panel 
- Supportclient: set minimum permission level for support lists to custom 'Submit as customer' level
- Supportclient: fix display of grouping in support lists
- Files: fix DE translations, clean duplicate keys, make sure that some strings are actually being translated"

12-05-2026: 26.0.28
- Core: TemplateExpressionEvaluator in wrong place leading to incorrect PDF templates
- Finance: fixed bug in status history logging

11-05-2026: 26.0.27
- Calendar: Added location in calendar views. (if any)
- Support: Separate Support categories from task categories
- Contracts: Enable exports for all users
- Notes / Projects3: Add button UI consitency with other modules
- Email: Delete attachments when there's only one
- ldapauthenticator: Handle DbException in syncing LDAP users and groups
- Core: Let GC delete ACL for folders
- Tasks: Don't set syncToDevice when subscribing to task lists
- Support: Wrong label for created by resulting in duplicate Customer column
- Support: An extra day was added to modified at
- Core: Fixed race condition in combobox loading a related entity record
- Finance: Migrate billing module statuses and status history
- Finance: New status history feature
- Savemailas: Disable saving file into Group-Office if no main access to files module 
- Finance: Added 'credit note' book type
- Email: Fixed bug where adding an email to an existing contact didn't save
- Comments: fix error in comments list with edited comments
- Core: Replace eval() with an expression evalutator. Fixes RCE - GroupOffice TemplateParser eval() via Contact/labels

04-05-2026: 26.0.26
- Maildomains: fix display of active column in aliases table #1482
- Core: increase max size of email template subject field
- Leavedays: Holidays type error fixed
- Fixed: ACL bug related to 4519e840 #1485
- Savemailas: Fixed eventwindow not opening a second time from save mail as
- Finance: Fixed drag and drop in finance between groups
- Core: Fixed infinite loop when installation is disabled
- Supportclient: Show ticket ID in title in east panel
- Support: When migrating find principal by email if not a user
- Core: SQL build error when using bind parameters in nested subqueries. (Found in address book age filter)
- Core: Updated German translation and fixed some typos.
- Multi instance: Disconnect Mysql connection when checking if instance is installed.
- Core: Fixed: Installer breaks on first load: htmlentities($_POST['username']) not null-safe in install/install.php #1496
- Core: Hints for colors in System Settings -> Appearance
- Bookmarks: Permissions were not implemented correctly. Fixes Unhandled Promise Rejection: [object Object] when trying to delete a bookmark. #1498
- Forms: export sets labels as column names for fields

20-04-2026: 26.0.25
- Calendar: Event location field allows free text input
- Core: Fixed holidays error in billing because of type and case problem in generate() function
- Calendar: update category list according to selected calendar in event window
- Email: Remove old code which had an authenticated stored XSS vulnerability
- Core: Validate user ID param when saving settings
- Calendar: Fix error when in account dialog when you don't have permissions to the calendar.
- Emailfavorites: Fix error when you don't have permissions
- Tasks: On migration subscribe to tasklists owned by the user
- Support: Don't process @mention on migration
- OTP: explicitly log username and IP upon wrong authentication
- Email: Do not show 'save to personal folder' button if no access to files module
- Forms: increase maximum size of field length

14-04-2026: 26.0.24
- Support: Mail sending was broken if SMIME was not configured
- Notes: Fixed note dialog on mobiles
- ActiveSync: Missing MSTZ function

13-04-2026: 26.0.23
- Support: Threading issue when someone sent more than one email within the import interval (5 mins).
- Files: Better validator for folder names for Windows compatibility (cherry-pick from 6.8)
- Updated Japanase translations. Arigato HIRA Shuichi
- Updated Czech translations. Thanks to Mareg
- Calendar: Only process invitations for enabled users and don't fail if one user fails
- Core: Cleanup some old entities
- Files: Move to trash could accidentally remove selected tree folder instead of selection in the thumbnail view
- Forms: set maximum length validation for label and hint fields

09-04-2026: 26.0.22
- Update GOUI version

09-04-2026: 26.0.21
- Calendar: State mismatch for this and future will cancel the creation
- Comments / Core: Fixed some upgrade issues where table collation was incorrect
- Savemailas: Fixed save as note
- Tasks / Support: Set default task list when creating a new task/ticket from other modules
- Notes: Open note when creating a new note
- Workflow: make permissions depend on mayManage
- Core: log error in apache log when token invalid
- Files: fix 'Move to trash' in tree context menu
- Billing: Fixed type error in billing when duplicating orders


02-04-2026: 26.0.20
- imapauth: Fixed login problem for new users

31-03-2026: 26.0.19
- Core: Fixed login problem with history and permission check on acl ownerr
- Files: Trashed folders do no longer show in the tree

30-03-2026: 26.0.18
- Files: Fix ACL error when moving folder with subfolders as a normal user
- Studio: fix bug in generating ActItemEntityCombo 
- MS Teams: Fix for MS bug when curl uses http2 and ALPN
- Savemailas: Tasks in email list function always queried all linked e-mails
- Core: Reset entity store when opening account settings to avoid lots of changes requests
- Core: Set 'to' if you are an admin in core/Notify/mail controller
 
 
24-03-2026: 26.0.17
- Addressbook: Fixed SQL Injection vulnerability in contact filters
- Core: Fixed: Typed property SmtpAccount::$id must not be accessed before initialization #1462

20-03-2026: 26.0.16
- Files: fix file browser button for older modules
- Core: Convert dates to user timezone in spreadsheet export

16-03-2026: 26.0.15
- Oauth2client: Workaround MS bug where it returns 404 if http2 is used with alpn. This happened on Debian Trixie.

13-03-2026: 26.0.14
- Core: Added LT translations.
- Files: fix error when cleaning out the trash and a file or folder does not exist anymore in the database.
- Core / CalDAV: Compare dates with date time format for database. This fixes an issue with CalDAV where the datetime object is different in timezone but this has no effect in the database. Therefore the event wrongfully thought the start time was changed and the participant status was reset.
- CalDAV: etag was always immediately changed for new events leading to a resync after a first accept
- Core: Fixed bug where SSE and z-push would constantly clear the cached database scheme
- Files: Fixed issue where a sub folder could appear twice in the shares tree

09-03-2026: 26.0.13
- Core: Tooltip was not removed if the target's parent was removed
- Core: Replaced unsafe MaestroError/php-heic-to-jpg lib with imagick PHP extension to support HEIF image files.
- Core: PHP 8.5 compatibility issues
- Address book: Fixed contact sort order when showing names as  "lastname, firstname". Fixes #1219
- Core: Also treat / and \ as white space in searching. Fixes Search in note title, is not contains string #1340
- Core / Sync: fix database exception when saving new user
- Projects3: Webdav support for projects3

06-03-2026: 26.0.12
- LDAP: Fixed LDAP authentication not work #1444
- Core: Fixed encoding issue after moving grid columns
- Calendar: Fixed issue: No email when a participant confirm or decline #1437
- Core: Fixed Authorization bypass: IDOR in SmtpAccount/test, Calendar downloadIcs, DavAccount/sync + missing admin checks #1447
- Core: Fixed Authenticated Remote Code Execution via PHP Insecure Deserialization in `AbstractSettingsCollection`
- Core: Fixed Self XSS in GroupOffice Installer License Page (install/license.php)

02-03-2026: 26.0.11
- Comments: Fixed comment routing from search
- Support: Search in comments too

28-02-2026: 26.0.10
- Tasks: Fixed subscribe to task lists
- Comments: Images didn't load in edit dialog
- Comments: Fixed markup for lists
- History: Fixed invalid formatting of changed details
- Core: Fixed xss vulnerability in external function handling
- Core: Fixed xss in installer

24-02-2026: 26.0.9
- Core: Fixed RCE vulnerability.

24-02-2026: 26.0.8
- Core: Allow archiving if you have "mayChangeUsers" permission
- Support: fixed "Save e-mail as ticket" function
- pdfeditor: Fixed GO 26.0.7 internal PDF-editor refuses saving #1428. It assumed GO is installed in the root.
- Core: Fixed comments not reloading when edited
- wopi: add clipboard-read and clipboard-write permissions
- Contracts: remove redundant customer field
- ActiveSync: Fixed: Issues with Z-push and v16.0 instanceid handling. Fixes Error in Z-Push/src/lib/request/sync.php at line 559: Class "GSync" not found #1426
- Calendar: Fixed display issue of read only events in the calendar
- Core: Fixed SQL injection vulnerability in deprecated code that's removed now

18-02-2026: 26.0.7
- Core: Check if export is not empty.
- LDAPAuthenticator enable and optionally enforce TOTP workflow (cherry-pick from 6.8)
- Support: Implemented quote collapsing in support
- Assistant: When file is locked warn about it and download it read only.
- Calendar: Added start page widget
- Core: A bookmark with "Behave as module" could mess up sort order
- Oauth: Correct wrong username in email account
- 
09-02-2026: 26.0.6
- jitsimeet: Add sub to jwt
- davclient: Add option to disable SSL validation
- MS Teams: meeting gets decription with meeting id, passcode and meeting options link. Teams event is also set with subject and meeting time
- Finance: Migrate from billing didn't copy frontpage text to greeting and sometimes address was missing
- Finance: New book option to make items read only after they have been sent
- Core: Fixed inserting links with Safari in email composer

02-02-2026: 26.0.5
- Core: fixed Security vulnerability Remote Code Execution (RCE)
- Core: Only allow http(s) protocols in httpclient for security reasons. Fixes SSRF and File Read in WOPI service discovery.
- Core: Remove debug and info from client with ctrl+f7 for security reasons
- Core: removed old code and restricted User access to admins or users with "mayChangeUser" permissions
- Files: Remove url in link in FilePanel.js to avoid confusion with other links
- Finance: FinanceStatus::$color can be null
- Email: Fixed  RCE - Command Injection via TNEF Attachment Handler

 29-01-2026: 26.0.4
- calendar: Fixed create link field in event dialog
- Core: Cron jobs no output buffering and debug memory
- Core: New config options for mail debugging (mailerDebugHost and mailerDebugPort)
- Core: Exit with error immediately when config file can't be loaded. It hung endlessly on require.
- Core: New config options for mail debugging (mailerDebugHost and mailerDebugPort)
- Calendar: Fixed calendar load problem if a relation with id="0" was fetched. In this case modifiedBy was '0' after]
  migrating an ancient 4.0 version.
- Wopi: Removed references to business package. Fixes 26.0.3 module store complains about missing module files #1409
- Business: cascade managers when user is deleted
- Calendar: Add participant on blur
- Core: updated Italian translation. Thanks Alexander!
- Kanban: was missing
- PDF Editor: New module for annotating PDF files
- Email favorites: New module to bookmark email folders
- Core: Only lock set operations for the same entity as it blocked serverclient requests to the same group-office instance.
- Email: Fixed dropzone flickering when dropping files

20-01-2026: 26.0.3
- wopi: Was still not available without a license

19-01-2026: 26.0.2
Initial release: https://www.group-office.com/blog/2026/01/groupoffice-26.0-released
