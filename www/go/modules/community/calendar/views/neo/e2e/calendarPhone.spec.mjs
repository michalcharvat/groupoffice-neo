import {component, expect, login, openModule, test, until} from 'go-neo-e2e';

// The calendar on a phone (docs/neo-calendar-phone.md): one spec for the whole phone card chain, each card adds its
// part. Real touch input (hasTouch, CDP Input.dispatchTouchEvent): Main's period swipe listens to touch events.

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

/**
 * A horizontal touch swipe over the middle of the element
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} locator
 * @param {Number} dx px, < 0 to the left
 */
async function swipe(page, locator, dx) {
	const box = await locator.boundingBox(),
		  cdp = await page.context().newCDPSession(page),
		  y   = box.y + box.height / 2,
		  x0  = box.x + box.width / 2 - dx / 2,
		  touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]});

	await touch('touchStart', x0);

	for (let step = 1; step <= 10; step++) {
		await touch('touchMove', x0 + dx * step / 10);
		await page.waitForTimeout(16)
	}

	await touch('touchEnd', x0 + dx);
	await cdp.detach()
}

test('calendar on a phone: swipe changes the period, the title jumps to a date, + adds on the selected day', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/month/2026-12-10');

	await app.callMethod(viewId, 'initialLoad.then');

	const title = page.locator('.go-cal-period-title'),
		  cards = page.locator('.go-cal-cards');

	// the view redraws its days once the events are in, and a touch on a redrawn node loses its moves: wait until
	// the view stays the same (the requests come from neo's worker, page.waitForResponse() does not see them)
	let last = '';
	await until(async () => {
		const html = await cards.innerHTML(), same = html === last;
		last = html;
		await page.waitForTimeout(300);
		return same && /go-cal|data-date/.test(html)
	}, 'the month view drawn');

	await expect(title).toHaveText(/December\s*2026/);

	// swipe left: next month, sliding in; right: back
	await swipe(page, cards, -200);
	await expect(cards).toHaveClass(/go-cal-slide-next/);
	await expect(title).toHaveText(/January\s*2027/);
	await swipe(page, cards, 200);
	await expect(cards).toHaveClass(/go-cal-slide-prev/);
	await expect(title).toHaveText(/December\s*2026/);

	// a vertical move is no swipe
	const box = await cards.boundingBox(),
		  cdp = await page.context().newCDPSession(page),
		  x   = box.x + box.width / 2,
		  touch = (type, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]});

	await touch('touchStart', box.y + 300);
	for (let step = 1; step <= 10; step++) {
		await touch('touchMove', box.y + 300 - 20 * step);
	}
	await touch('touchEnd', box.y + 100);
	await cdp.detach();
	await page.waitForTimeout(300);
	await expect(title).toHaveText(/December\s*2026/);

	// the title opens a date picker: a day goes there in the same view
	await title.tap();
	const menu = page.locator('.go-cal-date-menu');
	await expect(menu).toBeVisible();
	// the touch at the cell's place (Locator.tap() waits on the selector's animation)
	const cell = await menu.getByRole('gridcell', {name: /December 24, 2026/}).boundingBox();
	await page.touchscreen.tap(cell.x + cell.width / 2, cell.y + cell.height / 2);
	await expect(menu).toBeHidden();
	await until(async () => (await app.getComponent(viewId, ['timeSpan'])).timeSpan === 'month', 'the month view kept');
	await until(async () => {
		const {date} = await app.getComponent(viewId, ['date']);
		return String(date).startsWith('2026-12-24') || new Date(date).getDate() === 24
	}, 'the picked day as the selected date');

	// the toolbar's "New event" is hidden, the floating + is not; it adds on the selected day
	// browsing to another month keeps the picker open; a day there goes there
	await title.tap();
	await expect(menu).toBeVisible();
	await menu.locator('.neo-next-button').click();
	await expect(menu.getByRole('gridcell', {name: /January 15, 2027/})).toBeVisible();
	await expect(menu).toBeVisible();
	// the selector slides the new month in
	await page.waitForTimeout(600);
	const next = await menu.getByRole('gridcell', {name: /January 15, 2027/}).boundingBox();
	await page.touchscreen.tap(next.x + next.width / 2, next.y + next.height / 2);
	await expect(menu).toBeHidden();
	await expect(title).toHaveText(/January\s*2027/);
	// back to the day the + adds on
	await openModule(app, 'calendar/month/2026-12-24');
	await expect(title).toHaveText(/December\s*2026/);

	await expect(page.locator('.go-cal-toolbar .go-cal-not-phone').first()).toBeHidden();
	const fab = page.getByRole('button', {name: 'New event'});
	await expect(fab).toBeVisible();
	await fab.tap();

	const dialogId = await component(app, {className: 'GO.calendar.EventDialog'});
	await until(async () => {
		const {'item.data.start': start} = await app.getComponent(dialogId, ['item.data.start']);
		return String(start).startsWith('2026-12-24')
	}, 'the new event on the picked day');
	await app.callMethod(dialogId, 'close')
});
