import {apiSession, component, credentials, ensureModule, expect, login, openSystemSettings, test, until} from 'go-neo-e2e';

// "Have I been Pwned" in neo (FEATURES.md of this folder): System settings → its card, the group whose passwords are
// checked. The module and its setting are put back as they were (the module may have been off: then off again).

let admin, state, before;

test.beforeEach(async ({baseURL}) => {
	state = await ensureModule(baseURL, 'community', 'pwned');
	admin = await apiSession(baseURL, credentials('admin_'));

	const [[, {list: [module]}]] = await admin.call([['Module/get', {ids: [state.id], properties: ['id', 'settings']}, 'g']]);
	before = module.settings
});

/**
 * Module/set that must succeed (apiSession.call() passes notUpdated on)
 * @param {Object} update
 */
async function setModule(update) {
	const [[, {notUpdated}]] = await admin.call([['Module/set', {update: {[state.id]: update}}, 's']]);
	expect(notUpdated ?? null, 'Module/set').toBeNull()
}

test.afterEach(async () => {
	try {
		// the settings first: Module::internalSave() saves them only while the module is enabled
		try {
			await setModule({settings: {enableForGroupId: before.enableForGroupId ?? null}})
		} finally {
			state.wasEnabled === false && await setModule({enabled: false})
		}
	} finally {
		await admin.dispose()
	}
});

test('Have I been Pwned: the checked group is required, picked by name and saved to the module', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	// start from another group (Everyone), so the save is what puts Internal in
	const [, [, {list: groups}]] = await admin.call([['Group/query', {filter: {text: 'Internal'}}, 'q'],
			  ['Group/get', {'#ids': {resultOf: 'q', name: 'Group/query', path: '/ids'}, properties: ['id', 'name']}, 'g']]),
		  group = groups.find(g => g.name === 'Internal');
	await setModule({settings: {enableForGroupId: 2}});
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'community-pwned'),
		  panelId  = await until(() => component(app, {className: 'GO.community.pwned.view.SystemSettingsPanel'}, {rootId: dialogId}), 'the Pwned card'),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
		  groupId  = await component(app, {name: 'settings.enableForGroupId'}, {rootId: panelId});

	await expect(page.locator('#' + panelId)).toContainText("Enable 'Have I Been Pwned' checking for users in a specific group");
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'System settings loaded', 30000);
	expect((await app.getComponent(groupId, ['required'])).required).toBe(true);

	await page.locator(`#${groupId} input`).fill(group.name);
	await page.locator('.neo-list-item:visible', {hasText: group.name}).first().click();
	await page.locator('#' + saveId).click();

	await until(async () => {
		const [[, {list: [module]}]] = await admin.call([['Module/get', {ids: [state.id], properties: ['settings']}, 'g']]);
		return String(module.settings.enableForGroupId) === String(group.id)
	}, 'the group saved')
});
