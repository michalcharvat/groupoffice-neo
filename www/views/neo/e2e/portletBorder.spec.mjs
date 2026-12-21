import {cleanUp, credentials, ensureModule, expect, jmap, login, openModule, test} from 'go-neo-e2e';

// The portlet card's border (go/shared/_portlet.scss) on the start page and on an sf/dashboard widget.
// NEO_SCREENSHOTS=<folder> also saves both in the light, dark and compact theme.

const name = `e2e portlet border ${Date.now()}`;

/**
 * @summary Checks the card's computed border in the light, dark and compact theme: 1px in the theme's colour, no second line.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} card
 * @param {String} shot screenshot name
 */
async function expectBorder(page, card, shot) {
	await expect(card).toBeVisible();

	for (const [theme, dark, compact] of [['light', false, false], ['dark', true, false], ['compact', false, true]]) {
		await page.evaluate(([dark, compact]) => {
			document.body.classList.toggle('dark', dark);
			document.documentElement.classList.toggle('compact', compact)
		}, [dark, compact]);

		const style = await card.evaluate(node => {
			const probe = document.createElement('div');

			probe.style.color = 'var(--fg-divider)';
			document.body.append(probe);

			const divider = getComputedStyle(probe).color,
				  {borderBottomColor, borderLeftColor, borderRightColor, borderTopColor, borderBottomStyle, borderLeftStyle,
				   borderRightStyle, borderTopStyle, borderBottomWidth, borderLeftWidth, borderRightWidth, borderTopWidth,
				   boxShadow, outlineStyle} = getComputedStyle(node);

			probe.remove();

			return {
				divider,
				colors : [...new Set([borderTopColor, borderRightColor, borderBottomColor, borderLeftColor])],
				styles : [...new Set([borderTopStyle, borderRightStyle, borderBottomStyle, borderLeftStyle])],
				widths : [...new Set([borderTopWidth, borderRightWidth, borderBottomWidth, borderLeftWidth])],
				header : ['Top', 'Right', 'Left'].map(side => getComputedStyle(node.querySelector('.go-portlet-header'))[`border${side}Width`]),
				outline: outlineStyle,
				shadow : boxShadow !== 'none'
			}
		});

		expect(style, theme).toEqual({
			divider: style.divider,
			colors : [style.divider],
			styles : ['solid'],
			widths : ['1px'],
			header : ['0px', '0px', '0px'], // no second line beside the card's
			outline: 'none',
			shadow : !compact
		});

		process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${shot}-${theme}.png`})
	}
}

test('start page: a portlet has a border', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));
	await openModule(await neuralLink.connectToApp('go'), 'summary');

	const card = page.locator('.go-portlet:visible').first();

	await expectBorder(page, card, 'portlet-start-page');

	// the header's line above the body goes with the body
	expect(await card.evaluate(node => [false, true].map(collapsed => {
		node.classList.toggle('go-portlet-collapsed', collapsed);
		return getComputedStyle(node.querySelector('.go-portlet-header')).borderBottomWidth
	}))).toEqual(['1px', '0px'])
});

test('sf/dashboard: a widget has the portlet border', async ({baseURL, neuralLink, page}) => {
	const installed = await ensureModule(baseURL, 'sf', 'dashboard').catch(() => null);

	test.skip(!installed, 'needs sf/dashboard, a separate checkout');

	await login(page, credentials('admin_'));

	try {
		const [[, {created}]] = await jmap(page, [['DashboardBoard/set', {create: {b: {name, spacing: 'normal', widgets: [
			{type: 'text', title: 'Notes', x: 0, y: 0, w: 4, h: 2, options: {text: 'Hello'}},
			{type: 'text', title: 'More', x: 4, y: 0, w: 4, h: 2, options: {text: 'World'}}
		]}}}, 'b']]);

		await openModule(await neuralLink.connectToApp('go'), 'dashboard/board/' + created.b.id);
		await expectBorder(page, page.locator('.sf-dashboard-widget.go-portlet:visible').first(), 'portlet-dashboard')
	} finally {
		await cleanUp(page, 'DashboardBoard', 'name', name)
	}
});
