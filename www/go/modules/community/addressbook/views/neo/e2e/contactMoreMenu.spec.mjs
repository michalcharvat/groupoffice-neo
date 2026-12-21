import {attachPageSharedAppWorker, component, expect, jmap, login, openDetail, records, test, until} from 'go-neo-e2e';
import {sharedBooks} from './helpers.mjs';

// A deep-linked contact reaches the detail twice: from the route's load, then as the list's row. The ⋮ menu opened in
// between stays open. The order is fixed: the App worker's JMAP client holds the answers back until the test releases
// them (page.route() does not see the shared worker's fetches).

// "0": on the first page of the list
const prefix = `0E2eMoreMenu${Date.now()}`;

let books;

test.beforeEach(async ({baseURL}) => {
	books = await sharedBooks(baseURL, [prefix + ' book'])
});

test.afterEach(() => books?.dispose());

/** @summary Holds the contact list's answer and that of the groups in the ⋮ menu until release(). */
function holdAnswers(worker, origin) {
	return worker.evaluate(async origin => {
		const {default: client} = await import(origin + '/views/neo/src/jmap/Client.mjs'),
			  queryGet = client.queryGet,
			  held     = {};

		globalThis.e2eRelease = {};

		for (const entity of ['Contact', 'AddressBookGroup']) {
			held[entity] = new Promise(resolve => globalThis.e2eRelease[entity] = resolve)
		}

		client.queryGet = async function (entity, ...rest) {
			const answer = await queryGet.call(this, entity, ...rest);

			await held[entity];
			return answer
		}
	}, origin)
}

const release = (worker, entity) => worker.evaluate(entity => globalThis.e2eRelease[entity](), entity);

test('contact detail: the ⋮ menu opened before the list has its rows stays open', async ({neuralLink, page, browser, baseURL}) => {
	test.setTimeout(90000);
	await login(page);

	const [[, {created: {c: {id}}}]] = await jmap(page, [['Contact/set', {create: {
			  c: {firstName: prefix, lastName: prefix, addressBookId: books.ids[0]}
		  }}, 'c']]),
		  app    = await neuralLink.connectToApp('go'),
		  worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	await holdAnswers(worker, new URL(baseURL).origin);

	const detailId = await openDetail(app, 'addressbook/contact/' + id),
		  viewId   = await component(app, {className: 'GO.community.addressbook.view.Main'}),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  moreId   = await component(app, {reference: 'moreButton'}, {rootId: detailId}),
		  item     = text => page.locator('.neo-menu-list:visible .neo-list-item').filter({hasText: text});

	expect(await records(app, gridId)).toHaveLength(0);

	await page.locator('#' + moreId).click();
	await expect(item('Loading...')).toBeVisible();

	// the list answers: its row is selected and shown in the detail while the menu still loads
	await release(worker, 'Contact');
	await until(async () => (await records(app, gridId)).some(r => String(r.id) === String(id)), 'the contact in the list');
	await until(async () => !(await app.getComponent(viewId, ['pendingRecordId'])).pendingRecordId, 'the row to be selected');
	await expect(item('Loading...')).toBeVisible();

	await release(worker, 'AddressBookGroup');
	await expect(item('Send e-mail')).toBeVisible();
	await expect(item('Loading...')).toHaveCount(0);

	// it works on the record shown
	await item(/Edit$/).click();
	await component(app, {className: 'GO.community.addressbook.view.ContactDialog'})
});
