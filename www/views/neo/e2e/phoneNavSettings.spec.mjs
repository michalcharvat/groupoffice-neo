import {component, credentials, expect, login, openMyAccount, test, until} from './neuralLink.mjs';

// The phone bottom bar (MainView, max-width 576px) shows the modules the user picked in My account → Look & feel,
// in that order, "Menu" last; without a choice address book, e-mail, notes and tasks (those the user may open).

const shots = process.env.NEO_E2E_SHOTS;

/**
 * Picks the bar's modules in My account and saves
 * @param {Object} app
 * @param {import('@playwright/test').Page} page
 * @param {Array<String|null>} names '' ("None") or null (cleared) for none
 */
async function pick(app, page, names) {
	const dialogId = await openMyAccount(app),
		  panelId  = await component(app, {className: 'GO.usersettings.LookAndFeelPanel'}, {rootId: dialogId});

	// onLoad() fills the pickers with the stored list
	await until(async () => (await app.getComponent(await component(app, {reference: 'phoneNav-0'}, {rootId: panelId}), ['value'])).value, 'the stored bottom bar');

	for (let i = 0; i < names.length; i++) {
		await app.setProperties(await component(app, {reference: 'phoneNav-' + i}, {rootId: panelId}), {value: names[i]})
	}

	if (shots) {
		await page.locator('#' + dialogId + ' .neo-tab-header-button', {hasText: /Look/}).click();
		await page.locator('.go-fieldset', {hasText: 'Phone bottom bar'}).scrollIntoViewIfNeeded().catch(() => {});
		await page.screenshot({path: `${shots}/phone-nav-settings.png`})
	}

	await page.locator('#' + dialogId + ' .go-dialog-buttons .neo-button', {hasText: 'Save'}).click();
	await expect(page.locator('#' + dialogId)).toBeHidden({timeout: 20000})
}

test('Phone bottom bar: the user picks and orders its modules (neotest)', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({width: 390, height: 844});
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  mainId = await component(app, {className: 'GO.view.MainView'}),
		  bar    = page.locator('nav.go-bottom-nav'),
		  shown  = async () => (await app.getComponent(mainId, ['phoneNavModules'])).phoneNavModules;

	await expect(bar).toBeVisible();

	// the account's own choice, put back at the end
	const before = await shown();

	try {
		await pick(app, page, ['tasks', 'notes', null, '']);
		await until(async () => (await shown()).join() === 'tasks,notes', 'tasks and notes on the bar');
		await expect(bar.locator('.go-bottom-nav-item')).toHaveCount(3);
		await expect(bar.locator('.go-bottom-nav-item').last()).toHaveClass(/go-bottom-nav-menu/);
		await expect(bar.locator('.go-bottom-nav-item').first()).toContainText('Tasks');

		// a tap opens the module and marks it
		await bar.locator('.go-bottom-nav-item').nth(1).click();
		await until(async () => (await app.getComponent(mainId, ['activeModule'])).activeModule === 'notes', 'notes open');
		expect((await app.getComponent(await component(app, {reference: 'bottomNav'}), ['activeIndex'])).activeIndex).toBe(1);

		// a reload keeps the choice: from the server, this browser's copy is gone
		// src/State.mjs sends it after SERVER_DELAY (2 s), nothing sends it on unload
		await page.waitForTimeout(3000);
		await page.evaluate(() => localStorage.clear());
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
		const app2 = await neuralLink.connectToApp('go'),
			  main2 = await component(app2, {className: 'GO.view.MainView'});

		await until(async () => (await app2.getComponent(main2, ['phoneNavModules'])).phoneNavModules.join() === 'tasks,notes', 'the choice after a reload');
	} catch (e) {
		await page.screenshot({path: 'test-results/phoneNav-failure.png'});
		throw e
	} finally {
		const app3 = await neuralLink.connectToApp('go');

		await pick(app3, page, [...before, '', '', '', ''].slice(0, 4));
		// on the server before the page goes
		await page.waitForTimeout(3000)
	}
});
