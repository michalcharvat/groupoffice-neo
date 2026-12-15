import {component, credentials, expect, login, openMyAccount, openSystemSettings, test, until} from './neuralLink.mjs';

// GO.tab.SettingsCards on a phone (max-width 576px): the card list full width, a tap shows the card full width with a
// back button in the tab bar, the Save/Cancel bar below both pages; a card marked invalid has a mark in the list.
// Wider: list and card side by side, no back button.

const shots = process.env.NEO_E2E_SHOTS;

/**
 * Locators of a SettingsCards' parts
 * @param {import('@playwright/test').Page} page
 * @param {String} cardsId
 */
function parts(page, cardsId) {
	const root = page.locator('#' + cardsId);

	return {
		back   : root.locator('> .neo-tab-header-toolbar > .go-settings-back'),
		body   : root.locator('> .neo-tab-body-container'),
		buttons: root.locator('> .neo-tab-header-toolbar > .neo-tab-header-button')
	}
}

test('System settings on a phone: list, card page, back, invalid mark (admin)', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 390, height: 844});
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app),
		  cardsId  = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId}),
		  {back, body, buttons} = parts(page, cardsId),
		  dialog   = page.locator('#' + dialogId),
		  save     = dialog.locator('.go-dialog-buttons .neo-button', {hasText: 'Save'});

	// page 1: the list, full width, Save below (the cards come with their modules)
	await expect(buttons.nth(3)).toBeVisible({timeout: 20000});
	await expect(body).toBeHidden();
	await expect(back).toBeHidden();
	await expect(save).toBeVisible();
	expect(await buttons.count()).toBeGreaterThan(3);
	// the dialog's mask and the cards' own
	await expect(dialog.getByText('Loading...').first()).toBeHidden({timeout: 20000});
	await expect(dialog.getByText('Loading...').last()).toBeHidden({timeout: 20000});
	// the list scrolls above the button bar
	const bottom = async locator => (await locator.boundingBox()).y + (await locator.boundingBox()).height;

	expect(await bottom(page.locator('#' + cardsId + ' > .neo-tab-header-toolbar'))).toBeLessThanOrEqual((await save.boundingBox()).y);
	shots && await page.screenshot({path: `${shots}/settings-phone-list.png`});

	// a tap: the card, the back button and the card's name, Save still below
	await buttons.nth(1).click();
	await until(async () => (await app.getComponent(cardsId, ['cardShown'])).cardShown, 'the card page');
	await expect(body).toBeVisible();
	await expect(back).toBeVisible();
	await expect(buttons.nth(1)).toBeVisible();
	await expect(buttons.nth(0)).toBeHidden();
	await expect(save).toBeVisible();
	expect((await app.getComponent(cardsId, ['activeIndex'])).activeIndex).toBe(1);
	shots && await page.screenshot({path: `${shots}/settings-phone-card.png`});

	// back to the list
	await back.click();
	await expect(body).toBeHidden();
	await expect(buttons.nth(2)).toBeVisible();

	// an invalid card is marked in the list
	await app.callMethod(cardsId, 'markInvalid', [[2]]);
	await expect(buttons.nth(2)).toHaveClass(/go-invalid/);
	expect(await buttons.nth(2).evaluate(el => getComputedStyle(el, '::after').content)).not.toBe('none');
	await app.callMethod(cardsId, 'markInvalid', [[]]);
	await expect(buttons.nth(2)).not.toHaveClass(/go-invalid/);

	// a hidden card is not in the list
	const tabId = (await app.callMethod(cardsId, 'getTabAtIndex', [3])).id;

	await app.setProperties(tabId, {hidden: true});
	await expect(page.locator('#' + tabId)).toBeHidden();
	await app.setProperties(tabId, {hidden: false});
	await expect(page.locator('#' + tabId)).toBeVisible();

	// wider: list and card side by side, no back button
	await page.setViewportSize({width: 1200, height: 900});
	await expect(body).toBeVisible();
	await expect(buttons.nth(0)).toBeVisible();
	await expect(back).toBeHidden();

	await app.callMethod(dialogId, 'close')
});

test('System settings on a phone: a linked card opens on its page (admin)', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 390, height: 844});
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'notifications'),
		  cardsId  = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(cardsId, ['cardShown'])).cardShown, 'the linked card page');
	await expect(parts(page, cardsId).back).toBeVisible();

	await app.callMethod(dialogId, 'close')
});

test('My account on a phone: list, card page and back (neotest)', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 390, height: 844});
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openMyAccount(app),
		  cardsId  = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId}),
		  {back, body, buttons} = parts(page, cardsId);

	await expect(buttons.first()).toBeVisible();
	await expect(body).toBeHidden();
	await expect(page.locator('#' + dialogId + ' .go-dialog-buttons .neo-button', {hasText: 'Save'})).toBeVisible();

	await buttons.nth(1).click();
	await expect(body).toBeVisible();
	await expect(back).toBeVisible();
	shots && await page.screenshot({path: `${shots}/myaccount-phone-card.png`});

	await back.click();
	await expect(body).toBeHidden();
	// focus back on the card that was open
	expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-selected'))).toBe('true');

	// Save with passwords that differ: the Account card (the first) opens and is marked in the list
	const field = reference => component(app, {reference}, {rootId: dialogId});

	await app.setProperties(await field('password'), {value: 'e2e-Pass-1234'});
	await app.setProperties(await field('passwordConfirm'), {value: 'e2e-Other-1234'});
	await page.locator('#' + dialogId + ' .go-dialog-buttons .neo-button', {hasText: 'Save'}).click();
	await until(async () => (await app.getComponent(cardsId, ['cardShown', 'activeIndex'])).cardShown, 'the Account card page');
	expect((await app.getComponent(cardsId, ['activeIndex'])).activeIndex).toBe(0);
	await expect(buttons.nth(0)).toHaveClass(/go-invalid/);

	// discard: nothing was saved
	await app.callMethod(dialogId, 'close')
});
