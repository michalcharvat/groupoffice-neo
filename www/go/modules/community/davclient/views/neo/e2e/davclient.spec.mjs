import {apiSession, component, credentials, ensureModule, expect, login, openMyAccount, test, until} from 'go-neo-e2e';

// DAV accounts in neo (FEATURES.md of this folder): My account → DAV Accounts and AccountDialog. Saving connects to
// the CalDAV server (DavAccount::sync(), always over https), which no card instance has: here the account that fails
// to connect (its error, "Connect" again, ⚠ in the list, Sync reports it) and the two ways to delete it. The found
// calendars (Collections card) are in tests/davclient.test.mjs. Runs as the administrator: the test user has no
// davclient access.

const name = 'e2e-dav-' + Date.now();

let admin;

test.beforeEach(async ({baseURL}) => {
	await ensureModule(baseURL, 'community', 'davclient');
	admin = await apiSession(baseURL, credentials('admin_'))
});

test.afterEach(async () => {
	try {
		const destroy = (await accounts()).map(a => a.id);
		destroy.length && await admin.call([['DavAccount/set', {destroy, keepData: false}, 'd']])
	} finally {
		await admin.dispose()
	}
});

async function accounts() {
	const [, [, {list}]] = await admin.call([['DavAccount/query', {}, 'q'],
		['DavAccount/get', {'#ids': {resultOf: 'q', name: 'DavAccount/query', path: '/ids'}, properties: ['id', 'name', 'host', 'username', 'refreshInterval', 'lastError', 'active']}, 'g']]);

	return list.filter(a => String(a.name).startsWith(name))
}

test('DAV Accounts: an account that can\'t connect shows its error, Sync reports it, deletion asks about the calendars', async ({neuralLink, page}) => {
	test.setTimeout(150000);
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openMyAccount(app),
		  cardsId  = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId});

	await page.locator(`#${cardsId} > .neo-tab-header-toolbar`).getByText('DAV Accounts', {exact: true}).click();

	const panelId = await until(() => component(app, {className: 'GO.community.davclient.view.AccountsPanel'}, {rootId: dialogId}), 'the DAV Accounts card'),
		  panel   = page.locator('#' + panelId),
		  row     = () => panel.locator('[role=row]', {hasText: name}).filter({visible: true});

	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: panelId})).click();

	const accountId = await until(() => component(app, {className: 'GO.community.davclient.view.AccountDialog'}), 'the account dialog'),
		  account   = page.locator('#' + accountId),
		  saveId    = await component(app, {reference: 'saveButton'}, {rootId: accountId}),
		  fill      = async (field, value) => page.locator(`#${await component(app, {name: field}, {rootId: accountId})} input`).first().fill(value);

	// a new account: "Connect", no "Enabled" switch, refreshed every 15 minutes
	await until(async () => (await app.getComponent(saveId, ['text'])).text === 'Connect', 'Connect');
	expect((await app.getComponent(await component(app, {reference: 'activeField'}, {rootId: accountId}), ['hidden'])).hidden).toBe(true);
	expect(String((await app.getComponent(await component(app, {name: 'refreshInterval'}, {rootId: accountId}), ['value'])).value?.id)).toBe('15');

	await fill('name', name);
	await fill('host', name + '.invalid');
	await fill('username', 'e2e');
	await fill('password', 'e2e-dav-secret');

	const interval = await component(app, {name: 'refreshInterval'}, {rootId: accountId});
	await page.locator(`#${interval}`).click();
	const listId = await until(async () => (await app.getComponent(interval, ['list.id']))['list.id'], 'the interval list');
	await page.locator(`#${listId} .neo-list-item`, {hasText: 'Every hour'}).click();

	// Connect: saved with its error, the dialog stays on the server card and offers to connect again
	await page.locator('#' + saveId).click();
	const [saved] = await until(async () => {
		const list = await accounts();
		return list[0]?.lastError && list
	}, 'the account saved with its connection error', 60000);

	expect(saved).toMatchObject({host: name + '.invalid', username: 'e2e', refreshInterval: 60});
	const errorId = await component(app, {reference: 'lastError'}, {rootId: accountId});
	await until(async () => (await app.getComponent(errorId, ['value'])).value === saved.lastError, 'the error in the dialog');
	expect((await app.getComponent(saveId, ['text'])).text).toBe('Connect');
	expect((await app.queryComponent({id: accountId}, ['id'])).length).toBe(1);

	// no calendars yet
	await account.locator('.neo-tab-header-toolbar').getByText('Collections', {exact: true}).click();
	expect((await app.getComponent(await component(app, {reference: 'collections'}, {rootId: accountId}), ['records'])).records).toEqual([]);
	await app.callMethod(accountId, 'close', [false]);

	// the list: ⚠ with the error as tooltip, no collections
	await expect(row()).toContainText('⚠');
	await expect(row().locator('span[title]').first()).toHaveAttribute('title', saved.lastError);

	// Sync: the failure is reported, the list stays
	await row().locator('[data-action="goAction-sync"]').click();
	// the host does not resolve: the server's message (as lastError says)
	await expect(page.locator('.neo-toast', {hasText: /resolve host|connect/i}).last()).toBeVisible({timeout: 30000});
	expect((await accounts()).length).toBe(1);

	// ⋮ Delete → Cancel keeps it
	const ask = async () => {
		await row().locator('[data-action="goAction-menu"]').click();
		await page.locator('.neo-menu-list:visible').getByText('Delete', {exact: true}).click();
		const keepId = await until(() => component(app, {className: 'GO.community.davclient.view.KeepDataDialog'}), 'Keep calendar data?');
		await expect(page.locator('#' + keepId)).toContainText('Do you want to keep the synchronised calendars or delete those as well?');
		return page.locator('#' + keepId)
	};

	await (await ask()).getByText('Cancel', {exact: true}).click();
	await page.waitForTimeout(500);
	expect((await accounts()).length).toBe(1);

	// Keep calendar data: the account goes
	await (await ask()).getByText('Keep calendar data', {exact: true}).click();
	await until(async () => !(await accounts()).length, 'the account deleted');
	await expect(row()).toHaveCount(0)
});
