import {test as base, expect, request} from '@playwright/test';
import fs                     from 'node:fs';
import {runDedicatedWorkerNeuralLink} from '../node_modules/neo.mjs/test/playwright/dedicatedWorkerNeuralLink.mjs';
import {attachPageSharedAppWorker as attachSharedAppWorker} from '../node_modules/neo.mjs/test/playwright/sharedWorkerAppWorker.mjs';
import {recordCoverage}           from './coverage.mjs';

const CONFIG_START = 'globalThis.Neo = {config: {';

/**
 * Playwright fixtures for neo browser tests that read the running app through the Neural Link
 * (docs/neo-neural-link.md).
 *
 * `neuralLink` is neo.mjs's own off-socket fixture: the App worker boots the Neural Link registry without a
 * WebSocket (`allowAiClientInTests`) and the test calls it through `Neo.ai.Client#handleTestRequest`, on GO's
 * SharedWorker through CDP. neo.mjs routes `neo-config.json`, which GO does not have: GO prints `Neo.config`
 * into the page (`www/go/core/webclient/Neo.php`), so the flag is added to that page here, in the test browser
 * only. The server never sets it and `useAiClient` is not needed.
 */
export const test = base.extend({
	// JS coverage with NEO_COVERAGE set (`npm run coverage`); without it not registered, so no test gets a page it
	// does not ask for
	...(process.env.NEO_COVERAGE ? {coverage: [recordCoverage, {auto: true}]} : {}),
	// closes the App worker handles a test left open (attachPageSharedAppWorker()): their browser CDP session
	// outlives the test's context, and under NEO_COVERAGE the next test then failed at its start ("CDP connection
	// closed"). No fixtures of its own: no test gets a page it does not ask for.
	appWorkerHandles: [async ({}, use) => {
		await use();
		await Promise.all([...openAppWorkers].map(worker => worker.close()))
	}, {auto: true}],
	/**
	 * `await apiSessions(user)`: an `apiSession()` of the user, made on the first call and shared by the test and its
	 * hooks, logged out after them (one token per user and test, not one per legacy call).
	 */
	apiSessions: async ({baseURL}, use) => {
		const sessions = new Map();

		await use((user = credentials()) => {
			sessions.has(user.username) || sessions.set(user.username, apiSession(baseURL, user));
			return sessions.get(user.username)
		});

		// every session logs out, also after another one failed to
		const results = await Promise.allSettled([...sessions.values()].map(async session => (await session.catch(() => null))?.dispose()));

		results.forEach(({status, reason}) => status === 'rejected' && console.warn('apiSessions: a logout failed', reason))
	},
	neuralLink: async ({browser, context, page}, use) => {
		await context.route('**/*', async route => {
			const request = route.request();

			if (!request.isNavigationRequest()) {
				return route.fallback()
			}

			// a redirect goes back to the browser, which follows it through this route again
			const response = await route.fetch({maxRedirects: 0});

			if (!response.ok() || !response.headers()['content-type']?.includes('text/html')) {
				return route.fulfill({response})
			}

			const {'content-length': length, ...headers} = response.headers();

			await route.fulfill({
				response,
				headers,
				body: (await response.text()).replace(CONFIG_START, CONFIG_START + '"allowAiClientInTests":true,')
			})
		});

		await runDedicatedWorkerNeuralLink({browser, context, page}, use)
	}
});

/**
 * Reads `username` and `password` from the credentials file: `NEO_CREDENTIALS`, by default
 * `www/views/neo/test/credentials.local` (key=value lines, not in git). `credentials('admin_')` reads
 * `admin_username` / `admin_password` (an administrator: the Dev module).
 * @param {String} [prefix='']
 * @returns {{username: String, password: String}}
 */
export function credentials(prefix = '') {
	const file   = process.env.NEO_CREDENTIALS || new URL('../test/credentials.local', import.meta.url),
		  values = Object.fromEntries(fs.readFileSync(file, 'utf8').split('\n')
			  .map(line => line.match(/^\s*([\w.]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2]]));

	return {username: values[prefix + 'username'], password: values[prefix + 'password']}
}

/**
 * Opens GO, logs in through the login form and waits until the form is gone. Connect the Neural Link after it:
 * the fixture lets go of the App worker whenever the page navigates.
 * @param {Object} page A Playwright `Page`
 * @param {{username: String, password: String}} [login]
 */
export async function login(page, {username, password} = credentials()) {
	await page.goto('/');
	await page.locator('input[name=username]').fill(username);
	await page.locator('input[name=password]').fill(password);
	await page.locator('input[name=password]').press('Enter');
	// the shell's header avatar: the hidden login view keeps its form in the DOM, at times still "visible" (neoadmin)
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000})
}

export {expect};

const openAppWorkers = new Set();

/**
 * The shell's App worker, e.g. to call its GO.jmap.Client (legacy controllers) from a module spec: neo.mjs's
 * `attachPageSharedAppWorker()`, whose handle the fixture closes at the end of the test if the spec did not.
 * Close it yourself before the page navigates (sharedWorkerAppWorker.mjs).
 * @param {{browser: Object, page: Object, onConsole: Function}} options
 * @returns {Promise<Object|null>} `{close, evaluate, targetId, url}`
 */
export async function attachPageSharedAppWorker(options) {
	const worker = await attachSharedAppWorker(options);

	if (worker) {
		const close = worker.close;

		openAppWorkers.add(worker);
		worker.close = () => {
			openAppWorkers.delete(worker);
			return close()
		}
	}

	return worker
}

/*
 * Helpers over the `nlApp` surface (`app` below, from `neuralLink.connectToApp('go')`). They return component ids
 * and plain JSON; read other properties with `app.getComponent(id, [...])` (dotted paths such as `store.count` work).
 */

/**
 * Calls `fn` until it returns a truthy value and returns that value.
 * @param {Function} fn async
 * @param {String} message shown when it times out
 * @param {Number} [timeout=20000]
 */
export async function until(fn, message, timeout = 20000) {
	const end = Date.now() + timeout;

	for (;;) {
		const value = await fn();

		if (value) {
			return value
		}

		if (Date.now() > end) {
			throw new Error('Timed out waiting for ' + message)
		}

		await new Promise(resolve => setTimeout(resolve, 200))
	}
}

/**
 * Waits until an element's markup stays the same over 300 ms. A view that redraws once its data is in replaces the
 * nodes a touch or a drag starts on, and the gesture is lost.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} locator
 * @param {String} message for the timeout error
 * @returns {Promise}
 */
export function drawn(page, locator, message) {
	return until(async () => {
		const html = await locator.innerHTML();
		await page.waitForTimeout(300);
		return html !== '' && html === await locator.innerHTML()
	}, message)
}

/**
 * Waits for a component and returns its id. Without `rootId` the first mounted match in the whole app; with `rootId`
 * the first match below that component (scope a module's parts to the id `openModule()` returns).
 * @param {Object} app
 * @param {Object} selector e.g. `{className: 'GO.community.notes.view.NoteDialog'}` or `{reference: 'grid'}`
 * @param {{rootId: String}} [options]
 * @returns {Promise<String>}
 */
export function component(app, selector, {rootId} = {}) {
	return until(async () => rootId
		? (await app.callMethod(rootId, 'down', [selector]))?.id
		: (await app.queryComponent(selector, ['mounted'])).find(c => c.properties.mounted)?.id,
	JSON.stringify(selector))
}

/**
 * The id of the view that shows module `name` now: the shell's own (its tab, the active one), else the mounted view a
 * shell extension holds for it (an sf/workspaces panel: a route goes to the module's panel in the shown workspace, so
 * the user's saved workspaces decide where it opens). Null while there is none.
 * @param {Object} app
 * @param {String} mainId the MainView's id
 * @param {String} name module name
 * @returns {Promise<String|null>}
 */
async function moduleViewId(app, mainId, name) {
	const path  = `openModules.${name}.view.id`,
		  props = await app.getComponent(mainId, [path, 'activeModule']);

	if (props.activeModule === name && props[path]) {
		return props[path]
	}

	// shortcut: the first mounted panel of the module; with two mounted panels of it the routed one may be the other,
	// then pick it by the extension's last focused panel
	return (await app.callMethod(mainId, 'claimsOf', [name]) || []).find(claim => claim.view?.mounted)?.view.id || null
}

/**
 * Opens a route in the main window, e.g. `notes` or `notes/note/5`, and returns the id of the module's view: its tab,
 * or its panel when the shown workspace has one (moduleViewId()).
 * @param {Object} app
 * @param {String} route
 * @returns {Promise<String>}
 */
export async function openModule(app, route) {
	const mainId = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']),
		  name = route.split('/')[0];

	// right after the login the shell routes to the start page: a route set just before that would be replaced by it
	// (a user without a start page has no hash: go on after 5 s)
	await until(async () => (await app.getComponent(mainId, ['activeHash'])).activeHash, 'the start page', 5000).catch(() => {});

	// always routed: the worker's activeHash can lag behind the address (a closed tab's fallback route on its way)
	await app.setRoute(route, windowId);

	// the shell took this hash (not the previous route of the module) and runs no route, and the module's view shows
	// (40 s: a module's first open loads its code and data, under load (parallel e2e runs) that took over 20 s)
	return until(async () => {
		const props = await app.getComponent(mainId, ['activeHash', 'routesRunning']);

		return props.activeHash === (route || null) && !props.routesRunning && moduleViewId(app, mainId, name)
	}, 'the view of ' + route, 40000)
}

/**
 * Routes the main window like the address bar (`mcp`, `notes/note/5`) and waits until the shell has handled it.
 * Returns the id of the module's view, or null when the shell refused the route (no access: "Not found").
 * `openModule()` is for a route that must open. Give the canonical route: an alias the shell rewrites (`note/5`)
 * counts as refused.
 * @param {Object} app
 * @param {String} route
 * @returns {Promise<String|null>}
 */
export async function routeTo(app, route) {
	const mainId = await component(app, {className: 'GO.view.MainView'}),
		  name   = route.split('/')[0],
		  {windowId, navCount, activeHash} = await app.getComponent(mainId, ['windowId', 'navCount', 'activeHash']),
		  quiet  = async () => !(await app.getComponent(mainId, ['routesRunning'])).routesRunning;

	// the hash it shows already (MainView keeps '' as null) fires no hash change
	if (activeHash !== (route || null)) {
		await app.setRoute(route, windowId);
		// the shell took the hash (routeHash() counts it)
		await until(async () => (await app.getComponent(mainId, ['navCount'])).navCount > navCount, 'the shell to take #' + route)
	}

	// and no route of it is running (onHashChange())
	await until(quiet, 'the shell to handle #' + route);

	if ((await app.getComponent(mainId, ['routeModule'])).routeModule !== name) {
		// a refused route puts the address back (routeUnknownHash()), which can route once more: wait until that is
		// over too, so it cannot overtake the test's next route
		let last = (await app.getComponent(mainId, ['navCount'])).navCount;

		await until(async () => {
			await new Promise(resolve => setTimeout(resolve, 500));

			const now = (await app.getComponent(mainId, ['navCount'])).navCount,
				  settled = now === last && await quiet();

			last = now;
			return settled
		}, 'the shell to put back the address after #' + route);

		return null
	}

	return until(() => moduleViewId(app, mainId, name), 'the view of ' + route)
}

/**
 * The records a component's store holds now (`grid`, a list, ...): plain objects.
 *
 * A record that holds a function (a menu item's handler) cannot be read whole (neo's `Record#toJSON()` clones it):
 * then each field of the store's model is read on its own, and the function fields are left out. A Map arrives empty
 * either way: read it with `app.getComponent(id, ['path.size'])` and `app.callMethod(id, 'path.get', [key])`.
 * @param {Object} app
 * @param {String} id component id
 * @returns {Promise<Object[]>}
 */
export async function records(app, id) {
	const {'store.id': storeId, 'store.count': count} = await app.getComponent(id, ['store.id', 'store.count']);

	try {
		return (await app.inspectStore(storeId, count || 1)).items
	} catch (e) {
		if (!String(e.message).includes('DataCloneError')) {
			throw e
		}
	}

	const fields = (await app.getComponent(storeId, ['model.fields']))['model.fields'].map(field => field.name),
		  paths  = Array.from({length: count}, (_, i) => fields.map(field => `items.${i}.${field}`)).flat(),
		  values = paths.length ? await app.getComponent(storeId, paths) : {};

	return Array.from({length: count}, (_, i) => Object.fromEntries(fields
		.map(field => [field, values[`items.${i}.${field}`]]).filter(([, value]) => value !== undefined)))
}

/**
 * Clicks a record's row of a grid like a user. A row's DOM carries its store index (`data-row-id`), not the record's
 * id: the index comes from the store. shortcut: the row must be rendered (a short, searched list); a record far down
 * a long grid needs the grid scrolled to it first.
 * @param {Object} page A Playwright `Page`
 * @param {Object} app
 * @param {String} gridId
 * @param {String|Number} recordId
 */
export async function clickRow(page, app, gridId, recordId) {
	const index = (await records(app, gridId)).findIndex(r => String(r.id) === String(recordId));

	expect(index, `record ${recordId} in the grid`).toBeGreaterThan(-1);
	await page.locator(`#${gridId} [role=row][data-row-id="${index}"]`).click()
}

/**
 * Searches like a user with the search icon of a toolbar (GO.toolbar.SearchButton): opens its field, types `text` and
 * presses Enter. `siblingId` is any component in that toolbar (e.g. the grid's add button); '' empties the search.
 * @param {Object} page A Playwright `Page`
 * @param {Object} app
 * @param {String} siblingId
 * @param {String} text
 */
export async function searchToolbar(page, app, siblingId, text) {
	const {parentId} = await app.getComponent(siblingId, ['parentId']),
		  buttonId   = await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: parentId}),
		  field      = page.locator(`#${parentId} .go-toolbar-overlay input`);

	if (!await field.isVisible()) {
		await page.locator('#' + buttonId).click()
	}

	await field.fill(text);
	await field.press('Enter')
}

/**
 * Opens System settings like its header menu item and returns the dialog's id (`GO.systemsettings.Dialog`).
 * @param {Object} app
 * @param {String} [card] e.g. `ntfy`: the card to show
 * @returns {Promise<String>}
 */
export async function openSystemSettings(app, card = null) {
	await app.callMethod(await component(app, {className: 'GO.view.MainView'}), 'openSystemSettings', [card]);

	return component(app, {className: 'GO.systemsettings.Dialog'})
}

/**
 * Opens My account like its header menu item and returns the dialog's id (`GO.usersettings.UserSettingsDialog`).
 * @param {Object} app
 * @returns {Promise<String>}
 */
export async function openMyAccount(app) {
	await app.callMethod(await component(app, {className: 'GO.view.MainView'}), 'openUserSettings');

	return component(app, {className: 'GO.usersettings.UserSettingsDialog'})
}

/**
 * Finds a main view extension (a module's plain object in `GO.view.MainView#extensions`, e.g. sf/workspaces) by a
 * data property only it has (not a method: functions do not cross the Neural Link). Returns the MainView's id and the extension's path, for `app.getComponent(mainId,
 * [path + '.workspaces.length'])` or `app.callMethod(mainId, path + '.someMethod')`.
 * @param {Object} app
 * @param {String} property
 * @returns {Promise<{mainId: String, path: String}>}
 */
export async function mainViewExtension(app, property) {
	const mainId = await component(app, {className: 'GO.view.MainView'});

	return until(async () => {
		const {'extensions.length': count} = await app.getComponent(mainId, ['extensions.length']);

		for (let i = 0; i < count; i++) {
			const path = `extensions.${i}`;

			if ((await app.getComponent(mainId, [`${path}.${property}`]))[`${path}.${property}`] !== undefined) {
				return {mainId, path}
			}
		}
	}, 'the main view extension with ' + property)
}

/**
 * Opens a record's route (`notes/note/5`) and waits until the view's `detail` shows it. Returns the detail's id.
 * @param {Object} app
 * @param {String} route ends with the record id
 * @param {String} [property='record'] the detail's property that holds the record (GO.detail.Panel: `record`)
 * @returns {Promise<String>}
 */
export async function openDetail(app, route, property = 'record') {
	const recordId = route.split('/').pop(),
		  detailId = await component(app, {reference: 'detail'}, {rootId: await openModule(app, route)});

	await until(async () => String((await app.getComponent(detailId, [property]))[property]?.id) === recordId,
		`the detail of ${route}`);

	return detailId
}

/**
 * Fills the open dialog of `className` (a `GO.form.Dialog`) once it is ready, saves it and waits until it closes.
 * With `page` it clicks the Save button like a user; without it calls `submit()`.
 * @param {Object} app
 * @param {String} className e.g. `GO.community.notes.view.NoteDialog`
 * @param {Object} values form values by field name
 * @param {Object} [page] A Playwright `Page`: click Save
 */
export async function saveDialog(app, className, values, page = null) {
	const dialogId = await component(app, {className}),
		  formId   = await component(app, {reference: 'form'}, {rootId: dialogId}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	// the save button is enabled once the entity is loaded or prepared
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, `${className} ready`);
	await app.callMethod(formId, 'setValues', [values]);
	page ? await page.locator('#' + saveId).click() : await app.callMethod(dialogId, 'submit');
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, `${className} to close after save`)
}

/**
 * Answers the open `GO.view.ConfirmDialog` like its Yes (true) or No (false) button.
 * @param {Object} app
 * @param {Boolean} [answer=true]
 */
export async function confirm(app, answer = true) {
	const id = await component(app, {className: 'GO.view.ConfirmDialog'});

	await app.setProperties(id, {answer});
	await app.callMethod(id, 'close')
}

/**
 * Sends JMAP method calls with the page's session. Returns the responses; a method error fails the test.
 * @param {Object} page A Playwright `Page`, logged in
 * @param {Array[]} methodCalls e.g. `[['Note/query', {filter: {text: 'x'}}, 'q']]`
 * @returns {Promise<Array[]>}
 */
export async function jmap(page, methodCalls) {
	const {CSRFToken} = await (await page.request.get('/api/jmap.php')).json(),
		  response    = await page.request.post('/api/jmap.php', {headers: {'X-CSRF-Token': CSRFToken}, data: methodCalls}),
		  responses   = await response.json();

	expect(response.ok() && responses.every(([name]) => name !== 'error'), JSON.stringify(responses)).toBe(true);

	return responses
}

/**
 * Stops the app's push connection (GO.jmap.Client SSE), as on a phone asleep: a change on the server then reaches the
 * stores only by a reload or a pull to refresh's state check (client.checkState()).
 * @param {import('@playwright/test').Browser} browser the `browser` fixture
 * @param {import('@playwright/test').Page} page logged in
 */
export async function stopPush(browser, page) {
	const worker = await attachPageSharedAppWorker({browser, page});

	expect(worker, 'the App SharedWorker').toBeTruthy();

	try {
		// the same module URL as the app's: the running client
		expect(await worker.evaluate(async () => {
			const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href);

			client.stopPush();
			return !!client.user
		}), 'the running GO.jmap.Client').toBe(true)
	} finally {
		// an attached session keeps the worker alive past a navigation (sharedWorkerAppWorker.mjs)
		await worker.close()
	}
}

/**
 * A second GO session (another user) over the API, for specs with two users: logs in by `/api/auth.php` and sends
 * JMAP with its token. `call()` works as `jmap()`; `dispose()` it after the test (logs it out).
 * @param {String} baseURL the `baseURL` fixture
 * @param {{username: String, password: String}} login e.g. `credentials()`
 * @param {{userAgent: String}} [options] a `userAgent` names the session's client (the User's `clients`, `version`)
 * @returns {Promise<{userId: String, call: Function, legacy: Function, dispose: Function}>}
 */
export async function apiSession(baseURL, {username, password}, {userAgent} = {}) {
	const context = await request.newContext({baseURL, ...(userAgent ? {userAgent} : {})});
	let session;

	try {
		session = await (await context.post('/api/auth.php', {data: {username, password}})).json()
	} catch (e) {
		await context.dispose();
		throw e
	}

	const {accessToken, CSRFToken, userId} = session;

	if (!accessToken) {
		await context.dispose();
		throw new Error('The API login of ' + username + ' failed')
	}

	// the context also keeps the session cookie, which needs the CSRF token (as jmap())
	const headers = {Authorization: 'Bearer ' + accessToken, 'X-CSRF-Token': CSRFToken};

	return {
		userId,
		async call(methodCalls) {
			const response  = await context.post('/api/jmap.php', {headers, data: methodCalls}),
				  responses = await response.json();

			expect(response.ok() && responses.every(([name]) => name !== 'error'), JSON.stringify(responses)).toBe(true);

			return responses
		},
		/**
		 * Calls a legacy controller route (`index.php?r=<route>`) with the session's token: one login for every call.
		 * @param {String} route e.g. `site/site/tree`
		 * @param {Object} [params]
		 * @param {String} [method] `post` (default, a form) or `get`
		 * @returns {Promise<Object>} the JSON answer; `{success: false}` for an answer that is no JSON (an error page)
		 */
		async legacy(route, params = {}, method = 'post') {
			const response = method.toLowerCase() === 'get'
				? await context.get('/index.php?r=' + route, {headers, params})
				: await context.post('/index.php?r=' + route, {headers, form: params});

			return response.json().catch(() => ({success: false}))
		},
		// logs out (DELETE /api/auth.php ends the token), then frees the context
		async dispose() {
			try {
				const response = await context.delete('/api/auth.php', {headers});

				// a logout that failed leaves the token behind
				response.ok() || console.warn('apiSession: the logout of ' + username + ' answered ' + response.status())
			} finally {
				await context.dispose()
			}
		}
	}
}

/**
 * Installs (or enables) a module the spec needs, over an administrator's API session, before the user logs in: a
 * card database is a clone in which optional modules (the authenticators, apikeys, multi_instance …) may be missing.
 * @param {String} baseURL the `baseURL` fixture
 * @param {String} pkg e.g. `community`
 * @param {String} name e.g. `ldapauthenticator`
 * @returns {Promise<{id: String, wasEnabled: Boolean|null}>} the module id and whether it was enabled before (null:
 * not installed), to put a disabled one back
 */
export async function ensureModule(baseURL, pkg, name) {
	const api = await apiSession(baseURL, credentials('admin_'));

	try {
		const [, [, {list: [module]}]] = await api.call([['Module/query', {filter: {package: pkg, name}}, 'q'],
			['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'enabled']}, 'g']]);

		if (!module) {
			const [[, {list: [installed]}]] = await api.call([['Module/install', {package: pkg, name}, 'i']]);
			return {id: installed.id, wasEnabled: null}
		}

		module.enabled || await api.call([['Module/set', {update: {[module.id]: {enabled: true}}}, 's']]);
		return {id: module.id, wasEnabled: !!module.enabled}
	} finally {
		await api.dispose()
	}
}

/**
 * Deletes what a test made: the entities whose `property` starts with `prefix` (make it unique, e.g. with
 * `Date.now()`). The dev database is shared, so only exact prefix matches go, never everything the search finds.
 * The query filters by `{text: prefix}`; give `filter` for an entity without a text filter (`{}`: all of them; a
 * numeric part of the prefix would be taken for an id) or to narrow it (`{mine: true}`).
 * @param {Object} page A Playwright `Page`, logged in
 * @param {String} entity e.g. `Note`
 * @param {String} property e.g. `name`
 * @param {String} prefix
 * @param {{filter: Object}} [options]
 */
export async function cleanUp(page, entity, property, prefix, {filter = {text: prefix}} = {}) {
	const [[, {ids}]] = await jmap(page, [[entity + '/query', {filter}, 'q']]),
		  [[, {list}]] = ids.length ? await jmap(page, [[entity + '/get', {ids, properties: ['id', property]}, 'g']]) : [[, {list: []}]],
		  destroy     = list.filter(item => String(item[property]).startsWith(prefix)).map(item => item.id);

	if (destroy.length) {
		const [[, {notDestroyed}]] = await jmap(page, [[entity + '/set', {destroy}, 's']]);

		expect(notDestroyed, `${entity} left behind`).toBeFalsy()
	}
}

/**
 * Fails when a floated inline label (labelPosition 'inline', field focused or filled) under the element `rootId` is
 * hard to read: drawn smaller than 75 % of its input text (GOUI floats it at sp(13) beside sp(16)), not centred on the
 * field's outline, or wider than the outline's gap (the line crosses its text). Fields without a shown label
 * (hideLabel, empty labelText) are skipped. Retries until the float transition has settled.
 * @param {import('@playwright/test').Page} page
 * @param {String} rootId DOM id of the dialog or panel
 * @returns {Promise<void>}
 */
export async function expectReadableFloatedLabels(page, rootId) {
	const measure = () => page.evaluate(id => [...document.getElementById(id)
		.querySelectorAll('.neo-textfield.label-inline:is(.neo-focus, .neo-has-content)')]
		.map(field => ({field, label: field.querySelector('.neo-textfield-label')}))
		.filter(({field, label}) => field.offsetParent && label?.offsetParent && label.textContent.trim())
		.map(({field, label}) => {
			const input   = field.querySelector('.neo-textfield-input'),
				  rect    = label.getBoundingClientRect(),
				  gap     = field.querySelector('.neo-center-border')?.getBoundingClientRect(),
				  outline = field.querySelector('.neo-input-wrapper, .neo-label-wrapper').getBoundingClientRect();

			return {
				text      : label.textContent,
				// drawn size: a transform scale() shrinks the label without changing its computed font-size
				ratio     : parseFloat(getComputedStyle(label).fontSize) * rect.height / label.offsetHeight
					/ parseFloat(getComputedStyle(input).fontSize),
				centreOff : Math.abs((rect.top + rect.bottom) / 2 - outline.top),
				overflow  : gap ? Math.max(gap.left - rect.left, rect.right - gap.right) : 0
			}
		}), rootId);

	await expect.poll(async () => (await measure()).length, 'floated labels under ' + rootId).toBeGreaterThan(0);

	// the float transitions for 150ms after the field gets neo-has-content
	await expect.poll(async () => (await measure()).filter(label =>
		label.ratio < .75 || label.centreOff > 1.5 || label.overflow > .5), {timeout: 2000}).toEqual([])
}
