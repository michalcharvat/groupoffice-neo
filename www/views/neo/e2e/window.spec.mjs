import {component, expect, login, openModule, test, until} from './neuralLink.mjs';

// GO.Window opens a dialog without its own position centred and inside the page (GOUI Window);
// the notes dialog sets only its size. NEO_SCREENSHOTS=<folder> saves it in the light and dark theme.
for (const [width, height] of [[1280, 800], [420, 700]]) {
	test(`GO.Window: a dialog opens centred inside a ${width}x${height} page and moves without a jump`, async ({neuralLink, page}) => {
		await page.setViewportSize({width, height});
		await login(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'notes');

		await app.callMethod(viewId, 'initialLoad.then');
		await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

		const dialog = page.locator('.neo-dialog').last();

		await until(async () => (await dialog.boundingBox())?.y >= 0, 'the dialog on screen');
		await page.waitForTimeout(300); // the constrain of the first mount

		const box = await dialog.boundingBox();

		expect(box.x, 'left edge inside').toBeGreaterThanOrEqual(0);
		expect(box.y, 'top edge inside').toBeGreaterThanOrEqual(0);
		expect(box.x + box.width, 'right edge inside').toBeLessThanOrEqual(width + 1);
		expect(box.y + box.height, 'bottom edge inside').toBeLessThanOrEqual(height + 1);

		if (box.width < width) {
			expect(Math.abs(box.x + box.width / 2 - width / 2), 'centred horizontally').toBeLessThanOrEqual(2);
		}

		if (box.height < height) {
			expect(Math.abs(box.y + box.height / 2 - height / 2), 'centred vertically').toBeLessThanOrEqual(2);
		}

		const dir = process.env.NEO_SCREENSHOTS;

		if (dir) {
			await page.screenshot({path: `${dir}/window-centred-${width}-light.png`});
			await page.evaluate(() => document.body.classList.add('dark'));
			await page.screenshot({path: `${dir}/window-centred-${width}-dark.png`});
			await page.evaluate(() => document.body.classList.remove('dark'));
		}

		// a move by the header lands where it was dropped: the centring transform does not add to it
		if (box.width < width - 100 && box.height < height - 100) {
			const header = dialog.locator('.neo-header-toolbar').first(),
				  hbox   = await header.boundingBox(),
				  x      = hbox.x + 20,
				  y      = hbox.y + hbox.height / 2;

			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x + 20, y + 10, {steps: 5});
			await page.mouse.move(x + 40, y + 20, {steps: 5});
			await page.mouse.up();
			await page.waitForTimeout(400);

			const moved = await dialog.boundingBox();

			expect(Math.abs(moved.x - box.x - 40), 'moved 40px right').toBeLessThanOrEqual(3);
			expect(Math.abs(moved.y - box.y - 20), 'moved 20px down').toBeLessThanOrEqual(3);

			// maximize and restore (header double-click) bring it back where it was moved to
			await header.dblclick({position: {x: 20, y: hbox.height / 2}});
			await page.waitForTimeout(400);

			const maximized = await dialog.boundingBox();

			expect(maximized.width, 'maximized').toBeGreaterThan(width * 0.9);
			await header.dblclick({position: {x: 20, y: hbox.height / 2}});
			await page.waitForTimeout(400);

			const restored = await dialog.boundingBox();

			expect(Math.abs(restored.x - moved.x) + Math.abs(restored.y - moved.y), 'restored in place').toBeLessThanOrEqual(3);
		}

		await page.keyboard.press('Escape');
	});
}

// GO.Window ownerComponent: the module owns its dialogs (trackDialog()); closing it closes them and their mask
test('GO.Window: closing a module closes the dialog it owns', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();
	await until(async () => await page.locator('.neo-dialog').count() > 0, 'the note dialog');

	const [main] = await app.queryComponent({className: 'GO.view.MainView'}, ['id']);

	await app.callMethod(main.id, 'closeModule', ['notes']);

	await until(async () => await page.locator('.neo-dialog').count() === 0, 'the dialog to close with the module');
	await until(async () => !await page.locator('.neo-dialog-modal-mask').isVisible().catch(() => false), 'the mask to go');
});
