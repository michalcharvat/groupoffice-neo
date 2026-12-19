import {cleanUp, component, credentials, expect, jmap, login, openModule, test, until} from 'go-neo-e2e';
import {choose, eventsTitled, gone, menu, pick, prefix as basePrefix, ready, reloadApp, setPrefs} from './calendarHelpers.mjs';

// The event editor like a user: its fields, the participants, Check availability, the calendar's default reminder,
// a double save, and a new event drawn in the week view.
// FEATURES.md rows 116, 142, 145, 151, 155, 157, 159, 161, 163, 167, 168, 210, 212.
const prefix = basePrefix('dialog');

test.use({actionTimeout: 20000});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'CalendarEvent', 'title', prefix, {filter: {title: prefix + '%'}})
});

/** Opens the editor of a new event with the toolbar's "New event"; returns its id and its fields by reference. */
async function newEvent(page, app, viewId) {
	await page.locator(`#${viewId} .go-cal-toolbar .go-cal-not-phone`).first().click();

	const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
		  saveId   = await ready(app, dialogId),
		  ref      = reference => component(app, {reference}, {rootId: dialogId});

	return {dialogId, saveId, ref}
}

test('calendar: the event editor\'s fields, participants, availability and the calendar\'s default reminder are saved like a user set them', async ({neuralLink, page}) => {
	test.setTimeout(150000);
	await login(page, credentials('admin_'));

	const [[, {created: {c}}], [, {created: {k}}], [, {created: {b}}]] = await jmap(page, [
		['Calendar/set', {create: {c: {name: prefix + ' cal', color: '0E7AC4', isSubscribed: true, isVisible: true,
			defaultAlertsWithTime: {a: {trigger: {offset: '-PT10M'}}}}}}, 'c'],
		['CalendarCategory/set', {create: {k: {name: prefix + ' cat', color: 'C62828', calendarId: '#c'}}}, 'k'],
		['AddressBook/set', {create: {b: {name: prefix + ' book'}}}, 'b']
	]);
	// the editor opens timed (an "All day" default duration starts it as a day)
	const restore = await setPrefs(page, {defaultDuration: 'PT1H'}),
		  [[, {created: {x}}]] = await jmap(page, [['Contact/set', {create: {x: {name: prefix + ' Place', isOrganization: true, addressBookId: b.id,
		addresses: [{type: 'work', address: 'E2E Lane 7', city: 'Calendarville', zipCode: '12345', countryCode: 'NL'}]}}}, 'x']]);

	try {
		await reloadApp(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/2027-02-01');
		await app.callMethod(viewId, 'initialLoad.then');

		const {dialogId, saveId, ref} = await newEvent(page, app, viewId),
			  titleId = await ref('titleField'),
			  title   = prefix + ' full';

		// row 142: the title's placeholder; it has the focus
		const titleInput = page.locator(`#${titleId} input`);
		await expect(titleInput).toHaveAttribute('placeholder', 'Enter a title, name or place');
		await expect(titleInput).toBeFocused();
		await titleInput.fill(title);

		// row 163: the calendar's default reminder is chosen for a new event
		const alertId = await ref('alertField');
		await pick(page, await ref('calendarField'), prefix + ' cal');
		await until(async () => ['default', '-PT10M'].includes((await app.getComponent(alertId, ['value'])).value), 'the calendar\'s reminder');

		// row 145: All day: date fields, the day reminders at 9:00; off again
		const startId  = await ref('startField'),
			  allDayBox = page.locator('#' + dialogId).getByRole('checkbox', {name: 'All day'}),
			  allDay   = async on => {
				  // Space on the focused box: a mask of the closing picker can still cover the dialog for a click
				  if (await allDayBox.isChecked() !== on) {
					  await allDayBox.focus();
					  await page.keyboard.press('Space')
				  }
				  await expect(allDayBox).toBeChecked({checked: on})
			  };
		await allDay(true);
		await until(async () => (await app.getComponent(alertId, ['fullDay'])).fullDay === true, 'the day reminders');
		await page.locator(`#${alertId} .go-selectfield-expand`).click();
		await expect(page.locator('.go-menu').getByText('At the start day (9:00)', {exact: true})).toBeVisible();
		// a click outside closes the menu (Escape would ask to discard the event)
		await titleInput.click();
		await expect(page.locator('.go-menu')).toHaveCount(0);
		await allDay(false);
		await until(async () => ['default', '-PT10M'].includes((await app.getComponent(alertId, ['value'])).value), 'the calendar\'s reminder again');

		// row 151: the location suggests a contact's address; a web address gets an open button
		const locationId = await ref('locationField'),
			  location   = page.locator(`#${locationId} .go-autocomplete-input`);
		await location.click();
		await location.pressSequentially(prefix + ' Place', {delay: 10});
		await page.locator('.go-autocomplete-menu .neo-list-item', {hasText: 'Calendarville'}).first().click();
		await until(async () => /Calendarville/.test((await app.getComponent(locationId, ['value'])).value || ''), 'the address picked');
		const address = (await app.getComponent(locationId, ['value'])).value;

		// row 157: a typed address is a participant, after the organizer; its ⋮ makes it optional
		const participantId = await ref('participantField'),
			  input = page.locator(`#${participantId} .go-autocomplete-input`);
		await input.click();
		await input.pressSequentially('e2e-guest@example.com', {delay: 10});
		await input.press('Enter');
		await until(async () => Object.keys((await app.getComponent(participantId, ['participants'])).participants || {}).length === 2, 'the guest and the organizer');
		const guestRow = page.locator(`#${participantId} [role=row]`, {hasText: 'e2e-guest@example.com'});
		// a typed address gets itself as name: the person icon
		await expect(guestRow).toContainText('person');
		await expect(guestRow).toContainText('schedule');
		await expect(page.locator(`#${participantId} [role=row]`, {hasText: 'manage_accounts'})).toHaveCount(1);
		await guestRow.getByRole('button', {name: 'More options'}).click();
		await expect(page.locator('.go-menu').getByText('Write email', {exact: true})).toBeVisible();
		await menu(page, 'Optional');
		await expect(guestRow).toContainText('Optional');

		// row 155: "Add attendees" opens the recipient picker
		await page.locator(`#${participantId}`).getByRole('button', {name: 'person_add'}).click();
		const pickerId = await component(app, {className: 'GO.view.RecipientPicker'});
		await app.callMethod(pickerId, 'close');
		await gone(app, pickerId, 'the recipient picker to close');

		// rows 159, 210, 212: Check availability: a row per participant, the next day, Cancel keeps the time
		const freeBusyId = await ref('freeBusyButton');
		await until(async () => (await app.getComponent(freeBusyId, ['hidden'])).hidden === false, 'Check availability shown');
		const startBefore = (await app.getComponent(startId, ['value'])).value;
		await page.locator('#' + freeBusyId).click();
		const availabilityId = await component(app, {className: 'GO.community.calendar.AvailabilityDialog'}),
			  dayTitleId     = await component(app, {reference: 'dayTitle'}, {rootId: availabilityId}),
			  availability   = page.locator('#' + availabilityId);
		// the event's row and one per participant that is a user (the organizer)
		await expect(availability).toContainText('Organizer');
		expect(await availability.locator('.go-cal-av-row').count()).toBeGreaterThanOrEqual(2);
		const firstTitle = (await app.getComponent(dayTitleId, ['text'])).text;
		await availability.getByRole('button', {name: 'arrow_forward'}).click();
		await until(async () => (await app.getComponent(dayTitleId, ['text'])).text !== firstTitle, 'the next day');
		await availability.getByRole('button', {name: 'Cancel', exact: true}).click();
		await gone(app, availabilityId, 'the availability to close');
		expect((await app.getComponent(startId, ['value'])).value).toBe(startBefore);

		// row 161: description, category of the calendar, Free, Private (found by the title filter: the text filter searches
		// the search index, which leaves private events out)
		await page.locator(`#${dialogId} textarea[name="description"]`).fill('E2E agenda');
		const categoryId = await ref('categoryField');
		await page.locator(`#${categoryId} .go-chips-trigger`).click();
		await menu(page, prefix + ' cat');
		// a click outside closes the menu (Escape would ask to discard the event)
		await titleInput.click();
		await expect(page.locator('.go-menu')).toHaveCount(0);
		await until(async () => ((await app.getComponent(categoryId, ['value'])).value || []).map(String).includes(String(k.id)), 'the category chosen');
		await page.locator('#' + dialogId).getByText('Free', {exact: true}).click();
		await expect(page.locator('#' + dialogId).getByRole('radio', {name: 'Free', exact: true})).toBeChecked();
		await pick(page, await component(app, {name: 'privacy'}, {rootId: dialogId}), 'Private');

		await page.locator('#' + saveId).click();
		await choose(page, 'Save only');

		// the picked calendar has no owner: the server puts a copy in the organizer's own calendar too (CalendarEvent
		// addToKnownCalendars()), so the event is the one in the picked calendar
		const properties = ['id', 'title', 'calendarId', 'location', 'description', 'categoryIds', 'freeBusyStatus', 'privacy',
				  'useDefaultAlerts', 'alerts', 'participants'],
			  saved      = await until(async () => (await eventsTitled(page, title, properties)).find(e => String(e.calendarId) === String(c.id)),
				  'the event saved in the picked calendar');

		expect({location: saved.location, description: saved.description, categoryIds: saved.categoryIds.map(String), freeBusyStatus: saved.freeBusyStatus, privacy: saved.privacy})
			.toEqual({location: address, description: 'E2E agenda', categoryIds: [String(k.id)], freeBusyStatus: 'free', privacy: 'private'});
		// the calendar's reminder: as the default, or copied into the event (GOUI applyDefaultAlerts())
		expect(saved.useDefaultAlerts || Object.values(saved.alerts || {}).map(a => a.trigger?.offset).join() === '-PT10M').toBe(true);
		expect(Object.values(saved.participants).find(p => p.email === 'e2e-guest@example.com').roles.optional).toBe(true)
	} finally {
		await cleanUp(page, 'CalendarEvent', 'title', prefix, {filter: {title: prefix + '%'}});
		await restore();
		await jmap(page, [['Contact/set', {destroy: [x.id]}, 'x']]);
		await jmap(page, [['CalendarCategory/set', {destroy: [k.id]}, 'k'], ['Calendar/set', {destroy: [c.id]}, 'c'], ['AddressBook/set', {destroy: [b.id]}, 'b']])
	}
});

test('calendar: Enter twice while saving stores the event once', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01');
	await app.callMethod(viewId, 'initialLoad.then');

	const {dialogId, ref} = await newEvent(page, app, viewId),
		  title = prefix + ' once',
		  input = page.locator(`#${await ref('titleField')} input`);

	await input.fill(title);
	// row 167: the second Enter comes while the first save runs
	await input.press('Enter');
	await input.press('Enter').catch(() => {});
	await gone(app, dialogId, 'the editor to close');
	await until(async () => (await eventsTitled(page, title)).length > 0, 'the event saved');
	await page.waitForTimeout(2000);
	expect((await eventsTitled(page, title)).length).toBe(1)
});

test('calendar: dragging in a day column draws a new event at the snapped time; closing its editor removes the drawn one', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01');
	await app.callMethod(viewId, 'initialLoad.then');

	const column = page.locator('.go-cal.week dd[data-day="2027-02-03"]'),
		  items  = column.locator('[data-uid]');

	// 9:00 at the top of the scroller: the 10:00 and 11:30 lines are on screen
	const height = (await column.boundingBox()).height;
	await page.locator('.go-cal.week dl').evaluate((el, top) => el.scrollTop = top, height * 9 / 24);
	await page.waitForTimeout(300);

	const box2   = await column.boundingBox(),
		  y2     = hour => box2.y + box2.height * hour / 24,
		  x      = box2.x + box2.width / 2,
		  before = await items.count();

	// row 116: down at 10:00, dragged to 11:30, released: the editor of that period
	await page.mouse.move(x, y2(10) + 2);
	await page.mouse.down();
	await page.mouse.move(x, y2(11) + 2, {steps: 4});
	await page.mouse.move(x, y2(11.5) + 2, {steps: 4});
	await page.mouse.up();

	const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
		  startId  = await component(app, {reference: 'startField'}, {rootId: dialogId}),
		  endId    = await component(app, {reference: 'endField'}, {rootId: dialogId});
	await ready(app, dialogId);
	expect((await app.getComponent(startId, ['value'])).value).toMatch(/^2027-02-03T10:00/);
	expect((await app.getComponent(endId, ['value'])).value).toMatch(/^2027-02-03T11:30/);
	await expect(items).toHaveCount(before + 1);

	// row 168: closed without saving: the drawn event goes
	await page.keyboard.press('Escape');
	await gone(app, dialogId, 'the editor to close');
	await expect(items).toHaveCount(before)
});
