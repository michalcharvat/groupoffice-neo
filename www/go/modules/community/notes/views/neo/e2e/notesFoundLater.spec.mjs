import {apiSession, cleanUp, clickRow, component, credentials, expect, jmap, login, openModule, records, test, until} from 'go-neo-e2e';

// FEATURES.md rows that had no test after the first passes: 17 and 26 (a book the user only reads), 19 and 75 (default
// columns), 71 (6.8 route `#note/<id>`), 74 (emoji button), 76 (batch edit without Note custom fields), 77 (phone delete).

const name = `e2e later ${Date.now()}`;

// checking books stores them in notesSettings.lastNoteBookIds ("remember last"): put the list back after each test;
// gridState: the 'notes-noteGrid' state a test cleared (undefined: untouched), put back after it
let lastNoteBookIds, gridState;

test.beforeEach(async ({baseURL}) => {
	const user = await apiSession(baseURL, credentials());

	try {
		const [[, {list: [{notesSettings}]}]] = await user.call([['User/get', {ids: [user.userId], properties: ['notesSettings']}, 'u']]);
		lastNoteBookIds = notesSettings?.lastNoteBookIds || [];
		gridState = undefined
	} finally {
		await user.dispose()
	}
});

test.afterEach(async ({baseURL, page}) => {
	const steps  = [
			  () => cleanUp(page, 'Note', 'name', name),
			  () => cleanUp(page, 'NoteBook', 'name', name, {filter: {}}),
			  async () => {
				  const user = await apiSession(baseURL, credentials());

				  try {
					  const [[, set]] = await user.call([['User/set', {update: {[user.userId]: {notesSettings: {lastNoteBookIds}}}}, 's']]);
					  expect(set.notUpdated ?? null, 'lastNoteBookIds restored').toBeNull();

					  if (gridState !== undefined) {
						  // after the grid's own delayed save (State.mjs SERVER_DELAY 2 s): the saved value back, also none
						  await new Promise(resolve => setTimeout(resolve, 2500));
						  await user.call([['core/Webclient/saveState', {state: {'notes-noteGrid': gridState}}, 's']]);
						  const [[, {state}]] = await user.call([['core/Webclient/getState', {}, 's']]);
						  expect(state['notes-noteGrid'] ?? null, 'the grid state restored').toBe(gridState)
					  }
				  } finally {
					  await user.dispose()
				  }
			  }
		  ],
		  errors = [];

	// each step runs, also after another failed
	for (const step of steps) {
		await step().catch(e => errors.push(e))
	}
	if (errors.length) {
		throw errors[0]
	}
});

/** opens the notes module and waits for its first load */
async function openNotes(page, neuralLink) {
	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');

	return {
		app, viewId,
		gridId: await component(app, {reference: 'grid'}, {rootId: viewId}),
		listId: await component(app, {reference: 'noteBookList'}, {rootId: viewId})
	}
}

/** a note book of the test user with HTML notes (JMAP); its id and the note ids by name */
async function makeBook(page, bookName, noteNames) {
	const [[, {created}]] = await jmap(page, [['NoteBook/set', {create: {b: {name: bookName}}}, 's']]),
		  bookId = created.b.id,
		  [[, notes]] = await jmap(page, [['Note/set', {create: Object.fromEntries(noteNames.map((n, i) =>
			  ['n' + i, {name: n, noteBookId: bookId, type: 'html', content: '<p>' + n + '</p>'}]))}, 's']]);

	expect(notes.notCreated ?? null).toBeNull();

	return {bookId: String(bookId), ids: Object.fromEntries(noteNames.map((n, i) => [n, String(notes.created['n' + i].id)]))}
}

/** drags `source` onto `target` with the mouse, in steps (WS/DragDrop needs moves) */
async function drag(page, source, target) {
	const a = await source.boundingBox(), b = await target.boundingBox();

	await page.mouse.move(a.x + 30, a.y + a.height / 2);
	await page.mouse.down();
	for (let step = 1; step <= 15; step++) {
		await page.mouse.move(a.x + 30 + (b.x + 40 - a.x - 30) * step / 15, a.y + a.height / 2 + (b.y + b.height / 2 - a.y - a.height / 2) * step / 15);
		await page.waitForTimeout(30)
	}
	await page.mouse.up()
}

/** checks only the books `ids` with the list's own method and waits for the grid */
async function showBooks(app, listId, gridId, ids, count) {
	await app.callMethod(listId, 'setCheckedIds', [ids.map(String)]);
	await until(async () => !(await app.getComponent(gridId, ['store.isLoading']))['store.isLoading'] &&
		(await records(app, gridId)).length === count, `${count} notes in the grid`)
}

// rows 17, 26: an admin's book shared read-only with the test user (Everyone, group 2)
test('notes: a book the user only reads: double click and Enter don\'t edit, a drop on it moves nothing', async ({baseURL, neuralLink, page}) => {
	const admin = await apiSession(baseURL, credentials('admin_')),
		  [[, {created: books}]] = await admin.call([['NoteBook/set', {create: {r: {name: name + ' read', acl: {2: 10}}}}, 's']]),
		  readBookId = String(books.r.id);

	try {
		const [[, {created: notes}]] = await admin.call([['Note/set', {create: {r: {name: name + ' theirs', noteBookId: readBookId, content: '<p>x</p>'}}}, 's']]);

		await login(page);

		const own   = await makeBook(page, name + ' own', [name + ' mine']),
			  other = await makeBook(page, name + ' other', []),
			  {app, gridId, listId} = await openNotes(page, neuralLink),
			  theirs = String(notes.r.id),
			  dialogs = async () => (await app.queryComponent({className: 'GO.community.notes.view.NoteDialog'}, ['id'])).length,
			  rowOf = async id => page.locator(`#${gridId} [role=row][data-row-id="${(await records(app, gridId)).findIndex(n => String(n.id) === id)}"]`);

		const [[, {list: [readBook]}]] = await jmap(page, [['NoteBook/get', {ids: [readBookId], properties: ['permissionLevel']}, 'g']]);
		expect(readBook.permissionLevel, 'the test user only reads the book').toBe(10);

		await showBooks(app, listId, gridId, [readBookId, own.bookId], 2);

		const dialogNoteId = async () => {
				  const [dialog] = await app.queryComponent({className: 'GO.community.notes.view.NoteDialog'}, ['noteId']);
				  return dialog ? String(dialog.properties.noteId) : null
			  },
			  closeDialog = async () => {
				  await app.callMethod(await component(app, {className: 'GO.community.notes.view.NoteDialog'}), 'close');
				  await until(async () => !(await dialogs()), 'the dialog closed')
			  },
			  mine = own.ids[name + ' mine'];

		// row 26: each gesture on the user's own note opens it (positive control), on the read-only note nothing opens
		// (the absence is checked after the time the own note's dialog needs)
		await (await rowOf(mine)).dblclick();
		await until(async () => await dialogNoteId() === mine, 'double click opens the own note');
		await closeDialog();
		await clickRow(page, app, gridId, mine);
		await page.keyboard.press('Enter');
		await until(async () => await dialogNoteId() === mine, 'Enter opens the own note');
		await closeDialog();

		await (await rowOf(theirs)).dblclick();
		await page.waitForTimeout(1500);
		expect(await dialogs(), 'no dialog by double click on a read-only note').toBe(0);
		await clickRow(page, app, gridId, theirs);
		await page.keyboard.press('Enter');
		await page.waitForTimeout(1500);
		expect(await dialogs(), 'no dialog by Enter on a read-only note').toBe(0);

		// row 17: a drop on the read-only book moves nothing; the same drag onto a book the user writes in moves it
		const bookOf = async () => String((await jmap(page, [['Note/get', {ids: [mine], properties: ['noteBookId']}, 'g']]))[0][1].list[0].noteBookId),
			  bookRow = bookName => page.locator(`#${listId} .neo-list-item`).filter({has: page.locator('.go-check-list-text', {hasText: new RegExp('^' + bookName + '$')})});

		await drag(page, await rowOf(mine), bookRow(name + ' read'));
		await page.waitForTimeout(1500);
		expect(await bookOf(), 'not moved onto the read-only book').toBe(own.bookId);

		await drag(page, await rowOf(mine), bookRow(name + ' other'));
		await until(async () => await bookOf() === other.bookId, 'moved onto the writable book')
	} finally {
		await admin.call([['NoteBook/set', {destroy: [readBookId]}, 'd']]);
		await admin.dispose()
	}
});

// rows 19, 75: without a saved state the grid shows Name and Modified at, sorted by name; ID, created, creator and
// modifier are hidden (GOUI)
test('notes grid: default columns without a saved state', async ({neuralLink, page}) => {
	await login(page);

	const stateId = 'notes-noteGrid',
		  [[, {state}]] = await jmap(page, [['core/Webclient/getState', {}, 's']]),
		  saved = state[stateId] ?? null;

	// put back in afterEach, also when the test fails
	gridState = saved;

	// no server copy and no local one: the grid's defaults
	await jmap(page, [['core/Webclient/saveState', {state: {[stateId]: null}}, 's']]);
	await page.evaluate(id => Object.keys(localStorage).filter(k => k.endsWith(id)).forEach(k => localStorage.removeItem(k)), stateId);
	await page.reload();
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

	const {gridId} = await openNotes(page, neuralLink),
		  headers  = page.locator(`#${gridId} .neo-grid-header-button:visible`);

	// the built-in columns (custom field columns follow their own defaults); a header's text without its menu icon's
	// ligature; read until the columns and the (empty) state are applied
	const builtIn = ['ID', 'Name', 'Created at', 'Modified at', 'Created by', 'Modified by'],
		  shown   = async () => (await headers.allInnerTexts()).map(t => t.split('\n')[0].trim()).filter(t => builtIn.includes(t));

	await until(async () => JSON.stringify(await shown()) === JSON.stringify(['Name', 'Modified at']), 'only Name and Modified at of the built-in columns');
	await page.waitForTimeout(1000);
	expect(await shown(), 'still only Name and Modified at').toEqual(['Name', 'Modified at']);
	await expect(page.locator(`#${gridId} .neo-grid-header-button`, {hasText: 'Name'})).toHaveClass(/neo-sort-asc/)
});

// row 71: the 6.8 link `#note/<id>` (Entity::url()) shows the note under its neo route
test('notes: the 6.8 route #note/<id> opens the note at #notes/note/<id>', async ({neuralLink, page}) => {
	await login(page);

	const {ids} = await makeBook(page, name + ' link', [name]),
		  id  = ids[name],
		  app = await neuralLink.connectToApp('go');

	// like a pasted link: the address changes
	await page.evaluate(hash => location.hash = hash, 'note/' + id);
	await until(async () => new URL(page.url()).hash === '#notes/note/' + id, 'the hash rewritten to #notes/note/' + id);

	// the view the shell opened by itself (openModule() would route again)
	const viewId   = await component(app, {className: 'GO.community.notes.view.Main'}),
		  detailId = await component(app, {reference: 'detail'}, {rootId: viewId});

	await until(async () => (await app.getComponent(detailId, ['record'])).record?.name === name, 'the note in the detail');
	await expect(page.locator('#' + detailId)).toContainText(name)
});

// row 74: the HTML editor of the note dialog has the 6.8 emoji button; a picked emoji is saved with the note
test('note dialog: the emoji button inserts the picked emoji, saved with the note', async ({neuralLink, page}) => {
	await login(page);

	const own = await makeBook(page, name + ' emoji', [name + ' smile']),
		  id  = own.ids[name + ' smile'],
		  {app, gridId, listId} = await openNotes(page, neuralLink);

	await showBooks(app, listId, gridId, [own.bookId], 1);
	await page.locator(`#${gridId} [role=row][data-row-id="0"]`).dblclick();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  dialog   = page.locator('#' + dialogId),
		  emoji    = dialog.locator('.go-htmleditor-emoji');

	await expect(emoji).toBeVisible();
	await emoji.click();

	const menu  = page.locator('.go-emojimenu'),
		  first = menu.locator('.neo-list-item').first();

	await expect(first).toBeVisible();
	const picked = (await first.innerText()).trim();
	expect(picked, 'the menu item is an emoji').toMatch(/\p{Extended_Pictographic}/u);
	await first.click();
	await expect(menu).toBeHidden();

	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save');

	await until(async () => {
		const [[, {list: [note]}]] = await jmap(page, [['Note/get', {ids: [id], properties: ['content']}, 'g']]);
		return note.content.includes(picked) && note.content.includes(name + ' smile')
	}, 'the emoji saved next to the old text')
});

// row 76: the multi select toolbar has no batch edit while the user sees no Note custom field set
test('notes grid: no batch edit without Note custom fields', async ({baseURL, neuralLink, page}) => {
	const admin = await apiSession(baseURL, credentials('admin_')),
		  [, [, {list: sets}]] = await admin.call([['FieldSet/query', {filter: {entities: ['Note']}}, 'q'],
			  ['FieldSet/get', {'#ids': {resultOf: 'q', name: 'FieldSet/query', path: '/ids'}, properties: ['id', 'acl']}, 'g']]);

	try {
		// only admins (group 1) see the Note field sets meanwhile (an acl update merges: null removes a group); the test
		// user is no admin
		if (sets.length) {
			const [[, taken]] = await admin.call([['FieldSet/set', {update: Object.fromEntries(sets.map(s => [s.id,
				{acl: {...Object.fromEntries(Object.keys(s.acl).map(g => [g, null])), 1: 50}}]))}, 's']]);
			expect(taken.notUpdated ?? null, 'the field sets taken from the groups').toBeNull()
		}

		await login(page);

		const [[, {list: visible}]] = await jmap(page, [['FieldSet/get', {properties: ['id', 'entity']}, 'g']]);
		expect(visible.filter(s => s.entity === 'Note'), 'no Note field set for the test user').toEqual([]);

		const own = await makeBook(page, name + ' batch', [name + ' b1', name + ' b2']),
			  {app, viewId, gridId, listId} = await openNotes(page, neuralLink);

		await showBooks(app, listId, gridId, [own.bookId], 2);
		await page.locator(`#${gridId} [role=row][data-row-id="0"]`).click();
		await page.locator(`#${gridId} [role=row][data-row-id="1"]`).click({modifiers: ['ControlOrMeta']});

		const toolbarId = await component(app, {ntype: 'go-multiselect-toolbar'}, {rootId: viewId}),
			  buttonId  = await component(app, {className: 'GO.grid.BatchEditButton'}, {rootId: viewId});

		await expect(page.locator('#' + toolbarId)).toBeVisible();
		// it starts hidden and shows once the field sets are loaded (in under a second in notesGridBooks.spec batch
		// edit): it must stay hidden for longer than that
		for (let i = 0; i < 10; i++) {
			expect((await app.getComponent(buttonId, ['hidden'])).hidden, 'batch edit hidden').toBe(true);
			await page.waitForTimeout(300)
		}
		await expect(page.locator('#' + buttonId)).toBeHidden()
	} finally {
		const [[, restored]] = sets.length ? await admin.call([['FieldSet/set', {update: Object.fromEntries(sets.map(s => [s.id,
			{acl: {1: null, ...s.acl}}]))}, 's']]) : [[]];
		expect(restored?.notUpdated ?? null, 'the field set permissions restored').toBeNull();
		await admin.dispose()
	}
});

// row 77: on a phone, deleting the note the detail shows goes back to the list
test.describe('phone', () => {
	test.use({viewport: {width: 390, height: 844}, hasTouch: true});

	test('notes on a phone: ⋮ Delete of the shown note goes back to the list', async ({neuralLink, page}) => {
		await login(page);

		const {ids} = await makeBook(page, name + ' phone', [name]),
			  id       = ids[name],
			  app      = await neuralLink.connectToApp('go'),
			  viewId   = await openModule(app, 'notes/note/' + id),
			  gridId   = await component(app, {reference: 'grid'}, {rootId: viewId}),
			  detailId = await component(app, {reference: 'detail'}, {rootId: viewId}),
			  moreId   = await component(app, {reference: 'moreButton'}, {rootId: detailId});

		await until(async () => (await app.getComponent(detailId, ['record'])).record?.name === name, 'the note in the detail');
		await expect(page.locator('#' + detailId)).toBeVisible();
		await expect(page.locator('#' + gridId)).toBeHidden();

		await until(async () => !(await app.getComponent(moreId, ['disabled'])).disabled, 'the ⋮ enabled');
		await page.locator('#' + moreId).click();
		await page.locator('.go-menu').getByText('Delete', {exact: true}).click();
		await page.locator('.go-confirm-dialog').getByRole('button', {name: 'Yes'}).click();

		await until(async () => !(await jmap(page, [['Note/get', {ids: [id]}, 'g']]))[0][1].list.length, 'the note deleted');
		await expect(page.locator('#' + gridId)).toBeVisible();
		await expect(page.locator('#' + detailId)).toBeHidden();
		await until(async () => new URL(page.url()).hash === '#notes', 'the hash back to #notes')
	});
});
