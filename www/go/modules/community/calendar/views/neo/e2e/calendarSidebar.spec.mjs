import {cleanUp, component, credentials, expect, jmap, login, openModule, records, test, until} from 'go-neo-e2e';
import {calendarUser, choose, invitation, menu, reloadApp, setPrefs} from './calendarHelpers.mjs';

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

		let dialogId = await component(app, {className: 'GO.community.calendar.CalendarDialog'}),
			nameId   = await component(app, {reference: 'nameField'}, {rootId: dialogId});

		await ready(app, dialogId);
		await page.locator(`#${nameId} input`).fill(name);
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();

		const [created] = await until(async () => (await stored()).length && stored(), 'the calendar stored');

		// listed in the sidebar
		await until(async () => (await records(app, listId)).some(r => r.id === String(created.id)), 'the new calendar in the sidebar');

		// its ⋮ → Edit…: the dialog shows it, a new name is saved
		await rowMenu(page, listId, created.id, 'Edit…');
		dialogId = await component(app, {className: 'GO.community.calendar.CalendarDialog'});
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

		const dialogId = await component(app, {className: 'GO.community.calendar.CategoryDialog'}),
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

		const dialogId = await component(app, {className: 'GO.community.calendar.ViewDialog'}),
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

/** A shown calendar the logged in user may write all events of, '' for none. */
async function writableCalendarId(page) {
	const [, [, {list}]] = await jmap(page, [
		['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
		['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'myRights', 'isVisible', 'groupId']}, 'g']
	]);

	return String(list.find(c => c.myRights?.mayWriteAll && c.isVisible && !c.groupId)?.id || '')
}

/** Creates events on 2 February 2027, 10:00, in a calendar; returns their ids. */
async function createEvents(page, calendarId, events) {
	const [[, {created}]] = await jmap(page, [['CalendarEvent/set', {create: Object.fromEntries(Object.entries(events).map(([key, extra]) =>
		[key, {calendarId, start: '2027-02-02T10:00:00', duration: 'PT1H', timeZone: null, showWithoutTime: false, ...extra}]))}, 's']]);

	return Object.values(created || {}).map(e => e.id)
}

test('calendar: a saved filter on the event Description filters the events (GOUI Index.ts)', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	await login(page, credentials('admin_'));

	const calendarId = await writableCalendarId(page);
	test.skip(!calendarId, 'the administrator needs a shown calendar to write in');

	const needle   = prefix + ' needle',
		  name     = prefix + ' description filter',
		  eventIds = await createEvents(page, calendarId, {
			  a: {title: prefix + ' with', description: 'about the ' + needle + ' here'},
			  b: {title: prefix + ' without', description: 'nothing'}
		  });

	try {
		expect(eventIds.length, 'both events created').toBe(2);

		const app           = await neuralLink.connectToApp('go'),
			  viewId        = await openModule(app, 'calendar/week/2027-02-01'),
			  filterPanelId = await component(app, {reference: 'filterPanel'}, {rootId: viewId}),
			  filterListId  = await component(app, {reference: 'list'}, {rootId: filterPanelId}),
			  shown         = page.locator('.go-cal.week [data-uid]').filter({hasText: prefix});

		await app.callMethod(viewId, 'initialLoad.then');
		await expect(shown).toHaveCount(2);

		// Add filter → Filter: the condition field list offers Description
		await page.locator(`#${filterPanelId} .go-menu-button`).first().click();
		await page.getByRole('menuitem', {name: /Filter$/}).click();

		const dialogId = await component(app, {className: 'GO.filter.FilterDialog'}),
			  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
			  fieldSet = await component(app, {className: 'GO.filter.FieldSet'}, {rootId: dialogId}),
			  comboId  = await component(app, {reference: 'condition-1'}, {rootId: fieldSet})
				  .then(rowId => app.callMethod(rowId, 'down', [{className: 'Neo.form.field.ComboBox'}]))
				  .then(c => c.id);

		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'Save enabled');
		await page.locator('#' + await app.callMethod(comboId, 'getInputElId')).click();
		const pickerList = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the field list');
		await page.locator(`#${pickerList} .neo-list-item`).filter({hasText: /^Description$/}).click();
		await until(async () => (await app.getComponent(comboId, ['value'])).value, 'Description picked');

		await page.locator(`#${await component(app, {goPart: 'value'}, {rootId: fieldSet})} input`).fill(needle);
		await page.locator(`#${dialogId} input`).first().fill(name);
		await page.locator('#' + saveId).click();

		const [saved] = await until(async () => {
			const [, [, {list}]] = await jmap(page, [['EntityFilter/query', {filter: {entity: 'CalendarEvent'}}, 'q'],
				['EntityFilter/get', {'#ids': {resultOf: 'q', name: 'EntityFilter/query', path: '/ids'}}, 'g']]);
			const own = list.filter(f => f.name === name);
			return own.length && own
		}, 'the saved filter');
		expect(saved.filter).toEqual({operator: 'AND', conditions: [{description: ['%' + needle + '%']}]});

		// checking it shows only the event with that description
		const row = page.locator(`#${filterListId} .neo-list-item`).filter({hasText: name});
		await row.locator('.go-check').click();
		await expect(shown).toHaveCount(1);
		await expect(shown.filter({hasText: prefix + ' without'})).toHaveCount(0);

		await row.locator('.go-check').click();
		await expect(shown).toHaveCount(2)
	} finally {
		await cleanUp(page, 'EntityFilter', 'name', prefix, {filter: {entity: 'CalendarEvent'}});
		eventIds.length && await jmap(page, [['CalendarEvent/set', {destroy: eventIds}, 'd']])
	}
});

test('calendar: the description of a calendar is a tooltip on its name, with a link that can be clicked', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	await login(page, credentials('admin_'));

	const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {c: {
			  name: prefix + ' described', color: '0E7AC4', isSubscribed: true, isVisible: true,
			  description: 'Agenda <b>not bold</b> at https://example.com/agenda'
		  }}}, 's']]),
		  calendarId = created?.c?.id;

	try {
		expect(calendarId, 'calendar created').toBeTruthy();

		// the calendars load once per page: a reload lists the new one without waiting for the push
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar'),
			  listId = await component(app, {reference: 'calendarList'}, {rootId: viewId});

		await app.callMethod(viewId, 'initialLoad.then');

		const nameEl  = page.locator(`[id="${listId}__${calendarId}"] [data-tooltip-html]`),
			  tooltip = page.locator('.go-html-tooltip');

		await nameEl.hover();
		await expect(tooltip).toBeVisible();
		// the description is text: its markup shows as typed, its address becomes a link
		await expect(tooltip).toContainText('Agenda <b>not bold</b> at');
		await expect(tooltip.locator('b')).toHaveCount(0);

		const link = tooltip.locator('a');
		await expect(link).toHaveAttribute('href', 'https://example.com/agenda');

		// the pointer moves onto the tooltip and clicks the link: it stays and opens the address in a new tab
		await link.hover();
		await expect(tooltip).toBeVisible();

		// no network: the new tab gets a local answer
		await page.context().route('https://example.com/agenda', route => route.fulfill({contentType: 'text/html', body: 'agenda'}));
		const [popup] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
		await expect(popup).toHaveURL('https://example.com/agenda');
		await popup.close();

		// a calendar without a description has no tooltip
		const other = (await records(app, listId)).find(r => r.id !== String(calendarId) && !r.description);
		other && await expect(page.locator(`[id="${listId}__${other.id}"] [data-tooltip-html]`)).toHaveCount(0)
	} finally {
		calendarId && await jmap(page, [['Calendar/set', {destroy: [calendarId]}, 'd']])
	}
});

test('calendar: the select-all box of "Other" turns every provider on and off, and the choice is saved', async ({neuralLink, page}) => {
	await login(page);

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  prefs    = async () => (await jmap(page, [['User/get', {ids: [userId], properties: ['calendarPreferences']}, 'g']]))[0][1].list[0].calendarPreferences || {},
		  before   = await prefs(),
		  app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'calendar'),
		  listId   = await component(app, {reference: 'providerList'}, {rootId: viewId}),
		  boxId    = await component(app, {reference: 'selectAllProviders'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	const types   = (await records(app, listId)).map(r => r.id),
		  checked = async () => (await app.callMethod(listId, 'getCheckedIds')).map(String).sort().join(),
		  box     = async () => app.getComponent(boxId, ['checked', 'indeterminate']),
		  allSaved = async on => {
			  const p = await prefs();
			  return types.every(type => !!p[type + 'sAreVisible'] === on)
		  };

	test.skip(types.length < 2, 'the calendar needs two providers (tasks, birthdays, holidays)');

	try {
		// one provider off: the box is half checked
		await app.callMethod(viewId, 'selectProviders', [true]);
		await page.locator(`[id="${listId}__${types[0]}"] .go-check`).click();
		await until(async () => (await box()).indeterminate === true, 'the box half checked');

		// a click on a half checked box checks all
		await page.locator('#' + boxId).click();
		await until(async () => await checked() === [...types].sort().join(), 'every provider checked');
		await until(async () => (await box()).checked === true, 'the box checked');
		await until(() => allSaved(true), 'every provider saved visible');

		await page.locator('#' + boxId).click();
		await until(async () => await checked() === '', 'no provider checked');
		await until(async () => (await box()).checked === false && (await box()).indeterminate === false, 'the box empty');
		await until(() => allSaved(false), 'every provider saved hidden')
	} finally {
		const restore = Object.fromEntries(types.map(type => [type + 'sAreVisible', !!before[type + 'sAreVisible']]));
		const [[, {notUpdated}]] = await jmap(page, [['User/set', {update: {[userId]: {calendarPreferences: restore}}}, 's']]);
		expect(notUpdated, 'preferences restored').toBeFalsy()
	}
});

test('calendar: the select-all box of the categories filters on every category, and on none again', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	await login(page, credentials('admin_'));

	const calendarId = await writableCalendarId(page);
	test.skip(!calendarId, 'the administrator needs a shown calendar to write in');

	const [[, {created: categories}]] = await jmap(page, [['CalendarCategory/set', {create: {
			  // no calendar: the user's own categories, always listed
			  a: {name: prefix + ' cat a', color: 'C62828'},
			  b: {name: prefix + ' cat b', color: '2E7D32'}
		  }}, 'c']]),
		  categoryIds = Object.values(categories || {}).map(c => c.id);
	let eventIds = [];

	try {
		expect(categoryIds.length, 'both categories created').toBe(2);
		eventIds = await createEvents(page, calendarId, {
			a: {title: prefix + ' in a', categoryIds: [categories.a.id]},
			b: {title: prefix + ' in b', categoryIds: [categories.b.id]},
			c: {title: prefix + ' in none'}
		});

		// the categories load once per page: a reload lists the new ones without waiting for the push
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
		expect(eventIds.length, 'the three events created').toBe(3);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/2027-02-01'),
			  listId = await component(app, {reference: 'categoryList'}, {rootId: viewId}),
			  boxId  = await component(app, {reference: 'selectAllCategories'}, {rootId: viewId}),
			  box    = async () => app.getComponent(boxId, ['checked', 'indeterminate']),
			  shown  = page.locator('.go-cal.week [data-uid]').filter({hasText: prefix});

		await app.callMethod(viewId, 'initialLoad.then');
		await expect(shown).toHaveCount(3);

		// one category checked: the box is half checked
		await page.locator(`[id="${listId}__${categoryIds[0]}"] .go-check`).click();
		await until(async () => (await box()).indeterminate === true, 'the box half checked');
		await expect(shown).toHaveCount(1);

		// select all: every listed category, so the events in one of ours, not the one without a category
		await page.locator('#' + boxId).click();
		await until(async () => (await box()).checked === true, 'the box checked');
		const all = (await records(app, listId)).map(r => r.id).sort().join();
		await until(async () => (await app.callMethod(listId, 'getCheckedIds')).map(String).sort().join() === all, 'every category checked');
		await expect(shown).toHaveCount(2);
		await expect(shown.filter({hasText: prefix + ' in none'})).toHaveCount(0);

		// and none again: no category filter
		await page.locator('#' + boxId).click();
		await until(async () => (await app.callMethod(listId, 'getCheckedIds')).length === 0, 'no category checked');
		await expect(shown).toHaveCount(3)
	} finally {
		eventIds.length && await jmap(page, [['CalendarEvent/set', {destroy: eventIds}, 'd']]);
		categoryIds.length && await jmap(page, [['CalendarCategory/set', {destroy: categoryIds}, 'c']])
	}
});

test('calendar: the side date picker shows a day or a picked range, marks the shown week; Timeline and the phone\'s view menu', async ({neuralLink, page}) => {
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'calendar/week/2027-02-03'),
		  pickerId = await component(app, {reference: 'picker'}, {rootId: viewId}),
		  views    = await component(app, {reference: 'viewButtons'}, {rootId: viewId}),
		  day      = date => page.locator(`#${pickerId} td[data-date="${date}"]`),
		  at       = route => until(async () => hash(page) === route, '#' + route);

	await app.callMethod(viewId, 'initialLoad.then');

	// row 27: the shown week is marked, no week numbers in the side picker
	await expect(page.locator(`#${pickerId} td.selected`)).toHaveCount(7);
	await expect(day('2027-02-03')).toHaveClass(/selected/);
	await expect(page.locator(`#${pickerId} .go-datepicker-weeknb`)).toHaveCount(0);

	// row 25: a day is shown in the current span
	await day('2027-02-10').click();
	await at('calendar/week/2027-02-10');

	// row 26: dragging over three days shows those days
	await day('2027-02-15').hover();
	await page.mouse.down();
	await day('2027-02-17').hover();
	await page.mouse.up();
	await at('calendar/days-3/2027-02-15');

	// row 19: the Timeline button
	await page.locator('#' + views).getByRole('button', {name: /\sTimeline$/}).click();
	await at('calendar/timeline-1/2027-02-15');

	// row 20: a narrow window has one view menu button instead of the buttons
	const size = page.viewportSize();
	await page.setViewportSize({width: 600, height: size.height});

	try {
		await expect(page.locator('#' + views)).toBeHidden();
		await page.locator(`#${viewId} .go-cal-toolbar .go-cal-for-phone`).click();
		await menu(page, 'Month');
		await at('calendar/month/2027-02-15')
	} finally {
		await page.setViewportSize(size)
	}
});

test('calendar: the select-all box of the calendars and the Home button (only the default calendar) save the visibility', async ({neuralLink, page}) => {
	await login(page);

	const user   = await calendarUser(page),
		  [, [, {list: before}]] = await jmap(page, [
			  ['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
			  ['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'isVisible']}, 'g']
		  ]),
		  defaultId = String(user.prefs.defaultCalendarId || '');

	test.skip(before.length < 2 || !before.some(c => String(c.id) === defaultId), 'the test user needs two calendars, one of them the default');

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar'),
		  listId = await component(app, {reference: 'calendarList'}, {rootId: viewId}),
		  boxId  = await component(app, {reference: 'selectAllCalendars'}, {rootId: viewId}),
		  box    = async () => app.getComponent(boxId, ['checked', 'indeterminate']),
		  visible = async () => {
			  const [, [, {list}]] = await jmap(page, [
				  ['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
				  ['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'isVisible']}, 'g']
			  ]);
			  return list.filter(c => c.isVisible).map(c => String(c.id)).sort().join()
		  },
		  all = before.map(c => String(c.id)).sort().join();

	await app.callMethod(viewId, 'initialLoad.then');

	try {
		// row 41: Home shows only the default calendar; the box is half checked
		await page.locator('#' + await buttonByIcon(app, viewId, 'home')).click();
		await until(async () => (await app.callMethod(listId, 'getCheckedIds')).map(String).join() === defaultId, 'only the default checked');
		await until(async () => (await box()).indeterminate === true, 'the box half checked');
		await until(async () => await visible() === defaultId, 'only the default saved visible');

		// row 40: the box checks all, then none
		await page.locator('#' + boxId).click();
		await until(async () => (await box()).checked === true, 'the box checked');
		await until(async () => await visible() === all, 'all saved visible');
		await page.locator('#' + boxId).click();
		await until(async () => (await app.callMethod(listId, 'getCheckedIds')).length === 0, 'none checked');
		await until(async () => await visible() === '', 'none saved visible')
	} finally {
		await page.waitForTimeout(3000);
		await jmap(page, [['Calendar/set', {update: Object.fromEntries(before.map(c => [c.id, {isVisible: c.isVisible}]))}, 'r']])
	}
});

test('calendar: a calendar\'s ⋮ exports and unsubscribes; the personal one has no Unsubscribe', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const user = await calendarUser(page),
		  [[, {created}]] = await jmap(page, [['Calendar/set', {create: {
			  c: {name: prefix + ' export', color: '0E7AC4', isSubscribed: true, isVisible: false}
		  }}, 's']]),
		  id = String(created?.c?.id || '');

	try {
		expect(id, 'calendar created').toBeTruthy();
		await reloadApp(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar'),
			  listId = await component(app, {reference: 'calendarList'}, {rootId: viewId});

		await app.callMethod(viewId, 'initialLoad.then');
		await until(async () => (await records(app, listId)).some(r => r.id === id), 'the calendar listed');

		// row 51: Export downloads its ICS
		const [download] = await Promise.all([
			page.context().waitForEvent('request', r => decodeURIComponent(r.url()).includes('community/calendar/calendar/')),
			rowMenu(page, listId, id, 'Export')
		]);
		expect(decodeURIComponent(download.url())).toContain('community/calendar/calendar/' + id);
		page.context().pages().filter(p => p !== page).forEach(p => p.close().catch(() => {}));

		// row 50: the personal calendar has no Unsubscribe; this one has, and leaves the list
		const personal = String(user.prefs.personalCalendarId || '');
		if (personal && (await records(app, listId)).some(r => r.id === personal)) {
			await page.locator(`[id="${listId}__${personal}"]`).hover();
			await page.locator(`[id="${listId}__${personal}"] .go-row-menu`).click();
			await expect(page.locator('.go-menu').getByText('Unsubscribe', {exact: true})).toHaveCount(0);
			await page.keyboard.press('Escape')
		}

		await rowMenu(page, listId, id, 'Unsubscribe');
		await until(async () => (await jmap(page, [['Calendar/get', {ids: [id], properties: ['isSubscribed']}, 'g']]))[0][1].list[0].isSubscribed === false, 'unsubscribed');
		await until(async () => !(await records(app, listId)).some(r => r.id === id), 'gone from the list')
	} finally {
		id && await jmap(page, [['Calendar/set', {destroy: [id]}, 'd']])
	}
});

test('calendar: a provider box of "Other" saves its choice; the category list collapses and stays collapsed', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page);

	const user    = await calendarUser(page),
		  restore = await setPrefs(page, {birthdaysAreVisible: false, holidaysAreVisible: false, tasksAreVisible: false});

	try {
		await reloadApp(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar'),
			  listId = await component(app, {reference: 'providerList'}, {rootId: viewId}),
			  prefs  = async () => (await calendarUser(page)).prefs;

		await app.callMethod(viewId, 'initialLoad.then');

		// row 54: the providers with their colour; a check saves <type>sAreVisible
		const rows = await records(app, listId);
		expect(rows.map(r => r.name)).toEqual(expect.arrayContaining(['Holidays']));
		expect(rows.every(r => /^[0-9a-f]{6}$/i.test(r.color)), 'a colour per provider').toBe(true);

		for (const row of rows) {
			await page.locator(`[id="${listId}__${row.id}"] .go-check`).click();
			await until(async () => (await prefs())[row.id + 'sAreVisible'] === true, row.name + ' saved visible')
		}

		await page.locator(`[id="${listId}__holiday"] .go-check`).click();
		await until(async () => (await prefs()).holidaysAreVisible === false, 'holidays saved hidden');

		// row 61: the category list collapses; the state outlives a reload
		const collapseId = await component(app, {reference: 'categoriesCollapseButton'}, {rootId: viewId}),
			  categories = await component(app, {reference: 'categoryList'}, {rootId: viewId}),
			  wasHidden  = (await app.getComponent(categories, ['hidden'])).hidden;

		await page.locator('#' + collapseId).click();
		await until(async () => (await app.getComponent(categories, ['hidden'])).hidden === !wasHidden, 'the list toggled');
		// the state reaches the server 2 s later
		await page.waitForTimeout(3000);
		await reloadApp(page);

		const app2    = await neuralLink.connectToApp('go'),
			  view2   = await openModule(app2, 'calendar'),
			  list2   = await component(app2, {reference: 'categoryList'}, {rootId: view2});
		await until(async () => (await app2.getComponent(list2, ['hidden'])).hidden === !wasHidden, 'the toggled state after a reload');
		await page.locator('#' + await component(app2, {reference: 'categoriesCollapseButton'}, {rootId: view2})).click();
		await until(async () => (await app2.getComponent(list2, ['hidden'])).hidden === wasHidden, 'back');
		await page.waitForTimeout(3000)
	} finally {
		await restore();
		void user
	}
});

test('calendar: ⋮ Show declined events hides and shows a declined invitation and saves the choice', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page);

	const user    = await calendarUser(page),
		  restore = await setPrefs(page, {showDeclined: true}),
		  title   = prefix + ' declined',
		  id      = await invitation(page, user, {title, start: '2027-02-02T09:00:00'});

	try {
		await jmap(page, [['CalendarEvent/set', {update: {[id]: {[`participants/${user.id}/participationStatus`]: 'declined'}}}, 'u']]);
		await reloadApp(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/2027-02-01'),
			  shown  = page.locator('.go-cal.week [data-uid]', {hasText: title}),
			  toggle = async () => {
				  await page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: viewId})).click();
				  await menu(page, 'Show declined events')
			  };

		await app.callMethod(viewId, 'initialLoad.then');
		await expect(shown).toHaveCount(1);

		// row 31: off hides it, on shows it again; the preference is saved
		await toggle();
		await expect(shown).toHaveCount(0);
		await until(async () => (await calendarUser(page)).prefs.showDeclined === false, 'saved off');

		await toggle();
		await expect(shown).toHaveCount(1);
		await until(async () => (await calendarUser(page)).prefs.showDeclined === true, 'saved on')
	} finally {
		await jmap(page, [['CalendarEvent/set', {destroy: [id]}, 'd']]);
		await restore()
	}
});

test('calendar: the sidebar closes and stays closed after a reload; a narrow window shows it as an overlay', async ({neuralLink, page}) => {
	await login(page);

	const size = page.viewportSize();
	await page.setViewportSize({width: 1600, height: size.height});

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar'),
			  westHidden = async a => (await a.getComponent(viewId, ['westHidden'])).westHidden;

		await app.callMethod(viewId, 'initialLoad.then');

		// row 28: Close sidebar
		await page.locator(`#${viewId} .go-hide-west`).first().click();
		const pickerId = await component(app, {reference: 'picker'}, {rootId: viewId});
		await expect(page.locator('#' + pickerId)).toBeHidden();
		await page.waitForTimeout(3000);
		await reloadApp(page);

		const app2  = await neuralLink.connectToApp('go'),
			  view2 = await openModule(app2, 'calendar'),
			  pick2 = await component(app2, {reference: 'picker'}, {rootId: view2});
		await expect(page.locator('#' + pick2)).toBeHidden();

		// the toolbar's sidebar button opens it again
		await page.locator(`#${view2} .go-cal-toolbar .go-show-west`).first().click();
		await expect(page.locator('#' + pick2)).toBeVisible();

		// row 226: narrow, the sidebar is an overlay that the menu button opens and its close button closes
		await page.setViewportSize({width: 700, height: size.height});
		await page.locator(`#${view2} .go-hide-west`).first().click();
		await expect(page.locator('#' + pick2)).toBeHidden();
		await page.locator(`#${view2} .go-cal-toolbar .go-show-west`).first().click();
		await expect(page.locator('#' + pick2)).toBeVisible();
		void westHidden
	} finally {
		// the sidebar state is saved: leave it open for the next tests
		await page.setViewportSize(size);
		await reloadApp(page);
		const app3  = await neuralLink.connectToApp('go'),
			  view3 = await openModule(app3, 'calendar'),
			  show  = page.locator(`#${view3} .go-cal-toolbar .go-show-west`).first();
		if (await show.isVisible()) {
			await show.click();
			await page.waitForTimeout(3000)
		}
	}
});
