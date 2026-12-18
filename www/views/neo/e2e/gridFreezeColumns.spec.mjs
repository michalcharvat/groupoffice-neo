import {attachPageSharedAppWorker, cleanUp, component, expect, jmap, login, openModule, records, test, until} from './neuralLink.mjs';

// GO.grid.GridPanel freezeColumns (GOUI Table): a right click on a header offers "Freeze up to here"; the columns up to
// it move into neo's locked start region, the choice survives a reload (state) and "Unfreeze columns" undoes it.

/**
 * Whether the header of a column sits in neo's locked start region (its button carries neo-locked-start)
 * @param {import('@playwright/test').Page} page
 * @param {Object} app
 * @param {String} gridId
 * @param {String} dataField
 * @returns {Promise<Boolean>}
 */
async function isFrozen(page, app, gridId, dataField) {
	const buttonId = (await app.callMethod(gridId, 'down', [{dataField, ntype: 'go-grid-header-button'}]))?.id;

	return !!buttonId && page.evaluate(id => !!document.getElementById(id)?.classList.contains('neo-locked-start'), buttonId)
}

/**
 * Right-clicks the header of a column and picks a menu entry, as a user does
 * @param {import('@playwright/test').Page} page
 * @param {Object} app
 * @param {String} gridId
 * @param {String} dataField
 * @param {String} text menu entry
 */
async function headerMenu(page, app, gridId, dataField, text) {
	const buttonId = await until(async () => (await app.callMethod(gridId, 'down', [{dataField, ntype: 'go-grid-header-button'}]))?.id, 'header of ' + dataField);

	await page.locator('#' + buttonId).click({button: 'right'});
	await page.locator('.neo-menu-list:visible').getByText(text, {exact: true}).click();
	await expect(page.locator('.neo-menu-list:visible')).toHaveCount(0)
}

const name = 'e2e freeze ' + Date.now();

test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

/**
 * Waits until the grid stored `frozen` as its frozen column and sends the state to the server at once: the server
 * copy, which wins on load, goes 2 s after the grid stored it (State.mjs), so a reload or the end of the test before
 * that keeps the older one.
 * @param {Object} browser
 * @param {import('@playwright/test').Page} page
 * @param {Object} app
 * @param {String} gridId
 * @param {String|null} frozen
 */
async function sendState(browser, page, app, gridId, frozen) {
	const {stateId, windowId} = await app.getComponent(gridId, ['stateId', 'windowId']),
		  worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	try {
		expect(await worker.evaluate(async ([origin, stateId, windowId, frozen]) => {
			const State = await import(origin + '/views/neo/src/State.mjs');

			for (let i = 0; i < 50 && ((await State.getState(stateId, windowId)).frozenColumn || null) !== frozen; i++) {
				await new Promise(resolve => setTimeout(resolve, 200))
			}

			await State.flushServerState();
			return (await State.getState(stateId, windowId)).frozenColumn || null
		}, [new URL(page.url()).origin, stateId, windowId, frozen])).toBe(frozen)
	} finally {
		await worker.close()
	}

	// flushServerState() queues a failed write again without an error: ask the server
	await until(async () => {
		const [[, {state}]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);

		return (JSON.parse(state[stateId] || '{}').frozenColumn || null) === frozen
	}, 'the grid state on the server')
}

test('freeze columns from the header menu, kept over a reload (notes, neotest)', async ({browser, neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	// a row to show the frozen cells, made before the app loads notes (notes.spec.mjs)
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]);

	await jmap(page, [['Note/set', {create: {a: {name, noteBookId: bookId, content: ''}}}, 's']]);

	let app    = await neuralLink.connectToApp('go'),
		viewId = await openModule(app, 'notes'),
		gridId = await component(app, {className: 'GO.community.notes.view.NoteGrid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(await component(app, {reference: 'noteBookList'}, {rootId: viewId}), 'setCheckedIds', [[String(bookId)]]);
	await until(async () => (await records(app, gridId)).some(r => r.name === name), 'the note in the grid');

	try {
		await headerMenu(page, app, gridId, 'name', 'Freeze up to here');

		await until(() => isFrozen(page, app, gridId, 'name'), 'name frozen');
		// the cells moved along, the next column still scrolls
		await expect(page.locator(`#${gridId} .neo-grid-cell.neo-locked-start`).first()).toBeVisible();
		// modifiedAt: shown by default in notes (a hidden column has no header, isFrozen() false)
		await expect(page.locator('#' + (await app.callMethod(gridId, 'down', [{dataField: 'modifiedAt', ntype: 'go-grid-header-button'}])).id)).toBeVisible();
		expect(await isFrozen(page, app, gridId, 'modifiedAt')).toBe(false);
		expect((await app.getComponent(gridId, ['frozenColumn'])).frozenColumn).toBe('name');

		// state: the frozen column comes back after a reload
		await sendState(browser, page, app, gridId, 'name');
		await page.reload();
		app    = await neuralLink.connectToApp('go');
		viewId = await openModule(app, 'notes');
		gridId = await component(app, {className: 'GO.community.notes.view.NoteGrid'}, {rootId: viewId});
		await until(() => isFrozen(page, app, gridId, 'name'), 'name frozen after reload');
	} finally {
		// leave the shared state as found
		if ((await app.getComponent(gridId, ['frozenColumn'])).frozenColumn) {
			await headerMenu(page, app, gridId, 'name', 'Unfreeze columns');
			await until(async () => !(await isFrozen(page, app, gridId, 'name')), 'unfrozen');
			// on the server too, or the next run starts frozen
			await sendState(browser, page, app, gridId, null)
		}
	}
});
