import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.scheduler.Scheduler on its dev demo (#dev/core/Scheduler, crew-like voyages on vessel ranks): a click on a bar
// reports its source record, a click on the empty track the row and date; read-only bars don't move with the arrow
// keys, editable ones do; scrolling to the end grows the range. The projection and the axis: tests/scheduler.test.mjs.

async function openDemo(page, neuralLink) {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/core/Scheduler', windowId);

	const schedulerId = await component(app, {className: 'GO.scheduler.Scheduler', reference: 'scheduler'}),
		  outputId    = await component(app, {reference: 'output'}),
		  scheduler   = page.locator('#' + schedulerId),
		  bar         = name => scheduler.locator('.neo-timeline-bar', {hasText: name}),
		  output      = page.locator('#' + outputId),
		  inView      = async () => {
			  const box = await bar('Ann Berg').boundingBox(), view = page.viewportSize();
			  return !!box && box.x >= 0 && box.x + 40 < view.width
		  };

	// the timeline may open at today: scroll back to the demo's November with the wheel, as a user does
	await expect(bar('Ann Berg')).toBeAttached();
	const area = await scheduler.boundingBox();

	await page.mouse.move(area.x + area.width * 0.7, area.y + area.height / 2);
	await until(async () => await inView() || (await page.mouse.wheel(-1500, 0), false), 'Ann Berg in view');
	return {app, schedulerId, bar, output}
}

test('scheduler: a bar click reports its record, an empty track the row and date', async ({neuralLink, page}) => {
	const {bar, output} = await openDemo(page, neuralLink);

	await bar('Ann Berg').click();
	await expect(output).toHaveText('eventClick: #1 Ann Berg');

	// the record's own name, escaped by the eventRenderer
	await bar('Haddad').click();
	await expect(output).toHaveText('eventClick: #4 Omar <b>Haddad</b>');

	// left of Mia Svensson (from 10 November) the Bosun's track is empty
	const box = await bar('Mia Svensson').boundingBox();

	await page.mouse.click(box.x - 80, box.y + box.height / 2);
	// a real date of the demo's November 2026 (toLocaleString() of the worker), not "Invalid Date"
	await expect(output).toHaveText(/^slotClick: Bosun (?!Invalid).*2026/)
});

test('scheduler: read-only bars stay put with the arrow keys; editable ones move', async ({neuralLink, page}) => {
	const {bar, output} = await openDemo(page, neuralLink),
		  ann = bar('Ann Berg'),
		  x0  = (await ann.boundingBox()).x;

	await ann.focus();
	await page.keyboard.press('ArrowRight');
	await page.waitForTimeout(300);
	expect((await ann.boundingBox()).x, 'read-only: the bar stays').toBe(x0);

	await page.getByRole('button', {name: 'Toggle readOnly'}).click();
	await expect(output).toHaveText('readOnly: false');

	await ann.focus();
	await page.keyboard.press('ArrowRight');
	await expect.poll(async () => (await ann.boundingBox()).x, 'editable: the bar moves right').toBeGreaterThan(x0)
});

test('scheduler: scrolling to the end of the range grows it (rangeChange)', async ({neuralLink, page}) => {
	const {app, schedulerId, output} = await openDemo(page, neuralLink),
		  end    = async () => +new Date((await app.getComponent(schedulerId, ['timeAxis.end']))['timeAxis.end']),
		  before = await end();

	await until(async () => {
		await page.mouse.wheel(4000, 0);
		return await end() > before
	}, 'the range grew');
	await expect(output).toHaveText(/^rangeChange: /)
});
