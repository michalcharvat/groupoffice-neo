import {attachPageSharedAppWorker} from '../node_modules/neo.mjs/test/playwright/sharedWorkerAppWorker.mjs';
import {cleanUp, clickRow, component, confirm, expect, jmap, login, openModule, records, test, until} from './neuralLink.mjs';

// Core member diff gaps of GO.grid.GridPanel on the notes grid (docs/neo-core-member-diff.md): loadMask "Loading..."
// while a slow load runs, Ctrl/Cmd+A selects all rows (not the page text), "Deleting..." while Entity/set destroy
// runs, and a sort the server refuses (unsupportedSort) is cleared and the list loads unsorted. Slow requests: the
// App worker's JMAP client is wrapped to wait (page.route() does not see the shared worker's fetches).
const name = `e2e grid mask ${Date.now()}`;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name);
	await cleanUp(page, 'NoteBook', 'name', name)
});

/**
 * @summary Makes the App worker's Note list loads (queryGet) and its Note/set calls wait `ms`; 0: no wait
 */
async function slowJmap(worker, origin, ms = 2500) {
	await worker.evaluate(async ({origin, ms}) => {
		const {default: client} = await import(origin + '/views/neo/src/jmap/Client.mjs'),
			  wait = () => new Promise(resolve => setTimeout(resolve, ms));

		client.e2eQueryGet ??= client.queryGet;
		client.e2eCall     ??= client.call;
		delete client.queryGet;
		delete client.call;

		if (ms) {
			client.queryGet = async function (entity, ...rest) {
				entity === 'Note' && await wait();
				return client.e2eQueryGet.call(this, entity, ...rest)
			};
			client.call = function (method, ...rest) {
				return method === 'Note/set' ? wait().then(() => client.e2eCall.call(this, method, ...rest)) : client.e2eCall.call(this, method, ...rest)
			}
		}
	}, {origin, ms})
}

test('notes grid: load mask, Ctrl+A, Deleting..., a refused sort', async ({neuralLink, page, browser, baseURL}) => {
	test.setTimeout(120000);
	await login(page);

	const [[, {created: {b: {id: bookId}}}]] = await jmap(page, [['NoteBook/set', {create: {b: {name}}}, 'b']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {
			  a: {name: name + ' A', noteBookId: bookId, content: ''},
			  b: {name: name + ' B', noteBookId: bookId, content: ''},
			  c: {name: name + ' C', noteBookId: bookId, content: ''}
		  }}, 's']]),
		  ids    = ['a', 'b', 'c'].map(k => String(created[k].id)),
		  origin = new URL(baseURL).origin;

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker'),
		  {'store.id': storeId} = await app.getComponent(gridId, ['store.id']),
		  mask   = page.locator(`#${gridId} .neo-load-mask`);

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(await component(app, {reference: 'noteBookList'}, {rootId: viewId}), 'setCheckedIds', [[String(bookId)]]);
	await until(async () => (await records(app, gridId)).length === 3, 'the three notes');

	try {
		// a slow reload: "Loading..." over the rows, gone with the answer
		await slowJmap(worker, origin);
		// callMethod() may return only after the load: a watch records the mask meanwhile (as loadMasks.spec.mjs)
		await page.evaluate(gid => {
			window.maskText  = '';
			window.maskWatch = new MutationObserver(() => {
				const el = document.querySelector(`#${gid} .neo-load-mask`);
				el && (window.maskText = el.textContent)
			});
			window.maskWatch.observe(document.body, {childList: true, subtree: true, characterData: true})
		}, gridId);
		await app.callMethod(storeId, 'load');
		await until(() => page.evaluate(() => window.maskText), 'the load mask');
		expect(await page.evaluate(() => (window.maskWatch.disconnect(), window.maskText))).toContain('Loading...');
		await expect(mask).toHaveCount(0, {timeout: 15000});
		await slowJmap(worker, origin, 0);

		// Ctrl/Cmd+A in the grid: every row, no page text selected
		// after the click's navigate (300 ms) opened the note: its route selects that row again
		await clickRow(page, app, gridId, ids[0]);
		await until(async () => new URL(page.url()).hash.includes(ids[0]), 'the note opened');
		await page.keyboard.press('ControlOrMeta+a');
		await until(async () => (await app.callMethod(gridId, 'getSelectedRecords')).length === 3, 'all three rows selected');
		expect(await page.evaluate(() => String(window.getSelection()))).toBe('');

		// a slow delete: "Deleting..." until the server answers
		await slowJmap(worker, origin);
		await page.locator('#' + await component(app, {reference: 'deleteSelectedButton'}, {rootId: viewId})).click();
		await confirm(app);
		await expect(page.locator(`#${viewId} .neo-load-mask`).filter({hasText: 'Deleting...'})).toBeVisible({timeout: 10000});
		await until(async () => !(await records(app, gridId)).length, 'the notes to leave the grid', 30000);
		await expect(page.locator('.neo-load-mask').filter({hasText: 'Deleting...'})).toHaveCount(0);
		await slowJmap(worker, origin, 0);
	} finally {
		await slowJmap(worker, origin, 0)
	}

	// a sort by a column the server no longer has (a removed custom field): cleared, the list loads again
	await jmap(page, [['Note/set', {create: {d: {name: name + ' D', noteBookId: bookId, content: ''}}}, 's']]);
	await app.setProperties(storeId, {sorters: [{property: 'customFields.e2eRemovedField', direction: 'ASC'}]});
	await until(async () => {
		const {sorters, isLoading} = await app.getComponent(storeId, ['sorters', 'isLoading']);
		return !isLoading && !sorters?.length
	}, 'the refused sort cleared');
	await until(async () => (await records(app, gridId)).some(r => r.name === name + ' D'), 'the list loaded unsorted', 30000);
	await expect(page.locator('.go-notify-error, .neo-toast').filter({hasText: /sort/i})).toHaveCount(0)
});
