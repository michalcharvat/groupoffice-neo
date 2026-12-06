import {test as base, expect} from '@playwright/test';
import fs                     from 'node:fs';
import {runDedicatedWorkerNeuralLink} from '../node_modules/neo.mjs/test/playwright/dedicatedWorkerNeuralLink.mjs';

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
	// visible only: the hidden login view can keep its form in the DOM (seen for neoadmin)
	await expect(page.locator('input[name=password]:visible')).toHaveCount(0, {timeout: 30000})
}

export {expect};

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
 * Waits for a component and returns its id. Without `rootId` the first mounted match in the whole app; with `rootId`
 * the first match below that component (scope a module's parts to the id `openModule()` returns).
 * @param {Object} app
 * @param {Object} selector e.g. `{className: 'GO.notes.view.NoteDialog'}` or `{reference: 'grid'}`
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
 * Opens a route in the main window, e.g. `notes` or `notes/note/5`, and returns the id of the module's view.
 * @param {Object} app
 * @param {String} route
 * @returns {Promise<String>}
 */
export async function openModule(app, route) {
	const mainId = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	const name = route.split('/')[0],
		  path = `openModules.${name}.view.id`;

	await app.setRoute(route, windowId);

	// the shell's own view of the module (the Workspace can hold a second, mounted one), once it is the active tab
	return until(async () => {
		const props = await app.getComponent(mainId, [path, 'activeModule']);

		return props.activeModule === name && props[path]
	}, 'the view of ' + route)
}

/**
 * The records a component's store holds now (`grid`, a list, ...): plain objects.
 * @param {Object} app
 * @param {String} id component id
 * @returns {Promise<Object[]>}
 */
export async function records(app, id) {
	const {'store.id': storeId, 'store.count': count} = await app.getComponent(id, ['store.id', 'store.count']);

	return (await app.inspectStore(storeId, count || 1)).items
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
 * @param {Object} app
 * @param {String} className e.g. `GO.notes.view.NoteDialog`
 * @param {Object} values form values by field name
 */
export async function saveDialog(app, className, values) {
	const dialogId = await component(app, {className}),
		  formId   = await component(app, {reference: 'form'}, {rootId: dialogId}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	// the save button is enabled once the entity is loaded or prepared
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, `${className} ready`);
	await app.callMethod(formId, 'setValues', [values]);
	await app.callMethod(dialogId, 'submit');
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
 * Deletes what a test made: the entities whose `property` starts with `prefix` (make it unique, e.g. with
 * `Date.now()`). The dev database is shared, so only exact prefix matches go, never everything the search finds.
 * @param {Object} page A Playwright `Page`, logged in
 * @param {String} entity e.g. `Note`
 * @param {String} property e.g. `name`
 * @param {String} prefix
 */
export async function cleanUp(page, entity, property, prefix) {
	const [[, {ids}]] = await jmap(page, [[entity + '/query', {filter: {text: prefix}}, 'q']]),
		  [[, {list}]] = ids.length ? await jmap(page, [[entity + '/get', {ids, properties: ['id', property]}, 'g']]) : [[, {list: []}]],
		  destroy     = list.filter(item => String(item[property]).startsWith(prefix)).map(item => item.id);

	if (destroy.length) {
		const [[, {notDestroyed}]] = await jmap(page, [[entity + '/set', {destroy}, 's']]);

		expect(notDestroyed, `${entity} left behind`).toBeFalsy()
	}
}
