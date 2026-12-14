# Comments: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference).

| 6.8 ExtJS (`views/extjs3`) | 26 GOUI (`views/goui/script`) | neo | Used by (neo) |
|---|---|---|---|
| `Module.js` | `Index.ts` | `views/neo/Index.mjs` (`ModuleRegistry.register`) | |
| `CommentsDetailPanel.js` | `CommentsPanel.ts`, `CommentList.ts` (list, context menu Edit / Delete) | core `views/neo/src/detail/CommentsPanel.mjs` `GO.detail.CommentsPanel` (list; a ⋮ with Edit / Delete on a comment the user may change, by the server's `permissionLevel`: own, or administrators) | core `GO.detail.Panel` (detail panels that list the `comments` card) |
| `Composer.js`, `ComposerFieldset.js` | `CommentEditor.ts` | core `views/neo/src/comments/CommentEditor.mjs` `GO.comments.CommentEditor` (HtmlEditor with mentions + labels as core `GO.form.Chips` over CommentLabel, coloured, shown when labels exist; fields `text` / `labels`, `fieldNames: false` for a form over another entity) | CommentsPanel, CommentDialog, tasks TaskDialog (comment of a new task) |
| `CommentForm.js` | `CommentDialog.ts` (edit a comment) | core `views/neo/src/comments/CommentDialog.mjs` `GO.comments.CommentDialog` (core `GO.form.Dialog`: date, CommentEditor) | CommentsPanel ⋮ Edit, CommentDetail Edit |
| `CommentLinkDetail.js` (a comment opened from a link) | `CommentDetail.ts` (Comment `linkDetail`) | core `views/neo/src/comments/CommentDetail.mjs` `GO.comments.CommentDetail` (core `GO.detail.Panel`: author, date, labels, text, links; Edit, ⋮ Print / Delete), registered as `detailViews.Comment` in `Index.mjs`: a link or a header search result opens it in a `GO.links.LinkDetailWindow` (`links.mjs` `openEntity()`) | links cards, header search |
| `Settings.js`, `LabelGrid.js` (a window behind the comments panel) | `LabelDialog.ts` (a table of labels) | `views/neo/view/LabelsPanel.mjs` (core `GO.systemsettings.EntityListPanel` over CommentLabel; the card's settings button opens it) | System settings → Comments |
| `LabelGrid.js` row editor | `LabelDialog.ts` row | `views/neo/view/LabelDialog.mjs` (name, colour) | LabelsPanel |

## Decisions

- **The comments card is core** like the other detail cards (links, files, history): a detail panel that lists the
  `comments` card shows it when the user has `go:community:comments`. The label icon is one static, `CommentsPanel.labelIconVdom()`,
  which LabelsPanel uses for its column.
- **Labels are a System settings card**, not a window: core EntityListPanel is the list, LabelDialog one label.
- **The editor, dialog and link detail are core** (`src/comments/`), like the card: the card is core and core
  `GO.detail.Panel` lists it, so its editor cannot live in the module. The module only registers the detail view.
- **Labels are a Chips field** (core `GO.form.Chips`, coloured by the label), not GOUI's label button with a list:
  a real form field, so CommentDialog loads and saves it like the text. Hidden while no label exists.
- **Edit and Delete** follow the server (`Comment::internalGetPermissionLevel()`: manage for the author and
  administrators): the ⋮ shows only on such comments (GOUI shows a disabled menu on the others). Delete is core
  `destroyEntities()`.
- **A comment has no module tab**: links and search results open entities without a route in a
  `GO.links.LinkDetailWindow` when a module registers a detail view (classic `links[].linkDetail`); the window's
  "Open" button is hidden then. Comment is offered as a search type again (`linkTypeOptions()`).
- **List display as GOUI CommentList**: a date header per day, the author's photo (a click opens their contact, core
  `lookupPrincipal()`), the user's own comments on the right in the main colour, a tooltip with author, editor and
  changed date, and the e-mail status icon (`mailStatus`, support tickets) in core tone colours. The name and date stay
  above the text (GOUI shows them only in the tooltip). No count badge: GOUI CommentsPanel creates one `hidden` and
  never shows it.
- **Attachments** (GOUI CommentEditor attach button, CommentsPanel "Attach file", CommentList files): core
  `GO.form.AttachmentsField` `attachments` in the CommentEditor below the text (its own add link hidden by CSS); the
  toolbar's `attach` command is a label for its input, the card's "Attach file" is a flat `UploadButton` whose files
  go to `CommentEditor#addFiles()`. The card lists a comment's files under its text (name opens inline, icon downloads);
  CommentDialog loads and saves them, the new task's comment (TaskDialog) sends them.
- **Editor toolbar** is GOUI's (attach, style, bold, mention, italic, underline, strike, code, colours, clear, align,
  lists, indent, link) without image and source edit; labels stay a Chips field (see above), not a toolbar button.
- Not ported: drafts (`section: 'draft'`, GOUI Send).
- e2e: `views/neo/e2e/comments.spec.mjs` (add / edit / delete as user and administrator, link detail, task comment).
