import {apiSession, cleanUp, component, credentials, expect, jmap, login, openDetail, test, until} from './neuralLink.mjs';

// GO.form.Dialog (customfields/form.mjs addCustomFieldsTo()): a custom field set the user may only read is left out of
// the edit dialog, as ExtJS form/Dialog.js getCustomFieldSets() (permissionLevel <= 10); a set they may write is in it.

const name = `e2e cf readonly ${Date.now()}`;

// neotest's language: another browser locale reloads the page after the login (docs/neo-testing.md)
test.use({locale: 'en-GB'});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name)
});

test('GO.form.Dialog leaves out a custom field set the user may only read', async ({baseURL, neuralLink, page}) => {
	test.setTimeout(90_000);
	const admin = await apiSession(baseURL, credentials('admin_')),
		  stamp = Date.now() % 100000,
		  db    = {r: 'e2ero' + stamp, w: 'e2erw' + stamp};

	try {
		const [[, {ids: [userId]}]] = await admin.call([['User/query', {filter: {text: credentials().username}}, 'q']]),
			  [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [userId], properties: ['personalGroup']}, 'g']]),
			  // made by the admin before the login, so the client loads them
			  [[, {created: sets}]] = await admin.call([['FieldSet/set', {create: {
				  r: {entity: 'Note', name: name + ' read', acl: {[personalGroup.id]: 10}},
				  w: {entity: 'Note', name: name + ' write', acl: {[personalGroup.id]: 30}}
			  }}, 's']]);

		const [[, {created: fields}]] = await admin.call([['Field/set', {create: {
			r: {fieldSetId: sets.r.id, name: 'E2E read only', databaseName: db.r, type: 'Text'},
			w: {fieldSetId: sets.w.id, name: 'E2E writable', databaseName: db.w, type: 'Text'}
		}}, 'f']]);
		expect(Object.keys(fields || {}).sort(), 'both fields created').toEqual(['r', 'w']);

		await login(page);

		// the user sees the levels the test is about
		const [[, {list: levels}]] = await jmap(page, [['FieldSet/get', {ids: [sets.r.id, sets.w.id], properties: ['id', 'permissionLevel']}, 'g']]);
		expect(Object.fromEntries(levels.map(s => [String(s.id), s.permissionLevel])))
			.toEqual({[sets.r.id]: 10, [sets.w.id]: 30});

		const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
			  [[, {created}]] = await jmap(page, [['Note/set', {create: {n: {name, noteBookId: bookId, content: '<p>n</p>'}}}, 's']]),
			  app      = await neuralLink.connectToApp('go'),
			  detailId = await openDetail(app, 'notes/note/' + created.n.id);

		await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();

		const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
			  dialog   = page.locator('#' + dialogId);

		// both sets come in one pass: once the writable one is there, the read-only one would be too
		await expect(dialog.locator(`input[name="customFields.${db.w}"]`)).toHaveCount(1, {timeout: 20000});
		await expect(dialog.locator(`input[name="customFields.${db.r}"]`)).toHaveCount(0);
		await expect(dialog).not.toContainText(name + ' read');

		await app.callMethod(dialogId, 'close');
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close')
	} finally {
		try {
			const [[, {ids}]] = await admin.call([['FieldSet/query', {filter: {entities: ['Note']}}, 'q']]),
				  [[, {list}]] = await admin.call([['FieldSet/get', {ids, properties: ['id', 'name']}, 'g']]),
				  destroy = list.filter(s => s.name.startsWith(name)).map(s => s.id);

			if (destroy.length) {
				const [[, {notDestroyed}]] = await admin.call([['FieldSet/set', {destroy}, 's']]);
				expect(notDestroyed, 'FieldSet left behind').toBeFalsy()
			}
		} finally {
			await admin.dispose()
		}
	}
});
