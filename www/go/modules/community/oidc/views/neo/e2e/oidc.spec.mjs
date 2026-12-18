import {apiSession, component, confirm, credentials, ensureModule, expect, login, openSystemSettings, test, until} from 'go-neo-e2e';

// OIDC in neo (FEATURES.md of this folder): System settings → OIDC, the OpenID Connect clients and ClientDialog
// (the redirect URI to register at the provider, copied to the clipboard), and the "Sign in with …" button the login
// screen gets for each client (views/neo/login.php).

const name = 'e2e-oidc-' + Date.now();

let admin;

test.beforeEach(async ({baseURL}) => {
	await ensureModule(baseURL, 'community', 'oidc');
	admin = await apiSession(baseURL, credentials('admin_'))
});

test.afterEach(async () => {
	try {
		const destroy = (await clients()).map(client => client.id);
		destroy.length && await admin.call([['OIDConnectClient/set', {destroy}, 'd']])
	} finally {
		await admin.dispose()
	}
});

async function clients() {
	const [, [, {list}]] = await admin.call([['OIDConnectClient/query', {}, 'q'],
		['OIDConnectClient/get', {'#ids': {resultOf: 'q', name: 'OIDConnectClient/query', path: '/ids'}, properties: ['id', 'name', 'url', 'clientId']}, 'g']]);

	return list.filter(client => String(client.name).startsWith(name))
}

test('OIDC: a client is added with the redirect URI copied, shown on the login screen, edited and deleted', async ({browser, baseURL, context, neuralLink, page}) => {
	test.setTimeout(120000);
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'community-oidc'),
		  panelId  = await until(() => component(app, {className: 'GO.community.oidc.view.SystemSettingsPanel'}, {rootId: dialogId}), 'the OIDC card'),
		  panel    = page.locator('#' + panelId),
		  row      = () => panel.locator('[role=row]', {hasText: name}).filter({visible: true});

	await until(async () => (await app.getComponent(await component(app, {reference: 'saveButton'}, {rootId: dialogId}), ['disabled'])).disabled === false, 'System settings loaded', 30000);
	await expect(panel).toContainText('OpenID Connect clients');
	await panel.getByText('Add', {exact: true}).click();

	let clientId = await until(() => component(app, {className: 'GO.community.oidc.view.ClientDialog'}), 'the client dialog');
	const dialog = () => page.locator('#' + clientId),
		  fill   = async (field, value) => page.locator(`#${await component(app, {name: field}, {rootId: clientId})} input`).fill(value);

	// the redirect URI is absolute and read-only, the copy button puts it on the clipboard
	const redirectId = await component(app, {reference: 'redirectUri'}, {rootId: clientId}),
		  redirect   = (await app.getComponent(redirectId, ['value', 'readOnly']));

	expect(redirect).toMatchObject({readOnly: true, value: new URL('api/page.php/community/oidc/auth', baseURL).href});
	await dialog().getByText('Copy to clipboard', {exact: true}).click();
	await expect(page.locator('.neo-toast').getByText('Copied!')).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(redirect.value);

	await fill('name', name);
	await fill('url', 'https://idp.example/realms/e2e');
	await fill('clientId', 'e2e-client');
	await fill('clientSecret', 'e2e-secret');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: clientId})).click();

	let [saved] = await until(async () => (await clients()).length && clients(), 'the client on the server');
	expect(saved).toMatchObject({name, url: 'https://idp.example/realms/e2e', clientId: 'e2e-client'});
	await expect(row()).toContainText('https://idp.example/realms/e2e');

	// the login screen offers it
	const guest = await browser.newContext({baseURL}),
		  guestPage = await guest.newPage();
	try {
		await guestPage.goto('/');
		await expect(guestPage.getByText('Sign in with ' + name)).toBeVisible({timeout: 30000})
	} finally {
		await guest.close()
	}

	// edit (double click): an empty secret keeps the saved one
	await row().dblclick();
	clientId = await until(() => component(app, {className: 'GO.community.oidc.view.ClientDialog'}), 'the client dialog');
	await until(async () => (await app.getComponent(await component(app, {name: 'name'}, {rootId: clientId}), ['value'])).value === name, 'the client loaded');
	await fill('url', 'https://idp.example/realms/other');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: clientId})).click();
	await until(async () => (await clients())[0]?.url === 'https://idp.example/realms/other', 'the new URL saved');
	await expect(row()).toContainText('https://idp.example/realms/other');

	// ⋮ → Delete, confirmed
	await row().locator('[data-action="goAction-menu"]').click();
	await page.locator('.neo-menu-list:visible').getByText('Delete', {exact: true}).click();
	await confirm(app);
	await until(async () => !(await clients()).length, 'the client deleted');
	await expect(row()).toHaveCount(0)
});
