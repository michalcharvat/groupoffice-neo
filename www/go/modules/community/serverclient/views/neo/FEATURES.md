# Serverclient: feature checklist and test coverage

Behaviours of the classic client (`views/extjs3/UserOverride.js`) and neo. Coverage card M08 (2026-12-18).
U unit (`www/views/neo/tests/authAdminModules.test.mjs`). The card needs `serverclient_domains` in config.php and a
second GroupOffice with postfixadmin to make mailboxes, which no card instance has: no e2e.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Create user: a "Mailboxes" card with a checkbox per configured domain, the first checked | `mailboxes.mjs` | U |
| 2 | No configured domains: no card | same | U |
| 3 | The e-mail and recovery e-mail follow the user name in the first checked domain | `setDefaultEmail` | U |
| 4 | After saving: Serverclient/setMailbox with the checked domains and the new password | same | U |
| 5 | A failing domain list or mailbox is reported | same | U (domains) |
