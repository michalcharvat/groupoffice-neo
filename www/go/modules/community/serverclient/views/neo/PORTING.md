# Serverclient: component map 6.8 → 26 → neo

Ported by component, as notes (`notes/views/neo/PORTING.md`, the reference). The module has no GOUI client in 26:
the 26 column is the classic `views/extjs3`.

| 6.8 / 26 ExtJS (`views/extjs3`) | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| — (no `Module.js`: the override is the whole client) | `Index.mjs` (`ModuleRegistry.register`, `onCreateUserDialog`) | |
| `UserOverride.js` (`Ext.override` of `go.users.CreateUserAccountPanel`: "Mailboxes" fieldset, a checkbox per `serverclient_domains` domain, default e-mail, `Serverclient/setMailbox` after the save) | `mailboxes.mjs` `addMailboxesCard()` (a card of the core `GO.users.CreateUserWizard`) | System settings → Users → Create user |

## Decisions

- **A function, not a class**: the override adds fields to the core Create user dialog and hooks its save; no other
  place shows the mailboxes, so there is no reusable component to name.
