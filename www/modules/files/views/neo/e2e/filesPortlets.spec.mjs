import {component, jmap, openModule, records, test, until} from 'go-neo-e2e';
import {expect, openFiles, phpDate, putFile, workFolder} from './filesHelpers.mjs';

// The start page portlets of Files: recent files, expired files, "Show folder" with its folder picker. Each portlet
// the test adds is closed again; the files live in a folder of the test.

test('portlets: recent files, expired files and Show folder', async ({browser, neuralLink, page}) => {
	test.setTimeout(180000);
	const f = await openFiles({browser, neuralLink, page}),
		  {app, homeId, legacy, worker} = f,
		  work = await workFolder(legacy, homeId, 'portlet'),
		  added = [];

	try {
		const {id: aId} = await legacy('files/folder/submit', {parent_id: work.id, name: 'Alpha'}),
			  {id: bId} = await legacy('files/folder/submit', {parent_id: work.id, name: 'Beta'}),
			  recent    = await putFile(worker, legacy, work.id, 'recent.txt', 'new'),
			  expired   = await putFile(worker, legacy, work.id, 'expired.txt', 'old'),
			  inBeta    = await putFile(worker, legacy, String(bId), 'beta.txt', 'b');

		// a content expiry date in the past (the user's date format, as the properties dialog sends it)
		const [[, {list: [me]}]] = await jmap(page, [['User/get', {properties: ['dateFormat']}, 'u']]),
			  yesterday = new Date(Date.now() - 86400000);
		await legacy('files/file/submit', {id: expired, content_expire_date: phpDate(me.dateFormat, yesterday)});

		const viewId = await openModule(app, 'summary'),
			  addId  = await component(app, {reference: 'addButton'}, {rootId: viewId}),
			  portletsOf = async id => (await app.queryComponent({className: 'GO.legacy.summary.Portlet'}, ['portlet.id']))
				  .filter(c => c.properties['portlet.id'] === id).map(c => c.id),
			  add = async (id, title) => {
				  const before = await portletsOf(id);
				  await page.locator('#' + addId).click();
				  await page.locator('.neo-menu-list:visible').getByText(title, {exact: true}).click();
				  const portletId = await until(async () => (await portletsOf(id)).find(p => !before.includes(p)), title + ' added');
				  added.push(portletId);
				  return portletId
			  };

		await until(async () => (await app.getComponent(addId, ['menu.length']))['menu.length'] > 0, 'the saved layout');

		// recent files: the file just uploaded, a double click opens it in Files
		const recentId = await add('portlet-files', 'Files modified in the past 7 days'),
			  recentGrid = await component(app, {className: 'GO.legacy.files.view.RecentFilesPortlet'}, {rootId: recentId});
		await until(async () => (await records(app, recentGrid)).some(r => String(r.id) === recent), 'recent.txt in the recent files');

		// expired files: the file whose content expired
		const expiredId = await add('portlet-expired-files', 'Expired files'),
			  expiredGrid = await component(app, {className: 'GO.legacy.files.view.ExpiredFilesPortlet'}, {rootId: expiredId});
		await until(async () => (await records(app, expiredGrid)).some(r => String(r.id) === expired), 'expired.txt in the expired files');
		expect((await records(app, expiredGrid)).some(r => String(r.id) === recent)).toBe(false);

		// Show folder: without a folder it says so; the gear picks one in the folder dialog
		const folderId = await add('portlet-folder-browser', 'Show folder');
		await expect(page.locator('#' + folderId)).toContainText('Choose a folder in the settings');
		// the core empty state (GO.component.EmptyState), not a text of the module's own
		await component(app, {className: 'GO.component.EmptyState', icon: 'folder'}, {rootId: folderId});
		await page.locator(`#${folderId} .go-portlet-header`).getByRole('button', {name: 'Settings'}).click();
		const pickId = await component(app, {className: 'GO.legacy.files.view.SelectFolderDialog'}),
			  treeId = await component(app, {className: 'GO.legacy.files.view.TreePanel'}, {rootId: pickId}),
			  okId   = await component(app, {reference: 'okButton'}, {rootId: pickId});
		expect((await app.getComponent(okId, ['disabled'])).disabled).toBe(true);
		await app.callMethod(treeId, 'reveal', [work.id]);
		await page.locator(`#${treeId} .neo-list-item`, {hasText: work.name}).first().click();
		await until(async () => !(await app.getComponent(okId, ['disabled'])).disabled, 'Ok enabled for a folder');
		await page.locator('#' + okId).click();

		// a tab per subfolder, the first one listed; the title names the folder
		const browser1 = await component(app, {className: 'GO.legacy.files.view.FolderBrowserPortlet'}, {rootId: folderId});
		await expect(page.locator('#' + folderId)).toContainText('Folder: ');
		await expect(page.locator('#' + folderId)).toContainText(work.name);
		await expect(page.locator(`#${browser1} .neo-tab-header-button`, {hasText: 'Alpha'})).toBeVisible();
		await page.locator(`#${browser1} .neo-tab-header-button`, {hasText: 'Beta'}).click();
		const betaGrid = await until(async () => {
			const grids = (await app.queryComponent({className: 'GO.legacy.files.view.FileListPortlet'}, ['folderId', 'mounted']))
				.filter(c => String(c.properties.folderId) === String(bId) && c.properties.mounted);
			return grids[0]?.id
		}, 'the Beta tab');
		await until(async () => (await records(app, betaGrid)).some(r => String(r.id) === inBeta), 'beta.txt in the Beta tab');

		// a double click on a row opens it in Files
		const index = (await records(app, betaGrid)).findIndex(r => String(r.id) === inBeta);
		await page.locator(`#${betaGrid} [role=row][data-row-id="${index}"]`).dblclick();
		await until(async () => page.url().includes('files/file/' + inBeta), 'the file route');
		expect(aId).toBeTruthy();
	} finally {
		// back to the start page (a folder picker left open would block it), close what the test added
		for (const {id} of await app.queryComponent({className: 'GO.legacy.files.view.SelectFolderDialog'}, ['mounted'])) {
			await app.callMethod(id, 'close').catch(() => {})
		}
		await openModule(app, 'summary').catch(() => null);
		for (const id of added) {
			await page.locator(`#${id} .go-portlet-header`).getByRole('button', {name: 'Close'}).click().catch(() => {});
			await until(async () => !(await app.queryComponent({id}, ['mounted'])).some(c => c.properties.mounted), 'portlet closed', 10000).catch(() => {})
		}

		await work.remove();
		await worker.close()
	}
});
