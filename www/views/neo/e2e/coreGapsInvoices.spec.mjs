import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// Core pieces the amd invoices neo port asked for, on their dev demos (admins, debug) and the e-mail message window:
// CheckColumn headerCheck, CheckboxSelectionModel, multi-line TextPrompt, iconListHtml(), MessagePanel setMessage().
// NEO_SCREENSHOTS=<folder> also saves each piece in the light and the dark theme.

/**
 * @param {import('@playwright/test').Page} page
 * @param {String} selector
 * @param {String} name file name without extension
 */
async function shots(page, selector, name) {
	if (!process.env.NEO_SCREENSHOTS) {
		return
	}

	const target = page.locator(selector);

	await target.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-light.png`});
	await page.evaluate(() => document.body.classList.add('dark'));
	await target.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-dark.png`});
	await page.evaluate(() => document.body.classList.remove('dark'))
}

test('header check all, check box selection, multi-line prompt, icon list, setMessage', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	// CheckColumn headerCheck: rows 1 and 3 get checked (row 4 is disabled, row 2 was), then all cleared
	await app.setRoute('dev/table/CellEditing', windowId);

	const cellDemo = await component(app, {className: 'GO.dev.demo.CellEditing'}),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: cellDemo}),
		  log      = async () => (await app.getComponent(await component(app, {reference: 'output'}, {rootId: cellDemo}), ['html'])).html,
		  done     = async () => (await app.callMethod(gridId, 'getCellValues', [{dataFields: ['done'], mode: 'raw'}])).map(row => row[0]),
		  header   = page.locator(`#${gridId} .neo-grid-header-button .go-check-column`);

	await until(async () => await header.count() === 1, 'the header check box');
	await header.click();
	await until(async () => (await done()).join() === 'true,true,true,true', 'every row checked');
	expect(await log()).toContain('afterEdit #1 done: false → true');
	await until(async () => await header.textContent() === 'check_box', 'header box checked');
	await header.click();
	// the disabled row 4 keeps its value
	await until(async () => (await done()).join() === 'false,false,false,true', 'rows cleared');
	await until(async () => await header.textContent() === 'check_box_outline_blank', 'header box cleared');

	// CheckboxSelectionModel: a click toggles a row and keeps the others, the header box selects all or none
	const pickId  = await component(app, {reference: 'pickGrid'}, {rootId: cellDemo}),
		  rows    = page.locator(`#${pickId} .neo-grid-row`),
		  checked = () => page.locator(`#${pickId} .neo-grid-row.neo-selected`).count(),
		  pickAll = page.locator(`#${pickId} .neo-grid-header-button .go-check-column`);

	// the header box fits a 48 px column (the invoices dialogs' width) whole, over the rows' boxes, also as the last column
	// next to the ⋮: light, dark, compact
	for (const [dark, compact] of [[false, false], [true, false], [false, true]]) {
		await page.evaluate(([dark, compact]) => {
			document.body.classList.toggle('dark', dark);
			document.documentElement.classList.toggle('compact', compact)
		}, [dark, compact]);

		for (const box of [pickAll, header]) {
			const fit = await box.evaluate(icon => {
				const button  = icon.closest('.neo-grid-header-button').getBoundingClientRect(),
					  // the text span clips (overflow hidden)
					  text    = icon.parentElement.getBoundingClientRect(),
					  row     = icon.closest('.neo-grid-container').querySelector('.neo-grid-row .go-check-column'),
					  rect    = icon.getBoundingClientRect();

				return {width: button.width, inText: rect.left >= text.left - .5 && rect.right <= text.right + .5,
					// next to the ⋮ of the last column its element may cover the box's edge, not its middle
					clickable: (hit => !hit.closest('.go-grid-header-trigger') && hit.closest('.neo-grid-header-button') === icon.closest('.neo-grid-header-button'))
						(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)),
					// the same place in its header as the rows' box in its cell
					offset: (rect.left - button.left) - (row.getBoundingClientRect().left - row.parentElement.getBoundingClientRect().left)}
			}), info = JSON.stringify(fit);

			expect(fit.width, info).toBe(48);
			expect(fit.inText, info).toBe(true);
			expect(fit.clickable, info).toBe(true);
			expect(Math.abs(fit.offset), info).toBeLessThanOrEqual(1)
		}
	}
	await page.evaluate(() => {
		document.body.classList.remove('dark');
		document.documentElement.classList.remove('compact')
	});

	await rows.nth(0).click();
	await rows.nth(2).click();
	await until(async () => await checked() === 2, 'two rows selected');
	await rows.nth(0).click();
	await until(async () => await checked() === 1, 'a second click clears a row');
	await pickAll.click();
	await until(async () => await checked() === 3, 'the header box selects every row');
	await until(async () => await pickAll.textContent() === 'check_box', 'header box checked');
	await shots(page, `#${pickId}`, 'checkbox-selection');
	await pickAll.click();
	await until(async () => await checked() === 0, 'the header box clears them');
	await shots(page, `#${gridId}`, 'header-check');

	// TextPrompt multiline: Enter adds a line, OK answers both lines
	await app.setRoute('dev/window', windowId);
	await page.getByRole('button', {name: 'Multi-line prompt'}).click();

	const area = page.locator('.go-text-prompt textarea');

	await area.waitFor();
	await area.fill('first');
	await area.press('Enter');
	await area.pressSequentially('second');
	await shots(page, '.go-text-prompt', 'multiline-prompt');
	await page.locator('.go-text-prompt').getByRole('button', {name: 'Ok'}).click();

	const winDemo = await component(app, {className: 'GO.dev.demo.Window'});

	await until(async () => (await app.getComponent(await component(app, {reference: 'output'}, {rootId: winDemo}), ['html'])).html
		.includes('first\\nsecond'), 'the answer keeps both lines');

	// iconListHtml() on the detail grid demo
	await app.setRoute('dev/detailgrid', windowId);
	await page.locator('.go-detail-icons').waitFor();
	expect(await page.locator('.go-detail-icon-row').count()).toBe(4);
	expect(await page.locator('.go-detail-icon-row label').first().textContent()).toBe('Bank transfer · INV-2026-0042');
	await shots(page, '.go-detail-icons', 'icon-list');

	await messageData(app, page, windowId, 'message-data')
});

// the Dev demos are for administrators; a user without admin rights sees setMessage() in the e-mail module's window
test('setMessage as a user', async ({neuralLink, page}) => {
	await login(page, credentials());

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await messageData(app, page, windowId, 'message-data-user')
});

/**
 * @summary MessagePanel setMessage(): data another module has, read only in the e-mail message window.
 * @param {Object} app neural link app
 * @param {import('@playwright/test').Page} page
 * @param {String} windowId
 * @param {String} shot screenshot name
 */
async function messageData(app, page, windowId, shot) {
	await app.setRoute('email', windowId);
	await component(app, {className: 'GO.legacy.email.view.Main'});

	const dialogId = (await app.createInstance({className: 'GO.legacy.email.message.MessageDialog', config: {appName: 'go', windowId}})).id,
		  panelId  = await component(app, {className: 'GO.legacy.email.message.MessagePanel'}, {rootId: dialogId});

	await app.callMethod(panelId, 'setMessage', [{subject: 'Invoice 2026-42', from: 'Supplier', sender: 'billing@example.com',
		to: [{email: 'me@example.com', personal: 'Me'}], htmlbody: '<p>Please find the invoice attached.</p>', attachments: []}]);
	await until(async () => (await page.locator(`#${dialogId}`).textContent()).includes('Please find the invoice attached.'), 'the body');
	expect(await page.locator(`#${dialogId}`).textContent()).toContain('Invoice 2026-42');
	await shots(page, `#${dialogId}`, shot);
	await app.callMethod(dialogId, 'close')
}
