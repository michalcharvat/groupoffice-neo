import {cleanUp, component, credentials, expect, jmap, login, openDetail, openModule, records, test, until} from 'go-neo-e2e';

const name = `e2e history ${Date.now()}`;

// left behind by a failed run
test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

test('history: the module and the History card of a detail show the log through GO.detail.LogEntryGrid', async ({neuralLink, page}) => {
	// the history module is for administrators
	await login(page, credentials('admin_'));

	// a note writes a "create" log entry
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {n: {name, content: '', noteBookId: bookId}}}, 's']]),
		  noteId = String(created.n.id);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'history'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	// the module: entity columns, its entry found by the toolbar search
	expect((await app.getComponent(gridId, ['className'])).className).toBe('GO.detail.LogEntryGrid');
	expect((await app.getComponent(gridId, ['allColumns'])).allColumns.map(c => c.dataField)).toContain('description');
	await app.callMethod(viewId, 'setFilter', [{text: name}]);
	const entry = await until(async () => (await records(app, gridId)).find(r => r.description === name && r.action === 'create'), 'the note\'s entry in the module');

	// the detail's History card: the same grid for the detail, without entity columns
	const detailId = await openDetail(app, 'notes/note/' + noteId),
		  cardId   = await component(app, {className: 'GO.detail.HistoryPanel'}, {rootId: detailId}),
		  cardGrid = await component(app, {className: 'GO.detail.LogEntryGrid'}, {rootId: cardId});

	expect((await app.getComponent(cardGrid, ['forDetail'])).forDetail).toBe(true);
	expect((await app.getComponent(cardGrid, ['allColumns'])).allColumns.map(c => c.dataField)).not.toContain('description');
	// the note's own entry, not any create entry
	await until(async () => (await records(app, cardGrid)).some(r => String(r.id) === String(entry.id)), 'the note\'s create entry in the History card');
});
