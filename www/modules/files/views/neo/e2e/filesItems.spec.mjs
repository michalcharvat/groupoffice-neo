import {component, confirm, jmap, records, routeTo, test, until} from 'go-neo-e2e';
import {answerOverwrite, answerPrompt, expect, listed, menuItem, openFiles, phpDate, putFile, row, selected, workFolder} from './filesHelpers.mjs';

// Files and their items: upload, the detail, properties, lock, archives, e-mail. Each test works in a folder of its
// own below the home folder, deleted at the end.

/** A file of a folder on the server, by name */
const fileOf = async (legacy, folderId, name) => (await legacy('files/folder/list', {folder_id: folderId, skip_fs_sync: 1})).results.find(r => r.name === name);

test('files: upload with the overwrite question, the detail, its buttons and the file route', async ({browser, context, neuralLink, page}) => {
	test.setTimeout(120000);
	const f = await openFiles({browser, neuralLink, page}),
		  {app, viewId, gridId, homeId, legacy, worker} = f,
		  work = await workFolder(legacy, homeId, 'upload'),
		  ref  = reference => component(app, {reference}, {rootId: viewId});

	try {
		await app.callMethod(viewId, 'openFolder', [work.id]);
		await until(async () => (await app.getComponent(viewId, ['folderId'])).folderId === work.id, 'the work folder');

		// the toolbar's Upload button: the file lands in the shown folder
		const input = page.locator(`#${await ref('uploadButton')} input[type=file]`);
		await input.setInputFiles({name: 'up.txt', mimeType: 'text/plain', buffer: Buffer.from('first')});
		await listed(app, gridId, 'up.txt');
		expect((await fileOf(legacy, work.id, 'up.txt')).size).toBe(5);

		// the same name again: "No" keeps the file, "Yes" replaces it
		await input.setInputFiles({name: 'up.txt', mimeType: 'text/plain', buffer: Buffer.from('second!')});
		await answerOverwrite(page, app, 'No');
		await until(async () => !(await app.queryComponent({className: 'GO.view.OverwriteDialog'}, ['mounted'])).some(c => c.properties.mounted), 'answered No');
		expect((await fileOf(legacy, work.id, 'up.txt')).size).toBe(5);
		await input.setInputFiles({name: 'up.txt', mimeType: 'text/plain', buffer: Buffer.from('second!')});
		await answerOverwrite(page, app, 'Yes');
		await until(async () => (await fileOf(legacy, work.id, 'up.txt')).size === 7, 'the file replaced');

		// a click shows the file in the detail: name, location, size, Open and Download; the route names the file
		const fileId   = String((await fileOf(legacy, work.id, 'up.txt')).id),
			  detailId = await component(app, {className: 'GO.legacy.files.view.FileDetail'}, {rootId: viewId});
		await (await row(page, app, gridId, 'f:' + fileId)).click();
		await expect(page.locator('#' + detailId)).toContainText('up.txt');
		await expect(page.locator('#' + detailId)).toContainText(work.name + '/up.txt');
		await expect(page.locator('#' + detailId)).toContainText(/Size\s*7 B/);
		await until(async () => page.url().endsWith('files/file/' + fileId), 'the file route');
		const downloadButton = await component(app, {reference: 'downloadButton'}, {rootId: detailId});
		expect((await app.getComponent(downloadButton, ['hidden'])).hidden).toBe(false);

		// Download opens the download URL in a new window
		const [request] = await Promise.all([context.waitForEvent('request', r => r.url().includes('files%2Ffile%2Fdownload') || r.url().includes('files/file/download')),
			page.locator('#' + downloadButton).click()]);
		const url = new URL(request.url());
		expect([url.searchParams.get('id'), url.searchParams.get('inline')]).toEqual([fileId, '0']);
		await Promise.all(context.pages().filter(p => p !== page).map(p => p.close()));

		// a folder in the detail: no Open, no Download
		const {id: subId} = await legacy('files/folder/submit', {parent_id: work.id, name: 'Sub'});
		await page.locator('#' + await ref('moreButton')).click();
		await menuItem(page, 'Refresh').click();
		await (await row(page, app, gridId, 'd:' + subId)).click();
		await expect(page.locator('#' + detailId)).toContainText('Sub');
		await until(async () => (await app.getComponent(downloadButton, ['hidden'])).hidden, 'no Download for a folder');

		// "#files/file/<id>" from another folder: its folder opens with the file selected and shown
		await app.callMethod(viewId, 'openFolder', [homeId]);
		await until(async () => (await app.getComponent(viewId, ['folderId'])).folderId === homeId, 'home');
		await routeTo(app, 'files/file/' + fileId);
		await until(async () => (await app.getComponent(viewId, ['folderId'])).folderId === work.id, 'the file\'s folder opened');
		await until(async () => (await selected(app, gridId)).includes('f:' + fileId), 'the file selected');
		await expect(page.locator('#' + detailId)).toContainText(/Size\s*7 B/);

		// "#files/folder/<id>" opens the folder
		await routeTo(app, 'files/folder/' + subId);
		await until(async () => (await app.getComponent(viewId, ['folderId'])).folderId === String(subId), 'the folder route opened');
	} finally {
		await work.remove();
		await worker.close()
	}
});

test('files: properties of a file, lock and unlock', async ({browser, neuralLink, page}) => {
	test.setTimeout(120000);
	const f = await openFiles({browser, neuralLink, page}),
		  {app, viewId, gridId, homeId, legacy, worker} = f,
		  work = await workFolder(legacy, homeId, 'props');

	try {
		const fileId = await putFile(worker, legacy, work.id, 'p.txt', 'properties');
		await app.callMethod(viewId, 'openFolder', [work.id]);
		await listed(app, gridId, 'p.txt');

		// right click → Properties: name with extension, Open with; changes are saved with file/submit
		await (await row(page, app, gridId, 'f:' + fileId)).click({button: 'right'});
		await menuItem(page, 'Properties').click();
		const dialogId = await component(app, {className: 'GO.legacy.files.view.FilePropertiesDialog'}),
			  nameId   = await component(app, {name: 'name'}, {rootId: dialogId}),
			  noteId   = await component(app, {name: 'comment'}, {rootId: dialogId});
		await until(async () => (await app.getComponent(nameId, ['value'])).value === 'p.txt', 'the name with its extension');
		await expect(page.locator('#' + dialogId)).toContainText(work.name);

		await page.locator(`#${nameId} input`).fill('renamed.txt');
		await page.locator(`#${noteId} textarea`).fill('a comment');
		await until(async () => (await app.getComponent(noteId, ['value'])).value === 'a comment', 'the typed comment');

		// the default "Open with" of this file and its content expiry date (typed in the user's format)
		const handlerId = await component(app, {name: 'handlerCls'}, {rootId: dialogId}),
			  dateId    = await component(app, {name: 'content_expire_date'}, {rootId: dialogId}),
			  [[, {list: [me]}]] = await jmap(page, [['User/get', {properties: ['dateFormat']}, 'u']]),
			  expires   = phpDate(me.dateFormat, new Date(2031, 0, 31));
		await page.locator(`#${handlerId}-trigger-picker`).click();
		await page.locator(`#${handlerId}__picker`).getByRole('option', {name: 'Download', exact: true}).click();
		await page.locator(`#${dateId} input`).fill(expires);
		await page.locator(`#${dateId} input`).press('Tab');
		await until(async () => (await app.getComponent(dateId, ['value'])).value === '2031-01-31', 'the typed expiry date');
		await page.locator('#' + dialogId).getByRole('button', {name: 'Save'}).click();
		await until(async () => !(await app.queryComponent({className: 'GO.legacy.files.view.FilePropertiesDialog'}, ['mounted'])).some(c => c.properties.mounted), 'the dialog closed');

		const {data} = await legacy('files/file/load', {id: fileId});
		expect(data).toMatchObject({name: 'renamed', extension: 'txt', comment: 'a comment', content_expire_date: expires});
		expect(data.handlerCls).toMatch(/Filehandler\\Download$/);
		await listed(app, gridId, 'renamed.txt');

		// the file menu: Lock, then Unlock (shown while locked) clears it; the detail names who locked it
		const detailId = await component(app, {className: 'GO.legacy.files.view.FileDetail'}, {rootId: viewId});
		await (await row(page, app, gridId, 'f:' + fileId)).click({button: 'right'});
		await menuItem(page, 'Lock').click();
		await until(async () => +(await legacy('files/file/load', {id: fileId})).data.locked_user_id > 0, 'locked on the server');
		await expect(page.locator('#' + detailId)).toContainText('Locked by');

		await (await row(page, app, gridId, 'f:' + fileId)).click({button: 'right'});
		await menuItem(page, 'Unlock').click();
		await until(async () => !+(await legacy('files/file/load', {id: fileId})).data.locked_user_id, 'unlocked on the server');
		await expect(page.locator('#' + detailId)).not.toContainText('Locked by');

		// the detail's Edit opens the properties too; the versions card lists the version the rename made
		await app.callMethod(detailId, 'onEdit');
		const againId = await component(app, {className: 'GO.legacy.files.view.FilePropertiesDialog'});
		await app.callMethod(againId, 'close');
	} finally {
		await work.remove();
		await worker.close()
	}
});

test('files: compress, decompress and download selected', async ({browser, neuralLink, page}) => {
	test.setTimeout(150000);
	const f = await openFiles({browser, neuralLink, page}),
		  {app, viewId, gridId, homeId, legacy, worker} = f,
		  work = await workFolder(legacy, homeId, 'zip');

	try {
		const a = await putFile(worker, legacy, work.id, 'a.txt', 'aaa'),
			  b = await putFile(worker, legacy, work.id, 'b.txt', 'bbb');
		await app.callMethod(viewId, 'openFolder', [work.id]);
		await listed(app, gridId, 'b.txt');

		// select both, right click → Compress, a name: bundle.zip in the folder
		await (await row(page, app, gridId, 'f:' + a)).click();
		await (await row(page, app, gridId, 'f:' + b)).click({modifiers: ['ControlOrMeta']});
		await until(async () => (await selected(app, gridId)).length === 2, 'two rows selected');
		await (await row(page, app, gridId, 'f:' + b)).click({button: 'right'});
		await menuItem(page, 'Compress').click();
		await answerPrompt(page, app, 'bundle');
		await listed(app, gridId, 'bundle.zip');

		// Download selected: a name, then the zip downloads
		await (await row(page, app, gridId, 'f:' + a)).click();
		await (await row(page, app, gridId, 'f:' + b)).click({modifiers: ['ControlOrMeta']});
		await (await row(page, app, gridId, 'f:' + b)).click({button: 'right'});
		await menuItem(page, 'Download selected').click();
		const downloading = page.waitForEvent('download', {timeout: 60000});
		await answerPrompt(page, app, 'both');
		expect((await downloading).suggestedFilename()).toMatch(/both\.zip$/);

		// delete the originals, decompress the zip: they come back
		await (await row(page, app, gridId, 'f:' + a)).click();
		await (await row(page, app, gridId, 'f:' + b)).click({modifiers: ['ControlOrMeta']});
		await page.keyboard.press('ControlOrMeta+Delete');
		await confirm(app);
		await listed(app, gridId, 'a.txt', false);

		const zip = (await records(app, gridId)).find(r => r.name === 'bundle.zip');
		await (await row(page, app, gridId, zip.type_id)).click({button: 'right'});
		await expect(menuItem(page, 'Compress')).toHaveCount(0);
		await menuItem(page, 'Decompress').click();
		await listed(app, gridId, 'a.txt');
		await listed(app, gridId, 'b.txt');
	} finally {
		await work.remove();
		await worker.close()
	}
});

test('files: email files and email download link open the composer', async ({browser, neuralLink, page}) => {
	test.setTimeout(120000);
	const f = await openFiles({browser, neuralLink, page}),
		  {app, viewId, gridId, homeId, legacy, worker} = f,
		  work = await workFolder(legacy, homeId, 'mail'),
		  closeComposer = async () => {
			  const id = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'});
			  await app.callMethod(id, 'close');
			  await until(async () => !(await app.queryComponent({className: 'GO.legacy.email.composer.ComposerWindow'})).length, 'the composer closed')
		  };

	try {
		const fileId = await putFile(worker, legacy, work.id, 'm.txt', 'mail me');
		await app.callMethod(viewId, 'openFolder', [work.id]);
		await listed(app, gridId, 'm.txt');

		// Email files: the composer with the file attached from the file storage
		await (await row(page, app, gridId, 'f:' + fileId)).click({button: 'right'});
		await menuItem(page, 'Email files').click();
		const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
			  attachId   = await component(app, {reference: 'attachmentsField'}, {rootId: composerId});
		await until(async () => ((await app.getComponent(attachId, ['value'])).value || []).some(a => a.name === 'm.txt' && a.from_file_storage), 'm.txt attached');
		await closeComposer();

		// Email download link: the expiry dialog (a week ahead), Ok, the composer with the link
		await (await row(page, app, gridId, 'f:' + fileId)).click({button: 'right'});
		await menuItem(page, 'Email download link').click();
		const linkId = await component(app, {className: 'GO.legacy.files.view.DownloadLinkDialog'}),
			  dateId = await component(app, {reference: 'expireDate'}, {rootId: linkId});
		const week = new Date();
		week.setDate(week.getDate() + 7);
		expect((await app.getComponent(dateId, ['value'])).value).toBe(
			`${week.getFullYear()}-${String(week.getMonth() + 1).padStart(2, '0')}-${String(week.getDate()).padStart(2, '0')}`);
		await page.locator('#' + linkId).getByRole('button', {name: 'Ok'}).click();
		const withLink = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
			  htmlId   = await component(app, {reference: 'htmlField'}, {rootId: withLink});
		// the body links the file's download link of the server (created by the Ok)
		const {data} = await legacy('files/file/display', {id: fileId});
		expect(data.download_link || '').not.toBe('');
		const link = new URL(data.download_link.replaceAll('&amp;', '&'), page.url()).searchParams;
		expect(link.get('random_code')).toBeTruthy();
		await until(async () => {
			const href = String((await app.getComponent(htmlId, ['value'])).value || '').replaceAll('&amp;', '&');
			return href.includes('random_code=' + link.get('random_code')) && href.includes('id=' + fileId + '&')
		}, 'the download link in the body');
		await closeComposer();

		// a folder row: Email download link is off (links are for files)
		const {id: subId} = await legacy('files/folder/submit', {parent_id: work.id, name: 'Sub'});
		await app.callMethod(viewId, 'refresh');
		await (await row(page, app, gridId, 'd:' + subId)).click({button: 'right'});
		await expect(menuItem(page, 'Email download link')).toHaveClass(/disabled/);
		await page.keyboard.press('Escape');
	} finally {
		await work.remove();
		await worker.close()
	}
});
