import {cleanUp, component, expect, jmap, login, openDetail, test, until} from 'go-neo-e2e';
import {abHelpers, sharedBooks} from './helpers.mjs';

// The contact dialog (organization and person), the detail (contact card, company card, action date, e-mail link)
// and "Add link" → Contact / Organization from an organization. Typed and clicked like a user; JMAP checks what the
// server ends up with. FEATURES.md rows 5-6, 47-59.

const prefix = `E2eDlg${Date.now()}`;

test.setTimeout(180000);

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Contact', 'name', prefix);
	await cleanUp(page, 'Contact', 'lastName', prefix)
});

let books;

test.beforeEach(async ({baseURL}) => {
	books = await sharedBooks(baseURL, [prefix + ' book'])
});

test.afterEach(() => books?.dispose());

/** a combo's option picked with its trigger */
async function pick(page, app, rootId, name, text) {
	const comboId = await component(app, {name}, {rootId});

	await page.locator(`#${comboId}-trigger-picker`).click();
	await page.locator(`#${comboId}__picker`).getByRole('option', {name: text, exact: true}).click();
	return comboId
}

async function contactByName(page, name, properties) {
	const [[, {ids}]] = await jmap(page, [['Contact/query', {filter: {text: name}}, 'q']]);

	if (!ids.length) {
		return null
	}

	const [[, {list}]] = await jmap(page, [['Contact/get', {ids, properties: ['id', 'name', 'addressBookId', ...properties]}, 'g']]);

	return list.find(c => c.name === name) || null
}

test('addressbook dialog: a new organization with address, ICD and bank details; its detail; the action date', async ({neuralLink, page}) => {
	await login(page);

	const a   = {id: books.ids[0]},
		  app = await neuralLink.connectToApp('go'),
		  ab  = await abHelpers(page, app);

	await ab.searchTree(prefix);
	await ab.treeRow(prefix + ' book').locator('.go-tree-label').click();
	await until(async () => !(await app.getComponent(ab.newButtonId, ['disabled'])).disabled, 'New enabled');

	// row 47: New → Organization, in the selected book
	await page.locator('#' + ab.newButtonId).click();
	await ab.menuItem('Organization').click();
	const dialogId = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'}),
		  dialog   = page.locator('#' + dialogId),
		  bookId   = await component(app, {reference: 'addressBookField'}, {rootId: dialogId});
	await until(async () => String((await app.getComponent(bookId, ['value'])).value?.id) === String(a.id), 'the selected book preset');

	// row 48: an organization has no gender, department or employer; "LOB" instead of the job title; a Business tab
	for (const ref of ['genderField', 'departmentField', 'organizationsField']) {
		const id = await component(app, {reference: ref}, {rootId: dialogId});
		await until(async () => (await app.getComponent(id, ['hidden'])).hidden === true, ref + ' hidden')
	}
	expect((await app.getComponent(await component(app, {reference: 'jobTitleField'}, {rootId: dialogId}), ['labelText'])).labelText).toBe('LOB');
	await expect(dialog.locator('.neo-tab-header-button', {hasText: 'Business'})).toBeVisible();
	await until(async () => /Organization/.test((await app.getComponent(dialogId, ['title'])).title), 'the title says Organization');

	await page.locator(`#${await component(app, {reference: 'nameField'}, {rootId: dialogId})} input`).fill(prefix + ' Org');

	// row 50: an address with a country
	await dialog.getByRole('button', {name: 'Add street address'}).click();
	const addressesId = await component(app, {reference: 'addressesField'}, {rootId: dialogId});
	await page.locator(`#${addressesId} textarea`).first().fill('Hauptstraße 1');
	await pick(page, app, addressesId, 'countryCode', 'Germany');

	// row 51: Business tab: the ICD choices follow the address's country
	await dialog.locator('.neo-tab-header-button', {hasText: 'Business'}).click();
	const businessId = await component(app, {reference: 'businessCard'}, {rootId: dialogId});
	await pick(page, app, businessId, 'icd', 'Germany VAT number');
	await page.locator(`#${await component(app, {name: 'IBAN'}, {rootId: businessId})} input`).fill('DE89370400440532013000');
	await page.locator(`#${await component(app, {name: 'vatNo'}, {rootId: businessId})} input`).fill('DE123456789');

	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog closed');

	const org = await until(() => contactByName(page, prefix + ' Org', ['isOrganization', 'icd', 'IBAN', 'vatNo', 'addresses']), 'the organization saved');
	expect(org).toMatchObject({isOrganization: true, icd: '9930', IBAN: 'DE89370400440532013000', vatNo: 'DE123456789'});
	expect(String(org.addressBookId)).toBe(String(a.id));
	expect(org.addresses).toMatchObject([{address: 'Hauptstraße 1', countryCode: 'DE'}]);

	// row 56: the saved organization opens in the detail: name, address, company card
	await until(async () => String((await app.getComponent(ab.detailId, ['record'])).record?.id) === String(org.id), 'the new organization in the detail');
	const detail = page.locator('#' + ab.detailId);
	await expect(detail.locator('.go-addressbook-address')).toContainText('Hauptstraße 1');
	await expect(detail).toContainText('DE89370400440532013000');
	await expect(detail).toContainText('DE123456789');
	await expect(detail).toContainText(prefix + ' book');

	// row 59: the action date is saved at once
	const [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [String((await (await page.request.get('/api/jmap.php')).json()).userId)], properties: ['dateFormat']}, 'u']]),
		  date  = {Y: '2031', m: '03', d: '07', j: '7', n: '3'},
		  typed = user.dateFormat.replace(/[Ymdjn]/g, ch => date[ch]),
		  actionId = await component(app, {reference: 'actionDate'}, {rootId: ab.detailId});
	await page.locator(`#${actionId} input`).fill(typed);
	await page.locator(`#${actionId} input`).press('Enter');
	await until(async () => (await contactByName(page, prefix + ' Org', ['actionAt']))?.actionAt === '2031-03-07', 'the action date saved')
});

test('addressbook dialog: a person\'s name parts build the name; the detail\'s e-mail opens the composer; Add link from an organization', async ({neuralLink, page}) => {
	await login(page);

	const a = {id: books.ids[0]},
		  [[, {created: {o}}]] = await jmap(page, [['Contact/set', {create: {o: {name: prefix + ' Employer', isOrganization: true, addressBookId: a.id}}}, 's']]),
		  app = await neuralLink.connectToApp('go'),
		  ab  = await abHelpers(page, app);

	await ab.searchTree(prefix);
	await ab.treeRow(prefix + ' book').locator('.go-tree-label').click();
	await until(async () => !(await app.getComponent(ab.newButtonId, ['disabled'])).disabled, 'New enabled');

	// row 49: New → Contact; the name parts make the name
	await page.locator('#' + ab.newButtonId).click();
	await ab.menuItem('Contact').click();
	const dialogId = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'}),
		  dialog   = page.locator('#' + dialogId),
		  nameId   = await component(app, {reference: 'nameField'}, {rootId: dialogId});
	await page.locator(`#${nameId} input`).click();
	const partsId = await component(app, {reference: 'nameParts'}, {rootId: dialogId});
	await until(async () => (await app.getComponent(partsId, ['hidden'])).hidden === false, 'the name parts shown');
	await page.locator(`#${await component(app, {name: 'firstName'}, {rootId: partsId})} input`).fill('Eva');
	await page.locator(`#${await component(app, {name: 'lastName'}, {rootId: partsId})} input`).fill(prefix);
	await until(async () => (await app.getComponent(nameId, ['value'])).value === 'Eva ' + prefix, 'the name built from the parts');
	await expect(dialog.locator('.neo-tab-header-button', {hasText: 'Business'})).toBeHidden();

	// row 50: an e-mail address
	await dialog.getByRole('button', {name: 'Add e-mail address'}).click();
	const emailsId = await component(app, {reference: 'emailAddressesField'}, {rootId: dialogId});
	await page.locator(`#${emailsId} input[type=email]`).first().fill('eva@example.com');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog closed');

	const eva = await until(() => contactByName(page, 'Eva ' + prefix, ['firstName', 'lastName', 'emailAddresses', 'isOrganization']), 'Eva saved');
	expect(eva).toMatchObject({firstName: 'Eva', lastName: prefix, isOrganization: false, emailAddresses: [{email: 'eva@example.com', type: 'work'}]});

	// row 57: the detail's e-mail address opens the composer to it
	await until(async () => String((await app.getComponent(ab.detailId, ['record'])).record?.id) === String(eva.id), 'Eva in the detail');
	await page.locator(`#${ab.detailId} .go-addressbook-email`).first().click();
	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'});
	// the recipient shows as the contact's name
	await expect(page.locator('#' + composerId)).toContainText('Eva ' + prefix);
	await app.callMethod(composerId, 'close');

	// rows 5, 6: the organization's "+" → Contact: a person employed by it; → Organization: a linked organization
	const orgDetailId = await openDetail(app, 'addressbook/contact/' + o.id),
		  addId = await component(app, {reference: 'addLinkButton'}, {rootId: orgDetailId});
	await until(async () => !(await app.getComponent(addId, ['disabled'])).disabled, 'the add link button enabled');

	await page.locator('#' + addId).click();
	await page.locator('.go-menu').getByText('Contact', {exact: true}).click();
	await ab.saveNameDialog('GO.community.addressbook.view.ContactDialog', 'Employee ' + prefix);
	const employee = await until(() => contactByName(page, 'Employee ' + prefix, ['organizationIds']), 'the employee saved');
	expect(employee.organizationIds.map(String)).toEqual([String(o.id)]);
	expect(String(employee.addressBookId)).toBe(String(a.id));

	await page.locator('#' + addId).click();
	await page.locator('.go-menu').getByText('Organization', {exact: true}).click();
	await ab.saveNameDialog('GO.community.addressbook.view.ContactDialog', prefix + ' Partner');
	const partner = await until(() => contactByName(page, prefix + ' Partner', ['isOrganization']), 'the partner saved');
	expect(partner.isOrganization).toBe(true);
	const [[, {ids: linkIds}]] = await jmap(page, [['Link/query', {filter: {entity: 'Contact', entityId: o.id}}, 'q']]),
		  [[, {list: links}]]  = await jmap(page, [['Link/get', {ids: linkIds}, 'g']]);
	expect(links.some(l => l.toEntity === 'Contact' && String(l.toId) === String(partner.id))).toBe(true)
});
