import {cleanUp, component, expect, jmap, login, openModule, test, until} from 'go-neo-e2e';

// GO.search.SearchField by keyboard (ExtJS Module.js Ctrl+Shift+F, go.search.SearchField Escape / ArrowDown,
// go.search.Panel Enter / Space on a result)
const name = `e2e globalsearch ${Date.now()}`;

test.afterEach(async ({page}) => await cleanUp(page, 'Note', 'name', name));

test('global search: Ctrl+Shift+F opens it, Escape closes it, ArrowDown and Enter open a result', async ({neuralLink, page}) => {
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  mainId   = await component(app, {className: 'GO.view.MainView'}),
		  // hidden, so not mounted until opened
		  searchId = await component(app, {reference: 'search'}, {rootId: mainId}),
		  fieldId  = await component(app, {reference: 'field'}, {rootId: searchId}),
		  panelId  = await component(app, {reference: 'resultsPanel'}, {rootId: searchId}),
		  hidden   = async id => (await app.getComponent(id, ['hidden'])).hidden,
		  rows     = page.locator(`#${searchId} .go-search-result`),
		  inField  = () => page.evaluate(id => !!document.getElementById(id)?.contains(document.activeElement), fieldId);

	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {a: {name, noteBookId: bookId, content: '<p>a</p>'}}}, 's']]),
		  noteId = String(created.a.id);

	const openAndSearch = async combo => {
		await page.keyboard.press(combo);
		await until(async () => !await hidden(searchId) && await inField(), 'the search open with the focus in its field');
		await page.keyboard.type(name);
		await page.keyboard.press('Enter');
		await until(async () => await rows.count() === 1 && (await rows.first().textContent()).includes(name), 'the note as the only result');
	};

	await openAndSearch('Control+Shift+F');

	// Escape closes the search (ExtJS: the collapsed results panel hides the search)
	await page.keyboard.press('Escape');
	await until(() => hidden(searchId), 'the search closed');
	expect(await hidden(panelId)).toBe(true);

	// ArrowDown moves the focus to the results, the first row the cursor; Enter opens it
	// Cmd on a Mac; the reopened field is empty again
	await openAndSearch('Meta+Shift+F');
	await page.keyboard.press('ArrowDown');
	await until(() => page.evaluate(id => document.activeElement?.classList.contains('go-search-field-results')
		&& !!document.activeElement.closest('#' + id), searchId), 'the results focused');
	await expect(rows.first()).toHaveClass(/go-cursor/);
	await page.keyboard.press('Enter');
	await until(() => hidden(searchId), 'the search closed by opening the result');
	await until(async () => /^#notes\/note\/(\d+)$/.exec(await page.evaluate(() => location.hash))?.[1] === noteId, 'the note opened');
});

// Ctrl+Shift+F right after a module route: the worker is busy opening the module, the field must still get the focus
// (a fixed 100 ms delay before focus() lost it; a hide of the previous Escape still on its way unmounted the field again)
test('global search: Ctrl+Shift+F while a module opens focuses the field', async ({neuralLink, page}) => {
	// six module opens
	test.setTimeout(90000);
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  mainId   = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']),
		  searchId = await component(app, {reference: 'search'}, {rootId: mainId}),
		  fieldId  = await component(app, {reference: 'field'}, {rootId: searchId}),
		  hidden   = async id => (await app.getComponent(id, ['hidden'])).hidden,
		  inField  = () => page.evaluate(id => !!document.getElementById(id)?.contains(document.activeElement), fieldId);

	for (const route of ['notes', 'addressbook', 'notes', 'addressbook', 'notes', 'addressbook']) {
		await app.setRoute(route, windowId);
		await page.keyboard.press('Control+Shift+F');
		await until(async () => !await hidden(searchId) && await inField(), `the focus in the field while ${route} opens`);
		// the typing reaches the field, also when the field was mounted again after the first focus
		await page.keyboard.type('x');
		await until(async () => (await app.getComponent(fieldId, ['value'])).value === 'x' && await inField(), `the typing in the field while ${route} opens`);

		// opened again right after this close in the next round
		await page.keyboard.press('Escape');
		await until(() => hidden(searchId), 'the search closed');
		await openModule(app, route);
	}
});
