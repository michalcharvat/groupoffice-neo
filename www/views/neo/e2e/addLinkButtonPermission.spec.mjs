import {apiSession, cleanUp, component, credentials, expect, jmap, login, openDetail, test} from './neuralLink.mjs';

// GO.links.AddLinkButton in the detail toolbar: disabled for a record the user may only read, enabled with write
// permission, as ExtJS detail/AddButton.js (setDisabled(permissionLevel < write) on detail load).

const name = `e2e addlink perm ${Date.now()}`;

// neotest's language: another browser locale reloads the page after the login (docs/neo-testing.md)
test.use({locale: 'en-GB'});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name)
});

test('the Add link button is disabled for a read-only note and enabled for a writable one', async ({baseURL, neuralLink, page}) => {
	const admin = await apiSession(baseURL, credentials('admin_'));
	let bookId = null;

	try {
		const [[, {ids: [userId]}]] = await admin.call([['User/query', {filter: {text: credentials().username}}, 'q']]),
			  [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [userId], properties: ['personalGroup']}, 'g']]),
			  [[, {created: books}]] = await admin.call([['NoteBook/set', {create: {b: {name, acl: {[personalGroup.id]: 10}}}}, 's']]);

		bookId = books.b.id;

		const [[, {created: readOnly}]] = await admin.call([['Note/set', {create: {n: {name: name + ' read', noteBookId: bookId, content: '<p>r</p>'}}}, 's']]);

		await login(page);

		const [[, {ids: [writableBookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 40}, limit: 1}, 'q']]),
			  [[, {created: writable}]] = await jmap(page, [['Note/set', {create: {n: {name: name + ' write', noteBookId: writableBookId, content: '<p>w</p>'}}}, 's']]),
			  [[, {list: levels}]] = await jmap(page, [['Note/get', {ids: [readOnly.n.id, writable.n.id], properties: ['id', 'permissionLevel']}, 'g']]),
			  app = await neuralLink.connectToApp('go');

		// delete permission on the writable note's book: cleanUp() deletes it as the user
		// the user sees the levels the test is about
		expect(Object.fromEntries(levels.map(n => [String(n.id), n.permissionLevel >= 30])))
			.toEqual({[readOnly.n.id]: false, [writable.n.id]: true});

		const disabled = async id => {
			const detailId = await openDetail(app, 'notes/note/' + id),
				  buttonId = await component(app, {reference: 'addLinkButton'}, {rootId: detailId});

			return (await app.getComponent(buttonId, ['disabled'])).disabled
		};

		expect(await disabled(readOnly.n.id), 'Add link on the read-only note').toBe(true);
		expect(await disabled(writable.n.id), 'Add link on the writable note').toBe(false);
		// and back: the button follows the record shown
		expect(await disabled(readOnly.n.id), 'Add link on the read-only note again').toBe(true)
	} finally {
		try {
			if (bookId) {
				// destroys the read-only note with it
				const [[, {notDestroyed}]] = await admin.call([['NoteBook/set', {destroy: [bookId]}, 's']]);
				expect(notDestroyed, 'NoteBook left behind').toBeFalsy()
			}
		} finally {
			await admin.dispose()
		}
	}
});
