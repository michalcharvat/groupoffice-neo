import {cleanUp, component, expect, jmap, login, openDetail, test, until} from './neuralLink.mjs';

// GO.links.LinkBrowser preview pane (ExtJS go.links.LinkBrowser getPreviewPanel()): a row click shows the linked
// item's detail view next to the list when its module registers one (notes: ModuleRegistry `detailViews`)
const name = `e2e linkpreview ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

test('LinkBrowser: a row click shows the linked note in the preview pane, home opens it in its module', async ({neuralLink, page}) => {
	await login(page);

	const [, [, {list: [book]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {
			  a: {name: `${name} a`, noteBookId: book.id, content: ''},
			  b: {name: `${name} b`, noteBookId: book.id, content: 'preview body'}}}, 's']]);

	await jmap(page, [['Link/set', {create: {l: {fromEntity: 'Note', fromId: created.a.id, toEntity: 'Note', toId: created.b.id}}}, 'l']]);

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + created.a.id),
		  buttonId = await component(app, {className: 'GO.links.LinkBrowserButton'}, {rootId: detailId});

	await page.locator('#' + buttonId).click();

	const browserId = await component(app, {className: 'GO.links.LinkBrowser'}),
		  previewId = await component(app, {reference: 'preview'}, {rootId: browserId}),
		  browser   = page.locator('#' + browserId);

	expect((await app.getComponent(previewId, ['hidden'])).hidden).toBe(true);

	await browser.locator('.go-link').filter({hasText: `${name} b`}).locator('.go-link-text').click();

	// the note's detail in the pane, the browser stays open
	const noteDetailId = await component(app, {className: 'GO.community.notes.view.NoteDetail'}, {rootId: previewId});

	await until(async () => String((await app.getComponent(noteDetailId, ['record'])).record?.id) === String(created.b.id), 'the linked note previewed');
	expect((await app.getComponent(previewId, ['hidden'])).hidden).toBe(false);
	await expect(page.locator('#' + previewId).getByText('preview body')).toBeVisible();

	// home: the note opens in its module, the browser closes
	await page.locator('#' + await component(app, {reference: 'openButton'}, {rootId: noteDetailId})).click();
	await until(async () => (await page.locator('#' + browserId).count()) === 0, 'the browser closed');
	await until(async () => (await page.evaluate(() => location.hash)).includes('notes/note/' + created.b.id), 'the note route')
});
