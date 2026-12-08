import {component, credentials, expect, login, openModule, records, test, until} from 'go-neo-e2e';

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
		  treeId = await component(app, {className: 'GO.files.view.TreePanel'}, {rootId: viewId}),
		  gridId = await component(app, {className: 'GO.files.view.FilesGrid'}, {rootId: viewId}),
		  favId  = await component(app, {className: 'GO.files.view.BookmarksGrid'}, {rootId: viewId});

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
	const trashId = await component(app, {className: 'GO.files.view.TrashGrid'}, {rootId: viewId});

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

	const dialogId = await component(app, {className: 'GO.files.view.SelectFilesDialog'}),
		  treeId   = await component(app, {className: 'GO.files.view.TreePanel'}, {rootId: dialogId}),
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
		  gridId = await component(app, {className: 'GO.files.view.FilesGrid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	const file = (await records(app, gridId)).find(r => String(r.type_id).startsWith('f:'));

	test.skip(!file, 'no file in the home folder');

	await app.callMethod(viewId, 'openProperties', [{id: file.id, type_id: file.type_id}]);

	const dialogId   = await component(app, {className: 'GO.files.view.FilePropertiesDialog'}),
		  versionsId = await component(app, {className: 'GO.files.view.VersionsGrid'}, {rootId: dialogId});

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
			  gridId = await component(app, {className: 'GO.files.view.FilesGrid'}, {rootId: viewId});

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
