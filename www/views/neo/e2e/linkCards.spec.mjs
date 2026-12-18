import {cleanUp, component, confirm, expect, jmap, login, openDetail, records, test, until} from './neuralLink.mjs';

const name = `e2e linkcards ${Date.now()}`;

// left behind by a failed run (their links go with them)
test.afterEach(({page}) => Promise.all([cleanUp(page, 'Note', 'name', name), cleanUp(page, 'Task', 'title', name)]));

/**
 * Notes of the test user: the first is shown, the others are linked to it, and a task linked to it
 */
async function createItems(page, notes) {
	const [, [, {list: [book]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 20}, limit: 1}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  create = Object.fromEntries(Array.from({length: notes}, (_, i) => ['n' + i, {name: `${name} ${i}`, noteBookId: book.id, content: ''}])),
		  [[, {created}]] = await jmap(page, [['Note/set', {create}, 's']]),
		  ids    = Object.keys(create).map(key => created[key].id),
		  [, [, {list: [list]}]] = await jmap(page, [['TaskList/query', {filter: {permissionLevel: 30, role: 'list'}, limit: 1}, 'q'],
			  ['TaskList/get', {'#ids': {resultOf: 'q', name: 'TaskList/query', path: '/ids'}, properties: ['id']}, 'g']]);

	const [[, {created: tasks}]] = await jmap(page, [['Task/set', {create: {t: {title: `${name} task`, tasklistId: list.id}}}, 's']]),
		  links = Object.fromEntries([...ids.slice(1).map((id, i) => ['l' + i, {fromEntity: 'Note', fromId: ids[0], toEntity: 'Note', toId: id}]),
			  ['lt', {fromEntity: 'Note', fromId: ids[0], toEntity: 'Task', toId: tasks.t.id}]]);

	await jmap(page, [['Link/set', {create: links}, 'l']]);

	return {noteId: ids[0], taskId: tasks.t.id}
}

test('link cards: Links and Incomplete tasks are grids: 5 rows, Show more, count, ⋮ unlink asks to unlink, row opens', async ({neuralLink, page}) => {
	await login(page);

	const {noteId, taskId} = await createItems(page, 7),
		  app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + noteId),
		  cardId   = await component(app, {className: 'GO.links.LinkDetail'}, {rootId: detailId}),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: cardId}),
		  card     = page.locator('#' + cardId);

	// 6 linked notes: 5, "Show more..." adds the 6th; the tasks card has the task, not the Links card
	await until(async () => (await records(app, gridId)).length === 5, '5 links');
	await expect(card.locator('h3')).toHaveText('Links (6)');
	await card.getByText('Show more...').click();
	await until(async () => (await records(app, gridId)).length === 6, '6 links');
	await expect(card.locator('h3')).toHaveText('Links (6)');
	expect((await records(app, gridId)).every(r => r.toEntity === 'Note')).toBe(true);

	const taskCardId = await component(app, {className: 'GO.community.tasks.TaskLinkCard'}, {rootId: detailId}),
		  taskGridId = await component(app, {reference: 'grid'}, {rootId: taskCardId});

	await until(async () => (await records(app, taskGridId)).some(r => String(r.id) === String(taskId)), 'the linked task');
	await expect(page.locator('#' + taskCardId + ' [role=row]').filter({hasText: `${name} task`})).toBeVisible();

	// ⋮ → Unlink → yes: the link is gone
	const [first] = await records(app, gridId);

	// the ⋮ column is locked at the row's end (a body of its own): its first button is row 0's
	await card.locator('.go-row-action').first().click();
	await page.locator('.go-menu').getByText('Unlink', {exact: true}).click();

	// GO 26 (LinksDetailPanel) asks to unlink, not to delete the linked item
	const question = await app.getComponent(await component(app, {className: 'GO.view.ConfirmDialog'}), ['title', 'message']);

	expect([question.title, question.message]).toEqual(['Delete', 'Are you sure you want to unlink this item?']);
	await confirm(app);
	await until(async () => !(await records(app, gridId)).some(r => r.id === first.id), 'the unlinked row gone');
	await expect(card.locator('h3')).toHaveText('Links (5)');

	const [[, {notFound}]] = await jmap(page, [['Link/get', {ids: [first.id]}, 'g']]);

	expect(notFound.map(String)).toEqual([String(first.id)]);

	// a row click opens the linked note
	const [next] = await records(app, gridId);

	await card.locator('[role=row][data-row-id="0"]').click();
	await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(next.toId), 'the linked note opened')
});
