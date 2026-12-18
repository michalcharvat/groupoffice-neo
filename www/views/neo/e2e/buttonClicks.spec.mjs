import {component, credentials, expect, login, openModule, test, until} from './neuralLink.mjs';

// GOUI Button parity: a double click runs the handler once (Notes "+" opens one note dialog), and with one toolbar
// menu open, the pointer on a sibling menu button opens that menu instead (Buttons demo, #dev/buttons).

test('a double click on Notes "+" opens one note dialog', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  addId  = await component(app, {className: 'GO.button.SplitButton'}, {rootId: viewId});

	// enabled once the note books loaded (syncNewButton)
	await until(async () => !(await app.getComponent(addId, ['disabled'])).disabled, 'the + button to be enabled');

	await page.locator('#' + addId).dblclick();
	await until(() => component(app, {className: 'GO.community.notes.view.NoteDialog'}), 'a note dialog');
	// a second dialog would follow the first within a few frames
	await page.waitForTimeout(1000);

	const dialogs = await app.queryComponent({className: 'GO.community.notes.view.NoteDialog'}, ['id']);

	expect(dialogs.length).toBe(1);

	for (const {id} of dialogs) {
		await app.callMethod(id, 'close', [false])
	}
});

test('with a toolbar menu open, hovering a sibling menu button switches to its menu', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/buttons', windowId);

	// Menu and ⋮: the wide Color menu would cover the Menu button
	const toolbar    = page.locator('h3:text-is("A toolbar with menu buttons") + *'),
		  menuButton = toolbar.getByRole('button', {name: 'Menu', exact: true}),
		  moreButton = toolbar.getByRole('button', {name: 'more_vert'}),
		  menus      = page.locator('.neo-menu-list:visible');

	// no menu open: hovering opens nothing
	await moreButton.hover();
	await page.waitForTimeout(300);
	await expect(menus).toHaveCount(0);

	await menuButton.click();
	await expect(page.getByRole('menuitem', {name: 'Alerts'})).toBeVisible();

	await moreButton.hover();
	await expect(page.getByRole('menuitem', {name: 'Item 1'})).toBeVisible();
	await expect(page.getByRole('menuitem', {name: 'Alerts'})).toHaveCount(0);
	await expect(menus).toHaveCount(1);

	// Escape returns focus to the button whose menu it closes (document.activeElement: toBeFocused() reports
	// "inactive" for the worker-driven focus)
	const focused = () => page.evaluate(() => document.activeElement?.closest('.neo-menu-list') ? 'menu' : document.activeElement?.id);

	await expect.poll(focused).toBe('menu');
	await page.keyboard.press('Escape');
	await expect(menus).toHaveCount(0);
	await expect.poll(focused).toBe(await moreButton.getAttribute('id'));

	// and back
	await moreButton.click();
	await expect(page.getByRole('menuitem', {name: 'Item 1'})).toBeVisible();
	await menuButton.hover();
	await expect(page.getByRole('menuitem', {name: 'Alerts'})).toBeVisible();
	await expect(menus).toHaveCount(1);

	await page.keyboard.press('Escape');
	await expect(menus).toHaveCount(0)
});
