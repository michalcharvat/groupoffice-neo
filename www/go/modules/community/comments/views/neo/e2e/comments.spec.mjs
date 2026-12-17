import {cleanUp, component, confirm, credentials, expect, jmap, login, openDetail, openModule, saveDialog, test, until} from 'go-neo-e2e';

const name = `e2e comments ${Date.now()}`,
	  dir  = process.env.NEO_SCREENSHOTS;

// left behind by a failed run (their comments go with them)
test.afterEach(({page}) => Promise.all([cleanUp(page, 'Note', 'name', name), cleanUp(page, 'Task', 'title', name)]));

/**
 * Saves a light and a dark screenshot of a locator with NEO_SCREENSHOTS=<folder>
 */
async function shots(page, locator, file) {
	if (!dir) {
		return
	}

	await locator.screenshot({path: `${dir}/${file}-light.png`});
	await page.evaluate(() => document.body.classList.add('dark'));
	await locator.screenshot({path: `${dir}/${file}-dark.png`});
	await page.evaluate(() => document.body.classList.remove('dark'))
}

/**
 * A note of the test user to comment on
 */
async function createNote(page) {
	const [, [, {list: [book]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 20}, limit: 1}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {n: {name, noteBookId: book.id, content: ''}}}, 's']]);

	return created.n.id
}

for (const [role, prefix] of [['user', ''], ['administrator', 'admin_']]) {
	test(`comments: add, edit and delete an own comment in the comments card (${role})`, async ({neuralLink, page}) => {
		await login(page, credentials(prefix));

		const noteId     = await createNote(page),
			  app        = await neuralLink.connectToApp('go'),
			  detailId   = await openDetail(app, 'notes/note/' + noteId),
			  commentsId = await component(app, {className: 'GO.detail.CommentsPanel'}, {rootId: detailId}),
			  editorId   = await component(app, {className: 'GO.form.HtmlEditor'}, {rootId: commentsId}),
			  card       = page.locator('#' + commentsId);

		// type and add like a user
		await page.locator(`#${editorId} [contenteditable="true"]`).click();
		await page.keyboard.type('first comment');
		await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: commentsId})).click();
		await expect(card.locator('.go-comment-text')).toHaveText('first comment');
		await expect(page.locator(`#${editorId} [contenteditable="true"]`)).toHaveText('');

		// the own comment has a ⋮: Edit opens the comment dialog with its text
		await shots(page, card, 'comments-card-' + role);
		await card.locator('.go-comment-more').click();
		await page.locator('.go-menu').getByText('Edit', {exact: true}).click();

		const dialogId = await component(app, {className: 'GO.comments.CommentDialog'}),
			  textId   = await component(app, {className: 'GO.form.HtmlEditor'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(textId, ['value'])).value?.includes('first comment'), 'the comment text in the dialog');
		await shots(page, page.locator('#' + dialogId), 'comment-dialog');
		await saveDialog(app, 'GO.comments.CommentDialog', {text: '<p>edited comment</p>'});
		await expect(card.locator('.go-comment-text')).toHaveText('edited comment');

		// Delete asks, then removes it
		await card.locator('.go-comment-more').click();
		await page.locator('.go-menu').getByText('Delete', {exact: true}).click();
		await confirm(app);
		await expect(card.locator('.go-comment')).toHaveCount(0)
	});
}

test('comments: files attached with "Attach file" and the toolbar button are saved with the comment and listed', async ({neuralLink, page}) => {
	await login(page, credentials());

	const noteId     = await createNote(page),
		  app        = await neuralLink.connectToApp('go'),
		  detailId   = await openDetail(app, 'notes/note/' + noteId),
		  commentsId = await component(app, {className: 'GO.detail.CommentsPanel'}, {rootId: detailId}),
		  editorId   = await component(app, {className: 'GO.form.HtmlEditor'}, {rootId: commentsId}),
		  card       = page.locator('#' + commentsId),
		  chips      = card.locator('.go-attachmentsfield-chip');

	await page.locator(`#${editorId} [contenteditable="true"]`).click();
	await page.keyboard.type('with files');

	// the card's "Attach file" (bottom left) and the editor toolbar's attach button (opens the field's input)
	await card.locator('.go-upload-button input[type=file]').setInputFiles({name: 'card.txt', mimeType: 'text/plain', buffer: Buffer.from('card ' + name)});
	await expect(chips).toHaveCount(1);

	const [chooser] = await Promise.all([page.waitForEvent('filechooser'), card.locator(`#${editorId} .go-htmleditor-toolbar [data-cmd="attach"]`).click()]);

	await chooser.setFiles({name: 'toolbar.txt', mimeType: 'text/plain', buffer: Buffer.from('toolbar ' + name)});
	await expect(chips).toHaveCount(2);

	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: commentsId})).click();
	await expect(card.locator('.go-comment-attachment a:not(.go-icon)')).toHaveText(['card.txt', 'toolbar.txt']);
	await expect(chips).toHaveCount(0);
	await shots(page, card, 'comments-card-attachments');

	// the comment dialog shows the files; one removed there is gone after its save
	await card.locator('.go-comment-more').click();
	await page.locator('.go-menu').getByText('Edit', {exact: true}).click();

	const dialog = page.locator('#' + await component(app, {className: 'GO.comments.CommentDialog'}));

	await expect(dialog.locator('.go-attachmentsfield-chip')).toHaveCount(2);
	await dialog.locator('.go-attachmentsfield-chip').filter({hasText: 'card.txt'}).locator('.go-attachmentsfield-remove').click();
	await saveDialog(app, 'GO.comments.CommentDialog', {});
	await expect(card.locator('.go-comment-attachment a:not(.go-icon)')).toHaveText(['toolbar.txt'])
});

test('comments: a comment linked to a note opens in a link detail window', async ({neuralLink, page}) => {
	await login(page);

	const noteId = await createNote(page),
		  [[, {created}]] = await jmap(page, [['Comment/set', {create: {c: {entity: 'Note', entityId: noteId, text: '<p>linked comment</p>'}}}, 's']]),
		  commentId = created.c.id;

	await jmap(page, [['Link/set', {create: {l: {fromEntity: 'Note', fromId: noteId, toEntity: 'Comment', toId: commentId}}}, 'l']]);

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + noteId);

	await page.locator(`#${detailId} .go-link-detail [role=row]`).filter({hasText: 'linked comment'}).first().click();

	const commentDetailId = await component(app, {className: 'GO.comments.CommentDetail'});

	await until(async () => String((await app.getComponent(commentDetailId, ['record'])).record?.id) === String(commentId), 'the comment in its detail');
	await expect(page.locator(`#${commentDetailId}`)).toContainText('linked comment');
	// no module tab to open it in
	expect((await app.getComponent(await component(app, {reference: 'openButton'}, {rootId: commentDetailId}), ['hidden'])).hidden).toBe(true);
	await shots(page, page.locator('.go-link-detail-window'), 'comment-detail')
});

test('comments: a new task takes a comment, an existing one shows no comment field', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'tasks');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.tasks.TaskDialog'}),
		  setId    = await component(app, {reference: 'commentSet'}, {rootId: dialogId}),
		  editorId = await component(app, {className: 'GO.form.HtmlEditor'}, {rootId: setId});

	await until(async () => (await app.getComponent(setId, ['hidden'])).hidden === false, 'the comment field of a new task');
	await page.locator(`#${editorId} [contenteditable="true"]`).click();
	await page.keyboard.type('comment of a new task');
	await shots(page, page.locator('#' + setId), 'task-comment');
	await saveDialog(app, 'GO.tasks.TaskDialog', {title: name});

	const [, [, {list: [task]}]] = await jmap(page, [['Task/query', {filter: {text: name}}, 'q'],
			  ['Task/get', {'#ids': {resultOf: 'q', name: 'Task/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  comments = async () => (await jmap(page, [['Comment/query', {filter: {entity: 'Task', entityId: task.id}}, 'q'],
			  ['Comment/get', {'#ids': {resultOf: 'q', name: 'Comment/query', path: '/ids'}, properties: ['text']}, 'g']]))[1][1].list;

	await until(async () => (await comments()).length === 1, 'the comment on the saved task');
	expect((await comments())[0].text).toContain('comment of a new task');

	// an existing task: no comment field (classic)
	const taskDetailId = await openDetail(app, 'tasks/task/' + task.id);

	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: taskDetailId})).click();

	const editId = await component(app, {className: 'GO.tasks.TaskDialog'}),
		  editSetId = await component(app, {reference: 'commentSet'}, {rootId: editId});

	await until(async () => (await app.getComponent(editId, ['formReady'])).formReady, 'the task loaded');
	expect((await app.getComponent(editSetId, ['hidden'])).hidden).toBe(true);
	await app.callMethod(editId, 'close', [false])
});
