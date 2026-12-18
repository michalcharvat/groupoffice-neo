import {attachPageSharedAppWorker, cleanUp, component, expect, jmap, login, openModule, test, until} from './neuralLink.mjs';

// GO.form.ComboBox selectFirst() and beforeSelect (ExtJS selectFirst() / "beforeselect" veto), on the note book combo
// of the New note dialog: two books of the test's own, beforeSelect refuses the "B" one. A click on B in the list
// keeps the value and the open list, a click on A takes it; selectFirst() takes the list's first book.
const name = `e2e combo veto ${Date.now()}`;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'NoteBook', 'name', name)
});

test('ComboBox: beforeSelect refuses a pick, selectFirst() takes the first record', async ({browser, neuralLink, page}) => {
	test.setTimeout(90000);
	await login(page);

	await jmap(page, [['NoteBook/set', {create: {a: {name: name + ' A'}, b: {name: name + ' B'}}}, 's']]);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  comboId  = await component(app, {className: 'GO.community.notes.form.NoteBookCombo'}, {rootId: dialogId}),
		  bookName = async () => (await app.getComponent(comboId, ['value']))?.value?.name ?? null,
		  worker   = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	await until(bookName, 'the dialog\'s default book');

	await worker.evaluate(id => {
		Neo.getComponent(id).beforeSelect = record => !record.name.endsWith(' B')
	}, comboId);

	const input = page.locator('#' + comboId).locator('input').first();

	await input.fill(name);

	// the combo's own list, not the note book list behind the dialog
	const listId = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the combo list'),
		  item   = text => page.locator(`#${listId} .neo-list-item`, {hasText: text}).first();

	await item(name + ' B').click();
	// a pick hides the list and sets the value a moment later: give a wrongly taken pick that moment
	await page.waitForTimeout(1000);
	await expect(item(name + ' A'), 'the list stays open').toBeVisible();
	expect(await bookName(), 'B is refused').not.toBe(name + ' B');

	await item(name + ' A').click();
	await until(async () => await bookName() === name + ' A', 'A is picked');
	await expect(input).toHaveValue(name + ' A');

	// selectFirst(): the store's first row, shown by its name
	await app.callMethod(comboId, 'clear');
	await until(async () => await bookName() === null, 'the cleared combo');
	await app.callMethod(comboId, 'selectFirst');

	const first = await until(async () => (await app.getComponent(comboId, ['store.items.0.name']))['store.items.0.name'], 'the loaded store');

	await until(async () => await bookName() === first, 'the first book as the value');
	await expect(input).toHaveValue(first)
});
