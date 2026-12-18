import {apiSession, cleanUp, component, credentials, expect, jmap, login, openModule, records, test, until} from 'go-neo-e2e';
import {abHelpers, sharedBooks} from './helpers.mjs';

// The west panel of the address book: the views (all, starred, organizations, contacts), the address book tree with
// its search, check boxes, groups and row menus, the title and the New button. Driven like a user: clicks on the
// rows, check boxes, carets, ⋮ menus and buttons; JMAP sets up and checks the end state. FEATURES.md rows 8-24.

const prefix = `E2eTree${Date.now()}`;

test.setTimeout(180000);

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Contact', 'name', prefix);
	await cleanUp(page, 'AddressBookGroup', 'name', prefix, {filter: {}})
});

test('addressbook west: views, tree search, a book, two books, a group, the title', async ({baseURL, neuralLink, page}) => {
	// made before the app loads address books (a JMAP change after that waits for a push)
	const books = await sharedBooks(baseURL, [prefix + ' A', prefix + ' B']),
		  [bookA, bookB] = books.ids;

	try {
		await login(page);

		const [[, {created: {g}}]] = await jmap(page, [['AddressBookGroup/set', {create: {g: {name: prefix + ' G', addressBookId: bookA}}}, 's']]);

		await jmap(page, [['Contact/set', {create: {
			p: {firstName: 'Person', lastName: prefix, addressBookId: bookA, groups: [g.id]},
			o: {name: prefix + ' Org', isOrganization: true, starred: true, addressBookId: bookA},
			q: {firstName: 'Other', lastName: prefix, addressBookId: bookB}
		}}, 's']]);

		const app = await neuralLink.connectToApp('go'),
			  ab  = await abHelpers(page, app),
			  names = async () => (await records(app, ab.gridId)).map(r => r.name).sort(),
			  filter = async () => (await app.callMethod(ab.gridId, 'store.getJmapFilter')) || {};

		// row 10: the tree search lists only the matching books
		await ab.searchTree(prefix);
		await until(async () => JSON.stringify((await ab.treeRoots()).map(n => n.text)) === JSON.stringify([prefix + ' A', prefix + ' B']), 'the two books found');

		// row 11: a click on a book shows only it; its name is the title; it is the only checked book
		await ab.treeRow(prefix + ' A').locator('.go-tree-label').click();
		await until(async () => JSON.stringify((await filter()).addressBookId) === JSON.stringify([bookA]), 'book A filter');
		await until(async () => JSON.stringify(await names()) === JSON.stringify([prefix + ' Org', 'Person ' + prefix].sort()), 'the contacts of A');
		expect(await ab.title()).toBe(prefix + ' A');
		expect(await app.callMethod(ab.treeId, 'getCheckedAddressBookIds')).toEqual([bookA]);

		// row 12: a second check box adds book B, the title names both
		await ab.treeRow(prefix + ' B').locator('.go-check').click();
		await until(async () => (await filter()).addressBookId?.length === 2, 'books A and B');
		await until(async () => (await names()).length === 3, 'the contacts of A and B');
		expect(await ab.title()).toBe(prefix + ' A, ' + prefix + ' B');

		// row 8: organizations, starred, persons, all
		await ab.nav('Organization');
		await until(async () => (await filter()).isOrganization === true, 'organizations only');
		await until(async () => JSON.stringify(await names()) === JSON.stringify([prefix + ' Org']), 'the organization');
		await ab.nav('Contacts');
		await until(async () => (await filter()).isOrganization === false, 'persons only');
		await until(async () => (await names()).length === 2, 'the two persons');
		await ab.nav('Starred');
		await until(async () => (await filter()).starred === true && (await filter()).isOrganization === undefined, 'starred only');
		await until(async () => JSON.stringify(await names()) === JSON.stringify([prefix + ' Org']), 'the starred organization');
		await ab.nav('All contacts');
		await until(async () => (await names()).length === 3, 'all three again');

		// row 13: the caret shows the groups of a book; a click on a group shows its members, the group is the title
		await ab.treeRow(prefix + ' A').locator('.go-tree-caret').click();
		await expect(ab.treeRow(prefix + ' G')).toBeVisible();
		await ab.treeRow(prefix + ' G').locator('.go-tree-label').click();
		await until(async () => String((await filter()).groupId) === String(g.id), 'the group filter');
		await until(async () => JSON.stringify(await names()) === JSON.stringify(['Person ' + prefix]), 'the group member');
		expect(await ab.title()).toBe(prefix + ' G');
		expect(await app.callMethod(ab.treeId, 'getCheckedAddressBookIds')).toEqual([bookA]);

		// row 12: unchecking every book shows all contacts again, "All contacts" is the title
		await ab.treeRow(prefix + ' A').locator('.go-check').click();
		await until(async () => (await filter()).addressBookId === undefined && (await filter()).groupId === undefined, 'no book filter');
		expect(await ab.title()).toBe('All contacts');
	} finally {
		await books.dispose()
	}
});

// an administrator: the test user may not create or delete address books (mayChangeAddressbooks)
test('addressbook west: the ⋮ menus add, edit and delete groups and address books; the + adds a book', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created: {a}}]] = await jmap(page, [['AddressBook/set', {create: {a: {name: prefix + ' M'}}}, 's']]),
		  bookId = String(a.id),
		  get    = async (entity, ids, properties) => (await jmap(page, [[entity + '/get', {ids, properties}, 'g']]))[0][1],
		  query  = async (entity, filter) => (await jmap(page, [[entity + '/query', {filter}, 'q']]))[0][1].ids.map(String);

	// the books this test makes go, also after a failure (the afterEach clean-up runs as the test user, who may not)
	const made = [bookId];
	try {
		const app = await neuralLink.connectToApp('go'),
			  ab  = await abHelpers(page, app);

		await ab.searchTree(prefix);
		await expect(ab.treeRow(prefix + ' M')).toBeVisible();

		// row 15: ⋮ → Add group: a group in that book
		await ab.treeMenu(prefix + ' M', 'Add group');
		await ab.saveNameDialog('GO.community.addressbook.view.GroupDialog', prefix + ' group');
		const [groupId] = await until(async () => {
			const ids = await query('AddressBookGroup', {addressBookId: bookId});
			return ids.length ? ids : null
		}, 'the new group');
		expect((await get('AddressBookGroup', [groupId], ['name', 'addressBookId'])).list[0]).toMatchObject({name: prefix + ' group'});

		// row 16: the group's ⋮ → Edit renames it
		await ab.treeRow(prefix + ' M').locator('.go-tree-caret').click();
		await expect(ab.treeRow(prefix + ' group')).toBeVisible();
		await ab.treeMenu(prefix + ' group', 'Edit');
		await ab.saveNameDialog('GO.community.addressbook.view.GroupDialog', prefix + ' renamed');
		await until(async () => (await get('AddressBookGroup', [groupId], ['name', 'addressBookId'])).list[0]?.name === prefix + ' renamed', 'the group renamed');

		// row 16: the group's ⋮ → Delete after asking; the group was shown: its book shows again
		await expect(ab.treeRow(prefix + ' renamed')).toBeVisible();
		await ab.treeRow(prefix + ' renamed').locator('.go-tree-label').click();
		await until(async () => (await ab.title())?.includes(prefix + ' renamed'), 'the group shown');
		await ab.treeMenu(prefix + ' renamed', 'Delete');
		await ab.clickYes();
		await until(async () => (await get('AddressBookGroup', [groupId], ['id', 'addressBookId'])).notFound?.length === 1, 'the group deleted');
		await until(async () => {
			const title = await ab.title();
			return title?.includes(prefix + ' M') && !title.includes(prefix + ' renamed')
		}, 'the book shown again');

		// row 14: the book's ⋮ → Edit renames it; a new book gets the default salutation template
		await ab.treeMenu(prefix + ' M', 'Edit');
		await ab.saveNameDialog('GO.community.addressbook.view.AddressBookDialog', prefix + ' M2');
		await until(async () => (await get('AddressBook', [bookId], ['name'])).list[0]?.name === prefix + ' M2', 'the book renamed');

		await ab.addBook();
		const dialogId = await component(app, {className: 'GO.community.addressbook.view.AddressBookDialog'}),
			  tplId    = await component(app, {name: 'salutationTemplate'}, {rootId: dialogId});
		await until(async () => /\{\{contact\./.test((await app.getComponent(tplId, ['value'])).value || ''), 'the default salutation template');
		await ab.saveNameDialog('GO.community.addressbook.view.AddressBookDialog', prefix + ' new');
		const [newId] = await until(async () => {
			const ids = await query('AddressBook', {text: prefix + ' new'});
			return ids.length ? ids : null
		}, 'the new book');
		made.push(newId);
		expect((await get('AddressBook', [newId], ['salutationTemplate'])).list[0].salutationTemplate).toMatch(/\{\{contact\./);

		// row 14: the book's ⋮ → Delete after asking
		await expect(ab.treeRow(prefix + ' new')).toBeVisible();
		await ab.treeMenu(prefix + ' new', 'Delete');
		await ab.clickYes();
		await until(async () => (await get('AddressBook', [newId], ['id'])).notFound?.length === 1, 'the book deleted');
		// the tree follows the change by push
		await expect(ab.treeRow(prefix + ' new')).toHaveCount(0, {timeout: 20000})
	} finally {
		const [[, {ids: left}]] = await jmap(page, [['AddressBook/query', {filter: {text: prefix}}, 'q']]),
			  [[, {list}]] = await jmap(page, [['AddressBook/get', {ids: left, properties: ['id', 'name']}, 'g']]),
			  destroy = [...new Set([...made, ...list.filter(b => b.name.startsWith(prefix)).map(b => String(b.id))])];

		await jmap(page, [['AddressBook/set', {destroy}, 'd']])
	}
});

test('addressbook west: a read-only book disables New, Import, Export and its ⋮ items', async ({baseURL, neuralLink, page}) => {
	const admin = await apiSession(baseURL, credentials('admin_'));

	try {
		await login(page);

		const user = credentials(),
			  [[, {ids: [userId]}]] = await admin.call([['User/query', {filter: {text: user.username}}, 'q']]),
			  [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [userId], properties: ['personalGroup']}, 'g']]);

		await admin.call([['AddressBook/set', {create: {r: {name: prefix + ' read', acl: {[personalGroup.id]: 10}}, w: {name: prefix + ' write', acl: {[personalGroup.id]: 50}}}}, 's']]);

		const app = await neuralLink.connectToApp('go'),
			  ab  = await abHelpers(page, app),
			  disabled = async () => (await app.getComponent(ab.newButtonId, ['disabled'])).disabled;

		await ab.searchTree(prefix);
		await expect(ab.treeRow(prefix + ' read')).toBeVisible();

		// row 17: New follows the create right of the selected book
		await ab.treeRow(prefix + ' write').locator('.go-tree-label').click();
		await until(async () => await disabled() === false, 'New enabled in the own book');
		await ab.treeRow(prefix + ' read').locator('.go-tree-label').click();
		await until(async () => await disabled() === true, 'New disabled in the read-only book');

		// row 30: Import and Export need create permission on the selected book
		await page.locator('#' + ab.moreButtonId).click();
		await expect(ab.menuItem('Import')).toHaveClass(/disabled/);
		await expect(ab.menuItem('Export')).toHaveClass(/disabled/);
		await expect(ab.menuItem('Look for duplicates')).not.toHaveClass(/disabled/);
		await page.keyboard.press('Escape');

		// row 14: Edit, Delete and Add group of a read-only book are dimmed
		await ab.treeRow(prefix + ' read').hover();
		await ab.treeRow(prefix + ' read').locator('.go-row-menu').click();
		for (const text of ['Edit', 'Delete', 'Add group']) {
			await expect(ab.menuItem(text)).toHaveClass(/disabled/)
		}
		await page.keyboard.press('Escape')
	} finally {
		const [[, {ids}]] = await admin.call([['AddressBook/query', {filter: {}}, 'q']]),
			  [[, {list}]] = await admin.call([['AddressBook/get', {ids, properties: ['id', 'name']}, 'g']]),
			  destroy = list.filter(b => b.name.startsWith(prefix)).map(b => b.id);

		destroy.length && await admin.call([['AddressBook/set', {destroy}, 'd']]);
		await admin.dispose()
	}
});

test('addressbook west: start in the last selected book (My account → Address book)', async ({baseURL, neuralLink, page}) => {
	const books = await sharedBooks(baseURL, [prefix + ' last']);

	await login(page);

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  abSettings = async () => (await jmap(page, [['User/get', {ids: [String(userId)], properties: ['addressBookSettings']}, 'u']]))[0][1].list[0].addressBookSettings,
		  original = await abSettings(),
		  a = {id: books.ids[0]};

	try {
		await jmap(page, [['User/set', {update: {[String(userId)]: {addressBookSettings: {startIn: 'allcontacts'}}}}, 's']]);
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

		let app = await neuralLink.connectToApp('go');

		// row 62: My account → Address book: "Start in" Last selected address book
		await page.locator('.go-header-avatar').click();
		await page.locator('.go-menu').getByText('My account', {exact: true}).click();
		const dialogId = await component(app, {className: 'GO.usersettings.UserSettingsDialog'});
		await page.locator(`#${dialogId} .neo-tab-header-button`, {hasText: /^\s*(\S+\s+)?Address book\s*$/}).first().click();
		const panelId = await component(app, {className: 'GO.community.addressbook.view.SettingsPanel'}, {rootId: dialogId}),
			  comboId = await component(app, {name: 'addressBookSettings.startIn'}, {rootId: panelId});
		await page.locator(`#${comboId}-trigger-picker`).click();
		await page.locator(`#${comboId}__picker`).getByRole('option', {name: 'Last selected address book', exact: true}).click();
		await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'My account to close');
		await until(async () => (await abSettings()).startIn === 'remember', 'startIn saved');

		// row 9: a click on the book stores it as the last one
		let ab = await abHelpers(page, app);
		await ab.searchTree(prefix);
		await ab.treeRow(prefix + ' last').locator('.go-tree-label').click();
		await until(async () => String((await abSettings()).lastAddressBookId) === String(a.id), 'the last book stored');

		// row 9: the next visit starts in it
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
		app = await neuralLink.connectToApp('go');
		ab  = await abHelpers(page, app);
		await until(async () => JSON.stringify((await app.callMethod(ab.gridId, 'store.getJmapFilter'))?.addressBookId) === JSON.stringify([String(a.id)]), 'the grid in the last book');
		await until(async () => await ab.title() === prefix + ' last', 'its name in the title')
	} finally {
		await jmap(page, [['User/set', {update: {[String(userId)]: {addressBookSettings: {startIn: original?.startIn || 'allcontacts', lastAddressBookId: original?.lastAddressBookId ?? null}}}}, 's']]);
		await books.dispose()
	}
});
