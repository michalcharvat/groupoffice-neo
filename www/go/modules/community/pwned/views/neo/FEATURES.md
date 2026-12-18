# Have I been Pwned: feature checklist and test coverage

Behaviours of the classic client (`views/extjs3`: the fieldset in System settings → Authentication) and neo.
Coverage card M08 (2026-12-18). ✓ e2e through the UI. Spec: `e2e/pwned.spec.mjs`.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | System settings → its card: the text and the checked group (required) | `view/SystemSettingsPanel.mjs` | ✓ |
| 2 | A group picked by name is saved to the module (`enableForGroupId`) | same | ✓ |
| 3 | Passwords of that group are checked against leaked passwords | server | ✗ (server side, needs the haveibeenpwned API) |
