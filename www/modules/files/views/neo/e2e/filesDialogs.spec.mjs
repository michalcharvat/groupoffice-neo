import {component, confirm, credentials, records, test, until} from 'go-neo-e2e';
import {answerPrompt, expect, listed, menuItem, openFiles, row, workFolder} from './filesHelpers.mjs';

// Folder properties (sharing, notify, comment) and file templates ("New" menu, "Manage templates").

const mounted = async (app, className) => (await app.queryComponent({className}, ['mounted'])).some(c => c.properties.mounted);

test('folder properties: rename, comment, notify with the subfolders question, sharing on and off', async ({browser, neuralLink, page}) => {
	test.setTimeout(150000);
	const f = await openFiles({browser, neuralLink, page}),
		  {app, viewId, gridId, homeId, legacy, worker} = f,
		  work = await workFolder(legacy, homeId, 'fprops'),
		  load = async () => (await legacy('files/folder/load', {id: work.id})).data,
		  open = async () => {
			  await (await row(page, app, gridId, 'd:' + work.id)).click({button: 'right'});
			  await menuItem(page, 'Properties').click();
			  return component(app, {className: 'GO.legacy.files.view.FolderPropertiesDialog'})
		  },
		  save = async dialogId => {
			  await page.locator('#' + dialogId).getByRole('button', {name: 'Save'}).click()
		  },
		  // a check box like a user: its label
		  check = async (dialogId, label) => page.locator('#' + dialogId).getByText(label, {exact: true}).click();

	try {
		await app.callMethod(viewId, 'refresh');
		await listed(app, gridId, work.name);

		// name and comment; "Notify me" asks about the subfolders, Yes = recursive
		let dialogId = await open();
		const nameId = await component(app, {name: 'name'}, {rootId: dialogId}),
			  noteId = await component(app, {name: 'comment'}, {rootId: dialogId});
		await until(async () => (await app.getComponent(nameId, ['value'])).value === work.name, 'the folder name');
		await page.locator(`#${nameId} input`).fill(work.name + '-x');
		await page.locator(`#${noteId} textarea`).fill('folder note');
		await until(async () => (await app.getComponent(noteId, ['value'])).value === 'folder note', 'the typed comment');
		await check(dialogId, 'Notify me about changes in this folder');
		await save(dialogId);
		const askId = await component(app, {className: 'GO.view.ConfirmDialog'});
		await expect(page.locator('#' + askId)).toContainText('Do you want to apply this to all the subfolders?');
		await confirm(app);
		await until(async () => !await mounted(app, 'GO.legacy.files.view.FolderPropertiesDialog'), 'saved');
		expect(await load()).toMatchObject({name: work.name + '-x', comment: 'folder note'});
		expect(!!+(await load()).notify).toBe(true);
		work.name += '-x';

		// Activate sharing: the folder gets its own ACL, the dialog a Permissions tab
		dialogId = await open();
		await check(dialogId, 'Activate sharing');
		await save(dialogId);
		await until(async () => +(await load()).acl_id > 0, 'the folder shared');
		await until(async () => !await mounted(app, 'GO.legacy.files.view.FolderPropertiesDialog'), 'closed');

		dialogId = await open();
		await expect(page.locator('#' + dialogId).getByText('Permissions', {exact: true})).toBeVisible();
		await page.locator('#' + dialogId).getByText('Permissions', {exact: true}).click();
		const shareId = await component(app, {reference: 'sharePanel'}, {rootId: dialogId});
		await until(async () => (await app.getComponent(shareId, ['aclId'])).aclId, 'the share panel of the folder ACL');

		// sharing off asks first: No keeps the dialog and the ACL, Yes removes it
		await page.locator(`#${dialogId} .neo-tab-header-button`, {hasText: 'Properties'}).click();
		await check(dialogId, 'Activate sharing');
		await save(dialogId);
		await confirm(app, false);
		expect(await mounted(app, 'GO.legacy.files.view.FolderPropertiesDialog')).toBe(true);
		expect(+(await load()).acl_id).toBeGreaterThan(0);
		await save(dialogId);
		await confirm(app, true);
		await until(async () => !+(await load()).acl_id, 'sharing stopped');
	} finally {
		await work.remove();
		await worker.close()
	}
});

test('templates: manage, the New menu, a new file from a template, delete', async ({browser, context, neuralLink, page}) => {
	test.setTimeout(150000);
	// "Manage templates" is for module managers
	const f = await openFiles({browser, neuralLink, page}, credentials('admin_')),
		  {app, viewId, gridId, homeId, legacy, worker} = f,
		  name = 'e2e tpl ' + Date.now(),
		  newButton = await component(app, {reference: 'newFolderButton'}, {rootId: viewId}),
		  openNew = async () => page.locator('#' + newButton).click(),
		  templates = async () => (await legacy('files/template/store', {limit: 0})).results.filter(r => r.name === name),
		  work = await workFolder(legacy, homeId, 'tpl');

	try {
		await app.callMethod(viewId, 'openFolder', [work.id]);
		await until(async () => (await app.getComponent(viewId, ['folderId'])).folderId === work.id, 'the work folder');

		// New → Manage templates → Add: without a file the dialog refuses, with one it saves
		await openNew();
		await menuItem(page, 'Manage templates').click();
		const winId = await component(app, {className: 'GO.legacy.files.view.TemplatesWindow'});
		await page.locator('#' + winId).getByRole('button', {name: 'Add'}).click();
		const dialogId = await component(app, {className: 'GO.legacy.files.view.TemplateDialog'}),
			  nameId   = await component(app, {name: 'name'}, {rootId: dialogId});
		await page.locator(`#${nameId} input`).fill(name);
		await until(async () => (await app.getComponent(nameId, ['value'])).value === name, 'the typed name');
		await page.locator('#' + dialogId).getByRole('button', {name: 'Save'}).click();
		await expect(page.locator('#' + dialogId)).toContainText('Choose a file to upload');
		await page.locator(`#${dialogId} input[type=file]`).setInputFiles({name: 'letter.txt', mimeType: 'text/plain', buffer: Buffer.from('Dear reader')});
		await expect(page.locator('#' + dialogId)).toContainText('letter.txt');
		await page.locator('#' + dialogId).getByRole('button', {name: 'Save'}).click();
		await until(async () => (await templates()).length === 1, 'the template on the server');
		const tplGrid = await component(app, {reference: 'grid'}, {rootId: winId});
		await until(async () => (await records(app, tplGrid)).some(r => r.name === name), 'the template listed');

		// a double click opens it again: its Permissions tab and "Download template"
		const index = (await records(app, tplGrid)).findIndex(r => r.name === name);
		await page.locator(`#${tplGrid} [role=row][data-row-id="${index}"]`).dblclick();
		const editId = await until(async () => (await app.queryComponent({className: 'GO.legacy.files.view.TemplateDialog'}, ['mounted'])).find(c => c.properties.mounted)?.id, 'the template dialog');
		await expect(page.locator('#' + editId).getByText('Permissions', {exact: true})).toBeVisible();
		await expect(page.locator('#' + editId).getByRole('button', {name: 'Download template'})).toBeVisible();
		await app.callMethod(editId, 'close');
		await app.callMethod(winId, 'close');

		// the New menu offers it; a file from it is created in the folder and opened
		await openNew();
		await menuItem(page, name).click();
		const opened = context.waitForEvent('page', {timeout: 30000}).catch(() => null);
		await answerPrompt(page, app, 'from template');
		await listed(app, gridId, 'from template.txt');
		expect(await opened, 'the new file opened with its handler').not.toBeNull();
		await Promise.all(context.pages().filter(p => p !== page).map(p => p.close()));

		// delete it in Manage templates: gone from the server and from the New menu
		await openNew();
		await menuItem(page, 'Manage templates').click();
		const win2 = await component(app, {className: 'GO.legacy.files.view.TemplatesWindow'}),
			  grid2 = await component(app, {reference: 'grid'}, {rootId: win2});
		await until(async () => (await records(app, grid2)).some(r => r.name === name), 'listed again');
		const i2 = (await records(app, grid2)).findIndex(r => r.name === name);
		await page.locator(`#${grid2} [role=row][data-row-id="${i2}"]`).click();
		await until(async () => (await app.callMethod(grid2, 'getSelectedRecords')).map(r => r.name).join() === name, 'the template selected');
		await page.locator('#' + await component(app, {reference: 'deleteButton'}, {rootId: win2})).click();
		await confirm(app);
		await until(async () => !(await templates()).length, 'the template deleted');
		await app.callMethod(win2, 'close');
		await openNew();
		await expect(menuItem(page, 'Folder')).toBeVisible();
		await expect(menuItem(page, name)).toHaveCount(0);
		await page.keyboard.press('Escape');
	} finally {
		const left = await templates();
		left.length && await legacy('files/template/store', {delete_keys: JSON.stringify(left.map(t => t.id))});
		await work.remove();
		await worker.close()
	}
});
