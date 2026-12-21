import {attachPageSharedAppWorker, component, credentials, expect, jmap, login, openSystemSettings, test, until} from './neuralLink.mjs';
import {domQuiet, openCard, settingsReady} from './settingsHelpers.mjs';

// System settings loads only the card that shows (GO.tab.DeferredCard): the others are imported, created and loaded
// on their first activation, and Save saves only the cards that were opened.

// the panel classes of the core cards, in card order
const CORE_PANELS = ['GO.systemsettings.GeneralPanel', 'GO.systemsettings.AppearancePanel', 'GO.systemsettings.NotificationsPanel',
	'GO.systemsettings.AuthenticationPanel', 'GO.systemsettings.SearchPanel', 'GO.users.SystemSettingsUserGrid',
	'GO.groups.SystemSettingsGroupGrid', 'GO.customfields.SystemSettingsPanel', 'GO.defaultpermissions.DefaultPermissionsPanel',
	'GO.modules.SystemSettingsModuleGrid', 'GO.tools.SystemSettingsTools', 'GO.oauth.SystemSettingsPanel', 'GO.cron.SystemSettingsCronGrid'];

const HISTORY_PANEL = 'GO.community.history.view.SystemSettingsPanel';

/**
 * Logs in as the administrator and records the JMAP method calls the App worker sends (the SharedWorker's requests
 * pass no page or context event)
 * @returns {Promise<{app: Object, calls: Function, clear: Function}>} calls(): [[method, args], ...] since clear()
 */
async function loginRecording({browser, neuralLink, page}) {
	await login(page, credentials('admin_'));

	const worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	await worker.evaluate(() => {
		const fetch = globalThis.fetch;

		globalThis.e2eJmapCalls = [];
		globalThis.fetch = (input, init) => {
			if (/\/api\/jmap\.php/.test(String(input?.url || input)) && typeof init?.body === 'string') {
				try {
					JSON.parse(init.body).forEach(([method, args]) => globalThis.e2eJmapCalls.push([method, args]))
				} catch (e) {}
			}

			return fetch(input, init)
		}
	});

	return {
		app  : await neuralLink.connectToApp('go'),
		calls: () => worker.evaluate(() => globalThis.e2eJmapCalls),
		clear: () => worker.evaluate(() => globalThis.e2eJmapCalls = [])
	}
}

/**
 * @param {Object} app
 * @param {String} dialogId
 * @param {String[]} classNames
 * @returns {Promise<String[]>} the classes of which the dialog holds a component
 */
async function present(app, dialogId, classNames) {
	const found = [];

	for (const className of classNames) {
		(await app.callMethod(dialogId, 'down', [{className}]))?.id && found.push(className)
	}

	return found
}

/**
 * @param {Array[]} calls
 * @returns {String[]} the modules the Module/query calls asked for (each settings card asks for its own)
 */
const queriedModules = calls => calls.filter(([method]) => method === 'Module/query').map(([, args]) => args.filter?.name);

test('opening System settings loads only the first card, a click loads the next one', async ({browser, neuralLink, page}) => {
	const {app, calls, clear} = await loginRecording({browser, neuralLink, page});

	await clear();

	const dialogId = await openSystemSettings(app);

	await settingsReady(app, dialogId);

	// only the General card's panel exists, and only it asked the server for its settings
	expect(await present(app, dialogId, [...CORE_PANELS, HISTORY_PANEL])).toEqual(['GO.systemsettings.GeneralPanel']);
	expect(queriedModules(await calls())).toEqual(['core']);
	// the shown card in the address (its cardChange reached the opener)
	await expect(page).toHaveURL(/#systemsettings\/general$/);
	expect((await calls()).map(([method]) => method)).not.toContain('User/query');

	// the list still names every card
	const cardsId = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId});

	await expect(page.locator(`#${cardsId} > .neo-tab-header-toolbar`).getByText('History', {exact: true})).toBeVisible();

	await clear();
	await openCard(page, app, dialogId, 'Users', 'GO.users.SystemSettingsUserGrid');
	await until(async () => (await calls()).some(([method]) => method === 'User/query'), 'the user grid loads');

	expect(await present(app, dialogId, CORE_PANELS)).toEqual(['GO.systemsettings.GeneralPanel', 'GO.users.SystemSettingsUserGrid']);

	// back to General: it was loaded already
	await clear();
	await page.locator(`#${cardsId} > .neo-tab-header-toolbar`).getByText('General', {exact: true}).click();
	await expect(page).toHaveURL(/#systemsettings\/general$/);
	expect(queriedModules(await calls())).toEqual([]);

	await app.callMethod(dialogId, 'close')
});

test('a link to a module card loads only that card', async ({browser, neuralLink, page}) => {
	const {app, calls, clear} = await loginRecording({browser, neuralLink, page});

	await clear();

	const dialogId = await openSystemSettings(app, 'history');

	await settingsReady(app, dialogId);
	await until(async () => queriedModules(await calls()).includes('history'), 'the History card loads');

	expect(await present(app, dialogId, [...CORE_PANELS, HISTORY_PANEL])).toEqual([HISTORY_PANEL]);
	expect(queriedModules(await calls())).toEqual(['history']);
	await expect(page).toHaveURL(/#systemsettings\/community-history$/);

	await app.callMethod(dialogId, 'close')
});

test('Save after opening two cards saves both, and no card that was not opened', async ({browser, neuralLink, page}) => {
	const {app, calls, clear} = await loginRecording({browser, neuralLink, page});

	const modules = async () => {
			  const [[, {list}]] = await jmap(page, [['Module/get', {properties: ['id', 'name', 'package', 'settings']}, 'g']]),
					find         = name => list.find(m => m.name === name);

			  return {core: find('core'), history: find('history')}
		  },
		  before  = await modules(),
		  timeout = Number(before.core.settings.smtpTimeout || 0) + 3,
		  days    = Number(before.history.settings.deleteAfterDays || 0) + 7;

	try {
		// cards without reloadOnSave: the page stays after the save
		const dialogId  = await openSystemSettings(app, 'notifications'),
			  saveId    = await settingsReady(app, dialogId),
			  smtpId    = await until(() => component(app, {className: 'GO.systemsettings.NotificationsPanel'}, {rootId: dialogId}), 'the Notifications card'),
			  timeoutId = await component(app, {name: 'settings.smtpTimeout'}, {rootId: smtpId});

		await until(async () => (await app.getComponent(smtpId, ['currentId'])).currentId, 'the Notifications card loaded');
		await domQuiet(page, dialogId);
		// the loaded value is in the input: typing can't be overwritten by it any more
		await expect(page.locator(`#${timeoutId} input`)).toHaveValue(String(before.core.settings.smtpTimeout));
		await page.locator(`#${timeoutId} input`).fill(String(timeout));

		const historyId = await openCard(page, app, dialogId, 'History', HISTORY_PANEL),
			  daysId    = await component(app, {name: 'settings.deleteAfterDays'}, {rootId: historyId});

		await until(async () => (await app.getComponent(historyId, ['currentId'])).currentId, 'the History card loaded');
		await page.locator(`#${daysId} input`).fill(String(days));

		await clear();
		await page.locator('#' + saveId).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save');

		// one Module/set per opened card: the core (Notifications) and History, none for General or any other card
		const updated = (await calls()).filter(([method]) => method === 'Module/set').flatMap(([, args]) => Object.keys(args.update || {}));

		expect(updated.sort()).toEqual([String(before.core.id), String(before.history.id)].sort());

		const after = await modules();

		expect(Number(after.core.settings.smtpTimeout)).toBe(timeout);
		expect(Number(after.history.settings.deleteAfterDays)).toBe(days)
	} finally {
		await jmap(page, [['Module/set', {update: {
			[before.core.id]   : {settings: {smtpTimeout: before.core.settings.smtpTimeout}},
			[before.history.id]: {settings: {deleteAfterDays: before.history.settings.deleteAfterDays}}
		}}, 's']])
	}
});
