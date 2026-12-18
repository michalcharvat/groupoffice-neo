import {apiCleanUp} from './apiCleanUp.mjs';
import {apiSession, component, credentials, expect, jmap, login, openSystemSettings, records, searchToolbar, test, until} from './neuralLink.mjs';
import {coreModule} from './settingsHelpers.mjs';

// System settings → Users (GO.users.SystemSettingsUserGrid) beyond the list toolbar (listToolbarUsers): the create
// user wizard (GO.users.CreateUserWizard), archive and "Show disabled", "Login as this user", the permissions
// overview (GO.permissions.AclOverviewDialog) and the user defaults (GO.users.UserDefaultsWindow).

const prefix = `e2eus${Date.now()}`,
	  EVERYONE = '2';

test.use({locale: 'en-GB'});
// archived users too: the default query leaves out disabled ones
test.afterEach(({baseURL}) => apiCleanUp(baseURL, [['User', {text: prefix, showDisabled: true}, u => u.username.startsWith(prefix), ['id', 'username']]]));

/**
 * Opens System settings → Users
 * @param {Object} app
 * @returns {Promise<{usersId: String, gridId: String, moreId: String}>}
 */
async function openUsers(app) {
	const dialogId = await openSystemSettings(app, 'users'),
		  usersId  = await component(app, {className: 'GO.users.SystemSettingsUserGrid'}, {rootId: dialogId});

	return {dialogId, usersId, gridId: await component(app, {reference: 'grid'}, {rootId: usersId}),
		moreId: await component(app, {reference: 'moreButton'}, {rootId: usersId})}
}

/**
 * A user made through JMAP
 * @param {Object} page
 * @param {String} name
 * @returns {Promise<String>} id
 */
async function createUser(page, name) {
	const [[, {created}]] = await jmap(page, [['User/set', {create: {u: {username: prefix + name, displayName: prefix + ' ' + name,
		email: `${prefix}${name}@example.com`, password: 'Tst-' + prefix + '-pw!', enabled: true}}}, 's']]);

	return String(created.u.id)
}

/**
 * Opens the row menu of a user by a right click and clicks an item
 * @param {Object} page
 * @param {Object} app
 * @param {String} gridId
 * @param {String} id user id
 * @param {String} text menu item
 */
async function rowMenu(page, app, gridId, id, text) {
	const {username} = (await records(app, gridId)).find(r => String(r.id) === id);

	// by its text (neo's row elements are reused, their number is not the record's), dispatched like the checks: the
	// grid in the dialog has no size of its own for Playwright's click
	// again while the closing search field still takes the menu away
	const cell = page.locator(`#${gridId} [role=row]:visible`).filter({hasText: username}).first().locator('[role=gridcell]').filter({hasText: username}).first(),
		  item = page.locator('.neo-menu-list:visible .neo-list-item').filter({hasText: text});

	await until(async () => {
		await cell.dispatchEvent('contextmenu');
		return item.waitFor({timeout: 2000}).then(() => true, () => false)
	}, 'the row menu');
	await item.click()
}

/**
 * Clicks Yes of the open confirm dialog
 */
async function clickYes(page, app) {
	const dialogId = await component(app, {className: 'GO.view.ConfirmDialog'});

	await page.locator('#' + await component(app, {reference: 'default-button'}, {rootId: dialogId})).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the confirm dialog to close')
}

test('the create user wizard checks the account and the password, generates one and starts with the default groups', async ({baseURL, neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const {settings: {defaultGroups = []}} = await coreModule(page),
		  app       = await neuralLink.connectToApp('go'),
		  {usersId} = await openUsers(app);

	await page.locator(`#${usersId}`).getByText('Add', {exact: true}).first().click();

	const wizardId = await component(app, {className: 'GO.users.CreateUserWizard'}),
		  wizard   = page.locator('#' + wizardId),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: wizardId});

	// a user name with a space is refused
	await wizard.locator('input[name="username"]').fill('no spaces');
	await wizard.locator('input[name="username"]').press('Tab');
	await expect(wizard).toContainText('You have invalid characters in the username');
	await wizard.locator('input[name="username"]').fill(prefix + 'w');
	await wizard.locator('input[name="displayName"]').fill(prefix + ' Wizard');

	// the recovery e-mail follows the e-mail until it is typed in itself
	await wizard.locator('input[name="email"]').pressSequentially(`${prefix}w@example.com`);
	await expect(wizard.locator('input[name="recoveryEmail"]')).toHaveValue(`${prefix}w@example.com`);

	// Password: too short and not confirmed → not saved, the Password card shown
	await wizard.getByText('Password', {exact: true}).first().click();
	const password = wizard.locator('input[name="password"]'),
		  confirmField = wizard.locator('.go-fieldset input[type="password"]').nth(1);

	await password.fill('abc');
	await confirmField.fill('abd');
	await page.locator('#' + saveId).click();
	await expect(wizard).toContainText(/Minimum length: \d+|The passwords didn't match/);
	expect((await app.queryComponent({id: wizardId}, ['id'])).length, 'the wizard stays open').toBe(1);

	// Generate password fills both fields and shows it once
	await wizard.getByText('Generate password', {exact: true}).click();
	await expect(wizard.locator('.go-createuser-generated')).toBeVisible();
	const generated = (await wizard.locator('.go-createuser-generated').innerText()).replace(/^Password: /, '');

	await expect(password).toHaveValue(generated);

	expect(generated.length).toBeGreaterThanOrEqual(12);
	await expect(confirmField).toHaveValue(generated);
	await expect(wizard.locator('.go-createuser-generated')).toHaveText('Password: ' + generated);

	// Groups: Everyone and the default groups of the user defaults
	await wizard.getByText('Groups', {exact: true}).first().click();
	const groupsId = await component(app, {reference: 'groups'}, {rootId: wizardId});

	await until(async () => {
		const value = ((await app.getComponent(groupsId, ['value'])).value || []).map(String);
		return [EVERYONE, ...defaultGroups.map(String)].every(id => value.includes(id))
	}, 'Everyone and the default groups checked');

	// Save: the user is made, its account dialog opens
	await page.locator('#' + saveId).click();
	const accountId = await component(app, {className: 'GO.usersettings.UserSettingsDialog'}),
		  [, [, {list: [user]}]] = await jmap(page, [['User/query', {filter: {text: prefix + 'w'}}, 'q'],
			  ['User/get', {'#ids': {resultOf: 'q', name: 'User/query', path: '/ids'}, properties: ['id', 'username', 'displayName', 'email', 'recoveryEmail', 'groups']}, 'g']]);

	expect(user).toMatchObject({username: prefix + 'w', displayName: prefix + ' Wizard', email: `${prefix}w@example.com`, recoveryEmail: `${prefix}w@example.com`});
	expect(user.groups.map(String)).toEqual(expect.arrayContaining([EVERYONE, ...defaultGroups.map(String)]));
	expect(String((await app.getComponent(accountId, ['entityId'])).entityId)).toBe(String(user.id));
	await app.callMethod(accountId, 'close');

	// the generated password logs the user in
	const session = await apiSession(baseURL, {username: prefix + 'w', password: generated});
	await session.dispose()
});

test('archive disables a user, "Show disabled" lists them, the own account is never archived', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const id  = await createUser(page, 'a'),
		  app = await neuralLink.connectToApp('go'),
		  {usersId, gridId, moreId} = await openUsers(app),
		  shown = async () => (await records(app, gridId)).map(r => String(r.id));

	await searchToolbar(page, app, moreId, prefix);
	await until(async () => (await shown()).includes(id), 'the user in the grid');
	await page.keyboard.press('Escape');

	await rowMenu(page, app, gridId, id, 'Archive user');
	await expect(page.locator('.neo-dialog, .go-window').filter({hasText: 'Archiving a user will disable them'}).first()).toBeVisible();
	await clickYes(page, app);
	await until(async () => {
		const [[, {list: [u]}]] = await jmap(page, [['User/get', {ids: [id], properties: ['enabled']}, 'g']]);
		return u.enabled === false
	}, 'the user disabled on the server');
	await until(async () => !(await shown()).includes(id), 'the disabled user leaves the grid');

	// Show disabled: back in the list; pressed again: gone
	const showId = await component(app, {reference: 'showDisabled'}, {rootId: usersId});

	await page.locator('#' + showId).click();
	await until(async () => (await shown()).includes(id), 'the disabled user shown');
	await page.locator('#' + showId).click();
	await until(async () => !(await shown()).includes(id), 'the disabled user hidden again');

	// the own account: an error, nothing archived
	await searchToolbar(page, app, moreId, credentials('admin_').username);
	const me = String((await (await page.request.get('/api/jmap.php')).json()).userId);

	await until(async () => (await shown()).includes(me), 'the own account in the grid');
	await page.keyboard.press('Escape');
	await rowMenu(page, app, gridId, me, 'Archive user');
	await expect(page.locator('.neo-toast').filter({hasText: "You can't archive yourself"})).toBeVisible();
	const [[, {list: [self]}]] = await jmap(page, [['User/get', {ids: [me], properties: ['enabled']}, 'g']]);
	expect(self.enabled).toBe(true)
});

test('"Login as this user" switches the session to that user after the confirmation', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const id  = await createUser(page, 'l'),
		  app = await neuralLink.connectToApp('go'),
		  {gridId, moreId} = await openUsers(app);

	await searchToolbar(page, app, moreId, prefix);
	await until(async () => (await records(app, gridId)).some(r => String(r.id) === id), 'the user in the grid');
	await page.keyboard.press('Escape');

	await rowMenu(page, app, gridId, id, 'Login as this user');
	await expect(page.locator('.neo-dialog, .go-window').filter({hasText: 'You will have to log out to return to your own account'}).first()).toBeVisible();
	await clickYes(page, app);

	await until(async () => {
		const session = await (await page.request.get('/api/jmap.php')).json().catch(() => ({}));
		return String(session.userId) === id
	}, 'the session of the user');

	// back to the administrator for the clean up; leave the app first, it reloads itself as the user
	await page.goto('about:blank');
	await page.context().clearCookies();
	await login(page, credentials('admin_'))
});

test('the permissions overview lists who has which level, filtered by groups and by module', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go'),
		  {moreId} = await openUsers(app);

	await page.locator('#' + moreId).click();
	await page.locator('.neo-menu-list:visible .neo-list-item').filter({hasText: 'Permissions overview'}).click();

	const dialogId = await component(app, {className: 'GO.permissions.AclOverviewDialog'}),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: dialogId}),
		  dialog   = page.locator('#' + dialogId);

	await until(async () => (await records(app, gridId)).length > 0, 'the rows');
	await expect(dialog).toContainText('Permissions overview');
	await expect(dialog.locator('.neo-grid-body, [role=grid]').first()).toContainText(/Read only|Write|Manage/);

	// Groups: only group rows (no user's personal group)
	await dialog.getByText('Groups', {exact: true}).click();
	await until(async () => {
		const rows = await records(app, gridId);
		return rows.length > 0 && rows.every(r => !r.userGroup)
	}, 'only groups');

	// Module: Notes → only rows of notes
	const moduleId = await component(app, {reference: 'module'}, {rootId: dialogId});

	await page.locator(`#${moduleId} input[role=combobox]`).click();
	await page.getByRole('option', {name: 'Notes', exact: true}).first().click();
	await until(async () => {
		const rows = await records(app, gridId);
		return rows.length > 0 && rows.every(r => r.module === 'notes')
	}, 'only rows of notes');
	await expect(dialog).toContainText('Notes');

	// All: users again
	await dialog.getByText('All', {exact: true}).click();
	await until(async () => (await records(app, gridId)).some(r => r.userGroup), 'user rows again');
	await app.callMethod(dialogId, 'close')
});

test('user defaults: Cancel asks before discarding a change, Save stores it', async ({baseURL, neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const {settings} = await coreModule(page),
		  original   = settings.defaultCurrency,
		  app        = await neuralLink.connectToApp('go'),
		  {moreId}   = await openUsers(app),
		  openDefaults = async () => {
			  await page.locator('#' + moreId).click();
			  await page.locator('.neo-menu-list:visible .neo-list-item').filter({hasText: 'User defaults'}).click();

			  const id = await component(app, {className: 'GO.users.UserDefaultsWindow'});
			  await until(async () => (await app.getComponent(await component(app, {reference: 'saveButton'}, {rootId: id}), ['disabled'])).disabled === false, 'the defaults loaded');
			  return id
		  };

	try {
		let windowId = await openDefaults();
		const currency = () => page.locator(`#${windowId} input[name="settings.defaultCurrency"]`),
			  confirmText = page.locator('.neo-dialog, .go-window').filter({hasText: 'discard your changes'}).first();

		await currency().fill('E2E');

		// Cancel → asked; No keeps the window and the change
		await page.locator('#' + windowId).getByText('Cancel', {exact: true}).click();
		await expect(confirmText).toBeVisible();
		const askId = await component(app, {className: 'GO.view.ConfirmDialog'});
		await page.locator('#' + askId).getByText('No', {exact: true}).click();
		await until(async () => !(await app.queryComponent({id: askId}, ['id'])).length, 'the question closed');
		await expect(currency()).toHaveValue('E2E');

		// Escape in the window → asked; Yes closes, nothing saved
		await currency().press('Tab');
		await page.keyboard.press('Escape');
		await clickYes(page, app);
		await until(async () => !(await app.queryComponent({id: windowId}, ['id'])).length, 'the window closed');
		expect((await coreModule(page)).settings.defaultCurrency).toBe(original);

		// Save stores it
		windowId = await openDefaults();
		await currency().fill('E2E');
		await page.locator('#' + windowId).getByText('Save', {exact: true}).click();
		await until(async () => !(await app.queryComponent({id: windowId}, ['id'])).length, 'the window closed after save');
		expect((await coreModule(page)).settings.defaultCurrency).toBe('E2E')
	} finally {
		// its own session: the page's may be stuck behind a failed step
		const admin = await apiSession(baseURL, credentials('admin_')),
			  [[, {ids: [coreId]}]] = await admin.call([['Module/query', {filter: {name: 'core', package: 'core'}}, 'q']]);

		try {
			const [[, {notUpdated}]] = await admin.call([['Module/set', {update: {[coreId]: {settings: {defaultCurrency: original}}}}, 's']]);
			expect(notUpdated, 'defaultCurrency restored').toBeFalsy()
		} finally {
			await admin.dispose()
		}
	}
});
