import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GOUI table gaps on the dev demos: shift + arrow keys grow and shrink a range (RowSelect), a right click on a row's
// selection box opens Select all / Select none / Deselect others (checkboxselectcolumn), the GOUI datecolumn smart
// date with the full date-time as title and '-' when empty (GO.grid.DateColumn smartDate).

/**
 * The selection of a grid's rows: true per row, in order
 * @param {import('@playwright/test').Page} page
 * @param {String} gridId
 * @returns {Promise<Boolean[]>}
 */
function selected(page, gridId) {
	return page.locator(`#${gridId} .neo-grid-body .neo-grid-row`).evaluateAll(rows => rows.map(row => row.classList.contains('neo-selected')))
}

/**
 * Waits until the grid's selection is this one
 * @param {import('@playwright/test').Page} page
 * @param {String} gridId
 * @param {Boolean[]} expected
 * @param {String} message
 */
async function expectSelection(page, gridId, expected, message) {
	await until(async () => JSON.stringify(await selected(page, gridId)) === JSON.stringify(expected), message);
}

/**
 * Opens a dev demo and returns its id
 * @param {Object} app
 * @param {String} route
 * @param {String} className
 * @returns {Promise<String>}
 */
async function openDemo(app, route, className) {
	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute(route, windowId);
	return component(app, {className})
}

test('CheckboxSelectionModel grid: shift + arrow range, right click menu on the selection box (dev demo)', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  demoId = await openDemo(app, 'dev/table/CellEditing', 'GO.dev.demo.CellEditing'),
		  gridId = await component(app, {reference: 'pickGrid'}, {rootId: demoId}),
		  rows   = page.locator(`#${gridId} .neo-grid-body .neo-grid-row`);

	await rows.first().scrollIntoViewIfNeeded();
	await until(async () => await rows.count() === 3, 'the three rows');

	// a click on the name selects the first row, shift + Down twice the range to the third, shift + Up shrinks it
	await rows.nth(0).getByText('Bolts', {exact: true}).click();
	await expectSelection(page, gridId, [true, false, false], 'the first row');
	await page.keyboard.press('Shift+ArrowDown');
	await page.keyboard.press('Shift+ArrowDown');
	await expectSelection(page, gridId, [true, true, true], 'shift + Down grows the range');
	await page.keyboard.press('Shift+ArrowUp');
	await expectSelection(page, gridId, [true, true, false], 'shift + Up shrinks it');

	// right click on the second row's box: the selection menu, not the browser's
	const menu = page.locator('.neo-menu-list, .go-menu-list').filter({hasText: 'Deselect others'}).last();

	await rows.nth(1).locator('.go-check-selection-cell').click({button: 'right'});
	await expect(menu).toBeVisible();
	await expect(menu).toContainText('Select all');
	await expect(menu).toContainText('Select none');
	await menu.getByText('Select all', {exact: true}).click();
	await expectSelection(page, gridId, [true, true, true], 'Select all');

	await rows.nth(1).locator('.go-check-selection-cell').click({button: 'right'});
	await menu.getByText('Deselect others', {exact: true}).click();
	await expectSelection(page, gridId, [false, true, false], 'Deselect others keeps the clicked row');

	await rows.nth(1).locator('.go-check-selection-cell').click({button: 'right'});
	await menu.getByText('Select none', {exact: true}).click();
	await expectSelection(page, gridId, [false, false, false], 'Select none')
});

test('datecolumn smartDate: smart date without the time, full date-time as title, "-" when empty (dev demo)', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  demoId = await openDemo(app, 'dev/format', 'GO.dev.demo.Format'),
		  gridId = await component(app, {className: 'GO.grid.GridPanel'}, {rootId: demoId});

	await page.locator(`#${gridId}`).scrollIntoViewIfNeeded();

	const values = await until(async () => {
		const list = await page.locator(`#${gridId} .neo-grid-body .neo-grid-row`).evaluateAll(rows => rows.map(row => {
			const cells = [...row.querySelectorAll('.neo-grid-cell')],
				  // the third column: createdAt, dueDate, smart
				  cell  = cells[2];

			return {text: cell?.textContent.trim(), title: cell?.querySelector('span')?.title || ''}
		}));

		return list.length === 3 && list[0].text ? list : null
	}, 'the smartDate cells');

	// an hour ago: Today (or Yesterday just after midnight), never a time; the title is the full date-time
	expect(['Today', 'Yesterday']).toContain(values[0].text);
	expect(values[0].title).toMatch(/\d{1,2}:\d{2}/);
	expect(values[1].text).not.toMatch(/\d{1,2}:\d{2}/);
	expect(values[1].title).toMatch(/\d{1,2}:\d{2}/);
	expect(values[2].text).toBe('-')
});
