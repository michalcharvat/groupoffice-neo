import {apiSession, component, confirm, credentials, ensureModule, expect, login, openSystemSettings, test, until} from 'go-neo-e2e';

// API keys in neo (FEATURES.md of this folder): System settings → API Keys. A key gets a name and the user it acts as;
// its access token is shown once, after saving, and works as a Bearer token until the key is deleted. Keys can't be
// edited (GOUI KeyGrid).

const name = 'e2e-apikey-' + Date.now();

let admin;

test.beforeEach(async ({baseURL}) => {
	await ensureModule(baseURL, 'community', 'apikeys');
	admin = await apiSession(baseURL, credentials('admin_'))
});

test.afterEach(async () => {
	try {
		const destroy = (await keys()).map(key => key.id);
		destroy.length && await admin.call([['Key/set', {destroy}, 'd']])
	} finally {
		await admin.dispose()
	}
});

async function keys() {
	const [, [, {list}]] = await admin.call([['Key/query', {}, 'q'],
		['Key/get', {'#ids': {resultOf: 'q', name: 'Key/query', path: '/ids'}, properties: ['id', 'name', 'userId', 'accessToken']}, 'g']]); // without accessToken userId is the caller's

	return list.filter(key => key.name === name)
}

test('API keys: a key for a user shows its token once, the token works until the key is deleted', async ({baseURL, neuralLink, page, playwright}) => {
	test.setTimeout(120000);

	// no cookies: only the token authenticates
	const bearer = await playwright.request.newContext({baseURL}),
		  asToken = () => bearer.get('/api/jmap.php', {headers: {Authorization: 'Bearer ' + token}});
	let token;

	const user = credentials(),
		  [, [, {list: [me]}]] = await admin.call([['User/query', {filter: {text: user.username}}, 'q'],
			  ['User/get', {'#ids': {resultOf: 'q', name: 'User/query', path: '/ids'}, properties: ['id', 'username', 'displayName']}, 'g']]);
	// the list shows the user's principal name (it can differ from displayName on a shared test database)
	const [[, {list: [principal]}]] = await admin.call([['Principal/get', {ids: [me.id], properties: ['name']}, 'p']]);

	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'community-apikeys'),
		  panelId  = await until(() => component(app, {className: 'GO.community.apikeys.view.SystemSettingsPanel'}, {rootId: dialogId}), 'the API keys card'),
		  panel    = page.locator('#' + panelId),
		  row      = () => panel.locator('[role=row]', {hasText: name}).filter({visible: true});

	await until(async () => (await app.getComponent(await component(app, {reference: 'saveButton'}, {rootId: dialogId}), ['disabled'])).disabled === false, 'System settings loaded', 30000);
	await expect(panel).toContainText('API keys can be used for other services to connect to the API.');
	await panel.getByText('Add key', {exact: true}).click();

	const keyId   = await until(() => component(app, {className: 'GO.community.apikeys.view.KeyDialog'}), 'the key dialog'),
		  comboId = await component(app, {className: 'GO.PrincipalCombo'}, {rootId: keyId}),
		  saveId  = await component(app, {reference: 'saveButton'}, {rootId: keyId});

	// both fields are required
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the key dialog ready');
	await page.locator('#' + saveId).click();
	await until(async () => !!(await app.getComponent(comboId, ['error'])).error, 'the user required');
	expect(await keys()).toEqual([]);

	await page.locator(`#${await component(app, {name: 'name'}, {rootId: keyId})} input`).fill(name);
	await page.locator(`#${comboId} input`).first().fill(me.username);
	const listId = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the user list');
	// the search by the (unique) user name has run: one user left, so the click can't land on a row being replaced
	const items = page.locator(`#${listId} .neo-list-item`);
	await expect(items).toHaveCount(1);
	await expect(items).toContainText(me.username);
	await items.click();
	await page.locator('#' + saveId).click();

	// the token, once
	const secretId = await until(() => component(app, {className: 'GO.view.SecretDialog'}), 'the access token dialog');
	token = (await app.getComponent(secretId, ['secret'])).secret;

	await expect(page.locator('#' + secretId)).toContainText("Copy the access token now. It's not possible to view it again.");
	expect(token).toMatch(/\S{20,}/);

	const [saved] = await until(async () => (await keys()).length && keys(), 'the key on the server');
	expect(String(saved.userId)).toBe(String(me.id));
	expect(saved.accessToken, 'the token is shown once only').toBeNull();
	await app.callMethod(secretId, 'close');

	// the list: name and user (the key's user, not the viewing administrator); no edit (double click opens nothing, the row menu has Delete only)
	await expect(row()).toContainText(principal.name);
	await row().dblclick();
	await page.waitForTimeout(500);
	expect(await app.queryComponent({className: 'GO.community.apikeys.view.KeyDialog'}, ['id'])).toEqual([]);

	// the token acts as the user
	const asKey = await asToken();
	expect(asKey.status()).toBe(200);
	expect(String((await asKey.json()).userId)).toBe(String(me.id));

	await row().locator('[data-action="goAction-menu"]').click();
	const menu = page.locator('.neo-menu-list:visible');
	await expect(menu.getByText('Edit', {exact: true})).toHaveCount(0);
	await menu.getByText('Delete', {exact: true}).click();
	await confirm(app);
	await until(async () => !(await keys()).length, 'the key deleted');
	await expect(row()).toHaveCount(0);
	expect((await asToken()).status()).toBe(401);
	await bearer.dispose()
});
