import {attachPageSharedAppWorker, cleanUp, component, confirm, credentials, expect, jmap, login, searchToolbar, test, until} from './neuralLink.mjs';
import {exists} from './settingsHelpers.mjs';

// The SMTP account list and dialog of core (GO.smtp.GridPanel, GO.smtp.AccountDialog; docs/neo-test-coverage.md
// card C05). Core has no screen of its own with it: a module's settings card hosts it with its `smtpModule`
// (sf/mailqueue). The spec hosts the list in a window, for the core module, and acts on it like a user: add with the
// card's mail server (mailpit), a test message, search, edit, delete.

const MAILPIT = process.env.NEO_MAILPIT || 'http://localhost:8025',
	  prefix  = 'e2e-c05-smtp-' + Date.now();

test.afterEach(async ({page}) => {
	await cleanUp(page, 'SmtpAccount', 'fromName', prefix, {filter: {text: prefix}})
});

test('SMTP accounts: added with a test message, found by the search, edited and deleted', async ({browser, neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	// the list's class, as a module's card imports it
	const worker = await attachPageSharedAppWorker({browser, page});

	try {
		await worker.evaluate(() => import(new URL('../../../../src/smtp/GridPanel.mjs', self.location.href).href))
	} finally {
		await worker.close()
	}

	const app    = await neuralLink.connectToApp('go'),
		  [main] = await app.queryComponent({className: 'GO.view.MainView'}, ['id', 'appName', 'windowId']),
		  hostId = (await app.createInstance({className: 'GO.Window', config: {appName: main.properties.appName, windowId: main.properties.windowId,
			  title: 'SMTP', modal: true, wrapperStyle: {height: '600px', width: '800px'}}})).id;

	await app.createComponent(hostId, {className: 'GO.smtp.GridPanel', reference: 'e2eSmtp', flex: 1, smtpModule: {package: 'core', name: 'core'}});

	const gridPanelId = await component(app, {reference: 'e2eSmtp'}, {rootId: hostId}),
		  tableId     = await component(app, {reference: 'table'}, {rootId: gridPanelId}),
		  hostnames   = async () => ((await app.getComponent(tableId, ['records'])).records || []).map(r => r.fromEmail),
		  email       = prefix + '@example.localhost',
		  accounts    = async () => {
			  const [, [, {list}]] = await jmap(page, [['SmtpAccount/query', {filter: {text: prefix}}, 'q'],
				  ['SmtpAccount/get', {'#ids': {resultOf: 'q', name: 'SmtpAccount/query', path: '/ids'}}, 'g']]);

			  return list
		  };

	try {
		await app.callMethod(gridPanelId, 'load');
		await page.locator(`#${gridPanelId} .go-smtp-grid-tbar button`).filter({hasText: 'add'}).click();

		let dialogId = await component(app, {className: 'GO.smtp.AccountDialog'});
		const ref    = async name => component(app, {name}, {rootId: dialogId}),
			  input  = async name => page.locator(`#${await ref(name)} input`),
			  saveId = async () => component(app, {reference: 'saveButton'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(await saveId(), ['disabled'])).disabled === false, 'the dialog ready');
		// a new account: port 587, TLS with a checked certificate
		expect((await app.getComponent(await ref('port'), ['value'])).value).toBe(587);
		expect(await app.callMethod(await ref('encryption'), 'getSubmitValue')).toBe('tls');
		expect(await app.getComponent(await ref('verifyCertificate'), ['disabled', 'checked'])).toMatchObject({disabled: false, checked: true});

		await (await input('fromName')).fill(prefix);
		await (await input('fromEmail')).fill(email);
		await (await input('hostname')).fill('go-mailpit');
		await (await input('port')).fill('1025');
		// "None": no certificate to check
		await app.setProperties(await ref('encryption'), {value: ''});
		await until(async () => (await app.getComponent(await ref('verifyCertificate'), ['disabled'])).disabled === true, 'no certificate check without encryption');

		// the test message goes to the sender address with the typed, unsaved server
		const since = new Date(Date.now() - 1000).toISOString();

		await page.locator(`#${dialogId}`).getByText('Send test message', {exact: true}).click();
		await expect(page.locator('.neo-toast', {hasText: 'A message was sent successfully to ' + email})).toBeVisible({timeout: 30000});
		await until(async () => {
			const response = await page.request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}" after:"${since}"`)}`);

			return response.ok() && (await response.json()).messages?.length > 0
		}, 'the test message in mailpit', 30000);
		expect(await accounts()).toEqual([]);

		await page.locator('#' + await saveId()).click();
		await until(async () => !await exists(app, dialogId), 'the dialog to close after save');

		const [saved] = await until(async () => (await accounts()).length && accounts(), 'the account on the server');

		// "None" is null on the server; the account belongs to the list's module
		expect(saved.encryption).toBe(null);
		expect(saved.port).toBe(1025);
		await until(async () => (await hostnames()).includes(email), 'the account in the list');

		// the search finds it, a text that matches nothing empties the list
		await searchToolbar(page, app, await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: gridPanelId}), 'no-such-account-' + Date.now());
		await until(async () => !(await hostnames()).length, 'no match');
		await searchToolbar(page, app, await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: gridPanelId}), prefix);
		await until(async () => (await hostnames()).length === 1, 'the account found');

		// double click: edit; TLS again
		await page.locator(`#${gridPanelId} [role=row]`, {hasText: email}).filter({visible: true}).dblclick();
		dialogId = await component(app, {className: 'GO.smtp.AccountDialog'});
		await until(async () => (await app.getComponent(await ref('hostname'), ['value'])).value === 'go-mailpit', 'the account loaded');
		// loaded "None": shown as such, no certificate check
		await expect(page.locator(`#${await ref('encryption')} input[role=combobox]`)).toHaveValue('None');
		await until(async () => (await app.getComponent(await ref('verifyCertificate'), ['disabled'])).disabled === true, 'no certificate check after load');
		await app.setProperties(await ref('encryption'), {value: 'tls'});
		await page.locator('#' + await saveId()).click();
		await until(async () => !await exists(app, dialogId), 'the dialog to close after save');
		await until(async () => (await accounts())[0]?.encryption === 'tls', 'TLS saved');

		// a server that does not answer: the error names the address
		await page.locator(`#${gridPanelId} [role=row]`, {hasText: email}).filter({visible: true}).dblclick();
		dialogId = await component(app, {className: 'GO.smtp.AccountDialog'});
		await until(async () => (await app.getComponent(await ref('hostname'), ['value'])).value === 'go-mailpit', 'the account loaded');
		await (await input('port')).fill('1');
		await page.locator(`#${dialogId}`).getByText('Send test message', {exact: true}).click();
		await expect(page.locator('.neo-toast', {hasText: 'Failed to send message to ' + email})).toBeVisible({timeout: 60000});
		await app.callMethod(dialogId, 'close', [false]);

		// the row's Delete, confirmed
		await page.locator(`#${gridPanelId} [role=row]`, {hasText: email}).filter({visible: true}).locator('[data-action="goAction-delete"]').click();
		await confirm(app);
		await until(async () => !(await accounts()).length, 'the account deleted');
		await until(async () => !(await hostnames()).length, 'the row gone')
	} finally {
		if (await exists(app, hostId)) {
			await app.callMethod(hostId, 'close')
		}
	}
});
