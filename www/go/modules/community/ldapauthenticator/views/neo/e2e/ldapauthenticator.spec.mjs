import {apiSession, component, credentials, ensureModule, expect, login, openSystemSettings, test, until} from 'go-neo-e2e';

// LDAP Authenticator in neo (FEATURES.md of this folder): System settings → LDAP Authenticator and its ServerDialog.
// The server connects to the LDAP host when a profile is saved (Server::internalValidate()), and no card instance has
// an LDAP server: this spec covers the switches of the dialog and the refused save; what the dialog sends is in
// tests/authenticatorDialogs.test.mjs.

const host = 'e2e-ldap-' + Date.now() + '.invalid';

test.beforeEach(async ({baseURL}) => {
	await ensureModule(baseURL, 'community', 'ldapauthenticator')
});

test('LDAP Authenticator: the switches show their fields, an unreachable server is refused and nothing is stored', async ({baseURL, neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'community-ldapauthenticator'),
		  panelId  = await until(() => component(app, {className: 'GO.community.ldapauthenticator.view.SystemSettingsPanel'}, {rootId: dialogId}), 'the card');

	await until(async () => (await app.getComponent(await component(app, {reference: 'saveButton'}, {rootId: dialogId}), ['disabled'])).disabled === false, 'System settings loaded', 30000);
	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: panelId})).click();

	const serverId = await until(() => component(app, {className: 'GO.community.ldapauthenticator.view.ServerDialog'}), 'the server dialog'),
		  ref      = reference => component(app, {reference}, {rootId: serverId}),
		  prop     = async (reference, property) => (await app.getComponent(await ref(reference), [property]))[property],
		  toggle   = async reference => page.locator(`#${await ref(reference)} .neo-checkbox-label`).click(),
		  value    = async name => (await app.getComponent(await component(app, {name}, {rootId: serverId}), ['value'])).value;

	// the defaults of a new profile (ExtJS ServerForm)
	await until(async () => await value('port') == 389, 'the defaults');
	expect(await value('usernameAttribute')).toBe('uid');
	expect(await value('syncUsersQuery')).toBe('(objectClass=InetOrgPerson)');

	// no authentication: no bind user; no e-mail accounts: no IMAP / SMTP servers
	expect(await prop('username', 'disabled')).toBe(true);
	expect(await prop('password', 'disabled')).toBe(true);
	expect(await prop('imapFieldset', 'hidden')).toBe(true);
	expect(await prop('smtpFieldset', 'hidden')).toBe(true);

	await toggle('useAuthentication');
	await until(async () => await prop('username', 'disabled') === false && await prop('password', 'disabled') === false, 'the bind user editable');

	await toggle('createEmail');
	await until(async () => await prop('imapFieldset', 'hidden') === false && await prop('smtpFieldset', 'hidden') === false, 'the mail servers shown');

	// SMTP with the user's credentials: no SMTP login of its own
	await toggle('smtpUseUserCredentials');
	await until(async () => await prop('smtpUsername', 'disabled') === true && await prop('smtpPassword', 'disabled') === true, 'the SMTP login disabled');

	// synchronisation: "Delete" only when synchronising, the percentage only when deleting
	expect(await prop('syncUsersDelete', 'hidden')).toBe(true);
	await toggle('syncUsers');
	await until(async () => await prop('syncUsersDelete', 'hidden') === false, 'Delete users shown');
	expect(await prop('syncUsersMax', 'hidden')).toBe(true);
	await toggle('syncUsersDelete');
	await until(async () => await prop('syncUsersMax', 'hidden') === false, 'the user delete percentage shown');

	expect(await prop('syncGroupsDelete', 'hidden')).toBe(true);
	await toggle('syncGroups');
	await toggle('syncGroupsDelete');
	await until(async () => await prop('syncGroupsMax', 'hidden') === false, 'the group delete percentage shown');

	// sync off again (a sync profile's save also schedules the module's "Sync" cron job, which fails on
	// installations where another module has one: a server matter, not this dialog's)
	await toggle('syncUsers');
	await toggle('syncGroups');
	await until(async () => await prop('syncUsersMax', 'hidden') === true, 'the user sync fields hidden');

	// a host that does not answer: the server refuses the profile, the dialog stays open and says why
	const hostId = await component(app, {name: 'hostname'}, {rootId: serverId});
	await page.locator(`#${hostId} input`).fill(host);
	await page.locator('#' + await ref('saveButton')).click();
	await expect(page.locator('#' + serverId)).toContainText("Can't contact LDAP server", {timeout: 60000});
	expect((await app.queryComponent({id: serverId}, ['id'])).length).toBe(1);

	const api = await apiSession(baseURL, credentials('admin_'));
	try {
		const [, [, {list}]] = await api.call([['LdapAuthServer/query', {}, 'q'],
			['LdapAuthServer/get', {'#ids': {resultOf: 'q', name: 'LdapAuthServer/query', path: '/ids'}, properties: ['hostname']}, 'g']]);
		expect(list.filter(server => server.hostname === host)).toEqual([])
	} finally {
		await api.dispose()
	}
});
