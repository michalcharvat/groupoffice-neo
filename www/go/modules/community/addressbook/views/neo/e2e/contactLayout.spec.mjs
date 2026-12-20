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

	await page.locator('#' + win + ' button[data-action="remove"][data-key="vatNo"]').click();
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

/**
 * Helpers for the layout editor (GO.detail.LayoutWindow) of a contact detail
 * @param {Object} page
 * @param {Object} app
 * @param {String} win the editor's id
 * @returns {Object}
 */
function editor(page, app, win) {
	const root = page.locator('#' + win);

	return {
		root,
		// a field on the canvas (a tile has its card), an item of the catalogue
		tile   : key => root.locator(`.go-layout-tile[data-card][data-record-id="${key}"]`),
		item   : key => root.locator(`.go-layout-item[data-record-id="${key}"]`),
		button : (action, key) => root.locator(`button[data-action="${action}"][data-key="${key}"]`).first(),
		cardEnd: card => root.locator(`.go-layout-card-end[data-record-id="${card}"]`),
		draft  : async () => (await app.getComponent(win, ['draft'])).draft,
		// the keys on the canvas of a card, in order
		keys   : card => root.locator(`.go-layout-tile[data-card="${card}"]`).evaluateAll(els => els.map(el => el.dataset.recordId)),
		// native drag and drop (WS/DragDrop): pressed on the handle, moved in steps, released before / after / on the target
		drag   : async (source, target, at = 'before', p = page) => {
			const a = await source.locator('.go-layout-handle').boundingBox(),
				  b = await target.boundingBox(),
				  x = at === 'before' ? b.x + 6 : at === 'after' ? b.x + b.width - 6 : b.x + b.width / 2,
				  y = b.y + b.height / 2;

			await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
			await p.mouse.down();
			for (let step = 1; step <= 15; step++) {
				await p.mouse.move(a.x + (x - a.x) * step / 15, a.y + (y - a.y) * step / 15);
				await p.waitForTimeout(30)
			}
			await p.mouse.up()
		},
		// an item of the open menu (and its submenu)
		menu   : text => page.locator('.go-menu .neo-list-item', {hasText: text}).last()
	}
}

/**
 * Opens ⋮ Customize layout of a detail
 * @returns {Promise<String>} the editor's id
 */
async function openEditor(app, detailId) {
	app.callMethod(detailId, 'editLayout');
	return component(app, {className: 'GO.detail.LayoutWindow'})
}

const shot = async (locator, name) => {
	if (process.env.NEO_SCREENSHOTS) {
		await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}.png`});
		await locator.page().evaluate(() => document.body.classList.add('dark'));
		await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-dark.png`});
		await locator.page().evaluate(() => document.body.classList.remove('dark'))
	}
};

test('contact layout editor v2: remove and add back, drag between cards, Alt+Arrow, ⋮ Move to card, width, columns, Save, Reset', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 1400, height: 1000});
	await login(page, credentials('admin_'));

	const [[, before]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);

	original = before.viewLayouts[VIEW] || null;
	await save(page, null);
	await page.reload();

	const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}}, 'q']]),
		  [[, {created: {c}}]]         = await jmap(page, [['Contact/set', {create: {c: {...CONTACT, addressBookId}}}, 's']]);

	let {app, detailId, company, contact} = await openContact(neuralLink, c.id, false);

	await until(async () => (await page.locator('#' + company).textContent()).includes('ABNANL2A'), 'the BIC in the Company card');

	const win = await openEditor(app, detailId),
		  ed  = editor(page, app, win);

	await expect(ed.tile('IBAN')).toContainText('NL91ABNA0417164300');
	// every declared field is placed: the catalogue is empty and still takes a drop (the field is removed)
	await expect(ed.root.locator('.go-layout-item')).toHaveCount(0);
	await ed.drag(ed.tile('BIC'), ed.root.locator('.go-layout-catalogue-drop'), 'center');
	await expect(ed.item('BIC')).toBeVisible();
	await expect(ed.tile('BIC')).toHaveCount(0);
	expect((await ed.draft()).hiddenFields).toEqual(['BIC']);
	// the detail previews it: dimmed while editing
	await expect(page.locator('#' + company + ' .go-layout-hidden')).toContainText('ABNANL2A');

	// back by Add: at the end of the field card focused last
	await ed.tile('dates').focus();
	await ed.button('add', 'BIC').click();
	await expect(ed.tile('BIC')).toHaveAttribute('data-card', 'contactCard');
	expect((await ed.draft()).hiddenFields).toBeUndefined();

	// removed by x, back by drag before IBAN
	await ed.button('remove', 'BIC').click();
	await expect(ed.item('BIC')).toBeVisible();
	await shot(page.locator('#' + win), 'editorRemoved');
	await ed.drag(ed.item('BIC'), ed.tile('IBAN'), 'before');
	await expect(ed.tile('BIC')).toHaveAttribute('data-card', 'companyCard');
	expect((await ed.keys('companyCard')).slice(0, 2)).toEqual(['BIC', 'IBAN']);

	// a field dragged to another card: the end of the contact card
	await ed.drag(ed.tile('vatNo'), ed.cardEnd('contactCard'), 'center');
	await expect(ed.tile('vatNo')).toHaveAttribute('data-card', 'contactCard');
	expect((await ed.keys('contactCard')).at(-1)).toBe('vatNo');
	await shot(page.locator('#' + win), 'editorMoved');

	// Alt+Arrow: past the last place of the contact card into the start of Company; the focus follows
	await ed.tile('vatNo').focus();
	await page.keyboard.press('Alt+ArrowDown');
	await expect(ed.tile('vatNo')).toHaveAttribute('data-card', 'companyCard');
	expect((await ed.keys('companyCard'))[0]).toBe('vatNo');
	await expect(ed.tile('vatNo')).toBeFocused();
	await expect(ed.root.locator('.go-layout-status')).toHaveText(/VAT number: Company, position 1/);

	// ⋮ Move to card ▸ Contact
	await ed.button('menu', 'vatNo').click();
	await ed.menu('Width').hover();
	await expect(ed.menu('Full width')).toBeVisible();
	await shot(page.locator('body'), 'editorTileMenu');
	await ed.menu('Move to card').click();
	await ed.menu('Contact').click();
	await expect(ed.tile('vatNo')).toHaveAttribute('data-card', 'contactCard');

	// IBAN full width
	await ed.button('width', 'IBAN').click();
	await ed.menu('Full width').click();
	await expect(ed.tile('IBAN')).toHaveClass(/go-layout-span-12/);

	// a column added and removed, then added again: ordinary fields a third wide, IBAN keeps its width
	await ed.root.locator('button[data-action="columns"][data-card="companyCard"][data-key="+"]').click();
	await expect(ed.tile('debtorNumber')).toHaveClass(/go-layout-span-4/);
	await ed.root.locator('button[data-action="columns"][data-card="companyCard"][data-key=""]').click();
	await expect(ed.tile('debtorNumber')).toHaveClass(/go-layout-span-6/);
	await ed.root.locator('button[data-action="columns"][data-card="companyCard"][data-key="+"]').click();
	await expect(ed.tile('debtorNumber')).toHaveClass(/go-layout-span-4/);
	await expect(ed.tile('IBAN')).toHaveClass(/go-layout-span-12/);

	await ed.root.locator('.go-layout-tile[data-card="companyCard"]').last().evaluate(el => el.scrollIntoView({block: 'end'}));
	await shot(page.locator('#' + win), 'editorColumns');

	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: win})).click();
	await until(async () => !(await app.getComponent(detailId, ['editingLayout'])).editingLayout, 'the editor to close');

	const [[, state]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]),
		  stored      = state.viewLayouts[VIEW];

	expect(stored.cards.companyCard.columns).toBe(3);
	expect(stored.cards.companyCard.fields).toContainEqual({key: 'IBAN', span: 12});
	expect(stored.cards.contactCard.fields.at(-1)).toBe('vatNo');

	// after a reload the detail shows it
	await page.reload();
	({app, detailId, company, contact} = await openContact(neuralLink, c.id, false));
	await until(async () => (await page.locator('#' + company).textContent()).includes('D-42'), 'the Company card');
	await expect(page.locator('#' + company + ' p.s12', {hasText: 'NL91ABNA0417164300'})).toHaveCount(1);
	await expect(page.locator('#' + company + ' p.s4', {hasText: 'D-42'})).toHaveCount(1);
	await expect(page.locator('#' + company)).toContainText('ABNANL2A');
	await expect(page.locator('#' + contact)).toContainText('NL123456789B01');
	await expect(page.locator('#' + company)).not.toContainText('NL123456789B01');

	await shot(page.locator('#' + detailId), 'layoutDetail');

	// Reset: the default layout again
	const win2 = await openEditor(app, detailId);

	await page.locator('#' + win2 + ' .go-dialog-buttons button', {hasText: 'Reset'}).click();
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: win2})).click();
	await until(async () => !(await app.getComponent(detailId, ['editingLayout'])).editingLayout, 'the editor to close');

	const [[, reset]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);

	expect(reset.viewLayouts[VIEW] || null).toBeNull();
	await expect(page.locator('#' + company + ' p.s6', {hasText: 'NL123456789B01'})).toHaveCount(1);
	await expect(page.locator('#' + company + ' p.s6', {hasText: 'NL91ABNA0417164300'})).toHaveCount(1)
});

test('contact layout editor v2: drag and drop in the popped-out editor and back on the page, one gesture one move', async ({browser, context, neuralLink, page}) => {
	await page.setViewportSize({width: 1400, height: 1000});
	await login(page, credentials('admin_'));

	const [[, before]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);

	original = before.viewLayouts[VIEW] || null;
	await save(page, null);
	await page.reload();

	const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}}, 'q']]),
		  [[, {created: {c, d}}]]      = await jmap(page, [['Contact/set', {create: {
			  c: {...CONTACT, addressBookId},
			  d: {...CONTACT, addressBookId, IBAN: 'DE89370400440532013000'}
		  }}, 's']]),
		  {app, detailId}              = await openContact(neuralLink, c.id, false),
		  win                          = await openEditor(app, detailId),
		  worker                       = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	try {
		// counts the draft changes of the editor
		await worker.evaluate(id => {
			const w = Neo.getComponent(id), change = w.change;

			w.e2eChanges = 0;
			w.change = function(...args) {
				this.e2eChanges++;
				return change.apply(this, args)
			}
		}, win);

		const changes = () => worker.evaluate(id => Neo.getComponent(id).e2eChanges, win);

		await until(async () => (await page.locator('#' + win + ' .go-layout-tile[data-card]').count()) > 0, 'the canvas');

		const popupPromise = context.waitForEvent('page');

		await page.locator('#' + await component(app, {action: 'popout'}, {rootId: win})).click();

		const popup = await popupPromise;

		await popup.waitForLoadState();
		await popup.setViewportSize({width: 1300, height: 900});

		const ed = editor(popup, app, win);

		await expect(ed.tile('IBAN')).toBeVisible({timeout: 20000});
		await ed.drag(ed.tile('IBAN'), ed.tile('vatNo'), 'after', popup);
		await until(async () => (await ed.keys('companyCard')).indexOf('IBAN') === (await ed.keys('companyCard')).indexOf('vatNo') + 1, 'IBAN after the VAT number in the popup');
		expect(await changes()).toBe(1);

		// the opener shows another contact: the popped-out editor shows its values
		await openDetail(app, 'addressbook/contact/' + d.id);
		await expect(ed.tile('IBAN')).toContainText('DE89370400440532013000');

		// Return to page, then one more gesture there
		await popup.locator('#' + await component(app, {action: 'popin'}, {rootId: win})).click();
		const back = editor(page, app, win);

		await expect(back.tile('IBAN')).toBeVisible({timeout: 20000});
		await back.drag(back.tile('BIC'), back.cardEnd('contactCard'), 'center');
		await expect(back.tile('BIC')).toHaveAttribute('data-card', 'contactCard');
		expect(await changes()).toBe(2);

		// popped out again and closed there: the detail leaves edit mode with the stored layout
		const again = context.waitForEvent('page');

		await page.locator('#' + await component(app, {action: 'popout'}, {rootId: win})).click();
		const popup2 = await again;

		await popup2.waitForLoadState();
		await popup2.locator('#' + await component(app, {action: 'close'}, {rootId: win})).click();
		await until(async () => !(await app.getComponent(detailId, ['editingLayout'])).editingLayout, 'the editor to close');
		expect(await app.queryComponent({className: 'GO.detail.LayoutWindow'}, ['id'])).toEqual([])
	} finally {
		await worker.close()
	}
});

test('contact layout editor: no Customize layout on a phone, the saved layout applies there', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 390, height: 844});
	await login(page, credentials('admin_'));

	const [[, before]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);

	original = before.viewLayouts[VIEW] || null;
	await save(page, {hiddenFields: ['BIC'], cards: {companyCard: {columns: 3}}});
	await page.reload();

	const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}}, 'q']]),
		  [[, {created: {c}}]]         = await jmap(page, [['Contact/set', {create: {c: {...CONTACT, addressBookId}}}, 's']]),
		  {app, detailId, company}     = await openContact(neuralLink, c.id, false);

	await until(async () => (await page.locator('#' + company).textContent()).includes('D-42'), 'the Company card');
	await until(async () => (await app.callMethod(detailId, 'createLayoutMenuItems')).length === 0, 'no Customize layout on the phone');
	await expect(page.locator('#' + company)).not.toContainText('ABNANL2A');
	await expect(page.locator('#' + company + ' p.s4', {hasText: 'D-42'})).toHaveCount(1);

	await shot(page.locator('body'), 'layoutDetailPhone');
});

test('contact layout editor v2: New card, drag fields in, rename, delete (its fields to Removed), Reset; no New card without declared fields', async ({neuralLink, page}) => {
	await page.setViewportSize({width: 1400, height: 1000});
	await login(page, credentials('admin_'));

	const [[, before]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);

	original = before.viewLayouts[VIEW] || null;
	await save(page, null);
	await page.reload();

	const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}}, 'q']]),
		  [[, {created: {c}}]]         = await jmap(page, [['Contact/set', {create: {c: {...CONTACT, addressBookId}}}, 's']]),
		  title                        = 'Billing <b>&',
		  stored                       = async () => (await jmap(page, [['core/Webclient/getState', {}, 'g']]))[0][1].viewLayouts[VIEW] || null,
		  prompt                       = async text => {
			  const dialog = page.locator('.go-text-prompt');

			  await expect(dialog).toBeVisible();
			  await dialog.locator('input').fill(text);
			  await page.keyboard.press('Enter');
			  await expect(dialog).toHaveCount(0)
		  },
		  saveEditor                   = async (app, detailId, win) => {
			  await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: win})).click();
			  await until(async () => !(await app.getComponent(detailId, ['editingLayout'])).editingLayout, 'the editor to close')
		  };

	let {app, detailId, company} = await openContact(neuralLink, c.id, false);

	await until(async () => (await page.locator('#' + company).textContent()).includes('ABNANL2A'), 'the BIC in the Company card');

	// New card: at the end of the canvas, empty, the title as typed
	let win = await openEditor(app, detailId),
		ed  = editor(page, app, win);

	await ed.root.locator('button[data-action="newcard"]').click();
	await prompt(title);

	const ownCard = ed.root.locator('.go-layout-card[data-record-id="own-1"]');

	await expect(ownCard.locator('h4')).toHaveText(title);
	await expect(ownCard.locator('h4 b')).toHaveCount(0);
	await expect(ed.root.locator('.go-layout-card').last()).toHaveAttribute('data-record-id', 'own-1');
	await expect(ownCard.locator('.go-layout-card-empty')).toBeVisible();
	await ed.root.locator('button[data-action="newcard"]').evaluate(el => el.scrollIntoView({block: 'end'}));
	await shot(page.locator('#' + win), 'editorNewCard');
	// an own card is renamed and deleted, not hidden; default cards are hidden, not renamed or deleted
	await expect(ed.button('toggle', 'own-1')).toHaveCount(0);
	await expect(ed.root.locator('button[data-action="rename"]')).toHaveCount(1);
	await expect(ed.root.locator('button[data-action="deletecard"]')).toHaveCount(1);
	// the empty own card is not in the detail
	const ownId = await component(app, {ownCard: true}, {rootId: detailId});

	await until(async () => (await app.getComponent(ownId, ['hidden'])).hidden, 'the empty own card hidden in the detail');

	// moved up under Company (Move up keeps the focus), then two fields dragged in
	const cardKeys = () => ed.root.locator('.go-layout-card').evaluateAll(els => els.map(el => el.dataset.recordId));

	for (let keys = await cardKeys(); keys.indexOf('own-1') - keys.indexOf('companyCard') > 1; keys = await cardKeys()) {
		const at = keys.indexOf('own-1');

		await ed.button('up', 'own-1').click();
		await until(async () => (await cardKeys()).indexOf('own-1') === at - 1, 'the own card one place up')
	}
	await ed.cardEnd('own-1').evaluate(el => el.scrollIntoView({block: 'center'}));
	await ed.drag(ed.tile('IBAN'), ed.cardEnd('own-1'), 'center');
	await expect(ed.tile('IBAN')).toHaveAttribute('data-card', 'own-1');
	await ed.drag(ed.tile('BIC'), ed.tile('IBAN'), 'after');
	await expect(ed.tile('BIC')).toHaveAttribute('data-card', 'own-1');
	expect(await ed.keys('own-1')).toEqual(['IBAN', 'BIC']);
	await ownCard.scrollIntoViewIfNeeded();
	await shot(page.locator('#' + win), 'editorOwnCard');

	await saveEditor(app, detailId, win);

	let layout = await stored();

	expect(layout.cards['own-1']).toEqual({title, columns: 2, fields: ['IBAN', 'BIC']});
	expect(layout.order.indexOf('own-1')).toBe(layout.order.indexOf('companyCard') + 1);

	// after a reload: the title literal, the fields in order, gone from Company
	await page.reload();
	let own;
	({app, detailId, company, own} = await openContact(neuralLink, c.id));
	await until(async () => (await page.locator('#' + own).textContent()).includes('ABNANL2A'), 'the own card');
	await expect(page.locator('#' + own + ' .go-detail-card-header')).toContainText(title);
	await expect(page.locator('#' + own + ' .go-detail-card-header b')).toHaveCount(0);
	expect((await page.locator('#' + own).textContent()).indexOf('NL91ABNA0417164300'))
		.toBeLessThan((await page.locator('#' + own).textContent()).indexOf('ABNANL2A'));
	await expect(page.locator('#' + company)).not.toContainText('ABNANL2A');
	await expect(page.locator('#' + company)).not.toContainText('NL91ABNA0417164300');
	await shot(page.locator('#' + detailId), 'layoutDetailOwnCard');

	// the phone shows the saved layout as before
	if (process.env.NEO_SCREENSHOTS) {
		await page.setViewportSize({width: 390, height: 844});
		await page.reload();
		({own} = await openContact(neuralLink, c.id));
		await until(async () => (await page.locator('#' + own).textContent()).includes('ABNANL2A'), 'the own card on the phone');
		await page.locator('#' + own).scrollIntoViewIfNeeded();
		await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/layoutDetailOwnCardPhone.png`});
		await page.setViewportSize({width: 1400, height: 1000});
		await page.reload();
		({app, detailId, company, own} = await openContact(neuralLink, c.id))
	}

	// rename: the editor shows the stored title as text, Save, reload
	win = await openEditor(app, detailId);
	ed  = editor(page, app, win);
	await expect(ed.root.locator('.go-layout-card[data-record-id="own-1"] h4')).toHaveText(title);
	await ed.button('rename', 'own-1').click();
	await expect(page.locator('.go-text-prompt input')).toHaveValue(title);
	await prompt('Payments');
	await expect(ed.root.locator('.go-layout-card[data-record-id="own-1"] h4')).toHaveText('Payments');
	await saveEditor(app, detailId, win);
	expect((await stored()).cards['own-1'].title).toBe('Payments');

	await page.reload();
	({app, detailId, company, own} = await openContact(neuralLink, c.id));
	await expect(page.locator('#' + own + ' .go-detail-card-header')).toContainText('Payments');

	// delete: asks (the card holds fields), Save, reload: gone, its fields under Removed
	win = await openEditor(app, detailId);
	ed  = editor(page, app, win);
	await ed.button('deletecard', 'own-1').click();
	await page.locator('.go-confirm-dialog button', {hasText: 'Yes'}).click();
	await expect(ed.root.locator('.go-layout-card[data-record-id="own-1"]')).toHaveCount(0);
	await saveEditor(app, detailId, win);

	layout = await stored();
	expect(layout.cards?.['own-1']).toBeUndefined();
	expect(layout.order).not.toContain('own-1');
	expect(layout.hiddenFields).toEqual(['IBAN', 'BIC']);

	await page.reload();
	({app, detailId, company} = await openContact(neuralLink, c.id, false));
	await until(async () => (await page.locator('#' + company).textContent()).includes('D-42'), 'the Company card');
	expect(await app.queryComponent({ownCard: true}, ['id'])).toEqual([]);
	await expect(page.locator('#' + company)).not.toContainText('ABNANL2A');

	win = await openEditor(app, detailId);
	ed  = editor(page, app, win);
	await expect(ed.item('IBAN')).toBeVisible();
	await expect(ed.item('BIC')).toBeVisible();

	// Reset removes own cards too
	await ed.root.locator('button[data-action="newcard"]').click();
	await prompt('Temporary');
	await expect(ed.root.locator('.go-layout-card[data-record-id="own-1"]')).toHaveCount(1);
	await page.locator('#' + win + ' .go-dialog-buttons button', {hasText: 'Reset'}).click();
	await expect(ed.root.locator('.go-layout-card[data-record-id="own-1"]')).toHaveCount(0);
	expect(await ed.draft()).toEqual({});
	expect(await app.queryComponent({ownCard: true}, ['id'])).toEqual([]);
	await page.locator('#' + win + ' .go-dialog-buttons button', {hasText: 'Cancel'}).click();
	await until(async () => !(await app.getComponent(detailId, ['editingLayout'])).editingLayout, 'the editor to close');

	// a detail without declared fields (a note) offers no New card
	const [[, {ids: [noteBookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}}, 'q']]),
		  [[, {created: {n}}]]      = await jmap(page, [['Note/set', {create: {n: {name: lastName, noteBookId, content: '<p>x</p>'}}}, 's']]);

	try {
		const noteView   = await openModule(app, 'notes'),
			  noteDetail = (await app.callMethod(noteView, 'initialLoad.then'), await openDetail(app, 'notes/note/' + n.id)),
			  noteWin    = await openEditor(app, noteDetail);

		await expect(page.locator('#' + noteWin + ' .go-layout-card').first()).toBeVisible();
		await expect(page.locator('#' + noteWin + ' button[data-action="newcard"]')).toHaveCount(0);
		await page.locator('#' + noteWin + ' .go-dialog-buttons button', {hasText: 'Cancel'}).click()
	} finally {
		await cleanUp(page, 'Note', 'name', lastName)
	}
});
