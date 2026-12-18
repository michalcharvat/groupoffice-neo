# Dev: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`, the same as 6.8.

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| — (`scripts.txt` only) | `Index.mjs` (`ModuleRegistry.register` as `community-dev`, `loginPanels.dummy`) | |
| `DummyAuthenticatorPanel.js` (`go.AuthenticationManager.register('dummy', …)`) | `view/DummyLoginPanel.mjs` `GO.community.dev.view.DummyLoginPanel` (core `GO.login.AuthenticatorPanel`) | login, step "dummy" |

## Decisions

- **Name.** neo login steps are named `<Method>LoginPanel` after core `AuthenticatorPanel` (otp: `OtpLoginPanel`),
  so `DummyAuthenticatorPanel` is `DummyLoginPanel`.
- **Registered as `community-dev`**: `dev` is the neo component playground (`views/neo/src/dev`).
