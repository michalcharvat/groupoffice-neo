import {cleanUp, component, credentials, expect, jmap, login, openSystemSettings, records, searchToolbar, test, until} from './neuralLink.mjs';

// GO.grid.ListToolbar on System settings → Users (GO.users.SystemSettingsUserGrid): the toolbar's search filters the
// grid, ⋮ lists the host's items with Export and Delete (Delete disabled without a selection), selecting rows shows the
// multi select toolbar ("2 selected", Back clears the selection), and its Delete removes the selected users after
// the confirmation.
const prefix = `e2elt${Date.now()}`;

/**
 * Answers the open confirm dialog with a click on its Yes button.
 */
async function clickYes(page, app) {
	const dialogId = await component(app, {className: 'GO.view.ConfirmDialog'});

	await page.locator('#' + await component(app, {reference: 'default-button'}, {rootId: dialogId})).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the confirm dialog to close')
}

test.afterEach(({page}) => cleanUp(page, 'User', 'username', prefix));

test('users grid: search, ⋮ menu, multi select toolbar Back and Delete', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const user = name => ({username: prefix + name, displayName: prefix + ' ' + name.toUpperCase(),
			  email: `${prefix}${name}@example.com`, password: 'Tst-' + prefix + '-pw!', enabled: true}),
		  [[, {created}]] = await jmap(page, [['User/set', {create: {a: user('a'), b: user('b')}}, 's']]),
		  ids = [String(created.a.id), String(created.b.id)];

	const app       = await neuralLink.connectToApp('go'),
		  dialogId  = await openSystemSettings(app, 'users'),
		  usersId   = await component(app, {className: 'GO.users.SystemSettingsUserGrid'}, {rootId: dialogId}),
		  gridId    = await component(app, {reference: 'grid'}, {rootId: usersId}),
		  moreId    = await component(app, {reference: 'moreButton'}, {rootId: usersId}),
		  multiId   = await component(app, {reference: 'multiSelectToolbar'}, {rootId: usersId}),
		  deleteId  = await component(app, {reference: 'deleteSelectedButton'}, {rootId: usersId}),
		  backId    = await component(app, {reference: 'back'}, {rootId: multiId}),
		  menuItems = page.locator('.neo-menu-list:visible .neo-list-item'),
		  shownIds  = async () => (await records(app, gridId)).map(r => String(r.id)).sort(),
		  row       = async id => page.locator(`#${gridId} [role=row][data-row-id="${(await records(app, gridId)).findIndex(r => String(r.id) === id)}"]`);

	// search: only this test's two users
	await searchToolbar(page, app, moreId, prefix);
	await until(async () => JSON.stringify(await shownIds()) === JSON.stringify([...ids].sort()), 'the two users found');
	// Escape closes the search bar over the toolbar, the search stays
	await page.keyboard.press('Escape');
	await expect(page.locator(`#${usersId} .go-toolbar-overlay input`)).toBeHidden();
	expect(JSON.stringify(await shownIds()), 'still filtered').toBe(JSON.stringify([...ids].sort()));

	// ⋮: the host's items, Export and Delete; nothing selected, so Delete is disabled
	await page.locator('#' + moreId).click();
	await expect(menuItems.first()).toBeVisible();
	const texts = await menuItems.allInnerTexts();
	for (const text of ['User defaults', 'Import', 'Export', 'Delete']) {
		expect(texts.some(i => i.includes(text)), text + ' in the ⋮ menu').toBe(true)
	}
	await expect(menuItems.filter({hasText: 'Delete'})).toHaveClass(/neo-disabled|disabled/);
	await page.keyboard.press('Escape');
	await expect(menuItems).toHaveCount(0);

	// two rows selected: the multi select toolbar with its count; Back clears the selection
	await (await row(ids[0])).click();
	await (await row(ids[1])).click({modifiers: ['ControlOrMeta']});
	await expect(page.locator('#' + multiId)).toBeVisible();
	await expect(page.locator(`#${multiId} .go-multiselect-label`)).toHaveText('2 selected');
	expect((await app.getComponent(deleteId, ['disabled'])).disabled, 'Delete enabled for deletable users').toBe(false);

	await page.locator('#' + backId).click();
	await until(async () => !(await app.callMethod(gridId, 'getSelectedRecords')).length, 'Back clears the selection');
	await expect(page.locator('#' + multiId)).toBeHidden();

	// Delete of the multi select toolbar: confirmed, the server destroyed both
	await (await row(ids[0])).click();
	await (await row(ids[1])).click({modifiers: ['ControlOrMeta']});
	await expect(page.locator('#' + deleteId)).toBeVisible();
	await page.locator('#' + deleteId).click();
	await clickYes(page, app);
	await until(async () => {
		const [[, {notFound}]] = await jmap(page, [['User/get', {ids, properties: ['id']}, 'g']]);
		return (notFound || []).length === 2
	}, 'both users destroyed');
	await until(async () => !(await shownIds()).length, 'the deleted users leave the grid');
	// the empty grid says so (GridPanel emptyText: the grid's data-empty-text, drawn by its CSS)
	await expect(page.locator(`#${gridId}`)).toHaveAttribute('data-empty-text', 'No items found');
});

// GO.grid.GridPanel entity row menu (entityActions): a right click on a row selects it and shows Edit, the host's items
// and Delete; the row's ⋮ shows the same menu, Edit opens the entity's dialog, Delete removes the row after the
// confirmation.
test('users grid: the row menu from a right click and from the row ⋮, Edit and Delete', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created}]] = await jmap(page, [['User/set', {create: {c: {username: prefix + 'c', displayName: prefix + ' C',
			  email: `${prefix}c@example.com`, password: 'Tst-' + prefix + '-pw!', enabled: true}}}, 's']]),
		  id = String(created.c.id);

	const app       = await neuralLink.connectToApp('go'),
		  dialogId  = await openSystemSettings(app, 'users'),
		  usersId   = await component(app, {className: 'GO.users.SystemSettingsUserGrid'}, {rootId: dialogId}),
		  gridId    = await component(app, {reference: 'grid'}, {rootId: usersId}),
		  moreId    = await component(app, {reference: 'moreButton'}, {rootId: usersId}),
		  menuItems = page.locator('.neo-menu-list:visible .neo-list-item'),
		  row       = async () => page.locator(`#${gridId} [role=row][data-row-id="${(await records(app, gridId)).findIndex(r => String(r.id) === id)}"]`);

	await searchToolbar(page, app, moreId, prefix);
	await until(async () => (await records(app, gridId)).map(r => String(r.id)).join() === id, 'only the user found');
	await page.keyboard.press('Escape');

	// right click: the row is selected, the menu lists Edit, the host's "Login as this user" and Delete
	await (await row()).click({button: 'right'});
	await expect(menuItems.first()).toBeVisible();
	const texts = (await menuItems.allInnerTexts()).map(i => i.replace(/^[a-z_]+\n?/, '').trim());
	expect(texts.some(i => i.includes('Edit')) && texts.some(i => i.includes('Login as this user')) && texts.some(i => i.includes('Delete')),
		'Edit, Login as this user, Delete: ' + texts).toBe(true);
	expect((await app.callMethod(gridId, 'getSelectedRecords')).map(r => String(r.id)), 'the row selected').toEqual([id]);

	// Edit opens the user's dialog
	await menuItems.filter({hasText: 'Edit'}).click();
	const editId = await component(app, {className: 'GO.usersettings.UserSettingsDialog'});
	expect(String((await app.getComponent(editId, ['entityId'])).entityId), 'the dialog of this user').toBe(id);
	await app.callMethod(editId, 'close');

	// the row's ⋮: Delete, confirmed, the server destroyed it
	// the ⋮ column is locked at the end: the visible cell is in the grid's other body (both bodies render the id)
	await (await row()).hover();
	await page.locator(`[id="${gridId}__menu__${id}"]`).locator("visible=true").click();
	await expect(menuItems.first()).toBeVisible();
	await menuItems.filter({hasText: 'Delete'}).click();
	await clickYes(page, app);
	await until(async () => {
		const [[, {notFound}]] = await jmap(page, [['User/get', {ids: [id], properties: ['id']}, 'g']]);
		return (notFound || []).length === 1
	}, 'the user destroyed');
});
