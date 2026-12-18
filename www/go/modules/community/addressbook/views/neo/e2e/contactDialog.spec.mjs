import {component, expect, login, openModule, test, until} from 'go-neo-e2e';

// classic ContactDialog look: the name parts show while the name is edited, the bar has a "Links" text button
test('addressbook: contact dialog shows the name parts only while the name is edited', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'addressbook');

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(viewId, 'openDialog', [null, {isOrganization: false}]);

	const dialogId = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'}),
		  ref      = reference => component(app, {reference}, {rootId: dialogId}),
		  partsId  = await ref('nameParts'),
		  hidden   = async () => (await app.getComponent(partsId, ['hidden'])).hidden;

	await until(async () => (await app.getComponent(await ref('saveButton'), ['disabled'])).disabled === false, 'the dialog ready');

	expect(await hidden()).toBe(true);

	await page.locator('#' + await ref('nameField') + ' input').click();
	await until(async () => !await hidden(), 'the name parts after a click into the name');

	// within the name area the parts stay
	await page.locator('#' + await component(app, {name: 'firstName'}, {rootId: partsId}) + ' input').fill('Neo');
	expect(await hidden()).toBe(false);

	await page.locator('#' + await ref('jobTitleField') + ' input').click();
	await until(hidden, 'the name parts hidden when the focus leaves the name');

	expect((await app.getComponent(await ref('nameField'), ['value'])).value).toBe('Neo');
	await expect(page.locator('#' + await ref('createLinkButton'))).toContainText('Links');
});
