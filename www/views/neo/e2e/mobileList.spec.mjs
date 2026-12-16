import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.list.PhoneList on its dev demo (#dev/mobilelist, contacts) at phone width with real touch: avatar on/off, 2/3
// lines, swipe actions on both sides, a tap on an open row closes it and selects nothing, scrolling loads more rows.

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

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

	const listId = await component(app, {ntype: 'go-phone-list'}),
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
	await page.getByRole('button', {name: 'Avatar'}).tap();
	await expect(tile.locator('.go-list-tile-leading')).toBeVisible();

	const height = (await tile.boundingBox()).height;
	await page.getByRole('button', {name: '3 lines'}).tap();
	await expect.poll(async () => (await tile.boundingBox()).height).toBeGreaterThan(height);
	await page.getByRole('button', {name: '3 lines'}).tap();
	await expect.poll(async () => (await tile.boundingBox()).height).toBe(height);

	// both sides open, a tap on the open row closes it and selects nothing
	for (const [dx, action] of [[120, 'Flag'], [-200, 'Delete']]) {
		await swipe(page, tile, dx);
		await expect(tile.locator('.go-swipe-action', {hasText: action})).toBeVisible();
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
});
