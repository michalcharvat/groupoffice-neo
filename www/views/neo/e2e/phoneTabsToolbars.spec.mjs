import {component, credentials, expect, login, openSystemSettings, test, until} from './neuralLink.mjs';

// Phones (390 x 844): a tab bar whose tabs don't fit scrolls, fades at the edge where more tabs are and scrolls the
// pressed tab into view (src/tab/tabScroll.mjs); toolbar buttons that don't fit go to a ⋮ menu (src/toolbar/overflow.mjs).
// System settings cards: Manage system tasks (core), Sync and Invoices (amd: skipped where the module is missing).

const shots = process.env.NEO_E2E_SHOTS,
	  phone = {width: 390, height: 844};

/**
 * Opens a System settings card on its page and waits for its content.
 * @returns {Promise<{app: Object, dialogId: String, body: import('@playwright/test').Locator}>}
 */
async function openCard(neuralLink, page, card) {
	await page.setViewportSize(phone);
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, card),
		  cardsId  = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId}),
		  dialog   = page.locator('#' + dialogId);

	await until(async () => (await app.getComponent(cardsId, ['cardShown'])).cardShown, 'the card page', 40000);
	await expect(dialog.getByText('Loading...').first()).toBeHidden({timeout: 40000});
	await expect(dialog.getByText('Loading...').last()).toBeHidden({timeout: 40000});

	return {app, dialogId, body: page.locator('#' + cardsId + ' > .neo-tab-body-container')}
}

/** Whether a card exists (its module is installed) */
async function hasCard(page, app, dialogId, title) {
	return page.locator('#' + dialogId + ' .neo-tab-header-button', {hasText: title}).count().then(count => count > 0)
}

/** The right edge of an element's box */
const right = async locator => {
	const box = await locator.boundingBox();

	return box.x + box.width
};

/**
 * Every button of a toolbar is on the screen or in its ⋮ menu, and the menu runs it.
 * @returns {Promise<String[]>} texts of the moved buttons
 */
async function expectAllReachable(page, toolbar) {
	const moved = await toolbar.locator('> .go-tb-overflowed .neo-button-text').allTextContents(),
		  shown = toolbar.locator('> .neo-button:not(.go-tb-overflowed)');

	for (let i = 0; i < await shown.count(); i++) {
		expect(await right(shown.nth(i)), await shown.nth(i).innerText()).toBeLessThanOrEqual(phone.width)
	}

	expect(moved.length).toBeGreaterThan(0);
	await toolbar.locator('> .go-tb-overflow-button').click();

	const menu = page.locator('.go-menu').last();

	for (const text of moved) {
		await expect(menu.getByText(text, {exact: true})).toBeVisible()
	}

	return moved
}

test('Manage system tasks on a phone: buttons that do not fit are in ⋮ (admin)', async ({neuralLink, page}) => {
	test.setTimeout(120_000);

	const {app, dialogId, body} = await openCard(neuralLink, page, 'cron'),
		  toolbar = body.locator('.neo-toolbar:visible', {hasText: 'Refresh'}).first();

	await expect(toolbar.locator('> .go-tb-overflow-button')).toBeVisible();
	// the title and Add stay, the last buttons move
	await expect(toolbar.getByText('Add', {exact: true})).toBeVisible();
	const moved = await expectAllReachable(page, toolbar);

	expect(moved).toContain('Refresh');
	shots && await page.screenshot({path: `${shots}/phone-cron-menu.png`});

	// a tap on a moved button closes the menu (that it runs the button: the Sync test, Rebuild All)
	await page.locator('.go-menu').last().getByText('Refresh', {exact: true}).click();
	await expect(page.locator('.go-menu:visible')).toHaveCount(0);

	// wide: every button in place, no ⋮
	await page.setViewportSize({width: 1200, height: 900});
	await expect(toolbar.locator('> .go-tb-overflow-button')).toBeHidden();
	await expect(toolbar.locator('> .go-tb-overflowed')).toHaveCount(0);

	await app.callMethod(dialogId, 'close')
});

test('Sync on a phone: every tab and every toolbar action is reachable (admin)', async ({neuralLink, page}) => {
	test.setTimeout(120_000);

	const {app, dialogId, body} = await openCard(neuralLink, page, 'amd-sync');

	test.skip(!await hasCard(page, app, dialogId, 'Sync'), 'amd/sync is not installed');

	const tabBar = body.locator('.neo-tab-header-toolbar.neo-dock-top:visible').first(),
		  tabs   = tabBar.locator('> .neo-tab-header-button'),
		  count  = await tabs.count();

	// more tabs than fit: the end fades, the start does not
	await expect(tabBar).toHaveClass(/go-tabs-overflow/);
	await expect(tabBar).toHaveClass(/go-tabs-at-start/);
	await expect(tabBar).not.toHaveClass(/go-tabs-at-end/);
	expect(await tabBar.evaluate(el => getComputedStyle(el).maskImage)).toContain('gradient');

	// the toolbar of the first tab: Add Module stays, the rest of the actions are in ⋮
	const toolbar = body.locator('.neo-toolbar:visible', {hasText: 'New Version'}).first();

	await expect(toolbar.getByText('Add Module')).toBeVisible();
	const moved = await expectAllReachable(page, toolbar);

	expect(moved).toContain('Replica Base Archive');
	shots && await page.screenshot({path: `${shots}/phone-sync-menu.png`});

	// a moved button runs from the menu: Rebuild All asks first, No leaves everything as it was
	expect(moved).toContain('Rebuild All');
	await page.locator('.go-menu').last().getByText('Rebuild All', {exact: true}).click();
	const question = page.locator('.go-confirm-dialog', {hasText: 'Rebuild every package'});

	await expect(question).toBeVisible();
	await question.locator('.neo-button', {hasText: 'No'}).click();
	await expect(question).toBeHidden();

	// a moved menu button shows its own menu below ⋮
	await toolbar.locator('> .go-tb-overflow-button').click();
	await page.locator('.go-menu').last().getByText('Replica Base Archive', {exact: true}).click();
	await expect(page.locator('.go-menu').last().getByText('Build', {exact: true})).toBeVisible();
	shots && await page.screenshot({path: `${shots}/phone-sync-archive-menu.png`});
	await page.keyboard.press('Escape');

	// every tab: a tap shows it, the pressed tab is on the screen
	const alert = page.locator('.go-confirm-dialog');

	for (let i = 0; i < count; i++) {
		await tabs.nth(i).click();
		// Module Updates without a source says so
		await alert.waitFor({timeout: 1500}).then(() => alert.locator('.neo-button').last().click(), () => {});
		await expect(tabs.nth(i)).toHaveClass(/pressed/);
		await until(async () => await right(tabs.nth(i)) <= phone.width + 1 && (await tabs.nth(i).boundingBox()).x >= -1, 'tab ' + i + ' in view');
	}

	await expect(tabBar).toHaveClass(/go-tabs-at-end/);
	await expect(tabBar).not.toHaveClass(/go-tabs-at-start/);
	shots && await page.screenshot({path: `${shots}/phone-sync-last-tab.png`});

	// a tab picked by the app (a route) scrolls into view too
	const containerId = await tabBar.evaluate(el => el.parentElement.id);

	await app.setProperties(containerId, {activeIndex: 0});
	await until(async () => (await tabs.nth(0).boundingBox()).x >= -1, 'the first tab back in view');

	await app.callMethod(dialogId, 'close')
});

test('Invoices on a phone: a swipe reaches the last lookup tab (admin)', async ({neuralLink, page}) => {
	test.setTimeout(120_000);

	const {app, dialogId, body} = await openCard(neuralLink, page, 'invoices');

	test.skip(!await hasCard(page, app, dialogId, 'Invoices'), 'amd/invoices is not installed');

	const tabBar = body.locator('.neo-tab-header-toolbar.neo-dock-top:visible').first(),
		  last   = tabBar.locator('> .neo-tab-header-button').last();

	await expect(tabBar).toHaveClass(/go-tabs-overflow/);
	shots && await page.screenshot({path: `${shots}/phone-invoices-start.png`});

	// a swipe to the end: the strip scrolls on its own, not the card
	await tabBar.evaluate(el => el.scrollTo({left: el.scrollWidth}));
	await expect(tabBar).toHaveClass(/go-tabs-at-end/);
	expect(await right(last)).toBeLessThanOrEqual(phone.width);
	await last.click({noWaitAfter: true});
	await expect(last).toHaveClass(/pressed/);
	shots && await page.screenshot({path: `${shots}/phone-invoices-last-tab.png`});

	await app.callMethod(dialogId, 'close')
});
