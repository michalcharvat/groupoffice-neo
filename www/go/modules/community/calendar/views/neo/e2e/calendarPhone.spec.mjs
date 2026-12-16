import {cleanUp, component, expect, jmap, login, openModule, test, until} from 'go-neo-e2e';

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

// The schedule view (list): an endless agenda grouped by day, opening at the asked day; rows tap to the detail,
// swipe to Edit / Delete; months load while scrolling both ways; a change elsewhere shows without a reload
test('calendar on a phone: the schedule list groups by day, scrolls endlessly, taps and swipes rows', async ({neuralLink, page}) => {
	await login(page);

	const prefix = `e2e schedule ${Date.now()}`,
		  [, [, {list: calendars}]] = await jmap(page, [
			  ['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
			  ['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'myRights', 'isVisible']}, 'g']
		  ]),
		  calendarId = String(calendars.find(c => c.myRights?.mayWriteAll && c.isVisible)?.id || '');

	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	// weekly on Tuesdays since October (one moved, one excluded) and an all day event over three days
	await jmap(page, [['CalendarEvent/set', {create: {
		w: {calendarId, title: prefix + ' weekly', location: 'Room 1', start: '2026-10-06T09:00:00', duration: 'PT30M', timeZone: null, showWithoutTime: false,
			recurrenceRule: {frequency: 'weekly'}, recurrenceOverrides: {
				'2026-12-08T09:00:00': {excluded: true},
				'2026-12-15T09:00:00': {start: '2026-12-17T11:00:00', title: prefix + ' moved'}
			}},
		f: {calendarId, title: prefix + ' fair', start: '2026-12-21', duration: 'P3D', showWithoutTime: true}
	}}, 's']]);

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/list/2026-12-16');

		await app.callMethod(viewId, 'initialLoad.then');

		const list = page.locator('.go-cal-schedule'),
			  row  = text => list.locator('.go-list-tile', {hasText: text});

		// opens at the day: the moved occurrence of the 17th near the top, the fair on its three days
		await expect(row(prefix + ' moved')).toBeVisible();
		await expect(row(prefix + ' fair')).toHaveCount(3);
		await expect(row(prefix + ' fair').first()).toContainText('All day');
		await expect(row(prefix + ' moved').locator('.go-cal-day-badge')).toContainText('17');
		await expect(row(prefix + ' weekly').filter({hasText: 'Room 1'}).first()).toBeVisible();
		process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/calendar-phone-schedule.png`});

		// endless: up into earlier months, then down into later ones (Buffered mounts only the rows near the view)
		const header = month => list.locator('.go-cal-row-month', {hasText: month});

		await until(async () => {
			await list.evaluate(el => el.scrollBy(0, -2000));
			return await header('September 2026').count() > 0
		}, 'September loaded above');
		await until(async () => {
			await list.evaluate(el => el.scrollBy(0, 3000));
			return await header('March 2027').count() > 0
		}, 'March 2027 loaded below');

		// no day twice: the weekly occurrences of January are one per Tuesday
		await openModule(app, 'calendar/list/2027-01-01');
		await expect(header('January 2027')).toBeVisible();
		await expect(row(prefix + ' weekly').filter({has: page.locator('.go-cal-day-badge', {hasText: /^Tu\w*\s*5$/})})).toHaveCount(1);

		// a tap opens the detail (the side detail is hidden on a phone)
		await openModule(app, 'calendar/list/2026-12-16');
		await row(prefix + ' moved').tap();
		const detailId = await component(app, {className: 'GO.calendar.EventDetailDialog'});
		await app.callMethod(detailId, 'close');

		// swipe left: Delete, right: Edit (the period swipe stays out of the list)
		const moved = row(prefix + ' moved');
		await swipe(page, moved, -200);
		await expect(moved.locator('.go-swipe-action', {hasText: 'Delete'})).toBeVisible();
		await expect(page.locator('.go-cal-period-title')).toHaveText(/December\s*2026/);
		await page.touchscreen.tap(10, 10);

		// a change elsewhere (push) shows without a reload
		await jmap(page, [['CalendarEvent/set', {create: {n: {calendarId, title: prefix + ' new', start: '2026-12-18T14:00:00', duration: 'PT1H', timeZone: null, showWithoutTime: false}}}, 's']]);
		await expect(row(prefix + ' new')).toBeVisible()
	} finally {
		await cleanUp(page, 'CalendarEvent', 'title', prefix)
	}
});
