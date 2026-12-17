import {component, expect, jmap, login, openMyAccount, test, until} from './neuralLink.mjs';

// My account → app passwords → Add: an app password needs at least one protocol (go.usersettings.AppPasswordDialog,
// scopes allowBlank false). Without one Save is refused with a message, with one it is created.

// unique per run: the cleanup deletes only this run's password
const label = 'e2e-apppw-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);

/**
 * The run's app passwords (cleanUp() cannot: AppPassword/get needs userId for its permission check)
 * @param {Object} page
 * @returns {Promise<Object[]>}
 */
async function ownTestPasswords(page) {
	const [[, {ids}]] = await jmap(page, [['AppPassword/query', {}, 'q']]),
		  [[, {list}]] = ids.length ? await jmap(page, [['AppPassword/get', {ids, properties: ['id', 'userId', 'label']}, 'g']]) : [[, {list: []}]];

	return list.filter(item => item.label === label)
}

test.afterEach(async ({page}) => {
	const destroy = (await ownTestPasswords(page)).map(item => item.id);

	if (destroy.length) {
		const [[, {notDestroyed}]] = await jmap(page, [['AppPassword/set', {destroy}, 's']]);

		expect(notDestroyed, 'AppPassword left behind').toBeFalsy()
	}
});

test('a new app password without a protocol is refused', async ({neuralLink, page}) => {
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  account  = await openMyAccount(app),
		  panelId  = await component(app, {className: 'GO.usersettings.AppPasswordsPanel'}, {rootId: account});

	await until(async () => (await app.getComponent(panelId, ['hidden'])).hidden === false, 'the app passwords panel');
	await page.locator('#' + panelId).getByText('New app password').click();

	const dialogId = await component(app, {className: 'GO.usersettings.AppPasswordDialog'}),
		  formId   = await component(app, {reference: 'form'}, {rootId: dialogId}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
		  dialog   = page.locator('#' + dialogId);

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
	await app.callMethod(formId, 'setValues', [{label}]);

	// no protocol: refused, the dialog stays open with the message, nothing saved
	await page.locator('#' + saveId).click();
	await expect(dialog.locator('.go-form-error')).toHaveText('Select at least one item');
	expect((await app.queryComponent({id: dialogId}, ['id'])).length).toBe(1);

	expect(await ownTestPasswords(page)).toEqual([]);

	// one protocol: saved, the secret is shown once
	await dialog.getByText('WebDAV, CalDAV, CardDAV').click();
	await page.locator('#' + saveId).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save');

	const secretId = await component(app, {className: 'GO.view.SecretDialog'});

	await app.callMethod(secretId, 'close');
	expect(await ownTestPasswords(page)).toHaveLength(1);
	await app.callMethod(account, 'close')
});
