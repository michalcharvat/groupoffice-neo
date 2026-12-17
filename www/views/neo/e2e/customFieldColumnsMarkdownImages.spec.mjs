import {cleanUp, credentials, expect, jmap, login, openDetail, test} from './neuralLink.mjs';

// GOUI DetailFieldset: a field set with "columns" 2 shows its fields in two columns in the detail.
// GOUI Markdown.styleImage(): a Markdown image with w=&h= in its URL gets that aspect ratio before it loads.

const name = `e2e cf columns ${Date.now()}`;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name);
	await cleanUp(page, 'FieldSet', 'name', name, {filter: {entities: ['Note']}})
});

test('custom field set with 2 columns lays the note detail out in columns; Markdown image keeps its aspect ratio', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created: sets}]] = await jmap(page, [['FieldSet/set', {create: {s: {entity: 'Note', name, columns: 2}}}, 's']]),
		  fieldSetId = sets.s.id,
		  db = n => `e2ecol${n}${Date.now() % 100000}`,
		  fields = [1, 2, 3].map(n => ({fieldSetId, type: 'Text', name: `Col field ${n}`, databaseName: db(n)}));

	await jmap(page, [['Field/set', {create: Object.fromEntries(fields.map((f, i) => ['f' + i, f]))}, 'f']]);

	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {a: {
			  name, noteBookId: bookId, type: 'markdown',
			  content: '![pic](api/download.php?blob=0000000000000000000000000000000000000000&w=640&h=480)',
			  customFields: Object.fromEntries(fields.map(f => [f.databaseName, 'value ' + f.name]))
		  }}}, 's']]),
		  noteId = String(created.a.id);

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + noteId),
		  detail   = page.locator('#' + detailId),
		  columns  = detail.locator('.go-cf-detail-columns .go-cf-detail-column');

	// 3 fields in 2 columns: the first takes the remainder
	await expect(columns).toHaveCount(2);
	await expect(columns.nth(0).locator('.go-cf-detail-row')).toHaveCount(2);
	await expect(columns.nth(1).locator('.go-cf-detail-row')).toHaveCount(1);
	const [a, b] = await Promise.all([columns.nth(0).boundingBox(), columns.nth(1).boundingBox()]);
	expect(b.x).toBeGreaterThan(a.x + a.width - 1);
	expect(Math.abs(b.y - a.y)).toBeLessThan(2);

	const img = detail.locator('img[src*="w=640"]');
	await expect(img).toHaveCount(1);
	expect(await img.evaluate(el => getComputedStyle(el).aspectRatio)).toBe('640 / 480')
});
