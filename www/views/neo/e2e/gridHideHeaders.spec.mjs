import {component, credentials, expect, login, openModule, test, until} from './neuralLink.mjs';

// GO.grid.GridPanel hideHeaders: no header row, the rows start at the top of the grid and the columns keep the widths
// they have with a header (flex, fixed). NEO_SCREENSHOTS=<folder> also saves the grid light and dark.

/**
 * The geometry of the grids with and without hideHeaders on the page
 *
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<Object[]>} {hidden, inert, gridTop, headerHeight, firstRowTop, gridWidth, dp, cellWidths}
 */
function measure(page) {
	return page.evaluate(() => [...document.querySelectorAll('.go-grid')].filter(grid => grid.offsetParent).map(grid => {
		const header = grid.querySelector('.go-grid-header'),
			  row    = grid.querySelector('.neo-grid-body .neo-grid-row'),
			  body   = grid.querySelector('.neo-grid-body');

		return {
			hidden      : !!header?.classList.contains('go-grid-headers-hidden'),
			// no keyboard focus on the invisible header buttons
			inert       : !!header?.inert,
			gridTop     : grid.getBoundingClientRect().top,
			headerHeight: header?.getBoundingClientRect().height,
			firstRowTop : row?.getBoundingClientRect().top,
			gridWidth   : body?.getBoundingClientRect().width,
			// configured widths are dp (GOUI): px per dp, 1 in Paper, less in Compact
			dp          : parseFloat(getComputedStyle(document.documentElement).fontSize) / 10,
			cellWidths  : row ? [...row.querySelectorAll('.neo-grid-cell')].map(cell => Math.round(cell.getBoundingClientRect().width)) : []
		}
	}))
}

test('grid hideHeaders: dev table demo (admin)', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/table/Table', windowId);
	await component(app, {className: 'GO.dev.demo.Table'});
	await page.locator('.go-grid:has(> * > .go-grid-headers-hidden)').scrollIntoViewIfNeeded();

	const grid = await until(async () => {
		const grid = (await measure(page)).find(grid => grid.hidden);

		// the body takes its column widths from the header a moment later
		return grid?.cellWidths.length === 2 && grid.cellWidths.every(width => width > 0) && grid
	}, 'the hideHeaders grid with sized cells');

	expect(grid.headerHeight).toBe(0);
	expect(grid.inert).toBe(true);
	// the first row sits at the top of the grid (its 1 px border above)
	expect(Math.abs(grid.firstRowTop - grid.gridTop)).toBeLessThanOrEqual(1);
	// ID is fixed at 80 dp, Title (flex) takes the rest of the body
	const idWidth = Math.round(80 * grid.dp);
	expect(Math.abs(grid.cellWidths[1] - idWidth)).toBeLessThanOrEqual(1);
	expect(grid.cellWidths[0]).toBeGreaterThan(grid.gridWidth - idWidth - 40);

	if (process.env.NEO_SCREENSHOTS) {
		for (const dark of [false, true]) {
			await page.evaluate(dark => document.body.classList.toggle('dark', dark), dark);
			await page.locator('.go-grid:has(> * > .go-grid-headers-hidden)').screenshot({path: `${process.env.NEO_SCREENSHOTS}/grid-hide-headers-${dark ? 'dark' : 'light'}.png`})
		}
		await page.evaluate(() => document.body.classList.remove('dark'))
	}
});

test('grid hideHeaders: other grids keep their header (neotest, address book)', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'addressbook');

	await app.callMethod(viewId, 'initialLoad.then');

	const grids = await until(async () => {
		const grids = await measure(page);

		return grids.length && grids.every(grid => grid.headerHeight > 0) && grids
	}, 'address book grids with a header');

	expect(grids.some(grid => grid.hidden || grid.inert)).toBe(false)
});
