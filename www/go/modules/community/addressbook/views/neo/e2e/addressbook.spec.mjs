import {cleanUp, component, confirm, expect, login, openDetail, openModule, records, saveDialog, test, until} from 'go-neo-e2e';

const lastName = `E2e${Date.now()}`;

// left behind by a failed run
test.afterEach(({page}) => cleanUp(page, 'Contact', 'lastName', lastName));

test('addressbook: create, show, edit and delete a contact through the UI', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'addressbook'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	// the view's first load (lists, defaults of a new item)
	await app.callMethod(viewId, 'initialLoad.then');

	// create: the handler of the New button's "Contact" menu item
	await app.callMethod(viewId, 'openDialog', [null, {isOrganization: false}]);
	await saveDialog(app, 'GO.addressbook.view.ContactDialog', {firstName: 'Neo', lastName});

	// the grid pages: search for it like the toolbar's search button
	await app.callMethod(viewId, 'onSearch', [lastName]);

	const contact = await until(async () => (await records(app, gridId)).find(r => r.lastName === lastName), 'the new contact in the grid');

	// the detail (GO.addressbook.view.ContactDetail, the contact in `contact`) shows it
	const detailId = await openDetail(app, 'addressbook/contact/' + contact.id, 'contact');

	expect((await app.getComponent(detailId, ['contact'])).contact).toMatchObject({firstName: 'Neo', lastName});

	// edit through the detail's edit button
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
	await saveDialog(app, 'GO.addressbook.view.ContactDialog', {firstName: 'Edited'});
	await until(async () => (await app.getComponent(detailId, ['contact'])).contact?.firstName === 'Edited', 'the edited name in the detail');

	// delete like the detail's More > Delete, confirm
	// callMethod() waits for the method's promise, which waits for the answer: answer first
	const deleting = app.callMethod(viewId, 'deleteContacts', [[(await app.getComponent(detailId, ['contact'])).contact]]);

	await confirm(app);
	await deleting;
	await until(async () => !(await records(app, gridId)).some(r => r.id === contact.id), 'the contact to leave the grid');
});
