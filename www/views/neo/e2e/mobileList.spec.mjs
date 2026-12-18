import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.list.PhoneList on its dev demo (#dev/mobilelist, contacts) at phone width with real touch: avatar on/off, 2/3
// lines, swipe actions on both sides, a tap on an open row closes it and selects nothing, scrolling loads more rows,
// a scrolled list still swipes.

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

// Chrome counts a tap on the same spot within its double tap time (≤ 500 ms) as the second click of a double click
const DOUBLE_TAP_MS = 600;

/**
 * A horizontal touch swipe over the element from its middle (dx < 0 leftwards).
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} locator
 * @param {Number} dx px
 */
async function swipe(page, locator, dx) {
	const box = await locator.boundingBox(),
		  cdp = await page.context().newCDPSession(page),
		  y   = box.y + box.height / 2,
		  x0  = box.x + box.width / 2,
		  touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]});

	await touch('touchStart', x0);

	for (let step = 1; step <= 10; step++) {
		await touch('touchMove', x0 + dx * step / 10);
		await page.waitForTimeout(16)
	}

	await touch('touchEnd', x0 + dx);
	await cdp.detach()
}

test('mobile list demo: avatar, 3 lines, swipe both sides, tap on an open row, scroll loading', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/mobilelist', windowId);

	// the demo's own list: another module's phone list may stay mounted in an inactive card
	const demoId = await component(app, {className: 'GO.dev.demo.MobileList'}),
		  listId = await component(app, {ntype: 'go-phone-list'}, {rootId: demoId}),
		  list   = page.locator('#' + listId),
		  tile   = list.locator('.go-list-tile').first(),
		  state  = () => app.getComponent(listId, ['store.count', 'store.totalCount', 'selectionModel.items']);

	await until(async () => (await state())['store.count'] > 0, 'contacts loaded');
	await expect(tile).toBeVisible();
	// the demo starts with avatars and 2 lines
	await expect(tile.locator('.go-list-tile-leading')).toBeVisible();
	await expect(tile.locator('.go-list-tile-body')).toHaveCount(0);

	await page.getByRole('button', {name: 'Avatar'}).tap();
	await expect(tile.locator('.go-list-tile-leading')).toHaveCount(0);
	// past the double tap: its second tap runs no button action (GO.button.Button isRepeatClick)
	await page.waitForTimeout(DOUBLE_TAP_MS);
	await page.getByRole('button', {name: 'Avatar'}).tap();
	await expect(tile.locator('.go-list-tile-leading')).toBeVisible();

	const height = (await tile.boundingBox()).height;
	await page.getByRole('button', {name: '3 lines'}).tap();
	await expect.poll(async () => (await tile.boundingBox()).height).toBeGreaterThan(height);
	// past the double tap: its second tap runs no button action (GO.button.Button isRepeatClick)
	await page.waitForTimeout(DOUBLE_TAP_MS);
	await page.getByRole('button', {name: '3 lines'}).tap();
	await expect.poll(async () => (await tile.boundingBox()).height).toBe(height);

	// both sides open, a tap on the open row closes it and selects nothing
	for (const [dx, action] of [[120, 'Flag'], [-200, 'Delete']]) {
		// a CDP touch swipe now and then opens nothing (about 1 in 25, Chrome may take it for a tap): swipe again
		await expect(async () => {
			await swipe(page, tile, dx);
			await page.waitForTimeout(300);
			await expect(tile.locator('.go-swipe-action', {hasText: action})).toBeVisible({timeout: 500})
		}).toPass();
		// what the tap selects counts: a synthetic swipe that opened nothing may have selected as a click
		await app.callMethod(listId, 'selectionModel.deselectAll');
		await tile.locator('.go-list-tile-title').tap();
		await expect(tile.locator('.go-swipe-action', {hasText: action})).toBeHidden();
		await page.waitForTimeout(300);
		expect((await state())['selectionModel.items']).toEqual([])
	}

	// scrolled to the end, a scrollLoad store loads more (when the address book has more than a page)
	const {'store.count': count, 'store.totalCount': total} = await state();

	if (total > count) {
		await list.evaluate(el => el.scrollTop = el.scrollHeight);
		await until(async () => (await state())['store.count'] > count, 'more contacts loaded')
	}

	// a scrolled list still swipes: its own pans (PullToRefresh first) start only at the top, the parent takes the rest
	// (when the address book fills more than the screen)
	await list.evaluate(el => el.scrollTop = Math.min(300, el.scrollHeight - el.clientHeight));

	if (await list.evaluate(el => el.scrollTop) > 0) {
		const scrolled = list.locator('.go-list-tile').nth(5);

		await expect(async () => {
			await swipe(page, scrolled, -200);
			await page.waitForTimeout(300);
			await expect(scrolled.locator('.go-swipe-action', {hasText: 'Delete'})).toBeVisible({timeout: 500})
		}).toPass()
	}
});

// More on a swiped row opens a GO.list.ActionSheet: at the bottom over a mask, the focus in it; a disabled item does
// nothing, Escape and a tap on the mask close it, an item runs its handler and closes it.
test('mobile list demo: More opens an action sheet', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/mobilelist', windowId);

	const demoId = await component(app, {className: 'GO.dev.demo.MobileList'}),
		  listId = await component(app, {ntype: 'go-phone-list'}, {rootId: demoId}),
		  logId  = await component(app, {reference: 'log'}, {rootId: demoId}),
		  tile   = page.locator('#' + listId).locator('.go-list-tile').first(),
		  sheet  = page.locator('.go-action-sheet'),
		  mask   = page.locator('.go-action-sheet-mask'),
		  open   = async () => {
			  await expect(async () => {
				  await swipe(page, tile, -260);
				  await page.waitForTimeout(300);
				  await expect(tile.locator('.go-swipe-action', {hasText: 'More'})).toBeVisible({timeout: 500})
			  }).toPass();
			  await tile.locator('.go-swipe-action', {hasText: 'More'}).tap();
			  await expect(sheet).toBeVisible();
			  await expect(mask).toBeVisible()
		  };

	await until(async () => (await app.getComponent(listId, ['store.count']))['store.count'] > 0, 'contacts loaded');

	await open();
	await expect(sheet).toHaveAttribute('role', 'menu');
	// along the bottom edge, full width, once it slid in
	await expect.poll(async () => {
		const box = await sheet.boundingBox();
		return [Math.round(box.y + box.height), Math.round(box.width)]
	}).toEqual([844, 390]);
	await expect.poll(() => sheet.evaluate(el => el.contains(document.activeElement))).toBe(true);

	// a disabled item: nothing runs, the sheet stays
	const del = sheet.getByRole('menuitem', {name: 'Delete'});
	await expect(del).toHaveAttribute('aria-disabled', 'true');
	await del.tap({force: true});
	await page.waitForTimeout(300);
	await expect(sheet).toBeVisible();
	expect((await app.getComponent(logId, ['html'])).html || '').not.toContain('Delete ran');

	await page.keyboard.press('Escape');
	await expect(sheet).toHaveCount(0);
	await expect(mask).toHaveCount(0);

	// a tap outside closes it and selects no row under the mask
	await open();
	await app.callMethod(listId, 'selectionModel.deselectAll');
	await mask.tap({position: {x: 200, y: 200}});
	await expect(sheet).toHaveCount(0);
	await expect(mask).toHaveCount(0);
	await page.waitForTimeout(300);
	expect((await app.getComponent(listId, ['selectionModel.items']))['selectionModel.items']).toEqual([]);

	// an item runs and closes the sheet
	await open();
	await sheet.getByRole('menuitem', {name: 'Reply'}).tap();
	await expect(sheet).toHaveCount(0);
	await expect(mask).toHaveCount(0);
	await expect.poll(async () => (await app.getComponent(logId, ['html'])).html).toContain('Reply');
	process.env.NEO_SCREENSHOTS && (await open(), await page.waitForTimeout(600), await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/action-sheet.png`}))
});
