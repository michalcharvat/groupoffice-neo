import {cleanUp, component, credentials, expect, jmap, login, openModule, records, routeTo, searchToolbar, test, until} from 'go-neo-e2e';

// GO.modules.ModulePanel route(): the registry routes, pathRoutes, a pending record and an unknown path
const name = `e2e deeplink ${Date.now()}`;

const domain = `e2edeeplink${Date.now()}.example`;

// left behind by a failed run
test.afterEach(async ({page}, testInfo) => {
	await cleanUp(page, 'Note', 'name', name);
	// only the mail domain test's user (admin) may query them
	testInfo.title.includes('mail domain') && await cleanUp(page, 'MailDomain', 'domain', domain)
});

const selectedIds = async (app, gridId) => (await app.callMethod(gridId, 'getSelectedRecords')).map(r => String(r.id));

test('deep links: a note outside the grid loads into the detail and is selected once the grid has it', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  detail = await component(app, {reference: 'detail'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {a: {name, noteBookId: bookId, content: '<p>a</p>'}}}, 's']]),
		  noteId = String(created.a.id);

	// a search that hides it: the route can't select a row, the detail fetches the note by id
	// the select all box (unless all are checked already), then the toolbar search
	const selectAll = page.locator('#' + await component(app, {reference: 'selectAllNoteBooks'}, {rootId: viewId})),
		  listId    = await component(app, {reference: 'noteBookList'}, {rootId: viewId}),
		  allChecked = async () => {
			  const {'store.count': count} = await app.getComponent(listId, ['store.count']);
			  return (await app.callMethod(listId, 'getCheckedIds')).length === count
		  },
		  newId = await component(app, {reference: 'newButton'}, {rootId: viewId});

	await allChecked() || await selectAll.click();
	await until(allChecked, 'every note book checked');
	await searchToolbar(page, app, newId, 'no note is called like this ' + Date.now());
	await until(async () => !(await records(app, gridId)).length, 'an empty grid');

	await routeTo(app, 'notes/note/' + noteId);
	await until(async () => String((await app.getComponent(detail, ['record'])).record?.id) === noteId, 'the note in the detail');
	expect((await app.getComponent(viewId, ['pendingRecordId'])).pendingRecordId).toBe(noteId);

	// the grid gets it: the pending id selects its row
	await searchToolbar(page, app, newId, name);
	await until(async () => (await selectedIds(app, gridId)).join() === noteId, 'the note selected in the grid');
	expect((await app.getComponent(viewId, ['pendingRecordId'])).pendingRecordId).toBe(null);

	// an unknown path changes nothing
	await app.callMethod(viewId, 'route', ['nosuch/path']);
	expect(String((await app.getComponent(detail, ['record'])).record?.id)).toBe(noteId)
});

test('deep links: the classic "#tasks/<id>" path route shows the task', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'tasks'),
		  detail = await component(app, {reference: 'detail'}, {rootId: viewId}),
		  [[, {ids}]] = await jmap(page, [['Task/query', {limit: 1}, 'q']]);

	test.skip(!ids.length, 'the user has no task');

	await app.callMethod(viewId, 'route', [String(ids[0])]);
	await until(async () => String((await app.getComponent(detail, ['record'])).record?.id) === String(ids[0]), 'the task in the detail')
});

test('deep links: calendar periods through pathRoutes', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/day/2026-12-16'),
		  span   = async () => app.getComponent(viewId, ['timeSpan', 'shownDate']);

	await until(async () => (await span()).timeSpan === 'day' && (await span()).shownDate === '2026-12-16', 'the day of the route');

	await routeTo(app, 'calendar/days-3/2026-12-01');
	await until(async () => (await span()).timeSpan === 'days' && (await span()).shownDate === '2026-12-01', 'three days from the route')
});

test('deep links: a files folder route opens the folder', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'files'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	const folder = await until(async () => (await records(app, gridId)).find(r => String(r.type_id).startsWith('d:')), 'a folder in the grid');

	await routeTo(app, 'files/folder/' + folder.id);
	await until(async () => String((await app.getComponent(viewId, ['folderId'])).folderId) === String(folder.id), 'the routed folder open')
});

test('deep links: a mail domain route shows the domain', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'maildomains'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  detail = await component(app, {reference: 'detail'}, {rootId: viewId}),
		  [[, {created, notCreated}]] = await jmap(page, [['MailDomain/set', {create: {d: {domain}}}, 's']]);

	expect(notCreated).toBeFalsy();

	const id = String(created.d.id);

	await routeTo(app, 'maildomains/' + id);
	await until(async () => String((await app.getComponent(detail, ['record'])).record?.id) === id, 'the domain in the detail');
	await until(async () => (await selectedIds(app, gridId)).join() === id, 'the domain selected in the grid')
});
