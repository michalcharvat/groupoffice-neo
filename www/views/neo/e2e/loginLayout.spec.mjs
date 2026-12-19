import {expect, test} from './neuralLink.mjs';

// The login screen's layout (LoginView.scss, login/_form.scss): the window centred in the viewport on the desktop and
// on phones, no horizontal scroll, and a step's main button (Next, Send) at least dp(96) wide; neo's own toolbar CSS
// cut its padding to 5px on phones. A short viewport (keyboard open) keeps the focused field visible.
const box = locator => locator.evaluate(el => el.getBoundingClientRect().toJSON());

// dp(96) in px: the theme scales dp with the root font size (8.64px on the desktop, 10px on phones), -1 for rounding
const minButton = page => page.evaluate(() => 9.6 * parseFloat(getComputedStyle(document.documentElement).fontSize) - 1);

// no horizontal scroll of the page nor of the login view, which scrolls itself (overflow auto)
const noHorizontalScroll = page => page.evaluate(() => {
	const view = document.querySelector('.go-login');
	return document.documentElement.scrollWidth <= innerWidth && view.scrollWidth <= view.clientWidth
});

async function openLogin(page, width, height) {
	await page.setViewportSize({width, height});
	await page.goto('/');
	await page.locator('.go-login-window input[name=username]').waitFor({timeout: 30000});
}

for (const [name, width, height] of [['desktop', 1280, 800], ['phone 390', 390, 844], ['phone 360', 360, 740]]) {
	test(`${name}: the login window is centred, its main buttons wide enough`, async ({page}) => {
		await openLogin(page, width, height);

		const win  = await box(page.locator('.go-login-window')),
			  next = await box(page.locator('.go-login-buttons .neo-button-primary', {hasText: 'Next'}));

		expect(Math.abs(win.x + win.width / 2 - width / 2), 'centred horizontally').toBeLessThanOrEqual(3);
		expect(Math.abs(win.y + win.height / 2 - height / 2), 'centred vertically').toBeLessThanOrEqual(3);
		expect(win.x, 'inside the viewport').toBeGreaterThanOrEqual(0);
		expect(win.x + win.width).toBeLessThanOrEqual(width);
		expect(await noHorizontalScroll(page), 'no horizontal scroll').toBe(true);
		expect(next.width, 'Next width').toBeGreaterThanOrEqual(await minButton(page));

		await page.locator('.go-login-forgot').click();
		const send = page.locator('.go-login-buttons .neo-button-primary', {hasText: 'Send'});
		await send.waitFor();
		expect((await box(send)).width, 'Send width').toBeGreaterThanOrEqual(await minButton(page));
		expect(await noHorizontalScroll(page), 'no horizontal scroll on the forgot card').toBe(true)
	});
}

test('keyboard opens on a phone: the focused field stays visible, the footer does not cover the window', async ({page}) => {
	await openLogin(page, 390, 844);

	const field = page.locator('.go-login-window input[name=password]');
	await field.focus();
	// the keyboard shrinks the viewport while the field has focus
	await page.setViewportSize({width: 390, height: 420});
	await field.evaluate(el => el.scrollIntoView({block: 'nearest'}));

	const f      = await box(field),
		  win    = await box(page.locator('.go-login-window')),
		  footer = await box(page.locator('.go-login-powered'));

	expect(f.y, 'field top visible').toBeGreaterThanOrEqual(0);
	expect(f.y + f.height, 'field bottom visible').toBeLessThanOrEqual(420);
	expect(footer.y, 'footer below the window').toBeGreaterThanOrEqual(win.y + win.height);
	expect(await noHorizontalScroll(page), 'no horizontal scroll').toBe(true)
});
