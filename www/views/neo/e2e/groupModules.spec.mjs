import {apiCleanUp} from './apiCleanUp.mjs';
import {component, credentials, expect, jmap, login, openSystemSettings, records, searchToolbar, test, until} from './neuralLink.mjs';

// System settings → Groups (GO.groups.SystemSettingsGroupGrid, GroupDialog, GroupModuleGrid): an administrator makes a
// group with a member and a module with one of its rights, changes only the modules later, and deletes the group.
// Admins have every module (locked); the system groups can't be deleted. The module permissions are Module.permissions
// on the server.

const prefix = `e2egm${Date.now()}`;

test.use({locale: 'en-GB'});
// not the member's personal group (named after the user): it goes with the user
test.afterEach(({baseURL}) => apiCleanUp(baseURL, [
	['Group', {text: prefix, hideUsers: true}, g => g.name.startsWith(prefix)],
	['User', {text: prefix, showDisabled: true}, u => u.username.startsWith(prefix), ['id', 'username']]]));

/**
 * The notes module's permissions on the server
 * @param {Object} page
 * @returns {Promise<Object>} groupId → {groupId, rights}
 */
async function notesPermissions(page) {
	const [, [, {list: [notes]}]] = await jmap(page, [['Module/query', {filter: {name: 'notes', package: 'community'}}, 'q'],
		['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'permissions']}, 'g']]);

	return notes.permissions || {}
}

/**
 * The row of a module in the Modules card of a group dialog
 * @param {Object} page
 * @param {String} modulesId GroupModuleGrid id
 * @param {String} label
 */
const moduleRow = (page, modulesId, label) => page.locator(`#${modulesId} [role=row]:visible`).filter({hasText: label}).first();

/**
 * Searches the Modules card for a module like a user and waits for its row
 * @param {Object} page
 * @param {Object} app
 * @param {String} modulesId GroupModuleGrid id
 * @param {String} label
 */
async function findModule(page, app, modulesId, label) {
	await searchToolbar(page, app, await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: modulesId}), label);
	await expect(moduleRow(page, modulesId, label)).toBeVisible({timeout: 20000})
}

/**
 * Clicks the Save button of a dialog and waits until it closed
 */
async function saveAndClose(app, page, dialogId) {
	const saveId = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
	await page.locator('#' + saveId).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save')
}

test('a group with a member and the notes module with "Change note book", then only the modules changed, then deleted', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created}]] = await jmap(page, [['User/set', {create: {u: {username: prefix + 'm', displayName: prefix + ' Member',
			  email: `${prefix}m@example.com`, password: 'Tst-' + prefix + '-pw!', enabled: true}}}, 's']]),
		  memberId = String(created.u.id);

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'groups'),
		  cardId   = await component(app, {className: 'GO.groups.SystemSettingsGroupGrid'}, {rootId: dialogId}),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: cardId}),
		  searchId = await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: cardId});

	// Add: a new group dialog
	await page.locator(`#${cardId} .go-groups-tbar button`).filter({hasText: /^add$/}).first().click();

	let groupId = await component(app, {className: 'GO.groups.GroupDialog'}),
		group   = page.locator('#' + groupId);

	// the new group is prepared (formReady) before a field is filled: the preparation resets the form
	await until(async () => (await app.getComponent(groupId, ['formReady'])).formReady === true, 'the dialog ready');
	await group.locator('input[name="name"]').fill(prefix + ' team');

	// Members: check the user
	const membersId  = await component(app, {className: 'GO.groups.GroupUserGrid'}, {rootId: groupId}),
		  membersGrid = await component(app, {reference: 'grid'}, {rootId: membersId});

	await searchToolbar(page, app, await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: membersId}), prefix);
	await until(async () => (await records(app, membersGrid)).map(r => String(r.id)).join() === memberId, 'only the user found');
	await page.locator(`#${membersGrid} [role=row][data-row-id="0"] [role=gridcell]:has(.go-check-column)`).first().dispatchEvent('click');
	await until(async () => ((await app.getComponent(membersId, ['value'])).value || []).map(String).includes(memberId), 'the user checked');

	// Modules: Notes on, its rights drop-down → Change note book
	await group.getByText('Modules', {exact: true}).first().click();
	const modulesId = await component(app, {className: 'GO.groups.GroupModuleGrid'}, {rootId: groupId});

	await findModule(page, app, modulesId, 'Notes');
	await expect(moduleRow(page, modulesId, 'Notes')).toContainText('-');
	await moduleRow(page, modulesId, 'Notes').locator('[role=gridcell]:has(.go-check-column)').dispatchEvent('click');
	await expect(moduleRow(page, modulesId, 'Notes').locator('.go-group-module-rights')).toHaveText('Use');
	// dispatched like the check: the grid in the dialog has no size of its own for Playwright's click
	await moduleRow(page, modulesId, 'Notes').locator('.go-group-module-trigger').dispatchEvent('click');
	await page.locator('.neo-menu-list:visible .neo-list-item').filter({hasText: 'Change note book'}).first().click();
	await expect(moduleRow(page, modulesId, 'Notes').locator('.go-group-module-rights')).toContainText('Change note book');

	await saveAndClose(app, page, groupId);

	const [, [, {list: [saved]}]] = await jmap(page, [['Group/query', {filter: {text: prefix + ' team'}}, 'q'],
		['Group/get', {'#ids': {resultOf: 'q', name: 'Group/query', path: '/ids'}, properties: ['id', 'name', 'users']}, 'g']]);

	expect(saved.users.map(String)).toContain(memberId);
	await until(async () => (await notesPermissions(page))[saved.id]?.rights?.mayChangeNoteBooks === true, 'notes with mayChangeNoteBooks for the group');

	// the grid shows the group with its member's name
	await searchToolbar(page, app, searchId, prefix);
	await until(async () => (await records(app, gridId)).some(r => String(r.id) === String(saved.id)), 'the group in the grid');
	await expect(page.locator(`#${gridId} .go-groups-cell`).filter({hasText: prefix + ' team'}).first()).toContainText(prefix + ' Member');
	await page.keyboard.press('Escape');

	// only the modules changed: Notes off, saved without a form change
	await app.callMethod(gridId, 'openDialog', [{entityId: String(saved.id)}]);
	groupId = await component(app, {className: 'GO.groups.GroupDialog'});
	group   = page.locator('#' + groupId);
	await group.getByText('Modules', {exact: true}).first().click();
	const modules2 = await component(app, {className: 'GO.groups.GroupModuleGrid'}, {rootId: groupId});
	await findModule(page, app, modules2, 'Notes');

	await expect(moduleRow(page, modules2, 'Notes').locator('.go-group-module-rights')).toContainText('Change note book');
	await moduleRow(page, modules2, 'Notes').locator('[role=gridcell]:has(.go-check-column)').dispatchEvent('click');
	await expect(moduleRow(page, modules2, 'Notes')).not.toContainText('Change note book');
	await saveAndClose(app, page, groupId);
	await until(async () => !(await notesPermissions(page))[saved.id], 'notes taken from the group');

	// Admins: locked
	await app.callMethod(gridId, 'openDialog', [{entityId: '1'}]);
	groupId = await component(app, {className: 'GO.groups.GroupDialog'});
	await page.locator('#' + groupId).getByText('Modules', {exact: true}).first().click();
	const adminModules = await component(app, {className: 'GO.groups.GroupModuleGrid'}, {rootId: groupId});
	await findModule(page, app, adminModules, 'Notes');

	// the check shows Module.permissions like ExtJS (Admins need none there); a click doesn't change it
	const adminCheck = moduleRow(page, adminModules, 'Notes').locator('.go-check-column'),
		adminChecked = await adminCheck.getAttribute('aria-checked');
	await moduleRow(page, adminModules, 'Notes').locator('[role=gridcell]:has(.go-check-column)').dispatchEvent('click');
	await expect(adminCheck).toHaveAttribute('aria-checked', adminChecked);
	expect(await app.callMethod(adminModules, 'isModified')).toBe(false);
	await expect(moduleRow(page, adminModules, 'Notes').locator('.go-group-module-trigger')).toHaveCount(0);
	await app.callMethod(groupId, 'close');

	// row menu: Delete for the new group after the confirmation; the system group Admins can't be deleted
	await searchToolbar(page, app, searchId, prefix);
	await until(async () => (await records(app, gridId)).length === 1, 'only the new group');
	await page.keyboard.press('Escape');
	await page.locator(`#${gridId} [role=row]:visible`).filter({hasText: prefix}).first().locator('[role=gridcell]').first().click({button: 'right'});
	await page.locator('.neo-menu-list:visible .neo-list-item').filter({hasText: 'Delete'}).click();
	const confirmId = await component(app, {className: 'GO.view.ConfirmDialog'});
	await page.locator('#' + await component(app, {reference: 'default-button'}, {rootId: confirmId})).click();
	await until(async () => {
		const [[, {notFound}]] = await jmap(page, [['Group/get', {ids: [saved.id], properties: ['id']}, 'g']]);
		return (notFound || []).length === 1
	}, 'the group deleted');

	await searchToolbar(page, app, searchId, 'Admins');
	await until(async () => (await records(app, gridId)).some(r => String(r.id) === '1'), 'Admins in the grid');
	await page.keyboard.press('Escape');
	await page.locator(`#${gridId} [role=row]:visible`).filter({hasText: /^Admins/}).first().locator('[role=gridcell]').first().click({button: 'right'});
	await expect(page.locator('.neo-menu-list:visible .neo-list-item').filter({hasText: 'Delete'})).toHaveClass(/disabled/);
	await page.keyboard.press('Escape');

	// Group defaults: the default permissions of new groups
	await page.locator(`#${cardId} .go-groups-tbar button`).filter({hasText: /^settings$/}).first().click();
	const defaultsId = await component(app, {className: 'GO.defaultpermissions.ShareWindow'});
	expect((await app.getComponent(defaultsId, ['title'])).title).toContain('Groups');
	await app.callMethod(defaultsId, 'close')
});
