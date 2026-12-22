import {apiSession, component, credentials, expect, login, test, until} from './neuralLink.mjs';

// The notification area of the header (go.Notifier, src/alerts/NotificationPanel.mjs) with core alerts
// (go.Alerts, src/alerts/Alerts.mjs): a task alert that is due shows under the bell with the task's title; a click
// opens the task and dismisses the alert, × and Dismiss destroy it on the server, Snooze moves it, "Dismiss all" asks first.
// The center's and the sources' logic: tests/alerts.test.mjs.
// The tasks and their alerts are made over an API session of the same user before the UI login: alerts a task's save
// creates reach an open app only with its next load (no Alert push of them).

const prefix = `e2e alert ${Date.now()}`;

let api, created;

test.beforeEach(async ({baseURL}) => {
	api     = await apiSession(baseURL, credentials());
	created = []
});

// only the tasks this test made (their ids), their alerts first: a destroyed task leaves its alerts behind
test.afterEach(async () => {
	try {
		const alertIds = (await Promise.all(created.map(id => alertsOf(id)))).flat().map(a => a.id);

		if (alertIds.length) {
			const [[, {notDestroyed}]] = await api.call([['Alert/set', {destroy: alertIds}, 'a']]);
			expect(notDestroyed, 'alerts left behind').toBeFalsy()
		}

		if (created.length) {
			const [[, {notDestroyed}]] = await api.call([['Task/set', {destroy: created}, 's']]);
			expect(notDestroyed, 'tasks left behind').toBeFalsy()
		}
	} finally {
		await api.dispose()
	}
});

/**
 * Tasks of the user with an alert an hour ago, so their core alerts are due at once
 * @returns {Promise<Object>} title → task id
 */
async function dueTasks(titles) {
	const [[, {ids: [tasklistId]}]] = await api.call([['TaskList/query', {filter: {permissionLevel: 30, role: 'list'}, limit: 1}, 'q']]),
		  when   = new Date(Date.now() - 3600000).toISOString().slice(0, 19),
		  create = Object.fromEntries(titles.map((title, i) => [i, {title: `${prefix} ${title}`, tasklistId, start: when.slice(0, 10), alerts: {1: {trigger: {when}}}}])),
		  [[, {created: made, notCreated}]] = await api.call([['Task/set', {create}, 's']]);

	// cleaned up even when some were refused
	Object.values(made || {}).forEach(task => created.push(task.id));
	expect(notCreated, 'tasks refused').toBeFalsy();
	return Object.fromEntries(titles.map((title, i) => [title, made[i].id]))
}

/** The user's core alerts of a task or another entity */
async function alertsOf(id, entity = 'Task') {
	// a get with properties needs userId (SingleOwnerEntity reads it)
	const [, [, {list}]] = await api.call([['Alert/query', {filter: {}}, 'q'],
		['Alert/get', {'#ids': {resultOf: 'q', name: 'Alert/query', path: '/ids'}, properties: ['id', 'userId', 'entity', 'entityId', 'triggerAt']}, 'g']]);

	return list.filter(a => a.entity === entity && String(a.entityId) === String(id))
}

async function openArea(page, app) {
	const mainId  = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']),
		  buttonId = await component(app, {reference: 'notificationButton'}, {rootId: mainId}),
		  panelId  = await component(app, {className: 'GO.alerts.NotificationPanel'}, {rootId: mainId});

	return {windowId, buttonId, panelId, panel: page.locator('#' + panelId)}
}

test('notifications: a due task alert under the bell; a click opens the task and dismisses it', async ({neuralLink, page}) => {
	const {open} = await dueTasks(['open']);

	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  {buttonId, panelId, panel} = await openArea(page, app),
		  item   = panel.locator('.go-notification', {hasText: `${prefix} open`});

	expect(await alertsOf(open), 'the task\'s alert on the server').toHaveLength(1);

	// the bell shows with the count once the push brings the alert
	await until(async () => {
		const {hidden, text} = await app.getComponent(buttonId, ['hidden', 'text']);
		return !hidden && Number(text) >= 1
	}, 'the bell with a count');
	await page.locator('#' + buttonId).click();
	await until(async () => !(await app.getComponent(panelId, ['hidden'])).hidden, 'the area open');

	await expect(item).toBeVisible();
	await expect(item.locator('.go-notification-icon')).toHaveText('check_circle');
	await expect(item.locator('.go-notification-time')).not.toBeEmpty();
	// an opened task keeps no alert: no Snooze on a core alert, the message itself is the link
	await expect(item).toHaveClass(/go-notification-link/);

	await item.locator('.go-notification-body').click();
	await until(async () => (await app.getComponent(panelId, ['hidden'])).hidden, 'the area closes');
	await expect.poll(() => page.evaluate(() => location.hash), 'the task opens').toContain(`task/${open}`);
	await expect.poll(async () => (await alertsOf(open)).length, {message: 'the alert destroyed on the server', timeout: 20000}).toBe(0)
});

test('notifications: × destroys one alert, the others stay', async ({neuralLink, page}) => {
	const ids = await dueTasks(['cross', 'stay']);

	await login(page);

	const app  = await neuralLink.connectToApp('go'),
		  {buttonId, panel} = await openArea(page, app),
		  mine = panel.locator('.go-notification', {hasText: prefix});

	await until(async () => !(await app.getComponent(buttonId, ['hidden'])).hidden, 'the bell');
	await page.locator('#' + buttonId).click();
	await expect(mine).toHaveCount(2);

	await mine.filter({hasText: `${prefix} cross`}).locator('.go-notification-close').click();
	await expect(mine).toHaveCount(1);
	await expect.poll(async () => (await alertsOf(ids.cross)).length, {message: 'destroyed on the server', timeout: 20000}).toBe(0);
	expect(await alertsOf(ids.stay)).toHaveLength(1)
});

// "Yes" is not clicked here: it destroys every alert of the shared test user, also ones this test didn't make. What
// "Yes" does (all but the persistent ones) is in tests/alerts.test.mjs ("Dismiss all" keeps the persistent messages).
test('notifications: "Dismiss all" asks first; "No" keeps every message and alert', async ({neuralLink, page}) => {
	const ids = await dueTasks(['all 1', 'all 2']);

	await login(page);

	const app  = await neuralLink.connectToApp('go'),
		  {buttonId, panel} = await openArea(page, app),
		  mine = panel.locator('.go-notification', {hasText: prefix});

	await until(async () => !(await app.getComponent(buttonId, ['hidden'])).hidden, 'the bell');
	await page.locator('#' + buttonId).click();
	await expect(mine).toHaveCount(2);

	const dialog = page.locator('.go-confirm-dialog');

	await panel.locator('.go-notification-panel-header button', {hasText: 'clear_all'}).click();
	await expect(dialog).toContainText('Are you sure you want to dismiss all notifications?');
	await dialog.getByRole('button', {name: 'No'}).click();
	await expect(dialog).toHaveCount(0);
	await expect(mine).toHaveCount(2);
	expect((await alertsOf(ids['all 1'])).length + (await alertsOf(ids['all 2'])).length, 'both alerts still on the server').toBe(2)
});

test('notifications: Dismiss of a task reminder destroys its alert, the other stays', async ({neuralLink, page}) => {
	const ids = await dueTasks(['keep', 'dismiss']);

	await login(page);

	const app  = await neuralLink.connectToApp('go'),
		  {buttonId, panel} = await openArea(page, app),
		  item = title => panel.locator('.go-notification', {hasText: `${prefix} ${title}`});

	await until(async () => !(await app.getComponent(buttonId, ['hidden'])).hidden, 'the bell');
	await page.locator('#' + buttonId).click();
	// a task reminder (tasks' alerts hook) has Snooze and Dismiss
	await expect(item('dismiss').getByRole('button', {name: 'Snooze'})).toBeVisible();

	await item('dismiss').getByRole('button', {name: 'Dismiss'}).click();
	await expect(item('dismiss')).toHaveCount(0);
	await expect.poll(async () => (await alertsOf(ids.dismiss)).length, {message: 'destroyed on the server', timeout: 20000}).toBe(0);
	await expect(item('keep')).toBeVisible();
	expect(await alertsOf(ids.keep), 'the other stays').toHaveLength(1)
});

test('notifications: Snooze → 10 Minutes moves the task alert 10 minutes on', async ({neuralLink, page}) => {
	const ids = await dueTasks(['snooze']);

	await login(page);

	const app  = await neuralLink.connectToApp('go'),
		  {buttonId, panel} = await openArea(page, app),
		  item = panel.locator('.go-notification', {hasText: `${prefix} snooze`}),
		  before = Date.now();

	await until(async () => !(await app.getComponent(buttonId, ['hidden'])).hidden, 'the bell');
	await page.locator('#' + buttonId).click();
	await item.getByRole('button', {name: 'Snooze'}).click();
	await page.getByText('10 Minutes', {exact: true}).click();
	await expect(item).toHaveCount(0);
	await expect.poll(async () => {
		const [alert] = await alertsOf(ids.snooze);
		return alert ? Math.round((Date.parse(alert.triggerAt) - before) / 60000) : null
	}, {message: 'triggers again in 10 minutes', timeout: 20000}).toBe(10)
});

test('notifications: the reminder of an event that started says so, the one of an ended event is not shown', async ({neuralLink, page}) => {
	const [[, {ids: [calendarId]}]] = await api.call([['Calendar/query', {filter: {permissionLevel: 30, isSubscribed: true}, limit: 1}, 'q']]),
		  at     = hours => new Date(Date.now() + hours * 3600000).toISOString().slice(0, 19),
		  // the server makes no alerts in the past: due in an hour, moved back below
		  event  = title => ({title: `${prefix} ${title}`, calendarId, start: at(-1), duration: 'PT3H', timeZone: 'Etc/UTC', alerts: {1: {trigger: {when: at(1) + 'Z'}}}}),
		  [[, {created: events, notCreated}]] = await api.call([['CalendarEvent/set', {create: {started: event('running'), ended: event('over')}}, 's']]);

	expect(notCreated, 'events refused').toBeFalsy();

	try {
		const alertOf = async id => (await alertsOf(id, 'CalendarEvent'))[0].id,
			  // both were due before the start; one expired since
			  update  = {
				  [await alertOf(events.started.id)]: {triggerAt: at(-1.25) + 'Z'},
				  [await alertOf(events.ended.id)]  : {triggerAt: at(-1.25) + 'Z', staleAt: at(-.5) + 'Z'}
			  },
			  [[, {notUpdated}]] = await api.call([['Alert/set', {update}, 'a']]);

		expect(notUpdated, 'alerts refused').toBeFalsy();

		await login(page);
		const app = await neuralLink.connectToApp('go'),
			  {buttonId, panel} = await openArea(page, app),
			  mine = panel.locator('.go-notification', {hasText: prefix});

		await until(async () => !(await app.getComponent(buttonId, ['hidden'])).hidden, 'the bell');
		await page.locator('#' + buttonId).click();
		await expect(mine).toHaveCount(1);
		await expect(mine).toContainText(`${prefix} running`);
		await expect(mine).toContainText('Started: ')
	} finally {
		await api.call([['CalendarEvent/set', {destroy: Object.values(events).map(e => e.id)}, 'd']])
	}
});
