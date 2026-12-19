import {cleanUp, component, expect, jmap, login, openModule, records, stopPush, test, until} from 'go-neo-e2e';

// events of these tests: their titles start with the prefix, cleanUp() removes what a failed run left
const prefix = 'e2e events ' + Date.now();

/**
 * A shown calendar of the test user in which it may write all events (no resource).
 * @returns {Promise<String>} its id, '' without one
 */
async function writableCalendar(page) {
	const [, [, {list}]] = await jmap(page, [
		['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
		['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'myRights', 'groupId', 'isVisible']}, 'g']
	]);

	return String(list.find(c => c.myRights?.mayWriteAll && c.isVisible && !c.groupId)?.id || '')
}

/** The stored events with this title (exact), with the given properties. */
async function eventsTitled(page, title, properties = ['id', 'title', 'start', 'duration', 'calendarId', 'recurrenceRule', 'recurrenceOverrides']) {
	const [[, {ids}]] = await jmap(page, [['CalendarEvent/query', {filter: {text: title}}, 'q']]);

	if (!ids.length) {
		return []
	}

	const [[, {list}]] = await jmap(page, [['CalendarEvent/get', {ids, properties}, 'g']]);
	return list.filter(e => e.title === title)
}

async function createEvent(page, event) {
	const [[, {created, notCreated}]] = await jmap(page, [['CalendarEvent/set', {create: {e: {timeZone: null, showWithoutTime: false, duration: 'PT1H', ...event}}}, 's']]);

	expect(notCreated, 'event created').toBeFalsy();
	return created.e.id
}

/** Picks a menu entry of the open item or day menu like a user. */
async function menu(page, text) {
	await page.locator('.go-menu').getByText(text, {exact: true}).click()
}

/** Answers the open "Are you sure…" question with its Yes button. */
async function yes(page, app) {
	const id = await component(app, {className: 'GO.view.ConfirmDialog'});
	await page.locator('#' + id).getByRole('button', {name: 'Yes', exact: true}).click()
}

/** Clicks a button of the open recurring question (GO.community.calendar.ChoiceDialog) by its text. */
async function choose(page, text) {
	await page.locator('.go-cal-choice-dialog').getByRole('button', {name: text, exact: true}).click()
}

test.afterEach(async ({page}) => {
	await cleanUp(page, 'CalendarEvent', 'title', prefix)
});

test('calendar: + New event opens the editor, Save stores the event in the selected calendar, Delete removes it', async ({neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01'),
		  title  = prefix + ' new';

	await app.callMethod(viewId, 'initialLoad.then');

	// the toolbar's + (the first "New event" button of the view)
	// the toolbar's + (go-cal-not-phone; the floating + is the phone's)
	await page.locator(`#${viewId} .go-cal-toolbar .go-cal-not-phone`).first().click();

	const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
		  titleId  = await component(app, {reference: 'titleField'}, {rootId: dialogId}),
		  comboId  = await component(app, {reference: 'calendarField'}, {rootId: dialogId}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the editor ready');
	await page.locator(`#${titleId} input`).fill(title);
	const chosen = (await app.getComponent(comboId, ['value'])).value?.id;
	expect(chosen, 'a calendar is chosen for the new event').toBeTruthy();

	await page.locator('#' + saveId).click();

	const [stored] = await until(async () => (await eventsTitled(page, title)).length && eventsTitled(page, title), 'the new event stored');
	expect(String(stored.calendarId)).toBe(String(chosen));

	// it shows in the view on its day; a double click opens it in the editor
	await openModule(app, 'calendar/week/' + stored.start.substring(0, 10));
	const item = page.locator('.go-cal [data-uid]', {hasText: title}).first();
	await item.dblclick();

	const editorId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
		  fieldId  = await component(app, {reference: 'titleField'}, {rootId: editorId});
	await until(async () => (await app.getComponent(fieldId, ['value'])).value === title, 'the editor of the stored event');
	await page.keyboard.press('Escape');
	await until(async () => !(await app.queryComponent({id: editorId}, ['id'])).length, 'the editor to close');

	// selected and Delete: the question, Yes removes it
	await item.click();
	await page.keyboard.press('Delete');
	await yes(page, app);
	await until(async () => !(await eventsTitled(page, title)).length, 'the event deleted')
});

test('calendar: the item menu deletes one occurrence, this and the future ones, or the series', async ({browser, neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const title = prefix + ' series',
		  id    = await createEvent(page, {calendarId, title, start: '2027-02-01T10:00:00', recurrenceRule: {frequency: 'daily', count: 5}}),
		  app   = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01'),
		  weekId = await component(app, {reference: 'weekView'}, {rootId: viewId}),
		  items  = page.locator('.go-cal.week [data-uid]', {hasText: title}),
		  stored = async () => (await jmap(page, [['CalendarEvent/get', {ids: [id], properties: ['recurrenceRule', 'recurrenceOverrides']}, 'g']]))[0][1].list[0],
		  // right click on the occurrence of a day, Delete in its menu
		  deleteOn = async day => {
			  await page.locator(`.go-cal.week dd[data-day="${day}"] [data-uid]`, {hasText: title}).click({button: 'right'});
			  await until(async () => (await app.getComponent(weekId, ['selectedKey'])).selectedKey === `${id}/${day}T10:00:00`, 'the occurrence of ' + day + ' selected');
			  await menu(page, 'Delete')
		  };

	await app.callMethod(viewId, 'initialLoad.then');
	await expect(items).toHaveCount(5);
	// no push: only the client's 'change' of the own set may redraw the view
	await stopPush(browser, page);

	// "This event": the occurrence is excluded
	await deleteOn('2027-02-02');
	await choose(page, 'This event');
	await yes(page, app);
	await until(async () => (await stored()).recurrenceOverrides?.['2027-02-02T10:00:00']?.excluded === true, 'the occurrence excluded');
	await expect(items).toHaveCount(4);

	// "This and future events" from Thursday: the series ends on Wednesday
	await deleteOn('2027-02-04');
	await choose(page, 'This and future events');
	await yes(page, app);
	await until(async () => (await stored()).recurrenceRule?.until?.startsWith('2027-02-03'), 'the series ends on Wednesday');
	await expect(items).toHaveCount(2);

	// the first occurrence offers no "This and future events"; "All events" deletes the series
	await deleteOn('2027-02-01');
	await expect(page.locator('.go-cal-choice-dialog').getByRole('button', {name: 'This and future events'})).toHaveCount(0);
	await choose(page, 'All events');
	await yes(page, app);
	await until(async () => !(await stored()), 'the series deleted');
	await expect(items).toHaveCount(0)
});

test('calendar: editing an occurrence asks which ones change and saves the answer', async ({browser, neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const title  = prefix + ' edit',
		  id     = await createEvent(page, {calendarId, title, start: '2027-02-01T10:00:00', recurrenceRule: {frequency: 'daily', count: 5}}),
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01'),
		  stored = async () => (await jmap(page, [['CalendarEvent/get', {ids: [id], properties: ['recurrenceRule', 'recurrenceOverrides']}, 'g']]))[0][1].list[0],
		  edit   = async (day, newTitle) => {
			  await page.locator(`.go-cal.week dd[data-day="${day}"] [data-uid]`, {hasText: title}).first().click({button: 'right'});
			  await menu(page, 'Edit');

			  const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
					titleId  = await component(app, {reference: 'titleField'}, {rootId: dialogId}),
					saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

			  await until(async () => (await app.getComponent(titleId, ['value'])).value === title, 'the occurrence in the editor');
			  await page.locator(`#${titleId} input`).fill(newTitle);
			  await page.locator('#' + saveId).click()
		  };

	await app.callMethod(viewId, 'initialLoad.then');
	// no push: only the client's 'change' of the own set may redraw the view
	await stopPush(browser, page);

	// "This event": an override with the new title, the series keeps its own
	await edit('2027-02-02', prefix + ' edit one');
	await choose(page, 'This event');
	await until(async () => (await stored()).recurrenceOverrides?.['2027-02-02T10:00:00']?.title === prefix + ' edit one', 'the override saved');
	await expect(page.locator('.go-cal.week [data-uid]', {hasText: prefix + ' edit one'})).toHaveCount(1);

	// "This and future events" from Thursday: the series ends on Wednesday, a new one goes on with the new title
	await edit('2027-02-04', prefix + ' edit future');
	await choose(page, 'This and future events');
	await until(async () => (await stored()).recurrenceRule?.until?.startsWith('2027-02-03'), 'the series ends on Wednesday');

	const [next] = await until(async () => (await eventsTitled(page, prefix + ' edit future')).length && eventsTitled(page, prefix + ' edit future'), 'the new series');
	expect(next.start).toBe('2027-02-04T10:00:00');
	// what is left of the count: Thursday and Friday
	expect(next.recurrenceRule).toMatchObject({frequency: 'daily', count: 2})
});

test('calendar: copy an event and paste it on another day, Download ICS and Info from the item menu', async ({neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const title  = prefix + ' copy',
		  id     = await createEvent(page, {calendarId, title, start: '2027-02-02T09:30:00'}),
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/month/2027-02-01'),
		  item   = page.locator('.go-cal [data-uid]', {hasText: title});

	await app.callMethod(viewId, 'initialLoad.then');
	await expect(item).toHaveCount(1);

	// Info: the detail of the event
	await item.click({button: 'right'});
	await menu(page, 'Info');
	const detailId = await component(app, {className: 'GO.community.calendar.EventDetailDialog'});
	await expect(page.locator('#' + detailId)).toContainText(title);
	await page.keyboard.press('Escape');

	// Download ICS: the event's ICS in a new window
	await item.click({button: 'right'});
	const [request] = await Promise.all([
		page.context().waitForEvent('request', r => decodeURIComponent(r.url()).includes('community/calendar/ics/')),
		menu(page, 'Download ICS')
	]);
	expect(decodeURIComponent(request.url())).toContain('community/calendar/ics/' + id);
	page.context().pages().filter(p => p !== page).forEach(p => p.close().catch(() => {}));

	// Copy, then the day's menu pastes it at the same time on Friday: the editor opens there, Save makes a second event
	await item.click({button: 'right'});
	await menu(page, 'Copy');
	await page.locator('.go-cal.month [data-date="2027-02-05"]').click({button: 'right', position: {x: 5, y: 40}});
	await page.locator('.go-menu').getByText(new RegExp(`^Paste '${title}' at`)).click();

	const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});
	await page.locator('#' + saveId).click();

	const copies = await until(async () => {
		const list = await eventsTitled(page, title);
		return list.length === 2 && list
	}, 'the pasted copy stored');

	expect(copies.map(e => e.start).sort()).toEqual(['2027-02-02T09:30:00', '2027-02-05T09:30:00']);
	await expect(item).toHaveCount(2)
});

test('calendar: the Exceptions button of a series lists its exceptions and undoes one', async ({neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const title  = prefix + ' exceptions',
		  id     = await createEvent(page, {calendarId, title, start: '2027-02-01T10:00:00', recurrenceRule: {frequency: 'daily', count: 5},
			  recurrenceOverrides: {'2027-02-02T10:00:00': {excluded: true}, '2027-02-03T10:00:00': {title: prefix + ' exceptions moved', start: '2027-02-03T14:00:00'}}}),
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01'),
		  stored = async () => (await jmap(page, [['CalendarEvent/get', {ids: [id], properties: ['recurrenceOverrides']}, 'g']]))[0][1].list[0];

	await app.callMethod(viewId, 'initialLoad.then');

	// the excluded Tuesday is not drawn
	await expect(page.locator('.go-cal.week dd[data-day="2027-02-02"] [data-uid]', {hasText: prefix})).toHaveCount(0);

	await page.locator('.go-cal.week dd[data-day="2027-02-04"] [data-uid]', {hasText: title}).dblclick();

	const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
		  buttonId = await component(app, {reference: 'exceptionsButton'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(buttonId, ['hidden'])).hidden === false, 'the Exceptions button of a series with exceptions');
	await page.locator('#' + buttonId).click();

	const exceptionsId = await component(app, {className: 'GO.community.calendar.ExceptionsDialog'}),
		  gridId       = await component(app, {reference: 'grid'}, {rootId: exceptionsId});

	const rows = await until(async () => {
		const list = await records(app, gridId);
		return list.length === 2 && list
	}, 'both exceptions listed');

	expect(rows.map(r => [r.id, r.excluded])).toEqual(expect.arrayContaining([['2027-02-02T10:00:00', true], ['2027-02-03T10:00:00', false]]));
	await expect(page.locator('#' + exceptionsId)).toContainText('Excluded');
	await expect(page.locator('#' + exceptionsId)).toContainText('Override');

	// the delete of the excluded one: the occurrence is back, the list keeps the other
	const index = rows.findIndex(r => r.excluded);
	await page.locator(`#${gridId} [data-row-id="${index}"]`).getByText('delete', {exact: true}).click();

	await until(async () => !(await stored()).recurrenceOverrides?.['2027-02-02T10:00:00'], 'the exclusion undone');
	expect((await stored()).recurrenceOverrides['2027-02-03T10:00:00']).toBeTruthy();
	await until(async () => (await records(app, gridId)).length === 1, 'one exception left in the list')
});

// a reload of the events (push, own change) while the period loads keeps the other providers of that load
test('calendar: a reload while the period loads keeps the holidays of that load', async ({neuralLink, page}) => {
	// several API calls around a month with holidays: slow on a busy server
	test.setTimeout(90_000);
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [userId], properties: ['holidayset', 'calendarPreferences']}, 'g']]),
		  restore = {holidayset: user.holidayset, calendarPreferences: {holidaysAreVisible: user.calendarPreferences?.holidaysAreVisible ?? null}},
		  title = prefix + ' christmas',
		  shown = text => page.locator('.go-cal [data-uid]', {hasText: text}).first();

	// British holidays (Christmas Day on 2027-12-25), hidden at first
	await jmap(page, [['User/set', {update: {[userId]: {holidayset: 'en_gb', calendarPreferences: {holidaysAreVisible: false}}}}, 's']]);

	try {
		await createEvent(page, {calendarId, title, start: '2027-12-15T10:00:00'});

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/month/2027-12-01');

		await app.callMethod(viewId, 'initialLoad.then');
		await expect(shown(title)).toBeVisible();

		// "Holidays" checked loads the period again (goto()); a reload of the events starts while it loads
		await Promise.all([app.callMethod(viewId, 'setProviderEnabled', ['holiday', true]), app.callMethod(viewId, 'adapter.reload', [['event']])]);

		const holidays = await until(async () => {
			const {'adapter.providers.holiday.list': list} = await app.getComponent(viewId, ['adapter.providers.holiday.list']);
			return list?.some(h => h.start === '2027-12-25') && list
		}, 'the holidays of December loaded');
		await expect(shown(holidays.find(h => h.start === '2027-12-25').title)).toBeVisible();
		await expect(shown(title)).toBeVisible()
	} finally {
		await jmap(page, [['User/set', {update: {[userId]: restore}}, 's']])
	}
});

// the selection follows the event to its new item after a reload: Delete still deletes it
test('calendar: the selected event stays selected after a reload, Delete removes it', async ({neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const title = prefix + ' selected';
	await createEvent(page, {calendarId, title, start: '2027-02-03T10:00:00'});

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01');

	await app.callMethod(viewId, 'initialLoad.then');
	const item = page.locator('.go-cal [data-uid]', {hasText: title}).first(),
		  uid  = await item.getAttribute('data-uid');

	await item.click();
	await expect(item).toHaveClass(/\bselected\b/);

	await app.callMethod(viewId, 'adapter.reload', [['event']]);
	await until(async () => await item.getAttribute('data-uid') !== uid, 'the reload drew a new item');
	await expect(item).toHaveClass(/\bselected\b/);

	await page.keyboard.press('Delete');
	await yes(page, app);
	await until(async () => !(await eventsTitled(page, title)).length, 'the event deleted')
});
