# Files: component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). 6.8 and 26 have the
same classic components (details differ, e.g. the More menu): ExtJS in the module root (`*.js`, `scripts.txt`) plus
`views/Extjs3/TrashGrid.js`; files has no GOUI client. The legacy controllers (`files/folder/*`, `files/file/*`) are the backend: files has no JMAP API yet.
Feature parity: `docs/neo-files-module.md`; the behaviours and the test of each: `FEATURES.md`.

| 6.8 / 26 ExtJS | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `FileBrowser.js` (`GO.files.FileBrowser`, `GO.files.MainPanel`) | `view/Main.mjs` `GO.legacy.files.view.Main` (a `GO.modules.ModulePanel`) | route `#files` |
| `TreePanel.js` (`GO.files.TreePanel`) | `view/TreePanel.mjs` `GO.legacy.files.view.TreePanel` (core `GO.tree.TreePanel` over `files/folder/tree`) | Main west, SelectFolderDialog (`hideTrash`) |
| `TreeFilePanel.js` (`GO.files.TreeFilePanel`: the tree with checkable files) | `view/TreePanel.mjs` with `showFiles: true` (`rootFolderId`) | SelectFilesDialog |
| `FilesGrid.js` (`GO.files.FilesGrid`) | `view/FilesGrid.mjs` `GO.legacy.files.view.FilesGrid` (`GO.grid.GridPanel` over `data/FolderStore.mjs`) | Main center |
| `views/Extjs3/TrashGrid.js` (`GO.files.TrashGrid`) | `view/TrashGrid.mjs` `GO.legacy.files.view.TrashGrid` | Main center (folder "trash") |
| `BookmarksGrid.js` (`GO.files.BookmarksGrid`) | `view/BookmarksGrid.mjs` `GO.legacy.files.view.BookmarksGrid` (`GO.list.TextList`, `files/bookmark/*`) | Main west ("Favorites") |
| `FilePanel.js`, `FolderPanel.js` (`GO.DisplayPanel`) | `view/FileDetail.mjs` `GO.legacy.files.view.FileDetail` (one `GO.detail.Panel` for both: `getEntityName()` File / Folder, custom field values from the display response; Edit = properties, ⋮ = Main's item menu) | Main east |
| `FilePropertiesDialog.js` | `view/FilePropertiesDialog.mjs` | Main (also for the action of FileDetail) |
| `VersionsGrid.js` (`GO.files.VersionsGrid`) | `view/VersionsGrid.mjs` `GO.legacy.files.view.VersionsGrid` | FilePropertiesDialog "Older versions" |
| `FolderPropertiesDialog.js` | `view/FolderPropertiesDialog.mjs`, core `permissions/legacyAcl.mjs` (`saveAcl()`, ExtJS `GO.grid.PermissionsPanel`) | Main |
| `ExpireDateDialog.js` (download link with expiry) | `view/DownloadLinkDialog.mjs` | Main "Email download link" |
| `SelectFolderDialog.js`, `SaveAsDialog.js` | `view/SelectFolderDialog.mjs` (`fileName` = save as) | ModuleRegistry `selectFolder` (e-mail "Save to personal folder") |
| e-mail `GO.email.openFolderTree` over `TreeFilePanel` | `view/SelectFilesDialog.mjs` (`single`: one file) | Main "Email files" of a folder, ModuleRegistry `selectFile` |
| `ContextMenu.js` (`GO.files.FilesContextMenu`) | `Main.showItemMenu()` and the grid / tree / trash context menus (core `GO.menu.List`) | Main |
| `NewFolderDialog.js` | core `GO.view.TextPrompt` (`Main.newFolder()`) | Main |
| `OpenFileWindow.js` ("Open with"), `ImageViewer.js`, `GO.files.openFile` / `launchFile`, `GO.files.openEmailAttachment` | `fileHandlers.mjs` (`openWith()`: the "Open with" menu, also for other modules through ModuleRegistry `openFileWith`; server handlers, Download, Inline, ImageViewer; ModuleRegistry `fileHandlers`, `fileMenuItems`; `handlerIcon()`: a handler's "Open with" icon, classic `getIconCls()`: a module registers `{icon, handler}` instead of a function, the default is `open_in_new`) | Main, FileDetail, ModuleRegistry `openFile`, `openFileWith` (e-mail attachment menu) |
| `DnDFileUpload.js` | core `GO.component.UploadButton`, `views/neo/src/component/dragDrop.mjs`, `jmap/Uploader.mjs`, `GO.view.OverwriteDialog` | Main |
| `FilesDetailPanel.js`, `FileBrowserButton.js`, `FileBrowserMenuItem.js` (files of an entity) | core `GO.detail.FilesPanel` (opens files through ModuleRegistry `openFile`, folders through `openFolder`); `FileContextMenu` (⋮ / right click on a file: Open, Download, Properties, Delete): `GO.detail.FilesPanel.showFileMenu()`; Properties through ModuleRegistry `openFileProperties` (`Index.mjs`), Delete with delete permission on the listed folder | detail panels of every module |
| stores of `FileBrowser.js` (`files/folder/list`, the trash `files/folder/trash`) | `data/FolderStore.mjs` (legacy `JsonStore`, paging, search; the trash through `loadFolder('trash')`) | FilesGrid, TrashGrid |
| `GO.files.openFolder()` (GO.Window "File browser" with a `FileBrowser` after `setRootID()`) | `view/FileBrowserWindow.mjs`: `view/Main.mjs` with `rootFolderId` (tree rooted there, no favorites, "up" stops there, no route changes), one per browser window, reused with a new root | ModuleRegistry `openFolder`: core `GO.detail.FilesPanel`, site `ContentPanel` |
| `Module` registration in `FileBrowser.js` | `Index.mjs` (`ModuleRegistry.register`) | |
| `ThumbsPanel.js` (`GO.files.ThumbsPanel`, `ThumbsDragZone`, `ThumbsDropZone`), `FileBrowser.js` `thumbsToggle` | `view/ThumbsPanel.mjs` `GO.legacy.files.view.ThumbsPanel` (a `GO.list.TextList` over the grid's `FolderStore`, ctrl / shift multi select, folder tiles are drop targets); `Main` toolbar "Thumbnails" toggle, per folder `files/folderPreference/submit {folder_id, thumbs}`, the list's `thumbs` | Main center |
| `CompressDialog.js`, `FileBrowser.js` `onCompress()` / `onDecompress()` / `onDownloadSelected()` | core `GO.view.TextPrompt` ("Enter a name") + `GO.WaitDialog` in `view/Main.mjs` `archiveItems()`, `compress()`, `decompress()`, `downloadSelected()` (`files/folder/compress`, `decompress`, `compressAndDownload` → `core/downloadTempFile`) | Main row menu |
| `TemplatesWindow.js` (`GO.files.TemplateWindow` and its template dialog), `FileBrowser.js` `buildNewMenu()` / `createFileFromTemplate()` | `view/TemplatesWindow.mjs` ("Manage templates", `files/template/store` with `permissionLevel` 30, delete with `delete_keys`), `view/TemplateDialog.mjs` (`GO.dialog.TabbedFormDialog`: name, file as multipart `attachments[]` through `client.legacy()` with a `FormData`, "Download template", Permissions on the template's `acl_id`); `Main.buildNewMenu()` / `newFileFromTemplate()` (`files/template/createFile`, then opens the file) | Main toolbar "New" menu |
| `SelectFile.js`, `FileBrowser.js` `GO.files.createSelectFileBrowser()` (other modules pick one file) | `view/SelectFilesDialog.mjs` with `single: true`, through ModuleRegistry `selectFile` (`{appName, windowId, folderId?, title?}` → `{id, name, path, size, extension}` or null) | customcss "Select file" |
| `SelectFolder.js` (xtype `selectfolder`, a trigger field opening `SelectFolderDialog`) | `view/SelectFolderDialog.mjs` through ModuleRegistry `selectFolder`: no field of its own, no classic form uses the xtype (grep of www, amd, sf) | the "Show folder" portlet's settings |
| `CustomField.js` (custom field type "File") | none: classic never registers it (`registerType()` is commented out), so no classic client offers or shows the type either | |
| `Portlet.js` + `RecentFilesGrid.js` (`portlet-files`) | `view/RecentFilesPortlet.mjs` (`files/file/recent`: path, name, modified at, grouped by `weekday`) on `view/FileListPortlet.mjs` (a `GO.grid.GridPanel` sized to its rows, the 26 columns in `COLUMNS`) | `Index.mjs` `portlets` |
| `PortletExpiredFiles.js` + `PortletExpiredFilesGrid.js` (`portlet-expired-files`, multiple) | `view/ExpiredFilesPortlet.mjs` (`files/file/expiredList`: name, content expires at; type, size, modified at hidden) | `Index.mjs` `portlets` |
| `PortletFolderBrowser.js` + `FolderbrowserTabPanel.js` + `PortletFolderBrowserGrid.js` (`portlet-folder-browser`, multiple, settings `{folderId, folderPath}`) | `view/FolderBrowserPortlet.mjs` (a neo `tab/Container`, a tab per subfolder with a `FileListPortlet` grid over `FolderStore`, loaded when shown); settings through the portlet entry's `editSettings` (`SelectFolderDialog`), title `instanceTitle` | `Index.mjs` `portlets` |

## Decisions

- **One tree class.** ExtJS `TreeFilePanel` is a tree of its own (`Ext.tree.TreePanel` with its own loader) that lists
  files with a check box; neo has one
  `TreePanel` with `showFiles`, `rootFolderId` and `hideTrash` instead of three inline `nodeProvider`s. The file
  browser's deep link expands the folder's ancestors through `TreePanel.reveal()` (`expand_folder_id`).
- **The favorites load themselves.** `BookmarksGrid` loads, adds and removes favorites and shows its own "Remove
  favorite" menu; Main only opens the clicked folder and hides the "Favorites" heading while `loaded` reports none.
- **No behaviour change.** Columns, state ids (`files-grid`, `files-trash-grid`), stores and requests are the ones the
  pages configured inline before.
- **Archive and template actions keep the classic requests.** Compress and "Download selected" send the listed
  `path` values as ExtJS did; compress / decompress are off in a search and the trash (ExtJS: "Can't do this when in
  search mode"), they need write on the shown folder. The "New" button became a menu as in ExtJS (Folder, the
  templates, "Manage templates" for module managers); uploads stay separate toolbar buttons.
- **Deviations.** A new template has no Permissions tab until it is saved and opened again (ExtJS showed it after
  Apply). The portlet grids load more rows on scroll instead of ExtJS' paging toolbar; "Show folder" lists the first page (100) of subfolders as tabs. "Download selected" is off for rows of several folders (a search): the server zips relative to the first row's folder, ExtJS built a broken zip there. The portlets open an item
  on a double click, as ExtJS; a folder the "Show folder" portlet can't read shows the
  error instead of removing the portlet.
