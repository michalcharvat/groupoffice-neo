# Multi instance: feature checklist and test coverage

Behaviours of the classic client (`views/extjs3`: MainPanel, InstanceDialog, AllowedModulesPanel) and neo. Coverage
card M08 (2026-12-18). ✓ e2e through the UI, U unit (`www/views/neo/tests/authAdminModules.test.mjs`), ✗ not tested.
Spec: `e2e/multi_instance.spec.mjs`. A card instance can't make an instance (its own database and
`/etc/groupoffice` folder): row actions are unit tests.

| # | Behaviour | neo | test |
|---|---|---|---|
| 1 | Route `#multi_instance`: the instances list, enabled ones by default | `view/Main.mjs` | ✓ |
| 2 | "Show disabled" and "Show trials" toggle their filters | `toggleFilter` | ✓ |
| 3 | Search with GO's "name: value" filters (adminEmail, isTrial …) | `onSearch` | ✓ |
| 4 | Without a selection edit, login, (de)activate, e-mail and delete wait; one selected enables all, several only e-mail and delete | `onSelectionChange` | ✓ (none); U |
| 5 | Edit (button, double click) opens the dialog; the list reloads after saving | `edit` | ◐ Add only |
| 6 | Login as administrator: a malformed host name is refused before a token exists; the token is posted to the instance | `loginAsAdmin` | ◐ U (malformed); posting the token needs an instance |
| 7 | (De)activate the selected instance | `toggleEnabled` | U |
| 8 | "E-mail selected": the administrators' addresses, each once | `emailSelected` | U |
| 9 | Delete the selected instances, confirmed | core destroyEntities | ✗ (needs an instance) |
| 10 | ⋮ "Download site config" | Main menu | ✓ |
| 11 | Dialog: host name required, fixed once saved; trial, quota in GB, maximum users | `view/InstanceDialog.mjs` | ✓ (new); U (GB, fixed host) |
| 12 | Modules card: "Save the instance first"; after the first save the allowed modules, sorted, the changed list saved | same | ✓ (empty); U |
| 13 | A new instance stays open on its modules after the first save, an edited one closes | `afterSave` | U |
