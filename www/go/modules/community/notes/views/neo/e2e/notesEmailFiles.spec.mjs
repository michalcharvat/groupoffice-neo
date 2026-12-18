import {attachPageSharedAppWorker, cleanUp, component, expect, jmap, login, openDetail, test, until} from 'go-neo-e2e';

const name = `e2e emailfiles ${Date.now()}`,
	  file = 'e2e-email-files.txt';

// left behind by a failed run (its files folder goes with it)
test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

// Add link "+" → "E-mail files" (classic detail/AddButton, GO.email.openFolderTree): the files below the note's
// folder are picked and the composer opens with them attached
test('notes: E-mail files of the detail add menu attaches the picked file', async ({browser, neuralLink, page}) => {
	await login(page);

	const [, [, {list: [book]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {n: {name, noteBookId: book.id, content: ''}}}, 's']]),
		  noteId = created.n.id;

	// a file in the note's folder, stored as FilesPanel does (checkModelFolder, blob, processUploadQueue)
	const worker = await attachPageSharedAppWorker({browser, page});

	try {
		await worker.evaluate(async ({noteId, file}) => {
			const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href),
				  {files_folder_id} = await client.legacy('files/folder/checkModelFolder', {mustExist: 1, model: 'Note', id: noteId}),
				  blob = await client.upload(new File(['hello'], file, {type: 'text/plain'}));

			await client.legacy('files/folder/processUploadQueue', {upload: 1, destination_folder_id: files_folder_id,
				overwrite: 'yes', blobs: JSON.stringify([{id: blob.blobId, name: file}])})
		}, {noteId, file})
	} finally {
		await worker.close()
	}

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + noteId),
		  addId    = await component(app, {reference: 'addLinkButton'}, {rootId: detailId});

	await until(async () => !(await app.getComponent(addId, ['disabled'])).disabled, 'the add button enabled');
	await page.locator('#' + addId).click();
	await page.locator('.go-menu').getByText('E-mail files', {exact: true}).click();

	const dialogId = await component(app, {className: 'GO.legacy.files.view.SelectFilesDialog'}),
		  treeId   = await component(app, {className: 'GO.legacy.files.view.TreePanel'}, {rootId: dialogId});

	await app.callMethod(treeId, 'loadPromise.then');

	const dialog = page.locator('#' + dialogId),
		  row    = dialog.getByRole('listitem').filter({hasText: file});

	await row.getByRole('checkbox').click();
	await until(async () => (await app.callMethod(treeId, 'getChecked')).some(n => n.text === file), 'the file checked');
	await dialog.getByRole('button', {name: 'Ok', exact: true}).click();

	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
		  fieldId    = await component(app, {reference: 'attachmentsField'}, {rootId: composerId});

	await until(async () => ((await app.getComponent(fieldId, ['value'])).value || []).some(a => a.name === file && a.from_file_storage
		// the folder path as email/message/send reads it (html_entity_decode)
		&& /^notes\/.+\/e2e-email-files\.txt$/.test(a.tmp_file)),
		'the file attached');

	// the sent message is linked to the note
	const linkId = await component(app, {reference: 'createLinkButton'}, {rootId: composerId});

	expect((await app.getComponent(linkId, ['links'])).links.map(l => [l.entity, String(l.entityId)])).toEqual([['Note', String(noteId)]]);

	await app.callMethod(composerId, 'close')
});
