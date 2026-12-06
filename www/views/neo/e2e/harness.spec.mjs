import {apiSession, cleanUp, component, credentials, expect, jmap, login, openMyAccount, openSystemSettings,
	records, routeTo, test, until} from './neuralLink.mjs';

const name = `e2e harness ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name, {filter: {}}));

test('harness: records() reads a menu, routeTo() settles, My account, a second session, cleanUp() with a filter', async ({neuralLink, page, baseURL}) => {
	await login(page);

	const app = await neuralLink.connectToApp('go');

	// menu items hold their handler (a function): read field by field, the handler left out
	await page.locator('.go-header-avatar').click();

	const items = await until(async () => records(app, await component(app, {className: 'GO.menu.List'})), 'the user menu');

	expect(items.length).toBeGreaterThan(1);
	expect(items.every(item => typeof item.text === 'string' && !('handler' in item))).toBe(true);
	await page.keyboard.press('Escape');

	// an available module opens, an unknown one is refused (its view would never come)
	expect(await routeTo(app, 'notes')).toBeTruthy();
	expect(await routeTo(app, 'notes')).toBeTruthy();
	expect(await routeTo(app, 'nosuchmodule')).toBeNull();

	const accountId = await openMyAccount(app);

	await app.callMethod(accountId, 'close');

	// a second session over the API (the same user here, so the page's cleanUp() sees its note); cleanUp() with a
	// filter: all notes, then the run's by the name
	const other = await apiSession(baseURL, credentials());

	try {
		const [[, {list: books}]] = await other.call([['NoteBook/get', {}, 'g']]),
			  [[, {created}]]     = await other.call([['Note/set', {create: {n: {name: name + ' 1', noteBookId: books[0].id, content: ''}}}, 's']]);

		expect(created.n.id).toBeTruthy();
		expect(other.userId).toBeTruthy();
		await cleanUp(page, 'Note', 'name', name, {filter: {}});

		const [[, {list}]] = await jmap(page, [['Note/get', {ids: [created.n.id]}, 'g']]);

		expect(list).toEqual([])
	} finally {
		await other.dispose()
	}
});

test('harness: System settings opens on the users card for an administrator', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'users');

	// classic card ids are the module name, neo's "<package>-<name>" (showCard())
	await until(async () => {
		const props = await app.getComponent(dialogId, ['itemIds', 'cards.activeIndex']);

		return /(^|-)users$/.test(props.itemIds?.[props['cards.activeIndex']])
	}, 'the users card');

	await app.callMethod(dialogId, 'close');
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'System settings to close')
});
