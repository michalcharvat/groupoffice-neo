# E-mail favorites: component map 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`; 6.8 has no emailfavorites.

| 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `Module.js` | `Index.mjs` (`ModuleRegistry.register`, an `emailTreeSections` section of the e-mail client, docs/neo-email-module.md) | |
| `EmailClientOverride.js` (`Ext.override` of `GO.email.EmailClient`: a favourites grid above the account tree, its menu, drop of messages on a favourite) | `view/favorites.mjs` `nodes()`, `rowMenu()` (section nodes of the core e-mail `AccountTree`; a node with `accountId` + `mailbox` is a drop target there) | e-mail AccountTree |
| `MailboxContextMenuOverride.js` ("Add to favorites" in the folder menu) | `view/favorites.mjs` `folderMenuItems()` | e-mail folder menu |
| `FavoritefolderDialog.js` (one required "Name" field) | `view/FavoritefolderDialog.mjs` `renameFavorite()` over the e-mail module's `GO.legacy.email.PromptDialog` | favorites rowMenu "Rename" |

## Decisions

- **Favourites are tree nodes, not a grid**: the e-mail client's section extension point shows them in the account
  tree with the folders' look (unread count, drop of messages), so no own grid component.
- **The rename dialog is the e-mail module's PromptDialog** (one named text field), opened through
  `renameFavorite()`; no own form class for one field.
