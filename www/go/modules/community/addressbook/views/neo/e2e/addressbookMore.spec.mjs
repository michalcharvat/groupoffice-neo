import {cleanUp, component, expect, jmap, login, openModule, records, test, until} from 'go-neo-e2e';
import {abHelpers, sharedBooks} from './helpers.mjs';

// The grid's ⋮ (duplicates, labels, import), the contact menu's vCard export, the header "+" and search and the
// start page's birthdays portlet. Clicked like a user; JMAP and the downloads check the outcome. FEATURES.md rows
// 3-4, 28-32, 65.

const prefix = `E2eMore${Date.now()}`;

test.setTimeout(240000);

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Contact', 'name', prefix);
	await cleanUp(page, 'Contact', 'lastName', prefix);
	await cleanUp(page, 'Contact', 'name', 'Quick ' + prefix)
});

async function contactsOf(page, addressBookId) {
	const [, [, {list}]] = await jmap(page, [['Contact/query', {filter: {addressBookId: [String(addressBookId)]}}, 'q'],
		['Contact/get', {'#ids': {resultOf: 'q', name: 'Contact/query', path: '/ids'}, properties: ['id', 'name', 'addressBookId', 'emailAddresses', 'phoneNumbers']}, 'g']]);

	return list
}

test('addressbook ⋮: look for duplicates and merge them; labels PDF; vCard export of a contact; vCard import', async ({baseURL, neuralLink, page}) => {
	const books  = await sharedBooks(baseURL, [prefix + ' book']),
		  bookId = books.ids[0];

	try {
		await login(page);

		const [[, {created: dups}]] = await jmap(page, [['Contact/set', {create: {
			x: {firstName: 'Dup', lastName: prefix, addressBookId: bookId, emailAddresses: [{type: 'work', email: 'dup1@example.com'}]},
			y: {firstName: 'Dup', lastName: prefix, addressBookId: bookId, phoneNumbers: [{type: 'work', number: '555'}]},
			z: {firstName: 'Zed', lastName: prefix, addressBookId: bookId}
		}}, 's']]);

		const app = await neuralLink.connectToApp('go'),
			  ab  = await abHelpers(page, app),
			  more = async (text, sub = null) => {
				  await page.locator('#' + ab.moreButtonId).click();
				  await expect(ab.menuItem(text)).toBeVisible();
				  if (sub) {
					  await ab.menuItem(text).hover();
					  await ab.menuItem(text).click();
					  await expect(ab.subItem(sub)).toBeVisible();
					  await ab.subItem(sub).click()
				  } else {
					  await ab.menuItem(text).click()
				  }
			  };

		await ab.searchTree(prefix);
		await ab.treeRow(prefix + ' book').locator('.go-tree-label').click();
		await until(async () => (await ab.gridRecords()).length === 3, 'the three contacts');

		// row 29: Look for duplicates lists contacts of equal name and type; Merge selected keeps one with both values
		await more('Look for duplicates');
		const dupId  = await component(app, {className: 'GO.community.addressbook.view.DuplicateDialog'}),
			  dupGrid = await component(app, {reference: 'grid'}, {rootId: dupId}),
			  // every row, not only ours: the dialog merges what is selected, also other users' contacts
			  dupIds  = async () => (await records(app, dupGrid)).map(r => String(r.id)),
			  ours    = [dups.x.id, dups.y.id].map(String).sort(),
			  dupToolbar = page.locator(`#${dupId} .neo-toolbar`).filter({has: page.locator('button', {hasText: /^search$/})}).first();
		await dupToolbar.locator('button', {hasText: /^search$/}).click();
		await dupToolbar.locator('.go-toolbar-overlay input').fill(prefix);
		await dupToolbar.locator('.go-toolbar-overlay input').press('Enter');
		await until(async () => JSON.stringify([...await dupIds()].sort()) === JSON.stringify(ours), 'only the two duplicates, not Zed');
		await page.locator(`#${dupGrid} [role=row][data-row-id="0"]`).click();
		await page.locator(`#${dupGrid} [role=row][data-row-id="1"]`).click({modifiers: ['ControlOrMeta']});
		expect((await app.callMethod(dupGrid, 'getSelectedRecords')).map(r => String(r.id)).sort()).toEqual(ours);
		await page.locator(`#${dupId}`).getByRole('button', {name: 'Merge selected'}).click();
		await ab.clickYes();
		await until(async () => (await contactsOf(page, bookId)).filter(c => c.name === 'Dup ' + prefix).length === 1, 'one Dup left');
		const [dup] = (await contactsOf(page, bookId)).filter(c => c.name === 'Dup ' + prefix);
		expect(dup.emailAddresses.map(m => m.email)).toEqual(['dup1@example.com']);
		expect(dup.phoneNumbers.map(p => p.number)).toEqual(['555']);
		await app.callMethod(dupId, 'close');
		// the main grid reloads after the merge (no push)
		await until(async () => (await ab.gridRecords()).length === 2, 'the main grid after the merge');

		// row 31: ⋮ → Export → Labels: a PDF of the grid's contacts
		await more('Export', 'Labels');
		const labelsId = await component(app, {className: 'GO.community.addressbook.view.LabelsDialog'}),
			  labelsDownload = page.waitForEvent('download');
		await page.locator('#' + await component(app, {reference: 'downloadButton'}, {rootId: labelsId})).click();
		expect((await labelsDownload).suggestedFilename()).toMatch(/\.pdf$/i);
		await app.callMethod(labelsId, 'close');

		// row 32: the contact menu's Export (vCard): the contact's card
		const vcardDownload = page.waitForEvent('download');
		await ab.contactMenu('Zed ' + prefix, 'Export (vCard)');
		const vcard = await vcardDownload,
			  text  = await (await import('node:fs/promises')).readFile(await vcard.path(), 'utf8');
		expect(vcard.suggestedFilename()).toMatch(/\.vcf$/i);
		expect(text).toContain('FN:Zed ' + prefix);

		// row 28: ⋮ → Import: a vCard into the selected book
		await more('Import');
		const importId = await component(app, {className: 'GO.community.addressbook.view.ImportDialog'}),
			  bookComboId = await component(app, {reference: 'addressBook'}, {rootId: importId});
		await until(async () => String((await app.getComponent(bookComboId, ['value'])).value?.id ?? (await app.getComponent(bookComboId, ['value'])).value) === bookId, 'the selected book preset');
		await page.locator(`#${importId} input[type=file]`).setInputFiles({
			name    : 'import.vcf',
			mimeType: 'text/vcard',
			buffer  : Buffer.from(`BEGIN:VCARD\r\nVERSION:3.0\r\nN:${prefix};Ivo;;;\r\nFN:Ivo ${prefix}\r\nEMAIL;TYPE=WORK:ivo@example.com\r\nEND:VCARD\r\n`)
		});
		await until(async () => (await contactsOf(page, bookId)).some(c => c.name === 'Ivo ' + prefix), 'Ivo imported', 60000);
		await until(async () => !(await app.queryComponent({id: importId}, ['id'])).length, 'the import dialog closed')
	} finally {
		await books.dispose()
	}
});

test('addressbook entry points: header "+" → Contact, header search, the birthdays portlet', async ({neuralLink, page}) => {
	await login(page);

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [String(userId)], properties: ['birthdayPortletAddressBooks', 'timezone']}, 'u']]),
		  [[, {ids: writable}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 50}}, 'q']]),
		  portletBooks = (user.birthdayPortletAddressBooks || []).map(String),
		  // a book the portlet shows (all without a choice) that the test may delete in
		  bookId = portletBooks.length ? portletBooks.find(id => writable.map(String).includes(id)) : (writable.length ? String(writable[0]) : null);

	test.skip(!bookId, 'the birthdays portlet shows no address book the user may delete in');

	// a birthday 5 days from the user's today, 30 years ago
	const soon     = new Date(Date.now() + 5 * 864e5),
		  birthday = new Intl.DateTimeFormat('en-CA', {timeZone: user.timezone || 'UTC'}).format(soon).replace(/^\d{4}/, y => String(Number(y) - 30)),
		  [[, {created: {b}}]] = await jmap(page, [['Contact/set', {create: {b: {firstName: 'Bday', lastName: prefix, addressBookId: bookId, dates: [{type: 'birthday', date: birthday}]}}}, 's']]);

	// the start page and its portlets loaded at login, before the contact was made
	await page.reload();
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

	const app = await neuralLink.connectToApp('go');

	// row 3: the header "+" → Contact opens a new contact; saved, it shows in the address book
	await openModule(app, 'addressbook');
	const topbarId = await component(app, {reference: 'header'});
	await page.locator(`#${topbarId} .go-header-button`, {hasText: /^add$/}).last().click();
	await page.locator('.go-menu').getByText('Contact', {exact: true}).click();
	const ab = await abHelpers(page, app);
	await ab.saveNameDialog('GO.community.addressbook.view.ContactDialog', 'Quick ' + prefix);
	const [[, {ids: quickIds}]] = await until(async () => {
		const r = await jmap(page, [['Contact/query', {filter: {text: 'Quick ' + prefix}}, 'q']]);
		return r[0][1].ids.length && r
	}, 'the quick contact saved');
	await until(async () => new URL(page.url()).hash === '#addressbook/contact/' + quickIds[0], 'the route of the new contact');

	// row 4: the header search finds a contact; its result opens it
	await page.locator(`#${topbarId} .go-header-button`, {hasText: /^search$/}).last().click();
	const search = page.locator('#' + await component(app, {reference: 'search'}));
	await search.locator('input').first().pressSequentially('Bday ' + prefix);
	await search.locator('.go-search-result', {hasText: 'Bday ' + prefix}).click();
	await until(async () => new URL(page.url()).hash === '#addressbook/contact/' + b.id, 'the route of the found contact');
	await until(async () => String((await app.getComponent(ab.detailId, ['record'])).record?.id) === String(b.id), 'the found contact in the detail');

	// row 65: the start page's Upcoming birthdays: name, age; a click opens the contact
	const startId = await openModule(app, 'summary'),
		  portletIds = await until(async () => {
			  const list = (await app.queryComponent({className: 'GO.legacy.summary.Portlet'}, ['portlet.id', 'mounted'])).filter(c => c.properties.mounted);
			  return list.length && list.map(c => c.properties['portlet.id'])
		  }, 'the start page portlets');
	let addedPortletId = null;

	try {
		if (!portletIds.includes('portlet-birthdays')) {
			await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: startId})).click();
			await page.locator('.neo-menu-list:visible').getByText('Upcoming birthdays', {exact: true}).click();
			addedPortletId = await until(async () => (await app.queryComponent({className: 'GO.legacy.summary.Portlet'}, ['portlet.id', 'mounted']))
				.find(c => c.properties.mounted && c.properties['portlet.id'] === 'portlet-birthdays')?.id, 'the added birthdays portlet')
		}
		// the portlet's list has the contact with its age
		const portletGridId = await component(app, {className: 'GO.community.addressbook.BirthdaysPortlet'});
		await until(async () => (await records(app, portletGridId)).some(r => r.name === 'Bday ' + prefix && r.age === 30), 'the contact in the portlet\'s list');
		const row = page.locator('.go-birthdays-portlet:visible .neo-grid-row', {hasText: 'Bday ' + prefix});
		await expect(row).toContainText('30');
		await row.click();
		await until(async () => new URL(page.url()).hash === '#addressbook/contact/' + b.id, 'the contact route from the portlet')
	} finally {
		if (addedPortletId) {
			await openModule(app, 'summary');
			await page.locator(`#${addedPortletId} .go-portlet-header button`).last().click();
			await until(async () => !(await app.queryComponent({id: addedPortletId}, ['id'])).length, 'the portlet removed')
		}
	}
});
