import {component, credentials, expect, login, openModule, openSystemSettings, test} from './neuralLink.mjs';

// GO 26 main toolbar button: dp(40) high (not the dp(48) toolbar button), ▾ with a menu, primary colour when disabled
test('the Address book + is a GO 26 split button', async ({neuralLink, page}) => {
	await login(page);

	const app = await neuralLink.connectToApp('go');

	const viewId = await openModule(app, 'addressbook'),
		  id     = await component(app, {className: 'GO.button.SplitButton'}, {rootId: viewId});

	expect((await app.getComponent(id, ['ui'])).ui).toBe('primary');

	const el = page.locator('#' + id);

	await expect(el.locator('.go-split-button-arrow')).toBeVisible();

	const box = await el.boundingBox();

	const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
	process.env.SPLIT_SHOT && await el.locator('xpath=..').screenshot({path: process.env.SPLIT_SHOT});
	expect(Math.round(box.height)).toBe(Math.round(rem * 4));
	expect(box.width).toBeLessThan(64);

	process.env.SPLIT_SHOT && await el.locator('xpath=..').screenshot({path: process.env.SPLIT_SHOT});

	// disabled: the primary background stays, faded
	const enabledBg = await el.evaluate(n => getComputedStyle(n).backgroundColor);

	await app.setProperties(id, {disabled: true});
	await expect(el).toBeDisabled();

	const disabled = await el.evaluate(n => ({bg: getComputedStyle(n).backgroundColor, opacity: getComputedStyle(n).opacity}));

	expect(disabled.bg).toBe(enabledBg);
	expect(Number(disabled.opacity)).toBeLessThan(1);

	process.env.SPLIT_SHOT && await el.locator('xpath=..').screenshot({path: process.env.SPLIT_SHOT.replace('.png', '-disabled.png')});
	await app.setProperties(id, {disabled: false});
});

/**
 * Expects the GO 26 main button look on element `selector` (dp(40) high, primary background) and, with
 * NEO_SCREENSHOTS=<folder>, saves its toolbar in the light and the dark theme as <name>-light/-dark.png.
 */
async function expectMainButton(page, selector, name) {
	const el  = page.locator(selector).first(),
		  rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));

	await expect(el).toBeVisible();
	expect(Math.round((await el.boundingBox()).height)).toBe(Math.round(rem * 4));

	const primary = await page.evaluate(() => {
		const probe = document.createElement('div');

		probe.style.background = 'var(--c-primary)';
		document.body.append(probe);
		const bg = getComputedStyle(probe).backgroundColor;
		probe.remove();
		return bg
	});

	expect(await el.evaluate(n => getComputedStyle(n).backgroundColor)).toBe(primary);

	if (process.env.NEO_SCREENSHOTS) {
		for (const theme of ['light', 'dark']) {
			await page.evaluate(dark => document.body.classList.toggle('dark', dark), theme === 'dark');
			await page.waitForTimeout(300);
			await el.locator('xpath=..').screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-${theme}.png`})
		}
		await page.evaluate(() => document.body.classList.remove('dark'))
	}
}

// the other main buttons GO 26 draws as its primary main button: Users, Custom fields, Mail domains, calendar
// Resources and the Link browser
test('the other GO 26 main buttons are split buttons', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	let dialogId = await openSystemSettings(app, 'users'),
		id       = await component(app, {className: 'GO.button.SplitButton'},
			{rootId: await component(app, {className: 'GO.users.SystemSettingsUserGrid'}, {rootId: dialogId})});

	await expectMainButton(page, '#' + id, 'users');

	await app.callMethod(dialogId, 'close');

	dialogId = await openSystemSettings(app, 'customfields');
	await app.callMethod(await component(app, {className: 'GO.customfields.SystemSettingsPanel'}, {rootId: dialogId}),
		'edit', [{name: 'Contact', title: 'Contact'}]);

	const cfId = await component(app, {className: 'GO.customfields.EntityDialog'});

	await expectMainButton(page, '#' + await component(app, {className: 'GO.button.SplitButton'}, {rootId: cfId}), 'customfields');
	await app.callMethod(cfId, 'close');
	await app.callMethod(dialogId, 'close');

	const mdId = await openModule(app, 'maildomains');

	await expectMainButton(page, '#' + await component(app, {className: 'GO.button.SplitButton'}, {rootId: mdId}), 'maildomains');

	const calId = await openModule(app, 'calendar');

	await app.callMethod(await component(app, {className: 'GO.community.calendar.view.Main'}, {rootId: calId}), 'openResourcesDialog');

	const resId = await component(app, {className: 'GO.community.calendar.ResourcesDialog'});

	await expectMainButton(page, '#' + await component(app, {className: 'GO.button.SplitButton'}, {rootId: resId}), 'resources');
	await app.callMethod(resId, 'close');

	const notesId  = await openModule(app, 'notes'),
		  browseId = await component(app, {className: 'GO.links.LinkBrowserButton'}, {rootId: notesId});

	await app.callMethod(browseId, 'setEntity', ['User', 1]);
	await app.callMethod(browseId, 'handler');

	const lbId = await component(app, {className: 'GO.links.LinkBrowser'});

	// AddLinkButton is enabled once LinkBrowser has set its entity
	await expectMainButton(page, `#${lbId} .go-split-button`, 'linkbrowser');
	await app.callMethod(lbId, 'close');
});
