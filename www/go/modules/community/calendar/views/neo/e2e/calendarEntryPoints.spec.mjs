import {cleanUp, component, credentials, expect, jmap, login, openDetail, openModule, test, until} from 'go-neo-e2e';
import {calendarUser, choose, createEvent, eventsTitled, hash, invitation, menu, prefix as basePrefix, ready, reloadApp, setPrefs} from './calendarHelpers.mjs';

// Ways into the calendar from outside its view, like a user: the header "+", the count on the module tab, the
// invitations inbox, "Add link" → Event on a contact, the appointment cards of a contact, the saved filter fields.
// FEATURES.md rows 7-10, 12-14, 32, 33.
const prefix = basePrefix('entry');

test.use({actionTimeout: 20000});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'CalendarEvent', 'title', prefix)
});

test('calendar: an open invitation counts on the module tab, the inbox lists it, Accept answers it', async ({neuralLink, page}) => {
	await login(page);

	const user  = await calendarUser(page),
		  title = prefix + ' invitation',
		  id    = await invitation(page, user, {title, start: '2027-03-02T10:00:00', recurrenceRule: {frequency: 'weekly', count: 2}}),
		  count = async () => (await jmap(page, [['CalendarEvent/countMine', {}, 'c']]))[0][1],
		  status = async () => (await jmap(page, [['CalendarEvent/get', {ids: [id], properties: ['participants']}, 'g']]))[0][1].list[0]
			  .participants[user.id].participationStatus;

	const before = await count();
	expect(before, 'the invitation counts').toBeGreaterThan(0);

	// the count comes on load: a reload shows it
	await page.reload();
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/month/2027-03-01');

	// row 8: the count of open invitations on the module tab
	const tab = page.locator('.go-module-button', {hasText: 'Calendar'});
	await expect(tab.locator('.neo-button-badge')).toHaveText(String(before), {timeout: 20000});

	await app.callMethod(viewId, 'initialLoad.then');

	// row 32: the inbox button shows while there are invitations
	const inboxId = await component(app, {reference: 'inboxButton'}, {rootId: viewId});
	await until(async () => (await app.getComponent(inboxId, ['hidden'])).hidden === false, 'the inbox button');
	await page.locator('#' + inboxId).click();

	// row 33: the list with the colour, title, organizer, compact date, recurrence and the answers
	const dialogId = await component(app, {className: 'GO.community.calendar.InvitationsDialog'}),
		  row      = page.locator(`#${dialogId} .go-cal-invitation`, {hasText: title});
	await expect(row).toContainText('E2E Organizer');
	await expect(row).toContainText('02-03-2027, 10:00 - 11:00');
	await expect(row).toContainText('Weekly at Tuesday, 2 times');
	await expect(row.getByRole('button', {name: 'Maybe'})).toBeVisible();
	await expect(row.getByRole('button', {name: 'Decline'})).toBeVisible();

	await row.getByRole('button', {name: 'Accept'}).click();
	// the organizer is not told (an external address in this test)
	await page.locator('.go-cal-choice-dialog').getByRole('button', {name: 'Save only', exact: true}).click();
	await until(async () => await status() === 'accepted', 'the invitation accepted');

	// the answered one leaves the list; the count goes down
	await expect(page.locator(`#${dialogId} .go-cal-invitation`, {hasText: title})).toHaveCount(0);
	await until(async () => await count() === before - 1, 'one invitation less');
	// the badge refreshes with the push (it can take over a minute on a busy instance): a new start shows the count
	await reloadApp(page);
	await neuralLink.connectToApp('go');
	before === 1
		? await expect(tab.locator('.neo-button-badge')).toHaveCount(0, {timeout: 20000})
		: await expect(tab.locator('.neo-button-badge')).toHaveText(String(before - 1), {timeout: 20000})
});

test('calendar: header + → Event adds one at the hour; Add link → Event on a contact, its appointment cards and the event route', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	// neotest may not create address books
	await login(page, credentials('admin_'));

	// a new event has a time (an "All day" default duration makes it a day)
	const restore = await setPrefs(page, {defaultDuration: 'PT1H'});
	const user = await calendarUser(page),
		  [[, {created: {b}}]] = await jmap(page, [['AddressBook/set', {create: {b: {name: prefix + ' book'}}}, 's']]),
		  [[, {created: {c}}]] = await jmap(page, [['Contact/set', {create: {c: {name: prefix + ' Contact', firstName: prefix, lastName: 'Contact',
			  isOrganization: false, addressBookId: b.id, emailAddresses: [{type: 'work', email: 'e2e-contact@example.com'}]}}}, 's']]);

	try {
		await reloadApp(page);
		const app = await neuralLink.connectToApp('go');
		await openModule(app, 'calendar');

		// row 7: the header "+" → Event: the editor of a new event at the current hour
		const headerId = await component(app, {reference: 'header'});
		await page.locator(`#${headerId} .go-header-button`, {hasText: /^add$/}).last().click();
		await menu(page, 'Event');

		let dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
			saveId   = await ready(app, dialogId);
		const startId = await component(app, {reference: 'startField'}, {rootId: dialogId});
		expect((await app.getComponent(startId, ['value'])).value, 'the start at a whole hour').toMatch(/T\d\d:00(:00)?$/);
		await page.locator(`#${await component(app, {reference: 'titleField'}, {rootId: dialogId})} input`).fill(prefix + ' quick');
		await page.locator('#' + saveId).click();
		const [quick] = await until(async () => (await eventsTitled(page, prefix + ' quick')).length && eventsTitled(page, prefix + ' quick'), 'the quick event stored');
		expect(quick.start).toMatch(/T\d\d:00:00$/);

		// row 9, 10: the contact's "Add link" → Event: tomorrow, titled after the contact, the contact a participant after the organizer
		const detailId = await openDetail(app, 'addressbook/contact/' + c.id),
			  addId    = await component(app, {reference: 'addLinkButton'}, {rootId: detailId});
		await until(async () => !(await app.getComponent(addId, ['disabled'])).disabled, 'the add link button enabled');
		await page.locator('#' + addId).click();
		await menu(page, 'Event');

		dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'});
		saveId   = await ready(app, dialogId);
		const titleId = await component(app, {reference: 'titleField'}, {rootId: dialogId}),
			  participantId = await component(app, {reference: 'participantField'}, {rootId: dialogId});
		await until(async () => (await app.getComponent(titleId, ['value'])).value === prefix + ' Contact', 'the contact\'s name as title');
		await until(async () => Object.keys((await app.getComponent(participantId, ['participants'])).participants || {}).length === 2, 'the contact and the organizer');
		await page.locator(`#${titleId} input`).fill(prefix + ' linked');
		await page.locator('#' + saveId).click();
		// an invitation would go to the contact: saved without sending
		await choose(page, 'Save only');

		const [linked] = await until(async () => (await eventsTitled(page, prefix + ' linked')).length && eventsTitled(page, prefix + ' linked'), 'the linked event stored');
		const next = new Date(Date.now() + 86400000),
			  tomorrow = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
		expect(linked.start.substring(0, 10)).toBe(tomorrow);
		const emails = Object.values(linked.participants).map(p => [p.email, !!p.roles?.owner]);
		expect(emails).toEqual(expect.arrayContaining([['e2e-contact@example.com', false], [user.email, true]]));

		const [[, {ids: linkIds}]] = await jmap(page, [['Link/query', {filter: {entity: 'Contact', entityId: c.id}}, 'q']]),
			  [[, {list: links}]]  = await jmap(page, [['Link/get', {ids: linkIds}, 'g']]);
		expect(links.some(l => l.toEntity === 'CalendarEvent' && String(l.toId) === String(linked.id)), 'linked to the contact').toBe(true);

		// row 12: a past event linked to the contact
		const pastId = await createEvent(page, {calendarId: linked.calendarId, title: prefix + ' past', start: '2025-01-07T10:00:00'});
		await jmap(page, [['Link/set', {create: {l: {fromEntity: 'Contact', fromId: c.id, toEntity: 'CalendarEvent', toId: pastId}}}, 'l']]);

		// both rows in the contact's link cards (Upcoming / Past appointments)
		const rows = page.locator(`#${detailId} [role=row]`);
		await expect(rows.filter({hasText: prefix + ' linked'})).toBeVisible({timeout: 20000});
		await expect(rows.filter({hasText: prefix + ' past'})).toBeVisible({timeout: 20000});

		// row 13: a click on the linked event opens it through the calendar's route, in its editor
		await rows.filter({hasText: prefix + ' linked'}).click();
		await until(async () => hash(page) === 'calendar/event/' + linked.id, 'the event route');
		const editorId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
			  editorTitle = await component(app, {reference: 'titleField'}, {rootId: editorId});
		await until(async () => (await app.getComponent(editorTitle, ['value'])).value === prefix + ' linked', 'the linked event in the editor');
		await page.keyboard.press('Escape')
	} finally {
		await jmap(page, [['Contact/set', {destroy: [c.id]}, 'c'], ['AddressBook/set', {destroy: [b.id]}, 'b']]);
		await restore()
	}
});

test('calendar: the saved filter of events offers the text, title, description, location and calendar fields', async ({neuralLink, page}) => {
	await login(page);

	const app           = await neuralLink.connectToApp('go'),
		  viewId        = await openModule(app, 'calendar'),
		  filterPanelId = await component(app, {reference: 'filterPanel'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	// row 14: Add filter → Filter, the condition's field list
	await page.locator(`#${filterPanelId} .go-menu-button`).first().click();
	await page.getByRole('menuitem', {name: /Filter$/}).click();

	const dialogId = await component(app, {className: 'GO.filter.FilterDialog'}),
		  fieldSet = await component(app, {className: 'GO.filter.FieldSet'}, {rootId: dialogId}),
		  comboId  = await component(app, {reference: 'condition-1'}, {rootId: fieldSet})
			  .then(rowId => app.callMethod(rowId, 'down', [{className: 'Neo.form.field.ComboBox'}]))
			  .then(c => c.id);

	await ready(app, dialogId);
	await page.locator('#' + await app.callMethod(comboId, 'getInputElId')).click();
	const listId = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the field list'),
		  names  = page.locator(`#${listId} .neo-list-item`);

	for (const name of ['Query', 'Title', 'Description', 'Location', 'Calendars']) {
		await expect(names.filter({hasText: new RegExp(`^${name}$`)}), name).toHaveCount(1)
	}

	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape')
});
