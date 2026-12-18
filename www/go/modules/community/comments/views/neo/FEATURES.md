# Comments: feature checklist and e2e coverage

Behaviours of the 26 GOUI client (`views/goui/script`) and their neo code and test, as
`community/notes/views/neo/FEATURES.md`. Made 2026-12-18 (coverage card M07). The comments card, editor, dialog and
link detail are core (`src/detail/CommentsPanel.mjs`, `src/comments/`, card C08); the module registers the labels card
and the Comment detail view. Rows 1-7 are the module's own, rows 8-13 the core parts its spec drives.

Legend: ✓ e2e asserts it through the UI, ◐ part asserted, ✗ no e2e. Test: `views/neo/e2e/comments.spec.mjs`.

| # | behaviour | 26 GOUI | neo | test | |
|---|---|---|---|---|---|
| 1 | The comments card's settings button (administrators) opens the labels | `CommentsPanel.ts` (LabelDialog) | core `CommentsPanel.createTools()` → `#systemsettings/community-comments` | "the labels card …" | ✓ |
| 2 | Labels listed by name with their colour | `LabelDialog.ts` | `view/LabelsPanel.mjs` | "the labels card …": coloured icon | ✓ |
| 3 | Add a label: name and a colour of the palette | `LabelDialog.ts` | `view/LabelDialog.mjs` | "the labels card …": CommentLabel/get | ✓ |
| 4 | Edit a label (double click) | `LabelDialog.ts` | `LabelsPanel` (EntityListPanel) | "the labels card …": renamed | ✓ |
| 5 | Delete a label (⋮, asked) | `LabelDialog.ts` | `LabelsPanel` | "the labels card …" | ✓ |
| 6 | The comment editor shows its labels field once labels exist | `CommentEditor.ts` | core `CommentEditor` | "the labels card …": the next item opened shows it | ✓ |
| 7 | A comment linked to an item opens in a link detail window | `CommentDetail.ts` | `Index.mjs` `detailViews.Comment` | "a comment linked to a note …" | ✓ |
| 8 | Add, edit, delete an own comment (user and administrator) | `CommentsPanel.ts` | core | "add, edit and delete …" | ✓ |
| 9 | Right click on a comment: Edit / Delete, disabled on another's | `CommentList.ts` | core | "a right click on a comment …" | ✓ |
| 10 | Attached files saved with the comment and listed | `CommentEditor.ts` | core | "files attached …" | ✓ |
| 11 | A new task takes a comment, an existing one has no comment field | tasks `TaskDialog.ts` | core `CommentEditor` in tasks | "a new task takes a comment …" | ✓ |
| 12 | Picking labels on a comment and showing them in the list | `CommentEditor.ts` | core `CommentEditor` `labels`, `CommentsPanel` | — | ✗ |
| 13 | Drafts | `CommentEditor.ts` (`section: 'draft'`) | not ported (PORTING.md) | — | ✗ |
