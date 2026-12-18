import {apiSession, component, confirm, credentials, ensureModule, expect, login, openSystemSettings, test, until} from 'go-neo-e2e';

// IMAP Authenticator in neo (FEATURES.md of this folder): System settings → IMAP Authenticator, the server profiles
// list and ServerDialog (domains as chips, SMTP credentials switch, encryption None, groups). Saving a profile does
// not connect to the server, so the whole add / edit / delete runs here.

const host = 'e2e-imap-' + Date.now() + '.example';

let admin;

test.beforeEach(async ({baseURL}) => {
	await ensureModule(baseURL, 'community', 'imapauthenticator');
	admin = await apiSession(baseURL, credentials('admin_'))
});

test.afterEach(async () => {
	try {
		const [, [, {list}]] = await admin.call([['ImapAuthServer/query', {}, 'q'],
			['ImapAuthServer/get', {'#ids': {resultOf: 'q', name: 'ImapAuthServer/query', path: '/ids'}, properties: ['id', 'imapHostname']}, 'g']]),
			  destroy = list.filter(server => String(server.imapHostname).startsWith(host)).map(server => server.id);

		destroy.length && await admin.call([['ImapAuthServer/set', {destroy}, 'd']])
	} finally {
		await admin.dispose()
	}
});

const servers = async () => {
	const [, [, {list}]] = await admin.call([['ImapAuthServer/query', {}, 'q'],
		['ImapAuthServer/get', {'#ids': {resultOf: 'q', name: 'ImapAuthServer/query', path: '/ids'}}, 'g']]);

	return list.filter(server => server.imapHostname === host)
};

/** Types a value into a field of the dialog */
async function fill(page, app, dialogId, name, value) {
	await page.locator(`#${await component(app, {name}, {rootId: dialogId})} input`).fill(String(value))
}

test('IMAP Authenticator: a profile is added with a domain and SMTP login, edited to IMAP credentials, deleted', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'community-imapauthenticator'),
		  panelId  = await until(() => component(app, {className: 'GO.community.imapauthenticator.view.SystemSettingsPanel'}, {rootId: dialogId}), 'the card'),
		  panel    = page.locator('#' + panelId),
		  row      = () => panel.locator('[role=row]', {hasText: host}).filter({visible: true});

	await until(async () => (await app.getComponent(await component(app, {reference: 'saveButton'}, {rootId: dialogId}), ['disabled'])).disabled === false, 'System settings loaded', 30000);
	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: panelId})).click();

	let serverId = await until(() => component(app, {className: 'GO.community.imapauthenticator.view.ServerDialog'}), 'the server dialog');
	const ref  = async (reference, id = serverId) => component(app, {reference}, {rootId: id}),
		  prop = async (reference, property) => (await app.getComponent(await ref(reference), [property]))[property];

	// the defaults of a new profile
	await until(async () => (await app.getComponent(await component(app, {name: 'imapPort'}, {rootId: serverId}), ['value'])).value == 143, 'the default port');
	expect((await app.getComponent(await component(app, {name: 'smtpPort'}, {rootId: serverId}), ['value'])).value).toBe(587);
	expect(await prop('smtpUsername', 'disabled')).toBe(false);

	// a domain typed as a chip, the host, an SMTP login of its own
	const domainsId = await component(app, {name: 'domains'}, {rootId: serverId});
	await page.locator(`#${domainsId} input`).fill(host.toUpperCase());
	await page.locator(`#${domainsId} input`).press('Enter');
	await until(async () => (await app.getComponent(domainsId, ['value'])).value?.[0]?.name === host, 'the domain chip, lower case');

	await fill(page, app, serverId, 'imapHostname', host);
	await fill(page, app, serverId, 'smtpHostname', 'smtp.' + host);
	await fill(page, app, serverId, 'smtpUsername', 'mailer');
	await fill(page, app, serverId, 'smtpPassword', 'e2e-smtp-secret');
	await page.locator('#' + await ref('saveButton')).click();

	let [saved] = await until(async () => (await servers()).length && servers(), 'the profile on the server');
	expect(saved).toMatchObject({imapPort: 143, imapEncryption: 'tls', smtpHostname: 'smtp.' + host, smtpUsername: 'mailer', smtpUseUserCredentials: false});
	expect(saved.domains.map(d => d.name)).toEqual([host]);
	await expect(row()).toContainText(host);

	// edit: IMAP credentials switch off the SMTP login (disabled, sent empty), no encryption is stored as null
	await row().dblclick();
	serverId = await until(() => component(app, {className: 'GO.community.imapauthenticator.view.ServerDialog'}), 'the server dialog');
	await until(async () => (await app.getComponent(await component(app, {name: 'imapHostname'}, {rootId: serverId}), ['value'])).value === host, 'the profile loaded');

	const useImap = await ref('smtpUseUserCredentials');
	await page.locator(`#${useImap} .neo-checkbox-label`).click();
	await until(async () => await prop('smtpUsername', 'disabled') === true && await prop('smtpPassword', 'disabled') === true, 'the SMTP login disabled');

	const smtpEncryption = await component(app, {name: 'smtpEncryption'}, {rootId: serverId});
	await app.setProperties(smtpEncryption, {value: ''});
	await page.locator('#' + await ref('saveButton')).click();

	[saved] = await until(async () => {
		const [server] = await servers();
		return server?.smtpUseUserCredentials === true && [server]
	}, 'the profile using the IMAP credentials');
	expect(saved.smtpUsername ?? null).toBe(null);
	expect(saved.smtpEncryption).toBe(null);

	// ⋮ → Delete, confirmed
	await row().locator('[data-action="goAction-menu"]').click();
	await page.locator('.neo-menu-list:visible').getByText('Delete', {exact: true}).click();
	await confirm(app);
	await until(async () => !(await servers()).length, 'the profile deleted');
	await expect(row()).toHaveCount(0)
});
