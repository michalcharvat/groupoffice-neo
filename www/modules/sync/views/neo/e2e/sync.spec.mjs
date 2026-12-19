import {apiSession, cleanUp, component, confirm, credentials, expect, jmap, login, openSystemSettings, records, searchToolbar, test, until} from 'go-neo-e2e';

const name = `e2e sync ${Date.now()}`;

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
		try {
			await jmap(page, [['User/set', {update: {[userId]: {syncSettings: {allowDeletes: !!original?.allowDeletes, noteBooks: original?.noteBooks || []}}}}, 's']])
		} finally {
			await cleanUp(page, 'NoteBook', 'name', name)
		}
	}
});

/**
 * A user made for one test over the administrator's API session; `dispose()` deletes it
 * @param {Object} admin `apiSession()` of an administrator
 * @param {String} tag part of the username
 * @returns {Promise<{id: String, username: String, password: String, dispose: Function}>}
 */
async function makeUser(admin, tag) {
	const stamp    = Date.now(),
		  username = `e2e-sync-${tag}-${stamp}`,
		  email    = username + '@example.localhost',
		  password = 'Pw-sync-' + stamp,
		  [[, {created, notCreated}]] = await admin.call([['User/set', {create: {u: {
			  username, displayName: `E2E sync ${tag} ${stamp}`, email, recoveryEmail: email, password}}}, 's']]);

	expect(notCreated, 'user created').toBeFalsy();

	return {
		id: String(created.u.id), username, password,
		async dispose() {
			const [[, {destroyed}]] = await admin.call([['User/set', {destroy: [created.u.id]}, 'd']]);

			expect(destroyed?.map(String), 'user deleted').toContain(String(created.u.id))
		}
	}
}

// go.User.checkForNewDevices(): after login the user confirms a new ActiveSync device (2-factor for devices)
for (const [answer, status] of [[true, 'allowed'], [false, 'denied']]) {
	test(`a new ActiveSync device is ${status} when the user answers ${answer ? 'Yes' : 'No'} after login`, async ({apiSessions, baseURL, neuralLink, page}) => {
		// a user of its own: the test changes the status of the user's clients
		const admin     = await apiSessions(credentials('admin_')),
			  user      = await makeUser(admin, status),
			  // the "device" is a second session of the user; its user agent names its client (Client::$version)
			  userAgent = `e2e sync device ${Date.now()}`,
			  clients   = async () => (await admin.call([['User/get', {ids: [user.id], properties: ['clients']}, 'u']]))[0][1].list[0].clients || {};
		let device;

		try {
			device = await apiSession(baseURL, user, {userAgent});

			const clientId = Object.entries(await clients()).find(([, c]) => c.version === userAgent)?.[0];

			expect(clientId, 'the device\'s client').toBeTruthy();
			// a user's first client is allowed: the device counts as a new one
			const [[, {notUpdated}]] = await admin.call([['User/set', {update: {[user.id]: {[`clients/${clientId}/status`]: 'new'}}}, 's']]);

			expect(notUpdated, 'the device made new').toBeFalsy();
			expect((await clients())[clientId].status).toBe('new');

			await login(page, user);

			const session = await (await page.request.get('/api/jmap.php')).json();

			test.skip(!session.capabilities?.['go:legacy:sync'], 'the sync module is not available to a new user');

			const app = await neuralLink.connectToApp('go');

			// the browser's own login is a new client too and may be asked about as well: only the device gets the
			// test's answer, and the device must be asked
			let asked = false;

			await until(async () => {
				const [dialogId] = (await app.queryComponent({className: 'GO.view.ConfirmDialog'}, ['id'])).map(c => c.id);

				if (dialogId) {
					const message = String((await app.getComponent(dialogId, ['message'])).message);

					expect(message).toContain('A new account was set up on your mobile device');
					asked ||= message.includes(userAgent);
					await confirm(app, message.includes(userAgent) ? answer : true)
				}

				return asked && (await clients())[clientId].status === status
			}, `the device ${status}`)
		} finally {
			try {
				await device?.dispose()
			} finally {
				await user.dispose()
			}
		}
	});
}

// GO.sync.SettingsPanel onLoadStart (permissionLevelUserId): an administrator who edits another user in System
// settings → Users gets that user's address books and e-mail accounts, and saves the user's choice
test('an administrator edits another user\'s Synchronization: that user\'s address book and e-mail account are saved', async ({apiSessions, baseURL, neuralLink, page}) => {
	test.setTimeout(120_000);

	// the modules first: the test makes no data it would not use
	await login(page, credentials('admin_'));

	const session = await (await page.request.get('/api/jmap.php')).json();

	test.skip(!session.capabilities?.['go:legacy:sync'], 'the sync module is not available');
	test.skip(!session.capabilities?.['go:community:addressbook'] || !session.capabilities?.['go:legacy:email'], 'no address books or e-mail');

	const admin = await apiSessions(credentials('admin_')),
		  user  = await makeUser(admin, 'edit'),
		  email = user.username + '@example.localhost',
		  // the administrator's own account, found by the same search: listed only if the filter were not the user's
		  adminEmail = 'admin-' + email,
		  account = (userId, address) => admin.legacy('email/account/submit', {
			  user_id: userId, name: address, email: address, host: 'go-greenmail', port: 3143, imap_encryption: '', username: address,
			  password: 'x', smtp_host: 'go-greenmail', smtp_port: 3025, smtp_encryption: ''
		  });
	let owner, books = [], accounts = [];

	try {
		owner = await apiSession(baseURL, user);

		// a book shared with the user (a new user may not make one), and one of the administrator's the user may not read
		const [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [user.id], properties: ['personalGroup']}, 'g']]),
			  [[, {created}]] = await admin.call([['AddressBook/set', {create: {
				  u: {name: name + ' user book', acl: {[personalGroup.id]: 10}},
				  a: {name: name + ' admin book', acl: {}}
			  }}, 's']]);

		books = Object.values(created || {}).map(b => b.id);

		const userBook = created?.u?.id,
			  [[, {ids: userSees}]] = await owner.call([['AddressBook/query', {filter: {text: name + ' admin book'}}, 'q']]);

		expect(books, 'both books made').toHaveLength(2);
		expect(userSees, 'the administrator\'s book is not the user\'s').toHaveLength(0);

		// made by the administrator (a new user may not add accounts)
		const mine = await account(user.id, email);

		mine.id && accounts.push(mine.id);
		expect(mine.success, 'the user\'s account: ' + mine.feedback).toBe(true);

		const other = await account(session.userId, adminEmail);

		other.id && accounts.push(other.id);
		expect(other.success, 'the administrator\'s account: ' + other.feedback).toBe(true);

		const accountId = mine.id;

		// System settings → Users: the user found and opened with a double click
		const app      = await neuralLink.connectToApp('go'),
			  settings = await openSystemSettings(app, 'users'),
			  gridId   = await component(app, {className: 'GO.grid.GridPanel', reference: 'grid'}, {rootId: settings}),
			  moreId   = await component(app, {reference: 'moreButton'}, {rootId: settings});

		await searchToolbar(page, app, moreId, user.username);
		await until(async () => (await records(app, gridId)).map(r => String(r.id)).join() === user.id, 'only the user found');
		await page.keyboard.press('Escape');
		await page.locator(`#${gridId} [role=row]:visible`, {hasText: user.username}).first().dblclick();

		const dialogId = await component(app, {className: 'GO.usersettings.UserSettingsDialog'});

		expect(String((await app.getComponent(dialogId, ['entityId'])).entityId)).toBe(user.id);
		await page.locator(`#${dialogId} .neo-tab-header-button`, {hasText: /Synchronization\s*$/}).first().click();

		const panelId = await component(app, {className: 'GO.legacy.sync.view.SettingsPanel'}, {rootId: dialogId}),
			  booksId = await component(app, {reference: 'addressBooks'}, {rootId: panelId}),
			  comboId = await component(app, {reference: 'account'}, {rootId: panelId}),
			  row     = book => page.locator(`#${booksId} .neo-grid-row:visible`, {hasText: book});

		// the book shared with the user is listed, the administrator's own one is not
		await expect(row(name + ' user book')).toHaveCount(1, {timeout: 20000});
		await expect(row(name + ' admin book')).toHaveCount(0);

		// the account picker lists the user's account: picked like a user
		await page.locator('#' + comboId).locator('input').first().fill(user.username);

		const listId = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the account list');

		const item = text => page.locator(`#${listId} .neo-list-item`, {hasText: text});

		await expect(item(email).first()).toBeVisible();
		// the administrator's account matches the search too, but is not the edited user's
		await expect(item(adminEmail)).toHaveCount(0);
		await item(email).first().click();
		await until(async () => String((await app.getComponent(comboId, ['value'])).value?.id ?? (await app.getComponent(comboId, ['value'])).value) === String(accountId), 'the picked account');

		// the address book checked and made the default with its star (a new user may synchronize a book already)
		await row(name + ' user book').locator('.go-check-column').click();
		await row(name + ' user book').locator('.go-sync-default').click();
		await expect(row(name + ' user book').locator('.go-sync-default-on')).toHaveCount(1);
		await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the user dialog to close');

		const [[, {list: [saved]}]] = await admin.call([['User/get', {ids: [user.id], properties: ['syncSettings']}, 'u']]);

		expect(String(saved.syncSettings.account_id)).toBe(String(accountId));
		expect(saved.syncSettings.addressBooks.filter(b => b.isDefault).map(b => String(b.addressBookId))).toEqual([String(userBook)])
	} finally {
		try {
			await owner?.dispose();
			books.length && await admin.call([['AddressBook/set', {destroy: books}, 'd']]);

			for (const id of accounts) {
				await admin.legacy('email/account/delete', {id})
			}
		} finally {
			await user.dispose()
		}
	}
});
