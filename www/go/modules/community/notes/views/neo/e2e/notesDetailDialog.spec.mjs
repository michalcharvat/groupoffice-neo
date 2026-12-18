import {apiSession, cleanUp, component, credentials, expect, jmap, login, openDetail, openModule, records, test, until} from 'go-neo-e2e';

// The note detail and the note dialog through their controls (FEATURES.md rows 32-55): toolbar buttons, the ⋮ menu,
// the window tools, the combo's list, the Yes / No of the questions. JMAP only sets up and checks the end state.

const name = `e2e ui note ${Date.now()}`;

// put back by afterEach: the user's notesSettings when a test checks books (remember last saves them)
let restoreSettings = null;

test.afterEach(async ({page}) => {
	await restoreSettings?.();
	restoreSettings = null;
	await cleanUp(page, 'Note', 'name', name);
	await cleanUp(page, 'NoteBook', 'name', name, {filter: {}})
});

/** two note books made by the test (the user manages them: notes in them may be deleted) */
async function books(page) {
	const [[, {created: {a, b}}]] = await jmap(page, [['NoteBook/set', {create: {a: {name: name + ' book A'}, b: {name: name + ' book'}}}, 's']]);

	return [String(a.id), String(b.id)]
}

/** keeps the user's notesSettings for afterEach */
async function keepSettings(page) {
	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [{notesSettings}]}]] = await jmap(page, [['User/get', {ids: [String(userId)], properties: ['notesSettings']}, 'u']]);

	restoreSettings = () => jmap(page, [['User/set', {update: {[String(userId)]: {notesSettings: {
		lastNoteBookIds  : notesSettings?.lastNoteBookIds ?? [],
		rememberLastItems: notesSettings?.rememberLastItems ?? false,
		defaultNoteBookId: notesSettings?.defaultNoteBookId ?? null,
		defaultType      : notesSettings?.defaultType ?? 'html'
	}}}}, 's']])
}

/** destroys, as the admin, the entities `match` picks, and fails when one stays */
async function adminDestroy(admin, entity, match) {
	const [[, {ids}]] = await admin.call([[entity + '/query', {filter: entity === 'FieldSet' ? {entities: ['Note']} : {}}, 'q']]),
		  [[, {list}]] = await admin.call([[entity + '/get', {ids, properties: ['id', 'name']}, 'g']]),
		  destroy = list.filter(match).map(e => e.id);

	if (destroy.length) {
		const [[, {notDestroyed}]] = await admin.call([[entity + '/set', {destroy}, 'd']]);
		expect(notDestroyed ?? null, entity + ' left behind').toBeNull()
	}
}

/** creates notes by JMAP and returns their ids, in order */
async function createNotes(page, notes) {
	const create = Object.fromEntries(notes.map((note, i) => ['n' + i, note])),
		  [[, {created}]] = await jmap(page, [['Note/set', {create}, 's']]);

	return notes.map((_, i) => String(created['n' + i].id))
}

async function getNote(page, id, properties = ['id', 'name', 'content', 'type', 'noteBookId']) {
	const [[, {list: [note]}]] = await jmap(page, [['Note/get', {ids: [id], properties}, 'g']]);
	return note
}

/** a 1x1 PNG uploaded as a blob, returns its id */
async function uploadImage(page) {
	const {CSRFToken} = await (await page.request.get('/api/jmap.php')).json(),
		  png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
		  response = await page.request.post('/api/upload.php', {
			  headers: {'X-CSRF-Token': CSRFToken, 'Content-Type': 'image/png', 'X-File-Name': "UTF-8''e2e.png"},
			  data   : png
		  });

	expect(response.ok()).toBe(true);
	return (await response.json()).blobId
}

/** clicks Yes (true) or No (false) of the open GO.view.ConfirmDialog */
async function answer(app, page, yes = true) {
	const id = await component(app, {className: 'GO.view.ConfirmDialog'});

	await page.locator('#' + id).getByRole('button', {name: yes ? 'Yes' : 'No', exact: true}).click();
	await until(async () => !(await app.queryComponent({id}, ['id'])).length, 'the question to close')
}

/** the open note dialog, ready (its Save button enabled) */
async function noteDialog(app, page) {
	const id     = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  ref    = reference => component(app, {reference}, {rootId: id}),
		  saveId = await ref('saveButton');

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the note dialog ready');

	return {
		id, ref,
		el    : page.locator('#' + id),
		save  : () => page.locator('#' + saveId).click(),
		isOpen: async () => (await app.queryComponent({id}, ['id'])).length > 0,
		closed: () => until(async () => !(await app.queryComponent({id}, ['id'])).length, 'the note dialog to close'),
		tool  : label => page.locator('#' + id).getByRole('button', {name: label, exact: true}).first()
	}
}

/** opens the ⋮ of the detail toolbar and clicks `text` */
async function moreMenu(app, page, detailId, text) {
	const moreId = await component(app, {reference: 'moreButton'}, {rootId: detailId});

	await until(async () => !(await app.getComponent(moreId, ['disabled'])).disabled, 'the ⋮ enabled');
	await page.locator('#' + moreId).click();
	await page.locator('.go-menu').getByText(text, {exact: true}).click()
}

test('notes detail: sanitised HTML, Markdown, image zoom, ⋮ Print, ⋮ Delete', async ({neuralLink, page}) => {
	await login(page);

	const [bookId] = await books(page),
		  blobId   = await uploadImage(page),
		  [htmlId, mdId] = await createNotes(page, [
			  {name: name + ' html', noteBookId: bookId, type: 'html',
				  content: `<p>plain <b>bold</b><img src="x" onerror="window.e2eXss=1"><script>window.e2eXss=2</script></p><p><img src="api/download.php?blob=${blobId}" alt="e2e image"></p>`},
			  {name: name + ' md', noteBookId: bookId, type: 'markdown', content: '# Heading\n\nsome **strong** text\n\n<img src=x onerror="window.e2eXss=3">'}
		  ]),
		  app = await neuralLink.connectToApp('go');

	// row 32: name and HTML; the server dropped the handlers and the script
	let detailId = await openDetail(app, 'notes/note/' + htmlId);
	const body = page.locator('#' + await component(app, {reference: 'body'}, {rootId: detailId}));

	await expect(body.locator('h3')).toHaveText(name + ' html');
	await expect(body.locator('b')).toHaveText('bold');
	expect(await body.locator('script, [onerror]').count()).toBe(0);
	expect(await page.evaluate(() => window.e2eXss)).toBeUndefined();

	// row 34: a click on the image opens it large
	await body.locator('img[alt="e2e image"]').click();
	const imageWinId = await component(app, {className: 'GO.view.ImageWindow'});
	expect((await app.getComponent(imageWinId, ['src'])).src).toContain('blob=' + blobId);
	await page.locator('#' + imageWinId).getByRole('button', {name: 'Close', exact: true}).click();
	await until(async () => !(await app.queryComponent({id: imageWinId}, ['id'])).length, 'the image window to close');

	// row 37: ⋮ Print prints the note card: a frame with a copy of it (gone again after the print, so watched)
	await page.evaluate(() => {
		window.e2ePrinted = [];
		new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => n.tagName === 'IFRAME' && window.e2ePrinted.push(n.srcdoc || ''))))
			.observe(document.body, {childList: true})
	});
	await moreMenu(app, page, detailId, 'Print');
	await until(async () => (await page.evaluate(() => window.e2ePrinted))
		.some(html => html.includes(name + ' html') && html.includes('bold')), 'the print frame with the note');

	// row 33: Markdown rendered, and its HTML sanitised in the browser
	detailId = await openDetail(app, 'notes/note/' + mdId);
	await expect(body.locator('h3')).toHaveText(name + ' md');
	await expect(body.locator('.go-markdown h1')).toHaveText('Heading');
	await expect(body.locator('.go-markdown strong')).toHaveText('strong');
	expect(await body.locator('[onerror]').count()).toBe(0);
	expect(await page.evaluate(() => window.e2eXss)).toBeUndefined();

	// row 36: ⋮ Delete asks; No keeps the note, Yes deletes it
	await moreMenu(app, page, detailId, 'Delete');
	await answer(app, page, false);
	expect((await getNote(page, mdId))?.id).toBeTruthy();
	await moreMenu(app, page, detailId, 'Delete');
	await answer(app, page, true);
	await until(async () => !(await getNote(page, mdId)), 'the note deleted');
	await until(async () => new URL(page.url()).hash === '#notes', 'the hash back to #notes')
});

test('notes detail: Edit and ⋮ Delete follow the permission level', async ({baseURL, neuralLink, page}) => {
	const admin = await apiSession(baseURL, credentials('admin_'));

	try {
		await login(page);

		const user = credentials(),
			  [[, {ids: [userId]}]] = await admin.call([['User/query', {filter: {text: user.username}}, 'q']]),
			  [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [userId], properties: ['personalGroup']}, 'g']]),
			  // read, write (no delete)
			  [[, {created}]] = await admin.call([['NoteBook/set', {create: {
				  r: {name: name + ' read', acl: {[personalGroup.id]: 10}},
				  w: {name: name + ' write', acl: {[personalGroup.id]: 30}}
			  }}, 's']]),
			  [[, {created: notes}]] = await admin.call([['Note/set', {create: {
				  r: {name: name + ' read', noteBookId: created.r.id, content: '<p>r</p>'},
				  w: {name: name + ' write', noteBookId: created.w.id, content: '<p>w</p>'}
			  }}, 's']]),
			  app = await neuralLink.connectToApp('go');

		for (const [id, canEdit] of [[notes.r.id, false], [notes.w.id, true]]) {
			const detailId = await openDetail(app, 'notes/note/' + id),
				  editId   = await component(app, {reference: 'editButton'}, {rootId: detailId}),
				  moreId   = await component(app, {reference: 'moreButton'}, {rootId: detailId});

			await until(async () => (await app.getComponent(editId, ['disabled'])).disabled === !canEdit, `Edit ${canEdit ? 'enabled' : 'disabled'}`);
			await expect(page.locator('#' + editId)).toHaveClass(canEdit ? /^(?!.*neo-disabled)/ : /neo-disabled/);

			// ⋮ Delete needs delete (50): dimmed for both
			await until(async () => !(await app.getComponent(moreId, ['disabled'])).disabled, 'the ⋮ enabled');
			await page.locator('#' + moreId).click();
			await expect(page.locator('.go-menu .neo-list-item', {hasText: 'Delete'})).toHaveClass(/neo-disabled/);
			await page.keyboard.press('Escape')
		}

		// write: Edit opens the note
		const detailId = await openDetail(app, 'notes/note/' + notes.w.id);
		await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
		const dialog = await noteDialog(app, page);
		expect(String((await app.getComponent(dialog.id, ['entityId'])).entityId)).toBe(String(notes.w.id));
		await dialog.tool('Close').click();
		await dialog.closed()
	} finally {
		try {
			await adminDestroy(admin, 'NoteBook', b => b.name.startsWith(name))
		} finally {
			await admin.dispose()
		}
	}
});

test('notes detail: Files button, link browser, custom fields card; phone back button', async ({baseURL, neuralLink, page}) => {
	test.setTimeout(90_000);
	const admin = await apiSession(baseURL, credentials('admin_')),
		  setName = name + ' fields';

	try {
		// a Note field set with a text field (made by the admin), before the login so the client knows it
		const [[, {created: {s: fieldSet}}]] = await admin.call([['FieldSet/set', {create: {s: {entity: 'Note', name: setName, isTab: true}}}, 's']]),
			  dbName = 'e2e' + Date.now();

		await admin.call([['Field/set', {create: {f: {fieldSetId: fieldSet.id, name: 'E2E colour', databaseName: dbName, type: 'Text'}}}, 'f']]);

		await login(page);

		const [bookId] = await books(page),
			  [noteId, otherId] = await createNotes(page, [
				  {name: name + ' detail', noteBookId: bookId, content: '<p>d</p>', customFields: {[dbName]: 'teal'}},
				  {name: name + ' linked', noteBookId: bookId, content: ''}
			  ]);

		await jmap(page, [['Link/set', {create: {l: {fromEntity: 'Note', fromId: noteId, toEntity: 'Note', toId: otherId}}}, 'l']]);

		const app      = await neuralLink.connectToApp('go'),
			  detailId = await openDetail(app, 'notes/note/' + noteId);

		// row 40: the custom fields card shows the set and the value
		const cfId = await component(app, {reference: 'customFields'}, {rootId: detailId});
		await expect(page.locator('#' + cfId)).toContainText(setName, {timeout: 20000});
		await expect(page.locator('#' + cfId)).toContainText('teal');

		// row 52: the set (isTab) is a tab of the dialog; its field saves with the note (Save button)
		await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
		const dialog = await noteDialog(app, page);
		await dialog.el.locator('.neo-tab-header-button', {hasText: setName}).click();
		const cfInput = dialog.el.locator(`input[name="customFields.${dbName}"]`);
		await expect(cfInput).toBeVisible();
		await expect(cfInput).toHaveValue('teal');
		await cfInput.fill('olive');
		await dialog.save();
		await dialog.closed();
		expect((await getNote(page, noteId, ['customFields'])).customFields[dbName]).toBe('olive');
		await expect(page.locator('#' + cfId)).toContainText('olive');

		// row 42: the toolbar's link browser lists the linked note
		await page.locator('#' + await component(app, {reference: 'linkBrowseButton'}, {rootId: detailId})).click();
		const browserId = await component(app, {className: 'GO.links.LinkBrowser'});
		await expect(page.locator('#' + browserId)).toContainText(name + ' linked');
		await page.locator('#' + browserId).getByRole('button', {name: 'Close', exact: true}).first().click();
		await until(async () => !(await app.queryComponent({id: browserId}, ['id'])).length, 'the link browser to close');

		// row 39: the toolbar's Files button opens the note's folder in a file browser window
		const filesButtonId = await component(app, {reference: 'filesButton'}, {rootId: detailId});
		await until(async () => !(await app.getComponent(filesButtonId, ['disabled', 'hidden'])).disabled, 'the Files button enabled');
		await page.locator('#' + filesButtonId).click();
		const winId  = await component(app, {className: 'GO.legacy.files.view.FileBrowserWindow'}),
			  mainId = await component(app, {className: 'GO.legacy.files.view.Main'}, {rootId: winId});
		await until(async () => (await getNote(page, noteId, ['filesFolderId'])).filesFolderId, 'the note folder made');
		const {filesFolderId} = await getNote(page, noteId, ['filesFolderId']);
		await until(async () => (await app.getComponent(mainId, ['folderId'])).folderId === String(filesFolderId), 'the note folder shown');
		await page.locator('#' + winId).getByRole('button', {name: 'Close', exact: true}).first().click();
		await until(async () => !(await app.queryComponent({id: winId}, ['id'])).length, 'the file browser to close');

		// row 44: on a phone the detail's back button shows the list again
		await page.setViewportSize({width: 390, height: 844});
		const viewId = await openModule(app, 'notes/note/' + noteId),
			  back   = page.locator(`#${detailId} .go-for-small-device`).first(),
			  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

		await expect(back).toBeVisible();
		await back.click();
		await expect(page.locator('#' + gridId)).toBeVisible();
		await expect(page.locator('#' + detailId)).toBeHidden()
	} finally {
		try {
			await adminDestroy(admin, 'FieldSet', s => s.name === setName)
		} finally {
			await admin.dispose()
		}
	}
});

test('note dialog: required name, creatable books by name, move to another book, Save button', async ({baseURL, neuralLink, page}) => {
	const admin = await apiSession(baseURL, credentials('admin_'));

	try {
		await login(page);
		await keepSettings(page);

		// a book the user may only add notes to (create, 20): offered for a new note, not as a move target (write on both)
		const [[, {ids: [userId]}]] = await admin.call([['User/query', {filter: {text: credentials().username}}, 'q']]),
			  [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [userId], properties: ['personalGroup']}, 'g']]);
		await admin.call([['NoteBook/set', {create: {c: {name: name + ' create only', acl: {[personalGroup.id]: 20}}}}, 's']]);

		const [bookA, bookB] = await books(page),
			  [noteId] = await createNotes(page, [{name: name + ' move', noteBookId: bookA, content: '<p>m</p>'}]),
			  [, [, {list: creatable}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 20}}, 'q'],
				  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name']}, 'g']]),
			  app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'notes');

		await app.callMethod(viewId, 'initialLoad.then');
		const listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});
		await app.callMethod(listId, 'store.load');
		await page.locator(`#${listId} .go-check-list-text`).getByText(name + ' book', {exact: true}).click();

		// row 45: Add starts in the checked book, shown by name; the list holds the creatable books
		await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();
		let dialog = await noteDialog(app, page);
		const comboId = await component(app, {className: 'GO.community.notes.form.NoteBookCombo'}, {rootId: dialog.id}),
			  combo   = page.locator('#' + comboId);

		await until(async () => String((await app.getComponent(comboId, ['value'])).value?.id) === bookB, 'the checked book preset');
		await expect(combo.locator('input')).toHaveValue(name + ' book');

		await page.locator(`#${comboId}-trigger-picker`).click();
		const picker = page.locator(`#${comboId}__picker`);
		await expect(picker.getByRole('option', {name: name + ' book', exact: true})).toBeVisible();
		const shown = await picker.getByRole('option').allInnerTexts();
		expect(shown.map(s => s.trim()).sort()).toEqual(creatable.map(b => b.name).sort());
		expect(shown.map(s => s.trim())).toContain(name + ' create only');
		await page.keyboard.press('Escape');

		// an empty name: Save keeps the dialog open with the field marked, and nothing reaches the (new, empty) book
		await dialog.save();
		const nameId = await component(app, {name: 'name'}, {rootId: dialog.id});
		await until(async () => (await app.getComponent(nameId, ['isValid'])).isValid === false || (await app.getComponent(nameId, ['error'])).error, 'the name marked');
		await page.waitForTimeout(2000);
		expect(await dialog.isOpen()).toBe(true);
		expect((await jmap(page, [['Note/query', {filter: {noteBookId: [bookB]}}, 'q']]))[0][1].ids).toEqual([]);
		await dialog.tool('Close').click();
		await dialog.closed();

		// row 46: an existing note moves to the other book by the picker, Save
		await openDetail(app, 'notes/note/' + noteId);
		const detailId = await component(app, {reference: 'detail'}, {rootId: viewId});
		await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
		dialog = await noteDialog(app, page);
		const moveComboId = await component(app, {className: 'GO.community.notes.form.NoteBookCombo'}, {rootId: dialog.id});
		await page.locator(`#${moveComboId}-trigger-picker`).click();
		const movePicker = page.locator(`#${moveComboId}__picker`);
		await expect(movePicker.getByRole('option', {name: name + ' book', exact: true})).toBeVisible();
		expect(await movePicker.getByRole('option', {name: name + ' create only', exact: true}).count()).toBe(0);
		await movePicker.getByRole('option', {name: name + ' book', exact: true}).click();
		await until(async () => String((await app.getComponent(moveComboId, ['value'])).value?.id) === bookB, 'book B picked');
		await dialog.save();
		await dialog.closed();
		expect(String((await getNote(page, noteId)).noteBookId)).toBe(bookB)
	} finally {
		try {
			await adminDestroy(admin, 'NoteBook', b => b.name.startsWith(name))
		} finally {
			await admin.dispose()
		}
	}
});

test('note dialog: HTML / Markdown switch of a new note, an existing note keeps its type', async ({neuralLink, page}) => {
	await login(page);

	const [bookId] = await books(page),
		  [mdId] = await createNotes(page, [{name: name + ' md', noteBookId: bookId, type: 'markdown', content: 'old **md**'}]),
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialog = await noteDialog(app, page),
		  typeId = await dialog.ref('typeButton');

	// row 49: an empty editor switches without a question
	await expect(page.locator('#' + typeId)).toBeVisible();
	const startType = (await app.getComponent(dialog.id, ['type'])).type;
	await page.locator('#' + typeId).click();
	await until(async () => (await app.getComponent(dialog.id, ['type'])).type !== startType, 'the editor switched');

	if ((await app.getComponent(dialog.id, ['type'])).type !== 'markdown') {
		await page.locator('#' + typeId).click();
		await until(async () => (await app.getComponent(dialog.id, ['type'])).type === 'markdown', 'the Markdown editor')
	}

	await component(app, {className: 'GO.form.MarkdownField'}, {rootId: dialog.id});

	// with text: the switch asks, No keeps the text
	const textarea = dialog.el.locator('textarea').first();
	await textarea.fill('# typed');
	await page.locator('#' + typeId).click();
	await answer(app, page, false);
	expect((await app.getComponent(dialog.id, ['type'])).type).toBe('markdown');
	await expect(textarea).toHaveValue('# typed');

	// Yes switches to HTML and clears it, back to Markdown for the save
	await page.locator('#' + typeId).click();
	await answer(app, page, true);
	await until(async () => (await app.getComponent(dialog.id, ['type'])).type === 'html', 'the HTML editor');
	await expect(dialog.el.locator('[contenteditable=true]').first()).toHaveText('');
	await expect(dialog.el.locator('textarea')).toHaveCount(0);
	await page.locator('#' + typeId).click();
	await until(async () => (await app.getComponent(dialog.id, ['type'])).type === 'markdown', 'Markdown again');
	await dialog.el.locator('textarea').first().fill('## saved md');
	await dialog.el.locator('input[name=name]').fill(name + ' new md');
	await dialog.save();
	await dialog.closed();

	const [[, {ids: [newId]}]] = await jmap(page, [['Note/query', {filter: {text: name + ' new md'}}, 'q']]),
		  saved = await getNote(page, newId);
	expect(saved.type).toBe('markdown');
	expect(saved.content).toBe('## saved md');

	// row 50: an existing Markdown note opens in the Markdown editor without the switch, and stays Markdown
	const detailId = await openDetail(app, 'notes/note/' + mdId);
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
	const edit = await noteDialog(app, page);
	await expect(page.locator('#' + await edit.ref('typeButton'))).toBeHidden();
	await expect(edit.el.locator('textarea').first()).toHaveValue('old **md**');
	await edit.el.locator('textarea').first().fill('new **md**');
	await edit.save();
	await edit.closed();
	expect(await getNote(page, mdId, ['type', 'content'])).toMatchObject({type: 'markdown', content: 'new **md**'})
});

test('note dialog: a pasted image is uploaded as a blob, links of a new note, maximise, discard question', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const [bookId] = await books(page),
		  [targetId, editId] = await createNotes(page, [
			  {name: name + ' link target', noteBookId: bookId, content: ''},
			  {name: name + ' discard', noteBookId: bookId, content: '<p>keep</p>'}
		  ]),
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialog = await noteDialog(app, page);

	if ((await app.getComponent(dialog.id, ['type'])).type !== 'html') {
		await page.locator('#' + await dialog.ref('typeButton')).click();
		await until(async () => (await app.getComponent(dialog.id, ['type'])).type === 'html', 'the HTML editor')
	}

	// row 54: maximise and restore by the header tool
	const box = await dialog.el.boundingBox();
	await dialog.tool('Maximize').click();
	await until(async () => (await app.getComponent(dialog.id, ['maximized'])).maximized, 'maximised');
	await until(async () => (await dialog.el.boundingBox()).width > box.width, 'wider when maximised');
	// the same tool restores (its aria-label stays "Maximize", the tooltip changes)
	await dialog.tool('Maximize').click();
	await until(async () => !(await app.getComponent(dialog.id, ['maximized'])).maximized, 'restored');

	// row 51: an image pasted into the editor goes up as a blob, the note keeps its blob URL
	const editor = dialog.el.locator('[contenteditable=true]').first();
	await editor.click();
	await editor.evaluate(el => {
		const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0)),
			  data  = new DataTransfer();

		data.items.add(new File([bytes], 'pasted.png', {type: 'image/png'}));
		el.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}))
	});
	await until(async () => /blob=/.test(await editor.innerHTML()), 'the pasted image with its blob URL');

	// and one dropped on it (its own path: the caret goes to the drop point)
	await editor.evaluate(el => {
		const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0)),
			  data  = new DataTransfer(),
			  box   = el.getBoundingClientRect();

		data.items.add(new File([bytes], 'dropped.png', {type: 'image/png'}));
		el.dispatchEvent(new DragEvent('drop', {dataTransfer: data, bubbles: true, cancelable: true, clientX: box.x + 20, clientY: box.y + 20}))
	});
	await until(async () => ((await editor.innerHTML()).match(/blob=/g) || []).length === 2, 'the dropped image with its blob URL');

	// row 53: a link added before the first save is created with the note
	const linkButtonId = await dialog.ref('createLinkButton');
	await page.locator(`#${linkButtonId} .neo-button`).first().click();
	const fieldId = await component(app, {className: 'GO.links.CreateLinkField'}, {rootId: dialog.id}),
		  field   = page.locator(`#${fieldId} input`);
	await field.pressSequentially(name + ' link target');
	// the menu of matches opens by ArrowDown or the ▾ (GO.form.Chips)
	await field.press('ArrowDown');
	await page.locator('.go-menu .neo-list-item', {hasText: name + ' link target'}).first().click();
	await until(async () => (await app.getComponent(linkButtonId, ['links'])).links?.length === 1, 'one pending link');
	// the open link field takes the button bar: back to Save
	await page.locator('#' + await component(app, {reference: 'backButton'}, {rootId: linkButtonId})).click();

	await dialog.el.locator('input[name=name]').fill(name + ' pasted');
	await dialog.save();
	await dialog.closed();

	const [[, {ids: [newId]}]] = await jmap(page, [['Note/query', {filter: {text: name + ' pasted'}}, 'q']]),
		  saved = await getNote(page, newId);
	expect(saved.content.match(/<img[^>]+blob=[0-9a-f]+/g)).toHaveLength(2);

	const [[, {ids: linkIds}]] = await jmap(page, [['Link/query', {filter: {entity: 'Note', entityId: newId}}, 'q']]),
		  [[, {list: links}]] = await jmap(page, [['Link/get', {ids: linkIds}, 'g']]);
	expect(links.some(l => l.toEntity === 'Note' && String(l.toId) === targetId)).toBe(true);

	// row 55: closing with a change asks; No keeps the dialog, Yes discards
	const detailId = await openDetail(app, 'notes/note/' + editId);
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
	let edit = await noteDialog(app, page);
	await edit.el.locator('input[name=name]').fill(name + ' changed');
	await edit.tool('Close').click();
	await answer(app, page, false);
	expect(await edit.isOpen()).toBe(true);
	await edit.tool('Close').click();
	await answer(app, page, true);
	await edit.closed();
	expect((await getNote(page, editId)).name).toBe(name + ' discard');

	// the lock alone is a change too
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
	edit = await noteDialog(app, page);
	await page.locator('#' + await edit.ref('encryptButton')).click();
	await edit.tool('Close').click();
	await answer(app, page, true);
	await edit.closed();
	expect((await getNote(page, editId)).content).toBe('<p>keep</p>')
});
