# Sieve: feature checklist and e2e coverage

`PORTING.md` maps components; this file lists **behaviours** of the classic client (26 ExtJS) and neo, and the test
that asserts each (coverage card M05, `docs/neo-test-coverage.md`). Legend as in the e-mail module's `FEATURES.md`:
✓ an e2e test asserts it through the UI and the server's end state; ◐ part of it; ✗ no test yet.

The specs run on the Dovecot of the e-mail module's `e2e/dovecot/` (ManageSieve on 4190 without TLS), each test in
an e-mail account of its own. `tests/sieveUtil.test.mjs` (mocha) covers the option lists and rule texts of `util.mjs`.

| # | behaviour | test | |
|---|---|---|---|
| 1 | The account dialog shows the Filters and Out of office cards when the server supports sieve; its Filters card replaces the e-mail module's own | sieveFilters: both tests | ✓ |
| 2 | Filters: Add opens the rule dialog; a criterium (Subject contains) and an action (move to a folder) are saved in the active script, listed; Delete asks and removes the rule on the server | sieveFilters: "a rule with a criterium and an action ..." | ✓ |
| 3 | Rules: enable / disable, order (drag), edit an existing rule, "stop" after a rule, other tests and actions (size, header, reject, redirect, flag) | — | ✗ |
| 4 | Scripts: pick another script set, activate it (`activeScriptChange` reloads Out of office) | — | ✗ |
| 5 | Out of office: switched on with a message, saved with the account, read back from the server's script | sieveFilters: "Out of office is switched on ..." (the subject: ✗) | ✓ |
| 6 | Out of office: start / end date, days between replies, addresses | — | ✗ |
| 7 | Server card: the account's sieve port and TLS, defaults from the config for a new account | emailAccounts (e-mail module, row 41) | ◐ |
