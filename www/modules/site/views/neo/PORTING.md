# Site (Website Manager): component map classic → neo

Ported by component, as notes (`www/go/modules/community/notes/views/neo/PORTING.md`, the reference). The site
module is a legacy module (`GO\Base`, controllers under `site/*`): its classic client is `views/Extjs3`, the same in
6.8 and 26; there is no GOUI client.

| Classic ExtJS (`views/Extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `scripts.txt`, `SiteModule.php` | `Index.mjs` (`ModuleRegistry.register`) | |
| `MainPanel.js` | `view/Main.mjs` `GO.legacy.site.view.Main` (a `GO.modules.ModulePanel`: tree west, editor center, cheat sheet east) | route `#site` |
| `SiteTreePanel.js` | `view/SiteTree.mjs` `GO.legacy.site.view.SiteTree` (`GO.tree.TreePanel`; tree state, drag and drop sorting) | Main west, ContentPanel drop target |
| `treenodes/AbstractNode.js`, `SiteNode.js`, `ContentNode.js`, `MenuNode.js`, `MenuItemNode.js` | `view/SiteTree.mjs` (`parseNodeId()`, `toNode()`, `onTreeDrop()`), the node menus in `Main.nodeMenu()` | Main |
| `ContentPanel.js` | `view/ContentPanel.mjs` `GO.legacy.site.view.ContentPanel` (with `GO.legacy.site.view.ContentField`, a `GO.form.MarkdownField`) | Main center |
| `ContentDialog.js` | `view/ContentDialog.mjs` `GO.legacy.site.view.ContentDialog` | Main ("Advanced options" of the node menu and the editor) |
| `SiteDialog.js` | `view/SiteDialog.mjs` `GO.legacy.site.view.SiteDialog` (Permissions card: core `GO.permissions.SharePanel` + `permissions/legacyAcl.mjs`) | Main site menu "Properties" |
| `MenuDialog.js` | `view/MenuDialog.mjs` `GO.legacy.site.view.MenuDialog` | Main menu node menu |
| `MenuitemDialog.js` | `view/MenuItemDialog.mjs` `GO.legacy.site.view.MenuItemDialog` | Main menu / menu item node menu |
| `Stores.js` (`availableMenuParentsStore`, `availableMenuContentsStore`, `linkTargetStore`, `multifileStore`) | — not needed: MenuItemDialog loads the parents and contents (`site/menuItem/parentStore`, `site/menu/contentStore`) and has the link targets as a constant; the multifile store served only `MultifileView.js` (see below). ContentDialog loads its templates (`site/content/templateStore`) as classic `ContentDialog.js` did | |
| `ContextMenu.js` | — not needed: its menus are not used in classic either (the tree nodes build their own `contextmenu()`) | |
| `ModuleSettingsDialog.js` | — not needed: not opened anywhere in classic and has no fields | |
| `HtmlEditorLinkInsert.js`, `HtmlEditorLinkDialog.js`, `HtmlEditorContentTreePanel.js`, `HtmlEditorImageInsert.js`, `HtmlEditorImageDialog.js` | — not needed: their plugins are commented out in classic `ContentPanel.js` (the editor is Markdown); links go through the Markdown toolbar, files through "Insert file" | |
| `Customfield.js`, `SelectFile.js`, `SelectMultiFile.js`, `MultifileDialog.js`, `MultifileView.js` | — not needed: the "Site File" / "Site Multifile" custom field types are commented out in classic `Customfield.js`, these components serve only them | |
| `GO.files.FileBrowserButton` (files module) | `ContentPanel` "Browse files" (route to the site folder), "Insert file" through files `view/SelectFilesDialog.mjs` | ContentPanel |

## Decisions

- **Names.** Classic `GO.site.SiteTreePanel` → neo `GO.legacy.site.view.SiteTree`, classic `GO.site.MenuitemDialog` → neo
  `GO.legacy.site.view.MenuItemDialog` (camel case as the other neo classes). Renaming the existing neo classes to the
  classic names would change nothing for users and break references, so they stay.
- **Write and delete permission per site.** The node menus and the editor offer changes only with write (delete:
  delete) permission on the site (`site/site/load` `permission_level`); classic offered them to everyone and showed
  the server's error. Unchanged by this port.
- **Site permissions.** The site's ACL loads and saves through core `permissions/legacyAcl.mjs` (`loadAcl()`,
  `saveAcl()`), which the files and e-mail modules use as well. Before 2026-12-07 SiteDialog read the ACL inline and
  imported `saveAcl()` from a view file of the files module (a module importing another module's code); that file
  moved to core.
