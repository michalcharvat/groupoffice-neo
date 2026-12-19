import {apiSession, attachPageSharedAppWorker, cleanUp, component, credentials, expect, jmap, login, openModule, records, stopPush, test, until} from './neuralLink.mjs';

// GO.data.JmapStore (docs/neo-core-components.md, "JmapStore: own changes patch, hidden lists wait"): an own grid save
// of a field the list does not sort or filter by patches its row, and the push of that save reloads nothing; a save of
// the sorted name reloads once; a push while the list is hidden reloads it once when it shows again. Counts the
// store's loads by its loadGeneration (every load() moves it). Push latency on a card is up to 6 s. A note book of
// its own: no text search, which would make every edit reload.
const name = `e2e own change ${Date.now()}`,
	  PUSH = 12000;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name);
	await cleanUp(page, 'NoteBook', 'name', name)
});

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

test('JmapStore: an own grid save patches, a hidden list reloads once when shown', async ({neuralLink, page, baseURL}) => {
	test.setTimeout(120000);
	await login(page);

	// made before the app loads notes (the app's Note state then includes it)
	const [[, {created: {b: {id: bookId}}}]] = await jmap(page, [['NoteBook/set', {create: {b: {name}}}, 'b']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {a: {name, noteBookId: bookId, content: ''}}}, 's']]),
		  id              = String(created.a.id);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(await component(app, {reference: 'noteBookList'}, {rootId: viewId}), 'setCheckedIds', [[String(bookId)]]);

	const {'store.id': storeId} = await app.getComponent(gridId, ['store.id']),
		  loads = async () => (await app.getComponent(storeId, ['loadGeneration'])).loadGeneration;

	// the view's loads have settled (the checked book, remembered settings): no load for 3 s
	let last = await loads();
	await until(async () => {
		await pause(3000);
		const now = await loads(), quiet = now === last && !(await app.getComponent(storeId, ['isLoading'])).isLoading;
		last = now;
		return quiet
	}, 'the list to settle', 30000);

	const index = await until(async () => {
		const i = (await records(app, gridId)).findIndex(r => String(r.id) === id);
		return i > -1 ? i + 1 : 0
	}, 'the note in the grid') - 1;

	// a cell edit: record.set() on a store with trackChanges, then save() (GO.grid.CheckColumn, editing grids)
	await app.setProperties(storeId, {trackChanges: true});

	const before = await loads(),
		  {loadedState} = await app.getComponent(storeId, ['loadedState']);

	await app.callMethod(storeId, `items.${index}.set`, [{content: '<p>edited</p>'}]);
	await app.callMethod(storeId, 'save');
	await pause(PUSH);

	expect(await loads(), 'no reload after the own save nor its push').toBe(before);
	expect((await app.getComponent(storeId, ['loadedState'])).loadedState, 'the store took the set\'s new state').not.toBe(loadedState);
	expect((await jmap(page, [['Note/get', {ids: [id], properties: ['content']}, 'g']]))[0][1].list[0].content).toBe('<p>edited</p>');

	// the name sorts the list: its save reloads once, the push of it nothing more
	await app.callMethod(storeId, `items.${index}.set`, [{name: name + ' edited'}]);
	await app.callMethod(storeId, 'save');
	await pause(PUSH);
	expect(await loads(), 'one reload for a sorted field').toBe(before + 1);
	await expect(page.locator('#' + gridId).getByText(name + ' edited', {exact: true}).first()).toBeAttached();

	// hidden: another module shows, another session changes the note
	await openModule(app, 'addressbook');

	const other = await apiSession(baseURL, credentials());

	try {
		const hidden = await loads();

		await other.call([['Note/set', {update: {[id]: {name: name + ' elsewhere'}}}, 's']]);
		// the push marks it dirty (latency up to 6 s, at times more), then a few seconds more to see that nothing loads
		await until(async () => (await app.getComponent(storeId, ['dirty'])).dirty, 'the push to mark the hidden store dirty', 30000);
		await pause(3000);
		expect(await loads(), 'nothing while hidden').toBe(hidden);

		await openModule(app, 'notes');
		await until(async () => await loads() === hidden + 1, 'one reload when the list shows again');
		await expect(page.locator('#' + gridId).getByText(name + ' elsewhere', {exact: true}).first()).toBeAttached();
		await pause(3000);
		expect(await loads(), 'reloaded once').toBe(hidden + 1)
	} finally {
		await other.dispose()
	}
});

// Without a push connection (a card's websocket and SSE workers taken, a phone asleep): an own create and destroy still
// reach the list right away, GO.jmap.Client fires stateChange for its own Entity/set (#followOwnSet()).
test('JmapStore: an own create and destroy show in the list while the push is down', async ({neuralLink, page, browser}) => {
	test.setTimeout(90000);
	await login(page);

	const [[, {created: {b: {id: bookId}}}]] = await jmap(page, [['NoteBook/set', {create: {b: {name}}}, 'b']]);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(await component(app, {reference: 'noteBookList'}, {rootId: viewId}), 'setCheckedIds', [[String(bookId)]]);
	await stopPush(browser, page);

	// the app's own client, as a dialog's save uses it
	const set = async args => {
		const worker = await attachPageSharedAppWorker({browser, page});

		try {
			return await worker.evaluate(async args => {
				const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href);

				return client.set('Note', args)
			}, args)
		} finally {
			await worker.close()
		}
	};

	const ids  = async () => (await records(app, gridId)).map(r => String(r.id)),
		  // well below a push's latency (up to 6 s on a card), and there is none
		  fast = 5000;

	const {created: {n: {id}}} = await set({create: {n: {name, noteBookId: bookId, content: ''}}});

	await until(async () => (await ids()).includes(String(id)), 'the created note in the list', fast);

	await set({destroy: [id]});
	await until(async () => !(await ids()).includes(String(id)), 'the destroyed note gone from the list', fast)
});

// An empty store does not postpone a push while its component is hidden: a component hidden until the store has rows
// (a detail card such as amd links' visit history or suppliers' documents) would never show, so the reload that shows
// it would never come. The store of a hidden (never mounted) component in the app, a note from another session.
test('JmapStore: an empty store of a hidden component gets the row another session adds', async ({neuralLink, page, browser, baseURL}) => {
	test.setTimeout(90000);
	await login(page);

	const [[, {created: {b: {id: bookId}}}]] = await jmap(page, [['NoteBook/set', {create: {b: {name}}}, 'b']]);

	await neuralLink.connectToApp('go');

	const inWorker = async (fn, arg) => {
		const worker = await attachPageSharedAppWorker({browser, page});

		try {
			return await worker.evaluate(fn, arg)
		} finally {
			await worker.close()
		}
	};

	let other;

	try {
		// a hidden component holds an empty store of the book's notes (self.e2eEmptyStore, removed below)
		expect(await inWorker(async bookId => {
			const {default: JmapStore} = await import(new URL('../../../../src/data/JmapStore.mjs', self.location.href).href),
				  component = Neo.create(Neo.component.Base, {hidden: true}),
				  store     = Neo.create(JmapStore, {entity: 'Note', properties: ['id', 'name'], model: {fields: [{name: 'id', type: 'String'}, {name: 'name'}]}});

			self.e2eEmptyStore = {component, store};
			component.store = store;
			await store.setFilter({noteBookId: bookId});

			return {count: store.getCount(), hidden: store.isHidden()}
		}, bookId)).toEqual({count: 0, hidden: true});

		other = await apiSession(baseURL, credentials());
		await other.call([['Note/set', {create: {n: {name, noteBookId: bookId, content: ''}}}, 's']]);
		// push latency on a card is up to 6 s, at times more
		await until(async () => await inWorker(() => self.e2eEmptyStore.store.getCount()) === 1, 'the pushed note in the hidden store', 30000);
		expect(await inWorker(() => self.e2eEmptyStore.store.dirty)).toBeFalsy()
	} finally {
		try {
			await inWorker(() => {
				self.e2eEmptyStore?.component.destroy();
				self.e2eEmptyStore?.store.destroy();
				delete self.e2eEmptyStore
			})
		} finally {
			await other?.dispose()
		}
	}
});
