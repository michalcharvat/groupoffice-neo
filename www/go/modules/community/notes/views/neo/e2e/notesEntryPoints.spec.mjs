import {cleanUp, component, expect, jmap, login, openDetail, openModule, test, until} from 'go-neo-e2e';

// Ways into notes from outside the module and the My account card (FEATURES.md rows 3-7, 48, 63-65), through the
// header buttons, menus and fields. JMAP only sets up and checks the end state.

const name = `e2e entry note ${Date.now()}`;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name);
	await cleanUp(page, 'Task', 'title', name);
	await cleanUp(page, 'NoteBook', 'name', name, {filter: {}})
});

/** fills the open note dialog's name, clicks Save and waits until it closes; returns the dialog's id */
async function saveNoteDialog(app, page, noteName) {
	const id     = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  saveId = await component(app, {reference: 'saveButton'}, {rootId: id});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the note dialog ready');
	await page.locator(`#${id} input[name=name]`).fill(noteName);
	await page.locator('#' + saveId).click();
	await until(async () => !(await app.queryComponent({id}, ['id'])).length, 'the note dialog to close');
	return id
}

async function noteByName(page, noteName) {
	const [[, {ids}]] = await jmap(page, [['Note/query', {filter: {text: noteName}}, 'q']]),
		  [[, {list}]] = await jmap(page, [['Note/get', {ids, properties: ['id', 'name', 'noteBookId', 'type']}, 'g']]);

	return list.find(n => n.name === noteName)
}

test('notes entry points: header + Note, header search, link detail window, Add link → Note', async ({neuralLink, page}) => {
	await login(page);

	// made before the app loads notes: a Note/set by JMAP after that leaves the app's Note state behind until a push
	// comes, and the app's next save is refused (ifInState, as GO 26)
	// delete level (50): the test deletes what it made
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 50}, limit: 1}, 'q']]),
		  [[, {created: {s}}]] = await jmap(page, [['Note/set', {create: {s: {name: name + ' found', noteBookId: bookId, content: ''}}}, 's']]);

	// a task linked to the note
	const [[, {ids: [listId]}]] = await jmap(page, [['TaskList/query', {filter: {permissionLevel: 50, role: 'list'}, limit: 1}, 'q']]),
		  [[, {created: {t}}]] = await jmap(page, [['Task/set', {create: {t: {title: name + ' task', tasklistId: listId}}}, 's']]);
	await jmap(page, [['Link/set', {create: {l: {fromEntity: 'Task', fromId: t.id, toEntity: 'Note', toId: s.id}}}, 'l']]);

	const app = await neuralLink.connectToApp('go');

	// row 3: the header "+" → Note: the new note opens in its detail. From notes: the test user's saved workspace
	// (sf/workspaces) holds tasks without notes, and a notes route from there does not show the notes tab
	await openModule(app, 'notes');
	// the shell's "+" (Add), not a workspace's
	const topbarId = await component(app, {reference: 'header'});
	// sf/workspaces has an "add" button among the module tabs: the shell's tools come after them
	await page.locator(`#${topbarId} .go-header-button`, {hasText: /^add$/}).last().click();
	await page.locator('.go-menu').getByText('Note', {exact: true}).click();
	await saveNoteDialog(app, page, name + ' quick');

	const quick = await until(() => noteByName(page, name + ' quick'), 'the quick note saved');
	await until(async () => new URL(page.url()).hash === '#notes/note/' + quick.id, 'the route of the new note');
	const detailId = await component(app, {className: 'GO.community.notes.view.NoteDetail'});
	await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(quick.id), 'the new note in the detail');

	// row 4: the header search finds it, a click on the result opens it

	await page.locator(`#${topbarId} .go-header-button`, {hasText: /^search$/}).last().click();
	const searchId = await component(app, {reference: 'search'}),
		  search   = page.locator('#' + searchId);
	await search.locator('input').first().pressSequentially(name + ' found');
	await search.locator('.go-search-result', {hasText: name + ' found'}).click();
	await until(async () => new URL(page.url()).hash === '#notes/note/' + s.id, 'the route of the found note');
	await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(s.id), 'the found note in the detail');


	// row 5: the task's Links card, ⋮ → Open: the note's detail in a window
	const taskDetailId = await openDetail(app, 'tasks/task/' + t.id),
		  cardId = await component(app, {className: 'GO.links.LinkDetail'}, {rootId: taskDetailId}),
		  card   = page.locator('#' + cardId);
	await expect(card.locator('[role=row]', {hasText: name + ' found'})).toBeVisible();
	await card.locator('[role=row]', {hasText: name + ' found'}).first().hover();
	await card.locator('.go-row-action').first().click();
	await page.locator('.go-menu').getByText('Open', {exact: true}).click();
	const winId = await component(app, {className: 'GO.links.LinkDetailWindow'}),
		  noteDetailId = await component(app, {className: 'GO.community.notes.view.NoteDetail'}, {rootId: winId});
	await until(async () => (await app.getComponent(noteDetailId, ['record'])).record?.name === name + ' found', 'the note in the link window');
	await expect(page.locator('#' + noteDetailId + ' .go-notes-detail h3, #' + noteDetailId + ' .go-card h3').first()).toHaveText(name + ' found');
	await page.locator('#' + winId).getByRole('button', {name: 'Close', exact: true}).first().click();
	await until(async () => !(await app.queryComponent({id: winId}, ['id'])).length, 'the link window to close');

	// row 6: the task's "+" → Note: a new note in the default book, linked to the task on save
	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [{notesSettings}]}], , [, {list: books}]] = await jmap(page, [
			  ['User/get', {ids: [String(userId)], properties: ['notesSettings']}, 'u'],
			  ['NoteBook/query', {filter: {permissionLevel: 20}, sort: [{property: 'name', isAscending: true}]}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name']}, 'g']
		  ]),
		  sorted    = [...books].sort((a, b) => a.name.localeCompare(b.name)),
		  defaultId = String(books.find(b => String(b.id) === String(notesSettings?.defaultNoteBookId))?.id || sorted[0].id),
		  addId     = await component(app, {reference: 'addLinkButton'}, {rootId: taskDetailId});

	await until(async () => !(await app.getComponent(addId, ['disabled'])).disabled, 'the add button enabled');
	await page.locator('#' + addId).click();
	await page.locator('.go-menu').getByText('Note', {exact: true}).click();
	const linkedDialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  comboId = await component(app, {className: 'GO.community.notes.form.NoteBookCombo'}, {rootId: linkedDialogId});
	await until(async () => String((await app.getComponent(comboId, ['value'])).value?.id) === defaultId, 'the default book preset');
	// and the default editor
	expect((await app.getComponent(linkedDialogId, ['type'])).type).toBe(notesSettings?.defaultType === 'markdown' ? 'markdown' : 'html');
	await saveNoteDialog(app, page, name + ' linked');

	const linked = await until(() => noteByName(page, name + ' linked'), 'the linked note saved');
	expect(String(linked.noteBookId)).toBe(defaultId);
	const [[, {ids: linkIds}]] = await jmap(page, [['Link/query', {filter: {entity: 'Task', entityId: t.id}}, 'q']]),
		  [[, {list: links}]] = await jmap(page, [['Link/get', {ids: linkIds}, 'g']]);
	expect(links.some(l => l.toEntity === 'Note' && String(l.toId) === String(linked.id))).toBe(true)
});

test('notes settings in My account: default book, start book, remember last, default editor', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [{notesSettings: original}]}]] = await jmap(page, [['User/get', {ids: [String(userId)], properties: ['notesSettings']}, 'u']]),
		  [[, {created}]] = await jmap(page, [['NoteBook/set', {create: {a: {name: name + ' A'}, b: {name: name + ' B'}}}, 's']]),
		  [bookA, bookB] = [created.a.id, created.b.id].map(String),
		  settings = async () => (await jmap(page, [['User/get', {ids: [String(userId)], properties: ['notesSettings']}, 'u']]))[0][1].list[0].notesSettings;

	try {
		// start from: another default book, no remembering, HTML
		await jmap(page, [['User/set', {update: {[String(userId)]: {notesSettings: {defaultNoteBookId: null, rememberLastItems: false, defaultType: 'html'}}}}, 's']]);
		// the app loads the user again: its state is the new one (a stale state makes My account's save a conflict)
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

		let app = await neuralLink.connectToApp('go');

		/** row 7: the avatar menu → My account → Notes; returns the dialog's and the card's ids */
		const openNotesCard = async () => {
			await page.locator('.go-header-avatar').click();
			await page.locator('.go-menu').getByText('My account', {exact: true}).click();
			const dialogId = await component(app, {className: 'GO.usersettings.UserSettingsDialog'});
			await page.locator(`#${dialogId} .neo-tab-header-button`, {hasText: /^\s*(sticky_note_2\s*)?Notes\s*$/}).first().click();
			const panelId = await component(app, {className: 'GO.community.notes.view.SettingsPanel'}, {rootId: dialogId});
			await expect(page.locator('#' + panelId)).toBeVisible();
			return {dialogId, panelId}
		};
		const saveAccount = async dialogId => {
			await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
			await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'My account to close')
		};
		const pick = async (rootId, field, text) => {
			const comboId = await component(app, {name: field}, {rootId});
			await page.locator(`#${comboId}-trigger-picker`).click();
			await page.locator(`#${comboId}__picker`).getByRole('option', {name: text, exact: true}).click();
			return comboId
		};

		let {dialogId, panelId} = await openNotesCard();

		// row 63: the default book, picked by name; row 65: the default editor; remember stays off
		await pick(panelId, 'notesSettings.defaultNoteBookId', name + ' B');
		await pick(panelId, 'notesSettings.defaultType', 'Markdown');
		const rememberId = await component(app, {name: 'notesSettings.rememberLastItems'}, {rootId: panelId});
		expect((await app.getComponent(rememberId, ['checked'])).checked).toBe(false);
		await saveAccount(dialogId);

		const saved = await settings();
		expect({...saved, defaultNoteBookId: String(saved.defaultNoteBookId)}).toMatchObject({defaultNoteBookId: bookB, rememberLastItems: false, defaultType: 'markdown'});

		// row 64 (default): a fresh notes view starts with the default book checked
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
		app = await neuralLink.connectToApp('go');
		let viewId = await openModule(app, 'notes');
		await app.callMethod(viewId, 'initialLoad.then');
		let listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});
		await until(async () => JSON.stringify((await app.callMethod(listId, 'getCheckedIds')).map(String)) === JSON.stringify([bookB]), 'the default book checked');

		// row 48: Add opens the Markdown editor, in the checked default book
		await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();
		const noteDialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'});
		await until(async () => (await app.getComponent(noteDialogId, ['type'])).type === 'markdown', 'the Markdown editor of a new note');
		await component(app, {className: 'GO.form.MarkdownField'}, {rootId: noteDialogId});
		await saveNoteDialog(app, page, name + ' md');
		const md = await until(() => noteByName(page, name + ' md'), 'the new note');
		expect({type: md.type, noteBookId: String(md.noteBookId)}).toEqual({type: 'markdown', noteBookId: bookB});

		// row 64 (remember): the check box on, then the books checked last come back
		({dialogId, panelId} = await openNotesCard());
		const remember = await component(app, {name: 'notesSettings.rememberLastItems'}, {rootId: panelId});
		await page.locator('#' + panelId).getByText('Remember last selected note book', {exact: true}).click();
		await until(async () => (await app.getComponent(remember, ['checked'])).checked === true, 'remember checked');
		await saveAccount(dialogId);
		await until(async () => (await settings()).rememberLastItems === true, 'remember saved');

		// an open notes view keeps the settings it loaded (Main.notesSettings): the next visit remembers
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
		app    = await neuralLink.connectToApp('go');
		viewId = await openModule(app, 'notes');
		await app.callMethod(viewId, 'initialLoad.then');
		listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});
		await page.locator(`#${listId} .neo-list-item`, {hasText: name + ' A'}).locator('.go-check-list-text').click();
		await until(async () => ((await settings()).lastNoteBookIds || []).map(String).join() === bookA, 'book A stored as the last one');

		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
		app    = await neuralLink.connectToApp('go');
		viewId = await openModule(app, 'notes');
		await app.callMethod(viewId, 'initialLoad.then');
		listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});
		await until(async () => JSON.stringify((await app.callMethod(listId, 'getCheckedIds')).map(String)) === JSON.stringify([bookA]), 'the last book checked again')
	} finally {
		const [[, {notUpdated}]] = await jmap(page, [['User/set', {update: {[String(userId)]: {notesSettings: {
			defaultNoteBookId: original?.defaultNoteBookId ?? null,
			rememberLastItems: original?.rememberLastItems ?? false,
			defaultType      : original?.defaultType ?? 'html',
			lastNoteBookIds  : original?.lastNoteBookIds ?? []
		}}}}, 's']]);
		expect(notUpdated ?? null, 'the notes settings restored').toBeNull()
	}
});
