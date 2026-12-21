import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.gantt.Gantt lag label and shading (#dev/core/Gantt), icon cells of GO.list.ActionTable (#dev/modulecomponents).
// NEO_SCREENSHOTS=<folder> also saves both in the light and the dark theme.

/**
 * @summary Logs in as administrator (the Dev module needs it) and opens a dev demo.
 */
async function openDemo(page, neuralLink, route) {
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute(route, windowId);
	return app
}

/**
 * @summary Runs the check in the light and the dark theme, with a screenshot of the locator.
 */
async function inBothThemes(page, locator, name, check) {
	for (const theme of ['light', 'dark']) {
		await page.evaluate(dark => document.body.classList.toggle('dark', dark), theme === 'dark');
		await check(theme);
		process.env.NEO_SCREENSHOTS && await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-${theme}.png`})
	}
}

test('gantt: the lag label is the caller\'s text, a worked Saturday is not shaded', async ({neuralLink, page}) => {
	const app     = await openDemo(page, neuralLink, 'dev/core/Gantt'),
		  ganttId = await component(app, {className: 'GO.gantt.Gantt', reference: 'gantt'}),
		  gantt   = page.locator('#' + ganttId),
		  labels  = gantt.locator('.neo-gantt-dependency-lag'),
		  keys    = selector => gantt.locator(selector).evaluateAll(nodes => [...new Set(nodes.map(n => n.dataset.dayKey))]);

	// the whole demo plan fits in the view: links out of view are not drawn
	await page.getByRole('button', {name: 'week', exact: true}).click();

	await inBothThemes(page, gantt, 'gantt', async theme => {
		await expect(labels).toHaveText(['-2 d', '-2 d']);
		await expect(labels.first()).toBeVisible();

		// readable: the labels stand on the ground of the rows, in the dark theme too
		for (const label of [labels.first(), gantt.locator('.neo-gantt-milestone-label').first()]) {
			const {ground, own} = await label.evaluate(node => {
				const probe = document.createElement('div');

				probe.style.backgroundColor = getComputedStyle(node).getPropertyValue('--bg-lowest');
				document.body.append(probe);

				const rgb = value => value.match(/[\d.]+/g).slice(0, 3).map(v => Math.round(value.startsWith('color(') ? v * 255 : v)),
					  out = {ground: rgb(getComputedStyle(probe).backgroundColor), own: rgb(getComputedStyle(node).backgroundColor)};

				probe.remove();
				return out
			});

			own.forEach((channel, i) => expect(Math.abs(channel - ground[i]), `${theme}: ${own} on ${ground}`).toBeLessThan(4))
		}
	});

	// the demo: a holiday on the second Thursday, the second Saturday worked: its Sunday starts a band of its own
	// (days counted from that holiday, day 10, so the runner's clock does not matter)
	const {'timeAxis.nonWorkingDates': [holiday]} = await app.getComponent(ganttId, ['timeAxis.nonWorkingDates']),
		  key = n => new Date(Date.parse(holiday) + (n - 10) * 86400000).toISOString().slice(0, 10);

	for (const area of ['.neo-grid-row .neo-timeline-non-working', '.neo-timeline-header .neo-timeline-non-working']) {
		await until(async () => (await keys(area)).includes(key(5)), 'the shading');
		const shaded = await keys(area);

		expect(shaded).toEqual(expect.arrayContaining([key(5), key(10), key(13)]));
		expect(shaded).not.toContain(key(12))
	}

	await page.getByRole('button', {name: 'Toggle lag label'}).click();
	await expect(labels).toHaveText(['-960m', '-960m']);
	await page.getByRole('button', {name: 'Toggle lag label'}).click();
	await expect(labels).toHaveText(['-2 d', '-2 d'])
});

test('ActionTable: a single <i> node as vdom shows the icon, not its name', async ({neuralLink, page}) => {
	const app     = await openDemo(page, neuralLink, 'dev/modulecomponents'),
		  tableId = await component(app, {className: 'GO.list.ActionTable', reference: 'actionTable'}),
		  table   = page.locator('#' + tableId),
		  icon    = table.locator('.neo-grid-cell > i.go-icon');

	await table.scrollIntoViewIfNeeded();
	await expect(icon).toHaveCount(1);

	await inBothThemes(page, table, 'actiontable', async theme => {
		const {family, width, height} = await icon.evaluate(node => {
			const range = document.createRange();
			range.selectNodeContents(node);
			const {width, height} = range.getBoundingClientRect();
			return {family: getComputedStyle(node).fontFamily, width, height}
		});

		expect(family, theme).toContain('Material Symbols');
		// the ligature is one square glyph; the word "check" would be wider
		expect(width / height, theme).toBeLessThan(1.3)
	})
});
