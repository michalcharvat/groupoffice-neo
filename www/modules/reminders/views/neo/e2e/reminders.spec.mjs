import {component, confirm, credentials, expect, jmap, login, openModule, records, test, until} from 'go-neo-e2e';

const name = `e2e reminder ${Date.now()}`;

/**
 * Calls a legacy controller route with a bearer token of the test user (the legacy controllers want a security
 * token with the cookie session).
 */
async function legacy(page, route, params = {}) {
	const {accessToken} = await (await page.request.post('/api/auth.php', {data: credentials()})).json(),
		  response      = await page.request.post('/index.php?r=' + route, {headers: {Authorization: 'Bearer ' + accessToken}, form: params});

	return response.json()
}

// left behind by a failed run
test.afterEach(async ({page}) => {
	const {results = []} = await legacy(page, 'reminders/reminder/store', {limit: 0});

	for (const {id} of results.filter(r => String(r.name).startsWith(name))) {
		await legacy(page, 'reminders/reminder/delete', {id})
	}
});

test('reminders: create, add users, edit and delete a reminder through the UI', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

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

	// the reminder pops up for the test user: add, then remove them like the Users tab's buttons
	const {username}      = credentials(),
		  [[, {ids}]]     = await jmap(page, [['User/query', {filter: {text: username}}, 'q']]),
		  [[, {list}]]    = await jmap(page, [['User/get', {ids, properties: ['id', 'username']}, 'g']]),
		  userId          = Number(list.find(u => u.username === username).id),
		  usersGridId     = await component(app, {reference: 'usersGrid'}, {rootId: dialogId});

	await app.callMethod(dialogId, 'loadUsers', [{add_users: JSON.stringify([userId])}]);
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
	await app.callMethod(editId, 'loadUsers', [{delete_keys: JSON.stringify([userId])}]);
	await until(async () => !(await records(app, editUsersId)).some(r => Number(r.id) === userId), 'the user to leave the Users tab');
	await app.callMethod(editId, 'close');

	// delete the selected row through the toolbar, confirm
	// select it through the grid (it scrolls the row in: with many reminders it may not be rendered yet)
	await app.callMethod(gridId, 'selectTraitRecords', [[{id: reminderId}]]);
	await page.locator('#' + await component(app, {reference: 'deleteButton'}, {rootId: viewId})).click();
	await confirm(app);
	await until(async () => !(await records(app, gridId)).some(r => String(r.id) === String(reminderId)), 'the reminder to leave the grid');
});
