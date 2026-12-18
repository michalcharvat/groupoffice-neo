# E-mail favorites: feature checklist and e2e coverage

`PORTING.md` maps components; this file lists **behaviours** of the classic client (26 ExtJS) and neo, and the test
that asserts each (coverage card M05, `docs/neo-test-coverage.md`). Legend as in the e-mail module's `FEATURES.md`:
✓ an e2e test asserts it through the UI and the server's end state; ◐ part of it; ✗ no test yet.

| # | behaviour | test | |
|---|---|---|---|
| 1 | A folder's menu "Add to favorites" lists it in the starred section on top of the e-mail tree | emailFavorites | ✓ |
| 2 | A click on a favorite opens its folder | emailFavorites | ✓ |
| 3 | The favorite's menu renames it and deletes it (asks first) | emailFavorites | ✓ |
| 4 | The folder's menu then offers "Remove from favorites" | emailFavorites | ✓ |
| 5 | Unread counts on the favorites; dropping messages on a favorite moves them | — | ✗ |
