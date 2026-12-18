import {apiSession, cleanUp, component, confirm, credentials, expect, jmap, login, openDetail, openModule, openSystemSettings, records, saveDialog, stopPush, test, until} from 'go-neo-e2e';
import {settingsReady} from 'go-neo-e2e/settings';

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
	test(`comments: add, edit and delete an own comment in the comments card (${role})`, async ({browser, neuralLink, page}) => {
		test.setTimeout(90_000);
		await login(page, credentials(prefix));

		const noteId     = await createNote(page),
			  app        = await neuralLink.connectToApp('go'),
			  detailId   = await openDetail(app, 'notes/note/' + noteId),
			  commentsId = await component(app, {className: 'GO.detail.CommentsPanel'}, {rootId: detailId}),
			  editorId   = await component(app, {className: 'GO.form.HtmlEditor'}, {rootId: commentsId}),
			  card       = page.locator('#' + commentsId);

		// without a push the card shows each change too: it reloads after add, edit and delete itself. Stopped once the
		// card is open: its client.watch(['Comment']) would start the push again
		await stopPush(browser, page);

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

test('comments: a right click on a comment opens Edit / Delete (GO 26), not the browser menu; disabled on a comment of another', async ({neuralLink, page, baseURL}) => {
	test.setTimeout(90_000);
	await login(page, credentials());

	const noteId = await createNote(page),
		  admin  = await apiSession(baseURL, credentials('admin_'));
	let theirId;

	try {
		// another user's comment: the user may read it, not change it
		theirId = (await admin.call([['Comment/set', {create: {c: {entity: 'Note', entityId: noteId, text: '<p>their comment</p>'}}}, 's']]))[0][1].created.c.id;
		await rightClickMenu(page, neuralLink, noteId)
	} finally {
		// the user may not delete it; the note's cleanup would leave it to the garbage collector
		try {
			theirId && await admin.call([['Comment/set', {destroy: [theirId]}, 'd']])
		} finally {
			await admin.dispose()
		}
	}
});

/**
 * The user's own comment beside another's on the note: right clicks, menu state, Delete
 */
async function rightClickMenu(page, neuralLink, noteId) {
	const [[, {created}]] = await jmap(page, [['Comment/set', {create: {c: {entity: 'Note', entityId: noteId, text: '<p>my comment</p>'}}}, 's']]),
		  app        = await neuralLink.connectToApp('go'),
		  detailId   = await openDetail(app, 'notes/note/' + noteId),
		  commentsId = await component(app, {className: 'GO.detail.CommentsPanel'}, {rootId: detailId}),
		  card       = page.locator('#' + commentsId),
		  theirs     = card.locator('.go-comment').filter({hasText: 'their comment'}),
		  mine       = card.locator('.go-comment').filter({hasText: 'my comment'}),
		  menu       = page.locator('.go-menu'),
		  // the right click reaches the window unprevented only when the browser would show its own menu
		  rightClick = async locator => {
			  await page.evaluate(() => window.addEventListener('contextmenu', e => { window.e2eContextMenu = e.defaultPrevented }, {once: true}));
			  await locator.click({button: 'right'});
			  expect(await page.evaluate(() => window.e2eContextMenu), 'the browser menu prevented').toBe(true)
		  },
		  menuItems = async () => (await until(async () => {
			  const items = await records(app, await component(app, {className: 'GO.menu.List'}));
			  return items.length && items
		  }, 'the comment menu')).map(({text, disabled}) => [text, !!disabled]);

	await expect(card.locator('.go-comment')).toHaveCount(2);
	await expect(theirs.locator('.go-comment-more')).toHaveCount(0);

	await rightClick(theirs.locator('.go-comment-text'));
	await expect(menu).toBeVisible();
	expect(await menuItems()).toEqual([['Edit', true], ['Delete', true]]);
	await page.keyboard.press('Escape');
	await expect(menu).toHaveCount(0);

	// the own comment: Delete asks, then removes it on the server
	await rightClick(mine.locator('.go-comment-text'));
	await expect(menu).toBeVisible();
	expect(await menuItems()).toEqual([['Edit', false], ['Delete', false]]);
	await menu.getByText('Delete', {exact: true}).click();
	await confirm(app);
	await expect(card.locator('.go-comment')).toHaveCount(1);
	await expect(theirs).toHaveCount(1);

	const [[, {list, notFound}]] = await jmap(page, [['Comment/get', {ids: [created.c.id]}, 'g']]);

	expect([list.length, notFound.map(String)]).toEqual([0, [String(created.c.id)]])
}

test('comments: files attached with "Attach file" and the toolbar button are saved with the comment and listed', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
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
	test.setTimeout(90_000);
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'tasks');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
		  setId    = await component(app, {reference: 'commentSet'}, {rootId: dialogId}),
		  editorId = await component(app, {className: 'GO.form.HtmlEditor'}, {rootId: setId});

	await until(async () => (await app.getComponent(setId, ['hidden'])).hidden === false, 'the comment field of a new task');
	await page.locator(`#${editorId} [contenteditable="true"]`).click();
	await page.keyboard.type('comment of a new task');
	await shots(page, page.locator('#' + setId), 'task-comment');
	await saveDialog(app, 'GO.community.tasks.TaskDialog', {title: name});

	const [, [, {list: [task]}]] = await jmap(page, [['Task/query', {filter: {text: name}}, 'q'],
			  ['Task/get', {'#ids': {resultOf: 'q', name: 'Task/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  comments = async () => (await jmap(page, [['Comment/query', {filter: {entity: 'Task', entityId: task.id}}, 'q'],
			  ['Comment/get', {'#ids': {resultOf: 'q', name: 'Comment/query', path: '/ids'}, properties: ['text']}, 'g']]))[1][1].list;

	await until(async () => (await comments()).length === 1, 'the comment on the saved task');
	expect((await comments())[0].text).toContain('comment of a new task');

	// an existing task: no comment field (classic)
	const taskDetailId = await openDetail(app, 'tasks/task/' + task.id);

	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: taskDetailId})).click();

	const editId = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
		  editSetId = await component(app, {reference: 'commentSet'}, {rootId: editId});

	await until(async () => (await app.getComponent(editId, ['formReady'])).formReady, 'the task loaded');
	expect((await app.getComponent(editSetId, ['hidden'])).hidden).toBe(true);
	await app.callMethod(editId, 'close', [false])
});

test('comments: the labels card of System settings adds a label with its colour, the comment editor offers it, edit and delete', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	const label  = `${name} label`,
		  labels = async () => {
			  const [, [, {list}]] = await jmap(page, [['CommentLabel/query', {}, 'q'],
				  ['CommentLabel/get', {'#ids': {resultOf: 'q', name: 'CommentLabel/query', path: '/ids'}, properties: ['id', 'name', 'color']}, 'g']]);

			  return list.filter(l => l.name.startsWith(name))
		  },
		  app = await neuralLink.connectToApp('go');

	try {
		// the comments card's settings button leads to the labels card (administrators)
		const noteId   = await createNote(page),
			  detailId = await openDetail(app, 'notes/note/' + noteId),
			  cardId   = await component(app, {className: 'GO.detail.CommentsPanel'}, {rootId: detailId}),
			  toolId   = await component(app, {icon: 'settings'}, {rootId: cardId});

		await page.locator('#' + toolId).click();
		await expect(page).toHaveURL(/#systemsettings\/community-comments$/);

		const dialogId = await component(app, {className: 'GO.systemsettings.Dialog'});

		await settingsReady(app, dialogId, 90000);

		const panelId = await component(app, {className: 'GO.community.comments.view.LabelsPanel'}, {rootId: dialogId}),
			  gridId  = await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: panelId}), 'the label list'),
			  row     = text => page.locator(`#${gridId} [role=row]`, {hasText: text}).filter({visible: true});

		// Add: name and colour
		await page.locator('#' + panelId).getByText('Add', {exact: true}).click();

		let labelId = await component(app, {className: 'GO.community.comments.view.LabelDialog'});

		await page.locator(`#${await component(app, {name: 'name'}, {rootId: labelId})} input`).fill(label);
		// a colour of the palette
		await page.locator(`#${await component(app, {name: 'color'}, {rootId: labelId})} [data-color="2E7D32"]`).click();
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: labelId})).click();

		const [saved] = await until(async () => (await labels()).length && labels(), 'the label on the server');

		expect(saved.color.toUpperCase()).toBe('2E7D32');
		// listed with its coloured label icon
		await expect(row(label).locator('.go-comment-label')).toHaveCSS('color', 'rgb(46, 125, 50)');

		// the comments card of the next item opened shows its labels field now that a label exists
		await app.callMethod(dialogId, 'close');

		const otherId   = await openDetail(app, 'notes/note/' + await createNote(page)),
			  otherCard = await component(app, {className: 'GO.detail.CommentsPanel'}, {rootId: otherId}),
			  chipsId   = await component(app, {className: 'GO.form.Chips'}, {rootId: otherCard});

		await until(async () => !(await app.getComponent(chipsId, ['hidden'])).hidden, 'the labels field shown while labels exist');

		// edit by double click
		const settingsId = await openSystemSettings(app, 'community-comments');

		await settingsReady(app, settingsId, 90000);

		const panelId2 = await component(app, {className: 'GO.community.comments.view.LabelsPanel'}, {rootId: settingsId}),
			  gridId2  = await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: panelId2}), 'the label list'),
			  row2     = text => page.locator(`#${gridId2} [role=row]`, {hasText: text}).filter({visible: true});

		await row2(label).dblclick();
		labelId = await component(app, {className: 'GO.community.comments.view.LabelDialog'});
		await until(async () => (await app.getComponent(await component(app, {name: 'name'}, {rootId: labelId}), ['value'])).value === label, 'the label loaded');
		await page.locator(`#${await component(app, {name: 'name'}, {rootId: labelId})} input`).fill(label + ' renamed');
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: labelId})).click();
		await until(async () => (await labels())[0]?.name === label + ' renamed', 'the label renamed');

		// ⋮ Delete, confirmed
		await row2(label + ' renamed').locator('[data-action="goAction-menu"]').click();
		await page.locator('.neo-menu-list:visible').getByText('Delete', {exact: true}).click();
		await confirm(app);
		await until(async () => !(await labels()).length, 'the label deleted');
		await expect(row2(label)).toHaveCount(0)
	} finally {
		const left = (await labels()).map(l => l.id);

		left.length && await jmap(page, [['CommentLabel/set', {destroy: left}, 'd']])
	}
});
