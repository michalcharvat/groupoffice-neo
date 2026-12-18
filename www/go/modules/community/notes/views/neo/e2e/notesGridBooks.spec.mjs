import {apiSession, cleanUp, component, credentials, expect, jmap, login, openModule, records, saveDialog, searchToolbar, stopPush, test, until} from 'go-neo-e2e';

/**
 * Answers the open confirm dialog with a click on its Yes button.
 */
async function clickYes(page, app) {
	const dialogId = await component(app, {className: 'GO.view.ConfirmDialog'});

	await page.locator('#' + await component(app, {reference: 'default-button'}, {rootId: dialogId})).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the confirm dialog to close')
}

/**
 * Types the name into the open note book dialog and clicks Save; waits until it closes.
 */
async function saveBookDialog(page, app, name) {
	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteBookDialog'}),
		  nameId   = await component(app, {name: 'name'}, {rootId: dialogId}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the book dialog ready');
	await page.locator(`#${nameId} input`).fill(name);
	await page.locator('#' + saveId).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the book dialog to close after save')
}

// The note books (west) and the notes grid (center) of the notes module, driven like a user: clicks on the buttons,
// the row menus, the check boxes, the search fields and the rows, never the view's methods. FEATURES.md rows 8-31.
const prefix = `e2e nb ${Date.now()}`;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', prefix);
	await cleanUp(page, 'NoteBook', 'name', prefix);
	await cleanUp(page, 'EntityFilter', 'name', prefix, {filter: {entity: 'Note'}})
});

/**
 * Opens the notes module (logged in) and waits for its first load. Ids of the view's parts.
 * @param {Object} page
 * @param {Object} neuralLink
 * @returns {Promise<Object>} app, viewId, gridId, listId, titleId
 */
async function openNotes(page, neuralLink) {
	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');

	return {
		app, viewId,
		gridId : await component(app, {reference: 'grid'}, {rootId: viewId}),
		listId : await component(app, {reference: 'noteBookList'}, {rootId: viewId}),
		titleId: await component(app, {reference: 'tableTitle'}, {rootId: viewId})
	}
}

/**
 * The rows of the note book list: name, checked
 * @param {Object} page
 * @param {String} listId
 */
function bookRow(page, listId, name) {
	return page.locator(`#${listId} .neo-list-item`).filter({has: page.locator('.go-check-list-text', {hasText: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$')})})
}

/**
 * Opens a book's ⋮ menu and returns the menu item `text` (a locator).
 */
async function bookMenuItem(page, listId, name, text) {
	const row = bookRow(page, listId, name);

	await row.hover();
	await row.locator('.go-row-menu').click();

	const item = page.locator('.neo-menu-list:visible .neo-list-item', {hasText: text});
	await expect(item).toBeVisible();

	return item
}

/**
 * Waits until `fn()` equals `expected` (JSON); the error names the last value.
 */
async function untilEqual(fn, expected, message) {
	let last;

	try {
		await until(async () => JSON.stringify(last = await fn()) === JSON.stringify(expected), message)
	} catch (e) {
		throw new Error(`${e.message}: ${JSON.stringify(last)}`)
	}
}

/** ids of the checked books */
async function checkedBooks(app, listId) {
	return (await app.callMethod(listId, 'getCheckedIds')).map(String).sort()
}

/** NoteBook/get of what the user can read, sorted by name like the list */
async function readableBooks(page) {
	const [, [, {list}]] = await jmap(page, [
		['NoteBook/query', {filter: {permissionLevel: 10}, sort: [{property: 'name', isAscending: true}]}, 'q'],
		['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name', 'permissionLevel']}, 'g']
	]);

	return list
}

/** a note book of the test user with notes (JMAP), by name; returns its id and the note ids */
async function makeBook(page, name, noteNames = []) {
	const [[, {created}]] = await jmap(page, [['NoteBook/set', {create: {b: {name}}}, 's']]),
		  bookId = created.b.id;

	if (!noteNames.length) {
		return {bookId, noteIds: []}
	}

	const [[, notes]] = await jmap(page, [['Note/set', {create: Object.fromEntries(noteNames.map((n, i) => ['n' + i, {name: n, noteBookId: bookId, content: '<p>' + n + '</p>'}]))}, 's']]);

	expect(notes.notCreated ?? null).toBeNull();

	return {bookId, noteIds: noteNames.map((n, i) => String(notes.created['n' + i].id))}
}

/** checks only `names` in the list, by their check boxes */
async function checkOnly(page, app, listId, names) {
	const all = await records(app, listId),
		  ids = all.filter(b => names.includes(b.name)).map(b => String(b.id)).sort();

	for (const book of all) {
		const want = names.includes(book.name),
			  has  = (await checkedBooks(app, listId)).includes(String(book.id));

		if (want !== has) {
			await bookRow(page, listId, book.name).locator('.go-check').click();
		}
	}

	await until(async () => JSON.stringify(await checkedBooks(app, listId)) === JSON.stringify(ids), 'checked ' + names.join(', '))
}

/** the grid's records after its store loaded */
async function gridRecords(app, gridId) {
	await until(async () => !(await app.getComponent(gridId, ['store.isLoading']))['store.isLoading'], 'the grid to load');
	return records(app, gridId)
}

test('note books: the readable books by name, search, add, edit and delete through the west panel', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const {app, viewId, listId} = await openNotes(page, neuralLink),
		  name = prefix + ' book';

	// row 8: the books the user can read, sorted by name
	const readable = await readableBooks(page);
	await until(async () => JSON.stringify((await records(app, listId)).map(b => b.name)) === JSON.stringify(readable.map(b => b.name)),
		'the readable books by name');
	for (const book of readable) {
		await expect(bookRow(page, listId, book.name)).toBeVisible()
	}

	// row 14: + → the note book dialog
	const addId = await component(app, {reference: 'addNoteBookButton'}, {rootId: viewId});
	await page.locator('#' + addId).click();
	await saveBookDialog(page, app, name);
	// the list reloads on the push of the change
	await expect(bookRow(page, listId, name)).toBeVisible({timeout: 20000});

	// row 13: the search of the west toolbar
	await searchToolbar(page, app, addId, name);
	await untilEqual(async () => (await records(app, listId)).map(b => b.name), [name], 'only the new book listed');

	// row 15: ⋮ Edit opens the book in the dialog
	await (await bookMenuItem(page, listId, name, 'Edit')).click();
	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteBookDialog'}),
		  nameId   = await component(app, {name: 'name'}, {rootId: dialogId});
	await until(async () => (await app.getComponent(nameId, ['value'])).value === name, 'the book name in the dialog');
	await saveBookDialog(page, app, name + ' edited');
	await expect(bookRow(page, listId, name + ' edited')).toBeVisible({timeout: 20000});

	// row 16: ⋮ Delete asks, then deletes
	const [{id}] = (await records(app, listId)).filter(b => b.name === name + ' edited');
	await (await bookMenuItem(page, listId, name + ' edited', 'Delete')).click();
	await clickYes(page, app);
	await until(async () => !(await records(app, listId)).some(b => b.name.startsWith(name)), 'the book to leave the list');
	const [[, {notFound}]] = await jmap(page, [['NoteBook/get', {ids: [id], properties: ['id']}, 'g']]);
	expect(notFound.map(String)).toEqual([String(id)]);

	// the empty search shows every book again
	await searchToolbar(page, app, addId, '');
	await until(async () => (await records(app, listId)).length === readable.length, 'all books again')
});

// rows 15, 16, 66: Edit and Delete need manage on the book, Delete also the module right mayChangeNoteBooks
test('note books: the row menu disables Edit and Delete without manage, Delete without mayChangeNoteBooks', async ({baseURL, neuralLink, page}) => {
	const admin = await apiSession(baseURL, credentials('admin_')),
		  [[, {ids: [moduleId]}]] = await admin.call([['Module/query', {filter: {name: 'notes', package: 'community'}}, 'q']]),
		  [[, {list: [module]}]]  = await admin.call([['Module/get', {ids: [moduleId], properties: ['id', 'permissions']}, 'g']]),
		  item = async (listId, name, text) => {
			  const locator = await bookMenuItem(page, listId, name, text),
					disabled = (await locator.getAttribute('class')).includes('neo-disabled');

			  await page.keyboard.press('Escape');
			  return disabled
		  };

	try {
		await login(page);

		const {app, listId} = await openNotes(page, neuralLink),
			  books   = await readableBooks(page),
			  managed = books.find(b => b.permissionLevel >= 50),
			  other   = books.find(b => b.permissionLevel < 50);

		test.skip(!managed || !other, 'the test user needs a book with and one without manage');

		expect(await item(listId, other.name, 'Edit')).toBe(true);
		expect(await item(listId, other.name, 'Delete')).toBe(true);
		expect(await item(listId, managed.name, 'Edit')).toBe(false);
		expect(await item(listId, managed.name, 'Delete')).toBe(false);

		// without the module right (every group): the session's capabilities say so after a reload
		await admin.call([['Module/set', {update: {[moduleId]: Object.fromEntries(Object.entries(module.permissions)
			.map(([groupId, p]) => ['permissions/' + groupId, {rights: {...p.rights, mayChangeNoteBooks: false}}]))}}, 's']]);
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
		const again = await openNotes(page, neuralLink);

		expect(await item(again.listId, managed.name, 'Edit')).toBe(false);
		expect(await item(again.listId, managed.name, 'Delete')).toBe(true)
	} finally {
		const [[, restored]] = await admin.call([['Module/set', {update: {[moduleId]: Object.fromEntries(Object.entries(module.permissions)
			.map(([groupId, p]) => ['permissions/' + groupId, {rights: p.rights}]))}}, 's']]);
		expect(restored.notUpdated ?? null, 'the module rights restored').toBeNull();
		await admin.dispose()
	}
});

// rows 9-12, 22: start books (default or the remembered ones), lastNoteBookIds, the checked books filter the grid and
// title it, select all
test('note books: start books, remembered checks, filter, title and select all', async ({neuralLink, page}) => {
	await login(page);

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [userId], properties: ['notesSettings']}, 'g']]),
		  original = user.notesSettings,
		  a = await makeBook(page, prefix + ' A', [prefix + ' a1', prefix + ' a2']),
		  b = await makeBook(page, prefix + ' B', [prefix + ' b1']),
		  settings = values => jmap(page, [['User/set', {update: {[userId]: {notesSettings: values}}}, 's']]);

	try {
		// row 9: rememberLastItems starts with the last checked books
		await settings({rememberLastItems: true, lastNoteBookIds: [b.bookId]});
		let {app, gridId, listId, titleId} = await openNotes(page, neuralLink);

		expect(await checkedBooks(app, listId)).toEqual([String(b.bookId)]);

		// row 11, 22: the checked book filters the grid, the title names it and counts the notes
		await untilEqual(async () => (await gridRecords(app, gridId)).map(n => n.name), [prefix + ' b1'], 'the notes of B');
		await untilEqual(() => app.getComponent(titleId, ['title', 'subtitle']), {title: prefix + ' B', subtitle: '1 note'}, 'the title of B with 1 note');

		// row 10: checking A too is remembered
		await checkOnly(page, app, listId, [prefix + ' A', prefix + ' B']);
		await until(async () => {
			const [[, {list: [u]}]] = await jmap(page, [['User/get', {ids: [userId], properties: ['notesSettings']}, 'g']]);
			return JSON.stringify(u.notesSettings.lastNoteBookIds.map(String).sort()) === JSON.stringify([a.bookId, b.bookId].map(String).sort())
		}, 'lastNoteBookIds of A and B');
		await until(async () => (await gridRecords(app, gridId)).length === 3, 'the notes of A and B');
		await untilEqual(() => app.getComponent(titleId, ['title', 'subtitle']), {title: `${prefix} B, ${prefix} A`, subtitle: '3 notes'}, 'the title of B and A (in check order) with 3 notes');

		// row 12: the select all box checks every book, again unchecks them all: all notes
		const selectAllId = await component(app, {reference: 'selectAllNoteBooks'});
		await page.locator('#' + selectAllId).click();
		await until(async () => (await checkedBooks(app, listId)).length === (await records(app, listId)).length, 'every book checked');
		await page.locator('#' + selectAllId).click();
		await until(async () => !(await checkedBooks(app, listId)).length, 'no book checked');
		await until(async () => (await app.getComponent(titleId, ['title'])).title === 'All notes', 'the title All notes');

		// row 9: without rememberLastItems the default book starts checked
		await settings({rememberLastItems: false, defaultNoteBookId: a.bookId});
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
		({app, listId} = await openNotes(page, neuralLink));
		expect(await checkedBooks(app, listId)).toEqual([String(a.bookId)])
	} finally {
		const [[, restored]] = await settings({rememberLastItems: original.rememberLastItems, lastNoteBookIds: original.lastNoteBookIds, defaultNoteBookId: original.defaultNoteBookId});
		expect(restored.notUpdated ?? null, 'the notes settings restored').toBeNull()
	}
});

// rows 19, 21, 23-27: columns and sort, search (also name:value), row → detail and route, double click, the Delete
// key, add in the checked book and the new note shown
test('notes grid: columns, search, open, double click, Delete key, add', async ({neuralLink, page}) => {
	await login(page);

	const {bookId} = await makeBook(page, prefix + ' grid', [prefix + ' g3', prefix + ' g1', prefix + ' g4', prefix + ' g2']),
		  second   = await makeBook(page, prefix + ' grid2'),
		  {app, viewId, gridId, listId} = await openNotes(page, neuralLink),
		  mainId   = await component(app, {className: 'GO.view.MainView'}),
		  newId    = await component(app, {reference: 'newButton'}, {rootId: viewId}),
		  detailId = await component(app, {reference: 'detail'}, {rootId: viewId}),
		  names    = async () => (await gridRecords(app, gridId)).map(n => n.name),
		  byName   = async name => (await gridRecords(app, gridId)).find(n => n.name === name),
		  row      = async name => page.locator(`#${gridId} [role=row][data-row-id="${(await gridRecords(app, gridId)).findIndex(n => n.name === name)}"]`);

	await checkOnly(page, app, listId, [prefix + ' grid']);

	// row 19: sorted by name, the header's arrow shows which way (the user's saved state may have turned it)
	const nameHeader = page.locator(`#${gridId} .neo-grid-header-button`, {hasText: 'Name'}),
		  ascending  = [prefix + ' g1', prefix + ' g2', prefix + ' g3', prefix + ' g4'];
	await expect(nameHeader).toHaveClass(/neo-sort-(asc|desc)/);
	// the saved sort may still be on its way: arrow and rows read together
	await until(async () => {
		const desc  = (await nameHeader.getAttribute('class')).includes('neo-sort-desc'),
			  order = await names();

		return JSON.stringify(order) === JSON.stringify(desc ? [...ascending].reverse() : ascending)
	}, 'the notes sorted by name as the header arrow shows');

	// row 19: the header menu lists the columns to show or hide (hidden by default: ID, created, creator, modifier; the
	// user's state may show them) and the custom fields; Name always shows
	const menuItems = page.locator('.neo-menu-list:visible .neo-list-item'),
		  openMenu  = async () => {
			  // a menu still open (or closing) first goes
			  await menuItems.first().isVisible() && await page.keyboard.press('Escape');
			  await expect(menuItems).toHaveCount(0);
			  await page.locator(`#${gridId} .neo-grid-header-button`, {hasText: 'Name'}).click({button: 'right'});
			  await expect(menuItems.first()).toBeVisible()
		  };
	await openMenu();
	const items = await menuItems.allInnerTexts();
	for (const text of ['ID', 'Created at', 'Modified at', 'Created by', 'Modified by']) {
		expect(items.some(i => i.includes(text)), text + ' in the column menu').toBe(true)
	}
	expect(items.some(i => /\bName\b/.test(i.replace('check_box', ''))), 'Name is not hideable').toBe(false);

	// a column per custom field of notes
	const [[, {ids: setIds}]] = await jmap(page, [['FieldSet/query', {filter: {entities: ['Note']}}, 'q']]);
	for (const fieldSetId of setIds) {
		const [, [, {list: fields}]] = await jmap(page, [['Field/query', {filter: {fieldSetId}}, 'q'],
			['Field/get', {'#ids': {resultOf: 'q', name: 'Field/query', path: '/ids'}, properties: ['name']}, 'g']]);

		for (const field of fields) {
			expect(items.some(i => i.includes(field.name)), field.name + ' in the column menu').toBe(true)
		}
	}

	// the menu shows and hides the creator column, which has the user's name; left as the user had it (state)
	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [me]}]] = await jmap(page, [['Principal/get', {ids: [userId], properties: ['name']}, 'g']]),
		  creatorHeader = page.locator(`#${gridId} .neo-grid-header-button`, {hasText: 'Created by'}),
		  wasShown = items.some(i => i.includes('Created by') && !i.includes('check_box_outline_blank')),
		  toggle   = async shown => {
			  await openMenu();
			  await menuItems.filter({hasText: 'Created by'}).click();
			  await expect(creatorHeader).toHaveCount(shown ? 1 : 0)
		  };

	try {
		wasShown || await toggle(true);
		await expect((await row(prefix + ' g1')).locator('[data-field=createdBy]')).toHaveText(me.name);
		await toggle(false);
		await toggle(true)
	} finally {
		if (!wasShown && await creatorHeader.count()) {
			await toggle(false);
			// the state is saved 500 ms after the change
			await page.waitForTimeout(1000)
		}
	}

	// row 21: the toolbar search, also name:value
	await searchToolbar(page, app, newId, prefix + ' g2');
	await untilEqual(async () => await names(), [prefix + ' g2'], 'only g2 found');
	await searchToolbar(page, app, newId, `name:"${prefix} g3"`);
	await untilEqual(async () => await names(), [prefix + ' g3'], 'only g3 by name:value');
	await searchToolbar(page, app, newId, '');
	await until(async () => (await names()).length === 4, 'all four again');
	// the back chevron closes the search field, which covers the toolbar's buttons
	const {parentId: toolbarId} = await app.getComponent(newId, ['parentId']);
	await page.locator(`#${toolbarId} .go-toolbar-overlay button`).first().click();
	await expect(page.locator(`#${toolbarId} .go-toolbar-overlay`)).toBeHidden();

	// row 25: a click on the row shows the note in the detail and routes to it
	const g1 = await byName(prefix + ' g1');
	await (await row(prefix + ' g1')).click();
	await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(g1.id), 'g1 in the detail');
	await until(async () => (await app.getComponent(mainId, ['activeHash'])).activeHash === 'notes/note/' + g1.id, 'the route of g1');

	// row 26: a double click edits it
	await (await row(prefix + ' g1')).dblclick();
	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  nameId   = await component(app, {name: 'name'}, {rootId: dialogId});
	await until(async () => (await app.getComponent(nameId, ['value'])).value === prefix + ' g1', 'g1 in the dialog');
	await page.locator(`#${dialogId} button`).getByText('Close', {exact: true}).or(page.locator(`#${dialogId} .neo-header-toolbar button`).last()).first().click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close');

	// row 27: the Delete key deletes the selected note after asking, also more selected ones
	const g2 = await byName(prefix + ' g2'),
		  g3 = await byName(prefix + ' g3'),
		  g4 = await byName(prefix + ' g4');
	await (await row(prefix + ' g3')).click();
	await page.keyboard.press('Delete');
	await clickYes(page, app);
	await until(async () => !(await names()).includes(prefix + ' g3'), 'g3 to leave the grid');
	await (await row(prefix + ' g2')).click();
	await (await row(prefix + ' g4')).click({modifiers: ['ControlOrMeta']});
	await page.keyboard.press('Delete');
	await clickYes(page, app);
	await untilEqual(async () => await names(), [prefix + ' g1'], 'only g1 left');
	const [[, {notFound}]] = await jmap(page, [['Note/get', {ids: [g2.id, g3.id, g4.id], properties: ['id']}, 'g']]);
	expect(notFound.map(String).sort()).toEqual([g2.id, g3.id, g4.id].map(String).sort());

	// rows 23, 24: Add starts in the checked book (not the first one the user may add to), the saved note is selected and shown
	await checkOnly(page, app, listId, [prefix + ' grid2']);
	await page.locator('#' + newId).click();
	const noteDialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  comboId      = await component(app, {className: 'GO.community.notes.form.NoteBookCombo'}, {rootId: noteDialogId});
	await until(async () => String((await app.getComponent(comboId, ['value'])).value?.id) === String(second.bookId), 'the checked book in the dialog');
	expect(String(second.bookId)).not.toBe(String(bookId));
	await saveDialog(app, 'GO.community.notes.view.NoteDialog', {name: prefix + ' new', content: '<p>new</p>'});
	await until(async () => (await app.getComponent(detailId, ['record'])).record?.name === prefix + ' new', 'the new note in the detail');
	await until(async () => (await app.callMethod(gridId, 'getSelectedRecords'))?.map?.(r => r.name).join() === prefix + ' new', 'the new note selected')
});

// row 17: notes dragged onto a book move there; a selected note takes the selection with it
test('notes grid: dragging notes onto a book moves them', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const from = await makeBook(page, prefix + ' from', [prefix + ' d1', prefix + ' d2', prefix + ' d3']),
		  to   = await makeBook(page, prefix + ' to'),
		  {app, gridId, listId} = await openNotes(page, neuralLink),
		  stored = async () => Object.fromEntries((await jmap(page, [['Note/get', {ids: from.noteIds, properties: ['name', 'noteBookId']}, 'g']]))[0][1].list
			  .map(n => [n.name.replace(prefix + ' ', ''), String(n.noteBookId)])),
		  rowOf = async name => page.locator(`#${gridId} [role=row][data-row-id="${(await gridRecords(app, gridId)).findIndex(n => n.name === name)}"]`),
		  drag  = async (source, target) => {
			  const a = await source.boundingBox(), b = await target.boundingBox();

			  await page.mouse.move(a.x + 30, a.y + a.height / 2);
			  await page.mouse.down();
			  for (let step = 1; step <= 15; step++) {
				  await page.mouse.move(a.x + 30 + (b.x + 40 - a.x - 30) * step / 15, a.y + a.height / 2 + (b.y + b.height / 2 - a.y - a.height / 2) * step / 15);
				  await page.waitForTimeout(30)
			  }
			  await page.mouse.up()
		  };

	await checkOnly(page, app, listId, [prefix + ' from']);
	await until(async () => (await gridRecords(app, gridId)).length === 3, 'the three notes');

	// one unselected note: only it moves
	await drag(await rowOf(prefix + ' d1'), bookRow(page, listId, prefix + ' to'));
	await untilEqual(async () => await stored(), {d1: String(to.bookId), d2: String(from.bookId), d3: String(from.bookId)}, 'd1 moved');

	// two selected: dragging one moves both
	await until(async () => (await gridRecords(app, gridId)).length === 2, 'd1 left the grid');
	await (await rowOf(prefix + ' d2')).click();
	await (await rowOf(prefix + ' d3')).click({modifiers: ['ControlOrMeta']});
	await drag(await rowOf(prefix + ' d3'), bookRow(page, listId, prefix + ' to'));
	await untilEqual(stored, {d1: String(to.bookId), d2: String(to.bookId), d3: String(to.bookId)}, 'd2 and d3 moved')
});

// row 18: a checked saved filter narrows the grid, ANDed with the checked book and the search
test('notes grid: a saved filter, ANDed with the book and the search', async ({neuralLink, page}) => {
	await login(page);

	// a matching note in another book and a "two" note the filter drops: book, filter and search each count
	await makeBook(page, prefix + ' sf', [prefix + ' keep one', prefix + ' keep two', prefix + ' drop two']);
	await makeBook(page, prefix + ' sf other', [prefix + ' keep other two']);
	await jmap(page, [['EntityFilter/set', {create: {f: {entity: 'Note', type: 'fixed', name: prefix + ' filter',
		filter: {operator: 'AND', conditions: [{name: [`%${prefix} keep%`]}]}}}}, 's']]);

	const {app, viewId, gridId, listId} = await openNotes(page, neuralLink),
		  filterListId = await component(app, {reference: 'list'}, {rootId: await component(app, {reference: 'filterPanel'}, {rootId: viewId})}),
		  names = async () => (await gridRecords(app, gridId)).map(n => n.name).sort();

	await checkOnly(page, app, listId, [prefix + ' sf']);
	await until(async () => (await names()).length === 3, 'the three notes of the book');

	await bookRow(page, filterListId, prefix + ' filter').locator('.go-check').click();
	await untilEqual(async () => await names(), [prefix + ' keep one', prefix + ' keep two'], 'the filter keeps two');

	await searchToolbar(page, app, await component(app, {reference: 'newButton'}, {rootId: viewId}), 'two');
	await untilEqual(async () => await names(), [prefix + ' keep two'], 'filter and search keep one');

	// unchecked: the book and the search only
	await bookRow(page, filterListId, prefix + ' filter').locator('.go-check').click();
	await untilEqual(async () => await names(), [prefix + ' drop two', prefix + ' keep two'], 'the book and the search alone');
	await searchToolbar(page, app, await component(app, {reference: 'newButton'}, {rootId: viewId}), '');
	await until(async () => (await names()).length === 3, 'the book alone')
});

// rows 20, 22: 40 notes a page, more load when the grid is scrolled to the end; the title counts all
test('notes grid: more notes load on scroll', async ({neuralLink, page}) => {
	await login(page);

	await makeBook(page, prefix + ' many', Array.from({length: 45}, (_, i) => `${prefix} n${String(i).padStart(2, '0')}`));

	const {app, gridId, listId, titleId} = await openNotes(page, neuralLink);

	await checkOnly(page, app, listId, [prefix + ' many']);
	await until(async () => (await gridRecords(app, gridId)).length === 40, 'the first page of 40');
	await until(async () => (await app.getComponent(titleId, ['subtitle'])).subtitle === '45 notes', 'the title counts 45');

	// the mouse wheel over the rows (a row of the body: [role=row] 0 is the header) to the end, as a user scrolls
	await page.locator(`#${gridId} [role=row][data-row-id="3"]`).hover();
	await until(async () => {
		await page.mouse.wheel(0, 3000);
		return (await gridRecords(app, gridId)).length === 45
	}, 'all 45 after scrolling')
});

// row 29: the multi select toolbar's batch edit sets a custom field of the selected notes
test('notes grid: batch edit of the selected notes', async ({baseURL, browser, neuralLink, page}) => {
	test.setTimeout(90_000);
	const admin = await apiSession(baseURL, credentials('admin_')),
		  dbName = 'e2eBatch' + Date.now(),
		  [[, sets], [, fields]] = await admin.call([
			  ['FieldSet/set', {create: {s: {name: prefix + ' set', entity: 'Note', acl: {2: 30}}}}, 's'],
			  ['Field/set', {create: {f: {fieldSetId: '#s', name: prefix + ' text', databaseName: dbName, type: 'Text'}}}, 'f']
		  ]);

	try {
		expect([sets.notCreated ?? null, fields.notCreated ?? null]).toEqual([null, null]);

		// custom field sets load once per page: after they exist
		await login(page);

		const {noteIds} = await makeBook(page, prefix + ' batch', [prefix + ' b1', prefix + ' b2', prefix + ' b3']),
			  {app, viewId, gridId, listId} = await openNotes(page, neuralLink),
			  rowOf = async name => page.locator(`#${gridId} [role=row][data-row-id="${(await gridRecords(app, gridId)).findIndex(n => n.name === name)}"]`);

		// the new field has its column (header menu)
		await page.locator(`#${gridId} .neo-grid-header-button`, {hasText: 'Name'}).click({button: 'right'});
		await expect(page.locator('.neo-menu-list:visible .neo-list-item', {hasText: prefix + ' text'})).toBeVisible();
		await page.keyboard.press('Escape');

		await checkOnly(page, app, listId, [prefix + ' batch']);
		await until(async () => (await gridRecords(app, gridId)).length === 3, 'the three notes');

		await (await rowOf(prefix + ' b1')).click();
		await (await rowOf(prefix + ' b2')).click({modifiers: ['ControlOrMeta']});

		const buttonId = await component(app, {className: 'GO.grid.BatchEditButton'}, {rootId: viewId});
		await until(async () => !(await app.getComponent(buttonId, ['hidden'])).hidden, 'the batch edit button');
		await page.locator('#' + buttonId).click();

		const dialogId = await component(app, {className: 'GO.form.BatchEditDialog'}),
			  row      = page.locator(`#${dialogId} .go-batch-edit-row`, {hasText: prefix + ' text'});

		await row.locator('.go-batch-edit-check').click();
		await row.locator('input:not([type=checkbox])').fill('batched');
		// the grid shows the new values by its own reload after the save (Main's BatchEditButton save listener), not a push
		await stopPush(browser, page);
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();

		await untilEqual(async () => {
			const [[, {list}]] = await jmap(page, [['Note/get', {ids: noteIds, properties: ['name', 'customFields']}, 'g']]);
			return list.map(n => [n.name.replace(prefix + ' ', ''), n.customFields?.[dbName] || null]).sort()
		}, [['b1', 'batched'], ['b2', 'batched'], ['b3', null]], 'b1 and b2 batched, b3 untouched');
		await untilEqual(async () => (await records(app, gridId)).filter(n => n.customFields?.[dbName] === 'batched').map(n => n.name.replace(prefix + ' ', '')).sort(),
			['b1', 'b2'], 'the grid records with the batched values')
	} finally {
		const created = sets.created?.s?.id;
		if (created) {
			const [[, destroyed]] = await admin.call([['FieldSet/set', {destroy: [created]}, 's']]);
			expect(destroyed.notDestroyed ?? null, 'the field set removed').toBeNull()
		}
		await admin.dispose()
	}
});

// rows 30, 31: ⋮ Export JSON downloads what the grid shows; ⋮ Import of that file adds the notes again
test('notes grid: export and import from the ⋮ menu', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	await makeBook(page, prefix + ' io', [prefix + ' x1', prefix + ' x2']);

	const {app, viewId, gridId, listId} = await openNotes(page, neuralLink),
		  more = page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: viewId})),
		  menu = page.locator('.neo-menu-list:visible .neo-list-item');

	await checkOnly(page, app, listId, [prefix + ' io']);
	await until(async () => (await gridRecords(app, gridId)).length === 2, 'the two notes');

	// row 31: Export → JSON, the query the grid shows
	await more.click();
	await menu.filter({hasText: 'Export'}).click();
	const downloading = page.waitForEvent('download', {timeout: 60000});
	await menu.filter({hasText: 'JSON'}).click();
	const download = await downloading,
		  exported = JSON.parse(await (await download.createReadStream()).toArray().then(chunks => Buffer.concat(chunks).toString('utf8')));

	expect(exported.map(n => n.name).sort()).toEqual([prefix + ' x1', prefix + ' x2']);

	// row 30: Import of the file (JSON; CSV and XLSX go through the same dialog) adds them as new notes
	await more.click();
	await menu.filter({hasText: 'Import'}).click();
	const dialogId = await component(app, {className: 'GO.import.ImportFileDialog'}),
		  choosing = page.waitForEvent('filechooser');
	await page.locator('#' + await component(app, {reference: 'upload'}, {rootId: dialogId})).click();
	await (await choosing).setFiles({name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported))});

	// imported in the background (core/System/import in a CLI process)
	await until(async () => (await jmap(page, [['Note/query', {filter: {name: [prefix + ' x%']}}, 'q']]))[0][1].ids.length === 4, 'the imported notes on the server', 60000);

	// no push for them: PushDispatcher rechecks an entity only when its APCu counter changes, and the CLI process has its
	// own APCu (server side, GO 26 alike). The user shows them again: the book unchecked and checked
	await checkOnly(page, app, listId, []);
	await checkOnly(page, app, listId, [prefix + ' io']);
	await until(async () => (await gridRecords(app, gridId)).length === 4, 'the imported notes in the grid');
	expect((await gridRecords(app, gridId)).map(n => n.name).sort())
		.toEqual([prefix + ' x1', prefix + ' x1', prefix + ' x2', prefix + ' x2'])
});

// GO.grid.GridPanel header menu (GO 6.8 column header menu): a right click on a sortable header starts with "Sort
// ascending" / "Sort descending", which sort the rows and turn the header's arrow; a click on the header turns the
// sort; the ⋮ of the last header (GO.grid.HeaderButton) toggles the column chooser. The user's sort is put back.
test('notes grid: the header menu and a header click sort, the ⋮ of the last header toggles the column chooser', async ({neuralLink, page}) => {
	await login(page);

	await makeBook(page, prefix + ' sort', [prefix + ' s2', prefix + ' s1', prefix + ' s3']);

	const {app, gridId, listId} = await openNotes(page, neuralLink),
		  nameHeader = page.locator(`#${gridId} .neo-grid-header-button`, {hasText: 'Name'}),
		  menuItems  = page.locator('.neo-menu-list:visible .neo-list-item'),
		  ascending  = [prefix + ' s1', prefix + ' s2', prefix + ' s3'],
		  sortBy     = async text => {
			  await nameHeader.click({button: 'right'});
			  await expect(menuItems.first()).toBeVisible();
			  expect((await menuItems.allInnerTexts()).slice(0, 2).map(i => i.replace(/arrow_(up|down)ward/, '').trim()),
				  'the sort items come first').toEqual(['Sort ascending', 'Sort descending']);
			  await menuItems.filter({hasText: text}).click();
			  await expect(menuItems, 'a pick closes the menu').toHaveCount(0)
		  },
		  sorted   = async desc => {
			  await expect(nameHeader).toHaveClass(desc ? /neo-sort-desc/ : /neo-sort-asc/);
			  await untilEqual(async () => (await gridRecords(app, gridId)).map(n => n.name), desc ? [...ascending].reverse() : ascending,
				  'the rows sorted ' + (desc ? 'descending' : 'ascending'))
		  };

	await checkOnly(page, app, listId, [prefix + ' sort']);
	await expect(nameHeader).toHaveClass(/neo-sort-(asc|desc)/);

	const wasDesc = (await nameHeader.getAttribute('class')).includes('neo-sort-desc');

	try {
		await sortBy('Sort descending');
		await sorted(true);
		await sortBy('Sort ascending');
		await sorted(false);

		// a click on the header itself turns the sort (GO.grid.HeaderButton)
		await nameHeader.click();
		await sorted(true);
		await nameHeader.click();
		await sorted(false);

		// the ⋮ of the last header opens the column chooser, a second click closes it, the sort stays
		const trigger = page.locator(`#${gridId} .neo-grid-header-button:visible .go-grid-header-trigger:visible`).last();
		await trigger.click();
		await expect(menuItems.first()).toBeVisible();
		expect((await menuItems.allInnerTexts()).some(i => i.includes('Created by')), 'the columns listed').toBe(true);
		expect((await menuItems.allInnerTexts()).some(i => i.includes('Sort ascending')), 'no sort items in the chooser').toBe(false);
		await trigger.click();
		await expect(menuItems, 'the second click closes it').toHaveCount(0);
		await sorted(false)
	} finally {
		// the sort is saved in the user's grid state: put the user's direction back and let the delayed save run
		await sortBy(wasDesc ? 'Sort descending' : 'Sort ascending');
		await until(async () => !(await app.getComponent(gridId, ['saveStateTimer'])).saveStateTimer, 'the restored sort saved')
	}
});
