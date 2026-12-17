import {component, expect, jmap, login, openModule, test, until} from './neuralLink.mjs';

// GO.component.Splitter (GOUI splitter()): dragging the splitter beside the notes' notebook list resizes the list
// live, the width is saved under the user's state "notes-west-splitter" and comes back after a reload.
async function westSplitter(neuralLink, page) {
	const app      = await neuralLink.connectToApp('go'),
		  panelId  = await openModule(app, 'notes'),
		  splitter = await component(app, {reference: 'westSplitter'}, {rootId: panelId}),
		  west     = await component(app, {reference: 'west'}, {rootId: panelId});

	await expect(page.locator('#' + splitter)).toBeVisible();

	return {splitter: page.locator('#' + splitter), west: page.locator('#' + west)}
}

const width = locator => locator.evaluate(el => Math.round(el.getBoundingClientRect().width));

async function drag(page, splitter, dx) {
	const box = await splitter.boundingBox(),
		  x   = box.x + box.width / 2,
		  y   = box.y + box.height / 2;

	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + dx / 2, y, {steps: 5});
	await page.mouse.move(x + dx, y, {steps: 5});
	await page.mouse.up()
}

const STATE_ID = 'notes-west-splitter';

/**
 * The saved state of the splitter on the server, null when there is none
 */
async function savedState(page) {
	const [[, {state}]] = await jmap(page, [['core/Webclient/getState', {}, 's']]);

	return state[STATE_ID] ? JSON.parse(state[STATE_ID]) : null
}

test('notes: the west splitter resizes the notebook list and the width survives a reload', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 1400, height: 900});
	await login(page);

	// the user's own width: put back after the test, also when it fails
	const [[, {state}]] = await jmap(page, [['core/Webclient/getState', {}, 's']]),
		  original      = state[STATE_ID] ?? null,
		  originalWidth = original ? JSON.parse(original).width : null;

	try {
		let {splitter, west} = await westSplitter(neuralLink, page);

		const before = await width(west),
			  dx     = before > 320 ? -80 : 80;

		await drag(page, splitter, dx);
		await until(async () => Math.abs(await width(west) - (before + dx)) <= 3, `the list ${before + dx}px wide`);

		const resized = await width(west),
			  saved   = await until(async () => {
				  const now = await savedState(page);
				  return now?.width && now.width !== originalWidth && now
			  }, 'the width saved on the server under ' + STATE_ID);

		expect(saved.width, 'saved in dp').toBeGreaterThan(0);

		// another browser of the user starts with it: reload without the local copies of the state
		await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('state-')).forEach(key => localStorage.removeItem(key)));
		await page.reload();
		({splitter, west} = await westSplitter(neuralLink, page));
		await until(async () => Math.abs(await width(west) - resized) <= 3, `the list restored to ${resized}px`)
	} finally {
		// after the client's own delayed save (src/State.mjs SERVER_DELAY)
		await page.waitForTimeout(2500);
		await jmap(page, [['core/Webclient/saveState', {state: {[STATE_ID]: original}}, 's']])
	}
});
