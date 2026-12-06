import {cleanUp, clickRow, component, confirm, expect, jmap, login, openDetail, openModule, records, saveDialog, test, until} from 'go-neo-e2e';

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

// NEO_SCREENSHOTS=<folder> also saves the selected rows before the delete in the light and the dark theme.
test('notes: delete two selected notes from the multi select toolbar', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	// in the note book the grid shows
	const {'store.jmapFilter': {noteBookId: [bookId]}} = await app.getComponent(gridId, ['store.jmapFilter']),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {
			  a: {name: name + ' bulk A', noteBookId: bookId, content: ''},
			  b: {name: name + ' bulk B', noteBookId: bookId, content: ''}
		  }}, 's']]),
		  ids = [created.a.id, created.b.id].map(String);

	await app.callMethod(viewId, 'onSearch', [name + ' bulk']);
	await until(async () => (await records(app, gridId)).filter(r => ids.includes(String(r.id))).length === 2, 'both notes in the grid');

	// select both like a user: a click, then Ctrl/Cmd + click
	await clickRow(page, app, gridId, ids[0]);
	const index = (await records(app, gridId)).findIndex(r => String(r.id) === ids[1]);
	await page.locator(`#${gridId} [role=row][data-row-id="${index}"]`).click({modifiers: ['ControlOrMeta']});

	if (process.env.NEO_SCREENSHOTS) {
		await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/notes-bulk-light.png`});
		await page.evaluate(() => document.body.classList.add('dark'));
		await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/notes-bulk-dark.png`});
		await page.evaluate(() => document.body.classList.remove('dark'))
	}

	// it resolves after the confirmation (confirm() waits for the question)
	const deleting = app.callMethod(viewId, 'onDeleteSelected');
	await confirm(app);
	await deleting;
	await until(async () => !(await records(app, gridId)).some(r => ids.includes(String(r.id))), 'both notes to leave the grid');

	const [[, {notFound}]] = await jmap(page, [['Note/get', {ids, properties: ['id']}, 'g']]);
	expect(notFound.map(String).sort()).toEqual([...ids].sort())
});
