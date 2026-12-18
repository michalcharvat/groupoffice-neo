import {component, expect, login, openModule, test, until} from 'go-neo-e2e';
import {calendarUser, gone, pick, reloadApp, setPrefs} from './calendarHelpers.mjs';

// My account → Calendar like a user and the views following a changed preference. FEATURES.md rows 79, 220-224.
test.use({actionTimeout: 20000});

const KEYS = ['showWeekNumbers', 'showTooltips', 'showDeclined', 'multiLine', 'showCategoryColor', 'printWeekInGrid', 'weekViewGridSnap',
	'weekViewGridSize', 'startView', 'defaultDuration', 'autoAddInvitations', 'markReadAndFileAutoAdd', 'autoUpdateInvitations', 'markReadAndFileAutoUpdate'];

test('calendar: My account → Calendar saves the check boxes and selects; the archive options follow their option; the views follow multiline', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page);

	const user    = await calendarUser(page),
		  restore = await setPrefs(page, Object.fromEntries(KEYS.map(k => [k, user.prefs[k] ?? null])));

	try {
		await setPrefs(page, {multiLine: false, printWeekInGrid: false, autoAddInvitations: false, markReadAndFileAutoAdd: false, weekViewGridSnap: 15, startView: 'month', defaultDuration: 'PT1H'});
		await reloadApp(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar'),
			  cards  = await component(app, {reference: 'cards'}, {rootId: viewId});
		await app.callMethod(viewId, 'initialLoad.then');

		// row 220: avatar menu → My account → Calendar
		await page.locator('.go-header-avatar').click();
		await page.locator('.go-menu').getByText('My account', {exact: true}).click();
		const dialogId = await component(app, {className: 'GO.usersettings.UserSettingsDialog'});
		await page.locator(`#${dialogId} .neo-tab-header-button`, {hasText: /^\s*(\S+\s*)?Calendar\s*$/}).first().click();
		const panelId = await component(app, {className: 'GO.community.calendar.PreferencesPanel'}, {rootId: dialogId}),
			  panel   = page.locator('#' + panelId),
			  select  = async (name, text) => {
				  await pick(page, await component(app, {name: 'calendarPreferences.' + name}, {rootId: panelId}), text)
			  };

		// row 221: the check boxes
		await panel.getByText('Show multiline event blocks (beta)', {exact: true}).click();
		await panel.getByText('Print week and workweek in a grid with hours', {exact: true}).click();

		// row 222: the default and personal calendar show the user's
		for (const reference of ['defaultCalendar', 'personalCalendar']) {
			const id = await component(app, {reference}, {rootId: panelId});
			await until(async () => (await app.getComponent(id, ['value'])).value, reference + ' set')
		}

		// row 223: the selects
		await select('weekViewGridSnap', '30 minutes');
		await select('startView', 'Week');
		await select('defaultDuration', '2 hours');

		// row 224: the archive option shows only while its option is on
		const archiveId = await component(app, {reference: 'markReadAndFileAutoAdd'}, {rootId: panelId});
		expect((await app.getComponent(archiveId, ['hidden'])).hidden).toBe(true);
		await panel.getByText('Automatically add invitation to your calendar', {exact: true}).click();
		await until(async () => (await app.getComponent(archiveId, ['hidden'])).hidden === false, 'the archive option shown');
		await panel.getByText('Mark invitation as read and archive', {exact: true}).click();

		await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
		await gone(app, dialogId, 'My account to close');

		const saved = (await calendarUser(page)).prefs;
		expect({multiLine: saved.multiLine, printWeekInGrid: saved.printWeekInGrid, snap: Number(saved.weekViewGridSnap), startView: saved.startView,
			defaultDuration: saved.defaultDuration, autoAdd: saved.autoAddInvitations, archive: saved.markReadAndFileAutoAdd})
			.toEqual({multiLine: true, printWeekInGrid: true, snap: 30, startView: 'week', defaultDuration: 'PT2H', autoAdd: true, archive: true});

		// row 79: the views draw multiline blocks without a reload
		await until(async () => (await app.getComponent(cards, ['cls'])).cls?.includes('multiline'), 'the multiline views')
	} finally {
		await restore()
	}
});
