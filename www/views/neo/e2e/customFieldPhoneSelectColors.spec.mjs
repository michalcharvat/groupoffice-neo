import {apiSession, cleanUp, component, credentials, expect, jmap, login, openDetail, test, until} from './neuralLink.mjs';

// GO.customfields.FormFieldSet: a set with two columns stacks them into one on a phone (ExtJS FormFieldSet.js:9-11),
// and a Select value shows its option's colours in the detail view (ExtJS customfields/type/Select.js:28-51).

const name = `e2e cf phone ${Date.now()}`;

// neotest's language: another browser locale reloads the page after the login (docs/neo-testing.md)
test.use({locale: 'en-GB'});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name)
});

/**
 * Makes a two-column Note field set with three text fields and a Select of a coloured option, a note with that
 * option, logs in and opens the note's edit dialog. Returns the ids and a cleanup of the field set.
 */
async function setUp(baseURL, page, neuralLink) {
	const admin = await apiSession(baseURL, credentials('admin_')),
		  stamp = Date.now() % 100000,
		  db    = {a: 'e2epa' + stamp, b: 'e2epb' + stamp, c: 'e2epc' + stamp, s: 'e2eps' + stamp},
		  [[, {created: {s: set}}]] = await admin.call([['FieldSet/set', {create: {s: {entity: 'Note', name, columns: 2}}}, 's']]);

	// destroying the set takes its fields with it
	const dispose = async () => {
		try {
			const [[, {notDestroyed}]] = await admin.call([['FieldSet/set', {destroy: [set.id]}, 's']]);
			expect(notDestroyed, 'FieldSet left behind').toBeFalsy()
		} finally {
			await admin.dispose()
		}
	};

	try {
		const [[, {created: fields}]] = await admin.call([['Field/set', {create: {
			a: {fieldSetId: set.id, name: 'E2E left', databaseName: db.a, type: 'Text', sortOrder: 1},
			b: {fieldSetId: set.id, name: 'E2E left 2', databaseName: db.b, type: 'Text', sortOrder: 2},
			c: {fieldSetId: set.id, name: 'E2E right', databaseName: db.c, type: 'Text', sortOrder: 3},
			s: {fieldSetId: set.id, name: 'E2E state', databaseName: db.s, type: 'Select', sortOrder: 4, dataType: {options: [
				{text: 'Urgent', foregroundColor: 'FFFFFF', backgroundColor: 'C62828', renderMode: 'cell'}
			]}}
		}}, 'f']]);

		expect(Object.keys(fields || {}).sort(), 'fields created').toEqual(['a', 'b', 'c', 's']);

		const [[, {list: [field]}]] = await admin.call([['Field/get', {ids: [fields.s.id], properties: ['type', 'dataType']}, 'g']]),
			  optionId = field.dataType.options[0].id;

		await login(page);

		const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
			  [[, {created}]] = await jmap(page, [['Note/set', {create: {n: {name, noteBookId: bookId, content: '<p>n</p>',
				  customFields: {[db.s]: optionId}}}}, 's']]),
			  app      = await neuralLink.connectToApp('go'),
			  detailId = await openDetail(app, 'notes/note/' + created.n.id);

		// the detail view: the option on its background colour
		const chip = page.locator('#' + detailId + ' .go-cf-status');
		await expect(chip).toHaveText(/Urgent/i, {timeout: 20000});
		await expect(chip).toHaveCSS('background-color', 'rgb(198, 40, 40)');
		await expect(chip).toHaveCSS('color', 'rgb(255, 255, 255)');
		// the go-cf-status rule itself (the colours above are inline)
		await expect(chip).toHaveCSS('display', 'inline-block');

		await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();

		const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
			  left     = page.locator(`#${dialogId} input[name="customFields.${db.a}"]`),
			  right    = page.locator(`#${dialogId} input[name="customFields.${db.c}"]`);

		await expect(right).toHaveCount(1, {timeout: 20000});

		return {left, right, dispose}
	} catch (e) {
		await dispose();
		throw e
	}
}

const boxes = async (left, right) => [await left.boundingBox(), await right.boundingBox()];

test.describe('on a phone', () => {
	test.use({viewport: {width: 390, height: 844}, hasTouch: true});

	test('GO.customfields.FormFieldSet stacks a two-column set into one column; a Select shows its option colours', async ({baseURL, neuralLink, page}) => {
		const {left, right, dispose} = await setUp(baseURL, page, neuralLink);

		try {
			await until(async () => {
				const [a, b] = await boxes(left, right);
				return a && b && Math.abs(a.x - b.x) < 2 && b.y > a.y
			}, 'the right column below the left one');

			const [a, b] = await boxes(left, right);
			expect(Math.abs(a.width - b.width), 'both fields as wide').toBeLessThan(2);
			expect(a.width, 'a field nearly as wide as the phone').toBeGreaterThan(250)
		} finally {
			await dispose()
		}
	});
});

test('GO.customfields.FormFieldSet keeps two columns side by side on a wide window; a Select shows its option colours', async ({baseURL, neuralLink, page}) => {
	const {left, right, dispose} = await setUp(baseURL, page, neuralLink);

	try {
		await until(async () => {
			const [a, b] = await boxes(left, right);
			return a && b && b.x > a.x + a.width - 2 && Math.abs(a.y - b.y) < 2
		}, 'the columns side by side')
	} finally {
		await dispose()
	}
});
