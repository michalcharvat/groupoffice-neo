import {attachPageSharedAppWorker, cleanUp, component, confirm, credentials, expect, jmap, login, openDetail, openModule, records, test, until} from 'go-neo-e2e';

/** NEO_SCREENSHOTS=<folder>: the page in the light and the dark theme */
async function shoot(page, name) {
	if (process.env.NEO_SCREENSHOTS) {
		await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-light.png`});
		await page.evaluate(() => document.body.classList.add('dark'));
		await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-dark.png`});
		await page.evaluate(() => document.body.classList.remove('dark'))
	}
}

// The file browser assembled from its components: folder tree, files grid, favorites, trash.
test('files: tree, grid, favorites and trash components', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'files'),
		  treeId = await component(app, {className: 'GO.legacy.files.view.TreePanel'}, {rootId: viewId}),
		  gridId = await component(app, {className: 'GO.legacy.files.view.FilesGrid'}, {rootId: viewId}),
		  favId  = await component(app, {className: 'GO.legacy.files.view.BookmarksGrid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	// the tree's first root is the home folder, the grid lists it
	const homeId = await until(async () => {
		const {'roots.0.id': id} = await app.getComponent(treeId, ['roots.0.id']);
		return /^\d+$/.test(String(id)) && String(id)
	}, 'the home folder in the tree');

	await until(async () => (await app.getComponent(viewId, ['folderId'])).folderId === homeId, 'the home folder shown');
	expect((await app.getComponent(gridId, ['store.isLoaded']))['store.isLoaded']).toBe(true);

	// favorites: add the home folder, the heading shows, remove it again; a favorite the user had stays untouched
	await until(async () => (await app.getComponent(favId, ['store.isLoaded']))['store.isLoaded'], 'the favorites loaded');

	const before = (await records(app, favId)).some(r => r.folder_id === homeId),
		  headerHidden = async () => (await app.getComponent(await component(app, {reference: 'favoritesHeader'}, {rootId: viewId}), ['hidden'])).hidden;

	before || await app.callMethod(favId, 'add', [homeId]);

	try {
		await until(async () => (await records(app, favId)).some(r => r.folder_id === homeId), 'the home folder among the favorites');
		expect(await headerHidden()).toBe(false);
		await expect(page.locator('#' + gridId)).toBeVisible();
		await shoot(page, 'files-main');
	} finally {
		// also when an expectation failed: the spec shares the dev database
		before || await app.callMethod(favId, 'remove', [homeId]);
	}

	before || await until(async () => !(await records(app, favId)).some(r => r.folder_id === homeId), 'the favorite removed');

	// the trash shows its own grid, the files grid hides
	const trashId = await component(app, {className: 'GO.legacy.files.view.TrashGrid'}, {rootId: viewId});

	await app.callMethod(viewId, 'openFolder', ['trash']);
	await until(async () => !(await app.getComponent(trashId, ['hidden'])).hidden && (await app.getComponent(gridId, ['hidden'])).hidden, 'the trash grid shown');

	await app.callMethod(viewId, 'openFolder', [homeId]);
	await until(async () => !(await app.getComponent(gridId, ['hidden'])).hidden, 'the files grid back');
});

// "Email files" of a folder: SelectFilesDialog lists the folder's files in the files TreePanel (TreeFilePanel)
test('files: the file picker of a folder uses the files tree with files', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'files');

	await app.callMethod(viewId, 'initialLoad.then');

	// the home folder's id (the view lists it as '' until the tree has answered)
	const homeId = await until(async () => {
		const {folderId} = await app.getComponent(viewId, ['folderId']);
		return /^\d+$/.test(String(folderId)) && String(folderId)
	}, 'the home folder id');

	// resolves when the dialog closes: not awaited
	app.callMethod(viewId, 'emailFiles', [[{type_id: 'd:' + homeId, id: homeId, name: 'home'}]]).catch(() => {});

	const dialogId = await component(app, {className: 'GO.legacy.files.view.SelectFilesDialog'}),
		  treeId   = await component(app, {className: 'GO.legacy.files.view.TreePanel'}, {rootId: dialogId}),
		  props    = await app.getComponent(treeId, ['showFiles', 'rootFolderId']);

	expect(props).toMatchObject({showFiles: true, rootFolderId: homeId});
	await app.callMethod(treeId, 'loadPromise.then');
	await shoot(page, 'files-select-files');

	await app.callMethod(dialogId, 'close');
});

// File properties: the older versions in VersionsGrid (files/version/store)
test('files: the properties of a file list its versions', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'files'),
		  gridId = await component(app, {className: 'GO.legacy.files.view.FilesGrid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	const file = (await records(app, gridId)).find(r => String(r.type_id).startsWith('f:'));

	test.skip(!file, 'no file in the home folder');

	await app.callMethod(viewId, 'openProperties', [{id: file.id, type_id: file.type_id}]);

	const dialogId   = await component(app, {className: 'GO.legacy.files.view.FilePropertiesDialog'}),
		  versionsId = await component(app, {className: 'GO.legacy.files.view.VersionsGrid'}, {rootId: dialogId});

	// the store gets the server's versions (maybe none)
	await until(async () => (await app.getComponent(versionsId, ['store.isLoaded']))['store.isLoaded'], 'the versions loaded');
	await page.getByText('Older versions', {exact: true}).click();
	await expect(page.locator('#' + versionsId)).toBeVisible();
	await shoot(page, 'files-properties');

	await app.callMethod(dialogId, 'close');
});

// "Open with": each handler with its own icon (classic OpenFileWindow: the handler's iconCls), Download as download
// shortcut: admin's home may hold no file; the admin run then opens the user run's file (admin reads every file),
// which needs the user run first in the same worker (the default, one worker)
let userFile = null;

for (const user of ['', 'admin_']) {
	test(`files: Open with shows each handler icon (${user || 'user'})`, async ({neuralLink, page}) => {
		await login(page, credentials(user));

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'files'),
			  gridId = await component(app, {className: 'GO.legacy.files.view.FilesGrid'}, {rootId: viewId});

		await app.callMethod(viewId, 'initialLoad.then');

		const file = (await records(app, gridId)).find(r => String(r.type_id).startsWith('f:')) || (user && userFile);

		test.skip(!file, 'no file in the home folder');
		user || (userFile = file);

		// opens it again while none is mounted: on a cold first run a late focus change of the loading view closed it
		const menuId = await until(async () => {
				  const shown = (await app.queryComponent({className: 'GO.menu.List'}, ['mounted'])).find(c => c.properties.mounted)?.id;

				  shown || await app.callMethod(viewId, 'openWith', [{id: file.id, name: file.name}, gridId]);
				  return shown
			  }, 'the Open with menu'),
			  {itemIcons} = await app.getComponent(menuId, ['itemIcons']);

		// Download is offered for every file; its own icon, drawn in the menu (not only in the component)
		expect(itemIcons).toContain('download');
		await expect(page.locator('#' + menuId + ' i.neo-menu-icon', {hasText: /^download$/})).toBeVisible();
		await shoot(page, `files-open-with-${user || 'user'}`);

		await page.keyboard.press('Escape');
	});
}

// Thumbnails view (classic ThumbsPanel): the toolbar toggle is stored per folder, tiles select like grid rows
// (ctrl / cmd + click adds), right click shows the item menu, a tile dragged onto a folder tile moves into it, ctrl + Delete
// deletes. Works in a folder of its own below the home folder, deleted at the end.
test('files: thumbnails view', async ({browser, neuralLink, page}) => {
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'files'),
		  gridId   = await component(app, {className: 'GO.legacy.files.view.FilesGrid'}, {rootId: viewId}),
		  thumbsId = await component(app, {className: 'GO.legacy.files.view.ThumbsPanel'}, {rootId: viewId}),
		  buttonId = await component(app, {reference: 'thumbsButton'}, {rootId: viewId}),
		  worker   = await attachPageSharedAppWorker({browser, page}),
		  legacy   = (route, params) => worker.evaluate(async ([route, params]) => {
			  const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href);
			  return client.legacy(route, params)
		  }, [route, params]);

	await app.callMethod(viewId, 'initialLoad.then');

	const homeId = await until(async () => {
		const {folderId} = await app.getComponent(viewId, ['folderId']);
		return /^\d+$/.test(String(folderId)) && String(folderId)
	}, 'the home folder id');

	const {id: parentId} = await legacy('files/folder/submit', {parent_id: homeId, name: 'e2e-thumbs-' + Date.now()});

	try {
		const {id: aId} = await legacy('files/folder/submit', {parent_id: parentId, name: 'A'}),
			  {id: bId} = await legacy('files/folder/submit', {parent_id: parentId, name: 'B'}),
			  shown     = async () => {
				  const {hidden: thumbs} = await app.getComponent(thumbsId, ['hidden']),
						{hidden: grid}   = await app.getComponent(gridId, ['hidden']);
				  return !thumbs && grid
			  },
			  tile      = id => page.locator(`#${thumbsId} li[title="${id === aId ? 'A' : 'B'}"]`);

		await app.callMethod(viewId, 'openFolder', [parentId]);
		expect(await shown()).toBe(false);

		// the toggle shows the tiles and is stored for the folder
		await page.locator('#' + buttonId).click();
		await until(shown, 'the thumbnails shown');
		await expect(tile(aId)).toBeVisible();
		await until(async () => String((await legacy('files/folder/list', {folder_id: parentId, skip_fs_sync: 1})).thumbs) === '1', 'the preference stored');
		// each hash must land first: a late hash change would open its folder again (route())
		await app.callMethod(viewId, 'openFolder', [homeId]);
		await until(async () => page.url().endsWith('files/folder/' + homeId), 'the home folder routed');
		await app.callMethod(viewId, 'openFolder', [parentId]);
		await until(async () => page.url().endsWith('files/folder/' + parentId), 'the folder routed');
		await until(shown, 'the thumbnails shown again for the folder');
		await shoot(page, 'files-thumbs');

		// click selects one, ctrl + click adds one
		await tile(aId).click();
		await tile(bId).click({modifiers: ['ControlOrMeta']});
		await until(async () => (await app.getComponent(thumbsId, ['selectionModel.items']))['selectionModel.items']?.length === 2, 'two tiles selected');

		// right click: the item menu
		await tile(aId).click({button: 'right'});
		await until(async () => (await app.queryComponent({className: 'GO.menu.List'}, ['mounted'])).some(c => c.properties.mounted), 'the item menu');
		await page.keyboard.press('Escape');

		// B dragged onto folder A moves into it
		await tile(bId).click();
		await tile(bId).dragTo(tile(aId));
		await until(async () => !(await records(app, gridId)).some(r => r.type_id === 'd:' + bId), 'B moved out of the folder');
		const inA = await legacy('files/folder/list', {folder_id: aId});
		expect(inA.results.map(r => r.type_id)).toContain('d:' + bId);

		// ctrl + Delete deletes the selected tile after the confirmation
		await tile(aId).click();
		await page.keyboard.press('ControlOrMeta+Delete');
		await confirm(app);
		await until(async () => !(await records(app, gridId)).length, 'A deleted');

		// the grid again, stored for the folder
		await page.locator('#' + buttonId).click();
		await until(async () => !(await shown()), 'the grid shown');
	} finally {
		await legacy('files/folder/list', {folder_id: homeId, delete_keys: JSON.stringify(['d:' + parentId])});
		await worker.close()
	}
});

// "Browse files" of a detail (ExtJS GO.files.openFolder()): a window rooted at the entity's folder, the page stays on the record
test.describe('files: the file browser window of a detail', () => {
	const name = `e2e files browser ${Date.now()}`;

	test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

	test('Browse files on a note opens the window rooted at the note folder', async ({neuralLink, page}) => {
		await login(page);

		const app = await neuralLink.connectToApp('go'),
			  [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
			  [[, {created}]] = await jmap(page, [['Note/set', {create: {a: {name, noteBookId: bookId, content: ''}}}, 's']]),
			  noteId   = String(created.a.id),
			  detailId = await openDetail(app, `notes/note/${noteId}`),
			  filesId  = await component(app, {className: 'GO.detail.FilesPanel'}, {rootId: detailId}),
			  browseId = await component(app, {reference: 'browseButton'}, {rootId: filesId});

		await until(async () => !(await app.getComponent(browseId, ['hidden'])).hidden, 'the Browse files button');
		await page.locator('#' + browseId).click();

		const winId  = await component(app, {className: 'GO.legacy.files.view.FileBrowserWindow'}),
			  mainId = await component(app, {className: 'GO.legacy.files.view.Main'}, {rootId: winId}),
			  treeId = await component(app, {className: 'GO.legacy.files.view.TreePanel'}, {rootId: winId}),
			  [[, {list: [note]}]] = await jmap(page, [['Note/get', {ids: [noteId], properties: ['filesFolderId']}, 'g']]),
			  folderId = String(note.filesFolderId);

		expect(note.filesFolderId).toBeTruthy();
		await until(async () => {
			const {roots} = await app.getComponent(treeId, ['roots']);
			return roots?.length === 1 && String(roots[0].id) === folderId
		}, 'the note folder as the only root of the tree');
		await until(async () => (await app.getComponent(mainId, ['folderId'])).folderId === folderId, 'the note folder shown');
		const gridId = await component(app, {className: 'GO.legacy.files.view.FilesGrid'}, {rootId: winId});
		await until(async () => (await app.getComponent(gridId, ['store.isLoaded']))['store.isLoaded'], 'the note folder listed');

		// no favorites, no way up, the route stays on the note
		expect(await app.callMethod(winId, 'down', [{className: 'GO.legacy.files.view.BookmarksGrid'}])).toBeFalsy();
		const upId = await component(app, {reference: 'upButton'}, {rootId: mainId});
		await until(async () => (await app.getComponent(upId, ['disabled'])).disabled, 'up disabled at the root');
		expect(await page.evaluate(() => location.hash)).toBe(`#notes/note/${noteId}`);
		await shoot(page, 'files-browser-window');

		await app.callMethod(winId, 'close');
	});
});
