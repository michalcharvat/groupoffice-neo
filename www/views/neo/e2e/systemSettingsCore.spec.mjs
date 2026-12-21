import {component, confirm, credentials, expect, jmap, login, openSystemSettings, test, until} from './neuralLink.mjs';
import {coreModule, dialogButton, domQuiet, exists, openCard, setCoreSettings, settingsReady} from './settingsHelpers.mjs';

// System settings as an administrator (docs/neo-test-coverage.md, card C05): the dialog (GO.systemsettings.Dialog:
// card list, the card in the address, invalid cards, discard question), the core settings cards Search,
// Notifications and Authentication (GO.systemsettings.Panel load and save), and Register (GO.license.LicenseDialog).
// Each test puts back the settings it changes.

const MAILPIT = process.env.NEO_MAILPIT || 'http://localhost:8025';

const CORE_TITLES = ['General', 'Appearance', 'Notifications', 'Authentication', 'Search', 'Users', 'Groups', 'Custom fields',
	'Default permissions', 'Modules', 'Tools', 'Oauth 2.0', 'Manage system tasks'];

test('the card list, the card in the address, Cancel asks before discarding a change', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  before   = (await coreModule(page)).settings.searchExcludedEntities,
		  dialogId = await openSystemSettings(app);

	await settingsReady(app, dialogId);

	const cardsId = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId}),
		  list    = page.locator(`#${cardsId} > .neo-tab-header-toolbar`);

	// an administrator sees every core card, in this order, before the modules' cards
	for (const title of CORE_TITLES) {
		await expect(list.getByText(title, {exact: true})).toBeVisible()
	}

	const texts = await list.locator('.neo-tab-header-button').allInnerTexts(),
		  index = title => texts.findIndex(text => text.trim().endsWith(title));

	expect(CORE_TITLES.map(index)).toEqual([...CORE_TITLES.keys()]);

	// the first card shows, and the address follows the card a user picks
	await expect(page).toHaveURL(/#systemsettings\/general$/);

	const searchId = await openCard(page, app, dialogId, 'Search', 'GO.systemsettings.SearchPanel');

	await expect(page).toHaveURL(/#systemsettings\/search$/);

	// a change, then Cancel: asked first; No keeps the dialog and the change
	const boxId = await component(app, {className: 'GO.form.BoolCheckBox'}, {rootId: searchId});

	const checked = (await app.getComponent(boxId, ['checked'])).checked;

	await page.locator('#' + boxId).locator('.neo-checkbox-label').click();
	await until(async () => (await app.getComponent(boxId, ['checked'])).checked === !checked, 'the box toggled');
	await dialogButton(page, dialogId, 'Cancel').click();
	await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'}))
		.getByText('Are you sure you want to close this window and discard your changes?')).toBeVisible();
	await confirm(app, false);
	expect(await exists(app, dialogId)).toBe(true);

	// Yes: closed, nothing saved
	await dialogButton(page, dialogId, 'Cancel').click();
	await confirm(app, true);
	await until(async () => !await exists(app, dialogId), 'the dialog to close');
	expect((await coreModule(page)).settings.searchExcludedEntities).toEqual(before);

	// unchanged: Escape closes without a question
	const againId = await openSystemSettings(app, 'search');

	await settingsReady(app, againId);
	await page.keyboard.press('Escape');
	await until(async () => !await exists(app, againId), 'the dialog to close on Escape');
	expect((await app.queryComponent({className: 'GO.view.ConfirmDialog'}, ['id'])).length).toBe(0);

	// the address opens System settings on its card (a link to a card)
	const [main] = await app.queryComponent({className: 'GO.view.MainView'}, ['windowId']);

	await app.setRoute('systemsettings/oauth2', main.properties.windowId);

	const routedId = await component(app, {className: 'GO.systemsettings.Dialog'});

	await settingsReady(app, routedId);
	await expect(page.locator('#' + await component(app, {className: 'GO.oauth.SystemSettingsPanel'}, {rootId: routedId}))).toBeVisible();
	await app.callMethod(routedId, 'close')
});

test('Search: an unchecked item is excluded from the search index, checked again it is back', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  before = (await coreModule(page)).settings.searchExcludedEntities || [],
		  first  = await openSystemSettings(app, 'search');

	await settingsReady(app, first);

	// the item with the fewest records in the search index: excluding it drops their keywords, included again the
	// server only marks them for a rebuild (its cron), so the other specs' searches stay as they are
	const names = (await app.queryComponent({className: 'GO.form.BoolCheckBox'}, ['name'])).map(c => c.properties.name)
			  .filter(name => String(name).startsWith('search.')).map(name => name.substring(7)).filter(name => !before.includes(name)),
		  total = async name => (await jmap(page, [['Search/query', {filter: {entities: [{name}]}, limit: 1, calculateTotal: true}, 'q']]))[0][1].total;
	let entity = null, least = Infinity;

	for (const name of names) {
		const count = await total(name);

		count < least && (entity = name, least = count)
	}

	await app.callMethod(first, 'close');
	expect(entity, 'a search item to exclude').toBeTruthy();

	try {
		for (const excluded of [true, false]) {
			const dialogId = await openSystemSettings(app, 'search'),
				  saveId   = await settingsReady(app, dialogId),
				  panelId  = await component(app, {className: 'GO.systemsettings.SearchPanel'}, {rootId: dialogId}),
				  boxId    = await component(app, {name: 'search.' + entity}, {rootId: panelId});

			// loaded from the server: checked while the item is searched
			expect((await app.getComponent(boxId, ['checked'])).checked).toBe(excluded);
			await page.locator('#' + boxId).locator('.neo-checkbox-label').click();
			await until(async () => (await app.getComponent(boxId, ['checked'])).checked === !excluded, 'the box toggled');
			await page.locator('#' + saveId).click();
			await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save');
			await until(async () => ((await coreModule(page)).settings.searchExcludedEntities || []).includes(entity) === excluded,
				excluded ? entity + ' excluded' : entity + ' searched again');
			// the other excluded items stay
			expect(((await coreModule(page)).settings.searchExcludedEntities || []).filter(e => e !== entity).sort())
				.toEqual([...before].sort())
		}
	} finally {
		await setCoreSettings(page, {searchExcludedEntities: before});
		// included again the server only marks the records: "Update search index" (Tools) puts their keywords back
		const {securityToken, CSRFToken} = await (await page.request.get('/api/jmap.php')).json(),
			  rebuilt = await page.request.get('/index.php?' + new URLSearchParams({r: 'maintenance/buildSearchCache', security_token: securityToken}),
				  {headers: {'X-CSRF-Token': CSRFToken}, timeout: 120000});

		expect(rebuilt.ok(), 'the search index rebuilt').toBe(true)
	}
});

test('Notifications: "None" turns off the certificate check, a test message is sent with the typed server', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  {settings} = await coreModule(page),
		  dialogId = await openSystemSettings(app, 'notifications');

	await settingsReady(app, dialogId);

	const panelId    = await component(app, {className: 'GO.systemsettings.NotificationsPanel'}, {rootId: dialogId}),
		  encryption = await component(app, {name: 'settings.smtpEncryption'}, {rootId: panelId}),
		  verify     = await component(app, {name: 'settings.smtpEncryptionVerifyCertificate'}, {rootId: panelId}),
		  port       = await component(app, {name: 'settings.smtpPort'}, {rootId: panelId}),
		  panel      = page.locator('#' + panelId),
		  // typed, not saved: the message must go to this run's own address
		  address    = `e2e-c05-${Date.now()}@example.localhost`,
		  sent       = () => page.locator('.neo-toast', {hasText: 'A message was sent successfully to ' + address});

	// the stored null shows as "None", and with it the certificate is not checked
	expect(await app.callMethod(encryption, 'getSubmitValue') || null).toBe(settings.smtpEncryption || null);
	// the stored value shows as its option, "None" too
	await expect(page.locator(`#${encryption} input[role=combobox]`)).toHaveValue(({tls: 'TLS', ssl: 'SSL'})[settings.smtpEncryption] || 'None');
	await until(async () => (await app.getComponent(verify, ['disabled'])).disabled === !settings.smtpEncryption, 'Verify certificate follows the encryption');

	await app.setProperties(encryption, {value: 'tls'});
	await until(async () => (await app.getComponent(verify, ['disabled'])).disabled === false, 'Verify certificate on with TLS');
	await app.setProperties(encryption, {value: ''});
	await expect(page.locator(`#${encryption} input[role=combobox]`)).toHaveValue('None');
	await until(async () => (await app.getComponent(verify, ['disabled'])).disabled === true, 'Verify certificate off with None');
	await app.setProperties(encryption, {value: settings.smtpEncryption ?? ''});

	// the card's server (mailpit): the message arrives at the typed system address
	const since = new Date(Date.now() - 1000).toISOString();

	await panel.locator(`#${await component(app, {name: 'settings.systemEmail'}, {rootId: panelId})} input`).fill(address);
	await panel.getByText('Send test message', {exact: true}).click();
	await expect(sent()).toBeVisible({timeout: 30000});
	await until(async () => {
		const response = await page.request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}" subject:"Test message" after:"${since}"`)}`);

		return response.ok() && (await response.json()).messages?.length > 0
	}, 'the test message in mailpit', 30000);

	// the typed (unsaved) port is used: nothing listens there
	await panel.locator(`#${port} input`).fill('1');
	await panel.getByText('Send test message', {exact: true}).click();
	await expect(page.locator('.neo-toast', {hasText: 'Failed to send message to ' + address})).toBeVisible({timeout: 60000});
	// nothing saved
	expect(String((await coreModule(page)).settings.smtpPort)).toBe(String(settings.smtpPort));
	expect((await coreModule(page)).settings.systemEmail).toBe(settings.systemEmail);
	await app.callMethod(dialogId, 'close')
});

test('Save with an invalid field shows and marks its card and saves nothing', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  {settings} = await coreModule(page),
		  dialogId = await openSystemSettings(app, 'notifications'),
		  saveId   = await settingsReady(app, dialogId),
		  panelId  = await component(app, {className: 'GO.systemsettings.NotificationsPanel'}, {rootId: dialogId}),
		  emailId  = await component(app, {name: 'settings.systemEmail'}, {rootId: panelId}),
		  cardsId  = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId}),
		  index    = (await app.getComponent(cardsId, ['activeIndex'])).activeIndex;

	await domQuiet(page, dialogId);
	await page.locator(`#${emailId} input`).fill('');
	await openCard(page, app, dialogId, 'Search', 'GO.systemsettings.SearchPanel');
	await page.locator('#' + saveId).click();

	await expect(page.locator(`#${dialogId} .go-form-error`)).toHaveText('You have errors in your form. The invalid fields are marked.');
	expect((await app.getComponent(cardsId, ['activeIndex'])).activeIndex).toBe(index);
	await expect(page.locator(`#${cardsId} > .neo-tab-header-toolbar .neo-tab-header-button.go-invalid`)).toHaveCount(1);
	await expect(page.locator(`#${cardsId} > .neo-tab-header-toolbar .neo-tab-header-button.go-invalid`)).toContainText('Notifications');
	expect(await exists(app, dialogId)).toBe(true);
	expect((await coreModule(page)).settings.systemEmail).toBe(settings.systemEmail);

	await app.callMethod(dialogId, 'close')
});

test('Register: an empty key is refused, an invalid one reported, the license stays', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  {settings} = await coreModule(page);

	// the header user menu: Register
	await page.locator('.go-header-avatar').click();
	await page.locator('.neo-menu-list:visible').getByText('Register', {exact: true}).click();

	const dialogId = await component(app, {className: 'GO.license.LicenseDialog'}),
		  keyId    = await component(app, {reference: 'license'}, {rootId: dialogId}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
		  key      = page.locator(`#${keyId} textarea`),
		  error    = page.locator(`#${dialogId} .go-form-error`);

	// the saved key, editable (not set in config.php)
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the license loaded');
	expect((await app.getComponent(keyId, ['value'])).value).toBe(settings.license || '');
	await expect(page.locator(`#${dialogId}`).getByText('Get license now')).toBeVisible();

	await key.fill('   ');
	await page.locator('#' + saveId).click();
	await expect(error).toHaveText('Please enter the license key');

	await key.fill('not-a-license-' + Date.now());
	await page.locator('#' + saveId).click();
	await expect(page.locator('.neo-toast').last()).toBeVisible({timeout: 30000});
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog usable again');
	expect(await exists(app, dialogId)).toBe(true);
	expect((await coreModule(page)).settings.license).toBe(settings.license);

	await dialogButton(page, dialogId, 'Later').click();
	await until(async () => !await exists(app, dialogId), 'Later to close the dialog')
});

test('Appearance: a typed colour previews at once and goes on Cancel; a logo upload takes images only', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  {settings} = await coreModule(page),
		  dialogId = await openSystemSettings(app, 'appearance');

	await settingsReady(app, dialogId);

	const panelId = await component(app, {className: 'GO.systemsettings.AppearancePanel'}, {rootId: dialogId}),
		  dark    = await page.evaluate(() => document.body.classList.contains('dark')),
		  colorId = await component(app, {name: dark ? 'settings.primaryDark' : 'settings.primaryColor'}, {rootId: panelId}),
		  mainVar = () => page.evaluate(() => document.body.style.getPropertyValue('--fg-main'));

	// the colour of the shown scheme previews on the page while typing
	await page.locator(`#${colorId} input.go-colorfield-hex`).fill('AA0011');
	await until(async () => (await mainVar()).toLowerCase().includes('aa0011'), 'the preview of the typed colour');

	// a logo: a file that is no image is refused, an image is uploaded and shown, Reset removes it again
	const logoId = await component(app, {reference: 'logoId'}, {rootId: panelId}),
		  resetId = await component(app, {reference: 'logoIdReset'}, {rootId: panelId}),
		  upload  = page.locator(`#${panelId} .go-systemsettings-logo`).first().locator('input[type=file]'),
		  png     = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');

	await upload.setInputFiles({name: 'logo.txt', mimeType: 'text/plain', buffer: Buffer.from('no image')});
	await expect(page.locator('.neo-toast', {hasText: 'Please select an image'})).toBeVisible();
	expect((await app.getComponent(logoId, ['value'])).value || null).toBe(settings.logoId || null);

	await upload.setInputFiles({name: 'logo.png', mimeType: 'image/png', buffer: png});
	await until(async () => {
		const {value} = await app.getComponent(logoId, ['value']);
		return value && value !== settings.logoId
	}, 'the uploaded logo');
	expect((await app.getComponent(resetId, ['disabled'])).disabled).toBe(false);
	await expect(page.locator(`#${panelId} .go-systemsettings-logo-image`).first()).toHaveAttribute('style', /download\.php\?blob=/);
	await page.locator('#' + resetId).click();
	await until(async () => !(await app.getComponent(logoId, ['value'])).value, 'the logo removed');
	expect((await app.getComponent(resetId, ['disabled'])).disabled).toBe(true);

	// Cancel, discarding: the preview goes, nothing saved
	await dialogButton(page, dialogId, 'Cancel').click();
	await confirm(app, true);
	await until(async () => !await exists(app, dialogId), 'the dialog to close');
	await until(async () => !(await mainVar()).toLowerCase().includes('aa0011'), 'the preview gone');
	const after = (await coreModule(page)).settings;

	expect([after.primaryColor, after.primaryDark, after.logoId]).toEqual([settings.primaryColor, settings.primaryDark, settings.logoId])
});
