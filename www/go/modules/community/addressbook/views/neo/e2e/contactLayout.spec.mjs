import {apiSession, attachPageSharedAppWorker, cleanUp, component, credentials, expect, jmap, login, openDetail, openModule, test, until} from 'go-neo-e2e';
import {sharedBooks} from './helpers.mjs';

const lastName = `E2eLayout${Date.now()}`,
	  VIEW     = 'GO.community.addressbook.view.ContactDetail',
	  save     = (page, layout) => jmap(page, [['core/Webclient/saveViewLayout', {viewKey: VIEW, layout}, 'r']]);

// the instance's own layout of the contact detail, put back after the test; undefined: not read yet, nothing to restore
let original;

test.setTimeout(180000);

test.afterEach(async ({baseURL, page}) => {
	let restoreError = null;

	if (original !== undefined) {
		// as admin: the test may have run as a user who can't save layouts
		const admin = await apiSession(baseURL, credentials('admin_'));

		try {
			await admin.call([['core/Webclient/saveViewLayout', {viewKey: VIEW, layout: original}, 'r']]);
		} catch (e) {
			restoreError = e;
		} finally {
			await admin.dispose()
		}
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

// layout v2 (cards): an own card, moved, removed and resized fields; saved through the API as card B's editor will
const V2 = {
	order       : ['own-1', 'contactCard', 'companyCard'],
	hiddenFields: ['BIC'],
	cards       : {
		'own-1'    : {title: 'Billing <b>&', columns: 1, fields: ['addresses', {key: 'vatNo', span: 6}]},
		companyCard: {columns: 3}
	}
};

const CONTACT = {
	firstName: 'Layout', lastName, isOrganization: true, vatNo: 'NL123456789B01', debtorNumber: 'D-42',
	IBAN: 'NL91ABNA0417164300', BIC: 'ABNANL2A',
	addresses: [{type: 'work', address: 'Kerkstraat 1', city: 'Utrecht', countryCode: 'NL'}]
};

/**
 * The detail of the contact, its cards' DOM ids
 * @param {Object} neuralLink
 * @param {String} id
 * @param {Boolean} [withOwn=true] the layout has an own card: wait for it
 * @returns {Promise<Object>} {app, detailId, own, company, contact}
 */
async function openContact(neuralLink, id, withOwn = true) {
	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'addressbook');

	await app.callMethod(viewId, 'initialLoad.then');

	const detailId = await openDetail(app, 'addressbook/contact/' + id);

	return {
		app, detailId,
		own    : withOwn ? await component(app, {ownCard: true}, {rootId: detailId}) : null,
		company: await component(app, {reference: 'companyCard'}, {rootId: detailId}),
		contact: await component(app, {reference: 'contactCard'}, {rootId: detailId})
	}
}

test('contact detail layout v2: an own card with moved fields, removed and resized fields; Enter on a moved address opens the map', async ({browser, neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, before]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);

	original = before.viewLayouts[VIEW] || null;
	await save(page, V2);
	await page.reload();

	const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}}, 'q']]),
		  [[, {created: {c}}]]         = await jmap(page, [['Contact/set', {create: {c: {...CONTACT, addressBookId}}}, 's']]),
		  {own, company, contact}      = await openContact(neuralLink, c.id),
		  top                          = async id => (await page.locator('#' + id).boundingBox()).y;

	await expect(page.locator('#' + own)).toContainText('Kerkstraat 1');
	// the title is text: the markup shows as typed, no <b> element
	await expect(page.locator('#' + own + ' .go-detail-card-header')).toContainText('Billing <b>&');
	await expect(page.locator('#' + own + ' .go-detail-card-header b')).toHaveCount(0);
	// moved: the address and the VAT number (half width) are in the own card, no longer in their default cards
	await expect(page.locator('#' + own + ' p.s6', {hasText: 'NL123456789B01'})).toHaveCount(1);
	await expect(page.locator('#' + contact)).not.toContainText('Kerkstraat 1');
	await expect(page.locator('#' + company)).not.toContainText('NL123456789B01');
	// removed: BIC; resized: 3 columns make the ordinary company fields a third wide
	await expect(page.locator('#' + company)).not.toContainText('ABNANL2A');
	await expect(page.locator('#' + company + ' p.s4', {hasText: 'NL91ABNA0417164300'})).toHaveCount(1);
	await expect(page.locator('#' + company + ' p.s4', {hasText: 'D-42'})).toHaveCount(1);
	expect(await top(own)).toBeLessThan(await top(contact));

	// the address keeps its action in the own card: Enter on it opens the map (recorded in the App worker)
	const worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');
	try {
		await worker.evaluate(() => {
			globalThis.e2eOpened = [];
			globalThis.e2eWindowOpen ??= Neo.Main.windowOpen;
			Neo.Main.windowOpen = async ({url, windowName}) => (globalThis.e2eOpened.push({url, windowName}), true)
		});
		await page.locator('#' + own + ' .go-addressbook-address').focus();
		await page.keyboard.press('Enter');
		const [map] = await until(async () => (await worker.evaluate(() => globalThis.e2eOpened)).length && worker.evaluate(() => globalThis.e2eOpened), 'the map');
		expect(map.url).toMatch(/^(geo:0,0\?q=|maps:q=|https:\/\/www\.openstreetmap\.org\/search\?query=)Kerkstraat\+1.*Utrecht/)
	} finally {
		await worker.evaluate(() => globalThis.e2eWindowOpen && (Neo.Main.windowOpen = globalThis.e2eWindowOpen)).catch(() => {});
		await worker.close()
	}
});

test('contact detail layout: a user without the manage right gets the saved layout (v2 and v1) and no Customize layout', async ({baseURL, neuralLink, page}) => {
	const books = await sharedBooks(baseURL, [lastName + ' book'], 30),
		  admin = books.admin,
		  saveAsAdmin = layout => admin.call([['core/Webclient/saveViewLayout', {viewKey: VIEW, layout}, 'r']]);

	try {
		const [[, before]] = await admin.call([['core/Webclient/getState', {}, 'g']]);

		original = before.viewLayouts[VIEW] || null;
		await saveAsAdmin(V2);

		const [[, {created: {c}}]] = await admin.call([['Contact/set', {create: {c: {...CONTACT, addressBookId: books.ids[0]}}}, 's']]);

		await login(page);

		const {app, detailId, own, company} = await openContact(neuralLink, c.id);

		await expect(page.locator('#' + own)).toContainText('Kerkstraat 1');
		await expect(page.locator('#' + own + ' .go-detail-card-header')).toContainText('Billing <b>&');
		await expect(page.locator('#' + company)).not.toContainText('ABNANL2A');
		await expect(page.locator('#' + company + ' p.s4', {hasText: 'NL91ABNA0417164300'})).toHaveCount(1);
		expect(await app.callMethod(detailId, 'createLayoutMenuItems')).toEqual([]);

		// a v1 layout (no cards) still applies: the default cards and spans, a removed field gone
		await saveAsAdmin({order: ['companyCard', 'contactCard'], hiddenFields: ['debtorNumber']});
		await page.reload();

		const v1 = await openContact(neuralLink, c.id, false);

		await expect(page.locator('#' + v1.company + ' p.s6', {hasText: 'NL123456789B01'})).toHaveCount(1);
		await expect(page.locator('#' + v1.company + ' p.s6', {hasText: 'ABNANL2A'})).toHaveCount(1);
		await expect(page.locator('#' + v1.company)).not.toContainText('D-42');
		await expect(page.locator('#' + v1.contact)).toContainText('Kerkstraat 1');
		expect(await v1.app.queryComponent({ownCard: true}, ['id'])).toEqual([])
	} finally {
		// the book goes with its contacts
		await books.dispose()
	}
});
