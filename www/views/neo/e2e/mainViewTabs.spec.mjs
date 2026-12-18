import {component, credentials, expect, jmap, login, openDetail, openModule, test, until} from './neuralLink.mjs';

// The shell's module tabs and avatar menu (GO.view.MainView, classic MainLayout + amd TabCloseMenu): the tab's
// context menu (Close, Close others, Close all, Open in new window and back, Move to window 2), and the avatar
// menu's About, Register and Logout.

/**
 * @returns {Promise<{app: Object, mainId: String, tabs: Function, hash: Function}>}
 */
async function shell(neuralLink) {
	const app    = await neuralLink.connectToApp('go'),
		  mainId = await component(app, {className: 'GO.view.MainView'});

	return {
		app, mainId,
		tabs: () => app.callMethod(mainId, 'getTabs'),
		hash: async () => (await app.getComponent(mainId, ['activeHash'])).activeHash
	}
}

const tabMenu = async (page, app, name) => {
	const id = await component(app, {reference: 'module-' + name}),
		  tab = page.locator('#' + id);
	// a real right click (mousedown, contextmenu, mouseup): the menu stays open
	await tab.click({button: 'right'});
	await expect(page.getByRole('menuitem', {name: 'Close all'})).toBeVisible();
	return page
};

test('module tab menu: Close, Close others, Close all', async ({neuralLink, page}) => {
	await login(page);
	const {app, tabs, hash} = await shell(neuralLink);

	for (const name of ['notes', 'bookmarks', 'addressbook']) {
		await openModule(app, name)
	}
	await until(async () => (await tabs()).filter(n => ['notes', 'bookmarks', 'addressbook'].includes(n)).length === 3, 'three tabs');

	// Close on the active tab: it goes, the address moves to the last open module
	await (await tabMenu(page, app, 'addressbook')).getByRole('menuitem', {name: /\sClose$/}).click();
	await until(async () => !(await tabs()).includes('addressbook'), 'addressbook closed');
	await until(async () => ['notes', 'bookmarks'].includes(await hash()), 'routed to an open module');

	// Close others keeps notes, and shows it
	await openModule(app, 'addressbook');
	await (await tabMenu(page, app, 'notes')).getByRole('menuitem', {name: 'Close others'}).click();
	await until(async () => JSON.stringify(await tabs()) === '["notes"]', 'only notes left');
	await until(async () => (await hash()) === 'notes', 'notes shown');

	// Close all: no tab, no module in the address
	await (await tabMenu(page, app, 'notes')).getByRole('menuitem', {name: 'Close all'}).click();
	await until(async () => (await tabs()).length === 0, 'no tabs');
	await until(async () => !(await hash()), 'no module routed')
});

test('module tab menu: a scroll of the tab strip leaves it open', async ({neuralLink, page}) => {
	await login(page);
	const {app, tabs} = await shell(neuralLink);

	for (const name of ['notes', 'bookmarks', 'addressbook']) {
		await openModule(app, name)
	}
	await until(async () => (await tabs()).filter(n => ['notes', 'bookmarks', 'addressbook'].includes(n)).length === 3, 'three tabs');

	// a narrow strip, so it scrolls
	const tab = page.locator('#' + await component(app, {reference: 'module-notes'}));
	await tab.evaluate(el => el.parentElement.style.maxWidth = '200px');

	// the strip scrolls while the menu is open, as a tab scrolled into view does under a busy App worker: its scroll
	// event came after the right click and closed the menu at once
	await tabMenu(page, app, 'notes');
	const open  = await tabs(),
		  moved = await tab.evaluate(el => new Promise(resolve => {
			  const strip = el.parentElement, before = strip.scrollLeft;

			  strip.addEventListener('scroll', () => resolve(strip.scrollLeft !== before), {once: true});
			  strip.scrollLeft += before > 60 ? -60 : 60
		  }));
	expect(moved).toBe(true);
	// the App worker gets the scroll event after the main thread
	await page.waitForTimeout(500);
	await page.getByRole('menuitem', {name: /\sClose$/}).click();
	await until(async () => JSON.stringify(await tabs()) === JSON.stringify(open.filter(name => name !== 'notes')), 'only notes closed')
});

test('module tab menu: Open in new window and back, Move to window 2', async ({neuralLink, page, context}) => {
	test.setTimeout(120000);
	await login(page);
	const {app, tabs} = await shell(neuralLink);

	await openModule(app, 'notes');

	// the popup is a window of the same App worker; its view moves there and a placeholder stays
	const popupPromise = context.waitForEvent('page');
	await (await tabMenu(page, app, 'notes')).getByRole('menuitem', {name: 'Open in new window'}).click();
	const popup = await popupPromise;
	await expect(page.getByText('Notes is open in a separate window.')).toBeVisible({timeout: 30000});
	await until(async () => (await app.getComponent(await component(app, {className: 'GO.view.PopupView'}), ['id'])).id, 'the popup view');

	// "Open in new window" is disabled while it is out
	const menu = await tabMenu(page, app, 'notes');
	await expect(menu.getByRole('menuitem', {name: 'Open in new window'})).toHaveAttribute('aria-disabled', 'true');
	await page.keyboard.press('Escape');

	const closed = popup.waitForEvent('close', {timeout: 30000});
	await page.getByRole('button', {name: 'Bring it back'}).click();
	await closed;
	await expect(page.getByText('Notes is open in a separate window.')).toHaveCount(0);
	expect(await tabs()).toContain('notes');

	// a second window of the session: the tab moves there with its route
	const second = await context.newPage();
	await second.goto('/');
	await expect(second.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
	await (await tabMenu(page, app, 'notes')).getByRole('menuitem', {name: /Move to window 2/}).click();
	await until(async () => !(await tabs()).includes('notes'), 'notes left this window');
	await expect(page.locator('.neo-toast', {hasText: 'Notes moved to window 2.'})).toBeVisible();
	await until(async () => /#notes/.test(second.url()), 'window 2 routed to notes');
	await second.close()
});

test('avatar menu: About, Register (admin) and Logout', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));
	const {app} = await shell(neuralLink);
	const avatar = () => page.locator('.go-header-avatar').click();

	await avatar();
	await page.getByRole('menuitem', {name: 'About GroupOffice'}).click();
	const aboutId = await component(app, {className: 'GO.dialog.AboutDialog'});
	await expect(page.locator('#' + aboutId)).toBeVisible();
	await app.callMethod(aboutId, 'close');

	await avatar();
	await page.getByRole('menuitem', {name: 'Register'}).click();
	const licenseId = await component(app, {className: 'GO.license.LicenseDialog'});
	await expect(page.locator('#' + licenseId)).toBeVisible();
	await app.callMethod(licenseId, 'close');

	// Logout: the login form, also after a reload (no session to restore)
	await avatar();
	await page.getByRole('menuitem', {name: 'Logout'}).click();
	await expect(page.locator('input[name=username]')).toBeVisible({timeout: 30000});
	await page.reload();
	await expect(page.locator('input[name=username]')).toBeVisible({timeout: 30000});
	await expect(page.locator('.go-header-avatar')).toHaveCount(0)
});

test('Ctrl+P prints the shown note: its detail goes to a sandboxed print frame', async ({neuralLink, page}) => {
	await login(page);
	const name = 'e2e-c07-print-' + Date.now(),
		  [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created: {a: {id}}}]] = await jmap(page, [['Note/set', {create: {a: {name, noteBookId: bookId, content: '<p>printed body</p>'}}}, 's']]);

	try {
		const {app} = await shell(neuralLink);
		await openDetail(app, 'notes/note/' + id);

		// the frame goes again after the (headless) print: record what was added
		await page.evaluate(() => {
			window.e2ePrinted = [];
			new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(node => node.tagName === 'IFRAME'
				&& window.e2ePrinted.push({sandbox: node.getAttribute('sandbox'), html: node.srcdoc}))))
				.observe(document.body, {childList: true})
		});
		await page.keyboard.press('ControlOrMeta+KeyP');

		const printed = await until(() => page.evaluate(() => window.e2ePrinted[0]), 'the print frame');
		expect(printed.sandbox, 'no scripts in the copy').not.toContain('allow-scripts');
		expect(printed.html).toContain(name);
		expect(printed.html).toContain('printed body')
	} finally {
		const [[, {destroyed}]] = await jmap(page, [['Note/set', {destroy: [id]}, 'd']]);
		expect(destroyed?.map(String), 'note deleted').toContain(String(id))
	}
});
