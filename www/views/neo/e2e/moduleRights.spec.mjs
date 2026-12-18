import {component, credentials, expect, jmap, login, openSystemSettings, test, until} from './neuralLink.mjs';

// System settings → Modules → Permissions of a module (GO.modules.GroupRights): neo.mjs 14.1 refused to create the
// dialog (a `module` class field shadowed the `module` config). Opens it from the notes tile like a user, flips one
// right of the first group, saves and checks the server; the module's permissions are put back afterwards.
// NEO_SCREENSHOTS=<folder> saves the dialog in the light and the dark theme.

/**
 * The notes module as the server has it
 * @param {Object} page
 * @returns {Promise<Object>} id, permissions
 */
async function notesModule(page) {
	const [[, {ids}]] = await jmap(page, [['Module/query', {filter: {name: 'notes', package: 'community'}}, 'q']]),
		  [[, {list}]] = await jmap(page, [['Module/get', {ids, properties: ['id', 'permissions']}, 'g']]);

	return list[0]
}

test('module permissions dialog opens, changes a right and saves', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page, credentials('admin_'));

	const original = await notesModule(page),
		  app      = await neuralLink.connectToApp('go');

	expect(Object.keys(original.permissions).length, 'notes has groups to change').toBeGreaterThan(0);

	try {
		await openSystemSettings(app, 'modules');
		// the module's tile (GO.systemsettings.ModuleTiles), its Permissions button
		await page.locator('.go-module-tile').filter({has: page.locator('.go-module-tile-name', {hasText: /^Notes$/})})
			.locator('button[aria-label="Permissions"]').click();

		const dialogId = await component(app, {className: 'GO.modules.GroupRights'}),
			  tableId  = await component(app, {reference: 'table'}, {rootId: dialogId}),
			  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the groups loaded');

		const records = (await app.getComponent(tableId, ['records'])).records;
		expect(records.length).toBe(Object.keys(original.permissions).length);

		// not Admins (group 1): it has every right anyway. A check box cell of the grid (GO.grid.CheckColumn)
		const row     = page.locator(`#${dialogId} .go-actiontable-row:not([data-record-id="1"])`).first(),
			  box     = row.locator('[role=gridcell]:has(.go-check-column)').first(),
			  groupId = await row.getAttribute('data-record-id'),
			  right   = await box.getAttribute('data-field'),
			  before  = !!original.permissions[groupId]?.rights?.[right];

		if (process.env.NEO_SCREENSHOTS) {
			await page.locator('#' + dialogId).screenshot({path: `${process.env.NEO_SCREENSHOTS}/module-rights-light.png`});
			await page.evaluate(() => document.body.classList.add('dark'));
			await page.locator('#' + dialogId).screenshot({path: `${process.env.NEO_SCREENSHOTS}/module-rights-dark.png`});
			await page.evaluate(() => document.body.classList.remove('dark'))
		}

		// keyboard: the box is a focusable button, Space toggles it and again back (the old native check boxes)
		const button = box.locator('button.go-check-column'),
			  state  = () => button.getAttribute('aria-checked');

		await expect(button).not.toHaveAttribute('tabindex', '-1');
		await button.focus();
		const initial = await state();
		await page.keyboard.press('Space');
		await until(async () => await state() !== initial, 'Space toggled the box');
		await page.keyboard.press('Space');
		await until(async () => await state() === initial, 'Space toggled the box back');

		await box.click();
		await page.locator(`#${dialogId} button`).getByText('Save', {exact: true}).click();

		await until(async () => !!(await notesModule(page)).permissions[groupId]?.rights?.[right] !== before,
			`${right} of group ${groupId} saved`);

		// unchecking a right must not drop the group (its read access) or touch the other groups
		const saved = (await notesModule(page)).permissions;
		expect(Object.keys(saved).sort(), 'every group kept').toEqual(Object.keys(original.permissions).sort());
		for (const [id, p] of Object.entries(original.permissions)) {
			id !== groupId && expect(saved[id], `group ${id} untouched`).toEqual(p)
		}
	} finally {
		const [[, result]] = await jmap(page, [['Module/set', {update: {[original.id]: {permissions: original.permissions}}}, 's']]);
		expect(result.notUpdated, 'the permissions of notes put back').toBeFalsy()
	}
});
