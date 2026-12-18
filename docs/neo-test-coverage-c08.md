# neo coverage C08: core detail, links, comments, preview: behaviour checklist

Card `20261217-135334-neo-coverage-c08-core-detail-links-comme` (plan: `docs/neo-test-coverage.md`). Scope
`www/views/neo/src/{detail,links,comments,preview}` (37 files). Rows: the HERE / REPLACED / FIXED members of the
scope's classes in `docs/neo-core-member-diff.md`, then the behaviours behind the functions no test ran (unit report
plus a scoped e2e run of the link, detail, comments, history, notes, addressbook, tasks, email and files specs on
2026-12-17). Unit tests are in `www/views/neo/tests/`, core specs in `www/views/neo/e2e/`, module specs in
`www/go/modules/community/<module>/views/neo/e2e/` and `www/modules/<module>/views/neo/e2e/`. **New** marks a test
this card added.

## Member diff rows

| Behaviour | Test that asserts it |
|---|---|
| Add link button: menu "Existing item", E-mail files, module link windows, the detail's `addMenuItems` (detail/AddButton.js; the icon and the plain "E-mail" item: no test yet) | `tests/detailExtras.test.mjs` (addMenuItems), notes "Add link → Note" (`notesEntryPoints.spec.mjs`), "E-mail files" (`notesEmailFiles.spec.mjs`), **new** "Add link → Existing item …" (`e2e/detailLinks.spec.mjs`) |
| Add link button disabled below write permission | card 20261217-110825: `tests/links.test.mjs`, `e2e/addLinkButtonPermission.spec.mjs` |
| Link/set create, "already linked" ignored, other refusals shown | created links: `tests/links.test.mjs` (createLinks), **new** `e2e/detailLinks.spec.mjs`; "already linked" and a refusal: no test yet (the unit test fakes only successful answers) |
| CreateModifyPanel: collapsible card, Principal lookup, created / modified cells | `tests/detailExtras.test.mjs` (GO.detail.CreateModifyPanel, Card collapsed default) |
| Detail record / requested id / entityName, empty state `load(null)` | `tests/detailPanel.test.mjs` |
| Reload on own and related entity changes (`watch`, relations) | `tests/detailPanel.test.mjs`, notes "a note changed elsewhere" (`notes.spec.mjs`) |
| `fetchRecord()` (Entity/get), errors through notifyError, "Not found" for a deep link | `tests/detailPanel.test.mjs` |
| An entity deleted elsewhere empties the detail and trims the route | card 20261217-111937: `notes.spec.mjs` |
| Cards config: customFields (incl. relation grids), links, comments, files, history → createModify without the history module | `tests/detailExtras.test.mjs`, `tests/moduleCards.test.mjs`, `tests/customFieldDetailColumns.test.mjs` |
| External links open in a new tab, active item for AI, ⋮ Print | `tests/coreComponents2.test.mjs` (sanitized link with `target="_blank"`), `tests/detailPanel.test.mjs` (activeItem), `tests/activeItem.test.mjs`, notes "⋮ Print, ⋮ Delete" (`notesDetailDialog.spec.mjs`) |
| PropertyList: label / value lines, trusted HTML, hidden without lines | `tests/coreComponents.test.mjs` (PropertyList) |
| ReadMore: long text cut off, "More" shows the rest, new text collapses again | **new** `e2e/detailReadMore.spec.mjs` (contact notes) |
| ScrollToTopButton: shows below 30px of its scroller | `tests/detailExtras.test.mjs` (no module sets `scrollToTop: true`; only the dev demo uses it, so no e2e) |
| CreateLinkButton: pending links of a new item, created after the first save, the count on the button | notes "links of a new note" (`notesDetailDialog.spec.mjs`), `formGouiDetails.spec.mjs` |
| CreateLinkWindow: type list (supportsFiles), none checked searches all, minChars 3 / Enter, sort, Add returns the picks, ArrowDown into the results | `tests/links.test.mjs`, `tests/gouiShellDetails.test.mjs`, `e2e/gouiShellDetails.spec.mjs` (keyboard), `email.spec.mjs` ("Add from item"), **new** "Add link → Existing item: type filter, sort, a click picks a row, the description goes with the new link" (`e2e/detailLinks.spec.mjs`) |
| "Has links to..." filter types (EntityCombo) | `tests/links.test.mjs`, `tests/linkGridCard.test.mjs` |
| EntityGrid: check list of types without header | `tests/links.test.mjs`; **new** `e2e/detailLinks.spec.mjs` (a type click narrows the search) |
| LinkBrowser: preview pane, list grouped by type, ⋮ Open / Edit link / Unlink in the menu (Unlink's question is asserted on the Links card, `linkCards.spec.mjs`, not in the browser) | `tests/links.test.mjs`, `e2e/linkBrowserPreview.spec.mjs`, notes "Files button, link browser …" (`notesDetailDialog.spec.mjs`) |
| LinkBrowserButton in detail toolbars | `tests/links.test.mjs`, `e2e/splitButton.spec.mjs` |
| Links card: 5 rows, Show more, count in the title, ⋮ Edit / Unlink / Open, "Are you sure you want to unlink this item?" | `e2e/linkCards.spec.mjs`, `tests/linkGridCard.test.mjs`, `tests/comments.test.mjs` (confirmUnlink) |
| Links card ⋮ Edit: the link's description (EditLinkDialog), 190 bytes at most, Cancel keeps it, the row shows it | **new** `e2e/detailLinks.spec.mjs` "link card: ⋮ Edit …" (fix below) |
| LinkDetailWindow: Open from a link shows the detail in a window, home opens it in its module, Delete closes the window, size per entity | **new** `e2e/detailLinks.spec.mjs` "link card ⋮ Open …"; comments "a comment linked to a note opens in a link detail window" (`comments.spec.mjs`); `tests/gouiShellDetails.test.mjs` (stateId) |

## Uncovered functions of the first run (behaviours behind them)

| Behaviour | Test that asserts it |
|---|---|
| History: the changes of a log entry (create values, update old / new, dates, no changes, broken JSON) | **new** `tests/historyDetail.test.mjs`; **new** history "the changes icon of an entry in the History card opens its changes" (`history.spec.mjs`) |
| History cells: creator name, "Unknown user" only without createdBy, changes icon only with changes | **new** `tests/historyDetail.test.mjs` |
| Comments card: add, ⋮ Edit, ⋮ Delete | `comments.spec.mjs` (with the push on: without it the Delete step fails about 1 in 3 runs, card `20261218-002708-neo-core-comments-card-keeps-a-deleted-c`) |
| Comments: right click menu, attachments, media in a window, labels | `comments.spec.mjs`, `tests/comments.test.mjs`, `e2e/gouiShellDetails.spec.mjs` |
| Files card of a detail: file context menu (open, download, properties), drop upload | not asserted: `files.spec.mjs` "Browse files on a note" failed on the card instance in the scoped run (legacy files module data); left for the files module card |
| ⋮ Download PDF (a detail with `getDownloadUrl()`) | `tests/detailPanel.test.mjs` (menu item); no core or community detail has a PDF, the modules that do test it (business) |
| Comment avatar opens the author's contact (lookupPrincipal) | `tests/comments.test.mjs` (markup only); the test users have no contact of their own, no e2e |
| File preview window: previous / next, rendering per type | `tests/filePreviewWindow.test.mjs`, `tests/filePreview.test.mjs`; its Open with and Download buttons: no test yet |

## Fixes found by the tests

- **Links card ⋮ Edit**: after saving a link's description the card waited for a push to reload, so without one (SSE
  down, slow server) the row kept the old text and the dialog opened again with the old description
  (`src/links/DetailPanel.mjs` editRecord() now reloads, as unlinkRecord() did). The spec stops the push; it failed
  without the fix.
- **Comments card ⋮ Edit**: the same for an edited comment (`src/detail/CommentsPanel.mjs` editComment() reloads on
  the dialog's save). `comments.spec.mjs` "add, edit and delete an own comment (user)" failed on the edit step in the
  first scoped coverage run; with the push stopped the edit step passes with the fix, the Delete step is the open
  card above.
