import {apiSession, component, credentials, expect, openModule, records, until} from 'go-neo-e2e';

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Opens the address book (logged in), waits for its first load and returns the ids of its parts and user-like
 * actions on them: the address book specs drive the view through its rows, menus and buttons.
 * @param {import('@playwright/test').Page} page
 * @param {Object} app
 * @returns {Promise<Object>}
 */
export async function abHelpers(page, app) {
	const viewId = await openModule(app, 'addressbook');

	await app.callMethod(viewId, 'initialLoad.then');

	const ids = {
		viewId,
		gridId      : await component(app, {reference: 'grid'}, {rootId: viewId}),
		treeId      : await component(app, {reference: 'tree'}, {rootId: viewId}),
		navId       : await component(app, {reference: 'navList'}, {rootId: viewId}),
		titleId     : await component(app, {reference: 'tableTitle'}, {rootId: viewId}),
		newButtonId : await component(app, {reference: 'newButton'}, {rootId: viewId}),
		moreButtonId: await component(app, {reference: 'moreButton'}, {rootId: viewId}),
		detailId    : await component(app, {reference: 'detail'}, {rootId: viewId})
	};

	const westToolbar = page.locator(`#${viewId} .neo-toolbar`, {has: page.locator('h4', {hasText: /^Address books$/})}),
		  itemText    = text => new RegExp('^\\s*([a-z_]+)?\\s*' + escape(text) + '\\s*(chevron_right)?\\s*$'),
		  menuItem    = text => page.locator('.neo-menu-list:visible .neo-list-item').filter({hasText: itemText(text)}).first(),
		  // an item of the sub menu opened last (passing over another item on the way may open its sub menu too)
		  subItem     = text => page.locator('.neo-menu-list:visible').filter({has: page.locator('.neo-list-item').filter({hasText: itemText(text)})}).locator('.neo-list-item').filter({hasText: itemText(text)}),
		  treeRow     = name => page.locator(`#${ids.treeId} .neo-list-item`).filter({has: page.locator('.go-tree-label', {hasText: new RegExp('^' + escape(name) + '$')})}),
		  gridRecords = () => records(app, ids.gridId),
		  // a grid row by the record's name; the row's DOM has its store index
		  gridRow     = async name => {
			  const index = await until(async () => {
				  const i = (await gridRecords()).findIndex(r => r.name === name);
				  return i > -1 ? String(i) : null
			  }, name + ' in the grid');
			  return page.locator(`#${ids.gridId} [role=row][data-row-id="${index}"]`)
		  };

	return {
		...ids,
		menuItem, subItem, treeRow, gridRecords, gridRow,

		/** the west toolbar's "+" (the open search field covers it: closed first) */
		async addBook() {
			const back = westToolbar.locator('.go-toolbar-overlay button').first();

			await back.isVisible() && await back.click();
			await westToolbar.locator('button', {hasText: /^add$/}).click()
		},

		/** the tree's search (west toolbar) */
		async searchTree(text) {
			const field = westToolbar.locator('.go-toolbar-overlay input');

			await field.isVisible() || await westToolbar.locator('button', {hasText: /^search$/}).click();
			await field.fill(text);
			await field.press('Enter')
		},

		/** the grid toolbar's search */
		async searchGrid(text) {
			const {parentId} = await app.getComponent(ids.newButtonId, ['parentId']),
				  field      = page.locator(`#${parentId} .go-toolbar-overlay input`);

			await field.isVisible() || await page.locator(`#${parentId}`).locator('button', {hasText: /^search$/}).first().click();
			await field.fill(text);
			await field.press('Enter')
		},

		async treeRoots() {
			return (await app.getComponent(ids.treeId, ['roots'])).roots || []
		},

		async title() {
			return (await app.getComponent(ids.titleId, ['title'])).title
		},

		/** a click on a view of the navigation (All contacts, Starred, Organization, Contacts) */
		async nav(text) {
			await page.locator(`#${ids.navId} .neo-list-item`, {hasText: new RegExp(escape(text) + '\\s*$')}).first().click()
		},

		/** a tree row's ⋮ → item */
		async treeMenu(name, text) {
			const row = treeRow(name);

			await row.hover();
			await row.locator('.go-row-menu').click();
			await expect(menuItem(text)).toBeVisible();
			await menuItem(text).click()
		},

		/** right click on a contact's row → item (→ sub item) */
		async contactMenu(name, text, sub = null) {
			await (await gridRow(name)).click({button: 'right'});
			// the menu shows after it read the groups from the server: seconds on a busy server
			await expect(menuItem(text)).toBeVisible({timeout: 15000});

			if (sub) {
				await menuItem(text).hover();
				await menuItem(text).click();
				await expect(subItem(sub)).toBeVisible();
				await subItem(sub).click()
			} else {
				await menuItem(text).click()
			}
		},

		/** fills the name of the open dialog, clicks Save and waits until it closes */
		async saveNameDialog(className, name) {
			const dialogId = await component(app, {className}),
				  nameId   = await component(app, {name: 'name'}, {rootId: dialogId}),
				  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

			await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, className + ' ready');
			await page.locator(`#${nameId} input`).fill(name);
			await page.locator('#' + saveId).click();
			await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, className + ' to close after save')
		},

		/** the open confirm dialog's default button (Yes / OK) */
		async clickYes() {
			const dialogId = await component(app, {className: 'GO.view.ConfirmDialog'});

			await page.locator('#' + await component(app, {reference: 'default-button'}, {rootId: dialogId})).click();
			await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the confirm dialog to close')
		}
	}
}

/**
 * Address books for a test, made by an administrator (the test user may not create books: mayChangeAddressbooks) and
 * shared with the test user's personal group at `level` (50: manage). `dispose()` deletes them with their contacts.
 * @param {String} baseURL the `baseURL` fixture
 * @param {String[]} names
 * @param {Number} [level=50]
 * @returns {Promise<{ids: String[], admin: Object, dispose: Function}>}
 */
export async function sharedBooks(baseURL, names, level = 50) {
	const admin = await apiSession(baseURL, credentials('admin_')),
		  {username} = credentials(),
		  [[, {ids: userIds}]] = await admin.call([['User/query', {filter: {text: username}}, 'q']]),
		  [[, {list: users}]] = await admin.call([['User/get', {ids: userIds, properties: ['username', 'personalGroup']}, 'g']]),
		  // the test user exactly: the text filter also finds other user names containing it
		  {personalGroup} = users.find(u => u.username === username),
		  [[, {created}]] = await admin.call([['AddressBook/set', {create: Object.fromEntries(names.map((name, i) => ['b' + i, {name, acl: {[personalGroup.id]: level}}]))}, 's']]);

	return {
		admin,
		ids: names.map((n, i) => String(created['b' + i].id)),
		async dispose() {
			await admin.call([['AddressBook/set', {destroy: Object.values(created).map(b => b.id)}, 'd']]).catch(() => {});
			await admin.dispose()
		}
	}
}
