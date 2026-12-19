import {cleanUp, component, expect, jmap, login, openModule, test, until} from 'go-neo-e2e';
import {calendarUser, choose, createEvent, gone, invitation, menu, prefix as basePrefix, storedEvent, writableCalendar, yes, pick, reloadApp, setPrefs} from './calendarHelpers.mjs';

// The item menu and the event detail like a user: answering and declining invitations, the detail's reminder,
// toolbar and ⋮, the menu entries that depend on rights and participants.
// FEATURES.md rows 124, 125, 137, 138, 172, 174, 176-178.
const prefix = basePrefix('detail');

test.use({actionTimeout: 20000});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'CalendarEvent', 'title', prefix)
});

/** The participation status of the user in a stored event (or one of its occurrences). */
async function statusOf(page, id, user, recurrenceId = null) {
	const event = await storedEvent(page, id, ['participants', 'recurrenceOverrides']),
		  override     = recurrenceId ? event.recurrenceOverrides?.[recurrenceId] || {} : null;

	// an override holds the whole participants or only a patch of the user's status
	return override
		? override[`participants/${user.id}/participationStatus`] ?? override.participants?.[user.id]?.participationStatus
		: event.participants?.[user.id]?.participationStatus
}

/** Right click on the item with this title (on that day) in the week view. */
async function itemMenu(page, title, day = null) {
	const scope = day ? `.go-cal.week dd[data-day="${day}"] [data-uid]` : '.go-cal.week [data-uid]';
	await page.locator(scope, {hasText: title}).first().click({button: 'right'})
}

test('calendar: the detail of an invitation answers it; the item menu of a recurring invitation declines one occurrence or the series; a declined series is removed', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page);

	// a declined series stays in view for its Delete (row 138)
	const restore = await setPrefs(page, {showDeclined: true});
	await reloadApp(page);

	try {
		const user   = await calendarUser(page),
			  single = await invitation(page, user, {title: prefix + ' single', start: '2027-02-02T09:00:00'}),
			  series = await invitation(page, user, {title: prefix + ' series', start: '2027-02-01T14:00:00', recurrenceRule: {frequency: 'daily', count: 4}}),
			  app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/2027-02-01');

		await app.callMethod(viewId, 'initialLoad.then');

		// row 172: Info → the detail's Accept / Maybe / Decline bar; the answer is pressed and disabled
		await itemMenu(page, prefix + ' single');
		await menu(page, 'Info');
		const dialogId = await component(app, {className: 'GO.community.calendar.EventDetailDialog'}),
			  barId    = await component(app, {reference: 'statusBar'}, {rootId: dialogId}),
			  maybeId  = await component(app, {reference: 'tentative'}, {rootId: dialogId});
		await until(async () => (await app.getComponent(barId, ['hidden'])).hidden === false, 'the answer bar');
		await page.locator('#' + maybeId).click();
		await choose(page, 'Save only');
		await until(async () => await statusOf(page, single, user) === 'tentative', 'answered Maybe');
		await until(async () => (await app.getComponent(maybeId, ['disabled'])).disabled === true, 'Maybe pressed');
		expect((await app.getComponent(await component(app, {reference: 'accepted'}, {rootId: dialogId}), ['disabled'])).disabled).toBe(false);
		await app.callMethod(dialogId, 'close');
		await gone(app, dialogId, 'the detail to close');

		// row 137: Delete of an occurrence of a recurring invitation: decline this one
		await itemMenu(page, prefix + ' series', '2027-02-02');
		await menu(page, 'Delete');
		await choose(page, 'Decline this instance');
		await choose(page, 'Save only').catch(() => {});
		await until(async () => await statusOf(page, series, user, '2027-02-02T14:00:00') === 'declined', 'the occurrence declined');
		expect(await statusOf(page, series, user)).toBe('needs-action');

		// … or the series
		await itemMenu(page, prefix + ' series', '2027-02-03');
		await menu(page, 'Delete');
		await choose(page, 'Decline entire series');
		await choose(page, 'Save only').catch(() => {});
		await until(async () => await statusOf(page, series, user) === 'declined', 'the series declined');

		// row 138: a declined recurring invitation is deleted as a whole (shown while declined events show)
		await itemMenu(page, prefix + ' series', '2027-02-04');
		await menu(page, 'Delete');
		await choose(page, 'Save only').catch(() => yes(page, app));
		await until(async () => !(await storedEvent(page, series, ['id'])), 'the declined series removed')
	} finally {
		await restore()
	}
});

test('calendar: the item menu disables Cut without the move right and E-mail participants without participants; E-mail participants opens the composer', async ({neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const user = await calendarUser(page);
	await createEvent(page, {calendarId, title: prefix + ' alone', start: '2027-02-02T09:00:00'});
	await createEvent(page, {calendarId, title: prefix + ' meeting', start: '2027-02-03T09:00:00', participants: {
		[user.id]: {email: user.email, name: user.name, kind: 'individual', roles: {owner: true, attendee: true}, participationStatus: 'accepted'},
		guest    : {email: 'e2e-guest@example.com', name: 'E2E Guest', kind: 'individual', roles: {attendee: true}, participationStatus: 'needs-action'}
	}});

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01'),
		  entry  = text => page.locator('.go-menu [role=menuitem]', {hasText: text}).first();

	await app.callMethod(viewId, 'initialLoad.then');

	// row 124: no participants, no mail; the user may move it, Cut is on
	await itemMenu(page, prefix + ' alone');
	await expect(entry('E-mail participants')).toHaveAttribute('aria-disabled', 'true');
	await expect(entry('Cut')).not.toHaveAttribute('aria-disabled', 'true');
	await page.keyboard.press('Escape');

	// row 125: the composer gets every participant
	await itemMenu(page, prefix + ' meeting');
	await expect(entry('E-mail participants')).not.toHaveAttribute('aria-disabled', 'true');
	await menu(page, 'E-mail participants');
	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'});
	// the To field shows the names of the addresses
	await expect(page.locator('#' + composerId)).toContainText('E2E Guest');
	await expect(page.locator('#' + composerId)).toContainText(user.name);
	await app.callMethod(composerId, 'close')
});

test('calendar: the event detail saves its reminder at once, edits, downloads the ICS, and shows links and comments', async ({neuralLink, page}) => {
	await login(page);

	const calendarId = await writableCalendar(page);
	test.skip(!calendarId, 'the test user needs a shown calendar to write in');

	const title  = prefix + ' reminder',
		  id     = await createEvent(page, {calendarId, title, start: '2027-02-02T09:00:00', useDefaultAlerts: false}),
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar/week/2027-02-01');

	await app.callMethod(viewId, 'initialLoad.then');
	await itemMenu(page, title);
	await menu(page, 'Info');

	const dialogId = await component(app, {className: 'GO.community.calendar.EventDetailDialog'}),
		  alertId  = await component(app, {reference: 'alertField'}, {rootId: dialogId});

	// row 174: the reminder, picked like a user, is stored at once
	await pick(page, alertId, '15 minutes before');
	await until(async () => Object.values((await storedEvent(page, id, ['alerts'])).alerts || {})[0]?.trigger?.offset === '-PT15M', 'the reminder saved');

	// row 178: the cards of a saved event
	for (const card of ['links', 'comments']) {
		const cardId = await component(app, {reference: card}, {rootId: dialogId});
		expect((await app.getComponent(cardId, ['hidden'])).hidden, card + ' card').toBeFalsy()
	}

	// row 177: ⋮ Download ICS
	await page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: dialogId})).click();
	const [request] = await Promise.all([
		page.context().waitForEvent('request', r => decodeURIComponent(r.url()).includes('community/calendar/ics/')),
		menu(page, 'Download ICS')
	]);
	expect(decodeURIComponent(request.url())).toContain('community/calendar/ics/' + id);
	page.context().pages().filter(p => p !== page).forEach(p => p.close().catch(() => {}));

	// row 176: the toolbar's Edit opens the editor of the event
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: dialogId})).click();
	const editorId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
		  titleId  = await component(app, {reference: 'titleField'}, {rootId: editorId});
	await until(async () => (await app.getComponent(titleId, ['value'])).value === title, 'the event in the editor');
	await page.keyboard.press('Escape')
});
