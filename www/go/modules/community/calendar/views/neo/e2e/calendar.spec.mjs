import {component, credentials, drawn, expect, jmap, login, openModule, openSystemSettings, test, until} from 'go-neo-e2e';

const title = `e2e event ${Date.now()}`;

/**
 * The calendars of the test user: id, name, permission level, rights (data.mjs: subscribed, no DAV account).
 */
async function calendars(page) {
	const [, [, {list}]] = await jmap(page, [
		['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
		['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'name', 'myRights', 'groupId', 'isVisible']}, 'g']
	]);

	return list
}

test('calendar: the event dialog picks from the calendars the user may add to, an existing event shows its own', async ({neuralLink, page}) => {
	await login(page);

	const list     = await calendars(page),
		  writable = list.filter(c => c.myRights?.mayWriteOwn).map(c => String(c.id)).sort();

	test.skip(!writable.length, 'the test user needs a calendar to add events to');

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar');

	await app.callMethod(viewId, 'initialLoad.then');

	// a new event: the options are the writable calendars, the value one of them
	await app.callMethod(viewId, 'onNew');

	let dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
		comboId  = await component(app, {className: 'GO.community.calendar.form.WritableCalendarCombo'}, {rootId: dialogId});

	await until(async () => {
		const {'store.items': items, value} = await app.getComponent(comboId, ['store.items', 'value']);
		return items?.map(i => i.id).sort().join() === writable.join() && writable.includes(value?.id)
	}, 'the writable calendars in the new event\'s picker');

	await app.callMethod(dialogId, 'close');

	// an existing event in a shown calendar where the user may move events (the detail's picker): its calendar by name
	const calendarId = String(list.find(c => c.myRights?.mayWriteAll && c.isVisible)?.id || '');

	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const [[, {created}]] = await jmap(page, [['CalendarEvent/set', {create: {e: {
			  calendarId, title, start: '2026-12-08T10:00:00', duration: 'PT1H', timeZone: 'Europe/Amsterdam', showWithoutTime: false
		  }}}, 's']]),
		  eventId = created.e.id;

	try {
		await app.callMethod(viewId, 'openEventById', [eventId]);

		dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'});
		comboId  = await component(app, {className: 'GO.community.calendar.form.WritableCalendarCombo'}, {rootId: dialogId});

		const name = list.find(c => String(c.id) === calendarId).name;

		await until(async () => {
			const {value} = await app.getComponent(comboId, ['value']);
			return value?.id === calendarId && value?.name === name
		}, 'the event\'s calendar by name');

		await app.callMethod(dialogId, 'close');

		// the list view's detail: the same picker, with the event's calendar
		await openModule(app, 'calendar/list/2026-12-08');
		await page.getByText(title, {exact: true}).first().click();

		const detailId = await component(app, {reference: 'listDetail'}, {rootId: viewId}),
			  fieldId  = await component(app, {className: 'GO.community.calendar.form.WritableCalendarCombo'}, {rootId: detailId});

		await until(async () => {
			const {hidden, value, 'store.items': items} = await app.getComponent(fieldId, ['hidden', 'value', 'store.items']);
			return !hidden && value?.id === calendarId && writable.every(id => items?.some(i => i.id === id))
		}, 'the event\'s calendar in the list view\'s detail');

		// the schedule list keeps the item menu of the other views on the right button
		await page.locator('.go-cal-schedule .go-list-tile', {hasText: title}).first().click({button: 'right'});
		await expect(page.getByText('Download ICS')).toBeVisible();
		await page.keyboard.press('Escape')
	} finally {
		await destroy(page, {CalendarEvent: [eventId]})
	}
});

test('calendar: the category dialog picks a calendar through CalendarCombo, managed calendars only', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar');

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(viewId, 'openCategoryDialog');

	const dialogId = await component(app, {className: 'GO.community.calendar.CategoryDialog'}),
		  comboId  = await component(app, {className: 'GO.community.calendar.form.CalendarCombo'}, {rootId: dialogId}),
		  {jmapFilter, value} = await app.getComponent(comboId, ['jmapFilter', 'value']);

	expect(jmapFilter).toEqual({isSubscribed: true, davaccountId: null, permissionLevel: 50});
	expect(value).toBeFalsy();

	await app.callMethod(dialogId, 'close')
});

/**
 * Destroys what a test made and checks that the server did.
 * @param {Object} page
 * @param {Object} ids {Entity: [id]}
 */
async function destroy(page, ids) {
	const responses = await jmap(page, Object.entries(ids).filter(([, list]) => list.length)
		.map(([entity, list], i) => [entity + '/set', {destroy: list}, 'd' + i]));

	responses.forEach(([, {notDestroyed}]) => expect(notDestroyed, 'left behind').toBeFalsy())
}

// NEO_SCREENSHOTS=<folder> saves the calendar dialog with the public URL in the light and the dark theme.
test('calendar: the publish switch of a calendar publishes it and shows the URL', async ({neuralLink, page}) => {
	// an administrator: creating a calendar needs the module's mayChangeCalendars
	await login(page, credentials('admin_'));

	// an own calendar: publishing one of the user's real calendars would make its events public
	const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {c: {name: title + ' calendar', color: '356772'}}}, 'c']]),
		  calendarId = created?.c?.id;

	expect(calendarId).toBeTruthy();

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');
		await app.callMethod(viewId, 'openCalendarDialog', [{id: calendarId}]);

		const dialogId  = await component(app, {className: 'GO.community.calendar.CalendarDialog'}),
			  fieldId   = await component(app, {className: 'GO.community.calendar.field.PublishField'}, {rootId: dialogId}),
			  switchId  = await component(app, {reference: 'publishSwitch'}, {rootId: fieldId}),
			  urlId     = await component(app, {reference: 'publishUrl'}, {rootId: fieldId});

		await until(async () => (await app.getComponent(fieldId, ['hidden'])).hidden === false, 'the publish switch of a saved calendar');
		expect((await app.getComponent(urlId, ['hidden'])).hidden).toBe(true);

		await page.locator('#' + switchId).getByText('Publish calendar as ICS file', {exact: true}).click();

		const key = await until(async () => {
			const [[, {list: [cal]}]] = await jmap(page, [['Calendar/get', {ids: [calendarId], properties: ['publishKey']}, 'g']]);
			return cal?.publishKey
		}, 'the server to publish the calendar');

		await until(async () => {
			const {hidden, text} = await app.getComponent(urlId, ['hidden', 'text']);
			return !hidden && text.endsWith('/community/calendar/ics/' + key) && (await app.getComponent(switchId, ['checked'])).checked
		}, 'the public URL after publishing');

		const copyId = await component(app, {reference: 'publishCopy'}, {rootId: fieldId});

		expect((await app.getComponent(copyId, ['hidden'])).hidden).toBe(false);

		if (process.env.NEO_SCREENSHOTS) {
			await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/calendar-publish-light.png`});
			await page.evaluate(() => document.body.classList.add('dark'));
			await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/calendar-publish-dark.png`});
			await page.evaluate(() => document.body.classList.remove('dark'))
		}

		await page.locator('#' + switchId).getByText('Publish calendar as ICS file', {exact: true}).click();
		await until(async () => (await app.getComponent(urlId, ['hidden'])).hidden === true, 'no URL after unpublishing');

		await app.callMethod(dialogId, 'close')
	} finally {
		await destroy(page, {Calendar: [calendarId]})
	}
});

// GOUI ResourceWindow: the admins of a saved resource may publish it (PublishField, as the calendar dialog)
test('calendar: an administrator sees the publish switch of a resource', async ({neuralLink, page}) => {
	const admin = credentials('admin_');

	await login(page, admin);

	// the group's default owner: the administrator (ResourceGroup/set fails without one)
	const [[, {ids: [ownerId]}]] = await jmap(page, [['User/query', {filter: {username: admin.username}}, 'u']]),
		  [[, {created: groups}]] = await jmap(page, [['ResourceGroup/set', {create: {g: {name: title + ' group', defaultOwnerId: ownerId}}}, 'g']]),
		  groupId = groups?.g?.id;

	expect(groupId).toBeTruthy();

	let resourceId = null;

	try {
		const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {r: {name: title + ' resource', groupId, color: '69554f'}}}, 'r']]);

		resourceId = created?.r?.id;
		expect(resourceId).toBeTruthy();

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');
		await app.callMethod(viewId, 'openCalendarDialog', [{id: resourceId, groupId}]);

		const dialogId = await component(app, {className: 'GO.community.calendar.ResourceDialog'}),
			  fieldId  = await component(app, {className: 'GO.community.calendar.field.PublishField'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(fieldId, ['hidden'])).hidden === false, 'the publish switch of a saved resource');

		await app.callMethod(dialogId, 'close')
	} finally {
		await destroy(page, {Calendar: resourceId ? [resourceId] : [], ResourceGroup: [groupId]})
	}
});

// GOUI SystemSettings.ts / Main.ts: the "Enable birthday calendar" system setting removes the Birthdays calendar
test('calendar: the birthday calendar system setting hides the Birthdays calendar', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page, credentials('admin_'));

	const [, [, {list: [mod]}]] = await jmap(page, [
			  ['Module/query', {filter: {package: 'community', name: 'calendar'}}, 'q'],
			  ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'settings']}, 'g']
		  ]),
		  setBirthdays = async on => {
			  const [[, {updated}]] = await jmap(page, [['Module/set', {update: {[mod.id]: {settings: {enableBirthdayCalendar: on}}}}, 's']]);
			  expect(Object.keys(updated || {})).toContain(String(mod.id))
		  };

	try {
		await setBirthdays(false);

		// the module settings load with the calendar data, once per login: a new page
		await page.reload();

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');

		const listId = await component(app, {reference: 'providerList'}, {rootId: viewId});

		await until(async () => await app.callMethod(listId, 'store.getCount') > 0, 'the provider rows');
		expect(await app.callMethod(listId, 'store.has', ['birthday'])).toBe(false);

		const settingsId = await openSystemSettings(app, 'community-calendar');

		await component(app, {className: 'GO.community.calendar.view.SystemSettingsPanel'}, {rootId: settingsId});
	} finally {
		await setBirthdays(mod.settings?.enableBirthdayCalendar ?? true)
	}
});

// GOUI Main.ts applyCalendars(): the sidebar lists the global and personal categories, not only those of calendars
test('calendar: the sidebar lists a global category', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar');

	await app.callMethod(viewId, 'initialLoad.then');

	const [[, {created}]] = await jmap(page, [['CalendarCategory/set', {create: {c: {name: title + ' category', color: '356772', calendarId: null, ownerId: null}}}, 'c']]),
		  categoryId = String(created?.c?.id || '');

	expect(categoryId).toBeTruthy();

	try {
		const listId = await component(app, {reference: 'categoryList'}, {rootId: viewId});

		await until(async () => app.callMethod(listId, 'store.has', [categoryId]),
			'the global category in the sidebar (pushed change)');
	} finally {
		await destroy(page, {CalendarCategory: [categoryId]})
	}
});

// GOUI CalendarList.updateSelectedCalendarId(): new events never go into a hidden calendar
test('calendar: hiding the selected calendar moves the target of new events to a shown one', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {c: {name: title + ' calendar', color: '2E7D32', isSubscribed: true, isVisible: true}}}, 'c']]),
		  calendarId = String(created?.c?.id || '');

	expect(calendarId).toBeTruthy();

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');

		const listId = await component(app, {reference: 'calendarList'}, {rootId: viewId}),
			  checked  = async () => (await app.callMethod(listId, 'getCheckedIds') || []).includes(calendarId),
			  selected = async () => (await app.getComponent(listId, ['activeId'])).activeId === calendarId;

		await until(checked, 'the new calendar, shown');

		await app.callMethod(viewId, 'selectCalendar', [calendarId]);
		await until(selected, 'the new calendar selected');

		await app.callMethod(viewId, 'setCalendarVisible', [calendarId, false]);
		await until(async () => !(await selected()), 'the hidden calendar no longer selected');
	} finally {
		await destroy(page, {Calendar: [calendarId]})
	}
});

// GOUI EventWindow.ts: a new event in a resource calendar books the resource (participant "Calendar:<id>")
test('calendar: a new event in a resource calendar books the resource', async ({neuralLink, page}) => {
	const admin = credentials('admin_');

	await login(page, admin);

	const [[, {ids: [ownerId]}]] = await jmap(page, [['User/query', {filter: {username: admin.username}}, 'u']]),
		  [[, {created: groups}]] = await jmap(page, [['ResourceGroup/set', {create: {g: {name: title + ' group', defaultOwnerId: ownerId}}}, 'g']]),
		  groupId = groups?.g?.id;

	let resourceId = null;

	try {
		const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {r: {name: title + ' room', groupId, color: '69554f', isSubscribed: true}}}, 'r']]);

		resourceId = String(created?.r?.id || '');
		expect(resourceId).toBeTruthy();

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');
		await until(async () => app.callMethod(await component(app, {reference: 'calendarList'}, {rootId: viewId}), 'store.has', [resourceId]),
			'the resource among the subscribed calendars');

		await app.callMethod(viewId, 'onNew');

		const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
			  comboId  = await component(app, {className: 'GO.community.calendar.form.WritableCalendarCombo'}, {rootId: dialogId}),
			  fieldId  = await component(app, {reference: 'participantField'}, {rootId: dialogId});

		await app.callMethod(comboId, 'set', [{value: resourceId}]);

		await until(async () => Object.keys((await app.getComponent(fieldId, ['participants'])).participants || {})
			.includes('Calendar:' + resourceId), 'the resource as participant');

		await app.callMethod(dialogId, 'close')
	} finally {
		await destroy(page, {Calendar: resourceId ? [resourceId] : [], ResourceGroup: [groupId]})
	}
});

// GOUI CategoryWindow.ts: "Global category" disables the calendar and saves no calendar
test('calendar: a global category disables the calendar field', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar');

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(viewId, 'openCategoryDialog');

	const dialogId = await component(app, {className: 'GO.community.calendar.CategoryDialog'}),
		  comboId  = await component(app, {className: 'GO.community.calendar.form.CalendarCombo'}, {rootId: dialogId}),
		  checkId  = await component(app, {reference: 'globalField'}, {rootId: dialogId});

	await app.setProperties(checkId, {checked: true});
	await until(async () => (await app.getComponent(comboId, ['disabled'])).disabled === true, 'the calendar disabled');

	await app.setProperties(checkId, {checked: false});
	await until(async () => (await app.getComponent(comboId, ['disabled'])).disabled === false, 'the calendar enabled again');

	await app.callMethod(dialogId, 'close')
});

// GOUI ResourceWindow.ts: the group select has every resource group, also for a resource that is not subscribed
test('calendar: the dialog of a resource that is not subscribed shows its group', async ({neuralLink, page}) => {
	const admin = credentials('admin_');

	await login(page, admin);

	const [[, {ids: [ownerId]}]] = await jmap(page, [['User/query', {filter: {username: admin.username}}, 'u']]),
		  [[, {created: groups}]] = await jmap(page, [['ResourceGroup/set', {create: {g: {name: title + ' group', defaultOwnerId: ownerId}}}, 'g']]),
		  groupId = groups.g.id;

	let resourceId = null;

	try {
		const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {r: {name: title + ' room', groupId, color: '69554f'}}}, 'r']]);

		resourceId = created.r.id;
		await jmap(page, [['Calendar/set', {update: {[resourceId]: {isSubscribed: false}}}, 'u']]);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');
		// the Subscribe dialog's Edit
		await app.callMethod(viewId, 'openCalendarDialog', [{id: resourceId, groupId}]);

		const dialogId = await component(app, {className: 'GO.community.calendar.ResourceDialog'}),
			  comboId  = await component(app, {className: 'GO.form.LocalCombo'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(comboId, ['value'])).value?.id === String(groupId), 'the resource\'s group');

		await app.callMethod(dialogId, 'close')
	} finally {
		await destroy(page, {Calendar: resourceId ? [resourceId] : [], ResourceGroup: [groupId]})
	}
});

// GOUI SplitView.ts: a mousedown in a row makes its calendar the target before the drag starts
test('calendar: the first drag in a split view row draws the event in that row\'s calendar', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {c: {name: title + ' split', color: '1b5e20', isVisible: true}}}, 'c']]),
		  calendarId = String(created.c.id);

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/split-5/2026-12-07');

		await app.callMethod(viewId, 'initialLoad.then');

		const cell = page.locator(`[data-calid="${calendarId}"] [data-date]`).nth(2);

		await cell.waitFor();

		const box = await cell.boundingBox();

		await page.mouse.move(box.x + 20, box.y + 30);
		await page.mouse.down();
		await page.mouse.move(box.x + 40, box.y + 32);
		await page.mouse.up();

		const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
			  comboId  = await component(app, {className: 'GO.community.calendar.form.WritableCalendarCombo'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(comboId, ['value'])).value?.id === calendarId, 'the row\'s calendar');

		await app.callMethod(dialogId, 'close')
	} finally {
		await destroy(page, {Calendar: [calendarId]})
	}
});

// Timeline: a row per shown calendar or resource over the hours; a drag over the hours of a row draws the new event there
test('calendar: the timeline shows a resource row with its event and creates an event in that row', async ({neuralLink, page}) => {
	const admin = credentials('admin_');

	await login(page, admin);

	const [[, {ids: [ownerId]}]] = await jmap(page, [['User/query', {filter: {username: admin.username}}, 'u']]),
		  [[, {created: groups}]] = await jmap(page, [['ResourceGroup/set', {create: {g: {name: title + ' group', defaultOwnerId: ownerId}}}, 'g']]),
		  groupId = groups?.g?.id;

	let resourceId = null;

	try {
		const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {r: {name: title + ' room', groupId, color: '69554f', isSubscribed: true, isVisible: true}}}, 'r']]);

		resourceId = String(created?.r?.id || '');
		expect(resourceId).toBeTruthy();

		await jmap(page, [['CalendarEvent/set', {create: {
			e: {calendarId: resourceId, title: title + ' booked', start: '2026-12-07T10:00:00', duration: 'PT2H', timeZone: null, showWithoutTime: false}
		}}, 'e']]);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/timeline-1/2026-12-07');

		await app.callMethod(viewId, 'initialLoad.then');

		// rendering: the resource's row holds its event over 10:00 - 12:00
		const row    = page.locator(`.go-cal.timeline ol[data-calid="${resourceId}"]`),
			  booked = row.locator('[data-uid]', {hasText: title + ' booked'});

		await booked.waitFor();

		await page.waitForTimeout(300);

		// one read: the view scrolls to the morning once, which must not shift the boxes between reads
		const [ten, twelve, box] = await row.evaluate((ol, uid) => [
			ol.querySelector('[data-date="2026-12-07T10:00:00"]'),
			ol.querySelector('[data-date="2026-12-07T12:00:00"]'),
			[...ol.querySelectorAll('[data-uid]')].find(n => n.textContent.includes(uid))
		].map(n => n.getBoundingClientRect().toJSON()), title + ' booked');

		expect(Math.abs(box.x - ten.x)).toBeLessThan(4);
		expect(Math.abs(box.x + box.width - twelve.x)).toBeLessThan(6);

		// creating: a drag over 14:00 - 15:00 of the resource's row
		const cell = row.locator('[data-date="2026-12-07T14:00:00"]');
		await cell.scrollIntoViewIfNeeded();

		const from = await cell.boundingBox(),
			  y    = from.y + from.height - 6;

		await page.mouse.move(from.x + 10, y);
		await page.mouse.down();
		await page.mouse.move(from.x + from.width * 1.3, y);
		await page.mouse.move(from.x + from.width * 1.5, y);
		await page.mouse.up();

		const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
			  comboId  = await component(app, {className: 'GO.community.calendar.form.WritableCalendarCombo'}, {rootId: dialogId}),
			  startId  = await component(app, {reference: 'startField'}, {rootId: dialogId}),
			  endId    = await component(app, {reference: 'endField'}, {rootId: dialogId}),
			  fieldId  = await component(app, {reference: 'participantField'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(comboId, ['value'])).value?.id === resourceId, 'the row\'s resource as calendar');
		await until(async () => Object.keys((await app.getComponent(fieldId, ['participants'])).participants || {})
			.includes('Calendar:' + resourceId), 'the resource as participant');

		expect(String((await app.getComponent(startId, ['value'])).value)).toContain('14:00');
		expect(String((await app.getComponent(endId, ['value'])).value)).toContain('16:00');

		await app.callMethod(dialogId, 'close')
	} finally {
		if (resourceId) {
			const [[, {ids}]] = await jmap(page, [['CalendarEvent/query', {filter: {inCalendars: [resourceId]}}, 'q']]);
			await destroy(page, {CalendarEvent: ids || [], Calendar: [resourceId], ResourceGroup: [groupId]})
		} else {
			await destroy(page, {ResourceGroup: [groupId]})
		}
	}
});

// Mouse drag in the week view: the items are neo-draggable for touch (calendarPhone.spec.mjs), whose sensor takes the
// pointer after 5px; moving and resizing with the mouse keep working
test('calendar: the mouse moves and resizes an item in the week view', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const calendarId = String((await calendars(page)).find(c => c.myRights?.mayWriteAll && c.isVisible && !c.groupId)?.id || '');

	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const [[, {created}]] = await jmap(page, [['CalendarEvent/set', {create: {
			  e: {calendarId, title: title + ' mouse', start: '2026-12-16T10:00:00', duration: 'PT1H', timeZone: null, showWithoutTime: false}
		  }}, 's']]),
		  id     = created.e.id,
		  stored = async () => (await jmap(page, [['CalendarEvent/get', {ids: [id], properties: ['start', 'duration']}, 'g']]))[0][1].list[0];

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/2026-12-14');

		await app.callMethod(viewId, 'initialLoad.then');

		const item = page.locator('.go-cal.week [data-uid]', {hasText: title + ' mouse'});
		await item.scrollIntoViewIfNeeded();
		// the view redraws its items once the events are in: a drag on a replaced node is lost
		await drawn(page, page.locator('.go-cal.week'), 'the week view drawn');

		const hour = (await page.locator('.go-cal.week dl dd').first().boundingBox()).height / 24,
			  day  = (await page.locator('.go-cal.week dl dd').first().boundingBox()).width,
			  drag = async (x, y, dx, dy) => {
				  await page.mouse.move(x, y);
				  await page.mouse.down();
				  for (let step = 1; step <= 10; step++) {
					  await page.mouse.move(x + dx * step / 10, y + dy * step / 10);
					  await page.waitForTimeout(30)
				  }
				  await page.mouse.up()
			  };

		// move: a day and an hour later
		let box = await item.boundingBox();
		await drag(box.x + box.width / 2, box.y + box.height / 2, day, hour);
		await until(async () => (await stored()).start === '2026-12-17T11:00:00', 'moved to Thursday 11:00');

		// resize by the lower edge: an hour longer, once the item is drawn on Thursday
		const moved = box.x;
		await until(async () => (box = await item.boundingBox()).x !== moved, 'drawn on Thursday');
		await drag(box.x + box.width / 2, box.y + box.height - 2, 0, hour);
		await until(async () => (await stored()).duration === 'PT2H', 'resized to two hours')
	} finally {
		await destroy(page, {CalendarEvent: [id]})
	}
});

// GOUI EventWindow.ts: a changed occurrence shows its own values, not the series' (reminders here)
test('calendar: a changed occurrence opens with its own reminder', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const calendarId = String((await calendars(page)).find(c => c.myRights?.mayWriteAll && c.isVisible && !c.groupId)?.id || '');

	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const alert = offset => ({trigger: {offset, relativeTo: 'start'}}),
		  [[, {created}]] = await jmap(page, [['CalendarEvent/set', {create: {e: {
			  calendarId, title: title + ' series', start: '2026-12-07T10:00:00', duration: 'PT1H', timeZone: 'Europe/Amsterdam', showWithoutTime: false,
			  recurrenceRule: {frequency: 'daily', count: 5}, useDefaultAlerts: false, alerts: {a0: alert('-PT5M')},
			  recurrenceOverrides: {'2026-12-09T10:00:00': {alerts: {a1: alert('-PT15M')}}}
		  }}}, 's']]),
		  eventId = created.e.id;

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/2026-12-07');

		await app.callMethod(viewId, 'initialLoad.then');

		// the third occurrence: Wednesday the 9th
		const occurrence = page.locator('[data-uid]').filter({hasText: title + ' series'}).nth(2);

		await occurrence.waitFor();
		await occurrence.dblclick();

		const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
			  alertId  = await component(app, {className: 'GO.community.calendar.field.AlertField'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(alertId, ['value'])).value === '-PT15M', 'the occurrence\'s reminder');

		await app.callMethod(dialogId, 'close')
	} finally {
		await destroy(page, {CalendarEvent: [eventId]})
	}
});

// GOUI CalendarWindow.ts: an unsubscribed calendar opens on its permissions; its owner has no "notifications of the creator"
test('calendar: the dialog of an unsubscribed calendar has its general tab off', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {ids: [ownerId]}]] = await jmap(page, [['User/query', {filter: {username: credentials('admin_').username}}, 'u']]),
		  [[, {created}]] = await jmap(page, [['Calendar/set', {create: {c: {name: title + ' unsubscribed', color: '1b5e20', ownerId}}}, 'c']]),
		  calendarId = String(created.c.id);

	try {
		await jmap(page, [['Calendar/set', {update: {[calendarId]: {isSubscribed: false}}}, 'u']]);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');
		// the Subscribe dialog's Edit
		await app.callMethod(viewId, 'openCalendarDialog', [{id: calendarId}]);

		const dialogId  = await component(app, {className: 'GO.community.calendar.CalendarDialog'}),
			  creatorId = await component(app, {reference: 'useCreatorAlertsField'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(creatorId, ['hidden'])).hidden === true, 'no creator notifications for the owner');

		const generalTab = page.locator('.go-form-cards .neo-tab-header-button').first();

		await expect(generalTab).toHaveClass(/neo-disabled/);

		await app.callMethod(dialogId, 'close')
	} finally {
		await destroy(page, {Calendar: [calendarId]})
	}
});

// GOUI ResourcesWindow.ts: resources the user manages, with a search
test('calendar: the resources dialog searches the resources of a group', async ({neuralLink, page}) => {
	const admin = credentials('admin_');

	await login(page, admin);

	const [[, {ids: [ownerId]}]] = await jmap(page, [['User/query', {filter: {username: admin.username}}, 'u']]),
		  [[, {created: groups}]] = await jmap(page, [['ResourceGroup/set', {create: {g: {name: title + ' group', defaultOwnerId: ownerId}}}, 'g']]),
		  groupId = groups.g.id,
		  [[, {created}]] = await jmap(page, [['Calendar/set', {create: {
			  a: {name: title + ' beamer', groupId, color: '69554f'},
			  b: {name: title + ' room', groupId, color: '69554f'}
		  }}, 'r']]),
		  ids = [created.a.id, created.b.id];

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');
		await app.callMethod(viewId, 'openResourcesDialog');

		const dialogId = await component(app, {className: 'GO.community.calendar.ResourcesDialog'}),
			  gridId   = await component(app, {reference: 'resourceGrid'}, {rootId: dialogId}),
			  count    = async () => (await app.getComponent(gridId, ['store.count']))['store.count'];

		await app.callMethod(dialogId, 'selectGroup', [String(groupId)]);
		await until(async () => await count() === 2, 'both resources');

		await app.callMethod(dialogId, 'loadResources', ['beamer']);
		await until(async () => await count() === 1, 'the found resource');

		await app.callMethod(dialogId, 'close')
	} finally {
		await destroy(page, {Calendar: ids, ResourceGroup: [groupId]})
	}
});

// GOUI Main.ts: the Resources dialog for everyone; adding needs mayChangeResources
test('calendar: a user without mayChangeResources opens the resources dialog without Add', async ({neuralLink, page}) => {
	await login(page, credentials());

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar');

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(viewId, 'openResourcesDialog');

	const dialogId = await component(app, {className: 'GO.community.calendar.ResourcesDialog'});

	await page.locator('.go-cal-resources-dialog').waitFor();

	const shownAdd = () => page.locator('.go-cal-resources-dialog .neo-toolbar .neo-button')
		.evaluateAll(nodes => nodes.filter(n => n.offsetParent && n.textContent.trim() === 'add').length);

	expect(await shownAdd()).toBe(0);

	await app.callMethod(dialogId, 'close')
});

// GOUI CalendarView.ts mergeDuplicates(): one event in two shown calendars is one line with a stripe per calendar
test('calendar: an event in two shown calendars is one line with two stripes in the month view', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created: cals}]] = await jmap(page, [['Calendar/set', {create: {
			  a: {name: title + ' A', color: 'b71c1c', isVisible: true},
			  b: {name: title + ' B', color: '1b5e20', isVisible: true}
		  }}, 'c']]),
		  calendarIds = [String(cals.a.id), String(cals.b.id)],
		  uid = 'e2e-merge-' + Date.now() + '@test',
		  event = calendarId => ({calendarId, uid, title: title + ' merged', start: '2026-12-09T10:00:00', duration: 'PT1H', timeZone: 'Europe/Amsterdam', showWithoutTime: false}),
		  [[, {created, notCreated}]] = await jmap(page, [['CalendarEvent/set', {create: {a: event(calendarIds[0]), b: event(calendarIds[1])}}, 's']]);

	try {
		test.skip(!created?.a || !created?.b, 'the server refused the same uid twice: ' + JSON.stringify(notCreated));

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/month/2026-12-09');

		await app.callMethod(viewId, 'initialLoad.then');

		const lines = page.locator('[data-uid]').filter({hasText: title + ' merged'});

		await expect(lines).toHaveCount(1);
		await expect(lines.locator('.stripes > i')).toHaveCount(2);
		await expect(lines).toHaveClass(/merged/)
	} finally {
		await destroy(page, {CalendarEvent: [created?.a?.id, created?.b?.id].filter(Boolean), Calendar: calendarIds})
	}
});

// GOUI SubscribeWindow.ts: pages of the calendars to subscribe to load as the list scrolls (store.addScrollLoader())
test('calendar: the subscribe dialog loads the next page as its list scrolls to the end', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const prefix = title + ' sub',
		  create = Object.fromEntries(Array.from({length: 55}, (_, i) => ['c' + i, {name: `${prefix} ${String(i).padStart(2, '0')}`, color: '1b5e20'}])),
		  [[, {created}]] = await jmap(page, [['Calendar/set', {create}, 'c']]),
		  ids = Object.values(created).map(c => String(c.id));

	try {
		await jmap(page, [['Calendar/set', {update: Object.fromEntries(ids.map(id => [id, {isSubscribed: false}]))}, 'u']]);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');
		await app.callMethod(viewId, 'openSubscribeDialog');

		const dialogId = await component(app, {className: 'GO.community.calendar.SubscribeDialog'}),
			  gridId   = await component(app, {reference: 'grid'}, {rootId: dialogId}),
			  loaded   = async () => (await app.getComponent(gridId, ['store.count']))['store.count'];

		await app.callMethod(gridId, 'store.setFilter', [{text: prefix}]);
		await until(async () => await loaded() === 50, 'the first page');

		// the grid's own scroller, whichever element neo made scrollable
		await page.locator('.go-cal-subscribe-dialog').evaluate(root => root.querySelectorAll('*').forEach(n => {
			n.scrollHeight > n.clientHeight + 1 && getComputedStyle(n).overflowY.match(/auto|scroll/) && (n.scrollTop = n.scrollHeight)
		}));
		await until(async () => await loaded() === 55, 'the next page after scrolling');

		await app.callMethod(dialogId, 'close')
	} finally {
		await destroy(page, {Calendar: ids})
	}
});

// GOUI CalendarList.importIcs(): the calendar to import into is a choice, the one of the menu first
test('calendar: the import dialog lets the user pick the calendar', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const calendar = (await calendars(page)).find(c => !c.groupId);

	test.skip(!calendar, 'the test user needs a calendar');

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar');

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(viewId, 'importIcs', [{id: String(calendar.id), name: calendar.name}]);

	const dialogId = await component(app, {className: 'GO.community.calendar.ImportDialog'}),
		  comboId  = await component(app, {reference: 'calendarField'}, {rootId: dialogId});

	await until(async () => {
		const {value, 'store.count': count} = await app.getComponent(comboId, ['value', 'store.count']);
		return value?.id === String(calendar.id) && count >= 1
	}, 'the menu\'s calendar, chosen from the list');

	await app.callMethod(dialogId, 'close')
});

// a click on a suggestion after typing the user's whole e-mail adds that user, not the e-mail as free text
test('calendar: picking a suggested participant after typing the whole e-mail keeps the user', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [, [, {list}]] = await jmap(page, [['Principal/query', {filter: {text: credentials().username, entity: 'User'}, limit: 5}, 'q'],
			  ['Principal/get', {'#ids': {resultOf: 'q', name: 'Principal/query', path: '/ids'}, properties: ['id', 'email']}, 'g']]),
		  user = list.find(p => p.email);

	test.skip(!user, 'the test user needs an e-mail address');

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar');

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(viewId, 'onNew');

	const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
		  fieldId  = await component(app, {reference: 'participantField'}, {rootId: dialogId}),
		  input    = page.locator(`#${fieldId} .go-autocomplete-input`);

	// the loaded dialog focuses its title: typing before that would end up there
	await until(async () => (await app.getComponent(dialogId, ['loaded'])).loaded, 'the loaded dialog');
	await app.callMethod(dialogId, 'loaded.then');
	await input.click();
	await input.pressSequentially(user.email, {delay: 20});

	const suggestion = page.locator('.go-autocomplete-menu .neo-list-item').first();

	await suggestion.waitFor();
	await suggestion.click();

	await until(async () => {
		const {participants} = await app.getComponent(fieldId, ['participants']);
		return participants && Object.keys(participants).includes(String(user.id)) && !Object.keys(participants).includes(user.email)
	}, 'the user by id, not the e-mail');

	await app.callMethod(dialogId, 'close')
});

// GOUI CategoryList: hiding a calendar drops the selection of its categories, nothing keeps filtering unseen
test('calendar: hiding a calendar stops the filter on its selected category', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {c: {name: title + ' catcal', color: '2E7D32', isSubscribed: true, isVisible: true}}}, 'c']]),
		  calendarId = String(created?.c?.id || '');

	expect(calendarId).toBeTruthy();

	const [[, {created: cats}]] = await jmap(page, [['CalendarCategory/set', {create: {c: {name: title + ' calcat', color: '356772', calendarId}}}, 'c']]),
		  categoryId = String(cats?.c?.id || '');

	try {
		expect(categoryId).toBeTruthy();

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');

		const listId = await component(app, {reference: 'categoryList'}, {rootId: viewId}),
			  listed = async () => !!(await app.callMethod(listId, 'store.has', [categoryId]));

		await until(listed, 'the calendar\'s category in the sidebar');
		await app.callMethod(viewId, 'setCategoryFilter', [categoryId, true]);
		expect((await app.getComponent(viewId, ['categoryFilter'])).categoryFilter).toHaveProperty(categoryId);

		await app.callMethod(viewId, 'setCalendarVisible', [calendarId, false]);
		await until(async () => !(await listed()), 'the category gone with its calendar');
		expect((await app.getComponent(viewId, ['categoryFilter'])).categoryFilter).not.toHaveProperty(categoryId);
	} finally {
		await destroy(page, {CalendarCategory: categoryId ? [categoryId] : [], Calendar: [calendarId]})
	}
});

// GOUI Main.applyCalendars(): categories are loaded for the shown calendars, also those of a view that are not subscribed
test('calendar: a saved view shows the categories of its unsubscribed calendar', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {c: {name: title + ' viewcal', color: '2E7D32'}}}, 'c']]),
		  calendarId = String(created?.c?.id || '');

	expect(calendarId).toBeTruthy();
	// the creator is subscribed on create
	await jmap(page, [['Calendar/set', {update: {[calendarId]: {isSubscribed: false}}}, 'u']]);

	const [[, {created: made}], [, {created: views}]] = await jmap(page, [
			  ['CalendarCategory/set', {create: {c: {name: title + ' viewcat', color: '356772', calendarId}}}, 'c'],
			  ['CalendarView/set', {create: {v: {name: title + ' view', calendarIds: [calendarId]}}}, 'v']
		  ]),
		  categoryId = String(made?.c?.id || ''),
		  viewEntityId = String(views?.v?.id || '');

	try {
		expect(categoryId && viewEntityId).toBeTruthy();

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');

		const listId = await component(app, {reference: 'categoryList'}, {rootId: viewId}),
			  listed = async () => !!(await app.callMethod(listId, 'store.has', [categoryId]));

		expect(await listed()).toBe(false);
		await until(async () => {
			await app.callMethod(viewId, 'selectView', [viewEntityId]);
			return listed()
		}, 'the unsubscribed calendar\'s category in the view');
		await app.callMethod(viewId, 'closeViewMode')
	} finally {
		await destroy(page, {CalendarView: viewEntityId ? [viewEntityId] : [], CalendarCategory: categoryId ? [categoryId] : [], Calendar: [calendarId]})
	}
});
