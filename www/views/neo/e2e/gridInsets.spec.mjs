import {component, credentials, expect, login, openModule, test, until} from './neuralLink.mjs';

// GO.grid.GridPanel: each column header starts its text where its cells start theirs (the same inset, dp(8), dp(16) on
// the first column, dp(16) at the right of a region's last), a right aligned one ends it where they end theirs, a
// centred one centres it with them, and it sits over its cells, in the normal and the compact density.
// NEO_SCREENSHOTS=<folder> also saves the grids light and dark in both densities.

/**
 * Every visible header of the visible grids against its column's cells (paired by aria-colindex, over all regions): the
 * column's left edge, the start of its content box (the text start of a left aligned column) and, when unsorted (the
 * sort glyph then takes room), the end of a right aligned column's text or the middle of a centred one's.
 *
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<Object[]>} one entry per header with the differences in px (textEnd, textMiddle, summaryInset null: not measured)
 */
function measure(page) {
	return page.evaluate(() => [...document.querySelectorAll('.go-grid')].filter(grid => grid.offsetParent).flatMap(grid => {
		const start = el => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft),
			  // the horizontal extent of an element's text, null without text
			  text  = el => {
				  const range = document.createRange();

				  range.selectNodeContents(el);

				  const rects = [...range.getClientRects()].filter(rect => rect.width);

				  return rects.length ? {left: Math.min(...rects.map(rect => rect.left)), right: Math.max(...rects.map(rect => rect.right))} : null
			  },
			  // rendered cells with a size (a collapsed group's first row shows only its header), by column
			  cells = Object.groupBy([...grid.querySelectorAll('.neo-grid-body .neo-grid-row > .neo-grid-cell[aria-colindex]')]
				  .filter(cell => cell.offsetWidth), cell => cell.getAttribute('aria-colindex'));

		return [...grid.querySelectorAll('.neo-grid-header-toolbar .neo-grid-header-button')].flatMap(header => {
			const index  = header.closest('[aria-colindex]')?.getAttribute('aria-colindex'),
				  column = cells[index],
				  label  = header.querySelector('.neo-button-text');

			// hidden, or a column neo does not render (out of the visible range)
			if (!header.offsetWidth || !column) {
				return []
			}

			const cell   = column[0],
				  left   = header.getBoundingClientRect().left,
				  // the ⋮ of a row menu column (no text) is centred over the row's icon (HeaderButton.scss)
				  result = {grid: grid.id, header: label?.textContent, edge: cell.getBoundingClientRect().left - left,
					  inset: header.matches('.no-text') ? 0 : start(cell) - start(header), textEnd: null, textMiddle: null},
				  // not next to the ⋮ of the last column (its own room, HeaderButton.scss)
				  free   = header.matches('.neo-sort-hidden:not(.neo-grid-header-toolbar:last-child > :last-child)'),
				  filled = column.map(text).find(Boolean),
				  title  = label && text(label),
				  // a summary line (groupSummary, gridSummary) of the column
				  sum    = [...grid.querySelectorAll(`.go-grid-summary-cell[aria-colindex="${index}"]`)].find(cell => cell.offsetWidth);

			result.summaryInset = sum ? start(sum) - start(cell) : null;

			if (free && filled && title && cell.classList.contains('neo-right')) {
				result.textEnd = filled.right - title.right
			}
			if (free && filled && title && cell.classList.contains('neo-center')) {
				result.textMiddle = (filled.left + filled.right - title.left - title.right) / 2
			}

			return [result]
		})
	}))
}

/**
 * Checks the visible grids in both densities (switched live, like the theme in My account).
 *
 * @param {import('@playwright/test').Page} page
 * @param {String} name screenshot name
 * @returns {Promise<Object[]>} the columns measured
 */
async function checkInsets(page, name) {
	const measured = [];

	for (const compact of [false, true]) {
		await page.evaluate(compact => document.documentElement.classList.toggle('compact', compact), compact);

		// the body takes its column widths from the header a moment later
		const columns = await until(async () => {
			const columns = await measure(page);

			return columns.length && columns.every(column => Math.abs(column.edge) <= 1) && columns
		}, 'body columns under their headers');

		measured.push(...columns);

		for (const column of columns) {
			expect(Math.abs(column.inset), JSON.stringify({compact, ...column})).toBeLessThanOrEqual(1);
			expect(Math.abs(column.textEnd), JSON.stringify({compact, ...column})).toBeLessThanOrEqual(1);
			expect(Math.abs(column.textMiddle), JSON.stringify({compact, ...column})).toBeLessThanOrEqual(1);
			expect(Math.abs(column.summaryInset), JSON.stringify({compact, ...column})).toBeLessThanOrEqual(1)
		}

		if (process.env.NEO_SCREENSHOTS) {
			for (const dark of [false, true]) {
				await page.evaluate(dark => document.body.classList.toggle('dark', dark), dark);
				await page.locator('.go-grid:visible').first().screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-${compact ? 'compact' : 'normal'}-${dark ? 'dark' : 'light'}.png`})
			}
			await page.evaluate(() => document.body.classList.remove('dark'))
		}
	}
	await page.evaluate(() => document.documentElement.classList.remove('compact'));

	return measured
}

test('grid header and cell insets: dev table demo (admin)', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/table/Table', windowId);
	await component(app, {className: 'GO.dev.demo.Table'});
	// neo lays out content-sized rows after a lazy import: the summary lines follow a moment later
	await until(async () => await page.locator('.go-grid-summary-cell').count() > 0, 'the summary lines');
	const columns = await checkInsets(page, 'grid-insets-dev-table');

	// the demo has unsorted right aligned (ID) and centred (Group) columns and summary lines
	expect(columns.some(column => column.textEnd !== null)).toBe(true);
	expect(columns.some(column => column.summaryInset !== null)).toBe(true);
	expect(columns.some(column => column.textMiddle !== null)).toBe(true)
});

test('grid header and cell insets: address book (neotest)', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'addressbook');

	await app.callMethod(viewId, 'initialLoad.then');
	await checkInsets(page, 'grid-insets-addressbook')
});
