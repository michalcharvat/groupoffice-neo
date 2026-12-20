import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// The core pieces of module CSS round 2 on their dev demo (#dev/modulecomponents4): stat tiles, item list, text
// classes, card row spans, DatePicker marks, CheckList iconBefore, icon button trigger, row tones and rowColor,
// Scheduler band tones, comment bubbles. NEO_SCREENSHOTS=<folder> saves the page in the light and the dark theme.
test('module components (round 2) work on their demo page', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/modulecomponents4', windowId);

	const demoId = await component(app, {className: 'GO.dev.demo.ModuleComponents4'}),
		  demo   = page.locator('#' + demoId),
		  css    = (locator, prop, pseudo = null) => locator.evaluate((e, [p, ps]) => getComputedStyle(e, ps).getPropertyValue(p), [prop, pseudo]);

	// stat tiles: three in one row at this width, equal widths; the unit smaller than the value; fill centres
	const tiles = demo.locator('.go-demo-stats .go-stat');

	await expect(tiles).toHaveCount(3);
	const [t1, t2] = [await tiles.nth(0).boundingBox(), await tiles.nth(1).boundingBox()];
	expect(Math.abs(t1.y - t2.y)).toBeLessThan(2);
	expect(Math.abs(t1.width - t2.width)).toBeLessThan(2);
	expect(parseFloat(await css(demo.locator('.go-stat-unit').first(), 'font-size')))
		.toBeLessThan(parseFloat(await css(demo.locator('.go-stat-value').first(), 'font-size')));
	expect(await css(demo.locator('.go-stat-fill'), 'justify-content')).toBe('center');

	// item list: a coloured row has its 4px stripe, a click on a row and its action reach the listener
	const colored = demo.locator('.go-item-list-colored').first();

	expect(parseFloat(await css(colored, 'border-left-width'))).toBeGreaterThanOrEqual(3); // dp(4), as the grid row accent
	expect(await css(demo.locator('.go-item-list-link').first(), 'cursor')).toBe('pointer');
	await demo.locator('.go-item-list-action').first().click();
	await demo.locator('.go-item-list-link', {hasText: 'Invoice 2026-114'}).click();
	await until(async () => (await demo.locator('.go-dev-output').textContent())?.includes('item m1'), 'the item list click logged');
	expect(await demo.locator('.go-dev-output').textContent()).toContain('item e1 open');

	// text classes
	expect(await css(demo.locator('.go-pre-line'), 'white-space')).toBe('pre-line');
	expect(await css(demo.locator('.go-demo-ellipsis'), 'text-overflow')).toBe('ellipsis');
	expect(await demo.locator('.go-demo-ellipsis').evaluate(e => e.scrollWidth > e.clientWidth)).toBe(true);
	expect(await css(demo.locator('.go-spinner'), 'border-radius')).toBe('50%');
	const summaryBefore = await css(demo.locator('.go-details > summary'), 'transform', '::before');
	await demo.locator('.go-details > summary').click();
	await until(async () => await css(demo.locator('.go-details > summary'), 'transform', '::before') !== summaryBefore, 'the expand glyph turns');

	// card row spans: halves side by side and equal, thirds three in a row, the full card alone
	const spans = demo.locator('.go-demo-spans > *'),
		  boxes = await Promise.all([0, 1, 2, 3, 4, 5].map(i => spans.nth(i).boundingBox()));

	expect(Math.abs(boxes[1].y - boxes[2].y)).toBeLessThan(2);
	expect(Math.abs(boxes[1].width - boxes[2].width)).toBeLessThan(2);
	expect(Math.abs(boxes[3].y - boxes[5].y)).toBeLessThan(2);
	expect(boxes[0].width).toBeGreaterThan(boxes[1].width * 1.8);
	expect(boxes[3].width).toBeLessThan(boxes[1].width);

	// DatePicker marks, CheckList icon before the name, the icon trigger's glyph
	await expect(demo.locator('.go-datepicker-day.marked')).not.toHaveCount(0);
	const icon = await demo.locator('.go-check-list-icon').first().boundingBox(),
		  text = await demo.locator('.go-check-list-text').first().boundingBox();
	expect(icon.x).toBeLessThan(text.x);
	expect(await css(demo.locator('.go-trigger-icon-button'), 'content', '::before')).toBe('"touch_app"');
	await demo.locator('.go-trigger-icon-button').focus();
	await page.keyboard.press('Enter');
	await until(async () => (await demo.locator('.go-dev-output').textContent())?.includes('pick'), 'the trigger pressed by Enter');

	// row tones and rowColor: tinted cells differ from a plain background; muted text is secondary
	const rows = demo.locator('.go-demo-row-tones .neo-grid-row');

	await until(async () => await rows.count() >= 6, 'six grid rows');
	const bg = name => css(demo.locator('.go-demo-row-tones .neo-grid-row', {hasText: name}).locator('.neo-grid-cell').first(), 'background-color');
	expect(await bg('Paid (rowColor')).not.toBe(await bg('Not an invoice'));
	expect(await bg('Draft (go-row-neutral)')).not.toBe(await bg('Not an invoice'));
	await expect(demo.locator('.neo-grid-row.go-row-color')).toHaveCount(2);

	// Scheduler bands: tone classes and the colour band
	await until(async () => await demo.locator('.go-scheduler-background').count() >= 3, 'three bands');
	await expect(demo.locator('.go-scheduler-background-success')).toHaveCount(1);
	await expect(demo.locator('.go-avatar-xsmall')).not.toHaveCount(0);
	expect((await demo.locator('.go-avatar-xsmall').first().boundingBox()).height).toBeLessThan(20);

	// comments: own on the right, the internal note tinted differently from the other's bubble
	const bubbles = demo.locator('.go-demo-comments .go-comment-body');
	expect(await css(demo.locator('.go-demo-comments .go-comment-own'), 'flex-direction')).toBe('row-reverse');
	expect(await css(bubbles.nth(2), 'background-color')).not.toBe(await css(bubbles.nth(0), 'background-color'));

	// a phone: go-hide-phone gone, halves stacked
	await page.setViewportSize({width: 400, height: 900});
	await until(async () => !(await demo.locator('.go-demo-hide-phone').isVisible()), 'go-hide-phone hidden on a phone');
	const [h1, h2] = [await spans.nth(1).boundingBox(), await spans.nth(2).boundingBox()];
	expect(h2.y).toBeGreaterThan(h1.y + h1.height - 1);
	await page.setViewportSize({width: 1280, height: 900});

	if (process.env.NEO_SCREENSHOTS) {
		await page.setViewportSize({width: 1280, height: 2600});
		await new Promise(resolve => setTimeout(resolve, 500));

		await demo.screenshot({path: `${process.env.NEO_SCREENSHOTS}/module-components4-light.png`});
		await page.evaluate(() => document.body.classList.add('dark'));
		await demo.screenshot({path: `${process.env.NEO_SCREENSHOTS}/module-components4-dark.png`});
		await page.evaluate(() => document.body.classList.remove('dark'))
	}
});
