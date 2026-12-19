import {expect, login, test} from './neuralLink.mjs';

// One phone breakpoint (docs/neo-phone-breakpoint.md): the CSS of go.phone / go.not-phone (here MainView's bottom
// navigation bar and logo) and body.go-phone of the Viewport (util/device.mjs PHONE_WIDTH, for module CSS) switch together
// at 576 / 577px, also at 590 and 600px where neo's own 600px rules would differ.

test.use({locale: 'en-GB'});

test('the phone breakpoint switches CSS and body.go-phone at the same width', async ({page}) => {
	await page.setViewportSize({width: 1024, height: 800});
	await login(page);

	const body = page.locator('body'),
		  nav  = page.locator('.go-main > .go-bottom-nav'),
		  // hidden by MainView's go.phone block, shown by default
		  logo = page.locator('.go-topbar .go-brand');

	await expect(page.locator('.go-main')).toHaveCount(1, {timeout: 30000});

	for (const [width, phone] of [[576, true], [577, false], [590, false], [600, false], [400, true], [1024, false]]) {
		await page.setViewportSize({width, height: 800});

		if (phone) {
			await expect(body, `body.go-phone at ${width}px`).toHaveClass(/(^|\s)go-phone(\s|$)/);
			await expect(nav, `bottom navigation at ${width}px`).toBeVisible();
			await expect(logo, `no logo at ${width}px`).toBeHidden()
		} else {
			await expect(body, `no body.go-phone at ${width}px`).not.toHaveClass(/(^|\s)go-phone(\s|$)/);
			await expect(nav, `no bottom navigation at ${width}px`).toBeHidden();
			await expect(logo, `logo at ${width}px`).toBeVisible()
		}
	}
});
