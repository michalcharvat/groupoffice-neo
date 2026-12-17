import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.NavGrid selectFirst, saveSelection and selectAllButton: false on the dev List demo (#dev/list, "Navigation list
// with a saved selection", JMAP groups): no select-all box, the first row is checked on the first visit, a row the
// user checks is saved and checked again after a reload of the page.

const STATE_ID = 'go-dev-demo-list-nav-saved';

/**
 * Opens the List demo and returns its saved-selection NavGrid once its groups loaded.
 * @param {Object} app
 * @returns {Promise<String>} the NavGrid's id
 */
async function openDemo(app) {
	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/list', windowId);

	const demoId = await component(app, {className: 'GO.dev.demo.List'}),
		  navId  = await component(app, {reference: 'navSaved'}, {rootId: demoId});

	await until(async () => (await app.getComponent(navId, ['list.store.count']))['list.store.count'] > 1, 'groups loaded');
	return navId
}

/**
 * The checked ids of the NavGrid, sorted.
 * @param {Object} app
 * @param {String} navId
 * @returns {Promise<String[]>}
 */
async function checked(app, navId) {
	return (await app.callMethod(navId, 'getCheckedIds')).sort()
}

test('NavGrid selectFirst, saveSelection, selectAllButton false: dev List demo (admin)', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	let app   = await neuralLink.connectToApp('go'),
		navId = await openDemo(app);

	// a clean start: nothing saved, then selectFirst checks the first group
	await app.callMethod(navId, 'setCheckedIds', [[]]);

	try {
		const {'list.store.items.0.id': first, 'list.store.items.1.id': second} =
			await app.getComponent(navId, ['list.store.items.0.id', 'list.store.items.1.id']);

		// no select-all box in its toolbar; the plain NavGrid demo above it keeps one
		const plainId = await component(app, {reference: 'nav'});

		await expect(page.locator(`#${plainId} .neo-toolbar .go-check`)).toHaveCount(1);
		await expect(page.locator(`#${navId} .neo-toolbar .go-check`)).toHaveCount(0);
		await app.callMethod(navId, 'list.store.load');
		await until(async () => (await checked(app, navId)).length === 1, 'the first group checked');
		expect(await checked(app, navId)).toEqual([String(first)]);
		// the user checks the second group with its box
		const {'list.id': listId} = await app.getComponent(navId, ['list.id']);
		await page.locator(`#${listId} .go-check`).nth(1).click({timeout: 10000});
		await until(async () => (await checked(app, navId)).length === 2, 'two groups checked');
		expect(await checked(app, navId)).toEqual([String(first), String(second)].sort());
		// the server copy of the state is sent 2 s after a change
		await page.waitForTimeout(2500);
		await page.reload();
		app   = await neuralLink.connectToApp('go');
		navId = await openDemo(app);

		await until(async () => (await checked(app, navId)).length === 2, 'the saved groups restored');
		expect(await checked(app, navId)).toEqual([String(first), String(second)].sort());
		// the restored rows show as checked
		const {'list.id': restoredListId} = await app.getComponent(navId, ['list.id']);

		await expect(page.locator(`#${restoredListId} .neo-selected .go-check`)).toHaveCount(2)
	} finally {
		// leave nothing saved for the next run
		await app.callMethod(navId, 'setCheckedIds', [[]]);
		await page.waitForTimeout(2500)
	}
});
