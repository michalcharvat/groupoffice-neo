import {cleanUp, component, expect, jmap, login, openDetail, test, until} from './neuralLink.mjs';

// GO.Window (src/Window.mjs) header tools and size: Maximize and a double-click on the header maximize and restore;
// a resize by the user is remembered under the window's stateId (a link's detail window: per entity) and the window
// opens with that size again, centred. Opened like a user: a note's Links card, ⋮ → Open.

const name    = `e2e window ${Date.now()}`,
	  STATE_ID = 'go-link-detail-Note';

test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

/**
 * Two notes, the first linked to the second
 * @returns {Promise<String>} id of the first
 */
async function linkedNotes(page) {
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]]       = await jmap(page, [['Note/set', {create: {
			  a: {name: name + ' a', noteBookId: bookId, content: ''},
			  b: {name: name + ' b', noteBookId: bookId, content: ''}
		  }}, 's']]);

	await jmap(page, [['Link/set', {create: {l: {fromEntity: 'Note', fromId: created.a.id, toEntity: 'Note', toId: created.b.id}}}, 'l']]);

	return created.a.id
}

/**
 * The detail's Links card, ⋮ → Open on the linked note
 * @returns {Promise<String>} the window's id
 */
async function openLinkWindow(app, page, detailId) {
	const card = page.locator('#' + await component(app, {className: 'GO.links.LinkDetail'}, {rootId: detailId})),
		  row  = card.locator('[role=row]', {hasText: name + ' b'}).first();

	await row.hover();
	await row.locator('.go-row-action').first().click();
	await page.locator('.go-menu').getByText('Open', {exact: true}).click();

	const winId = await component(app, {className: 'GO.links.LinkDetailWindow'});

	await until(async () => (await page.locator('#' + winId).boundingBox())?.width > 0, 'the link window on screen');
	return winId
}

async function closeWindow(app, page, winId) {
	await page.locator('#' + winId).getByRole('button', {name: 'Close', exact: true}).first().click();
	await until(async () => !(await app.queryComponent({id: winId}, ['id'])).length, 'the window to close')
}

test('GO.Window: Maximize and a double-click on the header maximize and restore the window', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 1280, height: 800});
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + await linkedNotes(page)),
		  winId    = await openLinkWindow(app, page, detailId),
		  win      = page.locator('#' + winId),
		  toolId   = await component(app, {action: 'maximize'}, {rootId: winId}),
		  normal   = await win.boundingBox();

	expect(normal.width).toBeLessThan(1280);

	// the tool
	await page.locator('#' + toolId).click();
	await until(async () => (await app.getComponent(winId, ['maximized'])).maximized === true, 'maximized by the tool');
	// neo sizes a maximized dialog 98 % of the page
	await until(async () => (await win.boundingBox()).width >= 1280 * .97, 'the window fills the page');
	expect(await app.getComponent(toolId, ['icon', 'tooltip'])).toMatchObject({icon: 'fullscreen_exit', tooltip: {text: 'Restore'}});

	// a double-click on the header (its title, not a tool) restores, through the tool
	// the header toolbar next to its title (the title label lets the pointer through to it)
	const dblclickHeader = () => win.locator('.neo-header-toolbar').first().dblclick({position: {x: 120, y: 12}});

	await dblclickHeader();
	await until(async () => (await app.getComponent(winId, ['maximized'])).maximized === false, 'restored by the double-click');
	await until(async () => Math.abs((await win.boundingBox()).width - normal.width) <= 1, 'the size before maximize');
	expect(await app.getComponent(toolId, ['icon', 'tooltip'])).toMatchObject({icon: 'fullscreen', tooltip: {text: 'Maximize'}});

	// and maximizes again
	await dblclickHeader();
	await until(async () => (await app.getComponent(winId, ['maximized'])).maximized === true, 'maximized by the double-click');

	await closeWindow(app, page, winId)
});

test('GO.Window: a resize by the user is remembered under its stateId and the window opens with that size again', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 1280, height: 800});
	await login(page);

	// the user's own remembered size: none during the test (the window opens at its default size), put back after it
	const [[, {state}]] = await jmap(page, [['core/Webclient/getState', {}, 's']]),
		  original      = state[STATE_ID] ?? null;

	await jmap(page, [['core/Webclient/saveState', {state: {[STATE_ID]: null}}, 's']]);

	try {
		await resizeAndReopen(neuralLink, page)
	} finally {
		// after the client's own delayed save (src/State.mjs SERVER_DELAY)
		await page.waitForTimeout(2500);
		await jmap(page, [['core/Webclient/saveState', {state: {[STATE_ID]: original}}, 's']])
	}
});

async function resizeAndReopen(neuralLink, page) {
	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + await linkedNotes(page));

	let winId = await openLinkWindow(app, page, detailId),
		box   = await page.locator('#' + winId).boundingBox();

	// drag the bottom-right corner 80px wider and 60px higher (the resize handle shows on hover within 10px of the edge)
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.move(box.x + box.width - 4, box.y + box.height - 4, {steps: 5});
	await expect(page.locator(`#${winId} .neo-resizable`).first()).toBeAttached();
	await page.mouse.down();
	await page.mouse.move(box.x + box.width + 40, box.y + box.height + 30, {steps: 10});
	await page.mouse.move(box.x + box.width + 76, box.y + box.height + 56, {steps: 10});
	await page.mouse.up();

	const resized = await until(async () => {
		const now = await page.locator('#' + winId).boundingBox();
		return now.width - box.width >= 60 && now.height - box.height >= 40 && now
	}, 'the window resized by the drag');

	// on the server after SERVER_DELAY (src/State.mjs), so it follows the user to another browser
	await until(async () => {
		const [[, {state}]] = await jmap(page, [['core/Webclient/getState', {}, 's']]),
			  saved         = state[STATE_ID] && JSON.parse(state[STATE_ID]);

		return saved && Math.abs(saved.width - resized.width) <= 2 && Math.abs(saved.height - resized.height) <= 2
	}, 'the size saved under ' + STATE_ID);

	await closeWindow(app, page, winId);

	// opened again: the remembered size (it arrives after the first mount, restoreSize()), centred
	winId = await openLinkWindow(app, page, detailId);
	await until(async () => {
		const now = await page.locator('#' + winId).boundingBox();

		return Math.abs(now.width - resized.width) <= 2 && Math.abs(now.height - resized.height) <= 2
			&& Math.abs(now.x + now.width / 2 - 640) <= 2 && Math.abs(now.y + now.height / 2 - 400) <= 2
	}, 'the remembered size, centred');

	await closeWindow(app, page, winId)
}

test('GO.Window: Escape during a resize cancels it and leaves the window open; the next Escape closes it', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 1280, height: 800});
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + await linkedNotes(page)),
		  winId    = await openLinkWindow(app, page, detailId),
		  box      = await page.locator('#' + winId).boundingBox(),
		  open     = async () => (await app.queryComponent({id: winId}, ['id'])).length === 1;

	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.move(box.x + box.width - 4, box.y + box.height - 4, {steps: 5});
	await expect(page.locator(`#${winId} .neo-resizable`).first()).toBeAttached();
	await page.mouse.down();
	await page.mouse.move(box.x + box.width + 60, box.y + box.height + 40, {steps: 10});

	// the resize runs: its proxy follows the pointer
	const proxy = page.locator('.neo-dragproxy');

	await until(async () => {
		const p = await proxy.first().boundingBox().catch(() => null);
		return p && p.width - box.width >= 40
	}, 'the resize proxy wider than the window');

	await page.keyboard.press('Escape');
	await expect(proxy).toHaveCount(0);
	await page.mouse.up();

	// the window keeps its size and stays open
	await until(async () => {
		const now = await page.locator('#' + winId).boundingBox();
		return Math.abs(now.width - box.width) <= 2 && Math.abs(now.height - box.height) <= 2
	}, 'the size before the resize');
	expect(await open(), 'the Escape that cancelled the resize does not close the window').toBe(true);

	// a later Escape is the user's own: it closes the window
	await page.locator('#' + winId).click({position: {x: 40, y: Math.round(box.height / 2)}});
	await page.keyboard.press('Escape');
	await until(async () => !(await open()), 'the window closed by Escape')
});
