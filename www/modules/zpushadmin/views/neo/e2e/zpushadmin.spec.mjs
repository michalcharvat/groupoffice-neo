import {clickRow, component, confirm, credentials, expect, login, openModule, records, searchToolbar, test, until} from 'go-neo-e2e';

/**
 * Calls a legacy controller route as the user over the test's API session (`apiSessions` fixture: one login per
 * user and test, logged out after it). An answer that is no JSON (an error page) is `{success: false}`.
 * @param {Function} api the `apiSessions` fixture
 * @param {Object} user credentials
 * @param {String} route
 * @param {Object} [params]
 * @param {String} [method] `post` or `get`
 * @returns {Promise<Object>}
 */
async function legacy(api, user, route, params = {}, method = 'post') {
	return (await api(user)).legacy(route, params, method)
}

// unique per run: the cleanup of another run must not delete this run's device
const prefix = `e2e${Date.now()}`;

// left behind by a failed run
test.afterEach(async ({apiSessions: api}) => {
	const admin = credentials('admin_'),
		  {results = []} = await legacy(api, admin, 'zpushadmin/device/store', {limit: 0});

	for (const {id} of results.filter(r => String(r.device_id).startsWith(prefix))) {
		await legacy(api, admin, 'zpushadmin/device/delete', {id})
	}
});

// classic GO.zpushadmin.MainPanel: the devices Z-Push registered, their details, edit, resync and delete
test('ActiveSync devices: find, show, edit, resync and delete a device', async ({neuralLink, page, apiSessions: api}) => {
	test.setTimeout(90000);

	const admin = credentials('admin_');

	await login(page, admin);

	const session = await (await page.request.get('/api/jmap.php')).json();

	test.skip(!session.capabilities?.['go:legacy:zpushadmin'], 'the zpushadmin module is not installed');

	// Z-Push registers a device on its first request (Device::requestAccess()); the device controller's submit
	// stands in for it. Without the Z-Push sources every device route fails (docs/neo-testing.md).
	test.skip(!(await legacy(api, admin, 'zpushadmin/device/store', {limit: 1})).success, 'Z-Push is not installed on this instance');

	const deviceId = prefix + 'phone',
		  {id}     = await legacy(api, admin, 'zpushadmin/device/submit', {
			  device_id: deviceId, device_type: 'e2eDevice', username: admin.username, remote_addr: '10.0.0.9'
		  });

	expect(+id).toBeGreaterThan(0);

	const app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'zpushadmin'),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  deleteId = await component(app, {reference: 'deleteButton'}, {rootId: viewId}),
		  detailId = await component(app, {reference: 'detail'}, {rootId: viewId});

	// the search narrows the list to the device
	await searchToolbar(page, app, deleteId, deviceId);
	await until(async () => {
		const rows = await records(app, gridId);
		return rows.length === 1 && rows[0].device_id === deviceId
	}, 'only the new device in the grid');

	// a new device is marked "New" (DevicesGrid status), Delete waits for a selection
	await expect(page.locator(`#${gridId} .go-zpa-new:visible`, {hasText: 'New'})).toHaveCount(1);
	expect((await app.getComponent(deleteId, ['disabled'])).disabled).toBe(true);

	// a click shows the device in the detail with its Z-Push data
	await clickRow(page, app, gridId, id);

	const listId   = await component(app, {reference: 'list'}, {rootId: detailId}),
		  resyncId = await component(app, {reference: 'resyncButton'}, {rootId: detailId});

	await until(async () => (await app.getComponent(listId, ['title'])).title === 'Device: ' + deviceId, 'the device in the detail');
	expect((await app.getComponent(resyncId, ['disabled'])).disabled).toBe(false);
	expect((await app.getComponent(deleteId, ['disabled'])).disabled).toBe(false);
	await expect(page.locator('#' + listId)).toContainText('10.0.0.9');

	// Edit: allow the device to connect and add a comment
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();

	const dialogId  = await component(app, {className: 'GO.legacy.zpushadmin.view.DeviceDialog'}),
		  connectId = await component(app, {name: 'can_connect'}, {rootId: dialogId}),
		  commentId = await component(app, {name: 'comment'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(await component(app, {name: 'device_id'}, {rootId: dialogId}), ['value'])).value === deviceId, 'the loaded device');
	// the check box (GO.form.BoolCheckBox: its state is `checked`) shows the server's value; the user flips it
	const couldConnect = (await legacy(api, admin, 'zpushadmin/device/store', {query: deviceId})).results[0].can_connect;

	expect((await app.getComponent(connectId, ['checked'])).checked).toBe(couldConnect);
	await page.locator("#" + connectId).locator(".neo-checkbox-label").click();
	await page.locator(`#${commentId} textarea`).fill('e2e comment');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save');

	// the server has it, the grid and the detail show it
	const {results: [saved]} = await legacy(api, admin, 'zpushadmin/device/store', {query: deviceId});

	expect(saved.can_connect).toBe(!couldConnect);
	expect(saved.comment).toBe('e2e comment');
	await until(async () => (await records(app, gridId)).find(r => r.device_id === deviceId)?.comment === 'e2e comment', 'the comment in the grid');
	// the detail keeps the device and shows the new comment (the grid's reload had emptied it)
	await until(async () => (await page.locator('#' + await component(app, {reference: 'list'}, {rootId: detailId})).textContent().catch(() => ''))
		?.includes('e2e comment'), 'the comment in the detail');
	// the grid's status follows (a new device stays "New" until it connects again)
	expect((await records(app, gridId)).find(r => r.device_id === deviceId).can_connect).toBe(!couldConnect);

	// Resync asks first, then sends the device and its user to Z-Push. Z-Push has no state of the test device, so
	// the server answers "Resyncing of device: <id> has failed.", shown as an error; a real device gets
	// "Resync Device: <id>". Either notice names the device.
	await page.locator('#' + resyncId).click();
	await confirm(app);
	await until(async () => (await app.queryComponent({ntype: 'toast'}, ['msg'])).some(c => String(c.properties.msg).includes(deviceId)), 'the resync notice');

	// the notice lies over the toolbar until it goes away on its own
	await until(async () => !(await app.queryComponent({ntype: 'toast'}, ['id'])).length, 'the notice to go away', 30000);

	// the search bar lies over the toolbar: its back chevron closes it and keeps the search
	await page.locator(`#${viewId} .neo-button:visible`, {hasText: 'chevron_left'}).first().click();
	expect((await records(app, gridId)).map(r => r.device_id)).toEqual([deviceId]);

	// Refresh shows what changed on the server: a device that connected (Device::requestAccess() clears "new") is
	// "Enabled", or "Disabled" when it may not connect
	const status = page.locator(`#${gridId} .go-zpa-status:visible`),
		  // the grid's Refresh, not the detail's (reloadButton)
		  refresh = page.locator(`#${viewId} .neo-button:visible:not([data-ref=reloadButton])`, {hasText: /^refresh$/});

	for (const [canConnect, cls, label] of [[1, 'enabled', 'Enabled'], [0, 'disabled', 'Disabled']]) {
		await legacy(api, admin, 'zpushadmin/device/submit', {id, new: 0, can_connect: canConnect});
		await refresh.click();
		await expect(status).toHaveText(label);
		await expect(status).toHaveClass(new RegExp('go-zpa-' + cls))
	}

	// ⋮ of the detail: no Delete (the grid deletes devices); Print prints the device card titled "Device: <id>" in a
	// frame (gone again after the print, so watched)
	await clickRow(page, app, gridId, id);
	await until(async () => (await app.getComponent(listId, ['title'])).title === 'Device: ' + deviceId, 'the device in the detail again');
	await page.evaluate(() => {
		window.e2ePrinted = [];
		new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => n.tagName === 'IFRAME' && window.e2ePrinted.push(n.srcdoc || ''))))
			.observe(document.body, {childList: true})
	});

	const moreId = await component(app, {reference: 'moreButton'}, {rootId: detailId});

	await until(async () => !(await app.getComponent(moreId, ['disabled'])).disabled, 'the ⋮ enabled');
	await page.locator('#' + moreId).click();

	const menu = page.locator('.go-menu:visible');

	await expect(menu.getByText('Print', {exact: true})).toBeVisible();
	await expect(menu.getByText('Delete', {exact: true})).toHaveCount(0);
	await menu.getByText('Print', {exact: true}).click();
	await until(async () => (await page.evaluate(() => window.e2ePrinted))
		.some(html => html.includes('Device: ' + deviceId) && html.includes('10.0.0.9')), 'the print frame with the device');

	// Delete the selected device after the confirmation
	await page.locator('#' + deleteId).click();
	await confirm(app);
	await until(async () => !(await records(app, gridId)).some(r => r.device_id === deviceId), 'the device to leave the grid');
	expect((await legacy(api, admin, 'zpushadmin/device/store', {query: deviceId})).results).toHaveLength(0)
});

// phone: GO.grid.GridPanel phoneList, a device as a list tile; a tap shows the detail, its back button the list
test.describe('phone', () => {
	test.use({viewport: {width: 390, height: 844}, hasTouch: true});

	test('ActiveSync devices on a phone: a device is a list tile, the detail has a back button', async ({neuralLink, page, apiSessions: api}) => {
		const admin = credentials('admin_');

		await login(page, admin);
		test.skip(!(await legacy(api, admin, 'zpushadmin/device/store', {limit: 1})).success, 'Z-Push is not installed on this instance');

		const deviceId = prefix + 'tile',
			  {id}     = await legacy(api, admin, 'zpushadmin/device/submit', {
				  device_id: deviceId, device_type: 'e2eTile', username: admin.username, remote_addr: '10.0.0.8', new: 0, can_connect: 1
			  }),
			  app      = await neuralLink.connectToApp('go'),
			  viewId   = await openModule(app, 'zpushadmin'),
			  gridId   = await component(app, {reference: 'grid'}, {rootId: viewId}),
			  detailId = await component(app, {reference: 'detail'}, {rootId: viewId}),
			  tile     = page.locator(`#${gridId} .go-list-tile`, {hasText: 'e2eTile'});

		// user, device type · status, the last attempt
		await expect(tile).toBeVisible({timeout: 15_000});
		await expect(tile.locator('.go-list-tile-title')).toHaveText(admin.username);
		await expect(tile.locator('.go-list-tile-subtitle')).toHaveText('e2eTile · Enabled');
		// the last attempt as the server formats it
		await expect(tile.locator('.go-list-tile-trailing')).toHaveText(String((await records(app, gridId)).find(r => r.device_id === deviceId).mtime));

		await tile.locator('.go-list-tile-title').tap();

		const listId = await component(app, {reference: 'list'}, {rootId: detailId}),
			  back   = page.locator(`#${detailId} .go-for-small-device:visible`, {hasText: 'chevron_left'});

		await until(async () => (await app.getComponent(listId, ['title'])).title === 'Device: ' + deviceId, 'the tapped device in the detail');
		await expect(back).toBeVisible();
		await expect(tile).toBeHidden();
		// the row's selectionChange may show the detail once more
		await expect(async () => {
			await back.tap();
			await expect(tile).toBeVisible({timeout: 1000})
		}).toPass();
		expect(+id).toBeGreaterThan(0)
	});
});
