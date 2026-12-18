import {apiSession, cleanUp, component, confirm, credentials, expect, jmap, login, test, until} from 'go-neo-e2e';

const name = `e2e sync ${Date.now()}`;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'NoteBook', 'name', name)
});

/**
 * The user's syncSettings from the server
 * @param {Object} page
 * @param {String} userId
 * @returns {Promise<Object>}
 */
async function syncSettings(page, userId) {
	return (await jmap(page, [['User/get', {ids: [userId], properties: ['syncSettings']}, 'u']]))[0][1].list[0].syncSettings
}

// classic GO.sync.SettingsPanel (My account → Synchronization): deletes through a device and the note books a device
// synchronizes, with one default book
test('My account → Synchronization: allow deletes and the synchronized note books with their default are saved', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const session = await (await page.request.get('/api/jmap.php')).json();

	test.skip(!session.capabilities?.['go:legacy:sync'], 'the sync module is not available to the test user');
	test.skip(!session.capabilities?.['go:community:notes'], 'no notes module: the card has no note books');

	const userId   = String(session.userId),
		  original = await syncSettings(page, userId),
		  [[, {created}]] = await jmap(page, [['NoteBook/set', {create: {a: {name: name + ' A'}, b: {name: name + ' B'}}}, 's']]),
		  [bookA, bookB] = [created.a.id, created.b.id].map(String);

	try {
		// start from: deletes not allowed, neither book synchronized
		await jmap(page, [['User/set', {update: {[userId]: {syncSettings: {allowDeletes: false, noteBooks: []}}}}, 's']]);
		// the app loads the user again: its state is the new one (a stale state makes My account's save a conflict)
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

		const app = await neuralLink.connectToApp('go');

		// the avatar menu → My account → Synchronization
		await page.locator('.go-header-avatar').click();
		await page.locator('.go-menu').getByText('My account', {exact: true}).click();

		const dialogId = await component(app, {className: 'GO.usersettings.UserSettingsDialog'});

		await page.locator(`#${dialogId} .neo-tab-header-button`, {hasText: /Synchronization\s*$/}).first().click();

		const panelId   = await component(app, {className: 'GO.legacy.sync.view.SettingsPanel'}, {rootId: dialogId}),
			  deletesId = await component(app, {name: 'syncSettings.allowDeletes'}, {rootId: panelId}),
			  booksId   = await component(app, {reference: 'noteBooks'}, {rootId: panelId}),
			  row       = book => page.locator(`#${booksId} .neo-grid-row:visible`, {hasText: book});

		await expect(page.locator('#' + panelId)).toBeVisible();
		expect((await app.getComponent(deletesId, ['checked'])).checked).toBe(false);

		// the user allows deletes
		await page.locator('#' + deletesId).locator('.neo-checkbox-label').click();

		// the first checked book becomes the default (its star), the second one is only synchronized
		await expect(row(name + ' A')).toHaveCount(1, {timeout: 20000});
		await row(name + ' A').locator('.go-check-column').click();
		await expect(row(name + ' A').locator('.go-sync-default-on')).toHaveCount(1);
		await row(name + ' B').locator('.go-check-column').click();
		await expect(row(name + ' B').locator('.go-sync-default')).toHaveCount(1);
		await expect(row(name + ' B').locator('.go-sync-default-on')).toHaveCount(0);

		// the star of B makes it the default instead
		await row(name + ' B').locator('.go-sync-default').click();
		await expect(row(name + ' B').locator('.go-sync-default-on')).toHaveCount(1);
		await expect(row(name + ' A').locator('.go-sync-default-on')).toHaveCount(0);

		// unchecked books have no star
		await row(name + ' A').locator('.go-check-column').click();
		await expect(row(name + ' A').locator('.go-sync-default')).toHaveCount(0);
		await row(name + ' A').locator('.go-check-column').click();

		await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'My account to close');

		const saved = await syncSettings(page, userId);

		expect(saved.allowDeletes).toBe(true);
		expect(saved.noteBooks.map(b => ({noteBookId: String(b.noteBookId), isDefault: !!b.isDefault}))
			.sort((x, y) => x.noteBookId.localeCompare(y.noteBookId)))
			.toEqual([{noteBookId: bookA, isDefault: false}, {noteBookId: bookB, isDefault: true}].sort((x, y) => x.noteBookId.localeCompare(y.noteBookId)))
	} finally {
		await jmap(page, [['User/set', {update: {[userId]: {syncSettings: {allowDeletes: !!original?.allowDeletes, noteBooks: original?.noteBooks || []}}}}, 's']])
	}
});

// go.User.checkForNewDevices(): after login the user confirms a new ActiveSync device (2-factor for devices)
for (const [answer, status] of [[true, 'allowed'], [false, 'denied']]) {
	test(`a new ActiveSync device is ${status} when the user answers ${answer ? 'Yes' : 'No'} after login`, async ({baseURL, neuralLink, page}) => {
		// a second session of the test user is the "device": its client starts as "new"
		const device = await apiSession(baseURL, credentials());
		let restore = {};

		try {
			const [[, {list: [user]}]] = await device.call([['User/get', {ids: [String(device.userId)], properties: ['clients']}, 'u']]),
				  ids = Object.keys(user.clients || {});

			test.skip(!ids.length, 'the session has no client');

			// the newest client is this session's; every other client of the user is known already
			const clientId = ids.sort((a, b) => Number(b) - Number(a))[0],
				  others   = ids.filter(id => id !== clientId && user.clients[id].status === 'new');

			// asked about one device only: the user's other new clients count as known during the test
			restore = Object.fromEntries(others.map(id => [`clients/${id}/status`, 'new']));
			await device.call([['User/set', {update: {[String(device.userId)]: Object.fromEntries([
				[`clients/${clientId}/status`, 'new'], ...others.map(id => [`clients/${id}/status`, 'allowed'])
			])}}, 's']]);

			await login(page);

			const session = await (await page.request.get('/api/jmap.php')).json();

			test.skip(!session.capabilities?.['go:legacy:sync'], 'the sync module is not available to the test user');

			const app = await neuralLink.connectToApp('go');

			const deviceStatus = async () => (await device.call([['User/get', {ids: [String(device.userId)], properties: ['clients']}, 'u']]))[0][1].list[0].clients[clientId]?.status;

			// the question names the device; the answer sets its status
			const dialogId = await component(app, {className: 'GO.view.ConfirmDialog'});

			expect(String((await app.getComponent(dialogId, ['message'])).message)).toContain('A new account was set up on your mobile device');
			await confirm(app, answer);
			await until(async () => (await deviceStatus()) === status, `the device ${status}`)
		} finally {
			Object.keys(restore).length && await device.call([['User/set', {update: {[String(device.userId)]: restore}}, 'r']]);
			await device.dispose()
		}
	});
}
