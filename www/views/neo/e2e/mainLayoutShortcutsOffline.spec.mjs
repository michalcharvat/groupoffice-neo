import {cleanUp, component, expect, login, openModule, test, until} from 'go-neo-e2e';

// ExtJS MainLayout.js gaps of GO.view.MainView: Ctrl/Cmd+Shift+N opens the "+" menu, Ctrl/Cmd+Shift+M the main menu
// (with the hint in their tooltips), the "Browser is offline" dialog, the "Success" toast after a quick add.
const name = `e2e quickadd ${Date.now()}`;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name);
	await cleanUp(page, 'CalendarEvent', 'title', name)
});

test('main layout: Ctrl+Shift+N / M, offline dialog, Success after a quick add', async ({neuralLink, page, context}) => {
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  mainId   = await component(app, {className: 'GO.view.MainView'}),
		  addId    = await component(app, {reference: 'addButton'}, {rootId: mainId}),
		  menuId   = await component(app, {reference: 'mainMenuButton'}, {rootId: mainId}),
		  addMenu  = page.locator('.go-menu').getByText('Note', {exact: true}),
		  launcherId = await component(app, {reference: 'launcher'}, {rootId: mainId}),
		  // the launcher, or the list (Look & feel "list") with the modules
		  mainMenuOpen = async () => await app.callMethod(launcherId, 'isOpen') === true
			  || await page.locator('.go-menu').getByText('Notes', {exact: true}).isVisible();

	// the tooltips name the keys (ExtJS: "Add (CTRL + SHIFT + N)", ⌘ + ⇧ on a Mac)
	expect((await app.getComponent(addId, ['tooltip'])).tooltip.text).toMatch(/\((CTRL \+ SHIFT|⌘ \+ ⇧) \+ N\)$/);
	expect((await app.getComponent(menuId, ['tooltip'])).tooltip.text).toMatch(/\((CTRL \+ SHIFT|⌘ \+ ⇧) \+ M\)$/);

	// Ctrl+Shift+N opens the "+" menu; a second press keeps it open
	await page.keyboard.press('Control+Shift+N');
	await expect(addMenu).toBeVisible();
	await page.keyboard.press('Control+Shift+N');
	await expect(addMenu).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(addMenu).toBeHidden();

	// Ctrl+Shift+M opens the main menu (launcher or list, by the user's setting)
	await page.keyboard.press('Control+Shift+M');
	await until(mainMenuOpen, 'the main menu open');
	await page.keyboard.press('Escape');

	// offline: a modal dialog that waits for the connection, gone when it is back
	const offline = page.locator('.go-wait-dialog').filter({hasText: 'Waiting for connection to return...'});
	await context.setOffline(true);
	await expect(offline).toBeVisible();
	await expect(offline).toContainText('Browser is offline');
	await context.setOffline(false);
	await expect(offline).toHaveCount(0);

	// header "+" → Note, saved: "Success" (ExtJS go.Notifier.flyout)
	await openModule(app, 'notes');
	await page.keyboard.press('Control+Shift+N');
	await addMenu.click();
	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the note dialog ready');
	await page.locator(`#${dialogId} input[name=name]`).fill(name);
	await page.locator('#' + saveId).click();
	const toast = page.locator('.neo-toast').filter({hasText: 'The data was saved successfully'});
	await expect(toast.first()).toBeVisible();
	await expect(toast).toHaveCount(1); // the note dialog fires save and saved: one toast
	await until(async () => !await toast.count(), 'the toast gone');

	// header "+" → Event: the calendar's own editor ('saved')
	await page.keyboard.press('Control+Shift+N');
	await page.locator('.go-menu').getByText('Event', {exact: true}).click();
	const eventId = await component(app, {className: 'GO.community.calendar.EventDialog'});
	await page.locator(`#${eventId} input[name=title]`).fill(name);
	await app.callMethod(eventId, 'submit');
	await expect(toast.first()).toBeVisible();
});
