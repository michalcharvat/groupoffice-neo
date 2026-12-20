import {cleanUp, component, credentials, expect, jmap, login, openDetail, openSystemSettings, records, searchToolbar, test, until} from './neuralLink.mjs';

// The record grids of System settings on a phone (390x844): GO.grid.GridPanel `phoneList` shows GO.list.ListTile rows
// instead of the table; the toolbar search narrows them, a tap opens the record's dialog (entityActions: the double
// click of the desktop), a swipe gives the row menu. Real touch input (hasTouch), as GO.list.plugin.SwipeActions
// ignores the mouse. NEO_E2E_SHOTS=<dir> saves screenshots.

const shots = process.env.NEO_E2E_SHOTS;

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

/**
 * A horizontal touch swipe over the element: leftwards (dx < 0) from its right part, rightwards from its left part.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} locator
 * @param {Number} dx px
 */
async function swipe(page, locator, dx) {
	const box   = await locator.boundingBox(),
		  cdp   = await page.context().newCDPSession(page),
		  y     = box.y + box.height / 2,
		  x0    = box.x + box.width * (dx < 0 ? .8 : .2),
		  touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]});

	await touch('touchStart', x0);

	for (let step = 1; step <= 10; step++) {
		await touch('touchMove', x0 + dx * step / 10);
		await page.waitForTimeout(16)
	}

	await touch('touchEnd', x0 + dx);
	await cdp.detach()
}

/**
 * Opens a System settings card on its phone page and waits for its phone list.
 * @param {import('@playwright/test').Page} page
 * @param {Object} app
 * @param {String} card route of the card
 * @param {String} className class of the card panel
 * @returns {Promise<{dialogId: String, cardId: String, gridId: String, tiles: import('@playwright/test').Locator}>}
 */
async function phoneCard(page, app, card, className) {
	const dialogId = await openSystemSettings(app, card),
		  cardId   = await until(() => component(app, {className}, {rootId: dialogId}), 'the card ' + card),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: cardId}),
		  tiles    = page.locator(`#${gridId} .go-list-tile`);

	// System settings loads every card: slow on a busy instance
	await expect(tiles.first()).toBeVisible({timeout: 30000});
	await expect(page.locator('#' + gridId)).toHaveClass(/go-grid-phone/);
	await expect(page.locator(`#${gridId} .neo-grid-header-toolbar`).first()).toBeHidden();

	return {dialogId, cardId, gridId, tiles}
}

test('Users on a phone: tiles, search narrows them, a tap opens the user, a swipe the row menu (admin)', async ({neuralLink, page}) => {
	test.setTimeout(150_000); // every user loads, and System settings loads all its cards
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go'),
		  {dialogId, cardId, gridId, tiles} = await phoneCard(page, app, 'users', 'GO.users.SystemSettingsUserGrid'),
		  admin = tiles.filter({hasText: 'admin'}).first();

	// avatar, name over user name
	await expect(admin.locator('.go-avatar')).toBeVisible();
	shots && await page.screenshot({path: `${shots}/users-phone-after.png`});

	// the search narrows the list to the one user
	await searchToolbar(page, app, await component(app, {reference: 'showDisabled'}, {rootId: cardId}), 'neoadmin');
	await until(async () => await tiles.count() === 1, 'one user found');
	await expect(tiles.first()).toContainText('neoadmin');

	// a swipe gives the row menu of the desktop
	await swipe(page, tiles.first(), -150);
	await page.locator(`#${dialogId} .go-swipe-action`, {hasText: 'More'}).tap();
	await expect(page.getByText('Archive user', {exact: true})).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByText('Archive user', {exact: true})).toBeHidden();

	// a tap opens the user's dialog
	await tiles.first().tap();
	const userDialogId = await until(() => component(app, {className: 'GO.usersettings.UserSettingsDialog'}), 'the user dialog'),
		  [user]       = await records(app, gridId);

	// one dialog, of the tapped user
	expect((await app.queryComponent({className: 'GO.usersettings.UserSettingsDialog'}, ['id'])).length).toBe(1);
	expect(String((await app.getComponent(userDialogId, ['entityId'])).entityId)).toBe(String(user.id));

	await app.callMethod(userDialogId, 'close');
	await app.callMethod(dialogId, 'close')
});

test('Groups on a phone: tiles with members, search narrows them, a tap opens the group (admin)', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go'),
		  {dialogId, cardId, gridId, tiles} = await phoneCard(page, app, 'groups', 'GO.groups.SystemSettingsGroupGrid'),
		  admins = tiles.filter({hasText: 'Admins'}).first();

	// the members' names come after the groups: the tile shows them as its second line
	await until(async () => ((await admins.innerText()).split('\n').filter(Boolean).length > 1), 'the members of Admins');
	shots && await page.screenshot({path: `${shots}/groups-phone-after.png`});

	await searchToolbar(page, app, await component(app, {className: 'GO.button.Button', icon: 'settings'}, {rootId: cardId}), 'Admins');
	await until(async () => await tiles.count() === 1, 'one group found');
	await expect(tiles.first()).toContainText('Admins');

	await tiles.first().tap();
	const groupDialogId = await until(() => component(app, {className: 'GO.groups.GroupDialog'}), 'the group dialog'),
		  [group]       = await records(app, gridId);

	expect((await app.queryComponent({className: 'GO.groups.GroupDialog'}, ['id'])).length).toBe(1);
	expect(String((await app.getComponent(groupDialogId, ['entityId'])).entityId)).toBe(String(group.id));

	// a grid in a dialog: the members list is tiles too (the multiselect field)
	const membersId = await component(app, {reference: 'members'}, {rootId: groupDialogId}),
		  members   = page.locator('#' + await component(app, {reference: 'grid'}, {rootId: membersId}));

	await expect(members).toHaveClass(/go-grid-phone/, {timeout: 20000});
	await expect(members.locator('.go-list-tile').first()).toBeVisible({timeout: 20000});

	await app.callMethod(groupDialogId, 'close');
	await app.callMethod(dialogId, 'close')
});

test('Custom fields on a phone: entity tiles, a tap opens its field sets as tiles, a swipe has their actions (admin)', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page, credentials('admin_'));

	const name = `e2e phone set ${Date.now()}`,
		  [[, {created: {s: set}}]] = await jmap(page, [['FieldSet/set', {create: {s: {entity: 'Note', name}}}, 's']]);

	try {
		const app = await neuralLink.connectToApp('go'),
			  dialogId = await openSystemSettings(app, 'customfields'),
			  cardId   = await until(() => component(app, {className: 'GO.customfields.SystemSettingsPanel'}, {rootId: dialogId}), 'the card'),
			  note     = page.locator(`#${cardId} .go-list-tile`).filter({has: page.getByText('Note', {exact: true})});

		await expect(note).toBeVisible({timeout: 30000});
		await note.tap();

		const entityId = await until(() => component(app, {className: 'GO.customfields.EntityDialog'}), 'the field sets of Note'),
			  tile     = page.locator(`#${entityId} .go-list-tile`, {hasText: name});

		await expect(tile).toBeVisible();
		shots && await page.screenshot({path: `${shots}/customfields-entity-phone-after.png`});

		// Add field and the moves on a rightward swipe, Delete on a leftward one (one side is too narrow for all)
		await swipe(page, tile, 200);
		await expect(tile.locator('.go-swipe-leading .go-swipe-action', {hasText: 'Add field'})).toBeVisible();
		await swipe(page, tile, -200);
		await swipe(page, tile, -200);
		await expect(tile.locator('.go-swipe-trailing .go-swipe-action', {hasText: 'Delete'})).toBeVisible();

		await app.callMethod(entityId, 'close');
		await app.callMethod(dialogId, 'close')
	} finally {
		const [[, {notDestroyed}]] = await jmap(page, [['FieldSet/set', {destroy: [set.id]}, 's']]);

		expect(notDestroyed, 'field set removed').toBeFalsy()
	}
});

test('The other record lists of System settings show tiles on a phone (admin)', async ({neuralLink, page}) => {
	test.setTimeout(240_000); // System settings opens four times, each loading every card
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	// [route, card class, at least one tile (the list has rows on every instance)]
	for (const [card, className, rows] of [
		['cron', 'GO.cron.SystemSettingsCronGrid', true],
		['defaultpermissions', 'GO.defaultpermissions.DefaultPermissionsPanel', true],
		['authentication', 'GO.systemsettings.AuthAllowGroupGrid', false],
		['oauth2', 'GO.oauth.SystemSettingsPanel', false]
	]) {
		const dialogId = await openSystemSettings(app, card),
			  cardId   = await until(() => component(app, {className}, {rootId: dialogId}), 'the card ' + card),
			  grid     = page.locator(`#${cardId} .go-grid`).first();

		await expect(grid, card).toHaveClass(/go-grid-phone/, {timeout: 30000});
		rows && await expect(grid.locator('.go-list-tile').first(), card).toBeVisible({timeout: 30000});
		shots && card === 'cron' && await page.screenshot({path: `${shots}/cron-phone-after.png`});
		await app.callMethod(dialogId, 'close')
	}
});

test('A grid in a detail panel shows tiles on a phone and grows with them (note Links card)', async ({neuralLink, page}) => {
	test.setTimeout(120_000);
	await login(page);

	const name = `e2e phone links ${Date.now()}`;

	try {
		const [, [, {list: [book]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 20}, limit: 1}, 'q'],
				  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id']}, 'g']]),
			  create = Object.fromEntries(Array.from({length: 7}, (_, i) => ['n' + i, {name: `${name} ${i}`, noteBookId: book.id, content: ''}])),
			  [[, {created}]] = await jmap(page, [['Note/set', {create}, 's']]),
			  ids    = Object.keys(create).map(key => created[key].id);

		await jmap(page, [['Link/set', {create: Object.fromEntries(ids.slice(1).map((id, i) => ['l' + i,
			{fromEntity: 'Note', fromId: ids[0], toEntity: 'Note', toId: id}]))}, 'l']]);

		const app      = await neuralLink.connectToApp('go'),
			  detailId = await openDetail(app, 'notes/note/' + ids[0]),
			  cardId   = await component(app, {className: 'GO.links.LinkDetail'}, {rootId: detailId}),
			  grid     = page.locator(`#${cardId} .go-grid`).first(),
			  tiles    = grid.locator('.go-list-tile');

		// 5 of the 6 links as tiles, "Show more..." below them adds the 6th; the card grows, the list does not scroll
		await expect(grid).toHaveClass(/go-grid-phone/, {timeout: 20000});
		await until(async () => await tiles.count() === 5, '5 link tiles');
		shots && await page.screenshot({path: `${shots}/detail-links-phone-after.png`});
		const more = page.locator('#' + cardId).getByText('Show more...');

		expect((await more.boundingBox()).y).toBeGreaterThan((await tiles.last().boundingBox()).y);
		await more.click();
		await until(async () => await tiles.count() === 6, '6 link tiles');

		const list = grid.locator('.go-phone-list');

		await until(async () => await list.evaluate(el => el.scrollHeight <= el.clientHeight + 1), 'the list shows every tile');

		// the row's ⋮ (Edit, Unlink) is a swipe action
		await swipe(page, tiles.first(), -150);
		await expect(tiles.first().locator('.go-swipe-trailing .go-swipe-action', {hasText: 'More options'})).toBeVisible();
	} finally {
		await cleanUp(page, 'Note', 'name', name)
	}
});
