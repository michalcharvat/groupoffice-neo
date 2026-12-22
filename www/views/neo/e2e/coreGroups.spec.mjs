import {component, credentials, expect, jmap, login, openModule, openSystemSettings, records, test, until} from './neuralLink.mjs';

// The group components of the core screens (docs/neo-code-style.md, "Core pickers: decisions"): GroupDialog and GroupMemberWindow
// list users through GO.groups.GroupUserGrid, User defaults picks groups with GO.groups.GroupChips and the address
// book with addressbook's AddressBookCombo. Reads only, saves nothing. NEO_SCREENSHOTS=<folder> saves the dialogs in
// the light and the dark theme.
const ADMINS = '1', ADMIN_USER = '1';

/**
 * The loaded rows of a GO.form.multiselect.Field: the records of its grid
 * @param {Object} app
 * @param {String} id
 * @returns {Promise<Object[]>}
 */
async function rows(app, id) {
	return records(app, await component(app, {reference: 'grid'}, {rootId: id}))
}

/**
 * Whether the logged in session has a capability (an installed module the user may use)
 * @param {Object} page
 * @param {String} name e.g. `go:community:notes`
 * @returns {Promise<Boolean>}
 */
async function hasCapability(page, name) {
	return name in ((await (await page.request.get('/api/jmap.php')).json()).capabilities || {})
}

/**
 * Saves a screenshot of a component in the light and the dark theme when NEO_SCREENSHOTS is set.
 * @param {Object} page
 * @param {String} id component id
 * @param {String} name file name prefix
 */
async function screenshots(page, id, name) {
	if (!process.env.NEO_SCREENSHOTS) {
		return
	}

	await new Promise(resolve => setTimeout(resolve, 500));
	await page.locator('#' + id).screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-light.png`});
	await page.evaluate(() => document.body.classList.add('dark'));
	await page.locator('#' + id).screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-dark.png`});
	await page.evaluate(() => document.body.classList.remove('dark'))
}

test('group dialog, group members and user defaults use the group components', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	// System settings → Groups → edit Admins: the members are a GroupUserGrid, the admin checked
	await openSystemSettings(app, 'groups');

	const groupGrid = await component(app, {className: 'GO.groups.SystemSettingsGroupGrid'}),
		  gridId    = await component(app, {reference: 'grid'}, {rootId: groupGrid});

	await app.callMethod(gridId, 'openDialog', [{entityId: ADMINS}]);

	const dialogId  = await component(app, {className: 'GO.groups.GroupDialog'}),
		  membersId = await component(app, {className: 'GO.groups.GroupUserGrid'}, {rootId: dialogId});

	await until(async () => (await rows(app, membersId)).some(r => String(r.id) === ADMIN_USER), 'the users of the members list');
	await until(async () => ((await app.getComponent(membersId, ['value'])).value || []).map(String).includes(ADMIN_USER),
		'the admin checked as a member');
	expect((await app.getComponent(membersId, ['name'])).name).toBe('users');
	await screenshots(page, dialogId, 'group-dialog');

	// Permissions card: "View members" of the Admins row opens GroupMemberWindow, a read-only GroupUserGrid
	await page.locator('#' + dialogId).getByText('Permissions', {exact: true}).first().click();
	await page.locator(`#${dialogId} .go-sharepanel-members[data-group-id="${ADMINS}"]`).click();

	const memberWin  = await component(app, {className: 'GO.groups.GroupMemberWindow'}),
		  memberList = await component(app, {className: 'GO.groups.GroupUserGrid'}, {rootId: memberWin});

	await until(async () => (await rows(app, memberList)).some(r => String(r.id) === ADMIN_USER), 'the members of Admins');
	expect((await app.getComponent(memberList, ['checkable'])).checkable).toBe(false);
	await screenshots(page, memberWin, 'group-members');
	await app.callMethod(memberWin, 'close');
	await app.callMethod(dialogId, 'close');

	// System settings → Users → User defaults: GroupChips without personal groups, the address books the admin may write
	const settingsId = await openSystemSettings(app, 'users'),
		  userGrid   = await component(app, {className: 'GO.users.SystemSettingsUserGrid'}, {rootId: settingsId});

	await app.callMethod(userGrid, 'openDefaults');

	const defaultsId = await component(app, {className: 'GO.users.UserDefaultsWindow'}),
		  chipsId    = await component(app, {className: 'GO.groups.GroupChips'}, {rootId: defaultsId}),
		  chips      = await app.getComponent(chipsId, ['name', 'entity', 'jmapFilter', 'labelText']);

	expect(chips).toMatchObject({name: 'settings.defaultGroups', entity: 'Group', jmapFilter: {hideUsers: true, excludeEveryone: true}});
	expect(chips.labelText).toBeTruthy();

	if (await hasCapability(page, 'go:community:addressbook')) {
		const bookId = await component(app, {className: 'GO.community.addressbook.form.AddressBookCombo'}, {rootId: defaultsId}),
			  book   = await app.getComponent(bookId, ['name', 'jmapFilter']);

		expect(book).toMatchObject({name: 'settings.userAddressBookId', jmapFilter: {permissionLevel: 30}});
	}
	await screenshots(page, defaultsId, 'user-defaults');
	await app.callMethod(defaultsId, 'close')
});

test('a user without admin rights sees the members of a group through a note book\'s permissions', async ({neuralLink, page}) => {
	await login(page);
	test.skip(!await hasCapability(page, 'go:community:notes'), 'the test user needs the notes module');

	const [, [, {list}]] = await jmap(page, [
			  ['NoteBook/query', {}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name']}, 'g']
		  ]);

	test.skip(!list.length, 'the test user needs a note book');

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'openNoteBookDialog', [list[0]]);

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteBookDialog'}),
		  panelId  = await component(app, {reference: 'sharePanel'}, {rootId: dialogId});

	await app.setProperties(await component(app, {reference: 'cards'}, {rootId: dialogId}), {activeIndex: 1});
	const shareGridId = await component(app, {reference: 'grid'}, {rootId: panelId});

	await until(async () => {
		const g = await app.getComponent(shareGridId, ['store.isLoading', 'store.count']);

		return !g['store.isLoading'] && g['store.count'] > 0
	}, 'the groups of ' + list[0].name);

	const button  = page.locator(`#${panelId} .go-sharepanel-members`).first(),
		  groupId = await button.getAttribute('data-group-id');

	await button.click();

	const memberWin  = await component(app, {className: 'GO.groups.GroupMemberWindow'}),
		  memberList = await component(app, {className: 'GO.groups.GroupUserGrid'}, {rootId: memberWin});

	// the list asks Principal/query {groupId}: it shows as many members as the server finds (an empty group: none)
	const [[, {ids}]] = await jmap(page, [['Principal/query', {filter: {groupId}}, 'm']]);

	const memberGrid = await component(app, {reference: 'grid'}, {rootId: memberList});

	await until(async () => {
		const p = await app.getComponent(memberGrid, ['store.isLoading', 'store.jmapFilter']),
			  loaded = await records(app, memberGrid);

		return !p['store.isLoading'] && String(p['store.jmapFilter']?.groupId) === groupId
			&& ids.slice(0, 20).every(id => loaded.some(r => String(r.id) === String(id)))
	}, 'the members of group ' + groupId);
	expect((await app.getComponent(memberList, ['checkable'])).checkable).toBe(false);
	await screenshots(page, memberWin, 'group-members-neotest');
	await app.callMethod(memberWin, 'close');
	await app.callMethod(dialogId, 'close')
});
