import {expect, test} from './neuralLink.mjs';

// The login screen's layout (LoginView.scss, login/_form.scss): the window centred in the viewport on the desktop and
// on phones, no horizontal scroll, and a step's main button (Next, Send) sized by its text and GO's dp(18) padding (neo's
// own toolbar CSS cut it to 5px on phones), lined up with the fields: its right edge on theirs, the left link's text on
// their left edge. A short viewport (keyboard open) keeps the focused field visible.
const box = locator => locator.evaluate(el => el.getBoundingClientRect().toJSON());

/**
 * The bbar of the visible login step against its fields: the primary button's padding and the gaps between its text
 * and its edges, both edges of the first field, the primary button's right edge and the left link's text start.
 */
const bbar = page => page.evaluate(() => {
	const visible = el => el.offsetParent !== null,
		  step    = [...document.querySelectorAll('.go-login-buttons')].find(visible).parentElement,
		  field   = [...step.querySelectorAll('.go-login-fields > .neo-textfield')].find(visible).getBoundingClientRect(),
		  button  = step.querySelector('.go-login-buttons > .neo-button-primary'),
		  rect    = button.getBoundingClientRect(),
		  text    = button.querySelector('.neo-button-text').getBoundingClientRect(),
		  link    = step.querySelector('.go-login-buttons > .neo-button:first-child .neo-button-text').getBoundingClientRect(),
		  style   = getComputedStyle(button);

	return {
		// dp(18) in px: the theme scales dp with the root font size (8.64px on the desktop, 10px on phones), -0.5 for rounding
		minPadding: 1.8 * parseFloat(getComputedStyle(document.documentElement).fontSize) - .5,
		padding   : Math.min(parseFloat(style.paddingLeft), parseFloat(style.paddingRight)),
		// the width it would have when sized by its text: text, both paddings and both borders
		fitWidth  : text.width + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
			+ parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth),
		width     : rect.width,
		textGap   : Math.min(text.left - rect.left, rect.right - text.right),
		fieldLeft : field.left,
		fieldRight: field.right,
		right     : rect.right,
		linkLeft  : link.left
	}
});

async function expectBbarAligned(page, name) {
	const b = await bbar(page);

	expect(b.padding, `${name} padding`).toBeGreaterThanOrEqual(b.minPadding);
	expect(b.textGap, `${name} text off its edges`).toBeGreaterThanOrEqual(b.minPadding);
	expect(Math.abs(b.width - b.fitWidth), `${name} sized by its text, no min-width`).toBeLessThanOrEqual(1);
	expect(Math.abs(b.right - b.fieldRight), `${name} right edge on the fields' right edge`).toBeLessThanOrEqual(1);
	expect(Math.abs(b.linkLeft - b.fieldLeft), 'left link text on the fields\' left edge').toBeLessThanOrEqual(1)
}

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
	test(`${name}: the login window is centred, its main buttons lined up with the fields`, async ({page}) => {
		await openLogin(page, width, height);

		const win = await box(page.locator('.go-login-window'));

		expect(Math.abs(win.x + win.width / 2 - width / 2), 'centred horizontally').toBeLessThanOrEqual(3);
		expect(Math.abs(win.y + win.height / 2 - height / 2), 'centred vertically').toBeLessThanOrEqual(3);
		expect(win.x, 'inside the viewport').toBeGreaterThanOrEqual(0);
		expect(win.x + win.width).toBeLessThanOrEqual(width);
		expect(await noHorizontalScroll(page), 'no horizontal scroll').toBe(true);
		await expectBbarAligned(page, 'Next');

		await page.locator('.go-login-forgot').click();
		const send = page.locator('.go-login-buttons .neo-button-primary', {hasText: 'Send'});
		await send.waitFor();
		await expectBbarAligned(page, 'Send');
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
