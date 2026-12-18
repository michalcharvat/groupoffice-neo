# Bookmarks: feature checklist and e2e coverage

Behaviours of the 26 client (ExtJS3 `views/extjs3`, GOUI `views/goui`) and their neo code and test, as
`community/notes/views/neo/FEATURES.md`. Made 2026-12-18 (coverage card M07). Port notes: `PORTING.md`.

Legend: ✓ e2e asserts it through the UI, ◐ part asserted, ✗ no e2e. Tests in `e2e/bookmarks.spec.mjs`:
"categories …", "the dialog …", "tiles …", "Behave as a module …", "a user who may only read …".

| # | behaviour | 26 | neo | test | |
|---|---|---|---|---|---|
| 1 | Tiles grouped under their category's heading: logo, name, description | `BookmarksView.js` | `view/BookmarksView.mjs` | "the dialog …", "tiles …" | ✓ |
| 2 | A tile that opens in a new tab is a link with `target=_blank` | `BookmarksView.js` | `view/BookmarksView.mjs` | "tiles …" | ✓ |
| 3 | A tile that opens inside GO shows the page in a frame with its name, "Open in new browser tab" and back | `MainPanel.js` (GO tab) | `view/Main.mjs` `openBookmark()`, `view/BookmarkFrame.mjs` | "tiles …" | ✓ |
| 4 | Toolbar search narrows the tiles | `MainPanel.js` | `view/Main.mjs` | "tiles …" | ✓ |
| 5 | Category filter in the toolbar; Add puts the new bookmark in the filtered category | `MainPanel.js` | `view/Main.mjs`, `form/CategoryCombo.mjs` | "the dialog …" | ✓ |
| 6 | Toggle between tiles and list, remembered after a reload | `MainPanel.js` | `view/Main.mjs` `toggleView()` | "tiles …" | ✓ |
| 7 | Bookmark dialog: URL, name, description, category, logo; opens in a new tab by default | `BookmarksDialog.js` | `view/BookmarkDialog.mjs` | "the dialog …" | ✓ |
| 8 | A URL that is no web address (`javascript:`) is refused ("Invalid URL") | — (neo) | `view/BookmarkDialog.mjs` | "the dialog …" | ✓ |
| 9 | A typed URL fills in title, description and favicon from the page (server fetch) | `BookmarksDialog.js` | `BookmarkDialog#fetchPageInfo()` | — (the server needs a page it can read; none on a test instance) | ✗ |
| 10 | "Behave as a module" clears and locks "open in new tab" | `BookmarksDialog.js` | `view/BookmarkDialog.mjs` | "the dialog …" | ✓ |
| 11 | A bookmark that behaves as a module gets its own module button after a reload, its page in a frame without back | `Module.js` | `Index.mjs`, `view/BookmarkFrame.mjs` | "Behave as a module …" | ✓ |
| 12 | Right click on a tile: Edit, Delete (asked) | `BookmarkContextMenu.js` | `view/Main.mjs` `showContextMenu()` | "the dialog …" | ✓ |
| 13 | "Administrate categories": list with owner, Add, rename by double click, delete with its bookmarks (asked) | `ManageCategoriesGrid.js`, `ManageCategoryDialog.js` | `view/CategoriesDialog.mjs`, `view/CategoryDialog.mjs` | "categories …" | ✓ |
| 14 | A user who may only read: no Add, no "Administrate categories", no Edit / Delete | `MainPanel.js` | `view/Main.mjs` | "a user who may only read …" | ✓ |
| 15 | Category permissions (share tab of the category dialog) | `CategoryDialog.js` | `view/CategoryDialog.mjs` (core share panel) | — (core, card C11) | ✗ |

Found on the way (2026-12-18): a bookmark that opens inside GO showed an empty frame. Main references the frame panel
as `frame` and the panel's iframe had the same reference, so `getReference('frame')` returned the panel and the URL
went to its `<div>` (fixed: the iframe is `iframe`).
