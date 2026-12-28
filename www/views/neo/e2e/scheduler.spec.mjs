import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.scheduler.Scheduler on its dev demo (#dev/core/Scheduler, crew-like voyages on vessel ranks): a click on a bar
// reports its source record, a click on the empty track the row and date; read-only bars don't move with the arrow
// keys, editable ones do; a drag or resize reports a change and no click, a refused bar and another row report nothing,
// Enter opens a bar; scrolling to the end grows the range. The projection and the axis: tests/scheduler.test.mjs.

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

test('scheduler: read-only bars stay put with Ctrl + arrow keys; editable ones move', async ({neuralLink, page}) => {
	const {bar, output} = await openDemo(page, neuralLink),
		  ann = bar('Ann Berg'),
		  x0  = (await ann.boundingBox()).x;

	await ann.focus();
	await page.keyboard.press('Control+ArrowRight');
	await page.waitForTimeout(300);
	expect((await ann.boundingBox()).x, 'read-only: the bar stays').toBe(x0);

	await page.getByRole('button', {name: 'Toggle readOnly'}).click();
	await expect(output).toHaveText('readOnly: false');

	// an arrow alone moves the focus, not the bar
	await ann.focus();
	await page.keyboard.press('ArrowRight');
	await page.waitForTimeout(300);
	expect((await ann.boundingBox()).x, 'an arrow without Ctrl: the bar stays').toBe(x0);

	await ann.focus();
	await page.keyboard.press('Control+ArrowRight');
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

// a real mouse drag in steps from a point of the bar, past the sensor's delay
async function drag(page, from, to) {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.waitForTimeout(150);
	await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, {steps: 5});
	await page.waitForTimeout(150);
	await page.mouse.move(to.x, to.y, {steps: 5});
	await page.waitForTimeout(150);
	await page.mouse.up()
}

const middle = (box, dx=60) => ({x: box.x + dx, y: box.y + box.height / 2}),
	  // place on the time axis, whatever the scroll position (focus scrolls a bar into view)
	  place  = bar => bar.evaluate(node => [parseFloat(node.style.insetInlineStart), parseFloat(node.style.width)]);

async function editDemo(page, neuralLink) {
	const demo = await openDemo(page, neuralLink);

	await page.getByRole('button', {name: 'Toggle readOnly'}).click();
	await expect(demo.output).toHaveText('readOnly: false');
	return demo
}

test('scheduler: an allowed bar is dragged and resized; the finished gesture fires no eventClick', async ({neuralLink, page}) => {
	const {bar, output}  = await editDemo(page, neuralLink),
		  ann            = bar('Ann Berg'),
		  [left, width]  = await place(ann),
		  from           = middle(await ann.boundingBox());

	await drag(page, from, {x: from.x + 130, y: from.y});
	await expect(output).toHaveText(/^eventChange: move #1 /);
	await expect.poll(async () => (await place(ann))[0]).toBeGreaterThan(left + 80);
	// a click after the drop would replace the text
	await page.waitForTimeout(500);
	await expect(output).toHaveText(/^eventChange: move #1 /);

	const handle = ann.locator('.neo-resizable-start'),
		  box    = await handle.boundingBox(),
		  start  = middle(box, box.width / 2);

	await drag(page, start, {x: start.x + 90, y: start.y});
	await expect(output).toHaveText(/^eventChange: resize #1 /);
	await expect.poll(async () => (await place(ann))[1]).toBeLessThan(width - 40);
	await page.waitForTimeout(500);
	await expect(output).toHaveText(/^eventChange: resize #1 /);

	// released on the same bar, snapped back to the same day: neither a change nor a click
	const back = middle(await ann.boundingBox()),
		  text = await output.textContent();

	await drag(page, back, {x: back.x + 10, y: back.y});
	await page.waitForTimeout(500);
	await expect(output).toHaveText(text)
});

test('scheduler: a refused bar has no handles and stays; a bar is not dropped on another row', async ({neuralLink, page}) => {
	const {bar, output} = await editDemo(page, neuralLink),
		  li      = bar('Li Wei'),
		  ann     = bar('Ann Berg'),
		  liPlace = await place(li),
		  box     = middle(await li.boundingBox()),
		  before  = await place(ann);

	await expect(ann.locator('.neo-resizable')).toHaveCount(2);
	await expect(li.locator('.neo-resizable')).toHaveCount(0);

	await drag(page, box, {x: box.x + 130, y: box.y});
	await page.waitForTimeout(500);
	expect(await place(li), 'refused drag: the bar stays').toEqual(liPlace);
	await expect(output).not.toHaveText(/eventChange/);

	await li.focus();
	await page.keyboard.press('Control+ArrowRight');
	await page.waitForTimeout(500);
	expect(await place(li), 'refused key: the bar stays').toEqual(liPlace);
	await expect(output).not.toHaveText(/eventChange/);

	// Ann (Master) onto the row of the Cook
	const from = middle(await ann.boundingBox()),
		  cook = middle(await li.boundingBox()),
		  text = await output.textContent();

	await drag(page, from, {x: from.x + 130, y: cook.y});
	await page.waitForTimeout(500);
	expect(await place(ann), 'locked row: the dates stay').toEqual(before);
	const box2 = await ann.boundingBox();
	expect(box2.y + box2.height / 2, 'locked row: the row stays').toBeCloseTo(from.y, 0);
	// neither a change nor a click
	await expect(output).toHaveText(text)
});

test('scheduler: editable bars open by click and by Enter, with a tooltip', async ({neuralLink, page}) => {
	const {bar, output} = await editDemo(page, neuralLink);

	await expect(bar('Ann Berg')).toHaveAttribute('title', 'Ann Berg: onboard');
	await bar('Ann Berg').click();
	await expect(output).toHaveText('eventClick: #1 Ann Berg');

	await bar('Li Wei').focus();
	await page.keyboard.press('Enter');
	await expect(output).toHaveText('eventClick: #3 Li Wei');
	await expect(page.locator('.neo-timeline-event-editor:visible')).toHaveCount(0)
});
