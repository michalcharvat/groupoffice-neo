# Files: feature checklist and test coverage

`PORTING.md` maps components, `docs/neo-files-module.md` lists the classic (ExtJS) feature set; this file lists the
**behaviours** a user sees and which test asserts each one. Made 2026-12-18 (coverage card M06) by reading every
handler, legacy route and permission check of the neo views and the classic list in `docs/neo-files-module.md`.

Legend: ✓ a test asserts it through the UI (e2e) or, for logic, in a unit test; ◐ a test touches it, part asserted,
or the test calls a method instead of the control; ✗ no test. Specs are in `views/neo/e2e/` (`files.spec`,
`filesFolders.spec`, `filesItems.spec`, `filesDialogs.spec`, `filesPortlets.spec`), unit tests in
`www/views/neo/tests/` (`filesLogic.test`, `filesComponents.test`, `filesSelectFile.test`, `fileHandlerIcons.test`).
The pdfeditor and syncfusion specs (`community/*/views/neo/e2e/`) also drive the files menus.

**Result: 82 behaviours, 48 ✓ (59 %), 20 ◐, 14 ✗.**

Found by these tests (2026-12-18): opening another folder left the toolbar's search bar open, so in the Trash it
covered Restore and Delete permanently (`Main.openFolder()` called a `reset()` the search button does not have; now
`clearSearch()`, asserted in `filesFolders.spec` "trash, restore, …"). Up, clicked while the next folder still loaded, went to the
parent of the folder before (two levels up): it stays off until the folder's own parent is known (`openFolder()`,
asserted in `filesFolders.spec` "refresh, open, …").

## Entry points

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Capability `go:legacy:files`, the module opens with the home folder listed | `Index.mjs`, `view/Main.mjs` `onConstructed()` | ✓ files.spec "tree, grid, favorites and trash components" |
| 2 | Header "+" → Folder: a new folder in the shown folder | `Index.mjs` `quickAdd`, `Main.onQuickAdd()` | ✓ filesFolders.spec "refresh, open, new folder, …" |
| 3 | Route `#files/folder/<id>` opens the folder (tree revealed) | `Main.showRecord()` | ◐ filesItems.spec "upload with the overwrite question, …"; the tree reveal not asserted |
| 4 | Route `#files/file/<id>` opens its folder with the file selected and shown | `Main.showRecord()` | ✓ filesItems.spec "upload with the overwrite question, …" |
| 5 | Route `#files/file/<id>` of a file past the first page: shown from `files/file/display` | `Main.showRecord()` | ✗ |
| 6 | Header search results open files and folders (routes `File`, `Folder`) | `Index.mjs` `routes` | ◐ the routes they set are tested (3, 4); the header search itself is core |
| 7 | "Browse files" of a detail: a window rooted at the entity's folder, no favorites, no way up, the page route kept | `view/FileBrowserWindow.mjs`, `Index.mjs` `openFolder` | ✓ files.spec "Browse files on a note …" |
| 8 | The browser window is reused for another record's folder (new root) | `FileBrowserWindow.open()`, `Main.setRoot()` | ✗ |
| 9 | Files of a detail open with the user's handler (`openFile`), Properties from its ⋮ (`openFileProperties`) | `Index.mjs` | ◐ core C08 (`GO.detail.FilesPanel`) drives them; no assertion of the opened handler here |
| 10 | "Open with" for other modules (`openFileWith`, e-mail attachment menu) | `fileHandlers.openWith()` | ◐ the same menu is asserted from Files (row 37); the e-mail side is card M05's |
| 11 | File pickers for other modules (`selectFile` one, `selectFiles` several) | `view/SelectFilesDialog.mjs` | ✓ filesSelectFile.test; files.spec "the file picker of a folder …" |
| 12 | Folder picker with a file name asks before overwriting (`selectFolder` with `fileName`, e-mail "Save to personal folder") | `SelectFolderDialog.submit()` | ✗ (no files UI opens it with a name; e-mail card M05) |
| 13 | Folder change notifications are mailed (`poll` → `files/notification/unsent`) | `Index.mjs` `poll` | ✗ (server side mail, no UI) |

## Tree, favorites, quota (west)

| # | Behaviour | neo | test |
|---|---|---|---|
| 14 | Tree roots of `files/folder/tree`, lazy children, no Trash in a picker, files with check boxes in the file picker | `view/TreePanel.mjs`, `util.toTreeNode()` | ✓ filesComponents.test, filesLogic.test |
| 15 | A click on a tree node opens the folder | `Main.onConstructed()` | ✓ filesFolders.spec "trash, …" (the Trash node) |
| 16 | Tree menu: New folder | `Main.onTreeContextMenu()` | ✓ filesFolders.spec "refresh, open, new folder, …" |
| 17 | Tree menu: Add to favorites | `Main.onTreeContextMenu()` | ✓ filesFolders.spec "refresh, open, new folder, …" |
| 18 | Tree menu: Paste, Properties, Rename, Move to Trash, Delete permanently | `Main.onTreeContextMenu()`, `editItems({tree: true})` | ✗ (the same actions are tested on rows) |
| 19 | Favorites listed below the tree, heading only while there are some | `view/BookmarksGrid.mjs`, `Main.initFavorites()` | ◐ filesFolders.spec "refresh, open, new folder, …"; the heading hidden without favorites not |
| 20 | A favorite opens its folder on click; right click → Remove favorite | `BookmarksGrid.onItemContextMenu()` | ✓ filesFolders.spec "refresh, open, new folder, …" |
| 21 | Quota bar: usage of quota, warning above 75 %, error above 99 % | `Main.updateQuota()` | ✗ (no test user has a quota) |
| 22 | Drop on a tree node: move rows there, upload desktop files there | `Main.initDragDrop()` | ✗ |

## Folder contents (center)

| # | Behaviour | neo | test |
|---|---|---|---|
| 23 | Double click on a folder opens it; title, path and item count | `Main.onOpenRecord()`, `onFolderMeta()`, `onFolderLoad()` | ◐ filesFolders.spec "refresh, open, new folder, …"; the path not |
| 24 | Double click on a file opens it with the user's handler | `Main.openFile()`, `fileHandlers.openFile()` | ◐ filesDialogs.spec "templates …" (the new file opens); the double click itself not |
| 25 | Up: enabled below the top, off at a root, in a search and in the Trash | `Main.onUp()`, `onFolderMeta()` | ✓ filesFolders.spec "refresh, open, …", "trash, …"; files.spec "Browse files …" |
| 26 | Empty folder: "Drop files here" where the user may add | `Main.updateEmptyText()` | ✓ filesFolders.spec "refresh, open, new folder, …" |
| 27 | Search below the folder: "Search results in …", up off; an empty search lists the folder again | `Main.onSearch()` | ✓ filesFolders.spec "trash, …" |
| 28 | Another folder closes the search bar | `Main.openFolder()` | ✓ filesFolders.spec "trash, …" (fixed by M06) |
| 29 | New → Folder: name prompt, invalid names refused, the folder selected | `Main.newFolder()`, `util.isValidName()` | ✓ filesFolders.spec "refresh, open, new folder, …"; filesLogic.test |
| 30 | Rename (row menu); a file keeps its extension apart | `Main.rename()`, `util.splitFileName()` | ✓ filesFolders.spec (a folder); filesLogic.test (split) |
| 31 | ⋮ → Refresh syncs the folder with the file system | `Main.onMoreButton()`, `refresh(true)` | ◐ filesFolders.spec "refresh, open, …"; the file system sync not (the folder was made through the API) |
| 32 | ⋮ → Copy / Cut / Paste of the selection | `Main.onMoreButton()`, `paste()` | ✓ filesFolders.spec "copy, cut and paste …" |
| 33 | Paste onto a folder row (its menu), cut items move once | `Main.itemMenuItems()`, `paste()` | ✓ filesFolders.spec "copy, cut and paste …" |
| 34 | Paste of an existing name asks: Yes overwrites | `Main.runPaste()`, core `OverwriteDialog` | ✓ filesFolders.spec "copy, cut and paste …" |
| 35 | Drag a row onto a folder row moves it (after the question for users with "confirm on move") | `Main.onDrop()` | ✓ filesFolders.spec "copy, cut and paste …" |
| 36 | Ctrl + drag copies | `Main.onDrop()` | ✗ |
| 37 | "Open with": every handler of the file with its icon, the chosen one runs | `fileHandlers.openWith()`, `handlerIcon()` | ✓ files.spec "Open with shows each handler icon"; pdfeditor.spec (clicks the menu item) |
| 38 | A server handler opens its URL only when relative or http(s) (WOPI), else the file inline | `fileHandlers.runHandler()` | ✓ filesLogic.test |
| 39 | Download (row menu, detail button): the file as download | `Main.downloadFile()`, `fileHandlers.downloadUrl()` | ◐ filesItems.spec "upload …" (detail button); the row menu Download not |
| 40 | Lock, Unlock (shown while locked, enabled by `unlock_allowed`) | `Main.setLocked()`, `fileHandlers.submitFile()` | ✓ filesItems.spec "properties of a file, lock and unlock"; filesLogic.test (handler kept) |
| 41 | Delete key moves the selection to the Trash after a question naming the item | `Main.onConstructed()` `onDeleteKey`, `deleteWith()` | ✓ filesFolders.spec "trash, …" |
| 42 | Ctrl + Delete deletes permanently | `Main.deleteRecords()` | ✓ filesFolders.spec "trash, …"; filesItems.spec "compress …" |
| 43 | Row menu Move to Trash, Delete permanently; off for system folders and without delete permission | `Main.editItems()`, `mayDelete()` | ◐ filesFolders.spec (Move to Trash); the disabled states not |
| 44 | Compress the selection into a named zip in the folder | `Main.compress()` | ✓ filesItems.spec "compress, decompress and download selected" |
| 45 | Decompress an archive (zip, tar, tgz, gz) into the folder; an archive offers no Compress | `Main.decompress()`, `archiveItems()` | ✓ filesItems.spec "compress, …" |
| 46 | Download selected: a named zip downloads; off for rows of several folders | `Main.downloadSelected()` | ◐ filesItems.spec "compress, …" (the download); the several-folders rule not |
| 47 | Email files: the composer with the files attached; a folder asks which files first | `Main.emailFiles()` | ◐ filesItems.spec "email files …" (a file); the folder picker: files.spec (opened by a method) |
| 48 | Email download link: expiry date (a week ahead), the composer with the link; off for folders | `Main.emailDownloadLink()`, `view/DownloadLinkDialog.mjs` | ✓ filesItems.spec "email files and email download link …" |
| 49 | "Delete the file when the link expires" only while its cron job runs | `DownloadLinkDialog.onConstructed()` | ✗ |
| 50 | Modules add items to the menu of one file (`fileMenuItems`), not in the Trash | `Main.itemMenuItems()` | ◐ syncfusion.spec ("Edit with Syncfusion"); filesLogic.test (which files); its absence in the Trash not |
| 51 | Upload button: the files land in the shown folder | `Main.upload()`, core `OverwriteDialog.storeInFolder()` | ✓ filesItems.spec "upload …" |
| 52 | Upload of an existing name asks: No keeps it, Yes replaces it | core `OverwriteDialog` | ✓ filesItems.spec "upload …" |
| 53 | Upload: "Yes to all" / "No to all" for the rest | core `OverwriteDialog` | ✗ |
| 54 | Upload folder (toolbar), subfolders created by the server | `uploadFolderButton` | ✗ |
| 55 | Desktop files dropped on the grid upload into the folder or the folder row | `Main.initDragDrop()` | ✗ |
| 56 | Thumbnails view: toggle stored per folder, tiles select like rows, menu, drag onto folder tiles, ctrl + Delete | `view/ThumbsPanel.mjs`, `Main.onThumbsToggle()` | ✓ files.spec "thumbnails view"; filesComponents.test |
| 57 | A selected file sets the route `#files/file/<id>` | `Main.onSelectionChange()` | ✓ filesItems.spec "upload …" |
| 58 | Phone: a tap on a folder opens it, on a file shows its detail again | `Main.onConstructed()` `phoneTap` | ✗ |
| 59 | Folder state ids, sort, pages of 100 loaded on scroll | `data/FolderStore.mjs`, `view/FilesGrid.mjs` | ◐ filesLogic.test (the request); scrolling not |

## Trash

| # | Behaviour | neo | test |
|---|---|---|---|
| 60 | The Trash: its own grid (name, location, deleted by, deleted at), title, no upload / new / search | `view/TrashGrid.mjs`, `Main.updateButtons()`, `onTrashLoad()` | ✓ files.spec, filesFolders.spec "trash, …" |
| 61 | Restore (toolbar), enabled by a selection: back in its folder | `Main.restoreRecords()` | ✓ filesFolders.spec "trash, …" |
| 62 | Delete permanently from the row menu, after a question | `Main.onTrashContextMenu()`, `deleteFromTrash()` | ✓ filesFolders.spec "trash, …" |
| 63 | Delete key in the Trash deletes permanently; toolbar Delete permanently | `Main.onConstructed()`, `onDeleteFromTrash()` | ✓ filesFolders.spec "trash, …" |

## Detail (east)

| # | Behaviour | neo | test |
|---|---|---|---|
| 64 | A file: name, location, size, dates, users, locked by, expiry, download link | `view/FileDetail.mjs` `renderRecord()` | ◐ filesItems.spec "upload …", "properties … lock"; dates, users, expiry and download link not |
| 65 | A folder: no Open / Download | `FileDetail.renderRecord()` | ◐ filesItems.spec "upload …"; the missing Open not |
| 66 | The detail's ⋮ is the item menu; Edit opens the properties | `FileDetail.loadMoreMenu()`, `onEdit()` | ◐ filesItems.spec (Edit by a method) |
| 67 | Custom fields, comments, links, history cards of File / Folder | `FileDetail` `cards` | ◐ core C08 / C11 test the cards; not on a file |

## Dialogs

| # | Behaviour | neo | test |
|---|---|---|---|
| 68 | File properties: name with extension, comment saved (`files/file/submit`) | `view/FilePropertiesDialog.mjs` | ✓ filesItems.spec "properties of a file, …" |
| 69 | File properties: content expiry date, default "Open with" | `FilePropertiesDialog.save()` | ✓ filesItems.spec "properties of a file, …" |
| 70 | File properties: older versions listed; a double click downloads one | `view/VersionsGrid.mjs` | ◐ files.spec (listed); the download not |
| 71 | Folder properties: name and comment saved | `view/FolderPropertiesDialog.mjs` | ✓ filesDialogs.spec "folder properties …" |
| 72 | Notify me about changes, with the "all subfolders?" question | `FolderPropertiesDialog.save()` | ✓ filesDialogs.spec "folder properties …" |
| 73 | Activate sharing: the folder gets an ACL, a Permissions tab | `FolderPropertiesDialog` | ✓ filesDialogs.spec "folder properties …" |
| 74 | Stop sharing asks first; No keeps it | `FolderPropertiesDialog.save()` | ✓ filesDialogs.spec "folder properties …" |
| 75 | Apply display settings for everyone; permission levels saved | `FolderPropertiesDialog.save()`, core `saveAcl()` | ✗ (the ACL save is core C11's `legacyAcl`) |
| 76 | Manage templates (module managers): add needs a file, the New menu offers it | `view/TemplatesWindow.mjs`, `view/TemplateDialog.mjs`, `Main.buildNewMenu()` | ✓ filesDialogs.spec "templates …" |
| 77 | A template's Permissions and Download template | `TemplateDialog` | ◐ filesDialogs.spec (shown; not used) |
| 78 | A new file from a template: name prompt, created and opened | `Main.newFileFromTemplate()` | ✓ filesDialogs.spec "templates …" |
| 79 | Delete a template; the New menu drops it | `TemplatesWindow.deleteSelected()` | ✓ filesDialogs.spec "templates …" |

## Start page portlets

| # | Behaviour | neo | test |
|---|---|---|---|
| 80 | "Files modified in the past 7 days" | `view/RecentFilesPortlet.mjs` | ✓ filesPortlets.spec |
| 81 | "Expired files": files whose content expired | `view/ExpiredFilesPortlet.mjs` | ✓ filesPortlets.spec |
| 82 | "Show folder": settings pick a folder (Ok only for a folder), a tab per subfolder loaded when shown, the title, a double click opens the file | `view/FolderBrowserPortlet.mjs`, `view/SelectFolderDialog.mjs`, `Index.mjs` `editSettings` | ✓ filesPortlets.spec |

## Next

The ✗ rows that are user actions: tree menu actions on a node (18), quota bar (21), drops onto the tree and from the
desktop (22, 55), ctrl + drag (36), "to all" answers and folder upload (53, 54), the phone tap (58), apply display settings
(75), the browser window's reuse (8), the expiry-delete check box (49), a file route past the first page (5).
