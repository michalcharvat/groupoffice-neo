# Files: component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). 6.8 and 26 have the
same classic components (details differ, e.g. the More menu): ExtJS in the module root (`*.js`, `scripts.txt`) plus
`views/Extjs3/TrashGrid.js`; files has no GOUI client. The legacy controllers (`files/folder/*`, `files/file/*`) are the backend: files has no JMAP API yet.
Feature parity: `docs/neo-files-module.md`.

| 6.8 / 26 ExtJS | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `FileBrowser.js` (`GO.files.FileBrowser`, `GO.files.MainPanel`) | `view/FilesMain.mjs` `GO.files.view.FilesMain` (a `GO.modules.ModulePanel`) | route `#files` |
| `TreePanel.js` (`GO.files.TreePanel`) | `view/TreePanel.mjs` `GO.files.view.TreePanel` (core `GO.tree.TreePanel` over `files/folder/tree`) | FilesMain west, SelectFolderDialog (`hideTrash`) |
| `TreeFilePanel.js` (`GO.files.TreeFilePanel`: the tree with checkable files) | `view/TreePanel.mjs` with `showFiles: true` (`rootFolderId`) | SelectFilesDialog |
| `FilesGrid.js` (`GO.files.FilesGrid`) | `view/FilesGrid.mjs` `GO.files.view.FilesGrid` (`GO.grid.GridPanel` over `data/FolderStore.mjs`) | FilesMain center |
| `views/Extjs3/TrashGrid.js` (`GO.files.TrashGrid`) | `view/TrashGrid.mjs` `GO.files.view.TrashGrid` | FilesMain center (folder "trash") |
| `BookmarksGrid.js` (`GO.files.BookmarksGrid`) | `view/BookmarksGrid.mjs` `GO.files.view.BookmarksGrid` (`GO.list.TextList`, `files/bookmark/*`) | FilesMain west ("Favorites") |
| `FilePanel.js`, `FolderPanel.js` (`GO.DisplayPanel`) | `view/FileDetail.mjs` `GO.files.view.FileDetail` (one detail for both) | FilesMain east |
| `FilePropertiesDialog.js` | `view/FilePropertiesDialog.mjs` | FilesMain (also for the action of FileDetail) |
| `VersionsGrid.js` (`GO.files.VersionsGrid`) | `view/VersionsGrid.mjs` `GO.files.view.VersionsGrid` | FilePropertiesDialog "Older versions" |
| `FolderPropertiesDialog.js` | `view/FolderPropertiesDialog.mjs`, core `permissions/legacyAcl.mjs` (`saveAcl()`, ExtJS `GO.grid.PermissionsPanel`) | FilesMain |
| `ExpireDateDialog.js` (download link with expiry) | `view/DownloadLinkDialog.mjs` | FilesMain "Email download link" |
| `SelectFolderDialog.js`, `SaveAsDialog.js` | `view/SelectFolderDialog.mjs` (`fileName` = save as) | ModuleRegistry `selectFolder` (e-mail "Save to personal folder") |
| e-mail `GO.email.openFolderTree` over `TreeFilePanel` | `view/SelectFilesDialog.mjs` (`single`: one file) | FilesMain "Email files" of a folder, ModuleRegistry `selectFile` |
| `ContextMenu.js` (`GO.files.FilesContextMenu`) | `FilesMain.showItemMenu()` and the grid / tree / trash context menus (core `GO.menu.List`) | FilesMain |
| `NewFolderDialog.js` | core `GO.view.TextPrompt` (`FilesMain.newFolder()`) | FilesMain |
| `OpenFileWindow.js` ("Open with"), `ImageViewer.js`, `GO.files.openFile` / `launchFile`, `GO.files.openEmailAttachment` | `fileHandlers.mjs` (`openWith()`: the "Open with" menu, also for other modules through ModuleRegistry `openFileWith`; server handlers, Download, Inline, ImageViewer; ModuleRegistry `fileHandlers`, `fileMenuItems`; `handlerIcon()`: a handler's "Open with" icon, classic `getIconCls()`: a module registers `{icon, handler}` instead of a function, the default is `open_in_new`) | FilesMain, FileDetail, ModuleRegistry `openFile`, `openFileWith` (e-mail attachment menu) |
| `DnDFileUpload.js` | core `GO.component.UploadButton`, `views/neo/src/component/dragDrop.mjs`, `jmap/Uploader.mjs`, `GO.view.OverwriteDialog` | FilesMain |
| `FilesDetailPanel.js`, `FileBrowserButton.js`, `FileBrowserMenuItem.js` (files of an entity) | core `GO.detail.FilesPanel` (opens files through ModuleRegistry `openFile`); `FileContextMenu` (⋮ / right click on a file: Open, Download, Properties, Delete): `GO.detail.FilesPanel.showFileMenu()`; Properties through ModuleRegistry `openFileProperties` (`Index.mjs`), Delete with delete permission on the listed folder | detail panels of every module |
| stores of `FileBrowser.js` (`files/folder/list`, the trash `files/folder/trash`) | `data/FolderStore.mjs` (legacy `JsonStore`, paging, search; the trash through `loadFolder('trash')`) | FilesGrid, TrashGrid |
| `Module` registration in `FileBrowser.js` | `Index.mjs` (`ModuleRegistry.register`) | |
| `ThumbsPanel.js` | — not ported (thumbnails view, `docs/neo-files-module.md`) | |
| `CompressDialog.js` | — not ported (compress / decompress) | |
| `TemplatesWindow.js` | — not ported (new file from a template) | |
| `SelectFile.js`, `FileBrowser.js` `GO.files.createSelectFileBrowser()` (other modules pick one file) | `view/SelectFilesDialog.mjs` with `single: true`, through ModuleRegistry `selectFile` (`{appName, windowId, folderId?, title?}` → `{id, name, path, size, extension}` or null) | customcss "Select file" |
| `SelectFolder.js` (trigger field of other modules' forms) | — not ported: no neo form picks a folder path yet; a form would open `SelectFolderDialog` through ModuleRegistry `selectFolder` | |
| `CustomField.js` (custom field type "File") | — not ported (core `customfields/types.mjs` has no File type) | |
| `Portlet.js`, `RecentFilesGrid.js`, `PortletFolderBrowser.js`, `PortletFolderBrowserGrid.js`, `FolderbrowserTabPanel.js`, `PortletExpiredFiles.js`, `PortletExpiredFilesGrid.js` | — not ported (start page portlets) | |

## Decisions

- **One tree class.** ExtJS `TreeFilePanel` is a tree of its own (`Ext.tree.TreePanel` with its own loader) that lists
  files with a check box; neo has one
  `TreePanel` with `showFiles`, `rootFolderId` and `hideTrash` instead of three inline `nodeProvider`s. The file
  browser's deep link expands the folder's ancestors through `TreePanel.reveal()` (`expand_folder_id`).
- **The favorites load themselves.** `BookmarksGrid` loads, adds and removes favorites and shows its own "Remove
  favorite" menu; FilesMain only opens the clicked folder and hides the "Favorites" heading while `loaded` reports none.
- **No behaviour change.** Columns, state ids (`files-grid`, `files-trash-grid`), stores and requests are the ones the
  pages configured inline before.
