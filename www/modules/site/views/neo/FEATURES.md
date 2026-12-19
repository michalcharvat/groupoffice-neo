# Website Manager (site): feature checklist and test coverage

`PORTING.md` maps components; this file lists **behaviours** and says which test proves each. Made 2026-12-18 (coverage
card M09) by reading classic `views/Extjs3` (`MainPanel.js`, `SiteTreePanel.js`, `treenodes/*`, `ContentPanel.js`,
the dialogs) and the neo views, then finding a test for each. Line numbers as of that date.

**Result (34 behaviours; since the follow-up card of 2026-12-19 every dialog is filled through its fields):**

| | rows | share |
|---|---|---|
| neo code present | 34 | 100 % |
| e2e asserts it through the UI (✓) | 20 | 59 % |
| e2e touches it partly, or only a unit test proves the logic (◐) | 14 | 41 % |
| no test (✗) | 0 | 0 % |

The site spec needs the `defaultsite` module installed (site/content/* read the site's templates through the site's
module); without it the spec skips with that reason. Sites can't be deleted (no `site/site/delete`), so the spec reuses
one site, "e2e site", and makes it on the first run.

Legend: ✓ the e2e test does it like a user (clicks, typing) and asserts component state and the server's end state;
◐ partly asserted, or only a unit test covers it; ✗ no test.
Paths: `N` = `views/neo/view/`; specs `views/neo/e2e/site.spec.mjs` (`site.spec:<line>`), unit
`www/views/neo/tests/siteTree.test.mjs`. Dialog fields are typed and their options picked like a user (`fillDialog()`
in the spec), then the dialog's Save button. The spec needs `defaultsite` installed (a card clone may not have it).

## Entry point, layout

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Capability `go:legacy:site`, route `#site` opens the Website Manager | `Index.mjs:7` | ✓ site.spec:198 (openModule) |
| 2 | Tree west with the readable sites, each with "Content" and "Menu's" | N`SiteTree.mjs:114`, `:127` | ✓ site.spec:198 |
| 3 | Refresh button reloads the tree | N`Main.mjs:231` | ◐ site.spec:232 (the tree's `reload()`, not the button) |
| 4 | Cheat sheet east: help button shows it with the Markdown examples (site/site/cheatSheet, as text), × hides it | N`Main.mjs:167`, `:183` | ◐ site.spec:198; the shown text not compared with the examples |
| 5 | Phone: show-west / hide-west buttons | N`Main.mjs:84`, core ModulePanel | ✓ site.spec:721 (phone viewport: show-sidebar shows the tree, a content item the editor, close-sidebar the editor) |

## Tree

| # | Behaviour | neo | test |
|---|---|---|---|
| 6 | Node ids of the server parsed into site / type / model id | N`SiteTree.mjs:12` | ◐ unit "parses the server node ids" |
| 7 | Icons per node type, folders as folders, a site refuses drops, a menu item with children loads them on expand | N`SiteTree.mjs:127` | ◐ unit toNode() (both tests) |
| 8 | Expanded nodes saved per user (site/site/saveTreeState) and kept after a reload | N`SiteTree.mjs:160` | ◐ site.spec:232 (caret, reload, still expanded); a reload keeps the expanded ids in the client too; the server state not read back |
| 9 | Click on a content item opens it in the editor | N`Main.mjs:239`, N`SiteTree.mjs:178` | ◐ site.spec:232 (row click); the click is answered No at the unsaved-changes question |
| 10 | Drag a content item / menu item between its siblings: the parent's new order saved (site/site/treeSort) | N`SiteTree.mjs:193` | ◐ unit onTreeDrop() (orders for before / after / on, collapsed parent loaded first); no e2e drag |
| 11 | Drag a content item onto a menu or menu item: asked, a menu item made from it (site/menuItem/createFromContent) | N`SiteTree.mjs:193`, N`Main.mjs:480` | ◐ unit onTreeDrop() fires contentToMenu; the confirm and the server call ✗ |
| 12 | Drops across sites, on another kind of parent, or without write permission do nothing | N`SiteTree.mjs:193` | ◐ unit "refuses drops …" |
| 13 | Drag a content item from the tree onto the editor text: a `[title](slug://slug)` link at the cursor | N`ContentPanel.mjs:231` | ✓ site.spec:455 (dragged with the mouse, the link in the text and saved; the place at the cursor not asserted) |

## Node menus

| # | Behaviour | neo | test |
|---|---|---|---|
| 14 | Menus offer changes only with write permission on the site, Delete only with delete permission (classic offered all and showed the server's error) | N`Main.mjs:195`, `:226`, `:296` | ◐ site.spec:198 (administrator: the full menus per node type); unit nodeMenu() for read / write / delete levels; the levels below write: unit nodeMenu() |
| 15 | Site → View opens the site's front page in a new tab | N`Main.mjs:296`, `:345` | ✓ site.spec:429 (the new tab's URL) |
| 16 | Site → Properties: SiteDialog saves the site's fields (site/site/submit) | N`SiteDialog.mjs:38`, `:87` | ✓ site.spec:387 (base path typed and saved, restored) |
| 17 | Site Properties → Permissions tab (the site's ACL) | N`SiteDialog.mjs:81`, core legacyAcl | ✓ site.spec:506 (a group checked on the tab, saved, in the ACL; removed again) |
| 18 | Content folder / item → Add content: an empty item (child of the item) in the editor | N`Main.mjs:353`, N`ContentPanel.mjs:269` | ✓ site.spec:232 |
| 19 | Content item → Delete content: asked, deleted, gone from the tree, the editor cleared when it showed it | N`Main.mjs:414`, `:437` | ✓ site.spec:232 |
| 20 | Delete of an item with sub items is refused with a notice, nothing asked | N`Main.mjs:414` | ✓ site.spec:232 (content), site.spec:312 (menu item) |
| 21 | Content item → Advanced options / editor "Advanced options": ContentDialog saves templates and meta (site/content/update) | N`ContentDialog.mjs:46`, `:155` | ◐ site.spec:232 (editor button, Meta tab, meta title typed and saved); the templates not changed |
| 22 | Menu's → Add menu, menu → Properties: MenuDialog creates / renames (site/menu/create, update) | N`MenuDialog.mjs:35`, `:61` | ✓ site.spec:312 (label and slug typed, renamed) |
| 23 | Menu / menu item → New item: MenuItemDialog with label, URL, content, target; under an item its parent preset | N`MenuItemDialog.mjs:57`, `:132` | ✓ site.spec:312 (content and target picked and saved, parent preset and saved) |
| 24 | MenuItemDialog posts every field of a new item, only the changed ones of an existing item | N`MenuItemDialog.mjs:132` | ◐ unit save(); e2e edits no existing item |
| 25 | Menu / menu item → Delete: asked, deleted | N`Main.mjs:453`, `:464` | ✓ site.spec:312 |

## Content editor

| # | Behaviour | neo | test |
|---|---|---|---|
| 26 | Empty state until an item is chosen | N`ContentPanel.mjs:326` | ◐ site.spec:232 (cleared after delete; the empty text not asserted) |
| 27 | The slug follows the title (formatSlug()), parent slug read-only | N`ContentPanel.mjs:339`, `:39` | ◐ site.spec:232; unit formatSlug(); the parent slug's read-only state not asserted |
| 28 | Markdown text (MarkdownField without image upload) | N`ContentPanel.mjs:17` | ✓ site.spec:232 (typed, saved) |
| 29 | Save creates / updates the item, the tree reloads and selects it; Save disabled while unchanged | N`ContentPanel.mjs:415`, N`Main.mjs:255` | ✓ site.spec:232 |
| 30 | Save without a title: an error, the title focused | N`ContentPanel.mjs:415` | ✓ site.spec:487 (the error notice, the title focused, nothing created) |
| 31 | Unsaved changes: opening another item asks; No keeps the edited item | N`ContentPanel.mjs:361`, N`Main.mjs:239` | ✓ site.spec:232 |
| 32 | A reader sees the item read-only, Save / Advanced / Insert file disabled | N`ContentPanel.mjs:386` | ✓ site.spec:552 (the user's group given the module and read access to the site: fields read-only, Save / Advanced / Insert file disabled, View enabled, the node menu only View) |
| 33 | View opens the item on the site (site/content/redirect) | N`ContentPanel.mjs:479` | ✓ site.spec:429 (the new tab ends on the item's page) |
| 34 | Browse files (the site's folder, files/folder/checkModelFolder) and Insert file (`[name](file://path)` links) | N`ContentPanel.mjs:493`, `:514`, `:533` | ✓ site.spec:644 (the file browser rooted at the site's folder; a file of it picked, its link in the text); the load mask: moduleLoadMasks test |

Left open: nothing without a test; the ◐ rows say what is only partly asserted.

## Not ported (as in classic)

The HTML editor link / image plugins, the "Site File" / "Site Multifile" custom field types, `ContextMenu.js` and
`ModuleSettingsDialog.js` have no caller in classic either (`PORTING.md`).
