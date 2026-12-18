import {component, confirm, records, searchToolbar, test, until} from 'go-neo-e2e';
import {answerOverwrite, answerPrompt, expect, listed, menuItem, openFiles, putFile, row, selected, workFolder} from './filesHelpers.mjs';

// Every test works in a folder of its own below the user's home folder, deleted at the end (also from the trash).

/** Names in a folder on the server */
const names = async (legacy, folderId) => (await legacy('files/folder/list', {folder_id: folderId, skip_fs_sync: 1})).results.map(r => r.name);

test('folders: refresh, open, new folder, rename, up, tree menu and favorites', async ({browser, neuralLink, page}) => {
	test.setTimeout(120000);
	const f = await openFiles({browser, neuralLink, page}),
		  {app, viewId, gridId, homeId, legacy} = f,
		  work = await workFolder(legacy, homeId, 'folders'),
		  ref  = reference => component(app, {reference}, {rootId: viewId}),
		  shown = async () => (await app.getComponent(viewId, ['folderId'])).folderId;

	try {
		// ⋮ → Refresh lists the folder the server got meanwhile
		await page.locator('#' + await ref('moreButton')).click();
		await menuItem(page, 'Refresh').click();
		await listed(app, gridId, work.name);

		// a double click opens a folder: title, path and count, up enabled, the route
		await (await row(page, app, gridId, 'd:' + work.id)).dblclick();
		await until(async () => await shown() === work.id, 'the work folder shown');
		const titleId = await ref('tableTitle');
		await until(async () => {
			const {title, subtitle} = await app.getComponent(titleId, ['title', 'subtitle']);
			return title === work.name && /0 items$/.test(subtitle)
		}, 'the folder title and "0 items"');
		await until(async () => !(await app.getComponent(await ref('upButton'), ['disabled'])).disabled, 'up enabled');
		await until(async () => page.url().endsWith('files/folder/' + work.id), 'the folder route');
		expect(await app.getComponent(gridId, ['emptyText'])).toMatchObject({emptyText: 'Drop files here'});

		// New → Folder asks a name: an invalid one is refused, a valid one is created and selected
		await page.locator('#' + await ref('newFolderButton')).click();
		await menuItem(page, 'Folder').click();
		const promptId = await answerPrompt(page, app, 'a/b');
		await expect(page.locator('#' + promptId)).toContainText('Invalid file or folder name');
		await answerPrompt(page, app, 'Sub A');
		await listed(app, gridId, 'Sub A');
		expect(await names(legacy, work.id)).toEqual(['Sub A']);
		const subId = String((await records(app, gridId)).find(r => r.name === 'Sub A').id);
		await until(async () => (await selected(app, gridId)).includes('d:' + subId), 'the new folder selected');

		// right click → Rename
		await (await row(page, app, gridId, 'd:' + subId)).click({button: 'right'});
		await menuItem(page, 'Rename').click();
		await answerPrompt(page, app, 'Sub B');
		await listed(app, gridId, 'Sub B');
		expect(await names(legacy, work.id)).toEqual(['Sub B']);

		// into it and up again
		await (await row(page, app, gridId, 'd:' + subId)).dblclick();
		await until(async () => await shown() === subId, 'the subfolder shown');
		// up waits for the subfolder's own parent (with the work folder's, it went two levels up)
		await until(async () => !(await app.getComponent(await ref('upButton'), ['disabled'])).disabled, 'up enabled');
		await page.locator('#' + await ref('upButton')).click();
		await until(async () => await shown() === work.id, 'up: the work folder again');

		// the tree's menu of the work folder: New folder, Add to favorites
		const treeId = await component(app, {className: 'GO.legacy.files.view.TreePanel'}, {rootId: viewId}),
			  node   = page.locator(`#${treeId} .neo-list-item`, {hasText: work.name}).first();
		await app.callMethod(treeId, 'reveal', [work.id]);
		await expect(node).toBeVisible();
		await node.click({button: 'right'});
		await menuItem(page, 'New folder').click();
		await answerPrompt(page, app, 'From tree');
		await until(async () => (await names(legacy, work.id)).includes('From tree'), 'the tree menu folder on the server');
		await listed(app, gridId, 'From tree');

		const favId = await component(app, {className: 'GO.legacy.files.view.BookmarksGrid'}, {rootId: viewId}),
			  fav   = page.locator(`#${favId} .neo-list-item`, {hasText: work.name});
		await node.click({button: 'right'});
		await menuItem(page, 'Add to favorites').click();
		await expect(fav).toBeVisible();
		expect((await legacy('files/bookmark/store', {limit: 0})).results.map(r => String(r.folder_id))).toContain(work.id);
		expect((await app.getComponent(await ref('favoritesHeader'), ['hidden'])).hidden).toBe(false);

		// a click on the favorite opens it (from the home folder), a right click removes it
		await app.callMethod(viewId, 'openFolder', [homeId]);
		await until(async () => await shown() === homeId, 'home shown');
		await fav.click();
		await until(async () => await shown() === work.id, 'the favorite opened');
		await fav.click({button: 'right'});
		await menuItem(page, 'Remove favorite').click();
		await expect(fav).toHaveCount(0);
		expect((await legacy('files/bookmark/store', {limit: 0})).results.map(r => String(r.folder_id))).not.toContain(work.id);

		// the header "+" → Folder asks for a new folder in the shown one
		const topbarId = await component(app, {reference: 'header'});
		await page.locator(`#${topbarId} .go-header-button`, {hasText: /^add$/}).last().click();
		await page.locator('.go-menu').getByText('Folder', {exact: true}).click();
		await answerPrompt(page, app, 'Quick');
		await until(async () => (await names(legacy, work.id)).includes('Quick'), 'the header + folder on the server');
	} finally {
		await legacy('files/bookmark/delete', {folder_id: work.id}).catch(() => {});
		await work.remove();
		await f.worker.close()
	}
});

test('folders: copy, cut and paste with the overwrite question, drag a row onto a folder', async ({browser, neuralLink, page}) => {
	test.setTimeout(120000);
	const f = await openFiles({browser, neuralLink, page}),
		  {app, viewId, gridId, homeId, legacy, worker} = f,
		  work = await workFolder(legacy, homeId, 'paste'),
		  ref  = reference => component(app, {reference}, {rootId: viewId}),
		  more = async item => {
			  await page.locator('#' + await ref('moreButton')).click();
			  await menuItem(page, item).click()
		  };

	try {
		const {id: aId} = await legacy('files/folder/submit', {parent_id: work.id, name: 'A'}),
			  {id: bId} = await legacy('files/folder/submit', {parent_id: work.id, name: 'B'}),
			  fileId    = await putFile(worker, legacy, work.id, 'x.txt', 'paste me');

		await app.callMethod(viewId, 'openFolder', [work.id]);
		await listed(app, gridId, 'x.txt');

		// select x.txt, ⋮ → Copy, into A, ⋮ → Paste
		await (await row(page, app, gridId, 'f:' + fileId)).click();
		await more('Copy');
		await (await row(page, app, gridId, 'd:' + aId)).dblclick();
		await until(async () => (await app.getComponent(viewId, ['folderId'])).folderId === String(aId), 'A shown');
		await more('Paste');
		await listed(app, gridId, 'x.txt');
		expect(await names(legacy, aId)).toEqual(['x.txt']);

		// pasting it again over other bytes: the server asks, "Yes" overwrites, one file stays with the copied bytes
		const sizeInA = async () => (await legacy('files/folder/list', {folder_id: aId, skip_fs_sync: 1})).results.find(r => r.name === 'x.txt')?.size;
		await putFile(worker, legacy, aId, 'x.txt', 'other');
		expect(await sizeInA()).toBe('other'.length);
		await more('Paste');
		await answerOverwrite(page, app, 'Yes');
		await until(async () => !(await app.queryComponent({className: 'GO.view.OverwriteDialog'}, ['mounted'])).some(c => c.properties.mounted), 'the question answered');
		await until(async () => await sizeInA() === 'paste me'.length, 'x.txt overwritten by the copy');
		expect(await names(legacy, aId)).toEqual(['x.txt']);

		// back up: right click x.txt → Cut, right click folder B → Paste moves it
		await page.locator('#' + await ref('upButton')).click();
		await listed(app, gridId, 'x.txt');
		await (await row(page, app, gridId, 'f:' + fileId)).click({button: 'right'});
		await menuItem(page, 'Cut').click();
		await (await row(page, app, gridId, 'd:' + bId)).click({button: 'right'});
		await menuItem(page, 'Paste').click();
		await listed(app, gridId, 'x.txt', false);
		expect(await names(legacy, bId)).toEqual(['x.txt']);

		// cut items move once: the folder menu no longer offers Paste
		await (await row(page, app, gridId, 'd:' + aId)).click({button: 'right'});
		await expect(menuItem(page, 'Open')).toBeVisible();
		await expect(menuItem(page, 'Paste')).toHaveCount(0);
		await page.keyboard.press('Escape');

		// a row dragged onto a folder row moves it there (after the "move?" question of users who want it)
		await (await row(page, app, gridId, 'd:' + aId)).dragTo(await row(page, app, gridId, 'd:' + bId));
		const asked = await until(async () => {
			if (!(await names(legacy, work.id)).includes('A')) {
				return 'moved'
			}
			const dialog = (await app.queryComponent({className: 'GO.view.ConfirmDialog'}, ['mounted'])).find(c => c.properties.mounted);
			return dialog && 'asked'
		}, 'A moved or the move question');
		asked === 'asked' && await confirm(app);
		await listed(app, gridId, 'A', false);
		expect((await names(legacy, bId)).sort()).toEqual(['A', 'x.txt']);
	} finally {
		await work.remove();
		await worker.close()
	}
});

test('folders: trash, restore, delete permanently and search', async ({browser, neuralLink, page}) => {
	test.setTimeout(120000);
	const f = await openFiles({browser, neuralLink, page}),
		  {app, viewId, gridId, homeId, legacy, worker} = f,
		  work = await workFolder(legacy, homeId, 'trash'),
		  // own names: the trash renames items whose name is there already
		  n    = i => `t${i}-${work.name.slice(-6)}.txt`,
		  ref  = reference => component(app, {reference}, {rootId: viewId}),
		  trashIds = async () => (await legacy('files/folder/list', {folder_id: 'trash', sort: 'deletedAt', dir: 'DESC', limit: 50})).results.filter(r => String(r.fullPath).includes(work.name));

	try {
		const t1 = await putFile(worker, legacy, work.id, n(1), 'one'),
			  t2 = await putFile(worker, legacy, work.id, n(2), 'two'),
			  t3 = await putFile(worker, legacy, work.id, n(3), 'three'),
			  keep = await putFile(worker, legacy, work.id, 'keep.txt', 'not found by the search');

		await app.callMethod(viewId, 'openFolder', [work.id]);
		await listed(app, gridId, n(3));

		// Delete moves the selected row to the trash after the question naming it
		await (await row(page, app, gridId, 'f:' + t1)).click();
		await until(async () => (await selected(app, gridId)).join() === 'f:' + t1, 't1 selected');
		await page.keyboard.press('Delete');
		const askId = await component(app, {className: 'GO.view.ConfirmDialog'});
		await expect(page.locator('#' + askId)).toContainText(`Are you sure you want to delete '${n(1)}'?`);
		await confirm(app);
		await listed(app, gridId, n(1), false);

		// the row menu's Move to Trash
		await (await row(page, app, gridId, 'f:' + t2)).click({button: 'right'});
		await menuItem(page, 'Move to Trash').click();
		await confirm(app);
		await listed(app, gridId, n(2), false);
		expect((await trashIds()).map(r => r.name).sort()).toEqual([n(1), n(2)].sort());

		// search below the folder: the title says so, up is off, an empty search lists the folder again
		const upId = await ref('upButton');
		await searchToolbar(page, app, upId, 't3');
		await until(async () => /^Search results in /.test((await app.getComponent(await ref('tableTitle'), ['title'])).title), 'the search title');
		expect((await records(app, gridId)).map(r => r.id)).toEqual([t3]);
		expect((await app.getComponent(await ref('upButton'), ['disabled'])).disabled).toBe(true);
		await searchToolbar(page, app, upId, '');
		await until(async () => (await app.getComponent(await ref('tableTitle'), ['title'])).title === work.name, 'the folder title again');
		await until(async () => (await records(app, gridId)).map(r => r.id).sort().join() === [t3, keep].sort().join(), 'the folder listed again');

		// ctrl + Delete deletes permanently: not in the trash
		await (await row(page, app, gridId, 'f:' + t3)).click();
		await until(async () => (await selected(app, gridId)).join() === 'f:' + t3, 't3 selected');
		await page.keyboard.press('ControlOrMeta+Delete');
		await confirm(app);
		await listed(app, gridId, n(3), false);
		expect((await trashIds()).map(r => r.name).sort()).toEqual([n(1), n(2)].sort());

		// two more in the trash, for its Delete key and its toolbar button
		const t4 = await putFile(worker, legacy, work.id, n(4), 'four'),
			  t5 = await putFile(worker, legacy, work.id, n(5), 'five');
		await legacy('files/folder/list', {folder_id: work.id, trash_keys: JSON.stringify(['f:' + t4, 'f:' + t5]), skip_fs_sync: 1});

		// the tree's Trash: its own grid, toolbar Restore / Delete permanently, enabled by a selection
		const treeId  = await component(app, {className: 'GO.legacy.files.view.TreePanel'}, {rootId: viewId}),
			  trashId = await component(app, {className: 'GO.legacy.files.view.TrashGrid'}, {rootId: viewId}),
			  restore = await ref('restoreButton'),
			  forever = await ref('deleteForeverButton');
		const overlay = page.locator(`#${await ref('centerToolbar')} .go-toolbar-overlay`);
		await expect(overlay, 'the search bar still open from the search above').toBeVisible();
		await page.locator(`#${treeId} .neo-list-item`, {hasText: /Trash\s*$/}).first().click();
		await until(async () => !(await app.getComponent(trashId, ['hidden'])).hidden, 'the trash grid');
		await until(async () => (await app.getComponent(await ref('tableTitle'), ['title'])).title === 'Trash', 'the trash title');
		// the search bar left open above closed with the folder change: it covered Restore (fixed with this test)
		await expect(overlay).toBeHidden();
		expect(await app.getComponent(restore, ['hidden', 'disabled'])).toMatchObject({hidden: false, disabled: true});
		expect((await app.getComponent(await ref('uploadButton'), ['hidden'])).hidden).toBe(true);

		const trashRow = async name => {
			const index = await until(async () => {
				const i = (await records(app, trashId)).findIndex(r => r.name === name && String(r.fullPath).includes(work.name));
				return i > -1 && String(i)
			}, name + ' in the trash');
			return page.locator(`#${trashId} [role=row][data-row-id="${index}"]`)
		},
			  // rows are found by index: make sure the right one is selected before acting on it
			  trashSelected = name => until(async () => {
				  const sel = await app.callMethod(trashId, 'getSelectedRecords');
				  return sel.length === 1 && sel[0].name === name
			  }, name + ' selected');

		await (await trashRow(n(1))).click();
		await trashSelected(n(1));
		await until(async () => !(await app.getComponent(restore, ['disabled'])).disabled, 'Restore enabled');
		await page.locator('#' + restore).click();
		await until(async () => (await names(legacy, work.id)).includes(n(1)), 't1 restored into its folder');
		// the trash grid reloads: rows shift, wait before picking the next one by its index
		await until(async () => !(await records(app, trashId)).some(r => r.name === n(1)), 't1 gone from the trash grid');

		// right click → Delete permanently
		await (await trashRow(n(2))).click({button: 'right'});
		await trashSelected(n(2));
		await menuItem(page, 'Delete permanently').click();
		await confirm(app);
		await until(async () => !(await trashIds()).some(r => r.name === n(2)), 't2 deleted');
		await until(async () => !(await records(app, trashId)).some(r => r.name === n(2)), 't2 gone from the grid');

		// the Delete key deletes the selected trash row permanently
		await (await trashRow(n(4))).click();
		await trashSelected(n(4));
		await page.keyboard.press('Delete');
		await confirm(app);
		await until(async () => !(await trashIds()).some(r => r.name === n(4)), 't4 deleted');
		await until(async () => !(await records(app, trashId)).some(r => r.name === n(4)), 't4 gone from the grid');

		// the toolbar's Delete permanently
		await (await trashRow(n(5))).click();
		await trashSelected(n(5));
		await until(async () => !(await app.getComponent(forever, ['disabled'])).disabled, 'Delete permanently enabled');
		await page.locator('#' + forever).click();
		await confirm(app);
		await until(async () => !(await trashIds()).length, 'the trash of the test empty');
	} finally {
		await work.remove();
		await worker.close()
	}
});
