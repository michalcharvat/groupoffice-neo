import {component, expect, jmap, until} from 'go-neo-e2e';

/**
 * Helpers of the calendar specs (calendarEntryPoints, calendarDialogs, calendarDetail, calendarViews…).
 * Every test names its records with a prefix, so cleanUp() finds what a failed run left.
 */

/** A unique prefix of one spec file's records: "e2e <name> <time>". */
export const prefix = name => `e2e ${name} ${Date.now()}`;

/**
 * The logged in user: id, e-mail, display name and calendar preferences.
 * @returns {Promise<{id: String, email: String, name: String, prefs: Object}>}
 */
export async function calendarUser(page) {
	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [userId], properties: ['id', 'email', 'displayName', 'calendarPreferences']}, 'g']]);

	return {id: String(user.id), email: user.email, name: user.displayName, prefs: user.calendarPreferences || {}}
}

/**
 * Sets calendar preferences of the logged in user; returns a function that puts the old values back.
 * @param {Object} prefs e.g. {showDeclined: false}
 * @returns {Promise<Function>}
 */
export async function setPrefs(page, prefs) {
	const user = await calendarUser(page),
		  old  = Object.fromEntries(Object.keys(prefs).map(key => [key, user.prefs[key] ?? null])),
		  set  = async values => {
			  const [[, {notUpdated}]] = await jmap(page, [['User/set', {update: {[user.id]: {calendarPreferences: values}}}, 's']]);
			  expect(notUpdated, 'preferences saved').toBeFalsy()
		  };

	await set(prefs);
	return () => set(old)
}

/**
 * A shown calendar of the logged in user in which it may write all events (no resource).
 * @returns {Promise<String>} its id, '' without one
 */
export async function writableCalendar(page) {
	const [, [, {list}]] = await jmap(page, [
		['Calendar/query', {filter: {isSubscribed: true, davaccountId: null}}, 'q'],
		['Calendar/get', {'#ids': {resultOf: 'q', name: 'Calendar/query', path: '/ids'}, properties: ['id', 'myRights', 'groupId', 'isVisible']}, 'g']
	]);

	return String(list.find(c => c.myRights?.mayWriteAll && c.isVisible && !c.groupId)?.id || '')
}

/** Creates an event (a timed hour unless given otherwise); returns its id. */
export async function createEvent(page, event) {
	const [[, {created, notCreated}]] = await jmap(page, [['CalendarEvent/set', {create: {e: {timeZone: null, showWithoutTime: false, duration: 'PT1H', ...event}}}, 's']]);

	expect(notCreated, 'event created').toBeFalsy();
	return created.e.id
}

/**
 * The stored events with this title (exact), with the given properties. By the title filter: the text filter searches
 * the search index, which leaves private events out (CalendarEvent::includeInSearch()).
 */
export async function eventsTitled(page, title, properties = ['id', 'title', 'start', 'duration', 'calendarId', 'showWithoutTime', 'participants', 'alerts', 'useDefaultAlerts']) {
	const [[, {ids}]] = await jmap(page, [['CalendarEvent/query', {filter: {title}}, 'q']]);

	if (!ids.length) {
		return []
	}

	const [[, {list}]] = await jmap(page, [['CalendarEvent/get', {ids, properties}, 'g']]);
	return list.filter(e => e.title === title)
}

/** The stored event, by id. */
export async function storedEvent(page, id, properties = undefined) {
	const [[, {list}]] = await jmap(page, [['CalendarEvent/get', {ids: [id], properties}, 'g']]);
	return list[0]
}

/**
 * An invitation of an outside organizer to the logged in user, in its personal calendar, not answered yet: what the
 * e-mail scan makes of an invitation (Scheduler::processRequest()), and what the `inbox` filter finds.
 * @param {Object} user calendarUser()
 * @param {Object} event title, start, …
 * @returns {Promise<String>} the event id
 */
export async function invitation(page, user, event) {
	const calendarId = user.prefs.personalCalendarId || await writableCalendar(page);

	return createEvent(page, {
		calendarId,
		status      : 'confirmed',
		participants: {
			organizer: {email: 'e2e-organizer@example.com', name: 'E2E Organizer', kind: 'individual', roles: {owner: true, attendee: true}, participationStatus: 'accepted'},
			[user.id]: {email: user.email, name: user.name, kind: 'individual', roles: {attendee: true}, participationStatus: 'needs-action', expectReply: true}
		},
		...event
	})
}

/** Picks an entry of the open menu (item, day, row ⋮) like a user. */
export async function menu(page, text) {
	await page.locator('.go-menu').getByText(text, {exact: true}).click()
}

/** Picks an option like a user: a select field's menu, or a combo's trigger and list. */
export async function pick(page, fieldId, text) {
	const select = page.locator(`#${fieldId} .go-selectfield-expand`);

	if (await select.count()) {
		await select.click();
		await menu(page, text)
	} else {
		await page.locator(`#${fieldId}-trigger-picker`).click();
		await page.locator(`#${fieldId}__picker`).getByRole('option', {name: text, exact: true}).click()
	}
}

/** Answers the open "Are you sure…" question with its Yes button. */
export async function yes(page, app) {
	const id = await component(app, {className: 'GO.view.ConfirmDialog'});
	await page.locator('#' + id).getByRole('button', {name: 'Yes', exact: true}).click()
}

/** Clicks a button of the open question (GO.community.calendar.ChoiceDialog: recurring, schedule) by its text. */
export async function choose(page, text) {
	await page.locator('.go-cal-choice-dialog').getByRole('button', {name: text, exact: true}).click()
}

/** Waits until a GO.form.Dialog has loaded or prepared its entity (its Save is enabled): typing before that is lost. */
export async function ready(app, dialogId) {
	const saveId = await component(app, {reference: 'saveButton'}, {rootId: dialogId});
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
	return saveId
}

/** Waits until a component is gone (a closed dialog). */
export async function gone(app, id, message) {
	await until(async () => !(await app.queryComponent({id}, ['id'])).length, message)
}

/** Opens the ⋮ of a row of a sidebar CheckList and picks an entry (without `text`: only opens it). */
export async function rowMenu(page, listId, recordId, text) {
	const row = page.locator(`[id="${listId}__${recordId}"]`);

	await row.hover();
	await row.locator('.go-row-menu').click();
	text && await menu(page, text)
}

/** The hash of the page's address, without '#'. */
export const hash = page => decodeURIComponent(new URL(page.url()).hash.slice(1));

/** Reloads the page and waits for the shell: lists that load once per page show what JMAP made meanwhile. */
export async function reloadApp(page) {
	await page.reload();
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000})
}
