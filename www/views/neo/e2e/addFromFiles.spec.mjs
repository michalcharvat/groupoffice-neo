import {attachPageSharedAppWorker, cleanUp, component, expect, jmap, login, openModule, test, until} from './neuralLink.mjs';

// "Add from GroupOffice" (ExtJS AttachmentsField upload menu, HtmlEditorImageInsert): files picked in the files
// module become blobs, as attachments or as images in the text. The files sit in the folder of a note.
const name = `e2e addfromfiles ${Date.now()}`,
	  png  = 'e2e-add-from-files.png',
	  txt  = 'e2e-add-from-files.txt',
	  // a 1x1 PNG
	  pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

/**
 * A note whose files folder holds the PNG and the text file
 * @returns {Promise<String>} the folder id
 */
async function noteFolderWithFiles(browser, page) {
	const [, [, {list: [book]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {n: {name, noteBookId: book.id, content: ''}}}, 's']]),
		  worker = await attachPageSharedAppWorker({browser, page});

	try {
		return await worker.evaluate(async ({noteId, png, txt, pngBase64}) => {
			const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href),
				  {files_folder_id} = await client.legacy('files/folder/checkModelFolder', {mustExist: 1, model: 'Note', id: noteId}),
				  bytes = Uint8Array.from(atob(pngBase64), c => c.charCodeAt(0)),
				  blobs = [await client.upload(new File([bytes], png, {type: 'image/png'})),
					  await client.upload(new File(['hello'], txt, {type: 'text/plain'}))];

			await client.legacy('files/folder/processUploadQueue', {upload: 1, destination_folder_id: files_folder_id,
				overwrite: 'yes', blobs: JSON.stringify([{id: blobs[0].blobId, name: png}, {id: blobs[1].blobId, name: txt}])});
			return String(files_folder_id)
		}, {noteId: created.n.id, png, txt, pngBase64})
	} finally {
		await worker.close()
	}
}

/**
 * In the open SelectFilesDialog: opens the folder, checks the files and presses Ok
 */
async function pickFiles(app, page, folderId, files) {
	const dialogId = await component(app, {className: 'GO.legacy.files.view.SelectFilesDialog'}),
		  treeId   = await component(app, {className: 'GO.legacy.files.view.TreePanel'}, {rootId: dialogId}),
		  dialog   = page.locator('#' + dialogId);

	await app.callMethod(treeId, 'loadPromise.then');
	// shortcut: the tree starts at the note's folder instead of a walk down Shared/notes/<book>
	await app.callMethod(treeId, 'set', [{rootFolderId: folderId}]);
	await app.callMethod(treeId, 'reload');
	await until(async () => (await dialog.getByRole('listitem').filter({hasText: files[0]}).count()) > 0, 'the folder\'s files listed');

	for (const file of files) {
		await dialog.getByRole('listitem').filter({hasText: file}).getByRole('checkbox').click()
	}

	await until(async () => (await app.callMethod(treeId, 'getChecked')).filter(n => files.includes(n.text)).length === files.length,
		'the files checked');
	await dialog.getByRole('button', {name: 'Ok', exact: true}).click()
}

async function newNoteDialog(app, page) {
	const viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();
	return component(app, {className: 'GO.community.notes.view.NoteDialog'})
}

test('AttachmentsField: "Add from GroupOffice" attaches blobs of the files picked in Files', async ({browser, neuralLink, page}) => {
	await login(page);

	const folderId = await noteFolderWithFiles(browser, page),
		  app      = await neuralLink.connectToApp('go'),
		  dialogId = await newNoteDialog(app, page),
		  tabId    = await component(app, {reference: 'generalTab'}, {rootId: dialogId});

	try {
		await app.createComponent(tabId, {className: 'GO.form.AttachmentsField', reference: 'e2eAttachments', flex: 'none'});

		const fieldId = await component(app, {reference: 'e2eAttachments'}, {rootId: dialogId}),
			  button  = page.locator(`#${fieldId} button[data-action="files"]`);

		await expect(button).toBeVisible();
		await button.click();
		await pickFiles(app, page, folderId, [png, txt]);

		await until(async () => {
			const value = (await app.getComponent(fieldId, ['value'])).value || [];
			return value.length === 2 && value.every(a => /^[a-f0-9]{40}$/.test(a.blobId) && a.attachment === true)
				&& value.map(a => a.name).sort().join() === [png, txt].sort().join()
		}, 'both files attached as blobs');
		await expect(page.locator(`#${fieldId} .go-attachmentsfield-chip`)).toHaveCount(2)
	} finally {
		await app.callMethod(dialogId, 'close', [false])
	}
});

test('HtmlEditor: "Add from GroupOffice" inserts the picked images as blob images', async ({browser, neuralLink, page}) => {
	await login(page);

	const folderId = await noteFolderWithFiles(browser, page),
		  app      = await neuralLink.connectToApp('go'),
		  dialogId = await newNoteDialog(app, page),
		  editorId = await component(app, {reference: 'content'}, {rootId: dialogId});

	try {
		const button = page.locator(`#${editorId} [data-cmd="imageFromFiles"]`);

		await expect(button).toBeVisible();
		await page.locator(`#${editorId} [contenteditable]`).first().click();
		await button.click();
		// the text file is no image: left out
		await pickFiles(app, page, folderId, [png, txt]);

		const img = page.locator(`#${editorId} [contenteditable] img[data-blob-id]`);

		await expect(img).toHaveCount(1);
		await expect(img).toHaveAttribute('alt', png);
		// the image loads from the blob
		await until(async () => img.evaluate(el => el.complete && el.naturalWidth === 1), 'the image loaded');
		await until(async () => /<img[^>]+data-blob-id="[a-f0-9]{40}"/.test((await app.getComponent(editorId, ['value'])).value || ''),
			'the field value has the blob image')
	} finally {
		await app.callMethod(dialogId, 'close', [false])
	}
});
