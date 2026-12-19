import {credentials, expect, login, openMyAccount, openSystemSettings, test} from './neuralLink.mjs';

// A toolbar button keeps GO's dp(18) side padding on a phone (go/toolbar/Base.scss): neo's own toolbar CSS cut it to
// 5px under 600px, so Save, Cancel and Next shrank to their text. The settings dialogs' Save/Cancel bar at 390px,
// and no visible toolbar of the address book view overflows with the wider buttons.

const shots = process.env.NEO_E2E_SHOTS;

/**
 * The visible text buttons of a dialog's button bar: their smallest side padding and gap between text and edge,
 * against dp(18) in px (the theme scales dp with the root font size, 10px on phones; -0.5 for rounding)
 * @param {import('@playwright/test').Page} page
 * @param {String} dialogId
 */
const dialogButtons = (page, dialogId) => page.locator('#' + dialogId).evaluate(dialog => {
	const minPadding = 1.8 * parseFloat(getComputedStyle(document.documentElement).fontSize) - .5;

	return [...dialog.querySelectorAll('.go-dialog-buttons .neo-button')].filter(el => el.offsetParent).map(el => {
		const rect = el.getBoundingClientRect(),
			  text = el.querySelector('.neo-button-text').getBoundingClientRect(),
			  style = getComputedStyle(el);

		return {
			text   : el.textContent.trim(),
			ok     : Math.min(parseFloat(style.paddingLeft), parseFloat(style.paddingRight)) >= minPadding
				&& Math.min(text.left - rect.left, rect.right - text.right) >= minPadding
		}
	}).filter(b => b.text)
});

async function expectPaddedButtons(page, dialogId, name) {
	await expect(page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'})).toBeVisible({timeout: 20000});
	shots && await page.screenshot({path: `${shots}/${name}-phone.png`});
	const buttons = await dialogButtons(page, dialogId);

	expect(buttons.map(b => b.text), `${name} buttons`).toEqual(expect.arrayContaining(['Cancel', 'Save']));
	expect.soft(buttons.filter(b => !b.ok).map(b => b.text), `${name} buttons with a cut padding`).toEqual([])
}

test('phone 390: settings Save/Cancel keep their padding, no toolbar overflows (admin)', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 390, height: 844});
	await login(page, credentials('admin_'));

	// no visible toolbar of a module view is wider than its box: the address book's grid toolbar, once it shows
	await page.goto('/#addressbook');
	await expect(page.locator('.neo-toolbar.go-bg-mid').first()).toBeVisible({timeout: 20000});
	// polled: the grid's column header shows for a frame before the phone list hides it
	await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.neo-toolbar')]
		.filter(el => el.offsetParent && el.scrollWidth > el.clientWidth + 1).map(el => el.className)),
		{message: 'overflowing toolbars'}).toEqual([]);

	const app = await neuralLink.connectToApp('go');

	const systemId = await openSystemSettings(app);
	await expectPaddedButtons(page, systemId, 'system-settings');
	await page.locator(`#${systemId} .go-dialog-buttons .neo-button`, {hasText: 'Cancel'}).click();
	await expect(page.locator('#' + systemId)).toBeHidden();

	await expectPaddedButtons(page, await openMyAccount(app), 'my-account')
});
