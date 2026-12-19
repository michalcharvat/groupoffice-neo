# Website Manager (site): feature checklist and test coverage

`PORTING.md` maps components; this file lists **behaviours** and says which test proves each. Made 2026-12-18 (coverage
card M09) by reading classic `views/Extjs3` (`MainPanel.js`, `SiteTreePanel.js`, `treenodes/*`, `ContentPanel.js`,
the dialogs) and the neo views, then finding a test for each. Line numbers as of that date.

**Result (34 behaviours; after the Codex review of 2026-12-18 rows whose fields are set by `saveDialog()` count as ◐):**

| | rows | share |
|---|---|---|
| neo code present | 34 | 100 % |
| e2e asserts it through the UI (✓) | 9 | 26 % |
| e2e touches it partly, or only a unit test proves the logic (◐) | 17 | 50 % |
| no test (✗) | 8 | 24 % |

The site spec needs the `defaultsite` module installed (site/content/* read the site's templates through the site's
module); without it the spec skips with that reason. Sites can't be deleted (no `site/site/delete`), so the spec reuses
one site, "e2e site", and makes it on the first run.

Legend: ✓ the e2e test does it like a user (clicks, typing) and asserts component state and the server's end state;
◐ partly asserted, or only a unit test covers it; ✗ no test.
Paths: `N` = `views/neo/view/`; specs `views/neo/e2e/site.spec.mjs` (`site.spec:<line>`), unit
`www/views/neo/tests/siteTree.test.mjs`. Dialog fields are filled with `saveDialog(…, page)` (the form's values, then
the dialog's Save button).

## Entry point, layout

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Capability `go:legacy:site`, route `#site` opens the Website Manager | `Index.mjs:7` | ✓ site.spec:164 (openModule) |
| 2 | Tree west with the readable sites, each with "Content" and "Menu's" | N`SiteTree.mjs:114`, `:127` | ✓ site.spec:164 |
| 3 | Refresh button reloads the tree | N`Main.mjs:231` | ◐ site.spec:198 (the tree's `reload()`, not the button) |
| 4 | Cheat sheet east: help button shows it with the Markdown examples (site/site/cheatSheet, as text), × hides it | N`Main.mjs:167`, `:183` | ◐ site.spec:164; the shown text not compared with the examples |
| 5 | Phone: show-west / hide-west buttons | N`Main.mjs:84`, core ModulePanel | ✗ (core ModulePanel behaviour, C07) |

## Tree

| # | Behaviour | neo | test |
|---|---|---|---|
| 6 | Node ids of the server parsed into site / type / model id | N`SiteTree.mjs:12` | ◐ unit "parses the server node ids" |
| 7 | Icons per node type, folders as folders, a site refuses drops, a menu item with children loads them on expand | N`SiteTree.mjs:127` | ◐ unit toNode() (both tests) |
| 8 | Expanded nodes saved per user (site/site/saveTreeState) and kept after a reload | N`SiteTree.mjs:160` | ◐ site.spec:198 (caret, reload, still expanded); a reload keeps the expanded ids in the client too; the server state not read back |
| 9 | Click on a content item opens it in the editor | N`Main.mjs:239`, N`SiteTree.mjs:178` | ◐ site.spec:198 (row click); the click is answered No at the unsaved-changes question |
| 10 | Drag a content item / menu item between its siblings: the parent's new order saved (site/site/treeSort) | N`SiteTree.mjs:193` | ◐ unit onTreeDrop() (orders for before / after / on, collapsed parent loaded first); no e2e drag |
| 11 | Drag a content item onto a menu or menu item: asked, a menu item made from it (site/menuItem/createFromContent) | N`SiteTree.mjs:193`, N`Main.mjs:480` | ◐ unit onTreeDrop() fires contentToMenu; the confirm and the server call ✗ |
| 12 | Drops across sites, on another kind of parent, or without write permission do nothing | N`SiteTree.mjs:193` | ◐ unit "refuses drops …" |
| 13 | Drag a content item from the tree onto the editor text: a `[title](slug://slug)` link at the cursor | N`ContentPanel.mjs:231` | ✗ (needs a real drag between two components) |

## Node menus

| # | Behaviour | neo | test |
|---|---|---|---|
| 14 | Menus offer changes only with write permission on the site, Delete only with delete permission (classic offered all and showed the server's error) | N`Main.mjs:195`, `:226`, `:296` | ◐ site.spec:164 (administrator: the full menus per node type); unit nodeMenu() for read / write / delete levels; the levels below write: unit nodeMenu() |
| 15 | Site → View opens the site's front page in a new tab | N`Main.mjs:296`, `:345` | ✗ (a new browser tab) |
| 16 | Site → Properties: SiteDialog saves the site's fields (site/site/submit) | N`SiteDialog.mjs:38`, `:87` | ◐ site.spec:351 (base path saved, restored); fields set by saveDialog(), then the Save button |
| 17 | Site Properties → Permissions tab (the site's ACL) | N`SiteDialog.mjs:81`, core legacyAcl | ✗ here; the tab itself: core tabbedFormDialogPermissions test |
| 18 | Content folder / item → Add content: an empty item (child of the item) in the editor | N`Main.mjs:353`, N`ContentPanel.mjs:269` | ✓ site.spec:198 |
| 19 | Content item → Delete content: asked, deleted, gone from the tree, the editor cleared when it showed it | N`Main.mjs:414`, `:437` | ✓ site.spec:198 |
| 20 | Delete of an item with sub items is refused with a notice, nothing asked | N`Main.mjs:414` | ✓ site.spec:198 (content), site.spec:276 (menu item) |
| 21 | Content item → Advanced options / editor "Advanced options": ContentDialog saves templates and meta (site/content/update) | N`ContentDialog.mjs:46`, `:155` | ◐ site.spec:198 (editor button, meta title saved); fields set by saveDialog(), then the Save button |
| 22 | Menu's → Add menu, menu → Properties: MenuDialog creates / renames (site/menu/create, update) | N`MenuDialog.mjs:35`, `:61` | ◐ site.spec:276; fields set by saveDialog(), then the Save button |
| 23 | Menu / menu item → New item: MenuItemDialog with label, URL, content, target; under an item its parent preset | N`MenuItemDialog.mjs:57`, `:132` | ◐ site.spec:276 (content and target saved, parent preset and saved); fields set by saveDialog(), then the Save button |
| 24 | MenuItemDialog posts every field of a new item, only the changed ones of an existing item | N`MenuItemDialog.mjs:132` | ◐ unit save(); e2e edits no existing item |
| 25 | Menu / menu item → Delete: asked, deleted | N`Main.mjs:453`, `:464` | ✓ site.spec:276 |

## Content editor

| # | Behaviour | neo | test |
|---|---|---|---|
| 26 | Empty state until an item is chosen | N`ContentPanel.mjs:326` | ◐ site.spec:198 (cleared after delete; the empty text not asserted) |
| 27 | The slug follows the title (formatSlug()), parent slug read-only | N`ContentPanel.mjs:339`, `:39` | ◐ site.spec:198; unit formatSlug(); the parent slug's read-only state not asserted |
| 28 | Markdown text (MarkdownField without image upload) | N`ContentPanel.mjs:17` | ✓ site.spec:198 (typed, saved) |
| 29 | Save creates / updates the item, the tree reloads and selects it; Save disabled while unchanged | N`ContentPanel.mjs:415`, N`Main.mjs:255` | ✓ site.spec:198 |
| 30 | Save without a title: an error, the title focused | N`ContentPanel.mjs:415` | ✗ |
| 31 | Unsaved changes: opening another item asks; No keeps the edited item | N`ContentPanel.mjs:361`, N`Main.mjs:239` | ✓ site.spec:198 |
| 32 | A reader sees the item read-only, Save / Advanced / Insert file disabled | N`ContentPanel.mjs:386` | ✗ (needs a second user with read access to a site) |
| 33 | View opens the item on the site (site/content/redirect) | N`ContentPanel.mjs:479` | ✗ (a new browser tab) |
| 34 | Browse files (the site's folder, files/folder/checkModelFolder) and Insert file (`[name](file://path)` links) | N`ContentPanel.mjs:493`, `:514`, `:533` | ✗ (the load mask of siteFolderId(): moduleLoadMasks test) |

Left open (✗): the two new-tab actions (15, 33), the editor drop (13), the empty-title error (30), the reader view
(32, needs a second user with read access to a site), Browse / Insert file (34), the site's Permissions tab (17) and
the phone buttons (5, core).

## Not ported (as in classic)

The HTML editor link / image plugins, the "Site File" / "Site Multifile" custom field types, `ContextMenu.js` and
`ModuleSettingsDialog.js` have no caller in classic either (`PORTING.md`).
