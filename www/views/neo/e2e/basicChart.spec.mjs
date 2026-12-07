import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.chart.BasicChart on its dev demo (#dev/core/Chart, section "BasicChart"): titles, legend below, padding; a legend
// click takes down the shared tool tip and the hover drawn before it, a hidden series stays out of the tool tip, and
// nothing stays highlighted once the pointer leaves the chart.
// NEO_SCREENSHOTS=<folder> also saves the chart in the light and the dark theme.
test('BasicChart: titles, legend below, tool tip without hidden series, no hover left behind', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/core/Chart', windowId);

	const chartId = await component(app, {className: 'GO.chart.BasicChart', reference: 'basicChart'}),
		  canvas  = page.locator(`#${chartId} canvas`);

	await canvas.scrollIntoViewIfNeeded();
	await until(() => page.evaluate(id => !!globalThis.Chart?.getChart(document.querySelector(`#${id} canvas`))?.chartArea, chartId), 'chart drawn');

	// Chart.js state of the demo chart
	const state = () => page.evaluate(id => {
		const chart = globalThis.Chart.getChart(document.querySelector(`#${id} canvas`)),
			  {left, right, top, bottom} = chart.chartArea;

		return {
			area    : {left, right, top, bottom},
			legend  : chart.legend.legendItems.map((item, i) => ({text: item.text, hitBox: chart.legend.legendHitBoxes[i]})),
			legendY : chart.legend.top,
			title   : chart.titleBlock?.options.display ? chart.titleBlock.options.text : null,
			axes    : [chart.scales.x.options.title.text, chart.scales.y.options.title.text],
			padding : chart.options.layout.padding,
			active  : chart.getActiveElements().map(el => el.datasetIndex),
			// a tool tip taken down fades out with its old lines: shown is what it is active for
			tooltip : chart.tooltip.getActiveElements().length ? chart.tooltip.dataPoints.map(p => p.dataset.label) : [],
			visible : chart.data.datasets.map((d, i) => chart.isDatasetVisible(i))
		}
	}, chartId);

	const box   = await canvas.boundingBox(),
		  first = await state();

	// points 1-3: titles, legend below the columns, 20px padding
	expect(first.title).toBe('Weekly activity');
	expect(first.axes).toEqual(['Day', 'Count']);
	expect(first.legendY).toBeGreaterThan(first.area.bottom);
	expect(first.padding).toBe(20);

	// the middle of the first of seven columns (stacked: Mail at the bottom)
	const column = {x: box.x + first.area.left + (first.area.right - first.area.left) / 14, y: box.y + first.area.bottom - 5};

	await page.mouse.move(column.x, column.y, {steps: 4});
	await until(async () => {
		const s = await state();
		return s.tooltip.length === 3 && s.active.length > 0
	}, 'tool tip with all three series, column highlighted');

	// to the legend item and click it, no move after the click
	const calls = first.legend.find(item => item.text === 'Calls').hitBox,
		  item  = {x: box.x + calls.left + calls.width / 2, y: box.y + calls.top + calls.height / 2};

	await page.mouse.move(item.x, item.y, {steps: 4});
	// on the legend, outside the chart area: the column is no longer highlighted (Chart.js kept it)
	await until(async () => (await state()).active.length === 0, 'hover dropped on the legend');
	await page.mouse.down();
	await page.mouse.up();
	await until(async () => !(await state()).visible[1], 'Calls hidden');

	const afterClick = await state();
	expect(afterClick.tooltip).not.toContain('Calls');
	expect(afterClick.active).toEqual([]);

	// back over the columns right away (Calls still fading out): the tool tip leaves it out
	await page.mouse.move(column.x, column.y, {steps: 4});
	await until(async () => (await state()).tooltip.length > 0, 'tool tip shown');
	expect((await state()).tooltip).toEqual(['Mail', 'Meetings']);

	// out of the canvas (to the page above it): nothing stays highlighted
	await page.mouse.move(box.x + box.width / 2, box.y - 40, {steps: 4});
	await until(async () => {
		const s = await state();
		return s.active.length === 0 && s.tooltip.length === 0
	}, 'hover cleared');

	// Calls back for the next run
	await page.mouse.click(item.x, item.y);
	await until(async () => (await state()).visible[1], 'Calls shown again');

	if (process.env.NEO_SCREENSHOTS) {
		const clip = {x: box.x - 10, y: box.y - 10, width: box.width + 20, height: box.height + 20};

		await page.mouse.move(column.x, column.y, {steps: 4});
		await until(async () => (await state()).tooltip.length === 3, 'tool tip for the screenshot');
		await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/basic-chart-light.png`, clip});
		await page.evaluate(() => document.body.classList.add('dark'));
		await page.waitForTimeout(1200);
		await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/basic-chart-dark.png`, clip});
		await page.evaluate(() => document.body.classList.remove('dark'))
	}
});
