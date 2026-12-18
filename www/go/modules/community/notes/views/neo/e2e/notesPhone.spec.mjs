import {apiSession, cleanUp, component, credentials, expect, jmap, login, openModule, records, stopPush, test, until} from 'go-neo-e2e';

// Notes on a phone: the grid shows GO.list.PhoneList (GO.grid.GridPanel phoneList) with GO.list.ListTile rows; real
// touch input (hasTouch, CDP Input.dispatchTouchEvent), since GO.list.plugin.SwipeActions ignores the mouse.

const name = `e2e phone note ${Date.now()}`;

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name);
	await cleanUp(page, 'NoteBook', 'name', name, {filter: {}})
});

/**
 * A horizontal touch swipe over the element: leftwards (dx < 0) from its right part, rightwards from its left part.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} locator
 * @param {Number} dx px
 */
async function swipe(page, locator, dx) {
	const box = await locator.boundingBox(),
		  cdp = await page.context().newCDPSession(page),
		  y   = box.y + box.height / 2,
		  x0  = box.x + box.width * (dx < 0 ? .8 : .2),
		  touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]});

	await touch('touchStart', x0);

	for (let step = 1; step <= 10; step++) {
		await touch('touchMove', x0 + dx * step / 10);
		await page.waitForTimeout(16)
	}

	await touch('touchEnd', x0 + dx);
	await cdp.detach()
}

test('notes on a phone: list of tiles, tap opens the note, notebook line, swipe delete', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	// made before the app loads notes: a Note/set by JMAP after that leaves the app's Note state behind until a push
	// comes, and the app's delete is refused (ifInState, as GO 26)
	// two note books the user can add to: one of theirs plus one made here when there is no second
	const [[, {list: books}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 40}}, 'q'],
		['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name']}, 'g']]).then(r => [r[1]]);
	// books the user may delete in; made here when there are fewer than two (cleaned up by name)
	const missing = Math.max(0, 2 - books.length);

	if (missing) {
		const create = Object.fromEntries([...Array(missing).keys()].map(i => ['b' + i, {name: `${name} book ${i}`}])),
			  [[, {created}]] = await jmap(page, [['NoteBook/set', {create}, 's']]);

		Object.keys(create).forEach(key => books.push({id: created[key].id, name: create[key].name}))
	}

	const [book] = books;

	await jmap(page, [['Note/set', {create: {
		a: {name, noteBookId: book.id, content: '<p>Hello <b>phone</b>&nbsp;list</p>'}
	}}, 's']]);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	// one note book checked (the note's): two lines
	const bookListId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});
	await app.callMethod(bookListId, 'store.load');
	await app.callMethod(viewId, 'onSelectAllNoteBooks', [false]);
	// like a user: the sidebar, a tap on the note's book, back to the notes
	await app.callMethod(viewId, 'activatePanel', ['west']);
	await page.locator('#' + await app.callMethod(bookListId, 'getItemId', [String(book.id)])).tap();
	await app.callMethod(viewId, 'activatePanel', ['center']);
	await until(async () => {
		const {'store.jmapFilter': filter} = await app.getComponent(gridId, ['store.jmapFilter']);
		return filter?.noteBookId?.length === 1 && String(filter.noteBookId[0]) === String(book.id)
	}, 'exactly the note\'s note book checked');
	await app.callMethod(viewId, 'onSearch', [name]);
	await until(async () => (await records(app, gridId)).some(r => r.name === name), 'the note in the store');

	// the phone list replaces the grid's rows
	const grid = page.locator('#' + gridId),
		  tile = grid.locator('.go-list-tile', {hasText: name});

	await expect(grid).toHaveClass(/go-grid-phone/);
	await expect(grid.locator('> .go-phone-list')).toBeVisible();
	await expect(grid.locator('.neo-grid-header-toolbar').first()).toBeHidden();
	await expect(tile).toBeVisible();
	await expect(tile.locator('.go-list-tile-subtitle')).toHaveText('Hello phone list');
	await expect(tile.locator('.go-list-tile-trailing')).not.toBeEmpty();
	await expect(tile.locator('.go-list-tile-body')).toHaveCount(0);

	// a tap opens the note in the detail
	await tile.locator('.go-list-tile-title').tap();
	const detailId = await component(app, {reference: 'detail'}, {rootId: viewId});
	await until(async () => (await app.getComponent(detailId, ['record'])).record?.name === name, 'the tapped note in the detail');
	// back to the list, as the detail's back button does (the row's selectionChange may show the detail once more)
	await expect(async () => {
		await app.callMethod(viewId, 'activatePanel', ['center']);
		await expect(tile).toBeVisible({timeout: 1000})
	}).toPass();

	// two note books checked: a third line with the note book
	const bookStore = await app.getComponent(bookListId, ['store.count']);
	expect(bookStore['store.count']).toBeGreaterThan(1);
	await app.callMethod(viewId, 'onSelectAllNoteBooks', [true]);
	await expect(tile.locator('.go-list-tile-body')).toHaveText(book.name);

	// a tap on an open swipe row only closes it: it selects nothing (neo 14.2 selects by the item selector,
	// GO.list.ListModel skips the open row)
	const listId    = await component(app, {ntype: 'go-phone-list'}, {rootId: gridId}),
		  selection = async () => (await app.getComponent(listId, ['selectionModel.items']))['selectionModel.items'];

	await expect(tile.locator('.go-list-tile-body')).toBeVisible();
	await swipe(page, tile, -200);
	await expect(tile.locator('.go-swipe-action', {hasText: 'Delete'})).toBeVisible();
	// what the tap selects counts: a synthetic swipe may now and then select as a click. The list marks the grid's
	// selection, so clear that after the click's selectRow() (50 ms), and close the detail: a store load selects the
	// note it shows again (selectPendingRecord())
	await page.waitForTimeout(300);
	await app.callMethod(detailId, 'setRecord', [null]);
	await app.callMethod(gridId, 'clearSelection');
	await until(async () => !(await selection()).length, 'no row selected');
	await tile.locator('.go-list-tile-title').tap();
	await expect(tile.locator('.go-swipe-action', {hasText: 'Delete'})).toBeHidden();
	await page.waitForTimeout(300);
	expect(await selection()).toEqual([]);

	// swipe left: Delete asks in the dialog the grid uses, then the note is gone
	await swipe(page, tile, -200);
	const del = tile.locator('.go-swipe-action', {hasText: 'Delete'});
	await expect(del).toBeVisible();
	await del.tap();
	const dialog = page.locator('.go-confirm-dialog');
	await expect(dialog).toContainText(`Are you sure you want to delete '${name}`);
	await dialog.getByRole('button', {name: 'Yes'}).tap();

	await until(async () => !(await jmap(page, [['Note/query', {filter: {text: name}}, 'q']]))[0][1].ids.length, 'the swiped note deleted');
	await expect(grid.locator('.go-list-tile', {hasText: name})).toHaveCount(0)
});

// NEO_SCREENSHOTS=<folder> saves the pulled list with its ring.
test('notes on a phone: a pull down shows a note whose push was missed', async ({browser, neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');
	// no push connection (a phone asleep): the note made below only reaches the list through the pull's state check
	await stopPush(browser, page);

	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]);

	await jmap(page, [['Note/set', {create: {a: {name: name + ' a', noteBookId: bookId, content: '<p>a</p>'}}}, 's']]);
	await app.callMethod(viewId, 'onSelectAllNoteBooks', [true]);
	await app.callMethod(viewId, 'onSearch', [name]);
	// the search's own answer, and no load still on its way: a load the server answers after the Note/set below
	// shows the second note without a push (under load the server queues the requests)
	await until(async () => {
		const rows = await records(app, gridId),
			  {'store.isLoading': loading} = await app.getComponent(gridId, ['store.isLoading']);

		return !loading && rows.some(r => r.name === name + ' a') && rows.every(r => r.name.startsWith(name))
	}, 'the first note in the store');

	const grid      = page.locator('#' + gridId),
		  list      = grid.locator('> .go-phone-list'),
		  indicator = grid.locator('> .go-phone-pull');

	await expect(list.locator('.go-list-tile', {hasText: name + ' a'})).toBeVisible();
	await expect(indicator).toBeHidden();

	await jmap(page, [['Note/set', {create: {b: {name: name + ' b', noteBookId: bookId, content: '<p>b</p>'}}}, 's']]);
	await page.waitForTimeout(1500);
	await expect(list.locator('.go-list-tile', {hasText: name + ' b'}), 'no push, no reload').toHaveCount(0);

	// a touch pull down from the top of the list
	const box   = await list.boundingBox(),
		  cdp   = await page.context().newCDPSession(page),
		  x     = box.x + box.width / 2,
		  y0    = box.y + 20,
		  touch = (type, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]});

	await touch('touchStart', y0);

	for (let step = 1; step <= 12; step++) {
		await touch('touchMove', y0 + step * 12);
		await page.waitForTimeout(16)
	}

	await expect(indicator, 'the ring follows the pull').toBeVisible();
	process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/notes-phone-pull.png`});
	await touch('touchEnd', y0 + 144);
	await cdp.detach();

	// the state check and the reload: seconds under load
	await expect(list.locator('.go-list-tile', {hasText: name + ' b'})).toBeVisible({timeout: 15_000});
	await expect(indicator, 'the ring goes once the reload is done').toBeHidden()
});

// Edit on a rightward swipe: it opens the dialog with write access; a note the user may only read shows it dimmed
// and a tap does nothing. The read-only note book is the admin's, shared to the test user with read (cleaned up by name).
test('notes on a phone: swipe right edits, dimmed without write access', async ({baseURL, neuralLink, page}) => {
	test.setTimeout(90_000);
	const admin = await apiSession(baseURL, credentials('admin_'));

	try {
		await login(page);

		// the notes before the module loads them: a push of them arriving later redrew the list and closed a swiped row
		const user = credentials(),
			  [[, {ids: [userId]}]] = await admin.call([['User/query', {filter: {text: user.username}}, 'q']]),
			  [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [userId], properties: ['personalGroup']}, 'g']]),
			  [[, {created: {b: readBook}}]] = await admin.call([['NoteBook/set', {create: {b: {name: name + ' read', acl: {[personalGroup.id]: 10}}}}, 's']]);

		await admin.call([['Note/set', {create: {r: {name: name + ' read', noteBookId: readBook.id, content: '<p>read only</p>'}}}, 's']]);

		const [[, {ids: [writeBookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]);

		const [[, {created: {w: writeNote}}]] = await jmap(page, [['Note/set', {create: {w: {name: name + ' write', noteBookId: writeBookId, content: '<p>write</p>'}}}, 's']]);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'notes'),
			  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

		await app.callMethod(viewId, 'initialLoad.then');

		const bookListId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});
		await app.callMethod(bookListId, 'store.load');
		await app.callMethod(viewId, 'onSelectAllNoteBooks', [true]);
		await app.callMethod(viewId, 'onSearch', [name]);
		await until(async () => (await records(app, gridId)).filter(r => r.name.startsWith(name)).length === 2, 'both notes in the store');

		const grid = page.locator('#' + gridId),
			  // a CDP touch swipe now and then opens nothing (Chrome may take it for a tap): swipe again
			  swipeOpen = async (tile, dx, action) => {
				  await expect(async () => {
					  await app.callMethod(viewId, 'activatePanel', ['center']);
					  await swipe(page, tile, dx);
					  await page.waitForTimeout(300);
					  await expect(tile.locator('.go-swipe-action', {hasText: action})).toBeVisible({timeout: 500})
				  }).toPass()
			  };

		// read only: Edit is dimmed and a tap neither opens the dialog nor closes the row
		const readTile = grid.locator('.go-list-tile', {hasText: name + ' read'}),
			  readEdit = readTile.locator('.go-swipe-action', {hasText: 'Edit'});

		await expect(readTile).toBeVisible();
		await swipeOpen(readTile, 200, 'Edit');
		await expect(readEdit).toHaveClass(/go-disabled/);
		await expect(readEdit).toHaveAttribute('aria-disabled', 'true');
		// at its place: Locator.tap() waits for an enabled target (up to the test timeout)
		const box = await readEdit.boundingBox();
		await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
		await page.waitForTimeout(500);
		await expect(page.locator('.go-window')).toHaveCount(0);
		await expect(readEdit).toBeVisible();
		await readTile.locator('.go-list-tile-title').tap();
		await expect(readEdit).toBeHidden();

		// no More on the trailing side any more: Delete only, dimmed without delete access
		await swipeOpen(readTile, -200, 'Delete');
		await expect(readTile.locator('.go-swipe-action', {hasText: 'More'})).toHaveCount(0);
		await expect(readTile.locator('.go-swipe-action', {hasText: 'Delete'})).toHaveClass(/go-disabled/);
		await readTile.locator('.go-list-tile-title').tap();

		// write access: Edit opens the note's dialog
		const writeTile = grid.locator('.go-list-tile', {hasText: name + ' write'}),
			  writeEdit = writeTile.locator('.go-swipe-action', {hasText: 'Edit'});

		await swipeOpen(writeTile, 200, 'Edit');
		await expect(writeEdit).not.toHaveClass(/go-disabled/);
		await writeEdit.tap();

		const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'});
		await until(async () => String((await app.getComponent(dialogId, ['entityId'])).entityId) === String(writeNote.id), 'the dialog edits the swiped note');
		await app.callMethod(dialogId, 'close')
	} finally {
		const [[, {ids}]] = await admin.call([['NoteBook/query', {filter: {}}, 'q']]),
			  [[, {list}]] = await admin.call([['NoteBook/get', {ids, properties: ['id', 'name']}, 'g']]),
			  destroy = list.filter(b => b.name.startsWith(name)).map(b => b.id);

		destroy.length && await admin.call([['NoteBook/set', {destroy}, 'd']]);
		await admin.dispose()
	}
});

test('notes on a phone: the list marks the grid selection (deep link, several rows)', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {
			  a: {name: name + ' a', noteBookId: bookId, content: '<p>a</p>'},
			  b: {name: name + ' b', noteBookId: bookId, content: '<p>b</p>'}
		  }}, 's']]);

	await app.callMethod(viewId, 'onSelectAllNoteBooks', [true]);
	await app.callMethod(viewId, 'onSearch', [name]);
	await until(async () => (await records(app, gridId)).filter(r => r.name.startsWith(name)).length === 2, 'both notes in the store');

	const listId = await component(app, {ntype: 'go-phone-list'}, {rootId: gridId}),
		  marked = async () => (await app.getComponent(listId, ['selectionModel.items']))['selectionModel.items'],
		  // the grid's selected rows as list items (neo's row ids, not the note ids), sorted
		  selected = async () => (await app.getComponent(gridId, ['view.selectionModel.selectedRows']))['view.selectionModel.selectedRows']
			  .map(row => `${listId}__record-${row}`).sort(),
		  inSync = async (count, noteId) => {
			  const rows = await selected(), names = (await app.callMethod(gridId, 'getSelectedRecords')).map(r => String(r.id));
			  return rows.length === count && (!noteId || names.join() === String(noteId)) && [...await marked()].sort().join() === rows.join()
		  };

	// a deep link (selectRow(), no selectionChange) moves the list's mark
	await app.callMethod(viewId, 'route', [`note/${created.a.id}`]);
	await until(() => inSync(1, created.a.id), 'note a marked in the list');
	await app.callMethod(viewId, 'route', [`note/${created.b.id}`]);
	await until(() => inSync(1, created.b.id), 'note b marked in the list');

	// several rows selected (as the desktop's bulk selection): the list marks them all, none after a clear
	await app.callMethod(gridId, 'selectAllRecords');
	await until(() => inSync(2), 'both notes marked in the list');
	await app.callMethod(gridId, 'clearSelection');
	await until(async () => !(await marked()).length, 'no note marked')
});
