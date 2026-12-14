import {apiSession, cleanUp, component, credentials, expect, login, openModule, openSystemSettings, records, test, until} from './neuralLink.mjs';

const SHOTS = process.env.SHOTS_DIR;

/**
 * @summary A screenshot into SHOTS_DIR when it is set (for a look at the cards).
 */
async function shot(page, name) {
	SHOTS && await page.screenshot({path: `${SHOTS}/${name}.png`})
}

test('EntityListPanel: a GridPanel with a ⋮ row menu (Edit, Delete) in System settings', async ({neuralLink, page}) => {
	const errors = [];

	page.on('console', msg => msg.type() === 'error' && !msg.text().includes('wedged') && errors.push(msg.text()));
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'cron'),
		  panelId  = await until(() => component(app, {className: 'GO.cron.SystemSettingsCronGrid'}, {rootId: dialogId}), 'the cron card'),
		  gridId   = await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: panelId}), 'its grid');

	await until(async () => (await records(app, gridId)).length > 0, 'the cron jobs');

	const row = page.locator(`#${gridId} .go-actiontable-row`).first();

	await row.hover();
	await shot(page, 'cron-hover');

	// the ⋮ of the row opens Edit and Delete
	await row.locator('.go-row-action').last().click();

	const menu = page.locator('.neo-menu-list, .go-menu-list').filter({hasText: 'Delete'}).last();

	await expect(menu).toBeVisible();
	await expect(menu).toContainText('Edit');
	await shot(page, 'cron-menu');
	await page.keyboard.press('Escape');

	await app.callMethod(dialogId, 'close', [false]);

	for (const card of ['oauth2', 'customfields', 'defaultpermissions']) {
		const id = await openSystemSettings(app, card);

		await page.waitForTimeout(1500);
		await shot(page, card);
		await app.callMethod(id, 'close', [false]);
	}

	expect(errors).toEqual([])
});

test('LookupListPanel: tbsearch search button, sortable header (dev demo)', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app     = await neuralLink.connectToApp('go'),
		  viewId  = await openModule(app, 'dev/core/LookupSettings'),
		  panelId = await until(() => component(app, {className: 'GO.systemsettings.LookupListPanel'}, {rootId: viewId}), 'the lookup list'),
		  gridId  = await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: panelId}), 'its grid'),
		  before  = await until(async () => {
			  const list = await records(app, gridId);
			  return list.length > 1 && list
		  }, 'the address books');

	await shot(page, 'lookup');
	// the list starts by name ascending: the header sorts on the server, descending
	await page.locator(`#${panelId} .neo-grid-header-button`).filter({hasText: 'Name'}).first().click();
	await until(async () => (await records(app, gridId))[0]?.goRowKey !== before[0].goRowKey, 'the reversed order');

	// the search button opens the field over the toolbar; the query filters on the server
	await page.locator(`#${panelId} .go-systemsettings-grid-tbar button`).filter({hasText: 'search'}).click();
	const field = page.locator(`#${panelId} .go-toolbar-overlay input`);

	await field.fill('zzz-no-such-book');
	await field.press('Enter');
	await until(async () => (await records(app, gridId)).length === 0, 'no match');
	await shot(page, 'lookup-search');
});

test('LookupListPanel on a JmapStore: another session\'s create and delete show without a reload (push)', async ({neuralLink, page, baseURL}) => {
	const prefix = 'e2e elp ' + Date.now();

	await login(page, credentials('admin_'));

	const app     = await neuralLink.connectToApp('go'),
		  viewId  = await openModule(app, 'dev/core/LookupSettings'),
		  panelId = await until(() => component(app, {className: 'GO.systemsettings.LookupListPanel'}, {rootId: viewId}), 'the lookup list'),
		  gridId  = await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: panelId}), 'its grid'),
		  tableId = await component(app, {reference: 'table'}, {rootId: panelId}),
		  names   = async () => (await app.getComponent(tableId, ['records'])).records.map(r => r.name),
		  other   = await apiSession(baseURL, credentials('admin_'));

	try {
		await until(async () => (await records(app, gridId)).length > 0, 'the address books');

		const [[, {created}]] = await other.call([['AddressBook/set', {create: {n: {name: prefix}}}, 's']]);

		await until(async () => (await names()).includes(prefix), 'the address book of the other session');
		await other.call([['AddressBook/set', {destroy: [created.n.id]}, 's']]);
		await until(async () => !(await names()).includes(prefix), 'its deletion');
	} finally {
		await other.dispose();
		await cleanUp(page, 'AddressBook', 'name', prefix)
	}
});

test('Modules card: tbsearch search button; custom fields: field sets and fields in an ActionTable', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'modules'),
		  cardId   = await until(() => component(app, {className: 'GO.modules.SystemSettingsModuleGrid'}, {rootId: dialogId}), 'the modules card'),
		  tilesId  = await component(app, {reference: 'tiles'}, {rootId: cardId}),
		  count    = async () => (await app.getComponent(tilesId, ['records'])).records.length,
		  all      = await until(async () => (await count()) > 5 && count(), 'the modules');

	await page.locator(`#${cardId} button`).filter({hasText: 'search'}).click();

	const field = page.locator(`#${cardId} .go-toolbar-overlay input`);

	await field.fill('notes');
	await field.press('Enter');
	await until(async () => (await count()) < all, 'fewer modules');
	await shot(page, 'modules-search');
	await app.callMethod(dialogId, 'close', [false]);

	// custom fields of an entity: field set rows and field rows in one grid, opened by a double click
	const cfId   = await openSystemSettings(app, 'customfields'),
		  cfCard = await until(() => component(app, {className: 'GO.customfields.SystemSettingsPanel'}, {rootId: cfId}), 'the custom fields card');

	await page.locator(`#${cfCard} .go-actiontable-row`).filter({hasText: 'Contact'}).first().dblclick();

	const entityDialog = await until(() => component(app, {className: 'GO.customfields.EntityDialog'}), 'the entity dialog');

	await until(async () => (await page.locator(`#${entityDialog} .go-actiontable-row`).count()) > 0, 'its rows');
	await page.waitForTimeout(500);
	await shot(page, 'customfields-entity');
	await app.callMethod(entityDialog, 'close');
	await app.callMethod(cfId, 'close', [false]);
});
