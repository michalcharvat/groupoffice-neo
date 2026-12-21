import {component, credentials, expect, jmap, login, openSystemSettings, test, until} from './neuralLink.mjs';

// Dialogs and settings forms on a phone (max-width 576px, util/device.mjs PHONE_WIDTH): a full-screen dialog has only
// its close tool, field rows (fieldRow()) stack one per line, buttons with text are at least the touch size; Escape
// closes only the innermost dialog, also while a sub-dialog is still opening (phone and desktop).

const shots = process.env.NEO_E2E_SHOTS;

/**
 * The GO dialogs on the page, oldest first, as their header titles
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<String[]>}
 */
const dialogTitles = page => page.locator('.neo-dialog:visible > .neo-header-toolbar .neo-panel-header-text')
	.evaluateAll(els => els.map(el => el.textContent));

/**
 * Whether System settings lists a card (its module is installed), once the card list has loaded
 * @param {import('@playwright/test').Page} page
 * @param {String} dialogId
 * @param {String} title
 * @returns {Promise<Boolean>}
 */
async function hasCard(page, dialogId, title) {
	const cards = page.locator('#' + dialogId + ' .neo-tab-header-button');

	await expect(cards.nth(3)).toBeAttached({timeout: 30000});

	return await cards.filter({has: page.getByText(title, {exact: true})}).count() > 0
}

/**
 * Opens System settings on the Groups card and returns the dialog's id and its add button
 * @param {Object} app
 * @param {import('@playwright/test').Page} page
 */
async function groupsCard(app, page) {
	const dialogId = await openSystemSettings(app, 'groups'),
		  // the icon-only add tool (its glyph text), not a tab like "Address book"
		  add      = page.locator('#' + dialogId + ' .neo-button.no-text:visible').filter({hasText: /^add$/}).first();

	await expect(add).toBeVisible({timeout: 30000});

	return {dialogId, add}
}

for (const [name, viewport] of [['phone', {width: 390, height: 844}], ['desktop', {width: 1280, height: 900}]]) {
	test(`System settings (${name}): Escape closes only the innermost dialog (admin)`, async ({neuralLink, page}) => {
		test.setTimeout(90000);
		await page.setViewportSize(viewport);
		await login(page, credentials('admin_'));

		const app = await neuralLink.connectToApp('go'),
			  {add} = await groupsCard(app, page);

		// focus in a field of the sub-dialog
		await add.click();
		await until(async () => (await dialogTitles(page)).join() === 'System settings,Group', 'the Group dialog');
		await page.locator('.neo-dialog:visible').last().locator('input:visible').first().focus();
		await page.keyboard.press('Escape');
		await until(async () => (await dialogTitles(page)).join() === 'System settings', 'only the Group dialog closed');

		// Escape while the sub-dialog is still opening: it belongs to the sub-dialog, System settings stays. (When the
		// Group dialog wins the race and takes the focus first, the Escape closes it: also right.)
		await add.click();
		await page.keyboard.press('Escape');
		await page.waitForTimeout(3000);
		expect((await dialogTitles(page))[0]).toBe('System settings');

		if ((await dialogTitles(page)).includes('Group')) {
			await component(app, {className: 'GO.groups.GroupDialog'});
			await until(() => page.evaluate(() => document.activeElement.closest('.neo-dialog')?.querySelector('.neo-panel-header-text')?.textContent === 'Group'),
				'the focus in the Group dialog');
			await page.keyboard.press('Escape');
			await until(async () => (await dialogTitles(page)).join() === 'System settings', 'the Group dialog closed');
		}

		await page.keyboard.press('Escape');
		await until(async () => (await dialogTitles(page)).length === 0, 'System settings closed')
	});
}

test('Phone: a full-screen dialog has only the close tool, buttons keep the touch size (admin)', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	await page.setViewportSize({width: 390, height: 844});
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go'),
		  {dialogId, add} = await groupsCard(app, page),
		  tools = id => page.locator('#' + id + ' > .neo-header-toolbar');

	// System settings itself and its add dialog
	await expect(tools(dialogId).locator('.go-tool-close')).toBeVisible();
	await expect(tools(dialogId).locator('.go-tool-maximize')).toBeHidden();
	await expect(tools(dialogId).locator('.go-tool-popout')).toBeHidden();

	await add.click();
	await until(async () => (await dialogTitles(page)).length === 2, 'the Group dialog');

	const subId = await page.locator('.neo-dialog:visible').last().getAttribute('id');

	await expect(tools(subId).locator('.go-tool-close')).toBeVisible();
	await expect(tools(subId).locator('.go-tool-maximize')).toBeHidden();
	await expect(tools(subId).locator('.go-tool-popout')).toBeHidden();
	shots && await page.screenshot({path: `${shots}/phone-dialog-tools.png`});
	await page.keyboard.press('Escape');

	// wider: the tools are back
	await page.setViewportSize({width: 1280, height: 900});
	await expect(tools(dialogId).locator('.go-tool-maximize')).toBeVisible();
	await page.setViewportSize({width: 390, height: 844});

	// Modules: the segmented filter buttons are at least 44px wide and high
	await app.callMethod(await component(app, {className: 'GO.view.MainView'}), 'openSystemSettings', ['modules']);

	const segments = page.locator('#' + dialogId + ' .go-segments .go-segment:visible');

	await expect(segments.first()).toBeVisible({timeout: 30000});

	for (const box of await segments.evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON()))) {
		expect(box.width).toBeGreaterThanOrEqual(44);
		expect(box.height).toBeGreaterThanOrEqual(44);
	}
	shots && await page.screenshot({path: `${shots}/phone-modules-segments.png`});
	await app.callMethod(dialogId, 'close')
});

test('Phone: a Test connection button is at least 44px high (sf/messenger, admin)', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	await page.setViewportSize({width: 390, height: 844});
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'messenger');

	test.skip(!await hasCard(page, dialogId, 'Messenger'), 'sf/messenger is not installed');

	const panelId = await component(app, {className: 'GO.sf.messenger.view.SystemSettingsPanel'}, {rootId: dialogId});

	const button = page.locator('#' + panelId + ' .neo-button', {hasText: 'Test connection'});

	await expect(button).toBeVisible({timeout: 30000});
	expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
	shots && await page.screenshot({path: `${shots}/phone-test-connection.png`});

	// desktop: it no longer shrinks to its text line either
	await page.setViewportSize({width: 1280, height: 900});
	await expect(button).toBeVisible();
	expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(40);
	await app.callMethod(dialogId, 'close')
});

test('Phone: the Issuer dialog has one field per row (sf/invoices, admin)', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	await page.setViewportSize({width: 390, height: 844});
	await login(page, credentials('admin_'));

	const [[, {ids}]] = await jmap(page, [['Module/query', {filter: {package: 'sf', name: 'invoices'}}, 'q']]);
	test.skip(!ids.length, 'sf/invoices is not installed');

	const app = await neuralLink.connectToApp('go'),
		  // sf/invoices registers as 'sfinvoices'; 'invoices' is the card of amd/invoices, with the same title
		  dialogId = await openSystemSettings(app, 'sfinvoices');

	const gridId = await component(app, {className: 'GO.sf.invoices.view.IssuerGrid'}, {rootId: dialogId});

	await app.callMethod(gridId, 'edit', [null]);

	const issuerId = await component(app, {className: 'GO.sf.invoices.view.IssuerDialog'}),
		  row      = page.locator('#' + issuerId + ' .go-field-row').filter({has: page.locator('input[name="city"]')});

	await expect(row).toBeVisible({timeout: 30000});

	const [city, zip] = await Promise.all(['city', 'zip'].map(name =>
		row.locator(`input[name="${name}"]`).evaluate(el => el.closest('.neo-textfield').getBoundingClientRect().toJSON())));

	// stacked: zip below city, both the row's full width
	expect(zip.top).toBeGreaterThanOrEqual(city.bottom);
	expect(Math.abs(zip.width - city.width)).toBeLessThan(2);
	shots && await page.screenshot({path: `${shots}/phone-issuer-fields.png`});

	await app.callMethod(issuerId, 'close');
	await app.callMethod(dialogId, 'close')
});
