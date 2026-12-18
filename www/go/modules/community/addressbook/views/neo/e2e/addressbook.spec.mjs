import {apiSession, cleanUp, component, confirm, credentials, expect, jmap, login, openDetail, openModule, openMyAccount, records, saveDialog, test, until} from 'go-neo-e2e';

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
	await saveDialog(app, 'GO.community.addressbook.view.ContactDialog', {firstName: 'Neo', lastName});

	// the grid pages: search for it like the toolbar's search button
	await app.callMethod(viewId, 'onSearch', [lastName]);

	const contact = await until(async () => (await records(app, gridId)).find(r => r.lastName === lastName), 'the new contact in the grid');

	// the detail (GO.community.addressbook.view.ContactDetail, a GO.detail.Panel) shows it
	const detailId = await openDetail(app, 'addressbook/contact/' + contact.id);

	expect((await app.getComponent(detailId, ['record'])).record).toMatchObject({firstName: 'Neo', lastName});

	// edit through the detail's edit button
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
	await saveDialog(app, 'GO.community.addressbook.view.ContactDialog', {firstName: 'Edited'});
	await until(async () => (await app.getComponent(detailId, ['record'])).record?.firstName === 'Edited', 'the edited name in the detail');

	// delete like the detail's More > Delete, confirm
	// callMethod() waits for the method's promise, which waits for the answer: answer first
	const deleting = app.callMethod(viewId, 'deleteContacts', [[(await app.getComponent(detailId, ['record'])).record]]);

	await confirm(app);
	await deleting;
	await until(async () => !(await records(app, gridId)).some(r => r.id === contact.id), 'the contact to leave the grid');
	// the detail empties and the hash goes back to the module root, not the deleted record's route
	await until(async () => new URL(page.url()).hash === '#addressbook', 'the hash back to #addressbook');
	expect((await app.getComponent(detailId, ['record'])).record).toBeFalsy();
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
	test.setTimeout(90_000);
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

// On a phone (390px, touch): organizations get a square avatar, people a round one; a swipe right shows Call and
// Edit, left Delete, dimmed without a phone number or without write / delete access. The read-only address book is
// the admin's, shared to the test user with read (cleaned up by name).
test.describe('addressbook on a phone', () => {
	test.use({viewport: {width: 390, height: 844}, hasTouch: true});

	/**
	 * A horizontal touch swipe over the element (as notesPhone.spec.mjs): leftwards (dx < 0) from its right part.
	 * @param {import('@playwright/test').Page} page
	 * @param {import('@playwright/test').Locator} locator
	 * @param {Number} dx px
	 */
	async function swipe(page, locator, dx) {
		const box = await locator.boundingBox(),
			  cdp = await page.context().newCDPSession(page),
			  y   = box.y + box.height / 2,
			  x0  = box.x + box.width * (dx < 0 ? .8 : .2),
			  touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]});

		await touch('touchStart', x0);

		for (let step = 1; step <= 10; step++) {
			await touch('touchMove', x0 + dx * step / 10);
			await page.waitForTimeout(16)
		}

		await touch('touchEnd', x0 + dx);
		await cdp.detach()
	}

	test('addressbook on a phone: a letter header above the first contact of each letter, none when sorted by another column', async ({neuralLink, page}) => {
		await login(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'addressbook'),
			  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

		await app.callMethod(viewId, 'initialLoad.then');

		const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}}, 'q']]);

		// sorted by name; the last names start with the same letter, so the letters hold for either "sort names by"
		// (organizations sort by name)
		const [[, {created}]] = await jmap(page, [['Contact/set', {create: {
			a: {firstName: 'Alpha', lastName: 'Alpha ' + lastName, addressBookId},
			b: {firstName: 'Anna', lastName: 'Anna ' + lastName, addressBookId},
			c: {firstName: 'Bravo', lastName: 'Bravo ' + lastName, addressBookId},
			d: {name: 'Charlie ' + lastName, isOrganization: true, addressBookId}
		}}, 's']]);

		try {
			await app.callMethod(viewId, 'onSearch', [lastName]);
			await until(async () => (await records(app, gridId)).filter(r => r.name?.includes(lastName)).length === 4, 'the four contacts in the grid');

			const grid    = page.locator('#' + gridId),
				  headers = grid.locator('.go-phone-list-section-start'),
				  letters = async () => headers.evaluateAll(nodes => nodes.map(node => node.dataset.section));

			await expect(grid).toHaveClass(/go-grid-phone/);
			await expect.poll(letters).toEqual(['A', 'B', 'C']);
			await expect(headers.first()).toContainText('Alpha');

			// the header band sits above the card: the row is taller than a row without one
			const plain = grid.locator('.go-phone-list .neo-list-item:not(.go-phone-list-section-start)', {hasText: 'Anna'}),
				  [withHeader, without] = [await headers.first().boundingBox(), await plain.boundingBox()];

			expect(withHeader.height).toBeGreaterThan(without.height + 20);

			// another sort column: no headers
			await app.callMethod(gridId, 'store.sort', [{property: 'createdAt', direction: 'DESC'}]);
			await expect(headers).toHaveCount(0);

			// back to the name: the letters again
			await app.callMethod(gridId, 'store.sort', [{property: 'name', direction: 'ASC'}]);
			await expect.poll(letters).toEqual(['A', 'B', 'C'])
		} finally {
			// the clean-up after each test matches last names starting with lastName
			await jmap(page, [['Contact/set', {destroy: Object.values(created).map(contact => contact.id)}, 's']])
		}
	});

	test('addressbook on a phone: square organization avatar, swipe Call / Edit / Delete', async ({baseURL, neuralLink, page}) => {
		test.setTimeout(90_000);
		const admin = await apiSession(baseURL, credentials('admin_'));

		try {
			await login(page);

			const app    = await neuralLink.connectToApp('go'),
				  viewId = await openModule(app, 'addressbook'),
				  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

			await app.callMethod(viewId, 'initialLoad.then');

			const user = credentials(),
				  [[, {ids: [userId]}]] = await admin.call([['User/query', {filter: {text: user.username}}, 'q']]),
				  [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [userId], properties: ['personalGroup']}, 'g']]),
				  [[, {created: {b: readBook}}]] = await admin.call([['AddressBook/set', {create: {b: {name: lastName + ' read', acl: {[personalGroup.id]: 10}}}}, 's']]);

			await admin.call([['Contact/set', {create: {r: {firstName: 'Read', lastName, addressBookId: readBook.id}}}, 's']]);

			// delete access: the swiped Delete must run
			const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 40}}, 'q']]);

			const [[, {created: {p: person}}]] = await jmap(page, [['Contact/set', {create: {
				o: {name: lastName + ' Org', isOrganization: true, addressBookId, phoneNumbers: [{type: 'work', number: '+420123456789'}]},
				p: {firstName: 'Person', lastName, addressBookId}
			}}, 's']]);

			await app.callMethod(viewId, 'onSearch', [lastName]);
			await until(async () => (await records(app, gridId)).filter(r => r.name?.includes(lastName)).length === 3, 'the three contacts in the grid');

			const grid      = page.locator('#' + gridId),
				  orgTile    = grid.locator('.go-list-tile', {hasText: lastName + ' Org'}),
				  personTile = grid.locator('.go-list-tile', {hasText: 'Person'}),
				  readTile   = grid.locator('.go-list-tile', {hasText: 'Read'}),
				  action     = (tile, text) => tile.locator('.go-swipe-action', {hasText: text}),
				  // a CDP touch swipe now and then opens nothing (Chrome may take it for a tap): swipe again
				  swipeOpen  = async (tile, dx, text) => {
					  await expect(async () => {
						  await app.callMethod(viewId, 'activatePanel', ['center']);
						  await swipe(page, tile, dx);
						  await page.waitForTimeout(300);
						  await expect(action(tile, text)).toBeVisible({timeout: 500})
					  }).toPass()
				  },
				  close      = async (tile, text) => {
					  await tile.locator('.go-list-tile-title').tap();
					  await expect(action(tile, text)).toBeHidden()
				  };

			await expect(grid).toHaveClass(/go-grid-phone/);

			// the organization's avatar is square, the person's round
			await expect(orgTile.locator('.go-list-tile-leading > .go-avatar')).toHaveClass(/go-avatar-square/);
			await expect(personTile.locator('.go-list-tile-leading > .go-avatar')).not.toHaveClass(/go-avatar-square/);
			await expect(personTile.locator('.go-list-tile-leading > .go-avatar')).toHaveCSS('border-radius', '50%');
			await expect(orgTile.locator('.go-list-tile-leading > .go-avatar')).not.toHaveCSS('border-radius', '50%');

			// swipe right: Call (with a phone number) then Edit
			await swipeOpen(orgTile, 200, 'Call');
			await expect(action(orgTile, 'Call')).not.toHaveClass(/go-disabled/);
			await expect(action(orgTile, 'Edit')).not.toHaveClass(/go-disabled/);
			await close(orgTile, 'Call');

			// no phone number: Call dimmed; Edit opens the contact's dialog
			await swipeOpen(personTile, 200, 'Call');
			await expect(action(personTile, 'Call')).toHaveClass(/go-disabled/);
			await action(personTile, 'Edit').tap();
			const dialogId = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'});
			await until(async () => String((await app.getComponent(dialogId, ['entityId'])).entityId) === String(person.id), 'the dialog edits the swiped contact');
			await app.callMethod(dialogId, 'close');

			// read only: Edit and Delete dimmed
			await swipeOpen(readTile, 200, 'Edit');
			await expect(action(readTile, 'Edit')).toHaveClass(/go-disabled/);
			await close(readTile, 'Edit');
			await swipeOpen(readTile, -200, 'Delete');
			await expect(action(readTile, 'Delete')).toHaveClass(/go-disabled/);
			await close(readTile, 'Delete');

			// swipe left: Delete asks, then the person is gone
			await swipeOpen(personTile, -200, 'Delete');
			await action(personTile, 'Delete').tap();
			await confirm(app);
			await until(async () => !(await records(app, gridId)).some(r => r.firstName === 'Person' && r.lastName === lastName), 'the swiped contact deleted')
		} finally {
			const [[, {ids}]] = await admin.call([['AddressBook/query', {filter: {}}, 'q']]),
				  [[, {list}]] = await admin.call([['AddressBook/get', {ids, properties: ['id', 'name']}, 'g']]),
				  destroy = list.filter(b => b.name.startsWith(lastName)).map(b => b.id);

			destroy.length && await admin.call([['AddressBook/set', {destroy}, 'd']]);
			await admin.dispose()
		}
	});
});
