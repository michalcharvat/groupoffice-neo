import {clickRow, component, confirm, credentials, drawn, expect, jmap, login, openModule, records, searchToolbar, test, until} from 'go-neo-e2e';

const name = `e2e reminder ${Date.now()}`;

/**
 * Calls a legacy controller route as the test user over the test's API session (`apiSessions` fixture: one login
 * per test, logged out after it).
 */
async function legacy(api, route, params = {}) {
	return (await api(credentials())).legacy(route, params)
}

/**
 * Checks one row of the open "Add users" / "Add user groups" picker (GO.form.multiselect.Window) like a user and saves
 * @param {Object} page
 * @param {Object} app
 * @param {String} text the name to search and check
 */
async function pick(page, app, text) {
	const pickerId = await component(app, {className: 'GO.form.multiselect.Window'}),
		  searchId = await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: pickerId});

	await searchToolbar(page, app, searchId, text);
	// the list reloads for the search: check the row once it has been drawn again
	await drawn(page, page.locator('#' + pickerId), 'the searched list');

	const box = page.locator(`#${pickerId} [role=row]:visible`, {hasText: text}).first().getByRole('checkbox', {name: 'Select'});

	await box.click();
	await expect(box).toHaveAttribute('aria-checked', 'true');
	await page.locator('#' + pickerId).getByRole('button', {name: 'Save'}).click();
	await until(async () => !(await app.queryComponent({id: pickerId}, ['id'])).length, 'the picker to close')
}

/**
 * Selects a row of the Users tab and deletes it with its Delete button, confirmed
 * @param {Object} page
 * @param {Object} app
 * @param {String} dialogId
 * @param {String} usersGridId
 * @param {Number} userId
 */
async function deleteUser(page, app, dialogId, usersGridId, userId) {
	await clickRow(page, app, usersGridId, userId);
	await page.locator('#' + await component(app, {reference: 'deleteUsersButton'}, {rootId: dialogId})).click();
	await confirm(app);
	await until(async () => !(await records(app, usersGridId)).some(r => Number(r.id) === userId), 'the user to leave the Users tab')
}

// the group the test adds through "Add user groups"
let groupId;

// left behind by a failed run
test.afterEach(async ({apiSessions: api}) => {
	groupId && await (await api(credentials('admin_'))).call([['Group/set', {destroy: [groupId]}, 'd']]);

	const {results = []} = await legacy(api, 'reminders/reminder/store', {limit: 0});

	for (const {id} of results.filter(r => String(r.name).startsWith(name))) {
		await legacy(api, 'reminders/reminder/delete', {id})
	}
});

test('reminders: create, add users, edit and delete a reminder through the UI', async ({apiSessions, neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);
	groupId = null;

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'reminders'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	// create through the Add button: the new reminder stays open on its Users tab (classic afterSubmit())
	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.legacy.reminders.view.ReminderDialog'}),
		  formId   = await component(app, {reference: 'form'}, {rootId: dialogId}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog to be ready');
	// the name is typed, date and time are set as values (the date and time pickers are core, C02); Save like a user
	await app.callMethod(formId, 'setValues', [{time: '2030-01-02T08:30', snooze_time: 600}]);
	await page.locator(`#${await component(app, {name: 'name'}, {rootId: formId})} input`).fill(name);
	await page.locator('#' + saveId).click();

	const reminderId = await until(async () => (await app.getComponent(dialogId, ['remoteModelId'])).remoteModelId, 'the saved reminder');

	// the saved values are the clean state: closing now would not ask to discard them
	expect(await app.callMethod(dialogId, 'isModified')).toBe(false);

	// the reminder pops up for the test user: through "Add user groups" (a group adds its members), the Users
	// tab's Delete, then "Add users"
	const {username}      = credentials(),
		  [[, {ids}]]     = await jmap(page, [['User/query', {filter: {text: username}}, 'q']]),
		  [[, {list}]]    = await jmap(page, [['User/get', {ids, properties: ['id', 'username']}, 'g']]),
		  me              = list.find(u => u.username === username),
		  userId          = Number(me.id),
		  usersGridId     = await component(app, {reference: 'usersGrid'}, {rootId: dialogId}),
		  groupName       = name + ' group',
		  [[, {created}]] = await (await apiSessions(credentials('admin_'))).call([['Group/set', {create: {g: {name: groupName, users: [userId]}}}, 's']]);

	groupId = created.g.id;

	// the new reminder is open on its Users tab
	await page.locator('#' + dialogId).getByRole('button', {name: 'Add user groups'}).click();
	await pick(page, app, groupName);
	await until(async () => (await records(app, usersGridId)).some(r => Number(r.id) === userId), 'the group\'s member in the Users tab');
	await deleteUser(page, app, dialogId, usersGridId, userId);

	await page.locator('#' + dialogId).getByRole('button', {name: 'Add users'}).click();
	await pick(page, app, username);
	await until(async () => (await records(app, usersGridId)).some(r => Number(r.id) === userId), 'the user in the Users tab');

	// an existing reminder closes on save; a new time moves the users' popups as well
	// back to the first tab, where the name is
	await page.locator(`#${dialogId} .neo-tab-header-button`).first().click();
	await app.callMethod(formId, 'setValues', [{time: '2030-01-03T10:00'}]);
	await page.locator(`#${await component(app, {name: 'name'}, {rootId: formId})} input`).fill(name + ' & edited');
	await page.locator('#' + saveId).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save');

	// the grid pages (50 rows, oldest first): load more until the reminder is in
	const {'store.id': storeId} = await app.getComponent(gridId, ['store.id']),
		  row = await until(async () => {
			  const found = (await records(app, gridId)).find(r => r.name === name + ' & edited');

			  found || await app.callMethod(storeId, 'loadMore');
			  return found
		  }, 'the edited reminder in the grid');

	expect(row.time).toContain('2030');

	// the edit dialog loads the date and time back from the user's formats
	await app.callMethod(viewId, 'edit', [reminderId]);

	const editId     = await component(app, {className: 'GO.legacy.reminders.view.ReminderDialog'}),
		  editFormId = await component(app, {reference: 'form'}, {rootId: editId}),
		  timeId     = await component(app, {name: 'time'}, {rootId: editFormId});

	await until(async () => String((await app.getComponent(timeId, ['value'])).value).startsWith('2030-01-03T10:00'), 'the loaded time');

	// the user is still assigned after the time change; remove them like the Users tab's Delete
	const editUsersId = await component(app, {reference: 'usersGrid'}, {rootId: editId});

	await until(async () => (await records(app, editUsersId)).some(r => Number(r.id) === userId), 'the user after the time change');
	await page.locator(`#${editId} .neo-tab-header-button`, {hasText: 'Users'}).click();
	await deleteUser(page, app, editId, editUsersId, userId);
	await app.callMethod(editId, 'close');

	// delete the selected row through the toolbar, confirm; Delete waits for a selection
	const deleteId = await component(app, {reference: 'deleteButton'}, {rootId: viewId});

	await app.callMethod(gridId, 'clearSelection');
	await until(async () => (await app.getComponent(deleteId, ['disabled'])).disabled === true, 'Delete disabled without a selection');
	// select it through the grid (it scrolls the row in: with many reminders it may not be rendered yet)
	await app.callMethod(gridId, 'selectTraitRecords', [[{id: reminderId}]]);
	await until(async () => (await app.getComponent(deleteId, ['disabled'])).disabled === false, 'Delete enabled with the selection');
	await page.locator('#' + deleteId).click();
	await confirm(app);
	await until(async () => !(await records(app, gridId)).some(r => String(r.id) === String(reminderId)), 'the reminder to leave the grid');
});
