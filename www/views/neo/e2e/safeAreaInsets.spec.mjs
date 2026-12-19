import {component, expect, login, openMyAccount, openSystemSettings, test} from './neuralLink.mjs';

// The phone's safe area (rounded corners, home indicator, notch): what touches the screen edge on a phone pads itself
// by env(safe-area-inset-*) through go.safe() (theme-go _go.scss). Chromium has no insets, so the spec sets the
// --go-safe-* variables go.safe() reads before env(), like an iPhone: 47px status bar, 34px home indicator.

const inset = {top: 47, bottom: 34},
	  shots = process.env.GO_SAFE_AREA_SHOTS; // a folder: screenshots with the inset zones drawn in

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

/**
 * Emulates the insets (or removes the emulation) and, for the screenshots, marks the zones a bar must keep clear of.
 * @param {import('@playwright/test').Page} page
 * @param {Boolean} on
 */
async function emulateInsets(page, on) {
	await page.evaluate(({on, inset}) => {
		document.getElementById('e2e-safe-area')?.remove();

		if (on) {
			const style = document.createElement('style');
			style.id = 'e2e-safe-area';
			style.textContent = `:root {--go-safe-top: ${inset.top}px; --go-safe-bottom: ${inset.bottom}px}
				body::before, body::after {background: rgba(255, 0, 0, .25); content: ''; left: 0; pointer-events: none; position: fixed; right: 0; z-index: 100000}
				body::before {height: ${inset.top}px; top: 0} body::after {bottom: 0; height: ${inset.bottom}px}`;
			document.head.append(style)
		}
	}, {on, inset})
}

/**
 * The element's padding, with and without the emulated insets.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} locator
 * @param {String} [side='bottom']
 * @returns {Promise<{plain: Number, inset: Number}>}
 */
async function padding(page, locator, side = 'bottom') {
	const read = () => locator.evaluate((el, side) => parseFloat(getComputedStyle(el)['padding-' + side]), side);

	await emulateInsets(page, false);
	const plain = await read();
	await emulateInsets(page, true);
	return {plain, inset: await read()}
}

async function shoot(page, name) {
	if (shots) {
		// past the load masks: the screenshot is for a reviewer
		await page.waitForTimeout(2500);
		await page.screenshot({path: `${shots}/${name}.png`})
	}
}

test('safe area on a phone: dialog bars, System settings Save bar, header and bottom navigation clear of the insets', async ({neuralLink, page}) => {
	// the login screen has no bottom navigation: the viewport keeps its content above the home indicator
	await page.goto('/');
	await expect(page.locator('input[name=username]')).toBeVisible();
	expect((await padding(page, page.locator('.go-viewport'))).inset).toBe(inset.bottom);
	await shoot(page, 'login');
	await emulateInsets(page, false);

	await login(page);

	// without it iOS gives env(safe-area-inset-*) as 0 and keeps the page inside the safe area
	await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /viewport-fit=cover/);

	const app = await neuralLink.connectToApp('go');

	// the bottom navigation pads itself as before, the main view clears the status bar
	const nav = page.locator('.go-bottom-nav');
	await expect(nav).toBeVisible();
	const navPad = await padding(page, nav);
	await shoot(page, 'main-view');
	expect(navPad).toEqual({plain: 0, inset: inset.bottom});
	expect((await padding(page, page.locator('.go-viewport'), 'top')).inset).toBe(inset.top);
	// the bottom navigation holds the home indicator zone, the viewport adds none below it
	expect((await padding(page, page.locator('.go-viewport'))).inset).toBe(0);
	// the padding stays inside the screen: nothing scrolls
	expect(await page.evaluate(() => document.scrollingElement.scrollHeight)).toBe(844);

	// a full-screen phone dialog (GO.form.Dialog): its button bar grows by the inset, its header clears the status bar
	const accountId = await openMyAccount(app),
		  account   = page.locator('#' + accountId),
		  bar     = account.locator('.go-dialog-buttons').last();
	await expect(bar).toBeVisible();
	let pad = await padding(page, bar);
	await shoot(page, 'my-account');
	expect(pad.inset - pad.plain).toBe(inset.bottom);
	expect((await padding(page, account, 'top')).inset).toBe(inset.top);
	// the bar is the one at the screen bottom (the dialog has a 1px border)
	const box = await bar.boundingBox();
	expect(box.y + box.height).toBeGreaterThan(842);
	expect(box.y + box.height).toBeLessThanOrEqual(844);
	await app.callMethod(accountId, 'close');
	await expect(account).toBeHidden();

	// System settings: the Save bar
	const settings = page.locator('#' + await openSystemSettings(app)),
		  save     = settings.locator('.go-dialog-buttons').last();
	await expect(save).toBeVisible();
	pad = await padding(page, save);
	await shoot(page, 'system-settings');
	expect(pad.inset - pad.plain).toBe(inset.bottom)
});

test('safe area on a desktop: a centred dialog\'s bar gets no inset', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 1280, height: 800});
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  settings = page.locator('#' + await openSystemSettings(app)),
		  save     = settings.locator('.go-dialog-buttons').last();

	await expect(save).toBeVisible();
	const pad = await padding(page, save);
	expect(pad.inset).toBe(pad.plain)
});
