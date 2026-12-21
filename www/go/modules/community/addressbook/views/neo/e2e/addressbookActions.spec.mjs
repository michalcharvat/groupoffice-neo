import {attachPageSharedAppWorker, cleanUp, component, credentials, expect, jmap, login, openModule, openSystemSettings, test, until} from 'go-neo-e2e';
import {domQuiet} from 'go-neo-e2e/settings';
import {abHelpers, sharedBooks} from './helpers.mjs';

// What the other address book specs leave out: the contact menu's Send (vCard) and Print, the detail's phone and
// address links, moving a contact to another book in its dialog, a default book that can't be read, the birthdays
// portlet's settings and the contact field set's "Enable for". FEATURES.md rows 45, 53, 54, 58, 66, 68.

const prefix = `E2eAct${Date.now()}`;

test.setTimeout(180000);

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Contact', 'name', prefix);
	await cleanUp(page, 'Contact', 'lastName', prefix)
});

/** a combo's option picked by typing its text and clicking it in the combo's own list */
async function pickTyped(page, app, comboId, text) {
	await page.locator(`#${comboId} input`).first().fill(text);
	const listId = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the combo list');
	await page.locator(`#${listId} .neo-list-item`, {hasText: text}).first().click()
}

async function myUserId(page) {
	return String((await (await page.request.get('/api/jmap.php')).json()).userId)
}

async function getUser(page, id, properties) {
	return (await jmap(page, [['User/get', {ids: [id], properties}, 'g']]))[0][1].list[0]
}

test('addressbook contact: Send (vCard), Print, the detail\'s phone and address; a move in the dialog drops the groups', async ({baseURL, browser, neuralLink, page}) => {
	const books = await sharedBooks(baseURL, [prefix + ' A', prefix + ' B']),
		  [bookA, bookB] = books.ids;

	try {
		await login(page);

		const [[, {created: {g}}]] = await jmap(page, [['AddressBookGroup/set', {create: {g: {name: prefix + ' G', addressBookId: bookA}}}, 's']]),
			  [[, {created: {c}}]] = await jmap(page, [['Contact/set', {create: {c: {
				  firstName: 'Vera', lastName: prefix, addressBookId: bookA, groups: [g.id],
				  phoneNumbers: [{type: 'work', number: '+31 (0)6 1234-5678'}],
				  addresses: [{type: 'work', address: 'Kerkstraat 1', city: 'Utrecht', countryCode: 'NL'}]
			  }}}, 's']]),
			  name = 'Vera ' + prefix,
			  app  = await neuralLink.connectToApp('go'),
			  ab   = await abHelpers(page, app);

		await ab.searchTree(prefix);
		await ab.treeRow(prefix + ' A').locator('.go-tree-label').click();
		await (await ab.gridRow(name)).click();
		await until(async () => String((await app.getComponent(ab.detailId, ['record'])).record?.id) === String(c.id), 'Vera in the detail');

		// row 45: Send (vCard): the composer with the contact's .vcf attached
		await ab.contactMenu(name, 'Send (vCard)');
		const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'});
		await expect(page.locator('#' + composerId)).toContainText('.vcf', {timeout: 20000});
		await app.callMethod(composerId, 'close');
		await until(async () => !(await app.queryComponent({id: composerId}, ['id'])).length, 'the composer closed');

		// row 45: Print prints the shown contact: a frame with a copy of the detail (gone again after the print)
		await page.evaluate(() => {
			window.e2ePrinted = [];
			new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => n.tagName === 'IFRAME' && window.e2ePrinted.push(n.srcdoc || ''))))
				.observe(document.body, {childList: true})
		});
		await ab.contactMenu(name, 'Print');
		await until(async () => (await page.evaluate(() => window.e2ePrinted)).some(html => html.includes(name) && html.includes('Kerkstraat 1')), 'the print frame with the contact');

		// row 58: the phone number calls it (tel:, digits only), the address opens the map; recorded in the App worker
		const worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');
		try {
			// Print waits for the lookup values of the field cards (GO.detail.Panel onPrint()): the address book
			// name, held back until the gate opens, is in the printed copy
			await page.evaluate(() => window.e2ePrinted.length = 0);
			await worker.evaluate(id => {
				const detail = Neo.getComponent(id),
					  get    = detail.getAddressBookName;

				globalThis.e2eGate = new Promise(resolve => globalThis.e2eOpenGate = resolve);
				detail.addressBookNames.clear();
				detail.getAddressBookName = async function(...args) {
					await globalThis.e2eGate;
					return get.apply(this, args)
				};
				// the field cards fill again from empty
				detail.fieldsRecordKey = null;
				detail.showRecord(detail.record);
				detail.onPrint()
			}, ab.detailId);
			await page.waitForTimeout(1500);
			expect(await page.evaluate(() => window.e2ePrinted.length), 'no print before the lookup resolved').toBe(0);
			await worker.evaluate(id => (globalThis.e2eOpenGate(), delete Neo.getComponent(id).getAddressBookName), ab.detailId);
			await until(async () => (await page.evaluate(() => window.e2ePrinted)).some(html => html.includes(name) && html.includes(prefix + ' A')),
				'the print frame with the looked-up address book');

			await worker.evaluate(() => {
				globalThis.e2eOpened = [];
				globalThis.e2eWindowOpen ??= Neo.Main.windowOpen;
				Neo.Main.windowOpen = async ({url, windowName}) => (globalThis.e2eOpened.push({url, windowName}), true)
			});
			const opened = () => worker.evaluate(() => globalThis.e2eOpened);

			await page.locator(`#${ab.detailId} .go-addressbook-phone`).first().click();
			// with VoIP modules a phone menu shows first: its Call
			const call = page.locator('.neo-menu-list:visible .neo-list-item', {hasText: /Call\s*$/});
			await until(async () => (await opened()).length || (await call.count() && (await call.first().click(), false)), 'the call');
			expect((await until(opened, 'the call'))[0].url).toBe('tel:+310612345678');

			await page.locator(`#${ab.detailId} .go-addressbook-address`).first().click();
			const map = await until(async () => (await opened()).find(o => o.url !== 'tel:+310612345678'), 'the map');
			expect(map.url).toMatch(/^(geo:0,0\?q=|maps:q=|https:\/\/www\.openstreetmap\.org\/search\?query=)Kerkstraat\+1.*Utrecht/)
		} finally {
			await worker.evaluate(() => globalThis.e2eWindowOpen && (Neo.Main.windowOpen = globalThis.e2eWindowOpen)).catch(() => {});
			await worker.close()
		}

		// row 54: the dialog moves Vera to book B: her groups (of book A) go
		await ab.contactMenu(name, 'Edit');
		const dialogId = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'}),
			  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
			  bookId   = await component(app, {reference: 'addressBookField'}, {rootId: dialogId});
		await until(async () => String((await app.getComponent(bookId, ['value'])).value?.id) === String(bookA), 'book A in the dialog');
		await pickTyped(page, app, bookId, prefix + ' B');
		await until(async () => String((await app.getComponent(bookId, ['value'])).value?.id) === String(bookB), 'book B picked');
		await page.locator('#' + saveId).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog closed');
		const vera = await until(async () => {
			const [[, {list: [v]}]] = await jmap(page, [['Contact/get', {ids: [c.id], properties: ['addressBookId', 'groups']}, 'g']]);
			return String(v.addressBookId) === String(bookB) && v
		}, 'Vera in book B');
		expect(vera.groups).toEqual([])
	} finally {
		await books.dispose()
	}
});

test('addressbook dialog: a default book that can no longer be read asks for one and saves it as the default', async ({baseURL, neuralLink, page}) => {
	const books = await sharedBooks(baseURL, [prefix + ' gone', prefix + ' new']),
		  [gone, next] = books.ids;

	const admin = books.admin;
	let original = null, userId = null;

	try {
		// set up before the login: the app loads the address book settings when it starts
		const {username} = credentials(),
			  [[, {ids: userIds}]] = await admin.call([['User/query', {filter: {text: username}}, 'q']]),
			  [[, {list: users}]] = await admin.call([['User/get', {ids: userIds, properties: ['username', 'addressBookSettings', 'personalGroup']}, 'g']]);
		original = users.find(u => u.username === username);
		userId   = String(original.id);

		// the default is book "gone", which the user then loses
		await admin.call([['User/set', {update: {[userId]: {addressBookSettings: {defaultAddressBookId: gone, startIn: 'allcontacts'}}}}, 's']]);
		await admin.call([['AddressBook/set', {update: {[gone]: {acl: {[original.personalGroup.id]: null}}}}, 's']]);
		await login(page);

		const app = await neuralLink.connectToApp('go'),
			  ab  = await abHelpers(page, app);

		// row 53: New → Contact presets the default: not found, the user is told
		await until(async () => !(await app.getComponent(ab.newButtonId, ['disabled'])).disabled, 'New enabled');
		await page.locator('#' + ab.newButtonId).click();
		await ab.menuItem('Contact').click();
		const dialogId = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'}),
			  bookId   = await component(app, {reference: 'addressBookField'}, {rootId: dialogId}),
			  alertId  = await component(app, {className: 'GO.view.ConfirmDialog'});
		await expect(page.locator('#' + alertId)).toContainText('default address book wasn\'t found');
		await ab.clickYes();
		expect((await app.getComponent(bookId, ['value'])).value ?? null).toBeNull();

		// the book picked next is the new default
		await pickTyped(page, app, bookId, prefix + ' new');
		await until(async () => String((await getUser(page, userId, ['addressBookSettings'])).addressBookSettings.defaultAddressBookId) === String(next), 'the picked book saved as the default');
		await app.callMethod(dialogId, 'close')
	} finally {
		const {defaultAddressBookId, startIn} = original?.addressBookSettings || {};
		original && await admin.call([['User/set', {update: {[userId]: {addressBookSettings: {defaultAddressBookId, startIn}}}}, 's']]).catch(() => {});
		await books.dispose()
	}
});

test('addressbook birthdays portlet: its Settings choose the address books', async ({baseURL, neuralLink, page}) => {
	const books = await sharedBooks(baseURL, [prefix + ' bday']),
		  [bookId] = books.ids;

	try {
		await login(page);
		await birthdaySettings(page, neuralLink, bookId)
	} finally {
		await books.dispose()
	}
});

async function birthdaySettings(page, neuralLink, bookId) {
	const userId   = await myUserId(page),
		  original = (await getUser(page, userId, ['birthdayPortletAddressBooks'])).birthdayPortletAddressBooks || [],
		  app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'summary'),
		  addId    = await component(app, {reference: 'addButton'}, {rootId: viewId}),
		  portletOf = async () => (await app.queryComponent({className: 'GO.legacy.summary.Portlet'}, ['portlet.id']))
			  .find(c => c.properties['portlet.id'] === 'portlet-birthdays')?.id;

	await until(async () => (await app.getComponent(addId, ['menu.length']))['menu.length'] > 0, 'the saved layout to load');
	const hadIt = !!await portletOf();
	let portletId = null;

	try {
		if (!hadIt) {
			await page.locator('#' + addId).click();
			await page.locator('.neo-menu-list:visible').getByText('Upcoming birthdays', {exact: true}).click()
		}
		portletId = await until(portletOf, 'the birthdays portlet');

		// row 66: the header's Settings: the address books, saved to birthdayPortletAddressBooks
		await page.locator(`#${portletId} .go-portlet-header`).getByRole('button', {name: 'Settings'}).click();
		const winId = await component(app, {className: 'GO.form.multiselect.Window'}),
			  row   = page.locator(`#${winId} [role=row]`, {hasText: prefix + ' bday'}).first(),
			  box   = row.getByRole('checkbox', {name: 'Select'});
		await expect(row).toBeVisible({timeout: 20000});
		await box.click();
		await page.locator('#' + winId).getByRole('button', {name: 'Save'}).click();
		await until(async () => !(await app.queryComponent({id: winId}, ['id'])).length, 'the settings to close');
		// the click toggles the book; the other chosen books stay
		const had      = original.map(String),
			  expected = (had.includes(String(bookId)) ? had.filter(id => id !== String(bookId)) : [...had, String(bookId)]).sort().join();
		await until(async () => ((await getUser(page, userId, ['birthdayPortletAddressBooks'])).birthdayPortletAddressBooks || []).map(String).sort().join() === expected, 'the books saved')
	} finally {
		await jmap(page, [['User/set', {update: {[userId]: {birthdayPortletAddressBooks: original}}}, 's']]).catch(() => {});
		portletId ??= await portletOf();
		if (!hadIt && portletId) {
			await openModule(app, 'summary');
			await page.locator(`#${portletId} .go-portlet-header`).getByRole('button', {name: 'Close'}).click();
			await until(async () => !(await app.queryComponent({id: portletId}, ['id'])).length, 'the portlet removed')
		}
	}
}

test('addressbook custom fields: a contact field set is enabled for organizations of selected address books', async ({baseURL, neuralLink, page}) => {
	const books = await sharedBooks(baseURL, [prefix + ' cf']),
		  [bookId] = books.ids,
		  setName  = prefix + ' set',
		  fieldSet = async () => {
			  const [, [, {list}]] = await books.admin.call([['FieldSet/query', {filter: {entities: ['Contact']}}, 'q'],
				  ['FieldSet/get', {'#ids': {resultOf: 'q', name: 'FieldSet/query', path: '/ids'}}, 'g']]);
			  return list.find(s => s.name === setName)
		  };

	try {
		await login(page, credentials('admin_'));

		const app        = await neuralLink.connectToApp('go'),
			  settingsId = await openSystemSettings(app, 'customfields'),
			  cardId     = await component(app, {className: 'GO.customfields.SystemSettingsPanel'}, {rootId: settingsId}),
			  entityRow  = page.locator(`#${cardId} .go-actiontable-row`).filter({has: page.getByRole('gridcell', {name: 'Contact', exact: true})}).first();

		await expect(entityRow).toBeVisible({timeout: 20000});
		await entityRow.dblclick();
		const entityId = await component(app, {className: 'GO.customfields.EntityDialog'});
		await page.locator(`#${entityId} .go-cf-entity-tbar`).getByText('Add field set', {exact: true}).click();

		// row 68: Enable for, and "Only show this field set for selected address books" with a book
		const dialogId = await component(app, {className: 'GO.customfields.FieldSetDialog'}),
			  dialog   = page.locator('#' + dialogId),
			  forId    = await component(app, {reference: 'cfEnableFor'}, {rootId: dialogId}),
			  chipsId  = await component(app, {reference: 'cfAddressBooks'}, {rootId: dialogId}),
			  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});
		// the dialog's load sets the helper fields: edits before it are lost
		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog loaded');
		// its values may still be on the way to the inputs: typing before they land is overwritten
		await domQuiet(page, dialogId);
		await dialog.locator('input[name="name"]').fill(setName);
		await page.locator(`#${forId}-trigger-picker`).click();
		await page.locator(`#${forId}__picker`).getByRole('option', {name: 'Organizations', exact: true}).click();
		expect((await app.getComponent(chipsId, ['disabled'])).disabled).toBe(true);
		await dialog.getByText('Only show this field set for selected address books', {exact: true}).click();
		await until(async () => (await app.getComponent(chipsId, ['disabled'])).disabled === false, 'the address books enabled');
		const chipsInput = page.locator(`#${chipsId} input`).first();
		await chipsInput.pressSequentially(prefix + ' cf');
		await chipsInput.press('ArrowDown');
		await page.locator('.go-menu .neo-list-item', {hasText: prefix + ' cf'}).first().click({timeout: 20000});
		await until(async () => ((await app.getComponent(chipsId, ['value'])).value || []).length === 1, 'the book chosen');

		await page.locator('#' + saveId).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog closed');

		const set = await until(fieldSet, 'the field set saved');
		expect(set.filter).toEqual({isOrganization: true, addressBookId: [String(bookId)]})
	} finally {
		const set = await fieldSet().catch(() => null);
		set && await books.admin.call([['FieldSet/set', {destroy: [set.id]}, 'd']]).catch(() => {});
		await books.dispose()
	}
});
