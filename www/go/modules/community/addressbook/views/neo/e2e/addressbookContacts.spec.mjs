import {cleanUp, component, expect, jmap, login, test, until} from 'go-neo-e2e';
import {abHelpers, sharedBooks} from './helpers.mjs';

// The contacts grid of the address book: the contact menu (right click), the multi select toolbar, the keys, the
// search and merging. Driven through rows, menus and buttons; JMAP sets up and checks what the server ends up with.
// FEATURES.md rows 25-45.

const prefix = `E2eCt${Date.now()}`;

test.setTimeout(180000);

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Contact', 'name', prefix);
	await cleanUp(page, 'Contact', 'lastName', prefix);
	await cleanUp(page, 'AddressBookGroup', 'name', prefix, {filter: {}})
});

let books;

test.beforeEach(async ({baseURL}) => {
	books = await sharedBooks(baseURL, [prefix + ' A', prefix + ' B'])
});

test.afterEach(() => books?.dispose());

/** makes two books, a group in the first and the contacts (JMAP, before the app loads them) */
async function setUp(page, contacts) {
	const [bookA, bookB] = books.ids,
		  [[, {created: {g}}]] = await jmap(page, [['AddressBookGroup/set', {create: {g: {name: prefix + ' G', addressBookId: bookA}}}, 's']]),
		  [[, {created}]] = await jmap(page, [['Contact/set', {create: Object.fromEntries(Object.entries(contacts).map(([k, c]) => [k, {addressBookId: bookA, ...c}]))}, 's']]);

	return {bookA, bookB, groupId: String(g.id), ids: Object.fromEntries(Object.entries(created).map(([k, c]) => [k, String(c.id)]))}
}

/** a move asks first when the user's setting "Show confirmation dialog on move" is on: Yes */
async function answerMove(page, ab) {
	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [String(userId)], properties: ['confirmOnMove']}, 'u']]);

	user.confirmOnMove && await ab.clickYes()
}

async function getContacts(page, ids, properties = ['starred', 'groups', 'name']) {
	const [[, {list, notFound}]] = await jmap(page, [['Contact/get', {ids, properties: ['id', 'addressBookId', ...properties]}, 'g']]);

	return {byId: Object.fromEntries(list.map(c => [String(c.id), c])), notFound: (notFound || []).map(String)}
}

test('addressbook contact menu: star, add to and remove from a group, move to another book, delete', async ({neuralLink, page}) => {
	await login(page);

	const {bookB, groupId, ids} = await setUp(page, {
			  p: {firstName: 'Paul', lastName: prefix},
			  r: {firstName: 'Rita', lastName: prefix},
			  d: {firstName: 'Dora', lastName: prefix}
		  }),
		  contact = async id => (await getContacts(page, [id])).byId[id],
		  app = await neuralLink.connectToApp('go'),
		  ab  = await abHelpers(page, app),
		  maybeConfirm = () => answerMove(page, ab);

	await ab.searchTree(prefix);
	await ab.treeRow(prefix + ' A').locator('.go-tree-label').click();
	await until(async () => (await ab.gridRecords()).length === 3, 'the three contacts of A');

	// row 33: Star, then the menu says Unstar
	await ab.contactMenu('Paul ' + prefix, 'Star');
	await until(async () => (await contact(ids.p)).starred === true, 'Paul starred');
	await until(async () => (await ab.gridRecords()).find(r => r.firstName === 'Paul')?.starred === true, 'the grid has the star');
	await (await ab.gridRow('Paul ' + prefix)).click({button: 'right'});
	await expect(ab.menuItem('Unstar')).toBeVisible({timeout: 15000});
	await ab.menuItem('Unstar').click();
	await until(async () => (await contact(ids.p)).starred === false, 'Paul unstarred');

	// row 35: Add to group lists the groups of the contact's book
	await ab.contactMenu('Paul ' + prefix, 'Add to group', prefix + ' G');
	await until(async () => (await contact(ids.p)).groups.map(String).includes(groupId), 'Paul in the group');

	// row 36: Remove from group lists the contact's groups
	await until(async () => (await ab.gridRecords()).find(r => r.firstName === 'Paul')?.groups?.length === 1, 'the grid has the group');
	await ab.contactMenu('Paul ' + prefix, 'Remove from group', prefix + ' G');
	await until(async () => (await contact(ids.p)).groups.length === 0, 'Paul out of the group');

	// row 37: Delete in a group asks "Remove from group" or "Delete"; the first only takes it out of the group
	await ab.contactMenu('Rita ' + prefix, 'Add to group', prefix + ' G');
	await until(async () => (await contact(ids.r)).groups.map(String).includes(groupId), 'Rita in the group');
	await ab.treeRow(prefix + ' A').locator('.go-tree-caret').click();
	await ab.treeRow(prefix + ' G').locator('.go-tree-label').click();
	await until(async () => JSON.stringify((await ab.gridRecords()).map(r => r.firstName)) === JSON.stringify(['Rita']), 'the group member');
	await ab.contactMenu('Rita ' + prefix, 'Delete');
	const chooseId = await component(app, {className: 'GO.view.ConfirmDialog'});
	await page.locator('#' + chooseId).getByRole('button', {name: 'Remove from group'}).click();
	await until(async () => (await contact(ids.r))?.groups.length === 0, 'Rita out of the group, not deleted');
	await until(async () => !(await ab.gridRecords()).length, 'the group empty');

	// row 34: Move to another book (the contact loses its groups)
	await ab.treeRow(prefix + ' A').locator('.go-tree-label').click();
	await until(async () => (await ab.gridRecords()).length === 3, 'the contacts of A again');
	await ab.contactMenu('Dora ' + prefix, 'Move to', prefix + ' B');
	await maybeConfirm();
	await until(async () => String((await contact(ids.d)).addressBookId) === bookB, 'Dora moved to B');
	await until(async () => (await ab.gridRecords()).length === 2, 'Dora left the grid of A');

	// row 38: Delete outside a group asks once, then the contact is gone
	await ab.contactMenu('Paul ' + prefix, 'Delete');
	await ab.clickYes();
	await until(async () => (await getContacts(page, [ids.p])).notFound.includes(ids.p), 'Paul deleted');
	await until(async () => !(await ab.gridRecords()).some(r => String(r.id) === ids.p), 'Paul left the grid');
});

test('addressbook grid: multi select star, merge and delete; Enter and double click edit; Delete key', async ({neuralLink, page}) => {
	await login(page);

	const {ids} = await setUp(page, {
			  a: {firstName: 'Anna', lastName: prefix, emailAddresses: [{type: 'work', email: 'anna@example.com'}]},
			  b: {firstName: 'Anna', lastName: prefix, phoneNumbers: [{type: 'work', number: '123'}]},
			  c: {firstName: 'Carl', lastName: prefix},
			  e: {firstName: 'Emil', lastName: prefix}
		  }),
		  app = await neuralLink.connectToApp('go'),
		  ab  = await abHelpers(page, app),
		  mst = async icon => {
			  const mstId = await component(app, {reference: 'multiSelectToolbar'}, {rootId: ab.viewId});
			  await page.locator(`#${mstId} button`, {hasText: new RegExp('^' + icon + '$')}).click()
		  },
		  rowOf = async id => {
			  const index = (await ab.gridRecords()).findIndex(r => String(r.id) === id);
			  return page.locator(`#${ab.gridId} [role=row][data-row-id="${index}"]`)
		  };

	// row 26: the toolbar search
	await ab.searchGrid(prefix);
	await until(async () => (await ab.gridRecords()).length === 4, 'the four contacts found');

	// row 41: Enter edits the selected contact, a double click too
	await (await rowOf(ids.c)).click();
	await page.keyboard.press('Enter');
	let dialogId = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'});
	await until(async () => String((await app.getComponent(dialogId, ['entityId'])).entityId) === ids.c, 'Carl in the dialog');
	await app.callMethod(dialogId, 'close');
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog closed');
	await (await rowOf(ids.e)).dblclick();
	dialogId = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'});
	await until(async () => String((await app.getComponent(dialogId, ['entityId'])).entityId) === ids.e, 'Emil in the dialog');
	await app.callMethod(dialogId, 'close');
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog closed');

	// row 39: two selected, the toolbar's star stars both
	await (await rowOf(ids.c)).click();
	await (await rowOf(ids.e)).click({modifiers: ['ControlOrMeta']});
	await mst('star');
	await until(async () => {
		const {byId} = await getContacts(page, [ids.c, ids.e]);
		return byId[ids.c]?.starred && byId[ids.e]?.starred
	}, 'Carl and Emil starred');

	// row 42: the Delete key deletes the selection after asking (the focus back in the grid: it was on the star button)
	await (await rowOf(ids.c)).click();
	await (await rowOf(ids.e)).click({modifiers: ['ControlOrMeta']});
	await page.keyboard.press('Delete');
	await ab.clickYes();
	await until(async () => (await getContacts(page, [ids.c, ids.e])).notFound.length === 2, 'Carl and Emil deleted');

	// row 40: merge the two Annas: one is left with the e-mail address and the phone number, its dialog opens
	await until(async () => (await ab.gridRecords()).length === 2, 'the two Annas');
	await (await rowOf(ids.a)).click();
	await (await rowOf(ids.b)).click({modifiers: ['ControlOrMeta']});
	await until(async () => (await app.callMethod(ab.gridId, 'getSelectedRecords'))?.length === 2, 'both Annas selected');
	await mst('merge_type');
	await ab.clickYes();
	const mergedDialog = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'});
	await until(async () => (await getContacts(page, [ids.a, ids.b])).notFound.length === 1, 'one Anna left');
	const {byId} = await getContacts(page, [ids.a, ids.b], ['emailAddresses', 'phoneNumbers']),
		  [left] = Object.values(byId);
	expect(left.emailAddresses.map(m => m.email)).toEqual(['anna@example.com']);
	expect(left.phoneNumbers.map(p => p.number)).toEqual(['123']);
	await until(async () => String((await app.getComponent(mergedDialog, ['entityId'])).entityId) === String(left.id), 'the merged contact in the dialog');
	await app.callMethod(mergedDialog, 'close')
});

test('addressbook grid: drag contacts onto a book (move) and a group (add); Send e-mail to the selection', async ({neuralLink, page}) => {
	await login(page);

	const {bookA, bookB, groupId, ids} = await setUp(page, {
			  m: {firstName: 'Mira', lastName: prefix, emailAddresses: [{type: 'work', email: 'mira@example.com'}]},
			  n: {firstName: 'Nora', lastName: prefix, emailAddresses: [{type: 'work', email: 'nora@example.com'}]},
			  g: {firstName: 'Gina', lastName: prefix}
		  }),
		  app = await neuralLink.connectToApp('go'),
		  ab  = await abHelpers(page, app),
		  drag = async (source, target) => {
			  const a = await source.boundingBox(), b = await target.boundingBox();

			  await page.mouse.move(a.x + 30, a.y + a.height / 2);
			  await page.mouse.down();
			  for (let step = 1; step <= 15; step++) {
				  await page.mouse.move(a.x + 30 + (b.x + 40 - a.x - 30) * step / 15, a.y + a.height / 2 + (b.y + b.height / 2 - a.y - a.height / 2) * step / 15);
				  await page.waitForTimeout(30)
			  }
			  await page.mouse.up()
		  };

	await ab.searchTree(prefix);
	await ab.treeRow(prefix + ' A').locator('.go-tree-label').click();
	await until(async () => (await ab.gridRecords()).length === 3, 'the three contacts of A');

	// row 22: a contact dragged onto a group of its book joins it
	await ab.treeRow(prefix + ' A').locator('.go-tree-caret').click();
	await expect(ab.treeRow(prefix + ' G')).toBeVisible();
	await drag(await ab.gridRow('Gina ' + prefix), ab.treeRow(prefix + ' G'));
	await until(async () => (await getContacts(page, [ids.g])).byId[ids.g].groups.map(String).includes(groupId), 'Gina in the group');
	// the grid reloads after the drop: select once it has, or the reload lands between the clicks
	await until(async () => (await ab.gridRecords()).find(r => r.firstName === 'Gina')?.groups?.length === 1, 'the grid has the group');

	// row 44: two selected, the contact menu's Send e-mail: the composer to both
	await (await ab.gridRow('Mira ' + prefix)).click();
	await (await ab.gridRow('Nora ' + prefix)).click({modifiers: ['ControlOrMeta']});
	await (await ab.gridRow('Nora ' + prefix)).click({button: 'right'});
	await ab.menuItem('Send e-mail').click();
	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'});
	await expect(page.locator('#' + composerId)).toContainText('Mira ' + prefix);
	await expect(page.locator('#' + composerId)).toContainText('Nora ' + prefix);
	await app.callMethod(composerId, 'close');

	// row 21: the two selected dragged onto book B move there and lose their groups
	await drag(await ab.gridRow('Mira ' + prefix), ab.treeRow(prefix + ' B'));
	await answerMove(page, ab);
	await until(async () => {
		const {byId} = await getContacts(page, [ids.m, ids.n]);
		return String(byId[ids.m].addressBookId) === bookB && String(byId[ids.n].addressBookId) === bookB
	}, 'Mira and Nora moved to B');

	// row 22: a contact of another book dragged onto the group moves to the group's book, in the group only
	await ab.treeRow(prefix + ' B').locator('.go-tree-label').click();
	await until(async () => (await ab.gridRecords()).length === 2, 'Mira and Nora in B');
	await expect(ab.treeRow(prefix + ' G')).toBeVisible();
	await drag(await ab.gridRow('Mira ' + prefix), ab.treeRow(prefix + ' G'));
	await answerMove(page, ab);
	await until(async () => {
		const {byId} = await getContacts(page, [ids.m]);
		return String(byId[ids.m].addressBookId) === bookA && byId[ids.m].groups.map(String).join() === groupId
	}, 'Mira back in A, in the group')
});
