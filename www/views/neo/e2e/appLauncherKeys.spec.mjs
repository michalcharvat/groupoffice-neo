import {component, expect, login, openModule, test, until} from './neuralLink.mjs';

// GO.view.AppLauncher (6.8 start menu) by mouse and keyboard: the header main menu button opens it with the focus in
// the search field; typing filters the tiles, Enter opens the first match; ArrowDown goes to the tiles, the arrow keys,
// Home and End move between them, ArrowUp from the first row returns to the search field; Escape and a click beside
// the tiles close it and give the focus back to the button; a click on a tile opens that module.
test('app launcher: search + Enter, arrow keys, Home / End, Escape and a click outside', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 1280, height: 800});
	await login(page);

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  buttonId   = await component(app, {reference: 'mainMenuButton'}, {rootId: mainId}),
		  launcherId = await component(app, {reference: 'launcher'}, {rootId: mainId}),
		  launcher   = page.locator('#' + launcherId),
		  tiles      = launcher.locator('.go-app-launcher-tile'),
		  isOpen     = () => app.callMethod(launcherId, 'isOpen'),
		  focusedId  = () => page.evaluate(() => document.activeElement?.id || ''),
		  focusedTile = async () => (await focusedId()).split('__tile-')[1] ?? null,
		  open       = async () => {
			  await page.locator('#' + buttonId).click();
			  await until(isOpen, 'the launcher open (Look & feel main menu: launcher)');
			  await until(async () => (await page.evaluate(() => document.activeElement?.closest('.go-app-launcher-search') !== null)), 'the search field focused')
		  },
		  closedToButton = async () => {
			  await until(async () => !(await isOpen()), 'the launcher closed');
			  await until(async () => (await focusedId()) === buttonId, 'the focus back on the main menu button')
		  };

	// search + Enter opens the first match
	await open();
	const all = await tiles.count();

	expect(all, 'more than one app').toBeGreaterThan(2);
	await page.keyboard.type('notes');
	await until(async () => await tiles.count() < all, 'the tiles filtered');
	await expect(tiles.first()).toContainText('Notes');
	await page.keyboard.press('Enter');
	// an app of this client keeps the focus in the module it opens (only a classic one gives it back to the button)
	await until(async () => !(await isOpen()), 'the launcher closed');
	await until(async () => (await app.getComponent(mainId, ['activeModule'])).activeModule === 'notes', 'notes opened');

	// a new open starts unfiltered
	await open();
	await expect(tiles).toHaveCount(all);

	// arrow keys between the tiles
	await page.keyboard.press('ArrowDown');
	await until(async () => await focusedTile() === '0', 'the first tile focused');
	await page.keyboard.press('ArrowRight');
	await until(async () => await focusedTile() === '1', 'the second tile');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('ArrowLeft');
	await until(async () => await focusedTile() === '0', 'stays on the first tile');
	await page.keyboard.press('End');
	await until(async () => await focusedTile() === String(all - 1), 'the last tile');
	await page.keyboard.press('Home');
	await until(async () => await focusedTile() === '0', 'the first tile again');

	// the next row in the same column, and back up; up from the first row: the search field
	const columns = await tiles.evaluateAll(els => els.filter(el => Math.abs(el.getBoundingClientRect().y - els[0].getBoundingClientRect().y) < 2).length);

	if (all > columns) {
		await page.keyboard.press('ArrowDown');
		await until(async () => await focusedTile() === String(columns), `tile ${columns} below the first`);
		await page.keyboard.press('ArrowUp');
		await until(async () => await focusedTile() === '0', 'back up');
	}

	await page.keyboard.press('ArrowUp');
	await until(async () => (await page.evaluate(() => document.activeElement?.closest('.go-app-launcher-search') !== null)), 'up to the search field');

	// Tab from the search field through the launcher's row (if a module adds one) to the tiles and back: the focus
	// stays in the launcher
	const inSearch = () => page.evaluate(() => document.activeElement?.closest('.go-app-launcher-search') !== null);
	let tileSeen = false;

	for (let i = 0; i < 4 && !(i && await inSearch()); i++) {
		const from = await focusedId();

		await page.keyboard.press('Tab');
		await until(async () => (await focusedId()) !== from, 'the focus moved by Tab');
		expect(await page.evaluate(id => !!document.activeElement?.closest('#' + id), launcherId), 'the focus stays in the launcher').toBe(true);
		tileSeen ||= await focusedTile() !== null
	}

	expect(tileSeen, 'Tab reaches the tiles').toBe(true);
	expect(await inSearch(), 'Tab comes back to the search field').toBe(true);

	// Escape closes it
	await page.keyboard.press('Escape');
	await closedToButton();

	// a click beside the tiles closes it, a click on a tile opens its module
	await open();
	await page.mouse.click(5, 795);
	await closedToButton();

	// from another module: a click on the Notes tile opens Notes
	await openModule(app, 'addressbook');
	await open();
	await page.keyboard.type('notes');
	await until(async () => await tiles.count() < all, 'the tiles filtered');
	await tiles.first().click();
	await until(async () => !(await isOpen()), 'closed by opening an app');
	await until(async () => (await app.getComponent(mainId, ['activeModule'])).activeModule === 'notes', 'notes opened by a click')
});
