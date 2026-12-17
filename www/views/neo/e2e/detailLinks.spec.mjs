import {cleanUp, component, confirm, expect, jmap, login, openDetail, records, stopPush, test, until} from './neuralLink.mjs';

const name = `e2e linkedit ${Date.now()}`;

// left behind by a failed run (their links go with them)
test.afterEach(({page}) => Promise.all([cleanUp(page, 'Note', 'name', name), cleanUp(page, 'Task', 'title', name)]));

/**
 * Two notes of the test user, the second linked to the first
 * @returns {Promise<{noteId, linkId}>}
 */
async function createLinkedNotes(page) {
	const [, [, {list: [book]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 40}, limit: 1}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {
			  a: {name: `${name} a`, noteBookId: book.id, content: ''},
			  b: {name: `${name} b`, noteBookId: book.id, content: ''}}}, 's']]),
		  [[, {created: links}]] = await jmap(page, [['Link/set', {create: {l: {fromEntity: 'Note', fromId: created.a.id, toEntity: 'Note', toId: created.b.id}}}, 'l']]);

	return {noteId: created.a.id, otherId: created.b.id, linkId: links.l.id}
}

test('link card: ⋮ Edit asks for the link\'s description, refuses more than 190 bytes, Ok saves it, Cancel keeps it', async ({browser, neuralLink, page}) => {
	await login(page);
	// the card shows the new description without a push too
	await stopPush(browser, page);

	const {noteId, linkId} = await createLinkedNotes(page),
		  app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + noteId),
		  cardId   = await component(app, {className: 'GO.links.LinkDetail'}, {rootId: detailId}),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: cardId}),
		  card     = page.locator('#' + cardId),
		  description = async () => (await jmap(page, [['Link/get', {ids: [linkId], properties: ['description']}, 'g']]))[0][1].list[0].description,
		  openEdit = async () => {
			  await card.locator('.go-row-action').first().click();
			  await page.locator('.go-menu').getByText('Edit', {exact: true}).click();
			  return component(app, {className: 'GO.links.EditLinkDialog'})
		  };

	await until(async () => (await records(app, gridId)).length === 1, 'the link row');

	let dialogId = await openEdit(),
		dialog   = page.locator('#' + dialogId),
		input    = dialog.locator('input');

	expect((await app.getComponent(dialogId, ['title'])).title).toBe('Edit link');

	// 100 two-byte letters: 200 bytes, more than core_link.description takes; the dialog stays open, nothing saved
	await input.fill('č'.repeat(100));
	await dialog.getByText('Ok', {exact: true}).click();
	await expect(dialog.locator('.go-form-error')).toHaveText('The maximum length for this field is 190');
	expect(await description(), 'nothing saved').toBeFalsy();

	await input.fill('the reason for this link');
	await dialog.getByText('Ok', {exact: true}).click();
	await expect(dialog).toHaveCount(0);
	await until(async () => await description() === 'the reason for this link', 'the description saved');
	// the row shows it under the note's name
	await expect(card.locator('[role=row] small')).toHaveText('the reason for this link');

	// Cancel: the dialog shows the saved text and leaves it on the server
	dialogId = await openEdit();
	dialog   = page.locator('#' + dialogId);
	await expect(dialog.locator('input')).toHaveValue('the reason for this link');
	await dialog.locator('input').fill('changed my mind');
	await dialog.getByText('Cancel', {exact: true}).click();
	await expect(dialog).toHaveCount(0);
	expect(await description()).toBe('the reason for this link')
});

test('Add link → Existing item: type filter, sort, a click picks a row, the description goes with the new link', async ({neuralLink, page}) => {
	await login(page);

	const {noteId}  = await createLinkedNotes(page),
		  [[, {created}]] = await jmap(page, [['Note/get', {ids: [noteId], properties: ['noteBookId']}, 'g']]).then(async ([[, {list: [note]}]]) =>
			  jmap(page, [['Note/set', {create: {c: {name: `${name} c`, noteBookId: note.noteBookId, content: ''}}}, 's']])),
		  targetId  = created.c.id,
		  [, [, {list: [list]}]] = await jmap(page, [['TaskList/query', {filter: {permissionLevel: 40, role: 'list'}, limit: 1}, 'q'],
			  ['TaskList/get', {'#ids': {resultOf: 'q', name: 'TaskList/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  _task     = await jmap(page, [['Task/set', {create: {t: {title: `${name} task`, tasklistId: list.id}}}, 's']]),
		  app       = await neuralLink.connectToApp('go'),
		  detailId  = await openDetail(app, 'notes/note/' + noteId),
		  addId     = await component(app, {reference: 'addLinkButton'}, {rootId: detailId});

	await page.locator('#' + addId).click();
	await page.locator('.go-menu').getByText('Existing item', {exact: true}).click();

	const windowId = await component(app, {className: 'GO.links.CreateLinkWindow'}),
		  win      = page.locator('#' + windowId),
		  rows     = win.locator('.go-select-search-row'),
		  status   = win.locator('.go-select-search-status');

	// all types: the task matches too; the shown note itself is no link target
	await win.locator('input[placeholder="Search..."]').fill(name);
	await win.locator('input[placeholder="Search..."]').press('Enter');
	await expect(rows.filter({hasText: `${name} task`})).toHaveCount(1);
	await expect(rows).toHaveCount(3);

	// only notes: the type list narrows the search
	await win.locator('.go-select-search-types').getByText('Note', {exact: true}).click();
	await expect(rows).toHaveCount(2);
	await expect(rows.filter({hasText: `${name} task`})).toHaveCount(0);
	await expect(rows.filter({hasText: `${name} a`})).toHaveCount(0);

	// Name ↑ (b, c), again: Name ↓ (c, b)
	const sortButton = win.locator('#' + await component(app, {reference: 'sortButton'}, {rootId: windowId}));

	await sortButton.click();
	await page.locator('.go-menu').getByText('Name', {exact: true}).click();
	await expect(sortButton).toContainText('Name ↑');
	await expect(rows.first()).toContainText(`${name} b`);
	await sortButton.click();
	await page.locator('.go-menu').getByText('Name', {exact: true}).click();
	await expect(sortButton).toContainText('Name ↓');
	await expect(rows.first()).toContainText(`${name} c`);

	// a click picks, a second click drops, the Add button follows
	const addButton = win.locator('#' + await component(app, {reference: 'addButton'}, {rootId: windowId}));

	await rows.first().click();
	await expect(status).toHaveText('1 selected');
	await expect(addButton).toBeEnabled();
	await rows.first().click();
	await expect(status).toHaveText('');
	await rows.first().click();

	await win.locator('input[placeholder="Optional description"]').fill('picked by hand');
	await addButton.click();
	await expect(win).toHaveCount(0);

	await until(async () => {
		const [[, {ids}]] = await jmap(page, [['Link/query', {filter: {entity: 'Note', entityId: noteId}}, 'q']]),
			  [[, {list}]] = await jmap(page, [['Link/get', {ids, properties: ['toEntity', 'toId', 'description']}, 'g']]);

		return list.some(l => l.toEntity === 'Note' && String(l.toId) === String(targetId) && l.description === 'picked by hand')
	}, 'the link to note c with its description');

	const cardId = await component(app, {className: 'GO.links.LinkDetail'}, {rootId: detailId});

	await expect(page.locator('#' + cardId + ' [role=row]').filter({hasText: `${name} c`}).locator('small')).toHaveText('picked by hand')
});

test('link card ⋮ Open: the linked note in a window; home opens it in Notes, ⋮ Delete deletes it and closes the window', async ({neuralLink, page}) => {
	await login(page);

	const {noteId, otherId} = await createLinkedNotes(page),
		  app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + noteId),
		  cardId   = await component(app, {className: 'GO.links.LinkDetail'}, {rootId: detailId}),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: cardId}),
		  card     = page.locator('#' + cardId),
		  openWindow = async () => {
			  await card.locator('.go-row-action').first().click();
			  await page.locator('.go-menu').getByText('Open', {exact: true}).click();

			  const windowId = await component(app, {className: 'GO.links.LinkDetailWindow'}),
					innerId  = await component(app, {reference: 'detail'}, {rootId: windowId});

			  await until(async () => String((await app.getComponent(innerId, ['record'])).record?.id) === String(otherId), 'the linked note in the window');
			  return {windowId, innerId}
		  };

	await until(async () => (await records(app, gridId)).length === 1, 'the link row');

	// home: the note in its module, the window closes
	let {windowId, innerId} = await openWindow();

	expect((await app.getComponent(windowId, ['title'])).title).toBe('Note');
	await page.locator('#' + await component(app, {reference: 'openButton'}, {rootId: innerId})).click();
	await expect(page.locator('#' + windowId)).toHaveCount(0);
	await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(otherId), 'note b in Notes');

	// back to note a: ⋮ Delete in the window asks, deletes the note and closes the window
	await openDetail(app, 'notes/note/' + noteId);
	({windowId, innerId} = await openWindow());
	await page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: innerId})).click();
	await page.locator('.go-menu').getByText('Delete', {exact: true}).click();
	await confirm(app);
	await until(async () => {
		const [[, {notFound}]] = await jmap(page, [['Note/get', {ids: [otherId], properties: ['id']}, 'g']]);

		return notFound.map(String).includes(String(otherId))
	}, 'note b deleted');
	// the window closes once the delete has returned (slow under coverage)
	await expect(page.locator('#' + windowId)).toHaveCount(0, {timeout: 20000})
});
