import {cleanUp, clickRow, component, confirm, expect, jmap, login, openDetail, openModule, records, saveDialog, searchToolbar, test, until} from 'go-neo-e2e';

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

	// Add needs a checked book (GO 26)
	if (!(await app.callMethod(await component(app, {reference: 'noteBookList'}, {rootId: viewId}), 'getCheckedIds')).length) {
		const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 20}, limit: 1}, 'q']]);
		await app.callMethod(await component(app, {reference: 'noteBookList'}, {rootId: viewId}), 'setCheckedIds', [[String(bookId)]])
	}

	// create through the New button and the dialog
	const newId = await component(app, {reference: 'newButton'}, {rootId: viewId});
	await page.locator('#' + newId).click();

	// the note book picker starts at a book the user may add notes to, shown by its name
	const dialogId    = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  bookComboId = await component(app, {className: 'GO.community.notes.form.NoteBookCombo'}, {rootId: dialogId}),
		  [, [, {list: books}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 20}}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name']}, 'g']]);

	await until(async () => {
		const {value} = await app.getComponent(bookComboId, ['value']);
		return value && books.some(b => String(b.id) === String(value.id) && b.name === value.name)
	}, 'a writable note book, by its name, in the dialog');

	await saveDialog(app, 'GO.community.notes.view.NoteDialog', {name, content: '<p>made by e2e</p>'}, page);

	// the grid pages: search for it with the toolbar's search
	await searchToolbar(page, app, newId, name);

	const note = await until(async () => (await records(app, gridId)).find(r => r.name === name), 'the new note in the grid');

	// the detail shows it
	const detailId = await openDetail(app, 'notes/note/' + note.id);

	expect((await app.getComponent(detailId, ['record'])).record.name).toBe(name);

	// edit through the detail's edit button
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
	await saveDialog(app, 'GO.community.notes.view.NoteDialog', {name: name + ' edited'}, page);
	await until(async () => (await app.getComponent(detailId, ['record'])).record?.name === name + ' edited', 'the edited name in the detail');

	// delete like the detail's More > Delete, confirm
	await app.callMethod(detailId, 'onDelete');
	await confirm(app);
	await until(async () => !(await records(app, gridId)).some(r => r.id === note.id), 'the note to leave the grid');
	// the detail empties and the hash goes back to the module root, not the deleted record's route
	await until(async () => new URL(page.url()).hash === '#notes', 'the hash back to #notes');
	expect((await app.getComponent(detailId, ['record'])).record).toBeFalsy();
});

// NEO_SCREENSHOTS=<folder> also saves the selected rows before the delete in the light and the dark theme.
test('notes: delete two selected notes from the multi select toolbar', async ({neuralLink, page}) => {
	await login(page);

	// setCheckedIds() below saves the checked books when the user has "remember last items": put them back after
	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [{notesSettings}]}]] = await jmap(page, [['User/get', {ids: [String(userId)], properties: ['notesSettings']}, 'u']]);

	try {

		// made before the app loads notes: a Note/set by JMAP after that leaves the app's Note state behind until a push
		// comes, and the app's delete is refused (ifInState, as GO 26)
		const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 50}, limit: 1}, 'q']]),
			  [[, {created}]] = await jmap(page, [['Note/set', {create: {
				  a: {name: name + ' bulk A', noteBookId: bookId, content: ''},
				  b: {name: name + ' bulk B', noteBookId: bookId, content: ''}
			  }}, 's']]),
			  ids = [created.a.id, created.b.id].map(String);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'notes'),
			  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

		await app.callMethod(viewId, 'initialLoad.then');
		// the notes' book checked
		await app.callMethod(await component(app, {reference: 'noteBookList'}, {rootId: viewId}), 'setCheckedIds', [[String(bookId)]]);

		await searchToolbar(page, app, await component(app, {reference: 'newButton'}, {rootId: viewId}), name + ' bulk');
		// the search applied: only these two (the book's other notes were there before it)
		await until(async () => {
			const shown = await records(app, gridId);
			return shown.length === 2 && shown.every(r => ids.includes(String(r.id)))
		}, 'both notes alone in the grid');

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

		// the delete button of the multi select toolbar, which covers the grid's toolbar while rows are selected; Yes
		await page.locator('#' + await component(app, {reference: 'deleteSelectedButton'}, {rootId: viewId})).click();
		const confirmId = await component(app, {className: 'GO.view.ConfirmDialog'});
		// several records: their count, not a name (destroyEntities.mjs confirmDelete())
		await expect(page.locator('#' + confirmId)).toContainText('Confirm delete');
		await expect(page.locator('#' + confirmId)).toContainText('Are you sure you want to delete the 2 items?');
		await page.locator('#' + await component(app, {reference: 'default-button'}, {rootId: confirmId})).click();
		await until(async () => !(await records(app, gridId)).some(r => ids.includes(String(r.id))), 'both notes to leave the grid');

		const [[, {notFound}]] = await jmap(page, [['Note/get', {ids, properties: ['id']}, 'g']]);
		expect(notFound.map(String).sort()).toEqual([...ids].sort())
	} finally {
		notesSettings?.rememberLastItems && await jmap(page, [['User/set', {update: {[String(userId)]: {notesSettings: {lastNoteBookIds: notesSettings.lastNoteBookIds || []}}}}, 's']])
	}
});

// GO 26 (RUNTIME-DIFF N2): no book checked queries noteBookId [] and disables Add; a checked book enables it again.
test('notes: no note book checked filters by no book and disables Add', async ({neuralLink, page}) => {
	await login(page);

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [{notesSettings}]}], , [, {list: books}]] = await jmap(page, [
			  ['User/get', {ids: [String(userId)], properties: ['notesSettings']}, 'u'],
			  ['NoteBook/query', {filter: {permissionLevel: 20}}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id']}, 'g']
		  ]);

	test.skip(!books.length, 'the test user needs a note book to add notes to');

	const app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'notes'),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  listId   = await component(app, {reference: 'noteBookList'}, {rootId: viewId}),
		  buttonId = await component(app, {reference: 'newButton'}, {rootId: viewId}),
		  gridState = () => app.getComponent(gridId, ['store.jmapFilter', 'store.isLoading']),
		  bookId   = String(books[0].id);

	await app.callMethod(viewId, 'initialLoad.then');

	const checked = await app.callMethod(listId, 'getCheckedIds'),
		  loaded  = async ids => {
			  const {'store.jmapFilter': {noteBookId}, 'store.isLoading': loading} = await gridState();
			  return !loading && JSON.stringify((noteBookId || []).map(String)) === JSON.stringify(ids)
		  };

	try {
		// from a checked book, so the uncheck really changes the filter
		await app.callMethod(listId, 'setCheckedIds', [[bookId]]);
		await until(() => loaded([bookId]), 'the grid filtered by the checked book');
		await until(async () => (await app.getComponent(buttonId, ['disabled'])).disabled === false, 'Add enabled with a book checked');

		await app.callMethod(listId, 'setCheckedIds', [[]]);
		await until(() => loaded([]), 'the grid filtered by no note book (noteBookId [])');
		expect((await app.getComponent(buttonId, ['disabled'])).disabled).toBe(true);
	} finally {
		await app.callMethod(listId, 'setCheckedIds', [checked]);
		// "remember last" saved the checks of this test: put the stored list back
		notesSettings?.rememberLastItems && await jmap(page, [['User/set', {update: {[String(userId)]: {notesSettings: {lastNoteBookIds: notesSettings.lastNoteBookIds || []}}}}, 's']])
	}
});

// GO.form.Dialog addSharePanel() default 'manage': without manage the levels are text and the check boxes disabled.
// NEO_SCREENSHOTS=<folder> saves the read-only Permissions tab in the light and the dark theme.
test('notes: the permissions of a note book are read-only without manage', async ({neuralLink, page}) => {
	await login(page);

	const [, [, {list}]] = await jmap(page, [
			  ['NoteBook/query', {}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name', 'permissionLevel']}, 'g']
		  ]),
		  readOnlyBook = list.find(b => b.permissionLevel < 50),
		  managedBook  = list.find(b => b.permissionLevel >= 50);

	test.skip(!readOnlyBook || !managedBook, 'the test user needs a note book with and one without manage');

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	const listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});

	for (const [book, readOnly] of [[readOnlyBook, true], [managedBook, false]]) {
		if (readOnly) {
			// ⋮ Edit is disabled without manage (notesGridBooks.spec.mjs): the dialog only opens from code here, for
			// GO.form.Dialog's read-only share panel
			await app.callMethod(viewId, 'openNoteBookDialog', [book]);
		} else {
			const row = page.locator(`#${listId} .neo-list-item`).filter({has: page.locator('.go-check-list-text', {hasText: book.name})}).first();

			await row.hover();
			await row.locator('.go-row-menu').click();
			await page.locator('.neo-menu-list:visible .neo-list-item', {hasText: 'Edit'}).click()
		}

		const dialogId = await component(app, {className: 'GO.community.notes.view.NoteBookDialog'}),
			  panelId  = await component(app, {reference: 'sharePanel'}, {rootId: dialogId});

		// the Permissions tab, for the screenshots
		await app.setProperties(await component(app, {reference: 'cards'}, {rootId: dialogId}), {activeIndex: 1});
		// the policy is applied after the ACL loaded; the rows render with it
		// the panel starts read-only and may list groups before the book loaded: wait for this book's ACL
		const gridId = await component(app, {reference: 'grid'}, {rootId: panelId});

		// "All" as the test user may share a book with users only (GO 26 starts with "Groups")
		await app.setProperties(panelId, {principalType: 'both'});

		await until(async () => {
			const p = await app.getComponent(panelId, ['entity.id']),
				  g = await app.getComponent(gridId, ['store.isLoading', 'store.count']);

			return String(p['entity.id']) === String(book.id) && !g['store.isLoading'] && g['store.count'] > 0
		}, 'the groups of ' + book.name);
		await until(async () => (await app.getComponent(panelId, ['readOnly'])).readOnly === readOnly, `readOnly ${readOnly} for ${book.name}`);

		const panel = page.locator('#' + panelId);

		// the level column: text only when read-only, with the drop-down arrow of the cell editor when editable
		await until(async () => await panel.locator('.go-check-column').count() > 0, 'the check boxes');
		await until(async () => await panel.locator('.go-sharepanel-trigger').count() > 0 === !readOnly, 'the level cells');
		expect(await panel.locator('.go-check-column.go-disabled').count() > 0).toBe(readOnly);

		if (readOnly && process.env.NEO_SCREENSHOTS) {
			await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/notebook-acl-readonly-light.png`});
			await page.evaluate(() => document.body.classList.add('dark'));
			await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/notebook-acl-readonly-dark.png`});
			await page.evaluate(() => document.body.classList.remove('dark'))
		}

		await app.callMethod(dialogId, 'close');
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close')
	}
});

// RUNTIME-DIFF N3: a click on a book's name selects only that book as GOUI's RowSelect; its box and Ctrl/Cmd toggle
test('notes: a click on a book name selects only that book, its box adds it', async ({neuralLink, page}) => {
	const prefix = `e2e book ${Date.now()}`;

	await login(page);

	// the clicks below save the checked books when the user has "remember last items": put them back after
	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [{notesSettings}]}]] = await jmap(page, [['User/get', {ids: [userId], properties: ['notesSettings']}, 'u']]);

	try {
		const [[, {created}]] = await jmap(page, [['NoteBook/set', {create: {a: {name: prefix + ' A'}, b: {name: prefix + ' B'}}}, 's']]),
			  [a, b] = [created.a.id, created.b.id].map(String),
			  app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'notes'),
			  listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId}),
			  gridId = await component(app, {reference: 'grid'}, {rootId: viewId}),
			  row    = suffix => page.locator(`#${listId} .neo-list-item`, {hasText: `${prefix} ${suffix}`}),
			  checked = async () => (await app.callMethod(listId, 'getCheckedIds')).map(String).sort(),
			  filter  = async () => ((await app.getComponent(gridId, ['store.jmapFilter']))['store.jmapFilter'].noteBookId || []).map(String).sort();

		await app.callMethod(viewId, 'initialLoad.then');
		await until(async () => (await row('B').count()) === 1, 'both new books in the list');

		// the boxes add both books to what is checked
		await row('A').locator('.go-check').click();
		await row('B').locator('.go-check').click();
		await until(async () => (await checked()).includes(a) && (await checked()).includes(b), 'both books checked by their boxes');

		// the name: only that book, the notes of that book alone
		await row('A').locator('.go-check-list-text').click();
		await until(async () => JSON.stringify(await checked()) === JSON.stringify([a]), 'only book A checked');
		await until(async () => JSON.stringify(await filter()) === JSON.stringify([a]), 'the grid filtered on book A');

		// Ctrl/Cmd + name adds, the box removes
		await row('B').locator('.go-check-list-text').click({modifiers: ['ControlOrMeta']});
		await until(async () => JSON.stringify(await checked()) === JSON.stringify([a, b].sort()), 'Ctrl/Cmd adds book B');
		await row('A').locator('.go-check').click();
		await until(async () => JSON.stringify(await checked()) === JSON.stringify([b]), 'the box removes book A');
	} finally {
		await cleanUp(page, 'NoteBook', 'name', prefix, {filter: {}});
		await jmap(page, [['User/set', {update: {[userId]: {notesSettings: {lastNoteBookIds: notesSettings?.lastNoteBookIds ?? []}}}}, 's']])
	}
});

// FEATURES "Differences found": Add follows the checked book's create right (6.8), Enter edits the selected note (6.8)
test('notes: Add needs a checked creatable book; Enter edits the selected note', async ({neuralLink, page}) => {
	await login(page);

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [{notesSettings}]}], [, {list: books}]] = await jmap(page, [
			  ['User/get', {ids: [String(userId)], properties: ['notesSettings']}, 'u'],
			  ['NoteBook/get', {properties: ['id', 'permissionLevel']}, 'g']
		  ]),
		  // Enter edits with write permission, like double click
		  writable = books.find(b => b.permissionLevel >= 30),
		  // the owner always has manage: a read-only book needs another user's book shared read
		  readOnly = books.find(b => b.permissionLevel < 20);

	test.skip(!writable, 'the test user needs a note book to write in');

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId}),
		  addId  = await component(app, {reference: 'newButton'}, {rootId: viewId}),
		  addDisabled = async () => (await app.getComponent(addId, ['disabled'])).disabled;

	await app.callMethod(viewId, 'initialLoad.then');

	const checked = await app.callMethod(listId, 'getCheckedIds');

	try {
		// a checked book the user may only read: Add stays disabled (GO 26 enables it and presets that book)
		if (readOnly) {
			await app.callMethod(listId, 'setCheckedIds', [[String(readOnly.id)]]);
			await until(async () => JSON.stringify(await app.callMethod(listId, 'getCheckedIds')) === JSON.stringify([String(readOnly.id)]), 'the read-only book checked');
			await until(async () => await addDisabled() === true, 'Add disabled for a read-only book');
		} else {
			test.info().annotations.push({type: 'note', description: 'no read-only note book: the disabled Add was not checked'});
		}

		await app.callMethod(listId, 'setCheckedIds', [[String(writable.id)]]);
		await until(async () => await addDisabled() === false, 'Add enabled for a writable book');

		const [[, {created}]] = await jmap(page, [['Note/set', {create: {a: {name, noteBookId: writable.id, content: ''}}}, 's']]),
			  id = String(created.a.id);

		await app.callMethod(viewId, 'onSearch', [name]);
		await until(async () => (await records(app, gridId)).some(r => String(r.id) === id), 'the note in the grid');

		// select the row, then Enter opens the note dialog with it
		await clickRow(page, app, gridId, id);
		await page.keyboard.press('Enter');

		const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'});

		expect(String((await app.getComponent(dialogId, ['noteId'])).noteId)).toBe(id);
		await app.callMethod(dialogId, 'close');
	} finally {
		await app.callMethod(listId, 'setCheckedIds', [checked]);
		// "remember last" saved the checks of this test: put the stored list back
		notesSettings?.rememberLastItems && await jmap(page, [['User/set', {update: {[String(userId)]: {notesSettings: {lastNoteBookIds: notesSettings.lastNoteBookIds || []}}}}, 's']])
	}
});

// FEATURES 73, 78: the editor has the focus after a type switch (GOUI), Ctrl+Enter in it saves (6.8 ctrlenter)
test('notes: a type switch focuses the new editor; Ctrl+Enter in the HTML editor saves', async ({neuralLink, page}) => {
	await login(page);

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [{notesSettings}]}], [, {list: books}]] = await jmap(page, [
			  ['User/get', {ids: [String(userId)], properties: ['notesSettings']}, 'u'],
			  ['NoteBook/get', {properties: ['id', 'permissionLevel']}, 'g']
		  ]),
		  // create permission is enough for a new note
		  writable = books.find(b => b.permissionLevel >= 20);

	test.skip(!writable, 'the test user needs a note book to add notes to');

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	const checked = await app.callMethod(listId, 'getCheckedIds');

	try {
		await app.callMethod(listId, 'setCheckedIds', [[String(writable.id)]]);
		const addId = await component(app, {reference: 'newButton'}, {rootId: viewId});
		await until(async () => (await app.getComponent(addId, ['disabled'])).disabled === false, 'Add enabled');
		await page.locator('#' + addId).click();

		const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
			  formId   = await component(app, {reference: 'form'}, {rootId: dialogId}),
			  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
			  typeId   = await component(app, {reference: 'typeButton'}, {rootId: dialogId}),
			  content  = async () => {
				  const id = await component(app, {reference: 'content'}, {rootId: dialogId}),
						{className} = await app.getComponent(id, ['className']);
				  return {id, markdown: className === 'GO.form.MarkdownField'}
			  },
			  // the focus is in the content field's own editor: its textarea (Markdown) or its contenteditable (HTML)
			  focusIn  = ({id, markdown}) => page.evaluate(([id, markdown]) => {
				  const el = document.activeElement;
				  return !!el?.closest('#' + id) && (markdown ? el.tagName === 'TEXTAREA' : el.id === id + '__editor')
			  }, [id, markdown]),
			  // the type button swaps the editor, which then has the focus
			  switchType = async (confirmed = false) => {
				  const before = await content();

				  await page.locator('#' + typeId).click();
				  confirmed && await confirm(app);

				  const after = await until(async () => {
					  const c = await content();
					  return c.id !== before.id && c
				  }, 'the other editor');

				  expect(after.markdown).toBe(!before.markdown);
				  await until(() => focusIn(after), `the focus in the ${after.markdown ? 'Markdown' : 'HTML'} editor after the switch`);
				  return after
			  };

		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');

		// an empty new note switches without asking; the click takes the focus off the editor
		await switchType();
		let field = await switchType();

		// with content the switch asks first
		await page.keyboard.type('cleared by the switch');
		await switchType(true);
		field = await switchType();

		// the user's default type may be Markdown: end in the HTML editor
		field.markdown && (field = await switchType());

		await app.callMethod(formId, 'setValues', [{name}]);
		await page.locator('#' + field.id + '__editor').click();
		await page.keyboard.type('saved by Ctrl+Enter');
		await page.keyboard.press('Control+Enter');

		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after Ctrl+Enter');

		const [, [, {list: [note]}]] = await jmap(page, [['Note/query', {filter: {text: name}}, 'q'],
			['Note/get', {'#ids': {resultOf: 'q', name: 'Note/query', path: '/ids'}, properties: ['name', 'content']}, 'g']]);

		expect(note?.content).toContain('saved by Ctrl+Enter');
		expect(note?.content).not.toContain('cleared by the switch');
	} finally {
		await app.callMethod(listId, 'setCheckedIds', [checked]);
		// "remember last" saved the checks of this test: put the stored list back
		notesSettings?.rememberLastItems && await jmap(page, [['User/set', {update: {[String(userId)]: {notesSettings: {lastNoteBookIds: notesSettings.lastNoteBookIds || []}}}}, 's']])
	}
});

test('notes: a note deleted elsewhere empties its detail and leaves its route', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');

	// a book the user may delete notes in (Acl::LEVEL_DELETE)
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 40}, limit: 1}, 'q']]),
		  [[, {created: {a: {id}}}]] = await jmap(page, [['Note/set', {create: {a: {name, noteBookId: bookId, content: ''}}}, 's']]),
		  detailId = await openDetail(app, 'notes/note/' + id);

	await until(async () => (await app.getComponent(detailId, ['record'])).record?.name === name, 'the note in the detail');

	// destroyed outside this client: only the push (stateChange) tells the detail
	const [[, {destroyed}]] = await jmap(page, [['Note/set', {destroy: [id]}, 'd']]);
	expect(destroyed.map(String)).toContain(String(id));

	// GOUI DetailPanel: the hash goes back to the module root and the detail empties (no "Not found"); a grid selection
	// (grid reload without the row) and a record loaded by id (push reload) both end here
	const notFoundId = await component(app, {reference: 'notFound'}, {rootId: detailId});

	await until(async () => new URL(page.url()).hash === '#notes', 'the hash back to #notes');
	await until(async () => {
		const {record, requestedId} = await app.getComponent(detailId, ['record', 'requestedId']);
		return !record && !requestedId && (await app.getComponent(notFoundId, ['hidden'])).hidden === true
	}, 'the detail empty, without "Not found"');
});
