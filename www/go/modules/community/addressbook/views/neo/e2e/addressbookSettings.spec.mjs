import {component, credentials, expect, jmap, login, openSystemSettings, test, until} from 'go-neo-e2e';

// System settings → Address book (an administrator): the values the server has, the address book chips only for
// "exclude" / "include" auto linking. Nothing is saved. FEATURES.md row 64.
test('addressbook System settings: personal address books, automatic e-mail linking and its address books', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'community-addressbook'),
		  panelId  = await component(app, {className: 'GO.community.addressbook.view.SystemSettingsPanel'}, {rootId: dialogId}),
		  [, [, {list: [mod]}]] = await jmap(page, [['Module/query', {filter: {name: 'addressbook', package: 'community'}}, 'q'],
			  ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['settings']}, 'g']]),
		  personalId = await component(app, {name: 'settings.createPersonalAddressBooks'}, {rootId: panelId}),
		  autoLinkId = await component(app, {name: 'settings.autoLink'}, {rootId: panelId}),
		  chipsId    = await component(app, {reference: 'autoLinkAddressBookIds'}, {rootId: panelId}),
		  hidden     = async () => (await app.getComponent(chipsId, ['hidden'])).hidden;

	// the loaded values are the server's
	await until(async () => (await app.getComponent(personalId, ['checked'])).checked === !!mod.settings.createPersonalAddressBooks, 'the personal books setting');
	await until(async () => String((await app.getComponent(autoLinkId, ['value'])).value?.id ?? (await app.getComponent(autoLinkId, ['value'])).value) === String(mod.settings.autoLink), 'the auto link setting');
	expect(await hidden()).toBe(!['excl', 'incl'].includes(mod.settings.autoLink));

	// without the savemailas module auto linking can't be set (read from the session, not from the control under test)
	const session    = await (await page.request.get('/api/jmap.php')).json(),
		  saveMailAs = !!session.capabilities?.['go:legacy:savemailas'];

	expect((await app.getComponent(autoLinkId, ['disabled'])).disabled).toBe(!saveMailAs);

	if (!saveMailAs) {
		return
	}

	const pick = async text => {
		await page.locator(`#${autoLinkId}-trigger-picker`).click();
		await page.locator(`#${autoLinkId}__picker`).getByRole('option', {name: text, exact: true}).click()
	};

	await pick('Only link to the contacts from the address books below');
	await until(async () => await hidden() === false, 'the address books for "include"');
	await pick("Don't link automatically to contacts");
	await until(async () => await hidden() === true, 'no address books for "off"');
	await pick('Exclude contacts from the address books below');
	await until(async () => await hidden() === false, 'the address books for "exclude"');
	await expect(page.locator('#' + chipsId)).toBeVisible();
	// nothing saved: the dialog closes without Save
	await app.callMethod(dialogId, 'close')
});
