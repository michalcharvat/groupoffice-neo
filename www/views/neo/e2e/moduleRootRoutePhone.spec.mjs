import {cleanUp, component, expect, jmap, login, openModule, routeTo, test, until} from './neuralLink.mjs';

// GO.modules.ModulePanel route('') (leaveRecordRoute()): on a phone, the module root ("#notes", the browser's Back from
// "#notes/note/<id>") shows the center list again, as classic go.modules.ModulePanel routeDefault() does.

const name = `e2e root route ${Date.now()}`;

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name)
});

test('module root route on a phone: record, then Back to "#notes" shows the list again', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  detail = await component(app, {reference: 'detail'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {a: {name, noteBookId: bookId, content: '<p>a</p>'}}}, 's']]),
		  noteId = String(created.a.id),
		  grid   = page.locator('#' + gridId),
		  shown  = page.locator('#' + detail);

	await routeTo(app, 'notes/note/' + noteId);
	await until(async () => String((await app.getComponent(detail, ['record'])).record?.id) === noteId, 'the note in the detail');
	await expect(shown).toBeVisible();
	await expect(grid).toBeHidden();

	// the browser's Back, not a new "#notes" entry: opening the record must keep the root reachable
	await page.goBack();
	await expect(page).toHaveURL(/#notes$/);
	await expect(grid).toBeVisible();
	await expect(shown).toBeHidden()
});
