import {cleanUp, component, credentials, expect, jmap, login, openModule, records, test, until} from './neuralLink.mjs';

// GO.import and GO.export through the notes module's ⋮ menu (coverage card C10): a CSV import with the column mapping
// and its saved profile, a CSV export with the column choice and its presets. Driven like a user; the end state is
// read over JMAP. The JSON export and import of the same menu: notes e2e/notesGridBooks.spec.mjs.
const stamp  = Date.now(),
	  prefix = `e2e io ${stamp}`;

// put back after a test: the admin's notesSettings (checking a book saves it with "remember last items") and the
// alerts the test's import made
let restore = null;

test.afterEach(async ({page}) => {
	await restore?.();
	restore = null;
	await cleanUp(page, 'Note', 'name', prefix);
	await cleanUp(page, 'NoteBook', 'name', prefix);
	await cleanUp(page, 'ImportMapping', 'name', prefix, {filter: {entity: 'Note'}});
	await cleanUp(page, 'SpreadSheetExport', 'name', prefix, {filter: {entity: 'Note'}})
});

/**
 * A note book (JMAP) with notes; the notes module open with only that book checked
 * @returns {Promise<Object>} app, viewId, gridId, bookId
 */
async function openBook(page, neuralLink, notes = []) {
	// admin: an ImportMapping has no ACL, only an administrator may delete one (the profile's Delete, the clean-up)
	await login(page, credentials('admin_'));

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [{notesSettings}]}], [, {ids: [lastAlert]}]] = await jmap(page, [
			  ['User/get', {ids: [String(userId)], properties: ['notesSettings']}, 'u'],
			  ['Alert/query', {filter: {userId}, sort: [{property: 'id', isAscending: false}], limit: 1}, 'a']]);

	restore = async () => {
		const [[, {ids}]] = await jmap(page, [['Alert/query', {filter: {userId}}, 'a']]),
			  newer = ids.filter(id => Number(id) > Number(lastAlert || 0));

		await jmap(page, [['User/set', {update: {[String(userId)]: {notesSettings: {
			lastNoteBookIds  : notesSettings?.lastNoteBookIds ?? [],
			rememberLastItems: notesSettings?.rememberLastItems ?? false,
			defaultNoteBookId: notesSettings?.defaultNoteBookId ?? null,
			defaultType      : notesSettings?.defaultType ?? 'html'
		}}}}, 's'], ...newer.length ? [['Alert/set', {destroy: newer}, 'd']] : []])
	};

	const [[, {created}]] = await jmap(page, [['NoteBook/set', {create: {b: {name: prefix + ' book'}}}, 's']]),
		  bookId = created.b.id;

	notes.length && await jmap(page, [['Note/set', {create: Object.fromEntries(notes.map((name, i) =>
		['n' + i, {name, noteBookId: bookId, content: '<p>secret ' + i + '</p>'}]))}, 's']]);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');
	// only this book checked, by its check box: the import goes to it, the export takes its notes
	await until(async () => (await records(app, listId)).some(b => String(b.id) === String(bookId)), 'the new book in the list');
	for (const book of await records(app, listId)) {
		const want = String(book.id) === String(bookId),
			  has  = (await app.callMethod(listId, 'getCheckedIds')).map(String).includes(String(book.id));

		// the row of this book: its exact name
		want !== has && await page.locator(`#${listId} .neo-list-item`).filter({has: page.locator('.go-check-list-text',
			{hasText: new RegExp('^' + book.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$')})}).first().locator('.go-check').click()
	}
	await until(async () => JSON.stringify((await app.callMethod(listId, 'getCheckedIds')).map(String)) === JSON.stringify([String(bookId)]),
		'only the new book checked');

	return {app, viewId, bookId, gridId: await component(app, {reference: 'grid'}, {rootId: viewId})}
}

/** clicks ⋮ of the notes view, then the menu items `path` */
async function menu(page, app, viewId, ...path) {
	await page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: viewId})).click();
	for (const text of path) {
		await page.locator('.neo-menu-list:visible .neo-list-item').filter({hasText: text}).first().click()
	}
}

/** answers the open confirm dialog with a click on Yes or No */
async function answer(page, app, yes) {
	const dialogId = await component(app, {className: 'GO.view.ConfirmDialog'}),
		  button   = page.locator(`#${dialogId} button`).filter({hasText: yes ? 'Yes' : 'No'});

	await button.first().click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the confirm dialog to close')
}

/** the notes of the test on the server */
async function serverNotes(page) {
	const [, [, {list}]] = await jmap(page, [['Note/query', {filter: {text: prefix}}, 'q'],
		['Note/get', {'#ids': {resultOf: 'q', name: 'Note/query', path: '/ids'}, properties: ['name', 'content', 'noteBookId']}, 'g']]);

	return list.filter(n => n.name.startsWith(prefix)).sort((a, b) => a.name.localeCompare(b.name))
}

/** the test's saved profiles / presets on the server */
async function saved(page, entity) {
	const [, [, {list}]] = await jmap(page, [[entity + '/query', {filter: {entity: 'Note'}}, 'q'],
		[entity + '/get', {'#ids': {resultOf: 'q', name: entity + '/query', path: '/ids'}}, 'g']]);

	return list.filter(p => p.name.startsWith(prefix))
}

test('CSV import: the columns matched by name, a fixed value, the notes in the checked book; the column profile is found again and deleted', async ({neuralLink, page}) => {
	const {app, viewId, bookId} = await openBook(page, neuralLink),
		  // a header of its own: the checksum of the headers finds no profile of another run
		  csv = `Name,Content,e2e${stamp}\n${prefix} c1,hello,x\n${prefix} c2,world,y\n`;

	const chooseFile = async () => {
		await menu(page, app, viewId, 'Import');
		const fileDialogId = await component(app, {className: 'GO.import.ImportFileDialog'}),
			  choosing     = page.waitForEvent('filechooser');

		await expect(page.locator('#' + fileDialogId)).toContainText('.csv,.json,.xlsx');
		await page.locator('#' + await component(app, {reference: 'upload'}, {rootId: fileDialogId})).click();
		await (await choosing).setFiles({name: 'notes.csv', mimeType: 'text/csv', buffer: Buffer.from(csv)});

		// a CSV file goes on to the column mapping
		const dialogId = await component(app, {className: 'GO.import.CsvMappingDialog'}),
			  ref      = reference => component(app, {reference}, {rootId: dialogId});

		await until(async () => !(await app.queryComponent({id: fileDialogId}, ['id'])).length, 'the file dialog to close');
		await until(async () => !(await app.getComponent(await ref('importButton'), ['disabled'])).disabled, 'the mapping loaded');
		return {dialogId, ref, mapping: async () => app.callMethod(await ref('mapping'), 'getMapping')}
	};

	let {dialogId, ref, mapping} = await chooseFile();

	// a new file: matched by the column names, saved under the file's name unless renamed, the book is preset
	expect((await mapping()).name.csvIndex).toBe(0);
	expect((await mapping()).content.csvIndex).toBe(1);
	expect((await app.getComponent(await ref('saveName'), ['value'])).value).toBe('notes.csv');
	await expect(page.locator(`#${dialogId} select[data-path="noteBookId"]`)).toHaveCount(0);
	await expect(page.locator(`#${dialogId}`)).toContainText('Date format');

	// Content: "Fixed value" shows a text field, its text goes to every note
	await page.locator(`#${dialogId} select[data-path="content"]`).selectOption({label: 'Fixed value'});
	const fixed = page.locator(`#${dialogId} input.go-import-fixed[data-path="content"]`);
	await expect(fixed).toBeVisible();
	await fixed.fill('fixed text');
	await until(async () => (await mapping()).content.fixed === 'fixed text', 'the fixed value in the mapping');

	await page.locator('#' + await ref('saveName') + ' input').fill(`${prefix} profile`);
	await page.locator('#' + await ref('importButton')).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the mapping dialog to close');
	await expect(page.getByText('Importing is in progress in the background')).toBeVisible();

	// imported in the background (a CLI process)
	await until(async () => (await serverNotes(page)).length === 2, 'the imported notes on the server', 60000);
	expect((await serverNotes(page)).map(n => [n.name, n.content, String(n.noteBookId)]))
		.toEqual([[prefix + ' c1', 'fixed text', String(bookId)], [prefix + ' c2', 'fixed text', String(bookId)]]);

	const [profile] = await saved(page, 'ImportMapping');
	expect(profile.name).toBe(`${prefix} profile`);

	// the same headers: the saved profile with its fixed value
	({dialogId, ref, mapping} = await chooseFile());
	await until(async () => String(await app.callMethod(await ref('profile'), 'getSubmitValue')) === String(profile.id), 'the saved profile chosen');
	await until(async () => (await app.getComponent(await ref('saveName'), ['value'])).value === `${prefix} profile`, 'the profile name to save under');
	expect((await mapping()).content).toEqual({csvIndex: -1, fixed: 'fixed text'});
	await expect(page.locator(`#${dialogId} input.go-import-fixed[data-path="content"]`)).toHaveValue('fixed text');

	// Delete asks first: No keeps it, Yes deletes it and the combo lets go of it
	const deleteId = await ref('deleteProfile');
	await page.locator('#' + deleteId).click();
	await expect(page.locator('.neo-dialog').filter({hasText: `Are you sure you want to delete '${prefix} profile'?`})).toBeVisible();
	await answer(page, app, false);
	expect(await saved(page, 'ImportMapping')).toHaveLength(1);

	await page.locator('#' + deleteId).click();
	await answer(page, app, true);
	await until(async () => (await saved(page, 'ImportMapping')).length === 0, 'the profile deleted');
	await until(async () => (await app.callMethod(await ref('profile'), 'getSubmitValue') ?? null) === null &&
		(await app.getComponent(deleteId, ['disabled'])).disabled === true, 'the combo to let go of it');

	// Cancel imports nothing
	await page.locator(`#${dialogId} button`).filter({hasText: 'Cancel'}).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close');
	expect(await serverNotes(page)).toHaveLength(2)
});

test('CSV export: the checked columns only, saved as a preset that is applied next time and deleted', async ({neuralLink, page}) => {
	const {app, viewId, gridId} = await openBook(page, neuralLink, [prefix + ' x1', prefix + ' x2']);

	await until(async () => (await records(app, gridId)).length === 2, 'the two notes in the grid');

	const chooseColumns = async () => {
		await menu(page, app, viewId, 'Export', 'Comma Separated Values');

		const dialogId = await component(app, {className: 'GO.import.ColumnSelectDialog'}),
			  ref      = reference => component(app, {reference}, {rootId: dialogId}),
			  tableId  = await ref('columns'),
			  checked  = async () => (await app.getComponent(tableId, ['records'])).records.filter(r => r.checked).map(r => r.name);

		await until(async () => (await app.getComponent(tableId, ['records'])).records.length > 2, 'the columns');
		return {dialogId, ref, checked, button: text => page.locator(`#${dialogId} button`).filter({hasText: text}).first()}
	};

	let {dialogId, ref, checked, button} = await chooseColumns();

	// the columns by label; Select all / Deselect all
	const labels = (await app.getComponent(await ref('columns'), ['records'])).records.map(r => r.label);
	expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
	await button('Select all').click();
	await until(async () => (await checked()).length === labels.length, 'all checked');
	await button('Deselect all').click();
	await until(async () => (await checked()).length === 0, 'none checked');

	// Export without a column does nothing
	await button('Export').click();
	await expect(page.locator('#' + dialogId)).toBeVisible();

	// the name row's check box (Note/exportColumns has no label for it), saved as a preset
	await page.locator(`#${dialogId} .neo-grid-row`).filter({has: page.locator('.neo-grid-cell', {hasText: /^name$/})}).locator('.go-check-column').click();
	await until(async () => JSON.stringify(await checked()) === '["name"]', 'Name checked');
	await page.locator('#' + await ref('presetName') + ' input').fill(`${prefix} preset`);
	await page.locator(`#${dialogId} .go-column-select-save button`).click();
	await until(async () => (await saved(page, 'SpreadSheetExport')).length === 1, 'the preset on the server');
	const [preset] = await saved(page, 'SpreadSheetExport');
	expect(preset.columns).toEqual(['name']);

	// the same name again updates that preset with the checked columns
	await page.locator(`#${dialogId} .neo-grid-row`).filter({has: page.locator('.neo-grid-cell', {hasText: /^content$/})}).locator('.go-check-column').click();
	await page.locator(`#${dialogId} .go-column-select-save button`).click();
	await until(async () => JSON.stringify((await saved(page, 'SpreadSheetExport')).map(p => [p.id, [...p.columns].sort()])) ===
		JSON.stringify([[preset.id, ['content', 'name']]]), 'the preset updated, not a second one');
	await page.locator(`#${dialogId} .neo-grid-row`).filter({has: page.locator('.neo-grid-cell', {hasText: /^content$/})}).locator('.go-check-column').click();
	await until(async () => JSON.stringify(await checked()) === '["name"]', 'only name checked again');

	// Export: the file has the two notes and only the Name column
	const downloading = page.waitForEvent('download', {timeout: 90000});
	await button('Export').click();
	const download = await downloading,
		  text     = (await (await download.createReadStream()).toArray().then(c => Buffer.concat(c).toString('utf8'))).replace(/^\uFEFF/, ''),
		  lines    = text.trim().split(/\r?\n/);

	expect(download.suggestedFilename()).toMatch(/\.csv$/);
	expect(lines).toHaveLength(3);
	expect(lines.slice(1).map(l => l.replace(/"/g, '')).sort()).toEqual([prefix + ' x1', prefix + ' x2']);
	expect(text).not.toContain('secret');

	// next time the preset is applied; Delete asks, then removes it
	({dialogId, ref, checked, button} = await chooseColumns());
	// the user's first preset (this run's one, the clone has no other Note preset of the admin) is applied
	await until(async () => JSON.stringify((await checked()).sort()) === '["content","name"]', 'the preset applied');
	expect((await app.getComponent(await ref('presetName'), ['value'])).value).toBe(`${prefix} preset`);

	await page.locator('#' + await ref('deletePreset')).click();
	await answer(page, app, true);
	await until(async () => (await saved(page, 'SpreadSheetExport')).length === 0, 'the preset deleted');
	await until(async () => !(await app.getComponent(await ref('presetName'), ['value'])).value, 'the name emptied');

	// Cancel: no export
	await button('Cancel').click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close')
});
