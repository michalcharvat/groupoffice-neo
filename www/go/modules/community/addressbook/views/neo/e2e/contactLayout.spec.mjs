import {cleanUp, component, credentials, expect, jmap, login, openDetail, openModule, test, until} from 'go-neo-e2e';

const lastName = `E2eLayout${Date.now()}`,
	  VIEW     = 'GO.community.addressbook.view.ContactDetail',
	  save     = (page, layout) => jmap(page, [['core/Webclient/saveViewLayout', {viewKey: VIEW, layout}, 'r']]);

// the instance's own layout of the contact detail, put back after the test; undefined: not read yet, nothing to restore
let original;

test.afterEach(async ({page}) => {
	let restoreError = null;

	try {
		original === undefined || await save(page, original);
	} catch (e) {
		restoreError = e;
	}
	original = undefined;
	try {
		await cleanUp(page, 'Contact', 'lastName', lastName)
	} finally {
		// the instance's layout left changed matters more than a contact left behind
		if (restoreError) throw restoreError;
	}
});

test('contact detail: an admin hides a card and a field and moves a card for everyone through ⋮ Customize layout', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, before]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);

	original = before.viewLayouts[VIEW] || null;
	await save(page, null);
	// the session read the layouts at login: load them again without it
	await page.reload();

	const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}}, 'q']]),
		  [[, {created: {c}}]]         = await jmap(page, [['Contact/set', {create: {c: {
			  firstName: 'Layout', lastName, addressBookId, isOrganization: true, vatNo: 'NL123456789B01', debtorNumber: 'D-42'
		  }}}, 's']]);

	const app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'addressbook');

	await app.callMethod(viewId, 'initialLoad.then');

	const detailId = await openDetail(app, 'addressbook/contact/' + c.id),
		  company  = await component(app, {reference: 'companyCard'}, {rootId: detailId}),
		  contact  = await component(app, {reference: 'contactCard'}, {rootId: detailId}),
		  top      = async id => (await page.locator('#' + id).boundingBox()).y;

	await until(async () => (await page.locator('#' + company).textContent()).includes('NL123456789B01'), 'the VAT number in the Company card');

	// ⋮ Customize layout
	app.callMethod(detailId, 'editLayout');
	const win = await component(app, {className: 'GO.detail.LayoutWindow'});

	await page.locator('#' + win + ' button[data-action="field"][data-key="vatNo"]').click();
	await page.locator('#' + win + ' button[data-action="toggle"][data-key="comments"]').click();
	await page.locator('#' + win + ' button[data-action="up"][data-key="companyCard"]').click();

	// the detail previews the draft: the hidden field shows dimmed while editing
	await expect(page.locator('#' + company + ' .go-layout-hidden')).toContainText('NL123456789B01');

	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: win})).click();
	await until(async () => !(await app.getComponent(detailId, ['editingLayout'])).editingLayout, 'the editor to close');

	// stored for everyone
	const [[, state]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);

	expect(state.viewLayouts[VIEW]).toMatchObject({hidden: ['comments'], hiddenFields: ['vatNo']});
	expect(state.viewLayouts[VIEW].order.indexOf('companyCard')).toBeLessThan(state.viewLayouts[VIEW].order.indexOf('contactCard'));

	// the detail follows it: the field is gone, the card hidden, Company above the contact card
	await expect(page.locator('#' + company)).not.toContainText('NL123456789B01');
	await expect(page.locator('#' + company)).toContainText('D-42');
	await expect(page.locator('#' + await component(app, {reference: 'comments'}, {rootId: detailId}))).toBeHidden();

	expect(await top(company)).toBeLessThan(await top(contact));
});
