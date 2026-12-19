# E-mail: feature checklist and e2e coverage

`PORTING.md` maps components; this file lists **behaviours** of the classic client (26 ExtJS) and neo, and the test
that asserts each. Coverage card M05 (`docs/neo-test-coverage.md`), started 2026-12-18; the rows marked ✗ are the
open work of that card (handoff on the board).

Legend: ✓ an e2e test asserts it through the UI and the server's end state; ◐ part of it, or the test calls a
method instead of the control; ✗ no test yet.

Test setup: the specs work on the Dovecot of `e2e/dovecot/` (container `go-dovecot`, started by
`e2e/emailE2e.mjs ensureDovecot()`: IMAP with ACL, quota, SORT, real TEXT search, ManageSieve), each test in an
e-mail account of its own on a fresh login; mail goes out through the shared go-mailpit. GreenMail (the dev account)
has no ACL, quota or ManageSieve and fails folder renames.

## Message list (`view/Main.mjs`, `view/MessagesGrid.mjs`, `view/AccountTree.mjs`)

| # | behaviour | test | |
|---|---|---|---|
| 1 | A click on an account in the tree opens it, a click on its INBOX lists the messages, the title shows "<n> messages" | emailMessages: "the INBOX lists the messages ..." | ✓ |
| 2 | A click on a message shows it in the message pane and puts `#email/<account>/<mailbox>/<uid>` in the address | emailMessages: "the INBOX lists ..." | ✓ |
| 3 | Opening a message marks it read, on the server too (not with "Do not automatically mark emails as read") | emailMessages: "the INBOX lists ..." (the setting: ✗) | ◐ |
| 4 | "Show unread" and "Show flagged" filter the list, again off shows all | emailMessages: "the message menus ..." | ✓ |
| 5 | Row menu (right click): Move email to... picks a folder, the message moves on the server and leaves the list | emailMessages: "the message menus ..." | ✓ |
| 6 | Delete in the toolbar moves the selected message to the Trash on the server | emailMessages: "the message menus ..." | ✓ |
| 7 | Multi select toolbar: mark read / unread, flag, move, delete | emailMessageActions: "the multi select toolbar ..." | ✓ |
| 8 | Copy email to..., Forward as attachment, Move to spam / Not spam, Add senders to To / CC / BCC | emailMessageActions: "the row menu ..." (Add senders: CC only) | ◐ |
| 9 | Search: field type, current / all folders, Advanced search dialog, Reset, Move all / Delete all, label filter | emailMessageActions: "search by field ..." ("Any field" searches the headers only without the server's XFTS, `MessageController::allowFTS()`; Move all, label filter: ✗) | ◐ |
| 10 | Double click: drafts and sent items open in the composer, other mail in a window | emailMessageView: "a draft opens in the composer ..." (sent items: ✗) | ◐ |
| 11 | Tree menus: account (properties, folders, refresh) and folder (add, rename, move, delete, empty, mark all read, share, move old mail) | emailMessageActions: "folder menus ..." (add, rename, mark as read, empty, delete); emailAccountFolders (Subscribe to folders, Share); account Properties: sieveFilters, smimeCertificates (move folder, move old mail, refresh: ✗) | ◐ |
| 12 | Unread counts in the tree and the module badge follow reading; quota under the tree | — | ✗ |
| 13 | Phone: slim toolbar, swipe right replies / forwards, swipe left read / unread (Delete only shown, not used) | email.spec "email on a phone" | ◐ |

## Message view (`view/message/*`)

| # | behaviour | test | |
|---|---|---|---|
| 20 | Header (from, to, subject, date), HTML body, attachments listed | emailMessages: "the INBOX lists ..." (sender, body, attachment; to / subject / date not asserted) | ◐ |
| 21 | "More" menu: Mark as unread, Add flag (server flags) | emailMessages: "the message menus ..." | ✓ |
| 22 | Reply: composer with "Re:", the sender as To, the quoted text; Send delivers it, keeps a copy in Sent, marks the original answered | emailMessages: "Reply sends ..." | ✓ |
| 23 | Reply all, Forward, Edit draft, Show plain text / HTML, Print, View source, Download as file | emailMessageView: "header, Reply all, Forward ..." and "a draft opens ..." (Print: ✗) | ◐ |
| 24 | Address menu of a sender (compose, search, add to contact), attachment menu (open, save to files), attached messages | — | ✗ |
| 25 | Read notification request, blocked external images, labels | — | ✗ |

## Composer (`view/composer/*`)

| # | behaviour | test | |
|---|---|---|---|
| 30 | Images: upload and "Add from GroupOffice"; "Add from item" offers only items with a files folder | email.spec | ✓ |
| 31 | Unknown recipients dialog after sending: add to a new or an existing contact | email.spec (pickers only) | ◐ |
| 32 | New message: To / CC / BCC, alias, HTML / plain text, templates, save draft, auto save, close asks to save | emailComposer (To, CC, priority, save draft, send); emailTemplates (template); emailMessageActions "the row menu ..." (close asks: Save draft / Discard) (BCC, alias, plain text, auto save: ✗) | ◐ |

## Accounts (`view/account/*`)

| # | behaviour | test | |
|---|---|---|---|
| 40 | Accounts dialog: Add opens the account dialog with defaults (a name; the user's own values not compared); Save of a new account keeps the dialog open ("The account was created ...") with the server values stored | emailAccounts: "add an account in the dialog ..." | ✓ |
| 41 | FIXED here: with the sieve module installed the new account's required sieve port was empty and the account could not be saved; it starts with config sieve_port / sieve_usetls (Account defaultAttributes through email/account/clientSettings; tested with the defaults 4190 and TLS, a non-default config is not) | emailAccounts: "add an account ..." | ✓ |
| 42 | Aliases card: Add saves an alias, listed and on the server | emailAccounts: "add an account ..." | ✓ |
| 43 | Accounts list: search, row Delete asks first and removes the account | emailAccounts: "add an account ..." | ✓ |
| 44 | Filters (without sieve), labels, subscriptions (FoldersDialog), folder properties, IMAP ACL (share), move old mail, permissions card | emailAccountFolders (subscriptions, IMAP ACL); sieve filters: sieve FEATURES.md (filters without sieve, labels, folder properties, move old mail, permissions: ✗) | ◐ |

## Other

| # | behaviour | test | |
|---|---|---|---|
| 50 | Templates (grid, dialog, groups, picker and default template in the composer) | emailTemplates: "add a template in My account ..." (groups, default template: ✗) | ◐ |
| 51 | Start page portlet and its folder dialog | — | ✗ |
| 52 | My account → e-mail settings; Synchronization account picker | email.spec (fails on the card: the Synchronization tab, e2e triage card) | ◐ |
