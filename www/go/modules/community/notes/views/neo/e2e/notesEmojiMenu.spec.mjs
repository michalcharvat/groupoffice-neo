import {cleanUp, component, expect, jmap, login, openModule, saveDialog, test, until} from 'go-neo-e2e';

// GO.menu.EmojiMenu through the note editor's emoji button (GO.form.HtmlEditorEmojiPlugin): the button opens the
// emoji grid below itself, a click on an emoji puts it at the caret and closes the menu, the saved note has it.

const name = `e2e emoji note ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

test('notes: the editor\'s emoji menu inserts the clicked emoji at the caret', async ({neuralLink, page}) => {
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

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	// the user's default editor may be Markdown, which has no emoji button
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
	(await app.getComponent(dialogId, ['type'])).type === 'markdown' && await app.callMethod(dialogId, 'setType', ['html']);

	const editor  = page.locator('#' + dialogId + ' .go-htmleditor'),
		  content = editor.locator('.go-htmleditor-editor'),
		  menu    = page.locator('.go-emojimenu:visible');

	await expect(content).toHaveAttribute('contenteditable', 'true');
	await content.click();
	await page.keyboard.type('thanks end');
	// the caret between "thanks " and "end": the emoji goes there, not to the end
	for (let i = 0; i < 3; i++) {
		await page.keyboard.press('ArrowLeft')
	}

	await editor.locator('.go-htmleditor-toolbar .go-htmleditor-emoji').click();
	await expect(menu).toBeVisible();
	await expect(menu.locator('.neo-list-item').first()).toHaveText('😁');

	await menu.locator('.neo-list-item', {hasText: '👍'}).click();
	await expect(menu, 'a pick closes the menu').toHaveCount(0);
	await until(async () => (await content.innerText()).includes('thanks 👍end'), 'the emoji at the caret');

	await saveDialog(app, 'GO.community.notes.view.NoteDialog', {name}, page);

	const [, [, {list: [note]}]] = await jmap(page, [['Note/query', {filter: {text: name}}, 'q'],
		['Note/get', {'#ids': {resultOf: 'q', name: 'Note/query', path: '/ids'}, properties: ['content']}, 'g']]);

	expect(note.content).toContain('thanks 👍end')
});
