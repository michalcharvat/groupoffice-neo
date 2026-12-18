import {apiSession, cleanUp, component, credentials, expect, jmap, login, openModule, records, searchToolbar, test, until} from './neuralLink.mjs';

// An "Input field" of a number filter (GO.filter.FilterPanel, filterTypes.mjs variableField()) has an operator
// select and a number field, as ExtJS go.filter.variabletypes.number: "= 5", "> 5", "<= 5" filter the notes
// by a Number custom field.

const prefix = `e2e numvar ${Date.now()}`;

// neotest's language: another browser locale reloads the page after the login (docs/neo-testing.md)
test.use({locale: 'en-GB'});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', prefix);
	await cleanUp(page, 'NoteBook', 'name', prefix)
});

test('number input field: operator and number filter the notes', async ({baseURL, neuralLink, page}) => {
	test.setTimeout(90_000);
	const admin = await apiSession(baseURL, credentials('admin_')),
		  db    = 'e2env' + Date.now() % 100000;
	let filterId = null,
		setId    = null;

	try {
		const [[, {ids: [userId]}]] = await admin.call([['User/query', {filter: {text: credentials().username}}, 'q']]),
			  [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [userId], properties: ['personalGroup']}, 'g']]),
			  // made by the admin before the login, so the client loads the field
			  [[, {created: sets}]] = await admin.call([['FieldSet/set', {create: {s: {entity: 'Note', name: prefix, acl: {[personalGroup.id]: 30}}}}, 's']]),
			  [[, {created: fields}]] = await admin.call([['Field/set', {create: {f: {fieldSetId: sets.s.id, name: 'E2E amount', databaseName: db, type: 'Number'}}}, 'f']]);

		setId = sets.s.id;
		expect(fields?.f, 'the Number field').toBeTruthy();

		await login(page);

		const [[, {created: books}]] = await jmap(page, [['NoteBook/set', {create: {b: {name: prefix + ' book'}}}, 's']]),
			  [[, notes]] = await jmap(page, [['Note/set', {create: Object.fromEntries([1, 5, 10].map(n => ['n' + n,
				  {name: `${prefix} ${n}`, noteBookId: books.b.id, content: '<p>n</p>', customFields: {[db]: n}}]))}, 's']]);

		expect(notes.notCreated ?? null).toBeNull();

		const [[, filters]] = await jmap(page, [['EntityFilter/set', {create: {f: {entity: 'Note', type: 'variable', name: db}}}, 's']]);

		expect(filters.notCreated ?? null).toBeNull();
		filterId = filters.created.f.id;

		const app           = await neuralLink.connectToApp('go'),
			  viewId        = await openModule(app, 'notes'),
			  gridId        = await component(app, {reference: 'grid'}, {rootId: viewId}),
			  listId        = await component(app, {reference: 'noteBookList'}, {rootId: viewId}),
			  filterPanelId = await component(app, {reference: 'filterPanel'}, {rootId: viewId}),
			  names         = async () => {
				  await until(async () => !(await app.getComponent(gridId, ['store.isLoading']))['store.isLoading'], 'the grid to load');
				  return (await records(app, gridId)).map(n => n.name).sort()
			  },
			  shows         = (want, message) => until(async () => JSON.stringify(await names()) === JSON.stringify(want.map(n => `${prefix} ${n}`).sort()), message);

		await app.callMethod(viewId, 'initialLoad.then');
		await page.locator(`#${listId} .neo-list-item`).filter({hasText: prefix + ' book'}).locator('.go-check').click();
		await searchToolbar(page, app, await component(app, {reference: 'newButton'}, {rootId: viewId}), prefix);
		await shows([1, 5, 10], 'the three notes');

		// this filter's editor: other number input fields of the user may be in the panel too
		const editorId = await component(app, {goFilterId: filterId}, {rootId: filterPanelId}),
			  numberId = await component(app, {className: 'GO.form.NumberField'}, {rootId: editorId}),
			  opId     = await component(app, {className: 'GO.form.SelectField'}, {rootId: editorId}),
			  menu     = page.locator('.neo-menu-list:visible'),
			  pick     = async op => {
				  await page.locator(`#${opId} .go-field-box`).click();
				  await menu.getByText(op, {exact: true}).click()
			  };

		expect((await app.getComponent(numberId, ['labelText'])).labelText).toBe('E2E amount');
		expect((await app.getComponent(opId, ['value'])).value).toBe('=');

		await page.locator(`#${numberId} input`).fill('5');
		await shows([5], '= 5');

		await pick('>');
		await shows([10], '> 5');

		await pick('<=');
		await shows([1, 5], '<= 5');

		await page.locator(`#${numberId} input`).fill('');
		await shows([1, 5, 10], 'no number: no filter')
	} finally {
		try {
			// only what this run made: a parallel run has its own filter and field set
			if (filterId) {
				const [[, {destroyed}]] = await admin.call([['EntityFilter/set', {destroy: [filterId]}, 's']]);
				expect(destroyed, 'EntityFilter left behind').toEqual([filterId])
			}

			if (setId) {
				const [[, {destroyed}]] = await admin.call([['FieldSet/set', {destroy: [setId]}, 's']]);
				expect(destroyed, 'FieldSet left behind').toEqual([setId])
			}
		} finally {
			await admin.dispose()
		}
	}
});
