import {apiSession, component, confirm, credentials, ensureModule, expect, login, openModule, openSystemSettings, test, until} from 'go-neo-e2e';

// OAuth2 client in neo (FEATURES.md of this folder): System settings → OAuth2 Client Settings (the connections and
// ClientDialog), the "Sign in with …" button of an OpenID connection on the login screen, and the "OAuth2 connection"
// of an e-mail account (emailAccount.mjs). Saving an account with a connection needs the provider (Google, Azure):
// what it sends is in tests/oauth2clientEmailAccount.test.mjs.

const name = 'e2e-oauth2-' + Date.now();

let admin;

test.beforeEach(async ({baseURL}) => {
	await ensureModule(baseURL, 'community', 'oauth2client');
	admin = await apiSession(baseURL, credentials('admin_'))
});

test.afterEach(async () => {
	try {
		const destroy = (await connections()).map(c => c.id);
		destroy.length && await admin.call([['Oauth2Client/set', {destroy}, 'd']])
	} finally {
		await admin.dispose()
	}
});

async function connections() {
	const [, [, {list}]] = await admin.call([['Oauth2Client/query', {}, 'q'],
		['Oauth2Client/get', {'#ids': {resultOf: 'q', name: 'Oauth2Client/query', path: '/ids'}, properties: ['id', 'name', 'defaultClientId', 'clientId', 'projectId', 'openId']}, 'g']]);

	return list.filter(c => String(c.name).startsWith(name))
}

/** Picks an item of a combo by its text */
async function pick(page, app, comboId, text) {
	await page.locator(`#${comboId} input`).first().fill(text);
	const listId = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the combo list');
	await page.locator(`#${listId} .neo-list-item`, {hasText: text}).first().click()
}

test('OAuth2 connections: provider, Azure tenant label, OpenID sign-in on the login screen, edit and delete', async ({browser, baseURL, neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'oauth2client'),
		  panelId  = await until(() => component(app, {className: 'GO.community.oauth2client.view.SystemSettingsPanel'}, {rootId: dialogId}), 'the card'),
		  panel    = page.locator('#' + panelId),
		  row      = () => panel.locator('[role=row]', {hasText: name}).filter({visible: true});

	await until(async () => (await app.getComponent(await component(app, {reference: 'saveButton'}, {rootId: dialogId}), ['disabled'])).disabled === false, 'System settings loaded', 30000);
	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: panelId})).click();

	let clientId = await until(() => component(app, {className: 'GO.community.oauth2client.view.ClientDialog'}), 'the connection dialog');
	const fill     = async (field, value) => page.locator(`#${await component(app, {name: field}, {rootId: clientId})} input`).fill(value),
		  label    = async () => (await app.getComponent(await component(app, {reference: 'projectId'}, {rootId: clientId}), ['labelText'])).labelText,
		  provider = await component(app, {className: 'GO.community.oauth2client.form.DefaultClientCombo'}, {rootId: clientId});

	// a new connection needs its secret
	expect((await app.getComponent(await component(app, {name: 'clientSecret'}, {rootId: clientId}), ['required'])).required).toBe(true);

	// Azure calls the project its tenant
	await pick(page, app, provider, 'Azure');
	await until(async () => await label() === 'Tenant Id', 'the tenant label');
	await pick(page, app, provider, 'Google');
	await until(async () => await label() === 'Project Id', 'the project label');

	await fill('name', name);
	await fill('clientId', 'e2e-client.apps.example');
	await fill('clientSecret', 'e2e-secret');
	await fill('projectId', 'e2e-project');
	await page.locator(`#${clientId}`).getByText('Use this connection for single signon with OpenID Connect', {exact: true}).click();
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: clientId})).click();

	const [saved] = await until(async () => (await connections()).length && connections(), 'the connection on the server');
	expect(saved).toMatchObject({clientId: 'e2e-client.apps.example', projectId: 'e2e-project', openId: true});
	expect(String(saved.defaultClientId), 'Google').toBe('1');
	await expect(row()).toContainText('Google');
	await expect(row()).toContainText('e2e-project');

	// an OpenID connection signs in from the login screen
	const guest = await browser.newContext({baseURL}),
		  guestPage = await guest.newPage();
	try {
		await guestPage.goto('/');
		await expect(guestPage.getByText('Sign in with ' + name)).toBeVisible({timeout: 30000})
	} finally {
		await guest.close()
	}

	// edit: the saved secret stays without typing it; an Azure connection shows its tenant when loaded
	await admin.call([['Oauth2Client/set', {update: {[saved.id]: {defaultClientId: 2}}}, 's']]);
	await row().dblclick();
	clientId = await until(() => component(app, {className: 'GO.community.oauth2client.view.ClientDialog'}), 'the connection dialog');
	await until(async () => await label() === 'Tenant Id', 'the tenant label of the loaded Azure connection');
	expect((await app.getComponent(await component(app, {name: 'clientSecret'}, {rootId: clientId}), ['required'])).required).toBe(false);
	await fill('projectId', 'e2e-tenant');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: clientId})).click();
	await until(async () => (await connections())[0]?.projectId === 'e2e-tenant', 'the tenant saved');

	await row().locator('[data-action="goAction-menu"]').click();
	await page.locator('.neo-menu-list:visible').getByText('Delete', {exact: true}).click();
	await confirm(app);
	await until(async () => !(await connections()).length, 'the connection deleted');
	await expect(row()).toHaveCount(0)
});

test('E-mail account: an OAuth2 connection hides the Server card and fills the provider\'s servers', async ({neuralLink, page}) => {
	test.setTimeout(120000);

	const [[, {created}]] = await admin.call([['Oauth2Client/set', {create: {c: {name, defaultClientId: 1, clientId: 'e2e', clientSecret: 'e2e', projectId: 'e2e'}}}, 's']]),
		  [[, {list: [google]}]] = await admin.call([['DefaultClient/get', {ids: [1]}, 'g']]);

	expect(created?.c?.id).toBeTruthy();
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'email');

	await page.locator(`#${viewId} .neo-button`).filter({has: page.locator('.go-icon', {hasText: 'manage_accounts'})}).first().click();

	const listId   = await component(app, {className: 'GO.legacy.email.account.AccountsDialog'});
	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: listId})).click();

	const dialogId = await component(app, {className: 'GO.legacy.email.account.AccountDialog'}),
		  dialog   = page.locator('#' + dialogId),
		  value    = async field => (await app.getComponent(await component(app, {name: field}, {rootId: dialogId}), ['value'])).value,
		  server   = dialog.locator('.neo-tab-header-toolbar').getByText('Server', {exact: true}),
		  email    = name + '@gmail.example';

	await until(async () => await value('name'), 'the new account ready');
	await page.locator(`#${await component(app, {name: 'email'}, {rootId: dialogId})} input`).first().fill(email);
	await expect(server).toBeVisible();

	// the combo sits in Properties; no refresh button for an account that is not saved yet
	const comboId = await component(app, {className: 'GO.community.oauth2client.form.ClientCombo'}, {rootId: dialogId});
	expect((await app.getComponent(await component(app, {reference: 'oauth2RefreshButton'}, {rootId: dialogId}), ['hidden'])).hidden).toBe(true);

	await pick(page, app, comboId, name);
	await expect(server).toBeHidden();
	await until(async () => await value('host') === google.imapHost && await value('smtp_host') === google.smtpHost, 'the provider\'s servers');
	expect(await value('username')).toBe(email);
	expect(String(await value('port'))).toBe(String(google.imapPort));
	expect((await app.getComponent(await component(app, {name: 'password'}, {rootId: dialogId}), ['required'])).required).toBe(false);

	// no connection: the Server card and the required password are back
	await app.setProperties(comboId, {value: null});
	await expect(server).toBeVisible();
	await until(async () => (await app.getComponent(await component(app, {name: 'password'}, {rootId: dialogId}), ['required'])).required === true, 'the password required again');

	await app.callMethod(dialogId, 'close', [false])
});
