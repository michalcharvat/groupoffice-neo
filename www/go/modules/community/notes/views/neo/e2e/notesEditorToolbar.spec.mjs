import {cleanUp, component, expect, jmap, login, openModule, saveDialog, test, until} from 'go-neo-e2e';

// The note dialog's HTML editor has GOUI HtmlField's default toolbar (style menu, code, justify, source edit):
// justify a line, replace the content through the source dialog, save, and the note keeps the HTML.

const name = `e2e editor note ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

test('notes: the editor toolbar has style, code, justify and source edit; the source dialog replaces the HTML', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');

	// Add needs a checked book (GO 26)
	const listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});

	if (!(await app.callMethod(listId, 'getCheckedIds')).length) {
		const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 20}, limit: 1}, 'q']]);
		await app.callMethod(listId, 'setCheckedIds', [[String(bookId)]])
	}

	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'});

	// a new note is prepared (its type and editor set) once Save is enabled; the user's default editor may be Markdown
	const saveId = await component(app, {reference: 'saveButton'}, {rootId: dialogId});
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
	(await app.getComponent(dialogId, ['type'])).type === 'markdown' && await app.callMethod(dialogId, 'setType', ['html']);

	const
		  editor   = page.locator('#' + dialogId + ' .go-htmleditor'),
		  content  = editor.locator('.go-htmleditor-editor'),
		  button   = cmd => editor.locator(`.go-htmleditor-toolbar button[data-cmd=${cmd}]`);

	for (const cmd of ['style', 'code', 'justifyLeft', 'justifyCenter', 'justifyRight', 'sourceEdit']) {
		await expect(button(cmd)).toBeVisible()
	}

	// the addon has mounted the editor (the style button does nothing before)
	await expect(content).toHaveAttribute('contenteditable', 'true');

	// the style menu lists the blocks
	await button('style').click();
	await expect(page.getByText('Heading 1', {exact: true})).toBeVisible();
	await page.keyboard.press('Escape');

	await content.click();
	await page.keyboard.type('centred line');
	await button('justifyCenter').click();
	await until(async () => /center/.test(await content.innerHTML()), 'the centred line');

	// the source dialog shows the HTML, Ok puts the edited HTML in the editor
	await button('sourceEdit').click();

	const promptId = await component(app, {className: 'GO.view.TextPrompt'}),
		  source   = page.locator('#' + promptId + ' textarea');

	await until(async () => (await source.inputValue()).includes('centred line'), 'the HTML in the source dialog');
	await source.fill('<h2>from source</h2><p>second</p>');
	// the text area's input reaches the worker's field before Ok reads it
	const textId = await component(app, {reference: 'text'}, {rootId: promptId});
	await until(async () => (await app.getComponent(textId, ['value'])).value === '<h2>from source</h2><p>second</p>', 'the typed source in the field');
	await page.locator('#' + promptId).getByRole('button', {name: 'Ok'}).click();
	await until(async () => /<h2>from source<\/h2>/.test(await content.innerHTML()), 'the source in the editor');

	await saveDialog(app, 'GO.community.notes.view.NoteDialog', {name}, page);

	const [, [, {list: [note]}]] = await jmap(page, [['Note/query', {filter: {text: name}}, 'q'],
		['Note/get', {'#ids': {resultOf: 'q', name: 'Note/query', path: '/ids'}, properties: ['content']}, 'g']]);

	expect(note.content).toContain('<h2>from source</h2>');
	expect(note.content).not.toContain('centred line')
});
