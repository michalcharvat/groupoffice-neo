import {component, credentials, expect, jmap, login, openModule, test, until} from './neuralLink.mjs';

// A tooltip shows for the user's own pointing only: a real hover (src/main/hoverGate.mjs holds back the mouseenter
// that a still pointer gets when a layout moves a button under it) or keyboard focus (src/tooltip.mjs: focus moved
// by code after a click shows none). Before, maximizing a dialog showed "Open in new window" on its own.
// NEO_SCREENSHOTS=<folder> saves the maximized dialogs.

const tips = page => page.locator('.neo-tooltip').filter({visible: true});

/**
 * @summary A new note's dialog (GO.Window with Open in new window, Maximize, Close), on a desktop.
 * @returns {Promise<{app: Object, dialogId: String}>}
 */
async function noteDialog(neuralLink, page) {
	await page.setViewportSize({width: 1280, height: 800});
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  list   = await component(app, {reference: 'noteBookList'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	// New needs a checked book
	if (!(await app.callMethod(list, 'getCheckedIds')).length) {
		const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 20}, limit: 1}, 'q']]);
		await app.callMethod(list, 'setCheckedIds', [[String(bookId)]])
	}

	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'});

	await until(async () => (await page.locator('#' + dialogId).boundingBox())?.width > 0, 'the note dialog on screen');
	return {app, dialogId}
}

/**
 * @summary The centre of a header tool of the dialog, once the dialog's maximize / restore animation is over
 */
async function toolCentre(app, page, dialogId, action) {
	const tool = page.locator('#' + await component(app, {action}, {rootId: dialogId}));
	let box = null;

	await until(async () => {
		const was = box;

		await page.waitForTimeout(150);
		box = await tool.boundingBox();
		return was && box && was.x === box.x && was.y === box.y
	}, 'the tool in place');

	return {x: box.x + box.width / 2, y: box.y + box.height / 2}
}

test('maximize by the tool shows no tooltip of another tool', async ({neuralLink, page}) => {
	const {app, dialogId} = await noteDialog(neuralLink, page);

	await page.locator('#' + await component(app, {action: 'maximize'}, {rootId: dialogId})).click();
	await until(async () => (await app.getComponent(dialogId, ['maximized'])).maximized === true, 'maximized');
	// longer than showDelay (200 ms)
	await page.waitForTimeout(700);
	process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/tooltipMaximize.png`});
	await expect(tips(page)).toHaveCount(0)
});

test('a tool moved under the resting pointer shows no tooltip until the pointer moves', async ({neuralLink, page}) => {
	const {app, dialogId} = await noteDialog(neuralLink, page),
		  maximize        = page.locator('#' + await component(app, {action: 'maximize'}, {rootId: dialogId})),
		  isMaximized     = want => until(async () => (await app.getComponent(dialogId, ['maximized'])).maximized === want, 'maximized ' + want);

	// where Open in new window lands when the dialog is maximized
	await maximize.dispatchEvent('click');
	await isMaximized(true);
	const popout = await toolCentre(app, page, dialogId, 'popout');

	await maximize.dispatchEvent('click');
	await isMaximized(false);
	await toolCentre(app, page, dialogId, 'popout');

	// park the pointer there (nothing with a tooltip under it now), then maximize without moving it
	await page.mouse.move(popout.x, popout.y);
	await page.waitForTimeout(300);
	await expect(tips(page)).toHaveCount(0);
	await maximize.dispatchEvent('click');
	await isMaximized(true);
	await page.waitForTimeout(700);
	process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/tooltipRestingPointer.png`});
	await expect(tips(page)).toHaveCount(0);

	// the user moves the pointer on the tool: now it is a hover
	await page.mouse.move(popout.x + 1, popout.y);
	await expect(tips(page)).toHaveText('Open in new window')
});

test.describe('the Tooltip demo', () => {
	test.beforeEach(async ({neuralLink, page}) => {
		await page.setViewportSize({width: 1280, height: 800});
		await login(page, credentials('admin_'));

		const app        = await neuralLink.connectToApp('go'),
			  mainId     = await component(app, {className: 'GO.view.MainView'}),
			  {windowId} = await app.getComponent(mainId, ['windowId']);

		await app.setRoute('dev/tooltip', windowId);
		await expect(page.getByRole('button', {name: 'Delete'})).toBeVisible()
	});

	test('a hover shows the tooltip after its delay', async ({page}) => {
		await page.getByRole('button', {name: 'Delete'}).hover();
		await expect(tips(page)).toHaveText('Delete')
	});

	test('Tab to a button shows its tooltip, focus moved by code after a click does not', async ({page}) => {
		const del = page.getByRole('button', {name: 'Delete'});

		// a click on the button, then focus by code (as a menu closing gives it back): not keyboard focus. The click
		// shows its tooltip by hover: move off it first
		await del.click();
		await page.mouse.move(5, 400);
		await expect(tips(page)).toHaveCount(0);
		await del.evaluate(el => el.blur());
		await del.evaluate(el => el.focus());
		await page.waitForTimeout(700);
		await expect(del).toBeFocused();
		await expect(tips(page)).toHaveCount(0);

		// keyboard: Shift+Tab away and Tab back onto it
		await page.keyboard.press('Shift+Tab');
		await page.keyboard.press('Tab');
		await expect(del).toBeFocused();
		await expect(tips(page)).toHaveText('Delete')
	});
});
