import {cleanUp, component, confirm, drawn, expect, jmap, login, openModule, test, until} from 'go-neo-e2e';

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
	test.setTimeout(90_000);
	await login(page);

	const prefix = `e2e swipe ${Date.now()}`,
		  [, [, {list: calendars}]] = await jmap(page, [
			  ['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
			  ['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'myRights', 'isVisible']}, 'g']
		  ]),
		  calendarId = String(calendars.find(c => c.myRights?.mayWriteAll && c.isVisible)?.id || '');

	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	try {
		// an event in each month: its dot says the month has its events in (a still loading provider redraws it)
		const event = start => ({calendarId, title: prefix, start, duration: 'PT1H', timeZone: null, showWithoutTime: false}),
			  [[, {created}]] = await jmap(page, [['CalendarEvent/set', {create: {d: event('2026-12-10T10:00:00'), j: event('2027-01-14T10:00:00')}}, 's']]);

		expect(created?.d?.id && created?.j?.id, 'the fixture events').toBeTruthy();

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/month/2026-12-10');

		await app.callMethod(viewId, 'initialLoad.then');

		const title = page.locator('.go-cal-period-title'),
			  cards = page.locator('.go-cal-cards');

		// the view redraws its days once the events are in, and a touch on a redrawn node loses its moves (the requests
		// come from neo's worker, page.waitForResponse() does not see them)
		const grid = page.locator('.go-cal.month');
		await expect(grid.locator('li[data-date="2026-12-10"] .go-cal-dots > i')).not.toHaveCount(0, {timeout: 15_000});
		await drawn(page, cards, 'the month view drawn');

		await expect(title).toHaveText(/December\s*2026/);

		// swipe left: next month, sliding in; right: back
		// on the grid: the month agenda below it swipes its rows
		await swipe(page, grid, -200);
		await expect(cards).toHaveClass(/go-cal-slide-next/);
		await expect(title).toHaveText(/January\s*2027/);
		// the new month redraws once its events are in: swipe on the final days
		await expect(grid.locator('li[data-date="2027-01-14"] .go-cal-dots > i')).not.toHaveCount(0, {timeout: 15_000});
		await drawn(page, cards, 'January drawn');
		await swipe(page, grid, 200);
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

		const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'});
		await until(async () => {
			const {'item.data.start': start} = await app.getComponent(dialogId, ['item.data.start']);
			return String(start).startsWith('2026-12-24')
		}, 'the new event on the picked day');
		await app.callMethod(dialogId, 'close')
	} finally {
		await cleanUp(page, 'CalendarEvent', 'title', prefix)
	}
});

// The schedule view (list): an endless agenda grouped by day, opening at the asked day; rows tap to the detail,
// swipe to Edit / Delete; months load while scrolling both ways; a change elsewhere shows without a reload
test('calendar on a phone: the schedule list groups by day, scrolls endlessly, taps and swipes rows', async ({neuralLink, page}) => {
	// up to 30 s for the push below, and the cleanup after it
	test.setTimeout(120_000);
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

		// goto() done, and for 500 ms after it the list undoes a scroll as a late one from before its jump (ListView PIN_MS); a
		// scroll up in that time left the DOM at the top and the list blank, and at the top no scroll event fires
		const listId = await list.getAttribute('id');
		await until(async () => {
			const {pinned, positioning} = await app.getComponent(listId, ['pinned', 'positioning']);
			return !positioning && (!pinned || Date.now() > pinned.until)
		}, 'the list at the day');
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
		const detailId = await component(app, {className: 'GO.community.calendar.EventDetailDialog'});
		await app.callMethod(detailId, 'close');

		// swipe left: Delete, right: Edit (the period swipe stays out of the list)
		const moved = row(prefix + ' moved');
		await swipe(page, moved, -200);
		await expect(moved.locator('.go-swipe-action', {hasText: 'Delete'})).toBeVisible();
		await expect(page.locator('.go-cal-period-title')).toHaveText(/December\s*2026/);
		// Delete of the occurrence: "This event", Yes takes the row out at once, without waiting for the push of the
		// own change
		// the touch at the action's place: under load Locator.tap() waited on the swiped row for good (test timeout)
		const del = await moved.locator('.go-swipe-action', {hasText: 'Delete'}).boundingBox();
		await page.touchscreen.tap(del.x + del.width / 2, del.y + del.height / 2);
		await page.locator('.go-cal-choice-dialog').getByRole('button', {name: 'This event', exact: true}).tap();
		await confirm(app);
		await expect(moved).toHaveCount(0);

		// a change elsewhere (push) shows without a reload; the server spreads pushes over seconds (ssePushSpread, and
		// not sooner than PushDispatcher::MIN_RECHECK_INTERVAL after the check of the delete above)
		await jmap(page, [['CalendarEvent/set', {create: {n: {calendarId, title: prefix + ' new', start: '2026-12-18T14:00:00', duration: 'PT1H', timeZone: null, showWithoutTime: false}}}, 's']]);
		// the push and the reload of the loaded months: under load the push alone took over 15 s
		await expect(row(prefix + ' new')).toBeVisible({timeout: 30_000})
	} finally {
		await cleanUp(page, 'CalendarEvent', 'title', prefix)
	}
});

// The month on a phone: the default view, a compact grid with a dot per item, a tapped day's agenda below it
// (DayList of the schedule view, incl. a recurring event's occurrence); a tapped item opens the detail, + adds on
// the selected day
test('calendar on a phone: the month shows dots, a tapped day shows its agenda', async ({neuralLink, page}) => {
	await login(page);

	const prefix = `e2e agenda ${Date.now()}`,
		  [, [, {list: calendars}]] = await jmap(page, [
			  ['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
			  ['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'myRights', 'isVisible']}, 'g']
		  ]),
		  calendarId = String(calendars.find(c => c.myRights?.mayWriteAll && c.isVisible)?.id || '');

	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	// weekly on Wednesdays since November and a single event on Monday 7 December 2026
	await jmap(page, [['CalendarEvent/set', {create: {
		w: {calendarId, title: prefix + ' weekly', start: '2026-11-04T10:00:00', duration: 'PT1H', timeZone: null, showWithoutTime: false,
			recurrenceRule: {frequency: 'weekly'}},
		s: {calendarId, title: prefix + ' single', location: 'Room 2', start: '2026-12-07T15:00:00', duration: 'PT30M', timeZone: null, showWithoutTime: false}
	}}, 's']]);

	try {
		const app    = await neuralLink.connectToApp('go'),
			  // no period in the route: the start view, the month on a phone
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');
		// timeSpan starts as 'month': `shown` says the start view was applied
		await until(async () => {
			const {timeSpan, shown} = await app.getComponent(viewId, ['timeSpan', 'shown']);
			return shown && timeSpan === 'month'
		}, 'the month as the start view');
		await openModule(app, 'calendar/month/2026-12-07');

		const month  = page.locator('.go-cal.month.compact'),
			  day    = ymd => month.locator(`li[data-date="${ymd}"]`),
			  agenda = page.locator('.go-cal-month-agenda'),
			  row    = text => agenda.locator('.go-list-tile', {hasText: text});

		// a dot per item on the days with items (the days may hold other events of the test user too)
		await expect(day('2026-12-07').locator('.go-cal-dots > i')).not.toHaveCount(0);
		await expect(day('2026-12-16').locator('.go-cal-dots > i')).not.toHaveCount(0);
		await expect(day('2026-12-07')).toHaveClass(/selected/);

		// the selected day's agenda
		await expect(row(prefix + ' single')).toBeVisible();
		await expect(row(prefix + ' single')).toContainText('Room 2');
		await expect(row(prefix + ' weekly')).toHaveCount(0);
		process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/calendar-phone-month.png`});

		// a tap on a day selects it (no day view): the recurring event's occurrence there
		await day('2026-12-16').tap();
		await expect(day('2026-12-16')).toHaveClass(/selected/);
		await expect(row(prefix + ' weekly')).toBeVisible();
		await expect(row(prefix + ' weekly')).toContainText('10:00');
		await expect(row(prefix + ' single')).toHaveCount(0);
		expect((await app.getComponent(viewId, ['timeSpan'])).timeSpan).toBe('month');

		// a tap on an item opens the detail
		await row(prefix + ' weekly').tap();
		const detailId = await component(app, {className: 'GO.community.calendar.EventDetailDialog'});
		await app.callMethod(detailId, 'close');

		// + adds on the selected day
		await page.getByRole('button', {name: 'New event'}).tap();
		const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'});
		await until(async () => {
			const {'item.data.start': start} = await app.getComponent(dialogId, ['item.data.start']);
			return String(start).startsWith('2026-12-16')
		}, 'the new event on the selected day');
		await app.callMethod(dialogId, 'close');

		// a day of the next month in the grid goes to that month
		await day('2027-01-01').tap();
		await expect(page.locator('.go-cal-period-title')).toHaveText(/January\s*2027/);
		await expect(day('2027-01-01')).toHaveClass(/selected/);

		// the "weeks" view keeps its lines, no agenda
		await openModule(app, 'calendar/weeks-14/2026-12-07');
		await expect(page.locator('.go-cal.month:not(.compact) .go-cal-dots')).toHaveCount(0);
		await expect(page.locator('.go-cal.month.compact')).toHaveCount(0);
		await expect(agenda).toBeHidden()
	} finally {
		await cleanUp(page, 'CalendarEvent', 'title', prefix)
	}
});

/**
 * A touch that holds still, then moves to a point: neo's drag sensor arms on the hold (a long press)
 * @param {import('@playwright/test').Page} page
 * @param {{x: Number, y: Number}} from
 * @param {{x: Number, y: Number}} to
 * @param {Number} [hold=400] ms before the finger moves; 0 moves at once (a scroll)
 */
async function touchDrag(page, from, to, hold = 400) {
	const cdp   = await page.context().newCDPSession(page),
		  touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]});

	if (hold) {
		await touch('touchStart', from.x, from.y);
		await page.waitForTimeout(hold)
	} else {
		// a scroll: the first move goes out with the touch, not a round trip later (under load that took longer than
		// the sensor's 200 ms touchDelay, and the scroll became a long press that dragged the item)
		await Promise.all([touch('touchStart', from.x, from.y), touch('touchMove', from.x + (to.x - from.x) / 10, from.y + (to.y - from.y) / 10)])
	}

	for (let step = hold ? 1 : 2; step <= 10; step++) {
		await touch('touchMove', from.x + (to.x - from.x) * step / 10, from.y + (to.y - from.y) * step / 10);
		await page.waitForTimeout(30)
	}

	await page.waitForTimeout(100);
	await touch('touchEnd', to.x, to.y);
	await cdp.detach()
}

// Touch drag and resize in the week view: a long press on an item moves it to another time and day, the grips of
// the selected item resize it, a touch that moves at once scrolls; a recurring item asks this / following / all
test('calendar on a phone: a long press moves an item, its grips resize it', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const prefix = `e2e drag ${Date.now()}`,
		  [, [, {list: calendars}]] = await jmap(page, [
			  ['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
			  ['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'myRights', 'isVisible']}, 'g']
		  ]),
		  calendarId = String(calendars.find(c => c.myRights?.mayWriteAll && c.isVisible)?.id || '');

	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	// Wednesday 16 December 10:00-11:00 and a daily series at 8:00 in that week
	const [[, {created}]] = await jmap(page, [['CalendarEvent/set', {create: {
			  s: {calendarId, title: prefix + ' single', start: '2026-12-16T10:00:00', duration: 'PT1H', timeZone: null, showWithoutTime: false},
			  r: {calendarId, title: prefix + ' daily', start: '2026-12-14T08:00:00', duration: 'PT30M', timeZone: null, showWithoutTime: false,
				  recurrenceRule: {frequency: 'daily', count: 5}}
		  }}, 's']]),
		  stored = async () => (await jmap(page, [['CalendarEvent/get', {ids: [created.s.id], properties: ['start', 'duration']}, 'g']]))[0][1].list[0];

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/2026-12-14');

		await app.callMethod(viewId, 'initialLoad.then');

		const week   = page.locator('.go-cal.week'),
			  single = week.locator('[data-uid]', {hasText: prefix + ' single'}),
			  center = async locator => {
				  // the view redraws its items after a change (a closed dialog, a move): measure the node that is there
				  const box = await until(() => locator.boundingBox(), 'the item drawn');
				  return {x: box.x + box.width / 2, y: box.y + box.height / 2, box}
			  };

		await expect(single).toBeVisible();
		// a touch on a node the view redraws loses its moves: wait until the view stays the same
		await drawn(page, week, 'the week view drawn');

		const hour = (await page.locator('.go-cal.week dl dd').first().boundingBox()).height / 24,
			  day  = (await page.locator('.go-cal.week dl dd').first().boundingBox()).width;

		// a recurring item asks what to change, as with the mouse
		const d = await center(week.locator('[data-uid]', {hasText: prefix + ' daily'}).nth(2));
		await touchDrag(page, d, {x: d.x, y: d.y + hour});
		const choiceId = await component(app, {className: 'GO.community.calendar.ChoiceDialog'});
		await app.callMethod(choiceId, 'close');

		// a touch that moves at once scrolls the hours and leaves the item
		const scroller = week.locator('dl'),
			  top      = await scroller.evaluate(el => el.scrollTop),
			  from     = await center(single);

		await touchDrag(page, from, {x: from.x, y: from.y - 150}, 0);
		await until(async () => await scroller.evaluate(el => el.scrollTop) !== top, 'the hours scrolled');
		await page.waitForTimeout(500);
		expect((await stored()).start).toBe('2026-12-16T10:00:00');

		// a long press moves it: a day later, two hours later
		const at = await center(single);
		await touchDrag(page, at, {x: at.x + day, y: at.y + 2 * hour});
		await until(async () => (await stored()).start === '2026-12-17T12:00:00', 'moved to Thursday 12:00');
		expect((await stored()).duration).toBe('PT1H');
		// still the same week: no period swipe
		await expect(week.locator('li[data-date="2026-12-14"]').first()).toBeVisible();

		// a tap selects it, a long press on its lower grip resizes it by an hour
		await expect(single).toBeVisible();
		const tap = await center(single);
		await page.touchscreen.tap(tap.x, tap.y);
		const grip = single.locator('.go-cal-grip.end');
		await expect(grip).toBeVisible();
		const g = await center(grip);
		await touchDrag(page, g, {x: g.x, y: g.y + hour});
		await until(async () => (await stored()).duration === 'PT2H', 'resized to two hours');
		expect((await stored()).start).toBe('2026-12-17T12:00:00');

	} finally {
		await cleanUp(page, 'CalendarEvent', 'title', prefix)
	}
});
