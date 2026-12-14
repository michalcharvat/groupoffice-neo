import {component, expect, login, openModule, test} from './neuralLink.mjs';

// GO 26 main toolbar button: dp(36) high (not the dp(48) toolbar button), ▾ with a menu, primary colour when disabled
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
	expect(Math.round(box.height)).toBe(Math.round(rem * 3.6));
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
