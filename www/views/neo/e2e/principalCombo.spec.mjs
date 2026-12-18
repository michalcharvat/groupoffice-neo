import {cleanUp, component, expect, jmap, login, openModule, records, test, until} from './neuralLink.mjs';

// GO.PrincipalCombo (src/PrincipalCombo.mjs, GOUI PrincipalCombo, ExtJS GO.form.SelectUser) on its carrier screen, the
// task dialog's "Responsible": it offers users only (principalEntity 'User'), the picked user's avatar shows left of
// the name, typing over the name drops the pick and its avatar, and Save stores the user id.

const title = `e2e principal ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Task', 'title', title));

test('PrincipalCombo: pick the responsible user of a task, with avatar, saved as the user id', async ({neuralLink, page}) => {
	await login(page);

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [me]}]] = await jmap(page, [['Principal/get', {ids: [String(userId)], properties: ['id', 'name']}, 'p']]),
		  app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'tasks');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
		  comboId  = await component(app, {className: 'GO.PrincipalCombo'}, {rootId: dialogId}),
		  combo    = page.locator('#' + comboId),
		  input    = combo.locator('input').first(),
		  avatar   = combo.locator('.go-principal-combo-avatar'),
		  value    = async () => (await app.getComponent(comboId, ['value'])).value;

	await page.locator(`#${dialogId} input[name=title]`).fill(title);
	expect(await value()).toBeFalsy();
	await expect(avatar).toBeHidden();

	await input.fill(me.name.slice(0, 4));

	const listId = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the combo list'),
		  item   = page.locator(`#${listId} .neo-list-item`, {hasText: me.name}).first(),
		  loaded = async () => {
			  const props = await app.getComponent(comboId, ['store.isLoading', 'store.isLoaded']);
			  return props['store.isLoaded'] && !props['store.isLoading']
		  };

	await expect(item).toBeVisible();

	// users only: the group "Everyone" (a Principal too) is not offered
	await input.fill('Everyone');
	// the answer to this search: the rows of the earlier one (the user) are gone
	await until(async () => await loaded() && !(await records(app, listId)).some(r => r.name === me.name), 'the list of the "Everyone" search');
	expect((await app.getComponent(comboId, ['jmapFilter'])).jmapFilter).toMatchObject({entity: 'User'});
	expect((await records(app, listId)).filter(r => r.name === 'Everyone')).toEqual([]);

	await input.fill(me.name.slice(0, 4));

	await item.click();
	await until(async () => String((await value())?.id) === String(userId), 'the user picked');
	await expect(input).toHaveValue(me.name);
	await expect(avatar).toBeVisible();
	await expect(combo).toHaveClass(/go-has-avatar/);

	// typing over the name drops the pick, and the avatar with it
	await input.fill(me.name + ' x');
	await until(async () => !(await value()), 'the pick dropped by typing');
	await expect(avatar).toBeHidden();

	await input.fill(me.name.slice(0, 4));
	await item.click();
	await until(async () => String((await value())?.id) === String(userId), 'the user picked again');

	await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
	await expect(page.locator('#' + dialogId)).toBeHidden({timeout: 20000});

	const [[, {ids}], [, {list: [task]}]] = await jmap(page, [
		['Task/query', {filter: {text: title}}, 'q'],
		['Task/get', {'#ids': {resultOf: 'q', name: 'Task/query', path: '/ids'}, properties: ['title', 'responsibleUserId']}, 'g']
	]);

	expect(ids.length).toBe(1);
	expect(task.title).toBe(title);
	expect(String(task.responsibleUserId)).toBe(String(userId))
});
