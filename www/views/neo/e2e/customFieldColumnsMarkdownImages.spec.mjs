import {cleanUp, credentials, expect, jmap, login, openDetail, test} from './neuralLink.mjs';

// GOUI DetailFieldset: a field set with "columns" 2 shows its fields in two columns in the detail.
// GOUI Markdown.styleImage(): a Markdown image with w=&h= in its URL gets that aspect ratio before it loads.

const name = `e2e cf columns ${Date.now()}`;

// both tests clean up by the same name prefix
test.describe.configure({mode: 'serial'});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name);
	await cleanUp(page, 'FieldSet', 'name', name, {filter: {entities: ['Note']}})
});

/**
 * Logs in as admin, adds a field set with 2 columns and 3 text fields to notes and a Markdown note with values, and
 * opens it. Returns the detail's locator and release(), which lets the held image file load.
 */
async function openNoteWithColumns(neuralLink, page) {
	await login(page, credentials('admin_'));

	// the image file waits for release(): the test sees the box before the image loads
	let release;
	const held = new Promise(resolve => release = resolve);
	await page.route('**/reminder.png*', async route => (await held, route.continue()));

	const [[, {created: sets}]] = await jmap(page, [['FieldSet/set', {create: {s: {entity: 'Note', name, columns: 2}}}, 's']]),
		  fieldSetId = sets.s.id,
		  db = n => `e2ecol${n}${Date.now() % 100000}`,
		  fields = [1, 2, 3].map(n => ({fieldSetId, type: 'Text', name: `Col field ${n}`, databaseName: db(n)}));

	await jmap(page, [['Field/set', {create: Object.fromEntries(fields.map((f, i) => ['f' + i, f]))}, 'f']]);

	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {a: {
			  name, noteBookId: bookId, type: 'markdown',
			  // a real image (base href views/neo/apps/go/) of another size: the box must follow w=&h=, not the file
			  content: '![pic](../../resources/images/reminder.png?w=640&h=480)',
			  customFields: Object.fromEntries(fields.map(f => [f.databaseName, 'value ' + f.name]))
		  }}}, 's']]),
		  noteId = String(created.a.id);

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'notes/note/' + noteId),
		  detail   = page.locator('#' + detailId);

	return {detail, release}
}

test('custom field set with 2 columns lays the note detail out in columns; Markdown image keeps its aspect ratio', async ({neuralLink, page}) => {
	const {detail, release} = await openNoteWithColumns(neuralLink, page),
		  columns = detail.locator('.go-cf-detail-columns .go-cf-detail-column');

	// 3 fields in 2 columns: the first takes the remainder
	await expect(columns).toHaveCount(2, {timeout: 20000});
	await expect(columns.nth(0).locator('.go-cf-detail-row')).toHaveCount(2);
	await expect(columns.nth(1).locator('.go-cf-detail-row')).toHaveCount(1);
	const [a, b] = await Promise.all([columns.nth(0).boundingBox(), columns.nth(1).boundingBox()]);
	expect(b.x).toBeGreaterThan(a.x + a.width - 1);
	expect(Math.abs(b.y - a.y)).toBeLessThan(2);

	// the reserved box before the file arrives: no jump when it does
	const img = detail.locator('img[src*="w=640"]');
	await expect(img).toHaveCount(1);
	const before = await img.boundingBox();
	expect(before.width).toBeGreaterThan(100);
	expect(Math.abs(before.height / before.width - 480 / 640)).toBeLessThan(0.02);

	release();
	await expect.poll(() => img.evaluate(el => el.complete && el.naturalWidth)).toBeGreaterThan(0);
	expect(await img.boundingBox()).toEqual(before)
});

test.describe('on a phone', () => {
	test.use({viewport: {width: 430, height: 932}, hasTouch: true});

	test('custom field set with 2 columns shows one column', async ({neuralLink, page}) => {
		const columns = (await openNoteWithColumns(neuralLink, page)).detail.locator('.go-cf-detail-columns .go-cf-detail-column');

		await expect(columns).toHaveCount(2, {timeout: 20000});
		const [a, b] = await Promise.all([columns.nth(0).boundingBox(), columns.nth(1).boundingBox()]);
		expect(b.y).toBeGreaterThan(a.y + a.height - 1);
		// the columns stack without the 18rem flex basis as height
		expect(b.y - (a.y + a.height)).toBeLessThan(30);
		const row = await columns.nth(1).locator(".go-cf-detail-row").boundingBox();
		expect(b.height).toBeLessThan(row.height + 2);
		expect(Math.abs(b.x - a.x)).toBeLessThan(2)
	});
});
