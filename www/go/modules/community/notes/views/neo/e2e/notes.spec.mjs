import {cleanUp, component, confirm, expect, login, openDetail, openModule, records, saveDialog, test, until} from 'go-neo-e2e';

const name = `e2e note ${Date.now()}`;

// left behind by a failed run
test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

test('notes: create, show, edit and delete a note through the UI', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	// the view's first load (lists, defaults of a new item)
	await app.callMethod(viewId, 'initialLoad.then');

	// create through the New button and the dialog
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();
	await saveDialog(app, 'GO.notes.view.NoteDialog', {name, content: '<p>made by e2e</p>'});

	// the grid pages: search for it like the toolbar's search button
	await app.callMethod(viewId, 'onSearch', [name]);

	const note = await until(async () => (await records(app, gridId)).find(r => r.name === name), 'the new note in the grid');

	// the detail shows it
	const detailId = await openDetail(app, 'notes/note/' + note.id);

	expect((await app.getComponent(detailId, ['record'])).record.name).toBe(name);

	// edit through the detail's edit button
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
	await saveDialog(app, 'GO.notes.view.NoteDialog', {name: name + ' edited'});
	await until(async () => (await app.getComponent(detailId, ['record'])).record?.name === name + ' edited', 'the edited name in the detail');

	// delete like the detail's More > Delete, confirm
	await app.callMethod(detailId, 'onDelete');
	await confirm(app);
	await until(async () => !(await records(app, gridId)).some(r => r.id === note.id), 'the note to leave the grid');
});
