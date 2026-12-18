import {cleanUp, component, confirm, expect, login, openDetail, openModule, records, saveDialog, test, until} from 'go-neo-e2e';

const title = `e2e task ${Date.now()}`;

// left behind by a failed run
test.afterEach(({page}) => cleanUp(page, 'Task', 'title', title));

test('tasks: create, show, edit and delete a task through the UI', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'tasks'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	// the view's first load (lists, defaults of a new item)
	await app.callMethod(viewId, 'initialLoad.then');

	// create through the New button and the dialog
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();
	await saveDialog(app, 'GO.community.tasks.TaskDialog', {title});

	// the west's "All" schedule (the user's remembered one may hide a task without dates), without remembering it
	await app.callMethod(viewId, 'applyScheduleFilter', ['all']);
	// the grid pages: search for it like the toolbar's search button
	await app.callMethod(viewId, 'onSearch', [title]);

	const task = await until(async () => (await records(app, gridId)).find(r => r.title === title), 'the new task in the grid');

	// the detail shows it
	const detailId = await openDetail(app, 'tasks/task/' + task.id);

	expect((await app.getComponent(detailId, ['record'])).record.title).toBe(title);

	// edit through the detail's edit button
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
	await saveDialog(app, 'GO.community.tasks.TaskDialog', {title: title + ' edited'});
	await until(async () => (await app.getComponent(detailId, ['record'])).record?.title === title + ' edited', 'the edited title in the detail');

	// the classic client's link #tasks/<id> becomes the neo route, so the delete below can leave it
	const {windowId} = await app.getComponent(await component(app, {className: 'GO.view.MainView'}), ['windowId']);

	await app.setRoute('tasks/' + task.id, windowId);
	await until(async () => new URL(page.url()).hash === '#tasks/task/' + task.id, 'the classic #tasks/<id> replaced by #tasks/task/<id>');
	await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(task.id), 'the task in the detail again');

	// delete like the detail's More > Delete, confirm
	await app.callMethod(detailId, 'onDelete');
	await confirm(app);
	await until(async () => !(await records(app, gridId)).some(r => r.id === task.id), 'the task to leave the grid');
	// the detail empties and the hash goes back to the module root, not the deleted record's route
	await until(async () => new URL(page.url()).hash === '#tasks', 'the hash back to #tasks');
	expect((await app.getComponent(detailId, ['record'])).record).toBeFalsy();
});
