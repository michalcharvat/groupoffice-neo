# neo: Neural Link (agents in the running app)

The Neural Link is neo.mjs's MCP bridge into a running app: an agent reads and changes the component tree,
vdom/vnode, stores, state providers and styles of the App worker live, without a reload. Tobias Uhlig (neo.mjs)
recommends it as the main way for agents to try things out and to turn their journeys into Playwright tests.

## Setup

- **MCP server:** the npm package `neo-neural-link` (no neo-agent-brain checkout needed). Register it once:
  `claude mcp add neural-link -- npx -y neo-neural-link` (Codex: `codex mcp add neural-link -- npx -y neo-neural-link`).
  It is loaded at session start, so start a new session after registering. It listens on `ws://127.0.0.1:8081`;
  another port: Claude `-e NEO_NL_PORT=<port>`, Codex `--env NEO_NL_PORT=<port>` (both before `--`), and
  `neuralLinkUrl: 'ws://127.0.0.1:<port>'` in the app config.
- **App side:** `useAiClient` in `www/go/core/webclient/Neo.php` (`Neo.config`), on only when the installation's
  config has both `$config['debug'] = true;` and `$config['neuralLink'] = true;` (default false; `neuralLink`
  must be the boolean `true`, a string such as `"false"` from an environment-built config stays off). The dev
  instance has it in `go-docker/rendered/config.go26neo.php`.
- **Connect order:** the App worker tries on boot, then 4 retries (1, 2, 4, 8 s) and stops. Starting the bridge
  later does not wake an idle worker; a focus/visibility change of a GO window tries once more, but only 16 s or
  more after the last attempt (an earlier one does nothing and schedules nothing), otherwise reload.
  The App worker is shared: after changing the config, close ALL GO tabs and popups, a reload of one tab reuses
  the running worker and its old config.
- Check: the `healthcheck` tool lists the `go` session; `get_component_tree` starts at `GO.view.Viewport`.
  `sessions: []` with `bridge.connected: true` means the bridge runs but no GO tab is open (or the worker gave up
  retrying): open or reload GO.

## Why its own switch, and only with `debug`

Whatever listens on 127.0.0.1:8081 on the machine running the browser can drive the App worker with the logged-in
user's session (`call_method`, `patch_code`, `set_instance_properties`). `environment` is always `development`
in GO, so the `useAiClient: 'development'` form would switch it on for every installation, and `debug` alone is
not enough because production installations switch it on to troubleshoot.

The gate covers the GO entry point only. Some neo.mjs examples under `views/neo/node_modules/neo.mjs/examples/`
(56 of 206 in 14.0.0, e.g. `examples/button/base`) ship their own `neo-config.json` with `useAiClient: true` and
are served from the GO origin (HTTP 200 on the dev instance), so an installation that deploys `node_modules`
exposes them regardless of this switch.

## Verified (2026-11-27, neo.mjs 14.0.0, neo-neural-link 1.0.0)

- Works with GO's shared App worker (`useSharedWorkers`): the session reports `isSharedWorker: true`.
- `query_component` with `{selector: {ntype: 'button'}, rootId}` returns `{className, id, properties}`; the asked
  properties are under `properties`.
- `set_instance_properties` on a `GO.button.Button` updated the DOM immediately.
- Headless: Playwright on `http://localhost:8027`, login by POST `/api/auth.php` with the
  credentials from `www/views/neo/test/credentials.local`, then reload; the worker connects within a second.

## Playwright tests (`www/views/neo/e2e/`, since 2026-12-06, neo.mjs 14.1.0)

neo browser tests live in this repository, next to the client: `www/views/neo/e2e/` (`*.spec.mjs`, config
`e2e/playwright.config.mjs`, `@playwright/test` is a devDependency of `www/views/neo`). Not in the untracked
ExtJS runner `~/Projects/groupoffice26/tests/e2e`: its role setup logs in to the classic UI, and neo.mjs's
helpers must import `@playwright/test` from `www/views/neo/node_modules` (ES modules ignore `NODE_PATH`).

- **Run:** from `www/views/neo` (after `npm install`; headless Chromium: `npx playwright install chromium`):

  ```sh
  # run the neo browser tests against a card's go-cards instance (its port from go-card.sh up), max 3 runs at a time
  ~/.claude/scripts/e2e-slot.sh env GO_URL=http://localhost:8030/ NEO_CREDENTIALS=/Users/mcharvat/Projects/groupoffice26-neo/www/views/neo/test/credentials.local npm run e2e
  ```

  `GO_URL` defaults to `http://localhost:8027/`; the config refuses any host but `localhost` (the tests send
  real credentials; the license refuses `127.0.0.1` anyway).
  `NEO_CREDENTIALS` defaults to `www/views/neo/test/credentials.local`, which only the main checkout has (not in
  git), so a card worktree points at the main checkout's file. It logs in as `username`/`password` (neotest).
- **How it works** (`e2e/neuralLink.mjs`): neo.mjs ships the fixture in
  `node_modules/neo.mjs/test/playwright/dedicatedWorkerNeuralLink.mjs` (`runDedicatedWorkerNeuralLink`). With
  `Neo.config.allowAiClientInTests` the App worker loads the Neural Link services without a WebSocket (no bridge,
  no MCP server, `useAiClient` is not consulted), and the test calls them through
  `Neo.ai.Client#handleTestRequest` with its own `{agentId, sessionId}` pair. Playwright does not list
  SharedWorkers, so neo.mjs attaches GO's shared App worker through a browser CDP session (Chromium only). neo.mjs
  sets the flag by routing `neo-config.json`; GO prints `Neo.config` into the page (`Neo.php`), so our fixture
  routes the page document and adds `"allowAiClientInTests":true` there. The server never sends it.
- **Write a test:** import from `go-neo-e2e` (the fixture `e2e/neuralLink.mjs`; alias in `e2e/tsconfig.json`,
  which the config passes to Playwright, so a spec in any folder needs no relative path), call `login(page)` (the
  login form; with a `/api/auth.php` session and `goto('/')` the first tree read still showed the login view),
  then `const app = await neuralLink.connectToApp('go')`. `login(page, credentials('admin_'))` logs in as
  the administrator of the credentials file (`admin_username` / `admin_password`), e.g. for the Dev module. `app` has the `nlApp` methods (`getComponent(id,
  properties)` with dotted paths such as `store.count`, `queryComponent(selector, properties)`, `callMethod(id,
  method, args)`, `setProperties`, `inspectStore`, `setRoute`, ...; list in `dedicatedWorkerNeuralLink.mjs`,
  `buildAppConnectionSurface`). Helpers in `neuralLink.mjs`, all return ids or plain JSON:
  `openModule(app, 'notes')` (routes, waits until the shell shows that hash with no route running, and returns the view that shows the module: its tab,
  or the sf/workspaces panel the route went to, in the shown workspace or, without a tab, in another open one;
  specs must not assume a tab, the dev users keep their workspaces), `routeTo(app, route)` (routes like the address bar
  and waits until the shell has handled it, `navCount` up and no `routesRunning`; the module's view, or null when the
  shell refused the route: the negative check of a user without access; then it also waits until the shell has put
  the address back; give the canonical route, an alias the shell rewrites counts as refused), `component(app, selector, {rootId})`
  (waits; scope references to a view: `{reference: 'grid'}, {rootId: viewId}`), `records(app, id)` (the store's
  records; a record holding a function, e.g. a menu item's handler, is read field by field over the model's fields,
  the functions left out, because neo's `Record#toJSON()` clones), `clickRow(page, app, gridId, recordId)` (a row's
  DOM carries its store index `data-row-id`, not the record id; the row must be rendered, so search the list down first),
  `searchToolbar(page, app, siblingId, text)` (the search icon of the toolbar that holds `siblingId`, types, Enter; use it
  instead of calling a view's `onSearch()`), `openDetail(app, 'notes/note/5')`,
  `saveDialog(app, className, values, page)` (fills a `GO.form.Dialog`, clicks Save, waits for it to close; without
  `page` it calls `submit()`, which a feature checklist counts as a method call, not the control), `confirm(app)`
  (answers `GO.view.ConfirmDialog` by its `answer`, not a button), `openSystemSettings(app, card)` / `openMyAccount(app)` (the dialog's id),
  `mainViewExtension(app, property)` (`{mainId, path}` of the main view extension that has the data property `property`, e.g.
  sf/workspaces `saveQueue`; read it as `app.getComponent(mainId, [path + '.workspaces.length'])`), `until(fn,
  message)`, `jmap(page, calls)`, `apiSession(baseURL, credentials())` (a second user's session over
  `/api/auth.php` for two-user specs: `call(methodCalls)` as `jmap()`, `legacy(route, params, method)` for
  `index.php?r=…`, `userId`, `dispose()` logs it out; `{userAgent}` as third argument names its client), the
  `apiSessions` fixture (`await apiSessions(user)`: one such session per user and test, shared with the hooks and
  logged out after them; use it instead of an `/api/auth.php` login per legacy call, which leaves a token each time),
  `cleanUp(page, entity, property, prefix, {filter})` (`filter` replaces `{text: prefix}` for an entity without a
  text filter, `{}`, where a numeric part of the prefix would be read as an id, or narrows it, `{mine: true}`).
  A Map arrives empty over the Neural Link (JSON): read `getComponent(id, ['path.size'])` and
  `callMethod(id, 'path.get', [key])` (`callMethod` takes a dotted method path). Click a component like a user with
  `page.locator('#' + id).click()`. Examples: the specs in `community/{notes,addressbook,tasks}/views/neo/e2e/` and
  `e2e/harness.spec.mjs` (the helpers themselves).
- **Run settings** (`e2e/playwright.config.mjs`): traces and screenshots go to `e2e/test-results/<GO_URL port>/`, so
  runs against other card containers at the same time keep theirs (`--output <dir>` for two runs on one port).
  Chromium starts with a fake camera and microphone and allows `getUserMedia()` without asking
  (`--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`) for a real WebRTC call.
  `login()` waits for the header avatar (`.go-header-avatar`): the hidden login view's password field can still
  count as visible (neoadmin).
- **Specs of modules:** the runner also takes every `views/neo/e2e/*.spec.mjs` under `www/go/modules` (project
  `modules`) and under each folder in `NEO_E2E_MODULES` (colon separated). An amd/sf module keeps its specs in
  its own repository at `<module>/views/neo/e2e/<name>.spec.mjs`, importing `go-neo-e2e`, and runs them with
  `NEO_E2E_MODULES=/Users/mcharvat/Projects/groupoffice26-neo-amd` (or `-neo-sf`).
- **Gotchas:** a module's view can exist twice (the Workspace keeps its own, mounted): take it from
  `openModule()`, not from a global `queryComponent()`. `callMethod()` waits for the method's promise: a method
  that awaits a confirm dialog (`deleteContacts()`) never returns before the answer, so start it, `confirm(app)`,
  then await it. The tasks view remembers the user's schedule ("Today" hides a task without dates).
  `depth` of `get_component_tree` counts the root as level 1 (depth 1 has no `items`). After login
  the `GO.view.LoginView` stays in the Viewport, hidden; `GO.view.MainView` is added next to it. The fixture
  releases the CDP session when the page loads a new document (not on a hash change), so connect after the page
  has loaded, and connect again after a full reload. neo.mjs's `test/playwright` helpers are not public API: check `e2e/` after a neo.mjs
  upgrade.
- **Checked:** without the injected flag the first call fails with "handleTestRequest needs
  config.allowAiClientInTests".

## During card work

- To look around, try a change live or find the component behind a bug, use the `neural-link` MCP tools against
  the dev instance or the card container (setup above; needs `debug` and `neuralLink` in that config and a GO tab
  open in a browser on the same machine).
- The card's browser check is a spec run against the card container: `docs/neo-testing.md`.

## Not done yet

- `neo-agent-skills` is not installed: it is the toolkit for contributing to neo.mjs itself and its AGENTS.md
  rules (ticket IDs, `add_memory`, its own PR flow) clash with ours.
