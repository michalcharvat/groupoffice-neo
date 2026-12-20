import {expect, test} from './neuralLink.mjs';

// The home screen app on an iPhone (go\core\webclient\neo\HomeScreen): standalone, viewport-fit=cover and a
// black-translucent status bar, so the page runs under the status bar and the home indicator. The login must reach
// the screen edge in its own colour, no white strip in the bottom inset, and the page has the splash colour from the
// first paint. Chromium neither emulates (display-mode: standalone) nor has insets: the spec switches every
// standalone media rule on and sets the --go-safe-* variables go.safe() reads before env().

const inset = {top: 47, bottom: 34},
	  shots = process.env.GO_SAFE_AREA_SHOTS; // a folder for the screenshots

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

/**
 * Turns the page into the home screen app: standalone media rules apply, iPhone insets.
 * @param {import('@playwright/test').Page} page
 */
async function emulateHomeScreenApp(page) {
	await page.evaluate(inset => {
		const walk = rules => [...rules].forEach(rule => {
			if (rule instanceof CSSMediaRule && rule.media.mediaText.includes('display-mode: standalone')) {
				rule.media.mediaText = 'all'
			}
			rule.cssRules && walk(rule.cssRules)
		});

		// same-origin sheets only, which is all of GO's
		[...document.styleSheets].forEach(sheet => walk(sheet.cssRules));

		const style = document.createElement('style');
		style.textContent = `:root {--go-safe-top: ${inset.top}px; --go-safe-bottom: ${inset.bottom}px}`;
		document.head.append(style)
	}, inset)
}

/**
 * The colour of a screen pixel, as rgb(r, g, b).
 * @param {import('@playwright/test').Page} page
 * @param {Number} x
 * @param {Number} y
 * @returns {Promise<String>}
 */
async function pixel(page, x, y) {
	const png = (await page.screenshot()).toString('base64');

	return page.evaluate(async ({png, x, y}) => {
		const img = new Image();
		img.src = 'data:image/png;base64,' + png;
		await img.decode();
		const canvas = new OffscreenCanvas(img.width, img.height),
			  ctx    = canvas.getContext('2d');
		ctx.drawImage(img, 0, 0);
		const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
		return `rgb(${r}, ${g}, ${b})`
	}, {png, x, y})
}

test('home screen app on an iPhone: the login and the page fill the screen in the top bar colour, insets included', async ({page}) => {
	await page.goto('/?webclient=neo');
	const login = page.locator('.go-login');
	await expect(page.locator('input[name=username]')).toBeVisible();

	// in the browser the page keeps no colour of its own
	expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgba(0, 0, 0, 0)');

	await emulateHomeScreenApp(page);
	const color = await login.evaluate(el => getComputedStyle(el).backgroundColor);

	// the top bar colour (HomeScreen::color(), as the startup image and theme-color), on html for the first paint
	const hex = await page.locator('meta[name=theme-color]').first().getAttribute('content');
	expect(color).toBe(`rgb(${[1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16)).join(', ')})`);
	expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe(color);
	// the viewport pads the insets: behind the login it has the login's colour
	expect(await page.locator('.go-viewport').evaluate(el => getComputedStyle(el).backgroundColor)).toBe(color);

	// the loading card before the login (a reload of the app) has that colour too; the card classes are swapped in the
	// DOM only, the next vdom update puts them back
	expect(await page.locator('.go-viewport').evaluate(vp => {
		const [loading, login] = vp.children,
			  swap = () => [loading, login].forEach(el => ['neo-active-item', 'neo-inactive-item'].forEach(c => el.classList.toggle(c)));
		swap();
		const bg = getComputedStyle(vp).backgroundColor;
		swap();
		return bg
	})).toBe(color);

	// the login ends at the home indicator zone: the pixels below it are the viewport's inset padding
	expect(Math.round((await login.boundingBox()).y + (await login.boundingBox()).height)).toBe(844 - inset.bottom);

	// the bottom pixels: home indicator zone and the rounded corners, and the status bar at the top
	await page.waitForTimeout(500);
	shots && await page.screenshot({path: `${shots}/home-screen-login.png`});
	for (const [x, y] of [[195, 843], [195, 844 - inset.bottom + 2], [2, 843], [387, 843], [195, 5]]) {
		expect(await pixel(page, x, y), `pixel ${x},${y}`).toBe(color)
	}
});
