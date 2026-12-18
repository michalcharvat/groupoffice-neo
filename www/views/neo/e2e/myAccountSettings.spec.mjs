import {component, confirm, credentials, expect, jmap, login, openMyAccount, test, until} from './neuralLink.mjs';
import {dialogButton, exists} from './settingsHelpers.mjs';

// My account (GO.usersettings.UserSettingsDialog, docs/neo-test-coverage.md card C05) as a plain user (neotest) and
// as an administrator (neoadmin): the Account card (password checks, the current password a plain user must give),
// Notifications (mute all), Look & feel (a regional setting reloads the page, the colour scheme preview, reset of
// windows and grids). Each test puts back what it changes.

/**
 * The logged in user's id and some of its properties
 * @param {Object} page
 * @param {String[]} properties
 */
async function me(page, properties) {
	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [userId], properties: ['id', ...properties]}, 'g']]);

	return user
}

/**
 * Sets the user's properties back
 * @param {Object} page
 * @param {Object} values
 */
async function setMe(page, values) {
	const {id} = await me(page, []);

	const [[, {notUpdated}]] = await jmap(page, [['User/set', {update: {[id]: values}}, 's']]);

	expect(notUpdated, 'user settings put back').toBeFalsy()
}

/**
 * Opens My account, waits until it loaded and shows the card `title`
 * @param {Object} page
 * @param {Object} app
 * @param {String} [title] a card of the list
 * @returns {Promise<{dialogId: String, saveId: String}>}
 */
async function openAccount(page, app, title = null) {
	const dialogId = await openMyAccount(app),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'My account loaded', 30000);

	if (title) {
		const cardsId = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId});

		await page.locator(`#${cardsId} > .neo-tab-header-toolbar`).getByText(title, {exact: true}).click()
	}

	return {dialogId, saveId}
}

/**
 * A field's DOM element by its name
 * @param {Object} page
 * @param {Object} app
 * @param {String} rootId
 * @param {String} name
 */
async function field(page, app, rootId, name) {
	return page.locator('#' + await component(app, {name}, {rootId}))
}

test('Account: the passwords must match, a generated one is shown, a plain user must give the current password', async ({neuralLink, page}) => {
	await login(page);

	const app = await neuralLink.connectToApp('go'),
		  {dialogId, saveId} = await openAccount(page, app),
		  panelId = await component(app, {className: 'GO.usersettings.AccountSettingsPanel'}, {rootId: dialogId}),
		  panel   = page.locator('#' + panelId),
		  error   = page.locator(`#${dialogId} .go-form-error`),
		  confirmField = page.locator('#' + await component(app, {reference: 'passwordConfirm'}, {rootId: panelId}) + ' input');

	// a plain user: no login switch and no disk quota
	await expect(panel.getByText('Login enabled')).toHaveCount(0);
	await expect(panel.getByText('Disk space')).toHaveCount(0);

	// two different passwords: refused on the Account card, nothing sent
	await (await field(page, app, panelId, 'password')).locator('input').fill('e2e-One-pass-1');
	await confirmField.fill('e2e-Two-pass-2');
	await page.locator('#' + saveId).click();
	await expect(error).toHaveText("The passwords didn't match");
	expect(await exists(app, dialogId)).toBe(true);

	// Generate password: both fields get it, and it is shown once to pass it on
	await panel.getByText('Generate password', {exact: true}).click();

	const generated = page.locator('#' + await component(app, {reference: 'generated'}, {rootId: panelId}));

	await expect(generated).toBeVisible();

	const password = (await generated.innerText()).replace(/^Password: /, '');

	expect(password.length).toBeGreaterThanOrEqual(12);
	expect(await (await field(page, app, panelId, 'password')).locator('input').inputValue()).toBe(password);
	expect(await confirmField.inputValue()).toBe(password);
	// typing hides it again
	await confirmField.fill(password + 'x');
	await expect(generated).toBeHidden();
	await confirmField.fill(password);

	// a plain user changing the password: the current one is asked; a wrong one is refused by the server
	await page.locator('#' + saveId).click();

	const promptId = await component(app, {className: 'GO.PasswordPrompt'});

	await expect(page.locator('#' + promptId)).toContainText('Provide your current password to save your user settings.');
	await page.locator(`#${promptId} input[type=password]`).fill('wrong-' + Date.now());
	await page.locator(`#${promptId} input[type=password]`).press('Enter');
	await expect(error).toHaveText('The current password you entered was incorrect', {timeout: 20000});
	expect(await exists(app, dialogId)).toBe(true);

	// the password is unchanged: the login still works (below, after Cancel)
	await dialogButton(page, dialogId, 'Cancel').click();
	await confirm(app, true);
	await until(async () => !await exists(app, dialogId), 'the dialog to close');
	expect((await page.request.post('/api/auth.php', {data: credentials()})).status()).toBe(201)
});

test('Account as an administrator: disk quota and login switch, the Visible to card', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go'),
		  {dialogId} = await openAccount(page, app),
		  panel = page.locator('#' + await component(app, {className: 'GO.usersettings.AccountSettingsPanel'}, {rootId: dialogId}));

	await expect(panel.getByText('Login enabled', {exact: true})).toBeVisible();
	await expect(panel.getByText('Force password change', {exact: true})).toBeVisible();
	await expect(panel.getByText('Disk quota (MB)')).toBeVisible();

	// Visible to: the share panel of the user's personal group
	const cardsId = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId});

	await page.locator(`#${cardsId} > .neo-tab-header-toolbar`).getByText('Visible to', {exact: true}).click();

	const visibleId = await component(app, {className: 'GO.usersettings.VisibleToPanel'}, {rootId: dialogId}),
		  shareId   = await component(app, {reference: 'sharePanel'}, {rootId: visibleId}),
		  {personalGroup} = await me(page, ['personalGroup']);

	await until(async () => String((await app.getComponent(shareId, ['entity.id']))['entity.id']) === String(personalGroup.id),
		'the personal group\'s permissions');
	expect((await app.getComponent(shareId, ['entity.entity']))['entity.entity']).toBe('Group');
	await app.callMethod(dialogId, 'close')
});

test('Notifications: "Mute all sounds" turns the other sounds off and is saved', async ({neuralLink, page}) => {
	await login(page);

	const before = await me(page, ['mute_sound', 'mute_reminder_sound', 'mute_new_mail_sound']);

	try {
		await setMe(page, {mute_sound: false});

		const app = await neuralLink.connectToApp('go'),
			  {dialogId, saveId} = await openAccount(page, app, 'Notifications'),
			  panelId  = await component(app, {className: 'GO.usersettings.NotificationPanel'}, {rootId: dialogId}),
			  reminder = await component(app, {reference: 'muteReminder'}, {rootId: panelId}),
			  mail     = await component(app, {reference: 'muteMail'}, {rootId: panelId});

		await until(async () => (await app.getComponent(reminder, ['disabled'])).disabled === false, 'the sounds loaded');
		await expect(page.locator('#' + panelId).getByText('Mail reminders', {exact: true})).toBeVisible();
		await page.locator('#' + panelId).getByText('Mute all sounds', {exact: true}).click();
		await until(async () => (await app.getComponent(reminder, ['disabled'])).disabled === true, 'reminder sounds off');
		expect((await app.getComponent(mail, ['disabled'])).disabled).toBe(true);

		await page.locator('#' + saveId).click();
		await until(async () => !await exists(app, dialogId), 'the dialog to close after save');
		expect((await me(page, ['mute_sound'])).mute_sound).toBe(true);

		// opened again: still muted, the others still off
		const again = await openAccount(page, app, 'Notifications'),
			  reminderAgain = await component(app, {reference: 'muteReminder'}, {rootId: again.dialogId});

		await until(async () => (await app.getComponent(reminderAgain, ['disabled'])).disabled === true, 'the others off after load');
		await app.callMethod(again.dialogId, 'close')
	} finally {
		await setMe(page, before)
	}
});

test('Look & feel: a new date format reloads the page with it; the colour scheme preview goes back on Cancel', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page);

	const before = await me(page, ['dateFormat', 'themeColorScheme']);

	try {
		let app = await neuralLink.connectToApp('go');

		const {dialogId} = await openAccount(page, app, 'Look & feel'),
			  panelId = await component(app, {className: 'GO.usersettings.LookAndFeelPanel'}, {rootId: dialogId}),
			  dark    = () => page.evaluate(() => document.body.classList.contains('dark'));

		// the scheme previews at once; Cancel puts back the saved one
		const wasDark = await dark(),
			  other   = wasDark ? 'Light' : 'Dark';

		await page.locator('#' + panelId).getByText(other, {exact: true}).click();
		await until(async () => await dark() === !wasDark, 'the preview');
		await dialogButton(page, dialogId, 'Cancel').click();
		await confirm(app, true);
		await until(async () => !await exists(app, dialogId), 'the dialog to close');
		await until(async () => await dark() === wasDark, 'the saved scheme back');
		expect((await me(page, ['themeColorScheme'])).themeColorScheme).toBe(before.themeColorScheme);

		// a regional setting: saved, and the page loads again to use it
		const again    = await openAccount(page, app, 'Look & feel'),
			  lookId   = await component(app, {className: 'GO.usersettings.LookAndFeelPanel'}, {rootId: again.dialogId}),
			  format   = await component(app, {name: 'dateFormat'}, {rootId: lookId}),
			  next     = before.dateFormat === 'Y-m-d' ? 'd.m.Y' : 'Y-m-d',
			  reloaded = page.waitForEvent('load', {timeout: 60000});

		await app.setProperties(format, {value: next});
		await page.locator('#' + again.saveId).click();
		await reloaded;
		await until(async () => (await me(page, ['dateFormat'])).dateFormat === next, 'the date format saved');
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000})
	} finally {
		await setMe(page, {dateFormat: before.dateFormat, themeColorScheme: before.themeColorScheme})
	}
});

test('Look & feel: "Reset windows and grids" asks, then resets and loads the page again', async ({neuralLink, page}) => {
	await login(page);

	const app = await neuralLink.connectToApp('go'),
		  {dialogId} = await openAccount(page, app, 'Look & feel'),
		  panel = page.locator('#' + await component(app, {className: 'GO.usersettings.LookAndFeelPanel'}, {rootId: dialogId}));

	await panel.getByText('Reset windows and grids', {exact: true}).click();
	await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'})))
		.toContainText('reset all grid columns, windows, panel sizes etc. to the factory defaults');
	await confirm(app, false);
	expect(await exists(app, dialogId)).toBe(true);

	const reloaded = page.waitForEvent('load', {timeout: 60000});

	await panel.getByText('Reset windows and grids', {exact: true}).click();
	await confirm(app, true);
	await reloaded;
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000})
});
