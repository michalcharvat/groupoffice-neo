# Bookmarks: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). What the port takes from GOUI and
what from ExtJS: `README.md`.

| 6.8 ExtJS (`views/extjs3`) | 26 GOUI (`views/goui/script`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|---|
| `Module.js` | `Index.ts` | `Index.mjs` (`ModuleRegistry.register`, a module per "behave as module" bookmark) | |
| `MainPanel.js` | `Main.ts` | `view/Main.mjs` `GO.community.bookmarks.view.Main` | route `#bookmarks` |
| `BookmarksView.js` | `BookmarksGridView.ts` | `view/BookmarksView.mjs` ("grid" tiles) | Main |
| `BookmarkColumnView.js` | `BookmarksColumnView.ts` | `view/BookmarksView.mjs` ("columns") | Main |
| — | `BookmarkIFrame.ts` | `view/BookmarkFrame.mjs` | Main, the `bookmarks-<id>` modules |
| `BookmarksDialog.js` | `BookmarksDialog.ts` | `view/BookmarkDialog.mjs` (logo: core `GO.form.ImageField`) | Main (toolbar, item menu) |
| `BookmarkCombo.js` (a **category** picker: BookmarksCategory, write permission) | `BookmarksDialog.ts` (inline combo) | `form/CategoryCombo.mjs` `GO.community.bookmarks.form.CategoryCombo` | BookmarkDialog, Main category filter |
| `BookmarkContextMenu.js` | `BookmarkContextMenu.ts` | `view/Main.mjs` `showContextMenu()` (BookmarksView fires `contextMenu`) | Main |
| `ManageCategoriesGrid.js`, `ManageCategoryDialog.js` | `ManageCategoriesWindow.ts` | `view/CategoriesDialog.mjs` | Main "Administrate categories" |
| `CategoryDialog.js` | `CategoryDialog.ts` | `view/CategoryDialog.mjs` | CategoriesDialog |
| — | — | `util.mjs` (`safeUrl()`, translator) | |

## Decisions

- **No BookmarkCombo.** ExtJS `BookmarkCombo` picks a category, not a bookmark (`hiddenName: 'categoryId'`,
  entity BookmarksCategory); its neo component is `CategoryCombo`, named after what it picks. ExtJS selected the
  first category when the value was empty; in neo the default stays with the caller: Main opens a new
  bookmark in the filtered category the user may write, else the first writable one (`values.categoryId`).
