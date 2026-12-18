import {clickRow, component, confirm, expect, jmap, login, openModule, records, searchToolbar, test, until} from './neuralLink.mjs';

// GO.view.RecipientPicker ("Select people", go.util.SelectDialog) from the picker button of the e-mail composer's
// "To" field (GO.form.RecipientCombo): the Users tab searched and filtered by a group, "Add selected" adds the
// selected users, "Add all results" asks with the count and adds every result; the Contacts tab adds contacts.
test('RecipientPicker: search, group filter, Add selected, Add all results, a contact', async ({neuralLink, page}) => {
	await login(page);

	const app        = await neuralLink.connectToApp('go'),
		  viewId     = await openModule(app, 'email');

	await app.callMethod(viewId, 'onCompose');

	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
		  comboId    = await component(app, {reference: 'toField'}, {rootId: composerId}),
		  toEmails   = async () => [...new Set(((await app.getComponent(comboId, ['value'])).value || []).map(r => String(r.email).toLowerCase()))].sort(),
		  openPicker = async () => {
			  await page.locator('#' + comboId + ' .go-recipients-picker-btn').click();
			  return component(app, {className: 'GO.view.RecipientPicker'})
		  },
		  closed     = id => until(async () => !(await app.queryComponent({id}, ['id'])).length, 'the picker to close'),
		  // the grid's query answered (a click into rows that are about to be replaced loses its selection)
		  loaded     = id => until(async () => (await app.getComponent(id, ['store.isLoading']))['store.isLoading'] === false, 'the list loaded'),
		  sorted     = list => [...new Set(list.map(e => String(e).toLowerCase()))].sort();

	try {
		// the neo test users of the instance (their usernames start with "neo")
		const [, [, {list: users}]] = await jmap(page, [['Principal/query', {filter: {entity: 'User', text: 'neo'}}, 'q'],
			['Principal/get', {'#ids': {resultOf: 'q', name: 'Principal/query', path: '/ids'}, properties: ['id', 'name', 'email', 'description']}, 'g']]);
		const neo = users.filter(u => u.email && /^neo/.test(u.description || ''));

		expect(neo.length, 'the neo test users').toBeGreaterThan(1);

		// Users tab: search, select one, Add selected
		let pickerId = await openPicker(),
			gridId   = await component(app, {reference: 'grid-User'}, {rootId: pickerId});

		const search = async text => {
			await searchToolbar(page, app, await component(app, {reference: 'search-User'}, {rootId: pickerId}), text);
			await until(async () => (await app.callMethod(gridId, 'store.getJmapFilter'))?.text === text, 'the search filter ' + text);
			await loaded(gridId)
		};

		await search(neo[0].description);
		await expect(page.locator('#' + gridId + ' [role=row]').filter({hasText: neo[0].email}).first()).toBeVisible();
		await clickRow(page, app, gridId, neo[0].id);
		await expect(page.locator('#' + gridId + ' [role=row][aria-selected=true]').filter({hasText: neo[0].email})).not.toHaveCount(0);
		await page.locator('#' + pickerId).getByRole('button', {name: 'Add selected'}).click();
		await closed(pickerId);
		await until(async () => JSON.stringify(await toEmails()) === JSON.stringify(sorted([neo[0].email])), 'only that user in To');

		// a group narrows the users to its members
		pickerId = await openPicker();
		gridId   = await component(app, {reference: 'grid-User'}, {rootId: pickerId});
		await loaded(gridId);

		const groupsId = await component(app, {reference: 'groups'}, {rootId: pickerId}),
			  [, [, {list: groups}]] = await jmap(page, [['Group/query', {filter: {hideUsers: true}}, 'q'],
				  ['Group/get', {'#ids': {resultOf: 'q', name: 'Group/query', path: '/ids'}, properties: ['id', 'name', 'users']}, 'g']]),
			  group    = groups.find(g => g.users?.length) || groups[0],
			  members  = (group.users || []).map(String),
			  allCount = (await records(app, gridId)).length;

		// the value, as a check of the group's row sets it ("A change of the value, by a check or set, fires change")
		await app.setProperties(groupsId, {value: [group.id]});
		await until(async () => JSON.stringify((await app.callMethod(gridId, 'store.getJmapFilter'))?.groupId) === JSON.stringify([group.id]), 'the group filter');
		await loaded(gridId);

		const shownIds = (await records(app, gridId)).map(r => String(r.id));

		expect(shownIds.every(id => members.includes(id)), `only members of ${group.name}`).toBe(true);
		await app.setProperties(groupsId, {value: []});
		await until(async () => (await app.callMethod(gridId, 'store.getJmapFilter'))?.groupId === undefined, 'no group filter');
		await loaded(gridId);
		expect((await records(app, gridId)).length, 'all users again').toBe(allCount);

		// Add all results: asks with the count, adds every result to what To has
		const before = await toEmails();

		await search('neo');

		const [[, {total}]] = await jmap(page, [['Principal/query', {filter: {entity: 'User', text: 'neo'}, calculateTotal: true, limit: 0}, 'q']]);

		await page.locator('#' + pickerId).getByRole('button', {name: 'Add all results'}).click();
		await expect(page.locator('.go-confirm-dialog')).toContainText(`Are you sure you want to select all ${total} results?`);
		await confirm(app, true);
		await closed(pickerId);

		const expected = sorted([...before, ...users.map(u => u.email).filter(Boolean)]);

		await until(async () => JSON.stringify(await toEmails()) === JSON.stringify(expected), 'every result in To, nothing else');

		// Contacts tab: a contact the tab shows (it starts in the user's address book) that To does not have yet
		pickerId = await openPicker();
		await page.locator('#' + pickerId).getByText('Contacts', {exact: true}).first().click();
		gridId = await component(app, {reference: 'grid-Contact'}, {rootId: pickerId});
		await loaded(gridId);

		const inTo  = await toEmails(),
			  shown = await until(async () => (await records(app, gridId)).find(r => r.emailAddresses?.[0]?.email && !inTo.includes(r.emailAddresses[0].email.toLowerCase())),
				  'a contact with an e-mail address not in To');

		await clickRow(page, app, gridId, shown.id);
		await expect(page.locator('#' + gridId + ' [role=row][aria-selected=true]')).toHaveCount(1);
		await page.locator('#' + pickerId).getByRole('button', {name: 'Add selected'}).click();
		await closed(pickerId);
		await until(async () => JSON.stringify(await toEmails()) === JSON.stringify(sorted([...inTo, shown.emailAddresses[0].email])), 'the contact added to To');
	} finally {
		// the test's own composer: nothing was saved, close it without a draft
		await app.callMethod(composerId, 'close').catch(() => {});
		await until(async () => !(await app.queryComponent({id: composerId}, ['id'])).length, 'the composer to close')
	}
});
