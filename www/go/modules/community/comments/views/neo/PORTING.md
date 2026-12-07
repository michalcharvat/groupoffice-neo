# Comments: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference).

| 6.8 ExtJS (`views/extjs3`) | 26 GOUI (`views/goui/script`) | neo | Used by (neo) |
|---|---|---|---|
| `Module.js` | `Index.ts` | `views/neo/Index.mjs` (`ModuleRegistry.register`) | |
| `CommentsDetailPanel.js`, `Composer.js` | `CommentsPanel.ts`, `CommentList.ts`, `CommentEditor.ts` | core `views/neo/src/detail/CommentsPanel.mjs` `GO.detail.CommentsPanel` (list, editor with mentions, labels; the editor is no component of its own yet) | core `GO.detail.Panel` (detail panels that list the `comments` card) |
| `CommentForm.js` | `CommentDialog.ts` (edit a comment) | — not ported yet: the neo card adds comments, it does not edit or delete them | |
| `CommentLinkDetail.js` (a comment opened from a link) | `CommentDetail.ts` (Comment `linkDetail`) | — not ported yet: neo has no route to open a comment (`links/linkTypes.mjs`: Comment is a search type only) | |
| `ComposerFieldset.js` (a comment typed in the tasks TaskDialog) | `CommentEditor.ts` (also embedded by the 26 ExtJS tasks `TaskDialog.js`, and by `CommentDialog.ts`) | — not ported yet: the neo TaskDialog has no comment field (tasks `ContinueTaskDialog` has a plain one of its own); a reusable neo comment editor would serve it and comment editing | |
| `Settings.js`, `LabelGrid.js` (a window behind the comments panel) | `LabelDialog.ts` (a table of labels) | `views/neo/view/LabelsPanel.mjs` (core `GO.systemsettings.EntityListPanel` over CommentLabel; the card's settings button opens it) | System settings → Comments |
| `LabelGrid.js` row editor | `LabelDialog.ts` row | `views/neo/view/LabelDialog.mjs` (name, colour) | LabelsPanel |

## Decisions

- **The comments card is core** like the other detail cards (links, files, history): a detail panel that lists the
  `comments` card shows it when the user has `go:community:comments`. The label icon is one static, `CommentsPanel.labelIconVdom()`,
  which LabelsPanel uses for its column.
- **Labels are a System settings card**, not a window: core EntityListPanel is the list, LabelDialog one label.
- **Open gaps** (behaviour of the classic client neo lacks, not part of this port): editing and deleting a
  comment (GOUI CommentList menu, own comments or administrators), the comment field of a new task (a reusable
  comment editor, GOUI `CommentEditor`) and opening a comment from a link (GOUI `CommentDetail`).
