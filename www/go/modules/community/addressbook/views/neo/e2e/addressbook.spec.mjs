import {cleanUp, component, confirm, credentials, expect, jmap, login, openDetail, openModule, openMyAccount, records, saveDialog, test, until} from 'go-neo-e2e';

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

test.afterEach(({page}) => cleanUp(page, 'AddressBookGroup', 'name', lastName, {filter: {}}));

test('addressbook: Remove from group takes the groups from the server, not from a stale grid record', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'addressbook');

	await app.callMethod(viewId, 'initialLoad.then');

	const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}}, 'q']]),
		  [[, {created: {g}}]]         = await jmap(page, [['AddressBookGroup/set', {create: {g: {name: lastName, addressBookId}}}, 's']]),
		  [[, {created: {c}}]]         = await jmap(page, [['Contact/set', {create: {c: {firstName: 'Group', lastName, addressBookId, groups: [g.id]}}}, 's']]);

	// the grid record was loaded before the contact joined the group
	expect(await app.callMethod(viewId, 'removeFromGroup', [[{id: c.id, groups: []}], g.id])).toBe(true);

	const [[, {list: [contact]}]] = await jmap(page, [['Contact/get', {ids: [c.id], properties: ['id', 'addressBookId', 'groups']}, 'g']]);

	expect(contact.groups.map(String)).not.toContain(String(g.id))
});

test.afterEach(({page}) => cleanUp(page, 'FieldSet', 'name', lastName, {filter: {entities: ['Contact']}}));

test('addressbook: the profile card shows only the Contact field sets whose filter matches the profile contact', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const {userId}             = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [userId], properties: ['profile']}, 'g']]),
		  own                  = user.profile.addressBookId,
		  [[, {ids}]]          = await jmap(page, [['AddressBook/query', {}, 'q']]),
		  other                = ids.find(id => String(id) !== String(own));

	// a required field in the hidden set would block saving My account
	const [[, sets], [, fields]] = await jmap(page, [['FieldSet/set', {create: {
		match: {name: lastName + ' match', entity: 'Contact', filter: {addressBookId: [own]}},
		other: {name: lastName + ' other', entity: 'Contact', filter: {addressBookId: [other]}}
	}}, 's'], ['Field/set', {create: {
		x: {name: 'Required', databaseName: 'e2eRequired' + Date.now(), type: 'Text', fieldSetId: '#other', required: true}
	}}, 'f']]);

	expect([sets.notCreated ?? null, fields.notCreated ?? null, Object.keys(sets.created || {}).length]).toEqual([null, null, 2]);

	// the custom field sets load once per page
	await page.reload();
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

	await openMyAccount(await neuralLink.connectToApp('go'));
	await page.getByText('Profile', {exact: true}).first().click();

	const legends = page.locator('.go-addressbook-profile .go-cf-legend');

	await expect(legends.filter({hasText: lastName + ' match'})).toBeVisible();
	await expect(legends.filter({hasText: lastName + ' other'})).toBeHidden()
});
