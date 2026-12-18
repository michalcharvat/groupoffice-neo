import {component, credentials, expect, jmap, login, openSystemSettings, test, until} from 'go-neo-e2e';

// Office Online (WOPI) in System settings: the services list and the service dialog. A service is saved only after the
// server read the WOPI client's discovery XML from the URL (and refuses internal addresses without
// `wopiAllowInternal`), which no test instance has: the test proves the dialog, the alternative client URI and that the
// server's refusal shows at the URL field; nothing is saved.
test('wopi: the services card, the service dialog and its alternative WOPI client URI', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'wopi'),
		  panelId  = await component(app, {className: 'GO.community.wopi.view.SystemSettingsPanel'}, {rootId: dialogId}),
		  [[, {ids: before}]] = await jmap(page, [['WopiService/query', {}, 'q']]);

	// the card lists the services: name, type, URL
	await expect(page.locator('#' + panelId)).toContainText('Type');
	await expect(page.locator('#' + panelId)).toContainText('URL');

	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: panelId})).click();
	const serviceId = await component(app, {className: 'GO.community.wopi.view.ServiceDialog'}),
		  urlId     = await component(app, {name: 'url'}, {rootId: serviceId}),
		  altId     = await component(app, {reference: 'wopiClientUri'}, {rootId: serviceId}),
		  [, [, {list: [core]}]] = await jmap(page, [['Module/query', {filter: {package: 'core', name: 'core'}}, 'q'],
			  ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['settings']}, 'g']]);

	// the client URI is off until its check box is on, which fills in the GroupOffice URL + /wopi/
	expect((await app.getComponent(altId, ['disabled'])).disabled).toBe(true);
	await page.locator('#' + serviceId).getByText('Use alternative WOPI client URI', {exact: false}).click();
	await until(async () => !(await app.getComponent(altId, ['disabled'])).disabled, 'the client URI enabled');
	const expected = String(core.settings.URL || '').replace(/\/$/, '') + '/wopi/';
	await until(async () => (await app.getComponent(altId, ['value'])).value === expected, 'the client URI prefilled');
	await page.locator('#' + serviceId).getByText('Use alternative WOPI client URI', {exact: false}).click();
	await until(async () => (await app.getComponent(altId, ['disabled'])).disabled, 'the client URI off again');

	// a URL that is no WOPI client: the server's refusal at the URL field, the dialog stays, nothing saved
	await page.locator(`#${urlId} input`).fill('http://localhost/no-wopi-here');
	await until(async () => (await app.getComponent(urlId, ['value'])).value === 'http://localhost/no-wopi-here', 'the typed URL');
	await page.locator('#' + serviceId).getByRole('button', {name: 'Save'}).click();
	await until(async () => /WOPI/i.test(String((await app.getComponent(urlId, ['error'])).error || '')), 'the URL refused');
	expect((await app.queryComponent({className: 'GO.community.wopi.view.ServiceDialog'}, ['mounted'])).some(c => c.properties.mounted)).toBe(true);
	const [[, {ids: after}]] = await jmap(page, [['WopiService/query', {}, 'q']]);
	expect(after).toEqual(before);

	await app.callMethod(serviceId, 'close');
	await app.callMethod(dialogId, 'close');
});
