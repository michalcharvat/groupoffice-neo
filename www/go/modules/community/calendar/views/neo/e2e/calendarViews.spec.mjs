import {cleanUp, component, credentials, drawn, expect, jmap, login, openModule, records, test, until} from 'go-neo-e2e';
import {createEvent, gone, hash, menu, prefix as basePrefix, ready, reloadApp, setPrefs, storedEvent, writableCalendar} from './calendarHelpers.mjs';

// What the week, month, split and timeline views draw and do with the mouse, like a user sees and uses them.
// FEATURES.md rows 91-95, 97-99, 102, 106, 110, 120, 121.
const prefix = basePrefix('views');

test.use({actionTimeout: 20000});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'CalendarEvent', 'title', prefix)
});

const pad = n => String(n).padStart(2, '0'),
	  ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

test('calendar: the week of today: heads, today, the now line with the time, hour labels, the grid size preference, the morning scroll, the week number link', async ({neuralLink, page}) => {
	await login(page);

	const restore = await setPrefs(page, {weekViewGridSize: 10});

	try {
		await reloadApp(page);
		const today  = new Date(),
			  app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/' + ymd(today)),
			  week   = page.locator('.go-cal.week');

		await app.callMethod(viewId, 'initialLoad.then');

		// row 91: 7 day heads, today marked, the "Wk" head, the "All day" row, 23 hour labels
		await expect(week.locator('ul').first().locator('li[data-action="dayClick"]')).toHaveCount(7);
		await expect(week.locator(`ul li.today[data-date="${ymd(today)}"]`)).toHaveCount(1);
		await expect(week.locator('li[data-action="weekClick"]')).toHaveText(/^Wk \d+$/);
		await expect(week.getByText('All day', {exact: true})).toBeVisible();
		await expect(week.locator('dl dt > em')).toHaveCount(24);

		// row 93: the now line shows the time
		const now = week.locator('.now span');
		await expect(now).toHaveCount(1);
		await expect(now).toHaveText(/^\d{1,2}:\d{2}/);

		// row 95: the hour height of the preference
		await expect(week.locator('dl')).toHaveAttribute('style', /--hour-height:\s*10vh/);

		// row 94: scrolled down to the morning (a quarter of the day)
		await until(async () => {
			const {scrollTop, scrollHeight} = await week.locator('dl').evaluate(el => ({scrollTop: el.scrollTop, scrollHeight: el.scrollHeight}));
			return Math.abs(scrollTop - scrollHeight / 4) < scrollHeight / 20
		}, 'the morning in view');

		// another week has no now line
		await openModule(app, 'calendar/week/2027-02-01');
		await expect(week.locator('.now')).toHaveCount(0);

		// row 92: the week number in the head opens that week
		await openModule(app, 'calendar/days-5/2027-02-03');
		await week.locator('li[data-action="weekClick"]').click();
		await until(async () => hash(page).startsWith('calendar/week/'), 'the week route')
	} finally {
		await restore()
	}
});

test('calendar: all-day events as lines stacked in the all-day row; the right click on a time slot and on the all-day row adds an appointment there', async ({neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	// a new event has a time (an "All day" default duration would make the right click's event a day)
	const restore = await setPrefs(page, {defaultDuration: 'PT1H'});
	await createEvent(page, {calendarId, title: prefix + ' three days', start: '2027-02-01', duration: 'P3D', showWithoutTime: true});
	await reloadApp(page);

	try {

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/2027-02-01'),
			  allDay = page.locator('.go-cal.week li.all-days');

		await app.callMethod(viewId, 'initialLoad.then');

		// row 97: one line over three days
		const line = allDay.locator('[data-uid]', {hasText: prefix + ' three days'});
		await expect(line).toHaveCount(1);
		const dayWidth = (await page.locator('.go-cal.week li[data-date="2027-02-01"]').last().boundingBox()).width;
		expect((await line.boundingBox()).width).toBeGreaterThan(dayWidth * 2.5);

		// a second one over the same days goes in a second row, the row grows
		const rowUl  = page.locator('.go-cal.week > ul').nth(1),
			  before = (await rowUl.boundingBox()).height;
		await createEvent(page, {calendarId, title: prefix + ' two days', start: '2027-02-02', duration: 'P2D', showWithoutTime: true});
		await openModule(app, 'calendar/week/2027-02-08');
		await openModule(app, 'calendar/week/2027-02-01');
		const second = allDay.locator('[data-uid]', {hasText: prefix + ' two days'});
		await expect(second).toHaveCount(1);
		expect((await second.boundingBox()).y).toBeGreaterThan((await line.boundingBox()).y);
		await until(async () => (await rowUl.boundingBox()).height > before, 'the all-day row grown');

		// row 98: right click on 14:00 of Wednesday → Appointment: a new event at that time
		const column = page.locator('.go-cal.week dd[data-day="2027-02-03"]'),
			  height = (await column.boundingBox()).height;
		await page.locator('.go-cal.week dl').evaluate((el, top) => el.scrollTop = top, height * 12 / 24);
		await page.waitForTimeout(300);
		const box = await column.boundingBox();
		await page.mouse.click(box.x + box.width / 2, box.y + box.height * 14 / 24 + 3, {button: 'right'});
		await menu(page, 'Appointment');

		let dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'});
		await ready(app, dialogId);
		let startId = await component(app, {reference: 'startField'}, {rootId: dialogId});
		expect((await app.getComponent(startId, ['value'])).value).toMatch(/^2027-02-03T14:00/);
		await page.keyboard.press('Escape');
		await gone(app, dialogId, 'the editor to close');

		// … on the all-day row of Friday: that day
		const friday = page.locator('.go-cal.week > ul').nth(1).locator('li[data-date="2027-02-05"]');
		await friday.click({button: 'right', position: {x: 5, y: 5}});
		await menu(page, 'Appointment');
		dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'});
		await ready(app, dialogId);
		startId = await component(app, {reference: 'startField'}, {rootId: dialogId});
		expect((await app.getComponent(startId, ['value'])).value).toMatch(/^2027-02-05/);
		await page.keyboard.press('Escape')
	} finally {
		await restore()
	}
});

test('calendar: the month grid: whole weeks, other-month and weekend days, "1 Mar"; "+ n more" for a full day opens it', async ({neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	for (let i = 0; i < 8; i++) {
		await createEvent(page, {calendarId, title: `${prefix} busy ${i}`, start: `2027-03-10T${pad(8 + i)}:00:00`})
	}

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/month/2027-03-01'),
		  month  = page.locator('.go-cal.month');

	await app.callMethod(viewId, 'initialLoad.then');

	// row 99: whole weeks from Monday 1 March to Sunday 4 April (5 rows), other-month days and weekends marked, "1 Apr"
	await expect(month.locator('li[data-date]')).toHaveCount(35);
	await expect(month.locator('li[data-date="2027-04-04"]')).toHaveClass(/other/);
	await expect(month.locator('li[data-date="2027-03-06"]')).toHaveClass(/weekend/);
	await expect(month.locator('li[data-date="2027-03-03"]')).not.toHaveClass(/weekend|other/);
	await expect(month.locator('li[data-date="2027-04-01"] [data-action="dayClick"]').first()).toHaveText(/^1 Apr/);
	await expect(month.locator('ul').first().locator('li')).toHaveCount(7);

	// row 102: the day with eight events shows "+ n more"; its click opens the day
	const full = month.locator('li[data-date="2027-03-10"]');
	await expect(full).toHaveClass(/showMore/);
	await expect(full.locator('.more')).toHaveText(/^\+ \d+ more$/);
	await full.locator('.more').click();
	await until(async () => hash(page) === 'calendar/day/2027-03-10', 'the day')
});

test('calendar: dragging over days in the month creates an all-day event over them; a dragged event keeps its time on another day', async ({neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const id     = await createEvent(page, {calendarId, title: prefix + ' move', start: '2027-02-02T09:30:00', duration: 'PT1H30M'}),
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/month/2027-02-01'),
		  cell   = date => page.locator(`.go-cal.month li[data-date="${date}"]`),
		  centre = async date => {
			  const b = await cell(date).boundingBox();
			  return [b.x + b.width / 2, b.y + b.height - 8]
		  };

	await app.callMethod(viewId, 'initialLoad.then');
	await expect(cell('2027-02-08')).toBeVisible({timeout: 20000});

	// row 120: Monday 8 to Wednesday 10: the editor of an all-day event over those days
	// the points before the drag: the grid redraws under it
	const [d8, d9, d10] = [await centre('2027-02-08'), await centre('2027-02-09'), await centre('2027-02-10')];
	await page.mouse.move(...d8);
	await page.mouse.down();
	await page.mouse.move(...d9, {steps: 4});
	await page.mouse.move(...d10, {steps: 4});
	await page.mouse.up();

	const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'});
	await ready(app, dialogId);
	const value = async reference => (await app.getComponent(await component(app, {reference}, {rootId: dialogId}), ['value'])).value;
	expect([await value('startField'), await value('endField')].map(v => String(v).substring(0, 10))).toEqual(['2027-02-08', '2027-02-10']);
	expect((await app.getComponent(await component(app, {reference: 'allDayField'}, {rootId: dialogId}), ['checked'])).checked).toBe(true);
	await page.keyboard.press('Escape');
	await gone(app, dialogId, 'the editor to close');

	// row 121: the event dragged from Tuesday 2 to Thursday 4 keeps 9:30 and its length
	const item = cell('2027-02-02').page().locator('.go-cal.month [data-uid]', {hasText: prefix + ' move'});
	await expect(item).toBeVisible({timeout: 20000});
	const from = await item.boundingBox();
	await page.mouse.move(from.x + 10, from.y + from.height / 2);
	await page.mouse.down();
	const [tx, ty] = await centre('2027-02-04');
	await page.mouse.move(tx - 20, from.y + from.height / 2, {steps: 6});
	await page.mouse.move(tx, from.y + from.height / 2, {steps: 4});
	await page.mouse.up();
	void ty;

	await until(async () => (await storedEvent(page, id, ['start'])).start === '2027-02-04T09:30:00', 'moved to Thursday at 9:30');
	expect((await storedEvent(page, id, ['duration'])).duration).toBe('PT1H30M')
});

test('calendar: the split view fetches a calendar of a saved view that is not subscribed; the timeline prints its day', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created: {c}}]] = await jmap(page, [['Calendar/set', {create: {c: {name: prefix + ' unsubscribed', color: '6a1b9a', isSubscribed: false}}}, 'c']]),
		  [[, {created: {v}}]] = await jmap(page, [['CalendarView/set', {create: {v: {name: prefix + ' split view', calendarIds: [String(c.id)], defaultView: 'split-5'}}}, 'v']]);
	// the creator is subscribed on create
	await jmap(page, [['Calendar/set', {update: {[c.id]: {isSubscribed: false}}}, 'u']]);

	try {
		await reloadApp(page);
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/2027-02-01'),
			  listId = await component(app, {reference: 'viewList'}, {rootId: viewId});

		await app.callMethod(viewId, 'initialLoad.then');
		const calendarList = await component(app, {reference: 'calendarList'}, {rootId: viewId});
		expect((await records(app, calendarList)).some(r => String(r.id) === String(c.id)), 'not in the sidebar').toBe(false);

		// row 106: the view's split row names the calendar that is not in the user's list
		await page.locator(`[id="${listId}__${v.id}"]`).click();
		await until(async () => hash(page).startsWith('calendar/split-5/'), 'the split view');
		await expect(page.locator('.go-cal.split')).toContainText(prefix + ' unsubscribed', {timeout: 20000});
		await page.locator('#' + await component(app, {icon: 'close'}, {rootId: await component(app, {reference: 'viewBar'}, {rootId: viewId})})).click();

		// row 110: in the timeline Print → Current view prints its day
		await openModule(app, 'calendar/timeline-1/2027-02-03');
		await page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: viewId})).click();
		await page.locator('.go-menu').getByText('Print', {exact: true}).hover();
		const [request] = await Promise.all([
			page.context().waitForEvent('request', r => r.url().includes('community/calendar/print')),
			menu(page, 'Current view')
		]);
		expect(request.url()).toContain('community/calendar/print/day/2027-02-03');
		page.context().pages().filter(p => p !== page).forEach(p => p.close().catch(() => {}))
	} finally {
		await jmap(page, [['CalendarView/set', {destroy: [v.id]}, 'v'], ['Calendar/set', {destroy: [c.id]}, 'c']])
	}
});

test('calendar: the split view sorts its calendars by name, shows five events of a day and "+ n more", and scrolls', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	// made in another order than their names; the last one has the events
	const names = ['e', 'c', 'a', 'd', 'b', 'f'],
		  [[, {created}]] = await jmap(page, [['Calendar/set', {create: Object.fromEntries(names.map(n => [n, {name: `${prefix} split ${n}`, color: '6a1b9a', isVisible: true}]))}, 'c']]),
		  ids  = Object.fromEntries(names.map(n => [n, String(created[n].id)]));

	try {
		// Tuesday seven events, Wednesday six
		for (const [day, count] of [['02', 7], ['03', 6]]) {
			for (let i = 0; i < count; i++) {
				await createEvent(page, {calendarId: ids.a, title: `${prefix} split ${day} ${i}`, start: `2027-02-${day}T${pad(8 + i)}:00:00`})
			}
		}

		await page.setViewportSize({width: 1280, height: 720});
		await reloadApp(page);
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/split-5/2027-02-01'),
			  split  = page.locator('.go-cal.split:not(.timeline)'),
			  row    = split.locator(`ol[data-calid="${ids.a}"]`);

		await app.callMethod(viewId, 'initialLoad.then');
		await expect(row.locator('[data-uid]')).toHaveCount(13, {timeout: 20000});
		await drawn(page, split, 'the split view');

		// between them may be the user's own shown calendars
		const order = await split.locator('ol').evaluateAll(rows => rows.map(r => r.dataset.calid));
		expect(order.filter(id => Object.values(ids).includes(id))).toEqual(['a', 'b', 'c', 'd', 'e', 'f'].map(n => ids[n]));

		// the busy row is as high as the others
		const heights = await split.locator('ol').evaluateAll(rows => rows.map(r => Math.round(r.getBoundingClientRect().height)));
		expect(new Set(heights).size, heights.join()).toBe(1);

		// seven events: five and "+ 2 more"; six fit in the row
		const tuesday = row.locator('li[data-date="2027-02-02"]');
		await expect(tuesday.locator('.more')).toBeVisible();
		await expect(tuesday.locator('.more')).toHaveText('+ 2 more');
		await expect(row.locator('li[data-date="2027-02-03"] .more')).toBeHidden();

		const box   = await row.boundingBox(),
			  sixth = await row.locator('[data-uid]', {hasText: `${prefix} split 03 5`}).boundingBox();
		expect(sixth.y + sixth.height, 'the sixth event is inside the row').toBeLessThanOrEqual(box.y + box.height + 1);

		// the rows are higher than the window: the view scrolls, the days stay in sight
		const head = split.locator('> ul'),
			  top  = (await head.boundingBox()).y;
		await split.locator(`ol[data-calid="${ids.f}"]`).scrollIntoViewIfNeeded();
		await expect(split.locator(`ol[data-calid="${ids.f}"]`)).toBeInViewport();
		expect(await split.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
		expect(Math.abs((await head.boundingBox()).y - top)).toBeLessThanOrEqual(1);
		await split.evaluate(node => node.scrollTop = 0);

		await tuesday.locator('.more').click();
		await until(async () => hash(page) === 'calendar/day/2027-02-02', 'the day')
	} finally {
		await jmap(page, [['Calendar/set', {destroy: Object.values(ids)}, 'c']])
	}
});
