import {cleanUp, component, expect, jmap, login, openDetail, openModule, saveDialog, test, until} from 'go-neo-e2e';

// GO.menu.ColorMenu through the task dialog's colour field (GOUI colorfield with the palette as a menu): a click in
// the field opens the palette with "Auto" marked while there is no colour, a swatch sets the colour and closes the
// menu, the menu marks the chosen swatch next time, "Auto" removes the colour; the server ends up with the hex value.
const title = `e2e color ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Task', 'title', title));

/** the saved task: id and colour; undefined while it does not exist */
async function savedTask(page) {
	const [[, {ids}]] = await jmap(page, [['Task/query', {filter: {text: title}}, 'q']]),
		  [[, {list}]] = await jmap(page, [['Task/get', {ids, properties: ['title', 'color']}, 'g']]);

	return list.find(task => task.title === title)
}

test('task colour: pick a swatch from the palette menu, "Auto" removes it', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'tasks');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
		  fieldId  = await component(app, {className: 'GO.form.ColorField'}, {rootId: dialogId}),
		  menu     = page.locator('.go-colormenu:visible'),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
		  value    = async () => (await app.getComponent(fieldId, ['value'])).value;

	// the new task is prepared (custom fields, defaults reset the fields) once Save is enabled
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');

	await page.locator(`#${fieldId} .go-field-box`).click();
	await expect(menu).toBeVisible();
	await expect(menu.locator('.go-colormenu-selected'), 'no colour yet: "Auto" is marked').toHaveText('Auto');

	await menu.locator('.go-colormenu-swatch[title="#1E88E5"]').click();
	await until(async () => await value() === '1E88E5', 'the swatch colour in the field');
	await expect(menu, 'a pick closes the menu').toHaveCount(0);

	await saveDialog(app, 'GO.community.tasks.TaskDialog', {title}, page);
	await until(async () => (await savedTask(page))?.color === '1E88E5', 'the colour saved on the task');

	// edit: the menu marks the saved colour; "Auto" clears it
	const taskId   = (await savedTask(page)).id,
		  detailId = await openDetail(app, 'tasks/task/' + taskId);

	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();

	const editId  = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
		  edit    = await component(app, {className: 'GO.form.ColorField'}, {rootId: editId});

	await until(async () => (await app.getComponent(edit, ['value'])).value === '1E88E5', 'the saved colour loaded');
	await page.locator(`#${edit} .go-field-box`).click();
	await expect(menu.locator('.go-colormenu-selected .go-colormenu-swatch'), 'the saved colour is marked').toHaveAttribute('title', '#1E88E5');

	await menu.locator('.neo-list-item', {hasText: 'Auto'}).click();
	await until(async () => (await app.getComponent(edit, ['value'])).value === null, '"Auto" empties the field');

	await saveDialog(app, 'GO.community.tasks.TaskDialog', {}, page);
	await until(async () => {
		const [[, {list: [task]}]] = await jmap(page, [['Task/get', {ids: [taskId], properties: ['color']}, 'g']]);
		return task && task.color === null
	}, 'the task kept, without a colour');
});
