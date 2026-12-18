import {component, expect, jmap, login, openModule, test, until} from 'go-neo-e2e';

// The contacts tab of core GO.view.RecipientPicker narrows like the classic SelectDialogPanel (PORTING.md): address
// book tree with groups, organization or person, saved filters. Opened from the e-mail composer's "To" field
// (needs an e-mail account). Saves only the last address book of the test user (startIn "remember").
test('addressbook: RecipientPicker contacts narrowed by address book, group, type and saved filters', async ({neuralLink, page}) => {
	await login(page);

	const app        = await neuralLink.connectToApp('go'),
		  viewId     = await openModule(app, 'email');

	await app.callMethod(viewId, 'onCompose');

	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
		  comboId    = await component(app, {className: 'GO.form.RecipientCombo'}, {rootId: composerId});

	app.callMethod(comboId, 'openPicker');

	const pickerId = await component(app, {className: 'GO.view.RecipientPicker'}),
		  treeId   = await component(app, {className: 'GO.community.addressbook.view.AddressBookTree'}, {rootId: pickerId}),
		  gridId   = await component(app, {reference: 'grid-Contact'}, {rootId: pickerId});

	await component(app, {className: 'GO.filter.FilterPanel'}, {rootId: pickerId});
	await page.locator('#' + pickerId).getByText('Contacts', {exact: true}).first().click();

	const filter = async () => (await app.callMethod(gridId, 'store.getJmapFilter')) || {};

	// the books the tree lists: the readable ones
	await until(async () => (await app.getComponent(treeId, ['roots']))?.roots?.length > 0, 'address books in the tree');

	const [, [, {list: books}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 10}, sort: [{property: 'name', isAscending: true}]}, 'q'],
			['AddressBook/get', {'#ids': {resultOf: 'q', name: 'AddressBook/query', path: '/ids'}, properties: ['id', 'name']}, 'g']]),
		  book = books[0];

	// a click on a book's row shows only it
	await page.locator('#' + treeId).getByText(book.name, {exact: true}).first().click();
	await until(async () => JSON.stringify((await filter()).addressBookId) === JSON.stringify([String(book.id)]), 'the address book filter');
	expect((await filter()).hasEmailAddresses).toBe(true);
	expect((await app.callMethod(treeId, 'getCheckedAddressBookIds'))).toEqual([String(book.id)]);

	// a group narrows to its members
	const [, [, {list: groups}]] = await jmap(page, [['AddressBookGroup/query', {filter: {}, limit: 1}, 'q'],
		['AddressBookGroup/get', {'#ids': {resultOf: 'q', name: 'AddressBookGroup/query', path: '/ids'}, properties: ['id', 'name', 'addressBookId']}, 'g']]);

	if (groups.length) {
		await app.callMethod(pickerId, 'onAddressBookSelect', [{entity: 'AddressBookGroup', data: groups[0]}]);
		await until(async () => (await filter()).groupId === String(groups[0].id), 'the group filter');
		expect((await filter()).addressBookId).toEqual([String(groups[0].addressBookId)]);
	}

	// organizations only, then all again
	const typeId = await component(app, {reference: 'contactType'}, {rootId: pickerId});

	await page.locator('#' + typeId).getByText('Organization', {exact: true}).click();
	await until(async () => (await filter()).isOrganization === true, 'the organization filter');
	await page.locator('#' + typeId).getByText('All contacts', {exact: true}).click();
	await until(async () => (await filter()).isOrganization === undefined, 'no type filter');

	await page.locator('#' + pickerId).screenshot({path: test.info().outputPath('recipient-picker-contacts.png')});

	await app.callMethod(pickerId, 'close');
	await app.callMethod(composerId, 'close');
});
