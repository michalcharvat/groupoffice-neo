# Dev: feature checklist and coverage

Behaviours of the classic client (`views/extjs3`, the same in 6.8 and 26) and their neo code and test, as
`community/notes/views/neo/FEATURES.md`. Made 2026-12-18 (coverage card M07).

Legend: ✓ e2e asserts it through the UI, ◐ part asserted or a unit test only, ✗ no test. Unit test:
`www/views/neo/tests/devLoginPanel.test.mjs`.

| # | behaviour | classic | neo | test | |
|---|---|---|---|---|---|
| 1 | The dummy authenticator's login step is found by its id `dummy` | `DummyAuthenticatorPanel.js` (`go.AuthenticationManager.register('dummy')`) | `Index.mjs` `loginPanels.dummy` | devLoginPanel.test | ◐ |
| 2 | The step says "Enter 'dummy' to pass." and asks for a required code, sent as the authenticator's `code` | `DummyAuthenticatorPanel.js` | `view/DummyLoginPanel.mjs` | devLoginPanel.test | ◐ |

No e2e: the authenticator is registered on the server only when `DummyAuthenticator::register()` in `Module.php` is
uncommented (it applies to every user, `isAvailableFor()` is true), and the login's `api/auth.php` calls run in the
App SharedWorker, which Playwright's `route()` does not intercept. Steps, Next and Cancel of any authenticator are
core (`GO.login.AuthenticatorPanel`, `loginFlows.spec`).
