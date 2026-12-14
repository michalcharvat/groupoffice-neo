import {component, credentials, expect, login, openSystemSettings, records, test, until} from './neuralLink.mjs';

/**
 * @summary Opacity of the first `selector` in the page.
 */
const opacity = (page, selector) => page.locator(selector).first().evaluate(el => getComputedStyle(el).opacity);

test('row ⋮ menus and action buttons: one rule, shown on the hovered, selected or focused row only', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'cron');

	// GridPanel.css (disabled dimming) loads with the first grid
	await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: dialogId}), 'a grid');

	// the markup of the row kinds that render them: grid row, list / tree / NavGrid item, hand-made li (calendar)
	await page.evaluate(() => {
		const box = document.createElement('div');

		box.id        = 'rowMenuTest';
		box.className = 'neo-theme-go';
		// above the settings dialog and its mask
		box.style.cssText = 'position: fixed; bottom: 0; right: 0; z-index: 2147483647; background: #fff';
		box.innerHTML = `
			<div class="go-grid"><div class="neo-grid-row" id="rmGrid"><button class="go-row-action">x</button><button class="go-row-action" disabled id="rmDisabled">y</button><i class="go-row-menu">more_vert</i></div></div>
			<ul><li class="neo-list-item" id="rmList"><span>item</span><i class="go-row-menu">more_vert</i></li></ul>
			<ul><li id="rmLi"><span>row</span><i class="go-row-menu">more_vert</i></li></ul>`;
		document.body.append(box)
	});

	for (const id of ['rmGrid', 'rmList', 'rmLi']) {
		expect(await opacity(page, `#${id} .go-row-menu`), `${id} at rest`).toBe('0');
		await page.hover(`#${id}`);
		expect(await opacity(page, `#${id} .go-row-menu`), `${id} hovered`).toBe('1');
		await page.mouse.move(0, 0);
	}

	expect(await opacity(page, '#rmGrid .go-row-action')).toBe('0');
	expect(await opacity(page, '#rmDisabled'), 'a disabled action at rest').toBe('0');
	await page.hover('#rmGrid');
	// the shown row keeps the dimming of a disabled action (GridPanel.scss), not opacity 1
	expect(Number(await opacity(page, '#rmDisabled')), 'a disabled action hovered').toBeLessThan(1);
	await page.mouse.move(0, 0);

	// selected (neo and hand-made rows) and keyboard focus show them too
	await page.evaluate(() => {
		document.getElementById('rmList').classList.add('neo-selected');
		document.getElementById('rmLi').classList.add('selected');
		document.querySelector('#rmGrid .go-row-action').focus()
	});

	for (const sel of ['#rmList .go-row-menu', '#rmLi .go-row-menu', '#rmGrid .go-row-action']) {
		expect(await opacity(page, sel), sel).toBe('1');
	}

	await page.evaluate(() => document.getElementById('rowMenuTest').remove());
	await app.callMethod(dialogId, 'close', [false])
});

test('row ⋮ menus: a real grid (System settings, cron) hides them until the row is hovered', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'cron'),
		  panelId  = await until(() => component(app, {className: 'GO.cron.SystemSettingsCronGrid'}, {rootId: dialogId}), 'the cron card'),
		  gridId   = await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: panelId}), 'its grid');

	await until(async () => (await records(app, gridId)).length > 1, 'two cron jobs');

	const rows = page.locator(`#${gridId} .go-actiontable-row`);

	await rows.nth(0).hover();
	expect(await rows.nth(0).locator('.go-row-action').last().evaluate(el => getComputedStyle(el).opacity)).toBe('1');
	expect(await rows.nth(1).locator('.go-row-action').last().evaluate(el => getComputedStyle(el).opacity)).toBe('0');

	await app.callMethod(dialogId, 'close', [false])
});
