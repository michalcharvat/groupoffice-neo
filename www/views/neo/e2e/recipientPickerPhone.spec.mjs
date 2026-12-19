import {cleanUp, component, credentials, expect, jmap, login, openModule, records, searchToolbar, test, until} from './neuralLink.mjs';

// GO.view.RecipientPicker ("Select people") on a phone: full screen, one GO.list.PhoneList per tab, a tap ticks a
// person, the side panel (address books, groups, filters) behind "Filter" with the active filter as a chip, the
// ticks outlive searches, filters and tab switches, "Add selected (n)" adds the ticked people of every tab.
// SHOT=<dir> saves screenshots of the steps.

const name = `e2e picker phone ${Date.now()}`;

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Contact', 'name', name)
});

const shot = (page, file) => process.env.SHOT ? page.screenshot({path: `${process.env.SHOT}/${file}.png`}) : null;

test('RecipientPicker on a phone: tick users and contacts, filter by an address book, add to To', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const emails = ['a', 'b'].map(c => `${c}${Date.now()}@example.test`),
		  // an address book the test user may add to (users cannot create one)
		  [, [, {list: [book]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}}, 'q'],
			  ['AddressBook/get', {'#ids': {resultOf: 'q', name: 'AddressBook/query', path: '/ids'}, properties: ['id', 'name']}, 'g']]);

	await jmap(page, [['Contact/set', {create: Object.fromEntries(emails.map((email, i) => ['c' + i, {
		addressBookId: book.id, firstName: name, lastName: String(i), name: `${name} ${i}`, emailAddresses: [{type: 'work', email}]
	}]))}, 's']]);

	const [, [, {list: users}]] = await jmap(page, [['Principal/query', {filter: {entity: 'User', text: 'neo'}}, 'q'],
		['Principal/get', {'#ids': {resultOf: 'q', name: 'Principal/query', path: '/ids'}, properties: ['id', 'email', 'description']}, 'g']]);
	const user = users.find(u => u.email && /^neo/.test(u.description || ''));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'email');

	await app.callMethod(viewId, 'onCompose');

	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
		  comboId    = await component(app, {reference: 'toField'}, {rootId: composerId}),
		  toEmails   = async () => ((await app.getComponent(comboId, ['value'])).value || []).map(r => String(r.email).toLowerCase());

	try {
		await page.locator('#' + comboId + ' .go-recipients-picker-btn').tap();

		const pickerId = await component(app, {className: 'GO.view.RecipientPicker'}),
			  picker   = page.locator('#' + pickerId),
			  button   = text => picker.getByRole('button', {name: text, exact: true}),
			  tile     = (key, text) => picker.locator(`.go-recipient-picker-main .go-list-tile`).filter({hasText: text}).first();

		await until(async () => (await app.getComponent(pickerId, ['isPhone'])).isPhone === true, 'the phone layout');

		// full screen
		const box = await picker.boundingBox();
		expect(Math.round(box.width)).toBe(390);
		expect(Math.round(box.height)).toBe(844);

		// Users: search, tap ticks
		await searchToolbar(page, app, await component(app, {reference: 'search-User'}, {rootId: pickerId}), user.description);
		await tile('User', user.email).tap();
		await expect(button('Add selected (1)')).toBeVisible();
		await expect(tile('User', user.email).locator('.go-list-tile-leading')).toContainText('check_circle');
		await shot(page, 'phone-users-ticked');

		// Contacts: "Filter" shows the address books, a tap on one filters, the chip names it
		await picker.getByText('Contacts', {exact: true}).first().tap();

		const gridId = await component(app, {reference: 'grid-Contact'}, {rootId: pickerId}),
			  filter = async () => (await app.callMethod(gridId, 'store.getJmapFilter')) || {},
			  treeId = await component(app, {className: 'GO.community.addressbook.view.AddressBookTree'}, {rootId: pickerId});

		const filterButton = page.locator('#' + await component(app, {reference: 'filter-Contact'}, {rootId: pickerId}));

		await filterButton.tap();
		await expect(page.locator('#' + treeId)).toBeVisible();
		await page.locator('#' + treeId).getByText(book.name, {exact: true}).first().tap();
		await until(async () => JSON.stringify((await filter()).addressBookId) === JSON.stringify([String(book.id)]), 'the address book filter');
		await shot(page, 'phone-contacts-filter');
		await expect(filterButton).toContainText('Done');
		await filterButton.tap();
		await expect(page.locator('#' + treeId)).toBeHidden();

		const chip     = picker.locator('.go-recipient-picker-chip').filter({hasText: book.name}),
			  searchId = await component(app, {reference: 'search-Contact'}, {rootId: pickerId});

		await expect(chip).toBeVisible();
		await searchToolbar(page, app, searchId, name);
		await until(async () => (await records(app, gridId)).length === 2, 'the two contacts of the test');
		await tile('Contact', emails[0]).tap();
		await tile('Contact', emails[1]).tap();
		await expect(button('Add selected (3)')).toBeVisible();
		await shot(page, 'phone-contacts-ticked');

		// another search keeps the ticks
		await searchToolbar(page, app, searchId, emails[1]);
		await until(async () => (await app.callMethod(gridId, 'store.getJmapFilter'))?.text === emails[1] && (await records(app, gridId)).map(r => r.emailAddresses?.[0]?.email).join() === emails[1], 'only the searched contact');
		await expect(tile('Contact', emails[1]).locator('.go-list-tile-leading')).toContainText('check_circle');
		await searchToolbar(page, app, searchId, '');

		// the chip clears the filter, the ticks stay; so does a tab switch
		await chip.tap();
		await until(async () => (await filter()).addressBookId === undefined, 'no address book filter');
		await expect(picker.locator('.go-recipient-picker-chip')).toBeHidden();
		await picker.getByText('Users', {exact: true}).first().tap();
		await picker.getByText('Contacts', {exact: true}).first().tap();
		await expect(button('Add selected (3)')).toBeVisible();

		await button('Add selected (3)').tap();
		await until(async () => !(await app.queryComponent({id: pickerId}, ['id'])).length, 'the picker to close');

		const to = await toEmails();

		expect([user.email, ...emails].every(email => to.includes(email.toLowerCase())), `all three in To: ${to}`).toBe(true);
		await shot(page, 'phone-to');
	} finally {
		await app.callMethod(composerId, 'close').catch(() => {});
		await until(async () => !(await app.queryComponent({id: composerId}, ['id'])).length, 'the composer to close')
	}
});

test('RecipientPicker on a phone: singleSelect picks with one tap', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators; its Recipients demo opens a singleSelect picker for "admin"
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/core/Recipients', windowId);

	const demoId = await component(app, {className: 'GO.dev.demo.Recipients'});

	app.callMethod(demoId, 'onPickOne');

	const pickerId = await component(app, {className: 'GO.view.RecipientPicker'}),
		  gridId   = await component(app, {reference: 'grid-User'}, {rootId: pickerId});

	await until(async () => (await app.getComponent(pickerId, ['isPhone'])).isPhone === true, 'the phone layout');

	const [first] = await until(async () => {
		const list = await records(app, gridId);
		return list.length ? list : null
	}, 'users found for "admin"');

	await shot(page, 'phone-single');
	await page.locator('#' + pickerId + ' .go-list-tile').filter({hasText: first.name}).first().tap();
	await until(async () => !(await app.queryComponent({id: pickerId}, ['id'])).length, 'the picker to close on the tap');
	// the demo shows the picked name
	await expect(page.getByText(first.name).first()).toBeVisible()
});
