# neo: conversion audit 6.8 → 26 → neo, module by module

Started 2026-12-12. Checks every core module with `views/neo`, in alphabetical order, so the audit can stop and go
on at any module. `docs/neo-parity.md` (2026-11-19) compared 26 with neo only. This audit adds the 6.8 classic client
and checks that each row of a module's `views/neo/PORTING.md` actually holds.

## Method, per module

1. **File map (script).** `python3 scripts/neo-conversion-check.py [module ...]` lists the 6.8 and 26 view files
   (`views/extjs3`, `views/goui/script`, the legacy client in `www/modules/<name>`) that the module's `PORTING.md`
   does not name. It also lists the neo files `PORTING.md` names that do not exist. Exit 0 = clean. Env `GO68` points
   at the 6.8 checkout (default `~/Projects/groupoffice68`). The summary line also counts "elsewhere": neo files named
   without a path that only another module or core folder has. They do not fail the check (prose often names
   another module's file), but a missing file of the module itself looks the same: list them with the module name.
   Since 2026-12-14 the check goes below the file: it lists the classes a file defines besides its own
   (`Ext.extend`, `Ext.define`, `class`) that `PORTING.md` does not name, and the map rows whose neo cell says neither
   what replaced the component nor why there is none (a `.mjs` file, a class or file in backticks, or not needed /
   not ported / none / gap / core / replaced; the reason may stand in a later column). Bundled libraries (a folder
   with a `LICENSE`, `*.umd.js`, `*.min.js`) are skipped; a map row naming a folder in a classic column
   (`lib/leaflet/`) maps every file below it. `--pkg sf` / `--pkg amd` checks the neo branch checkouts of sf and amd (env `NEO_SF`,
   `NEO_AMD`, default `~/Projects/groupoffice26-neo-sf`, `-amd`) against `$GO68/www/go/modules/<pkg>`.
2. **Content (read both sides).** Per `PORTING.md` row, compare the source and the neo component. Look at menu items,
   toolbar buttons, columns, dialog fields, context menus, keys, permission checks and disabled states, and
   validation. Also list what 6.8 had and 26 dropped: neo follows 26 unless `PORTING.md` decides otherwise, but every
   dropped feature needs a line there ("not needed" or "gap"). Skip what `neo-parity.md` already records.
3. **Record.** Findings go below, under the module, and the module's status in the table. Fixes, map corrections
   (`PORTING.md`, README) included, go on the board as one card per module; a finding marked "decide" needs the
   owner's answer first.
4. **Behaviour coverage (pilot: notes, 2026-12-17).** List every behaviour of 26 and 6.8 (handlers, JMAP calls,
   routes, rights, permission checks), give each its neo file:line and the e2e test that asserts it, and count
   ✓ / ◐ / ✗. The share of ✓ rows is the "surely ported" figure. Template: `go/modules/community/notes/views/neo/FEATURES.md`.
   Start from the draft: `node ~/.claude/scripts/neo-structure-extract.mjs --checklist community/tasks > draft.md`
   (or `--all -o drafts.md`). It lists routes, rights and permission checks, JMAP calls (as `Entity/set|get|query`,
   `Entity/*` for a store or dialog) and handlers (clicks by label, other listeners by the method they call) of 6.8, 26
   and neo with file:line, paired by key, and the `t()` texts of 6.8/26 that neo lacks. An empty neo cell (`✗?`) only
   means no neo code with the same key; `≈` pairs leftover listeners by event name alone, often wrongly. Line numbers
   in TypeScript files the script had to transpile are approximate (listed under "Parser warnings"). Merge the rows
   into behaviours by hand, and fill the e2e column by hand: ✓ only when the test drives the control and asserts the
   result (13 of 21 first-pass ✓ in notes were method calls). For notes the draft found 1 route, 5 rights, 7 JMAP
   calls and 46 handlers of 6.8/26; neo has code with the same key for 1, 5, 7 and 9 of them, 9 more handlers pair
   by event only.

Kinds: **6.8-dropped** (26 removed it), **neo-missing**, **neo-differs**, **map-wrong** (`PORTING.md` or the
module's README does not match the code). Refs: `G` = `views/goui/script/`, `E` = `views/extjs3/` (26),
`N` = `views/neo/`, `L` = 6.8 legacy `www/modules/<name>/`; file:line as of 2026-12-12.

## Status

The file map (step 1) is clean for all 35 modules since 2026-12-12. Status is for the content check (step 2).
The class and row checks (2026-12-14) found 7 unnamed classes in addressbook, calendar, files and tasks (mapped the same day;
files `FileContextMenu` is a gap); sf has
findings in 13 of 62 modules, amd in 15 of 40 (board cards "neo: PORTING.md class/row check" per repository).

| Module | Content check | Findings |
|---|---|---|
| addressbook | done 2026-12-12, fixed 2026-12-13 | 1 bug, 8 missing, README stale; open: tree paging (question), select people narrowing (gap) |
| apikeys | done 2026-12-12 | 1 cosmetic; fixed 2026-12-13 |
| bookmarks | done 2026-12-12 | 1 differs, 1 map-wrong; fixed 2026-12-13 |
| calendar | done 2026-12-12 | 10+ bugs, 11 undocumented 6.8 drops; fixed 2026-12-14 except #15 and #17 (decide) |
| comments | done 2026-12-12 | 3 undocumented 6.8 drops (decide), 6 cosmetic; row 2 fixed 2026-12-13 (count badge rejected) |
| customcss | done 2026-12-12 | OK |
| davclient | done 2026-12-12 | 3 cosmetic; fixed 2026-12-13 |
| dev | done 2026-12-12 | OK |
| dokuwiki | done 2026-12-12 | OK (title on first load verified 2026-12-13) |
| email | done 2026-12-12, fixed 2026-12-14 | 6 bugs (one security relevant), 8 missing, 2 map-wrong: all fixed |
| emailfavorites | next | |
| files, history, imapauthenticator, jitsimeet, ldapauthenticator, maildomains, multi_instance, notes, oauth2client, oidc, otp, pdfeditor, pwned, reminders, serverclient, sieve, site, smime, summary, sync, syncfusion, tasks, wopi, zpushadmin | open | |

Fixed while auditing (2026-12-12): calendar `PORTING.md` lacked `SystemSettings.ts` (birthday calendar setting, upstream
3784bc1582, never ported: ported in 479f904e4a) and 6.8 `EventTpl.js`; files `PORTING.md` named `view/acl.mjs`, which
moved to core `permissions/legacyAcl.mjs`.

## addressbook

| # | Kind | What | Refs | Severity |
|---|---|---|---|---|
| 1 | neo-differs | Enter on a typed organization name searches write-level address books only; an organization in a read-only book is not found, a duplicate is created | E ContactCombo.js:130-135; N view/ContactDialog.mjs:182, 216-231 | bug |
| 2 | neo-missing | `buyerReference` (26: Business tab, detail Company card) missing in dialog, detail and grid properties | E ContactDialog.js:116-121, ContactDetail.js:245, 256; N view/ContactDialog.mjs:59-64, view/ContactDetail.mjs:341-348, view/ContactGrid.mjs:15-19 | missing |
| 3 | neo-missing | Delete with a group selected: 26 asks "Remove from group / Delete", neo deletes | E ContactGrid.js:476-525; N view/Main.mjs:315, 1299-1310 | missing |
| 4 | neo-missing | Profile card: no name field and no Contact custom fields | E SettingsProfilePanel.js:21-25, 86, 98; N view/ProfilePanel.mjs:22-30 | missing |
| 5 | neo-missing | Birthdays portlet lists organizations (no `isOrganization: false`) | E BirthdaysPortlet.js:27; N view/BirthdaysPortlet.mjs:44 | bug (minor) |
| 6 | map-wrong | `SelectDialogPanel.js` row says "not needed", but narrowing recipients by address book, group or saved filter was dropped | E SelectDialogPanel.js:112-203, 280-299; `www/views/neo/src/view/RecipientPicker.mjs`:123-133 | missing |
| 7 | neo-missing | Deleted or unreadable default address book: no `valuenotfound` handling | E ContactDialog.js:298-309; N form/AddressBookCombo.mjs | minor |
| 8 | neo-missing | Detail dates do not open the calendar; notes have no links or read-more | E ContactDetail.js:185-201, 262-269; N view/ContactDetail.mjs:335, 371-375 | minor |
| 9 | neo-differs | Import and Export disabled below create permission on the fallback book when no book is selected (26 does the same for a selected book only) | E MainPanel.js:714; N view/Main.mjs:972-986 | verify |
| 10 | neo-differs | Merge with fewer than 2 selected does nothing (26 alerts); portlet avatar initials only; tree without paging; index/avatar columns not hideable; auto-link address books without a pick list | see the module | cosmetic |
| 11 | map-wrong | `N/README.md` is stale in five places: drag and drop, import CSV/XLSX, export columns, organization list, "not ported" list (all exist now) | N README.md:22-41 | doc |

Fixes (2026-12-13), checked in the browser as admin and neotest, light and dark:

1. Fixed: the Enter lookup searches organizations at read level, as the ExtJS OrganizationCombo.
2. Fixed: buyer reference (with the ExtJS hint, max 100) in the Business tab, the detail Company card and the
   contact properties. 26 has no grid column for it, so neither has neo.
3. Fixed: with a group selected Delete asks "Remove from group" / "Delete" / "Cancel"; Delete destroys without a
   second question (`destroyEntities()` option `confirm: false`); Enter removes from the group (ExtJS `ok`).
4. Fixed: the profile card has the name with its parts (`fields.mjs` `nameParts()`, shared with ContactDialog) and the
   Contact custom field sets (`FormFieldSet` `namePrefix: 'profile.'`): read-only sets are skipped, as ExtJS
   `getCustomFieldSets()`, and the set filters follow the profile contact; field conditions are not applied.
   A fieldset without legend now leaves room for its first field's label (core `Fieldset.scss`).
5. Fixed: the portlet filters `isOrganization: false`.
6. Map fixed: `PORTING.md` records the RecipientPicker gap (no narrowing by address book, group or saved filter);
   the gap itself is not ported.
7. Fixed: core `GO.form.ComboBox` fires `valueNotFound` (ExtJS `valuenotfound`); ContactDialog says the default
   address book wasn't found, clears the field and saves the next picked book as default. A deleted book cannot
   occur (the foreign key sets the setting to null); an unreadable one can.
8. Notes fixed: links clickable (`textToHtml()`) and cut off with "More" (`GO.detail.ReadMore`). Rejected: "dates
   open the calendar". 26 `ContactDetail.js` calls `go.util.showDate()`, which only logs "No date handler"
   (`go/core/views/extjs3/util.js`), and no 26 module overrides it: a click on a date does nothing in 26 either.
9. Verified and fixed: with no address book selected neo disabled Import and Export when the default book was
   read-only (neotest, default "Users"); 26 MainPanel only checks a selected book. Now the same.
10. Portlet avatar shows the photo; the index and avatar columns are hideable ("Index character", "Icon", core
    GridPanel column `menuText` as ExtJS `orgHeader`); auto-link address books get a pick list
    (`form/AddressBookChips.mjs`). Rejected: "merge with fewer than 2 selected does nothing": the multi-select
    toolbar with Merge shows only from 2 selected rows, in 26 (`GridTrait.js` `selections.length > 1`) and in neo
    (`MultiSelectToolbar` `minSelected: 2`), so the alert can't be reached in either. Open, a question for the owner:
    tree paging (26 loads 20 books per page with "more", neo all at once; paging would also make checked books on
    later pages drop out on a reload).
11. Fixed: README "Differences to ExtJS" rewritten to match the code.

## apikeys

| 1 | neo-differs | Key list columns not sortable | G KeyGrid.ts:40, 54; N view/SystemSettingsPanel.mjs:22-26 | cosmetic |
|---|---|---|---|---|

Fixed 2026-12-13: Name and Created at sort (GOUI: ID, Name, Created at; ID is a hidden column there and not in neo).

## bookmarks

| # | Kind | What | Refs | Severity |
|---|---|---|---|---|
| 1 | neo-differs | Rename of a category needs manage in neo; GOUI allows above write. Delete needing manage is right (AclOwnerEntity) | G ManageCategoriesWindow.ts:80; N view/CategoriesDialog.mjs:128, 138 | cosmetic |
| 2 | map-wrong | `BookmarkContextMenu` row: the menu is built in GO.community.bookmarks.view.Main, BookmarksView only fires `contextMenu` | N view/Main.mjs:232-252, view/BookmarksView.mjs:152-156 | doc |

Fixed 2026-12-13: 1 a category opens above write (its share panel stays read-only below manage), and the
"Administrate categories" button shows for that level too, else such a user could not reach it; 2 `PORTING.md` row.

## calendar

Bugs, read from the code; #1 re-checked against `model/Category.php` (the default `inCalendars: 'visibleOnly'`
LEFT JOINs `calendar_calendar_user` and requires `isVisible`, so categories without a calendar never return).

| # | Kind | What | Refs | Severity |
|---|---|---|---|---|
| 1 | neo-differs | Categories are queried without a filter: global and personal categories are missing from the sidebar and the event dialog | G Main.ts:404, EventWindow.ts:224-230; N data.mjs:163 | bug — fixed: 021cfc6978 |
| 2 | neo-missing | A new event in a resource calendar does not book the resource (`Calendar:<id>` participant) | G EventWindow.ts:246-256; N view/EventDialog.mjs:422-438 | bug — fixed: 2c6f425adc |
| 3 | neo-differs | Hiding the selected calendar keeps it as target for new events, paste, drag-create | G CalendarList.ts:213, 224-230; N view/Main.mjs:505-507, 572-601 | bug — fixed: 177c887cdd |
| 4 | neo-missing | Subscribe dialog and participant search miss free/busy-only calendars and resources (`permissionLevel: 5`) | G SubscribeWindow.ts:33-37, ParticipantField.ts:153-158; N view/SubscribeDialog.mjs:68-73, view/field/ParticipantField.mjs:239-245 | bug — fixed: 870a1ef733 |
| 5 | neo-differs | "Global category" keeps its calendarId | G CategoryWindow.ts:19-22, 62-63; N view/CategoryDialog.mjs:44-56, 72-78 | bug — fixed: f702fc9a37 |
| 6 | neo-differs | Category Edit/Delete ignore the category's `myRights.mayAdmin` | G CategoryList.ts:60-67; N view/Main.mjs:563, 729-735 | bug — fixed: 7241205797 |
| 7 | neo-differs | Print "Workweek" without the `printWeekInGrid` preference, from a days-N / split-N view, prints N days from the view start | G Main.ts:302, 516-518; N view/Main.mjs:751, 809 | bug — fixed: e449fbb7fa |
| 8 | neo-missing | Participant typed without Enter is dropped on Save | G ParticipantField.ts:133-140; N view/field/SuggestField.mjs:195-198 | bug — fixed: e3642956e9 |
| 9 | neo-missing | No `isBusyOnly`: a free/busy-only event opens its detail on double-click and gets an empty tooltip, title "(Nameless)" instead of "(Busy)". Menu and reminder are guarded by `readOnly`; such calendars only reach the views once #4 loads them | G CalendarItem.ts:543-552, CalendarView.ts:304, 319, 341, 347; N view/CalendarView.mjs:105, 224, 343-352, CalendarItem.mjs:162 | bug — fixed: 18b1ae16c1 |
| 10 | neo-missing | Event from an .ics attachment cannot be added to a calendar | G EventDetail.ts:337-354; N itip.mjs:54, view/EventDetail.mjs:162-168, 235 | missing — fixed: 548a4d9c3f |
| 11 | neo-differs | Likely, not run: resource group combo empty for an unsubscribed resource; first drag in a split-view row uses the previous calendar; a changed occurrence shows series privacy/alerts/categories | G ResourceWindow.ts:19-26, SplitView.ts:20-28, EventWindow.ts:497-505; N view/ResourceDialog.mjs:43, view/SplitView.mjs:34-39, view/EventDialog.mjs:284-288 | bug (verify) — fixed: e36f7d37d5, 3c5d39cc61, b310eba9fe (all three reproduced; privacy is no override property, see PORTING.md) |
| 12 | neo-missing | Duplicate events over several calendars not merged with stripes in month/year/list/all-day row | G CalendarView.ts:356-381, 417-449; N view/CalendarView.mjs:138, view/WeekView.mjs:129 | missing — fixed: a11521ab53 |
| 13 | neo-differs | Resources menu only with `mayChangeResources`; resources dialog without MANAGE filter, search, Delete key, per-item rights | G Main.ts:308-313, ResourcesWindow.ts:46-231; N view/Main.mjs:757, view/ResourcesDialog.mjs:63-142 | missing — fixed: c5ea7a713a (the group filter has no effect on the server, see PORTING.md) |
| 14 | neo-missing | CalendarDialog: no `useCreatorAlerts`; Edit hidden for DAV calendars and administered resources; unsubscribed calendar's general tab editable | G CalendarWindow.ts:32-33, 71, 94-103, CalendarList.ts:242-244; N view/CalendarDialog.mjs:34-139, view/Main.mjs:691-693 | missing — fixed: b11291aa15, bc5af8d57e |
| 15 | neo-differs | ViewDialog "Display as" saves `weeks-14`/`weeks-21`, GOUI `weeks-2`/`weeks-3`: the other client's editor shows an empty select, and neo renders GOUI's values as one week. Not in Decisions | G ViewWindow.ts:59-60; N view/ViewDialog.mjs:41-42 | decide |
| 16 | neo-differs | Cosmetic: "in the past" warning uses the saved end; bulk select in CalendarIdsField; PublishField copy button; Subscribe list cut at 200; preferences offer unsubscribed own calendars; import target fixed; RSVP bar hidden for the organizer; no repeat icon; tooltip without categories/creator, plain-text locations; availability dialog; participant list stops at 20; year view 5 dots | see the module | cosmetic — fixed: de11d79319, 16f0dcb0cb, 9188f7ad7c, 6f891dd850, fcd42abbe5, 723bfb3437, 4d77cc65d7, de7f2be43c, 0baa374063, 5f4403b39c, 6f29156711; creator in the tooltip and 20 participants are GOUI too (PORTING.md) |
| 17 | 6.8-dropped | Not in `PORTING.md`: conflict check, event files folder (26: attachments), time registration import, "Delete all items" / "Remove duplicates", tasklists per calendar (26: one global provider), view merge / groups / URL, resource group admins, default event colour, participant "Create permission", calendar list search | L EventDialog.js:125-133, 548-549, ContextMenu.js:76-84, CalendarDialog.js:72-195, ViewDialog.js:75-112, GroupDialog.js:163-171, Settings.js:119-140, ParticipantsPanel.js:172, Calendar.js:251 | decide |

## comments

| # | Kind | What | Refs | Severity |
|---|---|---|---|---|
| 1 | 6.8-dropped | Not in `PORTING.md`: confirm before an unsaved comment is discarded, Ctrl+Enter submits, "Scroll to top" (26 GOUI dropped all three) | 6.8 E CommentsDetailPanel.js:46-90, Composer.js:52, CommentForm.js:30; `www/views/neo/src/detail/CommentsPanel.mjs`:88-125 | decide |
| 2 | neo-missing | GOUI list: author/edited tooltip, avatar picture + click to contact, day separators, count badge, own comments styled apart, mail status icon | G CommentList.ts:101-376, CommentsPanel.ts:70-116; core `detail/CommentsPanel.mjs`:140-176 | cosmetic |

Row 2 fixed 2026-12-13 in core `detail/CommentsPanel.mjs`, except the count badge: rejected, GOUI CommentsPanel.ts:70-76
creates it `hidden: true` and nothing shows it, so 26 shows no count. Row 1 waits for the owner.

## davclient

| # | Kind | What | Refs | Severity |
|---|---|---|---|---|
| 1 | neo-differs | "Remove from sync" saves at once (GOUI on Save); not in `PORTING.md` | G AccountWindow.ts:70-72; N view/AccountDialog.mjs:166-176 | cosmetic |
| 2 | neo-missing | No busy state during a sync (repeat clicks start parallel syncs); no Delete key in the accounts list | G SystemSettings.ts:39-51, 79-82, AccountWindow.ts:54, 66; N view/AccountsPanel.mjs:47-66, view/AccountDialog.mjs:151-160 | cosmetic |

Fixed 2026-12-13: 1 "Remove from sync" waits for Save; 2 a sync masks the panel or dialog and a second one is
ignored, Delete on the selected account row deletes it (core `ActionTable` / `EntityListPanel` `deleteKey`).

## dokuwiki

OK. Verified 2026-12-13: the title set in `client.on('login')` (`N/Index.mjs`:23-34) shows on the first load. The
module listens before Viewport (module entry points load before the session is restored), and its query is answered
before MainView builds the tabs. Checked with a stand-in module doing the same in the browser (4 of 4 loads as
neotest): dokuwiki itself is not installed in `groupoffice_neo`. No change.

## email

| # | Kind | What | Refs | Severity | Status |
|---|---|---|---|---|---|
| 1 | neo-missing | Spoofed senders not flagged: 26 marks the From cell red (`danger`) when the display name is another e-mail address than the real sender; neo only has the real address in the hover title | 26 MessagesGrid.js:583-598; N view/MessagesGrid.mjs:32-37 | bug (security) | fixed 2026-12-14 |
| 2 | neo-missing | Delete key does nothing in the message list | `www/go/core/views/extjs3/grid/GridTrait.js`:307-330; N view/Main.mjs:276-346 | bug | fixed 2026-12-14 |
| 3 | neo-missing | "Copy email to..." missing: copy only by modifier-drag, also for read-only folders where 26 shows exactly this menu; `openCopyMailToDialog` has no caller | 26 MessageContextMenu.js:135, EmailClient.js:216; N view/Main.mjs:1295-1349, view/account/accountActions.mjs:140 | missing | fixed 2026-12-14 |
| 4 | neo-missing | Draft reopened: links of its autolink tags not added | 26 EmailComposer.js:1105-1116; N view/composer/ComposerWindow.mjs:312 | bug | fixed 2026-12-14 |
| 5 | neo-missing | S/MIME password lost from the session (4011): raw error, no ask again (`sendfailure` hook) | 26 EmailComposer.js:639-640, 1359-1366, smime/PluginEmailComposer.js:72-89; N view/composer/ComposerWindow.mjs:890-897 | bug | fixed 2026-12-14 |
| 6 | neo-differs | Labels offered in folders without `permittedFlags` | 26 EmailClient.js:606; N view/Main.mjs:1312-1338 | bug (minor) | fixed 2026-12-14 |
| 7 | neo-missing | Label filter in the list settings menu (new in 26) | 26 MessagesGrid.js:271-286, 489-572 | missing | fixed 2026-12-14 |
| 8 | neo-missing | Composer: attach from personal folder / from an item | 26 `views/Extjs3/javascript/base/email/EmailEditorPanel.js`:507, 512; core `src/form/AttachmentsField.mjs` | missing | fixed 2026-12-14 |
| 9 | neo-missing | "Delete all" of search results | 26 MessagesGrid.js:363-375 | missing | fixed 2026-12-14 |
| 10 | neo-missing | Account dialog: sieve port and TLS | 26 AccountDialog.js:22-41; N view/account/AccountDialog.mjs:321-324 | missing | fixed 2026-12-14 |
| 11 | neo-missing | "Add senders to To/CC/BCC"; forward several messages as attachment | 26 MessageContextMenu.js:6-22, 156-178, 214, EmailClient.js:950-984; N view/message/MessagePanel.mjs:817-830 | missing | fixed 2026-12-14 |
| 12 | neo-missing | Attachment "Open with" and the inline image menu (copy, download, save) | 26 AttachmentContextMenu.js:39, 80, MessagePanel.js:439-544; N view/message/attachments.mjs:128-139 | missing | fixed 2026-12-14 |
| 13 | neo-differs | Multi-select toolbar buttons never disabled; account delete guard differs (server not checked); pending draft links look real; `\Deleted` messages not styled | N view/Main.mjs:201-235, view/account/AccountsDialog.mjs:97, view/message/messageHtml.mjs:188-200, data/MessageStore.mjs:121 | cosmetic | fixed 2026-12-14 |
| 14 | map-wrong | `CopyMailToDialog.js` row: the picker only moves; `MessageContextMenu.js` row reads as complete but lacks #3 and #11 | N PORTING.md | doc | fixed 2026-12-14 |

Not compared field by field: portlet, template dialogs, folder dialogs, IMAP ACL dialogs, MoveOldMailDialog,
alias/filter/label dialogs, system settings.
