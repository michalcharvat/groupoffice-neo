import {cleanUp, component, credentials, expect, jmap, login, openModule, records, test, until} from 'go-neo-e2e';

const prefix = 'e2e sidebar ' + Date.now();

/** The hash of the page's address, without '#'. */
const hash = page => decodeURIComponent(new URL(page.url()).hash.slice(1));

/** A button of a component by its icon (the toolbar's icon buttons carry no reference). */
async function buttonByIcon(app, rootId, icon) {
	return component(app, {icon}, {rootId})
}

/** Waits until a GO.form.Dialog has loaded or prepared its entity (its Save is enabled): typing before that is lost. */
async function ready(app, dialogId) {
	const saveId = await component(app, {reference: 'saveButton'}, {rootId: dialogId});
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready')
}

/** Answers the open "Are you sure…" question with its Yes button. */
async function yes(page, app) {
	const id = await component(app, {className: 'GO.view.ConfirmDialog'});
	await page.locator('#' + id).getByRole('button', {name: 'Yes', exact: true}).click()
}

/** Opens the ⋮ of a row of a sidebar CheckList and picks an entry. */
async function rowMenu(page, listId, recordId, text) {
	const row = page.locator(`[id="${listId}__${recordId}"]`);

	await row.hover();
	await row.locator('.go-row-menu').click();
	await page.locator('.go-menu').getByText(text, {exact: true}).click()
}

test('calendar: Previous, Next, Today, the view buttons and the day and week links move the period', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-03'),
		  title  = await component(app, {reference: 'periodTitle'}, {rootId: viewId}),
		  views  = await component(app, {reference: 'viewButtons'}, {rootId: viewId}),
		  // a view button's name starts with its icon's ligature ("view_module Month")
		  viewButton = text => page.locator('#' + views).getByRole('button', {name: new RegExp('\\s' + text + '$')}).click(),
		  click  = async icon => page.locator('#' + await buttonByIcon(app, viewId, icon)).click(),
		  at     = async (route, text) => {
			  await until(async () => hash(page) === route, '#' + route);
			  text && await expect(page.locator('#' + title)).toHaveText(text, {timeout: 20000})
		  };

	await app.callMethod(viewId, 'initialLoad.then');
	await at('calendar/week/2027-02-03', 'February 2027');

	await click('keyboard_arrow_right');
	await at('calendar/week/2027-02-10');
	await click('keyboard_arrow_left');
	await click('keyboard_arrow_left');
	await at('calendar/week/2027-01-27', 'January 2027');

	// the view buttons keep the date
	await viewButton('Month');
	await at('calendar/month/2027-01-27', 'January 2027');
	await expect(page.locator('.go-cal.month')).toBeVisible();

	// a month steps to the first of the next one
	await click('keyboard_arrow_right');
	await at('calendar/month/2027-02-01', 'February 2027');

	await viewButton('Year');
	await at('calendar/year/2027-02-01', '2027');
	await click('keyboard_arrow_right');
	await at('calendar/year/2028-01-01', '2028');

	await viewButton('Day');
	await at('calendar/day/2028-01-01', '1 January');

	await viewButton('5 Days');
	await until(async () => hash(page).startsWith('calendar/days-5/'), 'the work week');

	await openModule(app, 'calendar/month/2027-03-20');
	await at('calendar/month/2027-03-20', 'March 2027');

	// in the month view the day number opens that day, the week number its week
	await page.locator('.go-cal.month [data-date="2027-03-17"] [data-action="dayClick"]').first().click();
	await at('calendar/day/2027-03-17');

	await openModule(app, 'calendar/month/2027-03-10');
	// the week number in the first cell of the week of Monday 1 March
	await page.locator('.go-cal.month [data-date="2027-03-01"] [data-action="weekClick"]').click();
	await at('calendar/week/2027-03-01');

	// Today: the current period
	await openModule(app, 'calendar/month/2027-03-10');
	await click('today');

	const now   = new Date(),
		  today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

	await at('calendar/month/' + today)
});

test('calendar: an administrator creates, renames and deletes a calendar from the sidebar', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const name   = prefix + ' calendar',
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar'),
		  listId = await component(app, {reference: 'calendarList'}, {rootId: viewId}),
		  stored = async () => {
			  const [[, {list}]] = await jmap(page, [['Calendar/get', {properties: ['id', 'name']}, 'g']]);
			  return list.filter(c => c.name.startsWith(prefix))
		  };

	await app.callMethod(viewId, 'initialLoad.then');

	try {
		// Calendars ⋮ → Create calendar…
		await page.locator('#' + await component(app, {reference: 'calendarMenuButton'}, {rootId: viewId})).click();
		await page.locator('.go-menu').getByText('Create calendar…', {exact: true}).click();

		let dialogId = await component(app, {className: 'GO.calendar.CalendarDialog'}),
			nameId   = await component(app, {reference: 'nameField'}, {rootId: dialogId});

		await ready(app, dialogId);
		await page.locator(`#${nameId} input`).fill(name);
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();

		const [created] = await until(async () => (await stored()).length && stored(), 'the calendar stored');

		// listed in the sidebar
		await until(async () => (await records(app, listId)).some(r => r.id === String(created.id)), 'the new calendar in the sidebar');

		// its ⋮ → Edit…: the dialog shows it, a new name is saved
		await rowMenu(page, listId, created.id, 'Edit…');
		dialogId = await component(app, {className: 'GO.calendar.CalendarDialog'});
		nameId   = await component(app, {reference: 'nameField'}, {rootId: dialogId});
		await until(async () => (await app.getComponent(nameId, ['value'])).value === name, 'the calendar in its dialog');
		await ready(app, dialogId);
		await page.locator(`#${nameId} input`).fill(name + ' renamed');
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
		await until(async () => (await stored())[0]?.name === name + ' renamed', 'the calendar renamed');
		await until(async () => (await records(app, listId)).some(r => r.id === String(created.id) && r.name === name + ' renamed'), 'the new name in the sidebar');

		// its ⋮ → Delete…: asked by name, Yes deletes it and the sidebar drops it
		await rowMenu(page, listId, created.id, 'Delete…');
		const confirmId = await component(app, {className: 'GO.view.ConfirmDialog'});
		await expect(page.locator('#' + confirmId)).toContainText(name + ' renamed');
		await yes(page, app);
		await until(async () => !(await stored()).length, 'the calendar deleted');
		await until(async () => !(await records(app, listId)).some(r => r.id === String(created.id)), 'the calendar gone from the sidebar')
	} finally {
		await cleanUp(page, 'Calendar', 'name', prefix, {filter: {}})
	}
});

test('calendar: a category is created with +, filters the events, and is deleted from its menu', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const name   = prefix + ' category',
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01'),
		  listId = await component(app, {reference: 'categoryList'}, {rootId: viewId}),
		  stored = async () => {
			  const [[, {list}]] = await jmap(page, [['CalendarCategory/get', {properties: ['id', 'name', 'calendarId']}, 'g']]);
			  return list.filter(c => c.name.startsWith(prefix))
		  };

	await app.callMethod(viewId, 'initialLoad.then');

	let eventIds = [], categoryId = null;

	try {
		await page.locator('#' + await component(app, {reference: 'addCategoryButton'}, {rootId: viewId})).click();

		const dialogId = await component(app, {className: 'GO.calendar.CategoryDialog'}),
			  formId   = await component(app, {reference: 'form'}, {rootId: dialogId});

		await ready(app, dialogId);

		await page.locator(`#${dialogId} input[name="name"]`).fill(name);
		// a global category: no calendar
		await app.callMethod(formId, 'setValues', [{isGlobal: true}]);
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();

		const [category] = await until(async () => (await stored()).length && stored(), 'the category stored');
		categoryId = category.id;
		await until(async () => (await records(app, listId)).some(r => r.id === String(category.id)), 'the category in the sidebar');

		// two events in a shown calendar, one in the category: checking the category shows only that one
		const [, [, {list}]] = await jmap(page, [
				  ['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
				  ['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'myRights', 'isVisible', 'groupId']}, 'g']
			  ]),
			  calendarId = String(list.find(c => c.myRights?.mayWriteAll && c.isVisible && !c.groupId)?.id || '');

		test.skip(!calendarId, 'the administrator needs a shown calendar to write in');

		const event = (t, extra) => ({calendarId, title: t, start: '2027-02-02T10:00:00', duration: 'PT1H', timeZone: null, showWithoutTime: false, ...extra}),
			  [[, {created}]] = await jmap(page, [['CalendarEvent/set', {create: {
				  a: event(prefix + ' in category', {categoryIds: [category.id]}),
				  b: event(prefix + ' without')
			  }}, 's']]);

		// every created one is removed, also when the other was refused
		eventIds = Object.values(created || {}).map(e => e.id);
		expect(eventIds.length, 'both events created').toBe(2);

		// shortcut: the events were made over JMAP after the view loaded; another week and back loads them without
		// waiting for the push
		await openModule(app, 'calendar/week/2027-02-08');
		await openModule(app, 'calendar/week/2027-02-01');

		const shown = page.locator('.go-cal.week [data-uid]').filter({hasText: prefix});
		await expect(shown).toHaveCount(2);

		await page.locator(`[id="${listId}__${category.id}"] .go-check`).click();
		await expect(shown).toHaveCount(1);
		await expect(shown).toContainText(prefix + ' in category');

		await page.locator(`[id="${listId}__${category.id}"] .go-check`).click();
		await expect(shown).toHaveCount(2);

		await rowMenu(page, listId, category.id, 'Delete');
		await yes(page, app);
		await until(async () => !(await stored()).length, 'the category deleted')
	} finally {
		if (eventIds.length) {
			const [[, {notDestroyed}]] = await jmap(page, [['CalendarEvent/set', {destroy: eventIds}, 'd']]);
			expect(notDestroyed, 'events left behind').toBeFalsy()
		}

		// by id: a global category has no calendar, the default category query leaves it out
		if (categoryId) {
			const [[, {list}]] = await jmap(page, [['CalendarCategory/get', {ids: [categoryId], properties: ['id']}, 'g']]);

			if (list.length) {
				const [[, {notDestroyed}]] = await jmap(page, [['CalendarCategory/set', {destroy: [categoryId]}, 'c']]);
				expect(notDestroyed, 'category left behind').toBeFalsy()
			}
		}
	}
});

test('calendar: a composed view shows its calendars, Close views goes back to the user\'s own', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const name   = prefix + ' view',
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01');

	await app.callMethod(viewId, 'initialLoad.then');

	const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {c: {name: prefix + ' in view', color: '1b5e20'}}}, 'c']]),
		  calendarId = String(created.c.id);

	try {
		await page.locator('#' + await component(app, {reference: 'calendarMenuButton'}, {rootId: viewId})).click();
		await page.locator('.go-menu').getByText('Compose new view…', {exact: true}).click();

		const dialogId = await component(app, {className: 'GO.calendar.ViewDialog'}),
			  formId   = await component(app, {reference: 'form'}, {rootId: dialogId});

		await ready(app, dialogId);

		await page.locator(`#${dialogId} input[name="name"]`).fill(name);
		await app.callMethod(formId, 'setValues', [{calendarIds: [calendarId]}]);
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();

		const view = await until(async () => {
			const [[, {list}]] = await jmap(page, [['CalendarView/get', {properties: ['id', 'name', 'calendarIds']}, 'g']]);
			return list.find(v => v.name === name)
		}, 'the view stored');

		expect(view.calendarIds.map(String)).toEqual([calendarId]);

		// picking it in the sidebar shows only its calendars, its name in the bar
		const viewListId = await component(app, {reference: 'viewList'}, {rootId: viewId}),
			  barTitle   = await component(app, {reference: 'viewBarTitle'}, {rootId: viewId});

		await until(async () => (await records(app, viewListId)).some(r => String(r.id) === String(view.id)), 'the view in the sidebar');

		const before = await app.getComponent(viewId, ['shownCalendarIds']),
			  ownIds = JSON.stringify(before.shownCalendarIds?.map(String).sort()),
			  ownRoute = hash(page);
		await page.locator(`[id="${viewListId}__${view.id}"]`).click();
		await until(async () => (await app.getComponent(barTitle, ['text'])).text === name, 'the view\'s bar');
		await until(async () => JSON.stringify((await app.getComponent(viewId, ['shownCalendarIds'])).shownCalendarIds?.map(String)) === JSON.stringify([calendarId]), 'only the view\'s calendar shown');

		// the calendar list is off while a view shows
		const listId = await component(app, {reference: 'calendarList'}, {rootId: viewId});
		expect((await app.getComponent(listId, ['disabled'])).disabled).toBe(true);

		await page.locator('#' + await buttonByIcon(app, await component(app, {reference: 'viewBar'}, {rootId: viewId}), 'close')).click();
		await until(async () => {
			const {activeViewId, shownCalendarIds} = await app.getComponent(viewId, ['activeViewId', 'shownCalendarIds']);
			return !activeViewId && JSON.stringify(shownCalendarIds?.map(String).sort()) === ownIds
		}, 'back to the own calendars');
		expect(hash(page)).toBe(ownRoute);
		expect((await app.getComponent(listId, ['disabled'])).disabled).toBe(false);
		expect((await app.getComponent(barTitle, ['text'])).text).toBe('')
	} finally {
		await cleanUp(page, 'CalendarView', 'name', prefix, {filter: {}});
		await jmap(page, [['Calendar/set', {destroy: [calendarId]}, 'd']])
	}
});

test('calendar: the calendar check box menu selects all, none or only one calendar, and the choice is saved', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar'),
		  listId = await component(app, {reference: 'calendarList'}, {rootId: viewId}),
		  shown  = async () => {
			  const [, [, {list}]] = await jmap(page, [
				  ['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
				  ['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'isVisible']}, 'g']
			  ]);
			  return list
		  },
		  before = await shown();

	test.skip(before.length < 2, 'the test user needs two calendars');
	await app.callMethod(viewId, 'initialLoad.then');

	const visible = async () => (await shown()).filter(c => c.isVisible).map(c => String(c.id)).sort().join(),
		  checkMenu = async (id, text) => {
			  await page.locator(`[id="${listId}__${id}"] .go-check`).click({button: 'right'});
			  await page.locator('.go-menu').getByText(text, {exact: true}).click()
		  },
		  first = String(before[0].id),
		  all   = before.map(c => String(c.id)).sort().join();

	try {
		await checkMenu(first, 'Deselect others');
		await until(async () => await visible() === first, 'only the first calendar shown, saved');

		await checkMenu(first, 'Select all');
		await until(async () => await visible() === all, 'all calendars shown');

		await checkMenu(first, 'Select none');
		await until(async () => await visible() === '', 'no calendar shown');

		// the check box itself shows one again
		await page.locator(`[id="${listId}__${first}"] .go-check`).click();
		await until(async () => await visible() === first, 'the clicked calendar shown')
	} finally {
		// the sidebar saves the visibility 2 s after the last click (Main.saveVisibleChanges()): let it land first
		await page.waitForTimeout(3000);
		const [[, {notUpdated}]] = await jmap(page, [['Calendar/set', {update: Object.fromEntries(before.map(c => [c.id, {isVisible: c.isVisible}]))}, 'r']]);
		expect(notUpdated, 'visibility restored').toBeFalsy()
	}
});
