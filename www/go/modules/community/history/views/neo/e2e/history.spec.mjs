import {cleanUp, component, credentials, expect, jmap, login, openDetail, openModule, openSystemSettings, records, searchToolbar, test, until} from 'go-neo-e2e';
import {openCard, settingsReady} from 'go-neo-e2e/settings';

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

test('history: the changes icon of an entry in the History card opens its changes, old and new value side by side', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	// a renamed note writes an "update" entry with [new, old] of the name
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {n: {name: `${name} old`, content: '', noteBookId: bookId}}}, 's']]),
		  noteId = String(created.n.id);

	await jmap(page, [['Note/set', {update: {[noteId]: {name: `${name} new`}}}, 'u']]);

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + noteId),
		  cardId   = await component(app, {className: 'GO.detail.HistoryPanel'}, {rootId: detailId}),
		  gridId   = await component(app, {className: 'GO.detail.LogEntryGrid'}, {rootId: cardId}),
		  update   = await until(async () => (await records(app, gridId)).find(r => r.action === 'update' && r.changes), 'the update entry');

	const rows  = await records(app, gridId),
		  index = rows.findIndex(r => r.id === update.id);

	await page.locator(`#${gridId} [role=row][data-row-id="${index}"] .go-history-changes`).click();

	const dialogId = await component(app, {className: 'GO.detail.HistoryDetailDialog'}),
		  dialog   = page.locator('#' + dialogId);

	await expect(dialog.locator('thead')).toContainText('Old');
	await expect(dialog.locator('tbody tr').filter({hasText: 'name'})).toContainText(`${name} old`);
	await expect(dialog.locator('tbody tr').filter({hasText: 'name'})).toContainText(`${name} new`);
	expect((await app.getComponent(dialogId, ['title'])).title).toBe(update.description)
});

test('history: the toolbar search, the Actions and Types check lists and the date range filter the log', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	// a note created and renamed: a "create" and an "update" entry
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {n: {name: `${name} filter`, content: '', noteBookId: bookId},
			  other: {name: `${name} other`, content: '', noteBookId: bookId}}}, 's']]);

	await jmap(page, [['Note/set', {update: {[created.n.id]: {content: 'changed'}}}, 'u']]);

	const app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'history'),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  actionId = await component(app, {reference: 'actionList'}, {rootId: viewId}),
		  typeId   = await component(app, {reference: 'typeList'}, {rootId: viewId}),
		  searchId = await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: viewId}),
		  actions  = async () => (await records(app, gridId)).filter(r => r.description === `${name} filter`).map(r => r.action).sort().join(),
		  toggle   = async (listId, id) => page.locator(`[id="${listId}__${id}"]`).click();

	// the search finds both entries of the note (this week: the default date range) and drops the other note's
	const other = async () => (await records(app, gridId)).some(r => r.description === `${name} other`);

	await until(other, 'the other note listed before the search');
	await searchToolbar(page, app, searchId, `${name} filter`);
	await until(async () => await actions() === 'create,update' && !await other(), 'the create and update entries only');

	// Actions: a click on "Update" shows only those, "Create" as well both
	await toggle(actionId, 'update');
	await until(async () => await actions() === 'update', 'only the update entry');
	await toggle(actionId, 'create');
	await until(async () => await actions() === 'create,update', 'create and update again');
	await toggle(actionId, 'create');
	await toggle(actionId, 'update');

	// Types: the entity types of the enabled modules by name; Note keeps the entries, another type alone drops them
	await until(async () => (await records(app, typeId)).some(r => r.id === 'Note'), 'Note in the types');
	expect((await records(app, typeId)).map(r => r.name)).toEqual(expect.arrayContaining(['Note', 'Contact']));
	await toggle(typeId, 'Note');
	await until(async () => await actions() === 'create,update', 'the entries of type Note');
	await toggle(typeId, 'Note');
	await toggle(typeId, 'Contact');
	await until(async () => (await app.getComponent(gridId, ['store.isLoading']))['store.isLoading'] === false && await actions() === '', 'no Note entries among the contacts');
	await toggle(typeId, 'Contact');
	await until(async () => await actions() === 'create,update', 'all types again');

	// Date: a range in the past leaves them out (the field's own picker is core, card C02)
	const rangeId = await component(app, {reference: 'dateRange'}, {rootId: viewId});

	await app.setProperties(rangeId, {value: '2020-01-01..2020-01-07'});
	await until(async () => await actions() === '', 'no entries in 2020');
	await cleanUp(page, 'Note', 'name', name)
});

test('history: the System settings card saves how many days entries are kept', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	const module = async () => (await jmap(page, [['Module/query', {filter: {package: 'community', name: 'history'}}, 'q'],
			  ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'settings']}, 'g']]))[1][1].list[0],
		  before = await module(),
		  // more days than before: nothing kept now is due for deletion meanwhile (0 keeps forever: a century then)
		  days   = before.settings.deleteAfterDays ? before.settings.deleteAfterDays + 17 : 36500;

	try {
		const app      = await neuralLink.connectToApp('go'),
			  dialogId = await openSystemSettings(app),
			  saveId   = await settingsReady(app, dialogId, 90000),
			  panelId  = await openCard(page, app, dialogId, 'History', 'GO.community.history.view.SystemSettingsPanel'),
			  input    = page.locator(`#${await component(app, {name: 'settings.deleteAfterDays'}, {rootId: panelId})} input`);

		// loaded from the server
		await expect(input).toHaveValue(String(before.settings.deleteAfterDays ?? 0));
		await expect(page.locator('#' + panelId)).toContainText('0 keeps the entries forever');
		await input.fill(String(days));
		await page.locator('#' + saveId).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'System settings to close after save');
		await until(async () => (await module()).settings.deleteAfterDays === days, 'the saved number of days')
	} finally {
		await jmap(page, [['Module/set', {update: {[before.id]: {settings: {deleteAfterDays: before.settings.deleteAfterDays ?? 0}}}}, 's']])
	}
});
