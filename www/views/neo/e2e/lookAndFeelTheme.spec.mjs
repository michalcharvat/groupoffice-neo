import {component, confirm, expect, jmap, login, openMyAccount, test, until} from './neuralLink.mjs';

// My account → Look & feel (src/Preferences.mjs): the theme and colour scheme show live in the page and go back on
// Cancel; "Reset windows and grids" removes the stored component state here and on the server.

/**
 * The page's theme classes: html.compact (Compact), body light / dark / system (+ dark)
 * @param {import('@playwright/test').Page} page
 */
const themeClasses = page => page.evaluate(() => ({
	compact: document.documentElement.classList.contains('compact'),
	// "system" first: in a dark OS it comes with "dark" (src/main/addon/Preferences.mjs)
	scheme : ['system', 'light', 'dark'].find(c => document.body.classList.contains(c)) || null,
	dark   : document.body.classList.contains('dark')
}));

/**
 * Opens My account on Look & feel
 * @returns {Promise<{dialogId: String, panelId: String}>}
 */
async function lookAndFeel(app, page) {
	const dialogId = await openMyAccount(app),
		  panelId  = await component(app, {className: 'GO.usersettings.LookAndFeelPanel'}, {rootId: dialogId});

	await page.locator('#' + dialogId + ' .neo-tab-header-button', {hasText: /Look/}).click();
	// onLoad() put the saved scheme into the hidden field
	await until(async () => (await app.getComponent(await component(app, {reference: 'colorScheme'}, {rootId: panelId}), ['value'])).value, 'the saved colour scheme');

	return {dialogId, panelId}
}

test('Look & feel: the theme and colour scheme preview live and Cancel puts the saved ones back', async ({neuralLink, page}) => {
	await login(page);

	const app                 = await neuralLink.connectToApp('go'),
		  {userId}            = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [userId], properties: ['id', 'theme', 'themeColorScheme']}, 'u']]),
		  saved               = {compact: user.theme === 'Compact', scheme: user.themeColorScheme},
		  other               = saved.scheme === 'dark' ? 'light' : 'dark',
		  savedDark           = (await themeClasses(page)).dark,
		  {dialogId, panelId} = await lookAndFeel(app, page);

	expect(await themeClasses(page)).toMatchObject(saved);
	expect(savedDark).toBe(saved.scheme === 'dark' || (saved.scheme === 'system' && await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)));

	// the other colour scheme's button
	await page.locator('#' + await component(app, {reference: 'scheme-' + other}, {rootId: panelId})).click();
	await until(async () => (await themeClasses(page)).scheme === other, `body.${other} while previewing`);
	expect((await themeClasses(page)).dark).toBe(other === 'dark');

	// the other theme
	await app.setProperties(await component(app, {name: 'theme'}, {rootId: panelId}), {value: saved.compact ? 'Paper' : 'Compact'});
	await until(async () => (await themeClasses(page)).compact !== saved.compact, 'html.compact follows the theme');

	// Cancel, then "discard your changes?": nothing was saved, the page shows the saved theme again
	await page.locator('#' + dialogId + ' .go-dialog-buttons .neo-button', {hasText: 'Cancel'}).click();
	await confirm(app);
	await expect(page.locator('#' + dialogId)).toBeHidden();
	await until(async () => {
		const now = await themeClasses(page);
		return now.scheme === saved.scheme && now.compact === saved.compact && now.dark === savedDark
	}, 'the saved theme back after Cancel');

	const [[, {list: [after]}]] = await jmap(page, [['User/get', {ids: [user.id], properties: ['theme', 'themeColorScheme']}, 'u']]);

	expect(after).toMatchObject({theme: user.theme, themeColorScheme: user.themeColorScheme})
});

test('Look & feel: "Reset windows and grids" removes the stored state of the user, here and on the server', async ({neuralLink, page}) => {
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  name     = 'e2eResetState' + Date.now();

	// the user's own state, put back after the reset (also when the test fails)
	const [[, {state: before}]] = await jmap(page, [['core/Webclient/getState', {}, 's']]);

	try {
		await resetAndCheck(app, page, userId, name)
	} finally {
		// after the reloaded page's own delayed saves (src/State.mjs SERVER_DELAY)
		await page.waitForTimeout(2500);

		const names = Object.keys(before);

		// the server takes 100 names per call (ClientState::MAX_PER_CALL)
		for (let i = 0; i < names.length; i += 100) {
			await jmap(page, [['core/Webclient/saveState', {state: Object.fromEntries(names.slice(i, i + 100).map(n => [n, before[n]]))}, 's']])
		}

		await jmap(page, [['core/Webclient/saveState', {state: {[name]: null}}, 's']])
	}
});

/**
 * A state on the server and its local copies (src/State.mjs: per user "state-user-<id>-<name>", else "state-<name>"),
 * then "Reset windows and grids": all of them go, another user's local copy stays
 */
async function resetAndCheck(app, page, userId, name) {
	await jmap(page, [['core/Webclient/saveState', {state: {[name]: '{"width":300}'}}, 's']]);
	const [[, session]] = await jmap(page, [['core/Webclient/getState', {}, 's']]);
	expect(session.state[name]).toBe('{"width":300}');

	await page.evaluate(([key, id]) => {
		localStorage.setItem('state-' + key, '{"local":1}');
		localStorage.setItem(`state-user-${id}-` + key, '{"width":300}');
		localStorage.setItem('state-user-99999-' + key, '{"otherUser":1}')
	}, [name, userId]);

	const {panelId} = await lookAndFeel(app, page);

	await page.locator('#' + panelId + ' .go-usersettings-reset').click();
	const reload = page.waitForEvent('load');
	await confirm(app);
	await reload;
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

	const [[, sessionAfter]] = await jmap(page, [['core/Webclient/getState', {}, 's']]),
		  local              = await page.evaluate(([key, id]) => ({
			  plain: localStorage.getItem('state-' + key),
			  mine : localStorage.getItem(`state-user-${id}-` + key),
			  other: localStorage.getItem('state-user-99999-' + key)
		  }), [name, userId]);

	expect(sessionAfter.state[name]).toBeUndefined();
	// this origin's own state goes; another user's per-user copy stays theirs
	expect(local).toEqual({plain: null, mine: null, other: '{"otherUser":1}'});

	await page.evaluate(key => localStorage.removeItem('state-user-99999-' + key), name)
}
