import {cleanUp, component, expect, jmap, login, openDetail, openModule, test, until} from './neuralLink.mjs';

// GOUI shell gaps of docs/neo-core-member-diff.md: "Close details" / "Show details" with the closed east kept over a
// reload (GOUI MainThreeColumnPanel closeEastButton(), east.saveState()), audio of a comment playing in a window of the
// page (GOUI MediaWindow) and ArrowDown from the link search into the results (GOUI SelectSearchPanel).

const name = `e2e shell details ${Date.now()}`;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name)
});

/**
 * Notes of the test user in a book it may write to
 * @returns {Promise<String[]>} ids
 */
async function createNotes(page, count) {
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  create = Object.fromEntries(Array.from({length: count}, (_, i) => ['n' + i, {name: `${name} ${i}`, noteBookId: bookId, content: '<p>x</p>'}])),
		  [[, {created}]] = await jmap(page, [['Note/set', {create}, 's']]);

	return Object.keys(create).map(key => String(created[key].id))
}

test('"Close details" hides the note detail, stays closed after a reload, a note opened shows it again', async ({neuralLink, page}) => {
	await login(page);

	const [noteId] = await createNotes(page, 1);

	let app      = await neuralLink.connectToApp('go'),
		detailId = await openDetail(app, 'notes/note/' + noteId),
		viewId   = await openModule(app, 'notes/note/' + noteId);

	const close = page.locator(`#${detailId} .go-close-east`);

	await expect(close).toBeVisible();
	await close.click();
	await until(async () => (await app.getComponent(viewId, ['eastHidden'])).eastHidden === true, 'the east hidden');
	await expect(page.locator('#' + detailId)).toBeHidden();

	// the local copy is written at once (GOUI's state id, per user), the server copy after 2 s: wait for it, so the reload reads either
	await until(() => page.evaluate(() => Object.keys(localStorage).some(key =>
		key.endsWith('main-3-col-notes-east') && localStorage.getItem(key) === '{"hidden":true}')), 'the closed east saved');
	await page.waitForTimeout(2500);
	// "#notes", not the note's route (that opens the details again), then a real reload: a hash change alone keeps the page
	await page.goto(page.url().split('#')[0] + '#notes');
	await page.reload();

	app    = await neuralLink.connectToApp('go');
	viewId = await openModule(app, 'notes');
	await until(async () => (await app.getComponent(viewId, ['eastHidden'])).eastHidden === true, 'the east still hidden after the reload');

	// opening a note shows the details again (GOUI activatePanel()) and saves that
	await openModule(app, 'notes/note/' + noteId);
	await until(async () => (await app.getComponent(viewId, ['eastHidden'])).eastHidden === false, 'the east shown for a note');
});

test('an audio attachment of a comment plays in a window of the page, not a tab of its own', async ({neuralLink, page}) => {
	await login(page);

	const [noteId] = await createNotes(page, 1),
		  {CSRFToken} = await (await page.request.get('/api/jmap.php')).json(),
		  // 44 byte WAV header without samples
		  wav    = Buffer.from('UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=', 'base64'),
		  upload = await (await page.request.post('/api/upload.php', {
			  headers: {'X-CSRF-Token': CSRFToken, 'Content-Type': 'audio/wav', 'X-File-Name': "UTF-8''memo.wav"},
			  data   : wav
		  })).json();

	await jmap(page, [['Comment/set', {create: {c: {entity: 'Note', entityId: noteId, text: '<p>listen</p>',
		attachments: [{blobId: upload.blobId, name: 'memo.wav'}]}}}, 'c']]);

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + noteId),
		  link     = page.locator(`#${detailId} .go-comment-media`).filter({hasText: 'memo.wav'});

	await expect(link).toBeVisible();
	await expect(link).not.toHaveAttribute('href');

	const pages = page.context().pages().length;

	await link.click();

	const winId = await component(app, {className: 'GO.preview.FilePreviewWindow'});

	await expect(page.locator(`#${winId} audio`)).toHaveAttribute('src', new RegExp(`blob=${upload.blobId}&inline=1`));
	expect(page.context().pages().length).toBe(pages);
	await app.callMethod(winId, 'close');
});

test('link search: ArrowDown moves into the results, ↓ and Space pick rows by keyboard', async ({neuralLink, page}) => {
	await login(page);

	const [noteId] = await createNotes(page, 3),
		  app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + noteId),
		  addId    = await component(app, {className: 'GO.links.AddLinkButton'}, {rootId: detailId});

	await page.locator('#' + addId).click();
	// a menu when modules add new item types: "Existing item" opens the search
	const existing = page.locator('.go-menu').getByText('Existing item', {exact: true});

	await existing.isVisible().then(shown => shown && existing.click());

	const winId    = await component(app, {className: 'GO.links.CreateLinkWindow'}),
		  searchId = await component(app, {reference: 'searchField'}, {rootId: winId}),
		  addBtnId = await component(app, {reference: 'addButton'}, {rootId: winId});

	await page.locator(`#${searchId} input`).fill(name);
	await page.keyboard.press('Enter');
	// the shown note itself is left out: the other two
	await until(async () => (await app.getComponent(winId, ['records'])).records?.length === 2, 'two results');

	await page.keyboard.press('ArrowDown');
	await until(async () => (await app.getComponent(winId, ['cursor'])).cursor === 0, 'the first row as the cursor');
	await expect(page.locator(`#${winId} .go-select-search-results`)).toBeFocused();

	await page.keyboard.press(' ');
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press(' ');
	await expect(page.locator(`#${winId} .go-select-search-row.go-selected`)).toHaveCount(2);
	expect((await app.getComponent(addBtnId, ['disabled'])).disabled).toBe(false);

	// ↑ ↑ back to the search field
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('ArrowUp');
	await expect(page.locator(`#${searchId} input`)).toBeFocused();
	await app.callMethod(winId, 'close');
});
