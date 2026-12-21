import {apiSession, component, credentials, expect, login, openSystemSettings, test, until} from './neuralLink.mjs';

// System settings → Modules (GO.modules.SystemSettingsModuleGrid, classic go.modules.SystemSettingsModuleGrid): the
// All / Installed / Available filter and the search and "System Permissions" (GO.modules.GroupRights of core: add a group, remove it). Everything changed is
// put back.

// the server is read and put back over an API session of its own: the page's cookie requests wait while System
// settings runs its legacy calls
let api;
test.beforeEach(async ({baseURL}) => {api = await apiSession(baseURL, credentials('admin_'))});
test.afterEach(async () => api?.dispose());
const jmap = (page, calls) => api.call(calls);

const modules = async (page, filter, properties) => {
	const [, [, {list}]] = await jmap(page, [['Module/query', {filter}, 'q'],
		['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties}, 'g']]);

	return list
};

/**
 * Opens System settings → Modules as admin
 * @returns {Promise<{app: Object, dialogId: String, gridId: String, tilesId: String}>}
 */
async function openModules(neuralLink, page) {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'modules'),
		  gridId   = await component(app, {className: 'GO.modules.SystemSettingsModuleGrid'}, {rootId: dialogId}),
		  tilesId  = await component(app, {reference: 'tiles'}, {rootId: gridId});

	await until(async () => (await app.getComponent(tilesId, ['records'])).records?.length, 'the modules loaded');

	return {app, dialogId, gridId, tilesId}
}

const tileRecords = async (app, tilesId) => (await app.getComponent(tilesId, ['records'])).records;

test('Modules: Installed / Available filters and the search narrow the tiles', async ({neuralLink, page}) => {
	const {app, gridId, tilesId} = await openModules(neuralLink, page),
		  all = (await tileRecords(app, tilesId)).length,
		  segment = async text => page.locator(`#${gridId} .go-segment`).getByText(text, {exact: true}).click();

	// Installed and Available split the modules
	const keys = async () => (await tileRecords(app, tilesId)).map(r => r.package + '/' + r.name);
	await segment('Installed');
	const installed = await until(async () => {
		const k = await keys();
		return k.length < all && k
	}, 'the installed modules');
	expect((await tileRecords(app, tilesId)).every(r => r.id != null), 'installed ones have an id').toBe(true);

	await segment('Available');
	const available = await until(async () => {
		const k = await keys();
		return k.length < all && k.join() !== installed.join() && k
	}, 'the modules to install');
	// mostly apart: modules/module/store lists legacy/projects2 under both on the cards (server data, not the client)
	expect(available.filter(k => installed.includes(k)).length, 'few modules in both').toBeLessThan(Math.min(available.length, installed.length));

	await segment('All');
	await until(async () => (await tileRecords(app, tilesId)).length === all, 'all modules again');

	// the search of the toolbar
	await app.callMethod(gridId, 'setQuery', ['notes']);
	await until(async () => {
		const records = await tileRecords(app, tilesId);
		return records.length > 0 && records.length < all && records.some(r => r.name === 'notes')
	}, 'the search result')
});

test('System Permissions: a group is added to core\'s permissions and removed again', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	const {app, gridId} = await openModules(neuralLink, page),
		  core   = async () => (await modules(page, {package: 'core', name: 'core'}, ['id', 'permissions']))[0],
		  before = await core(),
		  groups = (await jmap(page, [['Group/query', {filter: {}}, 'q'],
			  ['Group/get', {'#ids': {resultOf: 'q', name: 'Group/query', path: '/ids'}, properties: ['id', 'name']}, 'g']]))[1][1].list,
		  // not Admins (group 1): GroupRights skips it, it has every right anyway
		  extra  = groups.find(g => String(g.id) !== '1' && !before.permissions[g.id]);

	test.skip(!extra, 'every group already has core permissions');

	try {
		await page.locator(`#${gridId}`).getByRole('button', {name: 'System Permissions'}).click();
		const dialogId = await component(app, {className: 'GO.modules.GroupRights'}),
			  tableId  = await component(app, {reference: 'table'}, {rootId: dialogId}),
			  comboId  = await component(app, {reference: 'addGroup'}, {rootId: dialogId}),
			  rows     = async () => (await app.getComponent(tableId, ['records'])).records;

		await until(async () => (await app.getComponent(await component(app, {reference: 'saveButton'}, {rootId: dialogId}), ['disabled'])).disabled === false,
			'the groups loaded');
		const count = (await rows()).length;

		// picked in the group combo like a user: the group becomes the first row
		await page.locator(`#${comboId} input`).first().fill(extra.name);
		const listId = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the combo list');
		await page.locator(`#${listId} .neo-list-item`).filter({hasText: new RegExp('^\\s*' + RegExp.escape(extra.name) + '\\s*$')}).first().click();
		await until(async () => String((await rows())[0]?.groupId) === String(extra.id), 'the group added');
		await page.locator(`#${dialogId} button`).getByText('Save', {exact: true}).click();
		await until(async () => !!(await core()).permissions[extra.id], 'the group saved in core permissions');

		// again: its row's delete removes it, Save sends the list without it
		await page.locator(`#${gridId}`).getByRole('button', {name: 'System Permissions'}).click();
		const againId = await until(async () => {
				  const id = await component(app, {className: 'GO.modules.GroupRights'});
				  return id !== dialogId && id
			  }, 'the dialog again'),
			  againTable = await component(app, {reference: 'table'}, {rootId: againId});

		await until(async () => (await app.getComponent(againTable, ['records'])).records.length === count + 1, 'the saved group listed');
		await page.locator(`#${againId} .go-actiontable-row[data-record-id="${extra.id}"]`).getByRole('button', {name: 'Delete'}).click();
		await until(async () => (await app.getComponent(againTable, ['records'])).records.length === count, 'the row removed');
		await page.locator(`#${againId} button`).getByText('Save', {exact: true}).click();
		await until(async () => !(await core()).permissions[extra.id], 'the group left core permissions')
	} finally {
		const [[, {updated}]] = await jmap(page, [['Module/set', {update: {[before.id]: {permissions: before.permissions}}}, 's']]);
		expect(updated && String(before.id) in updated, 'core permissions put back').toBe(true)
	}
});

test('amd/invoices and sf/invoices each have their own card and address', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	const installed = await Promise.all(['amd', 'sf'].map(pkg => modules(page, {package: pkg, name: 'invoices'}, ['id'])));
	test.skip(installed.some(list => !list.length), 'amd/invoices and sf/invoices are not both installed');

	const {app, dialogId} = await openModules(neuralLink, page);

	expect((await app.getComponent(dialogId, ['itemIds'])).itemIds).toEqual(expect.arrayContaining(['amd-invoices', 'sf-sfinvoices']));

	// both cards have the title "Invoices"; the address tells them apart
	for (const [card, pkg] of [['invoices', 'amd'], ['sfinvoices', 'sf']]) {
		await app.callMethod(dialogId, 'showCard', [card]);
		await component(app, {className: `GO.${pkg}.invoices.view.SystemSettingsPanel`}, {rootId: dialogId});
		await expect(page).toHaveURL(new RegExp(`#systemsettings/${pkg}-${card}$`))
	}

	await app.callMethod(dialogId, 'close')
});
