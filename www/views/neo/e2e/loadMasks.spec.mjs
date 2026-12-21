import {component, credentials, expect, openSystemSettings, test, until} from './neuralLink.mjs';

/**
 * @summary Records in the page whether an element matching `selector` (a mask) was ever added; replaces the previous watch.
 */
const watchMask = (page, selector) => page.evaluate(selector => {
	window.maskWatch?.disconnect();
	window.maskSeen  = false;
	window.maskWatch = new MutationObserver(() => {
		document.querySelector(selector) && (window.maskSeen = true)
	});
	window.maskWatch.observe(document.body, {childList: true, subtree: true})
}, selector);

test('login and System settings mask while they load; no divider before the row ⋮ column', async ({neuralLink, page}) => {
	const {username, password} = credentials('admin_');

	await page.goto('/');
	await page.locator('input[name=username]').fill(username);
	await page.locator('input[name=password]').fill(password);
	await watchMask(page, 'form > .neo-load-mask');
	await page.locator('input[name=password]').press('Enter');
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
	expect(await page.evaluate(() => window.maskSeen), 'login form masked').toBe(true);

	const app = await neuralLink.connectToApp('go');

	// the shown card masks itself while it loads (GO.tab.DeferredCard)
	await watchMask(page, '.neo-dialog .go-settings-card > .neo-load-mask');
	const dialogId = await openSystemSettings(app, 'cron');

	await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: dialogId}), 'a grid');
	expect(await page.evaluate(() => window.maskSeen), 'settings dialog masked while loading').toBe(true);
	await expect(page.locator(`#${dialogId} .neo-load-mask`)).toHaveCount(0, {timeout: 30000});

	await app.callMethod(dialogId, 'showCard', ['users']);

	const cell = page.locator(`#${dialogId} .go-grid .neo-grid-cell.neo-locked-end-first-column`).first();

	await expect(cell).toBeAttached();
	expect(await cell.evaluate(el => getComputedStyle(el).borderLeftWidth)).toBe('0px')
});
