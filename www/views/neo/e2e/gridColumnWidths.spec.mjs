import {component, credentials, expect, jmap, login, openDetail, openModule, test, until} from './neuralLink.mjs';

// GO.grid.GridPanel: a configured column width is dp as in GOUI (width / 10 rem), in Paper, in Compact after a live
// density switch, and in the History card of a detail (Date column 190dp).

/**
 * The header width of a column, read through the grid's header buttons (the DOM ids carry no dataField)
 * @param {Object} app
 * @param {import('@playwright/test').Page} page
 * @param {String} gridId
 * @param {String} dataField
 * @returns {Promise<{dp: Number, width: Number}>}
 */
async function columnWidth(app, page, gridId, dataField) {
	// applyColumns() renders new header buttons
	return until(async () => {
		const buttonId = (await app.callMethod(gridId, 'down', [{dataField, ntype: 'go-grid-header-button'}]))?.id;

		return buttonId && page.evaluate(buttonId => {
			const button = document.getElementById(buttonId);

			return button && {dp: parseFloat(getComputedStyle(document.documentElement).fontSize) / 10, width: button.offsetWidth}
		}, buttonId)
	}, 'header of ' + dataField)
}

test('configured column widths are dp in Paper and Compact (address book, neotest)', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'addressbook'),
		  gridId = await component(app, {className: 'GO.community.addressbook.view.ContactGrid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	for (const compact of [false, true]) {
		await page.evaluate(compact => document.documentElement.classList.toggle('compact', compact), compact);
		// what a theme switch runs (Preferences.applyTheme() → onThemeChange)
		await app.callMethod(gridId, 'measureRowHeight');

		// the avatar column: 56dp
		await until(async () => {
			const {dp, width} = await columnWidth(app, page, gridId, 'photoBlobId');

			// Paper 8.64px, Compact 7.125px
			return (compact ? dp < .8 : dp > .8) && Math.abs(width - Math.round(56 * dp)) <= 1
		}, `avatar column 56dp, compact ${compact}`)
	}
	await page.evaluate(() => document.documentElement.classList.remove('compact'))
});

test('History card: the Date column is 190dp and the date is not cut off (admin)', async ({neuralLink, page}) => {
	// the history module is not shared with neotest
	await login(page, credentials('admin_'));

	const app         = await neuralLink.connectToApp('go'),
		  [[, {ids}]] = await jmap(page, [['Note/query', {limit: 1, sort: [{property: 'id', isAscending: false}]}, 'q']]);

	test.skip(!ids?.length, 'no note');

	const detailId = await openDetail(app, 'notes/note/' + ids[0]),
		  gridId   = await component(app, {className: 'GO.detail.LogEntryGrid'}, {rootId: detailId}),
		  {dp, width} = await columnWidth(app, page, gridId, 'createdAt');

	expect(Math.abs(width - Math.round(190 * dp))).toBeLessThanOrEqual(1);

	// the date cells (span with the full date as title) have rendered, and none runs past its cell's content box
	const clipped = await until(() => page.evaluate(gridId => {
		const spans = [...document.getElementById(gridId).querySelectorAll('.neo-grid-cell span[title]')];

		return spans.length && spans.filter(span => {
			const cell = span.closest('.neo-grid-cell').getBoundingClientRect(),
				  text = span.getBoundingClientRect();

			return text.left < cell.left || text.right > cell.right || span.scrollWidth > span.clientWidth
		}).length + 1
	}, gridId), 'date cells');

	expect(clipped - 1).toBe(0)
});
