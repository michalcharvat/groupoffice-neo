import fs from 'node:fs';
import {apiCleanUp} from './apiCleanUp.mjs';
import {apiSession, component, confirm, credentials, expect, jmap, login, openDetail, openModule, openSystemSettings, test, until} from './neuralLink.mjs';

// System settings → Custom fields (GO.customfields.SystemSettingsPanel, EntityDialog, FieldSetDialog, FieldDialog,
// SelectOptionsField, OptionDialog, ExportDialog): an administrator builds the custom fields of notes through the UI,
// and the conditions of the fields (relatedFieldCondition) drive the note dialog (FormFieldSet.applyConditions()).

const stamp  = Date.now() % 1000000,
	  prefix = `e2e cf ${stamp}`;

test.use({locale: 'en-GB'});

/**
 * The field sets of notes this spec made, with their fields, by name
 * @param {Object} page
 * @returns {Promise<Object>} name → {set, fields}
 */
async function serverState(page) {
	const [, [, {list: sets}]] = await jmap(page, [['FieldSet/query', {filter: {entities: ['Note']}}, 'q'],
			  ['FieldSet/get', {'#ids': {resultOf: 'q', name: 'FieldSet/query', path: '/ids'}}, 'g']]),
		  mine = sets.filter(s => s.name.startsWith(prefix)),
		  result = {};

	for (const set of mine) {
		const [, [, {list: fields}]] = await jmap(page, [['Field/query', {filter: {fieldSetId: [set.id]}}, 'q'],
			['Field/get', {'#ids': {resultOf: 'q', name: 'Field/query', path: '/ids'}}, 'g']]);

		result[set.name] = {set, fields: fields.sort((a, b) => a.sortOrder - b.sortOrder)}
	}

	return result
}

/**
 * A row of an ActionTable by its text
 * @param {Object} page
 * @param {String} rootId
 * @param {String} text
 */
const row = (page, rootId, text) => page.locator(`#${rootId} .go-actiontable-row`).filter({hasText: text}).first();

/**
 * Clicks the Save button of a GO.form.Dialog and waits until it closed
 * @param {Object} app
 * @param {Object} page
 * @param {String} dialogId
 */
async function saveAndClose(app, page, dialogId) {
	const saveId = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog loaded');
	await page.locator('#' + saveId).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save')
}

test.afterEach(({baseURL}) => apiCleanUp(baseURL, [
	['FieldSet', {entities: ['Note']}, s => s.name.startsWith(prefix)],
	['Note', {text: prefix}, n => n.name.startsWith(prefix)],
	['Contact', {text: prefix}, c => c.name.endsWith(' ' + prefix)]]));

test('an administrator builds, orders, exports, deletes and imports the custom fields of notes', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  settingsId = await openSystemSettings(app, 'customfields'),
		  cardId     = await component(app, {className: 'GO.customfields.SystemSettingsPanel'}, {rootId: settingsId});

	// the entities that support custom fields, with their module; a double click opens one
	await expect(row(page, cardId, 'Note')).toContainText('Notes', {timeout: 20000});
	await row(page, cardId, 'Note').dblclick();

	const entityId = await component(app, {className: 'GO.customfields.EntityDialog'}),
		  entity   = page.locator('#' + entityId);

	await expect(entity).toContainText('Custom fields: Note');

	// Add field set: name, "Show as tab"
	await entity.locator('.go-cf-entity-tbar').getByText('Add field set', {exact: true}).click();

	let dialogId = await component(app, {className: 'GO.customfields.FieldSetDialog'});

	await page.locator(`#${dialogId} input[name="name"]`).fill(prefix + ' set');
	// a tab can't be on another tab: "Show on tab" is off while "Show as tab" is checked
	const parentId = await component(app, {reference: 'parentFieldSet'}, {rootId: dialogId});
	await page.locator('#' + dialogId).getByText('Show as tab', {exact: true}).click();
	await until(async () => (await app.getComponent(parentId, ['disabled'])).disabled === true, '"Show on tab" disabled');
	await saveAndClose(app, page, dialogId);
	await expect(row(page, entityId, prefix + ' set')).toContainText('Tab', {timeout: 20000});
	expect((await serverState(page))[prefix + ' set'].set.isTab).toBe(true);

	// Add field → the types menu → Text: the name fills the database name, required excludes conditionally required
	await row(page, entityId, prefix + ' set').locator('button[data-action="goAction-addField"]').click();
	await page.locator('.neo-menu-list').last().getByText('Text', {exact: true}).click();

	dialogId = await component(app, {className: 'GO.customfields.FieldDialog'});
	let dialog = page.locator('#' + dialogId);

	await expect(dialog).toContainText('Type: Text');
	await dialog.locator('input[name="name"]').pressSequentially('Shoe size');
	await expect(dialog.locator('input[name="databaseName"]')).toHaveValue('Shoe_size');
	// a database name keeps only letters, digits, "_" and "-", no leading digits
	await dialog.locator('input[name="databaseName"]').fill(`9e2e size ${stamp}!`);
	await expect(dialog.locator('input[name="databaseName"]')).toHaveValue(`e2e_size_${stamp}`);

	await dialog.getByText('Required field', {exact: true}).click();
	await dialog.getByText('Conditionally required field', {exact: true}).click();
	await expect(dialog.locator('input[name="required"]')).not.toBeChecked();

	// a condition that does not parse keeps the dialog open
	await dialog.locator('textarea[name="relatedFieldCondition"]').fill('width =');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await expect(dialog).toContainText('The value was not formatted correctly');
	await dialog.locator('textarea[name="relatedFieldCondition"]').fill('width > 10');
	await saveAndClose(app, page, dialogId);

	// Add field → Select with two options made in the option dialog
	await row(page, entityId, prefix + ' set').locator('button[data-action="goAction-addField"]').click();
	await page.locator('.neo-menu-list').last().getByText('Select', {exact: true}).click();

	dialogId = await component(app, {className: 'GO.customfields.FieldDialog'});
	dialog   = page.locator('#' + dialogId);
	await dialog.locator('input[name="name"]').fill('Colour');
	await dialog.locator('input[name="databaseName"]').fill(`e2e_colour_${stamp}`);
	await dialog.getByText('Options', {exact: true}).first().click();

	for (const text of ['Red', 'Blue']) {
		await dialog.getByText('Add option', {exact: true}).click();

		const optionId = await component(app, {className: 'GO.customfields.type.OptionDialog'});

		await page.locator(`#${optionId} input[name="text"]`).fill(text);
		await page.locator(`#${optionId} input[name="text"]`).press('Enter');
		await until(async () => !(await app.queryComponent({id: optionId}, ['id'])).length, 'the option dialog to close');
		await expect(dialog.locator('.go-cf-selectoptions-list')).toContainText(text)
	}

	// a double click edits an option; unchecking one disables it (kept for the saved values)
	await dialog.locator('.go-cf-selectoptions-list').getByText('Red', {exact: true}).dblclick();
	const editOptionId = await component(app, {className: 'GO.customfields.type.OptionDialog'});
	await expect(page.locator(`#${editOptionId} input[name="text"]`)).toHaveValue('Red');
	await page.locator(`#${editOptionId} input[name="text"]`).fill('Dark red');
	await page.locator(`#${editOptionId} input[name="text"]`).press('Enter');
	await expect(dialog.locator('.go-cf-selectoptions-list')).toContainText('Dark red');
	await dialog.locator('.go-cf-selectoptions-list [role=treeitem], .go-cf-selectoptions-list li').filter({hasText: 'Blue'})
		.locator('.go-check').first().click();
	await saveAndClose(app, page, dialogId);

	let state = await serverState(page);
	const set = state[prefix + ' set'];

	expect(set.fields.map(f => f.name)).toEqual(['Shoe size', 'Colour']);
	expect(set.fields[0]).toMatchObject({databaseName: `e2e_size_${stamp}`, type: 'Text', required: false,
		conditionallyRequired: true, relatedFieldCondition: 'width > 10'});
	expect(set.fields[1].dataType.options.map(o => [o.text, o.enabled])).toEqual([['Dark red', true], ['Blue', false]]);

	// Move up: Colour before Shoe size
	await expect(row(page, entityId, 'Colour')).toBeVisible();
	await row(page, entityId, 'Colour').locator('button[data-action="goAction-up"]').click();
	await until(async () => (await serverState(page))[prefix + ' set'].fields[0].name === 'Colour', 'Colour first on the server');

	// a double click edits a field: the hint is saved
	await row(page, entityId, 'Shoe size').dblclick();
	dialogId = await component(app, {className: 'GO.customfields.FieldDialog'});
	await expect(page.locator(`#${dialogId} input[name="name"]`)).toHaveValue('Shoe size');
	await page.locator(`#${dialogId} input[name="hint"]`).fill('EU sizes');
	await saveAndClose(app, page, dialogId);
	state = await serverState(page);
	expect(state[prefix + ' set'].fields.find(f => f.name === 'Shoe size').hint).toBe('EU sizes');

	// Export: only this set checked → a JSON download
	await entity.locator('.go-cf-entity-tbar button').filter({hasText: /^cloud_download$/}).click();

	const exportId = await component(app, {className: 'GO.customfields.ExportDialog'}),
		  exportRows = page.locator(`#${exportId} .go-actiontable-row`);

	await expect(exportRows.filter({hasText: prefix + ' set'})).toHaveCount(1);
	for (const other of await exportRows.filter({hasNotText: prefix}).all()) {
		const box = other.locator('.go-check-column');
		(await box.getAttribute('aria-checked')) === 'true' && await other.locator('[role=gridcell]:has(.go-check-column)').dispatchEvent('click');
		await expect(box).toHaveAttribute('aria-checked', 'false')
	}

	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.locator(`#${exportId}`).getByText('Export', {exact: true}).last().click()
	]);
	const file = test.info().outputPath('note-fields.json');

	await download.saveAs(file);
	const json = JSON.parse(fs.readFileSync(file, 'utf8'));
	// only the checked set
	expect(json.fieldSets.map(set => set.name)).toEqual([prefix + ' set']);

	// Delete the set after the confirmation: gone on the server
	await row(page, entityId, prefix + ' set').locator('button[data-action="goAction-delete"]').click();
	await confirm(app, true);
	await until(async () => !(await serverState(page))[prefix + ' set'], 'the field set deleted');
	// the grid keeps its spare row elements, hidden
	await expect(row(page, entityId, prefix + ' set')).toBeHidden();

	// Import brings it back with its fields
	const importId = await component(app, {reference: 'importButton'}, {rootId: entityId});

	await page.locator(`#${importId} input[type="file"]`).setInputFiles(file);
	await until(async () => (await serverState(page))[prefix + ' set']?.fields.length === 2, 'the imported set and its fields');
	await expect(row(page, entityId, 'Shoe size')).toBeVisible();

	await app.callMethod(entityId, 'close');
	await app.callMethod(settingsId, 'close', [false])
});

test('conditions of custom fields hide a field and make another one required in the note dialog', async ({baseURL, neuralLink, page}) => {
	const admin = await apiSession(baseURL, credentials('admin_')),
		  db    = {check: 'e2ecc' + stamp, hide: 'e2ech' + stamp, need: 'e2ecn' + stamp};

	try {
		const [[, {created: {s}}]] = await admin.call([['FieldSet/set', {create: {s: {entity: 'Note', name: prefix + ' conditions'}}}, 's']]);

		const [[, {created}]] = await admin.call([['Field/set', {create: {
			c: {fieldSetId: s.id, name: 'Urgent', databaseName: db.check, type: 'Checkbox', sortOrder: 0},
			h: {fieldSetId: s.id, name: 'Calm note', databaseName: db.hide, type: 'Text', sortOrder: 1,
				conditionallyHidden: true, relatedFieldCondition: `${db.check} = 1`},
			n: {fieldSetId: s.id, name: 'Reason', databaseName: db.need, type: 'Text', sortOrder: 2,
				conditionallyRequired: true, relatedFieldCondition: `customFields.${db.check} = 1`}
		}}, 'f']]);
		expect(Object.keys(created || {}).sort()).toEqual(['c', 'h', 'n']);
	} finally {
		await admin.dispose()
	}

	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]);

	await app.callMethod(await component(app, {reference: 'noteBookList'}, {rootId: viewId}), 'setCheckedIds', [[String(bookId)]]);
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  dialog   = page.locator('#' + dialogId),
		  hide     = dialog.locator(`input[name="customFields.${db.hide}"]`),
		  need     = dialog.locator(`input[name="customFields.${db.need}"]`);

	await expect(hide).toBeVisible({timeout: 20000});
	await expect(need).not.toHaveAttribute('required', /.*/);

	// Urgent checked: "Calm note" hidden, "Reason" required, the note is not saved without it
	await dialog.getByText('Urgent', {exact: true}).last().click();
	await expect(hide).toBeHidden();
	await expect(need).toHaveAttribute('required', /.*/);

	await page.locator(`#${dialogId} input[name="name"]`).fill(prefix + ' note');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await page.waitForTimeout(1000);
	expect((await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog stays open').toBe(1);

	await need.fill('Deadline');
	await saveAndClose(app, page, dialogId);

	const [, [, {list: [note]}]] = await jmap(page, [['Note/query', {filter: {text: prefix + ' note'}}, 'q'],
		['Note/get', {'#ids': {resultOf: 'q', name: 'Note/query', path: '/ids'}, properties: ['id', 'customFields']}, 'g']]);

	expect(note.customFields).toMatchObject({[db.check]: true, [db.need]: 'Deadline'});
	expect(note.customFields[db.hide] || null, 'the hidden field stays empty').toBeNull();

	// the set's card in the detail: its edit tool opens a dialog with only that set, under the same conditions
	await openDetail(app, 'notes/note/' + note.id);
	const setCard = await until(async () => {
			  const cards = await app.queryComponent({className: 'GO.customfields.DetailPanel'}, ['id', 'title', 'mounted']);
			  return cards.find(c => c.properties.mounted && c.properties.title === prefix + ' conditions')?.id
		  }, 'the card of the set');

	await expect(page.locator('#' + setCard)).toContainText('Deadline');
	await page.locator('#' + await component(app, {reference: 'editTool'}, {rootId: setCard})).click();

	const editId = await component(app, {className: 'GO.customfields.EditFieldSetDialog'}),
		  edit   = page.locator('#' + editId);

	await expect(edit.locator(`input[name="customFields.${db.need}"]`)).toHaveValue('Deadline');
	await expect(edit.locator(`input[name="customFields.${db.hide}"]`)).toBeHidden();
	await expect(edit.locator('input[name="name"]')).toHaveCount(0);
	await edit.locator(`input[name="customFields.${db.need}"]`).fill('Moved deadline');
	await saveAndClose(app, page, editId);

	await until(async () => {
		const [[, {list: [n]}]] = await jmap(page, [['Note/get', {ids: [note.id], properties: ['customFields', 'name']}, 'g']]);
		return n.customFields[db.need] === 'Moved deadline' && n.name === prefix + ' note'
	}, 'the set saved, the rest of the note kept');
	await expect(page.locator('#' + setCard)).toContainText('Moved deadline');
});

test('a contact field with "Show information panel" lists the notes that point at a contact on the contact', async ({baseURL, neuralLink, page}) => {
	const admin = await apiSession(baseURL, credentials('admin_')),
		  db    = 'e2ecr' + stamp;

	try {
		const [[, {created: {s}}]] = await admin.call([['FieldSet/set', {create: {s: {entity: 'Note', name: prefix + ' relation'}}}, 's']]),
			  [[, {created: fields}]] = await admin.call([['Field/set', {create: {r: {fieldSetId: s.id, name: 'Mentor', databaseName: db, type: 'Contact',
				  options: {showInformationPanel: true, informationPanelTitle: 'Mentored notes', expandByDefault: false}}}}, 'f']]);

		expect(fields?.r?.id, 'the field created').toBeTruthy()
	} finally {
		await admin.dispose()
	}

	await login(page, credentials('admin_'));
	test.skip(!('go:community:addressbook' in ((await (await page.request.get('/api/jmap.php')).json()).capabilities || {})), 'needs the address book');

	const [[, {ids: [bookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {ids: [noteBookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created: contacts}]] = await jmap(page, [['Contact/set', {create: {
			  m: {addressBookId: bookId, firstName: 'Mentor', lastName: prefix, isOrganization: false},
			  o: {addressBookId: bookId, firstName: 'Other', lastName: prefix, isOrganization: false}}}, 'c']]),
		  [[, {created: notes}]] = await jmap(page, [['Note/set', {create: {
			  n: {name: prefix + ' mentored', noteBookId, content: '<p>x</p>', customFields: {[db]: contacts.m.id}}}}, 'n']]);

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'addressbook/contact/' + contacts.m.id),
		  cardId   = await component(app, {className: 'GO.customfields.CustomFieldRelationGrid'}, {rootId: detailId}),
		  card     = page.locator('#' + cardId);

	// shown with the field's panel title, collapsed (no expandByDefault); expanded it links the note
	await expect(card).toBeVisible({timeout: 20000});
	await expect(card).toContainText('Mentored notes');
	await until(async () => (await app.getComponent(cardId, ['collapsed'])).collapsed === true, 'the card collapsed');
	await card.getByRole('button', {name: 'expand_more'}).first().click();
	const link = card.locator(`a.go-route-link[data-route*="${notes.n.id}"]`);
	await expect(link).toHaveText(prefix + ' mentored');

	// the link opens the note
	await link.click();
	await until(async () => page.url().includes('notes/note/' + notes.n.id), 'the route of the note');

	// a contact no note points at: no card
	await openDetail(app, 'addressbook/contact/' + contacts.o.id);
	await until(async () => (await app.queryComponent({className: 'GO.customfields.CustomFieldRelationGrid'}, ['hidden', 'mounted']))
		.every(c => c.properties.hidden || !c.properties.mounted), 'no relation card for the other contact')
});

test('every type of the Add field menu opens its dialog with the settings of that type', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));
	await jmap(page, [['FieldSet/set', {create: {s: {entity: 'Note', name: prefix + ' types'}}}, 's']]);

	// type label → a setting only that type has (input / textarea name, or a text)
	const TYPES = {
		'Text'         : 'input[name="options.maxLength"]',
		'Encrypted text': 'input[name="options.maxLength"]',
		'Text area'    : 'input[name="databaseName"]',
		'HTML'         : 'input[name="databaseName"]',
		'Data'         : 'input[name="databaseName"]',
		'Number'       : 'input[name="options.numberDecimals"]',
		'Checkbox'     : 'text=Default',
		'Date'         : 'input[name="default"]',
		'Date and time': 'input[name="default"]',
		'Yes or no'    : 'input[name="default"]',
		'Select'       : 'text=Options',
		'Multi Select' : '.go-cf-selectoptions-list',
		'Notes'        : 'textarea[name="options.formNotes"]',
		'Function'     : 'textarea[name="options.function"]',
		'Template'     : 'textarea[name="options.template"]',
		'Attachments'  : 'input[name="options.accept"]',
		'User'         : 'input[name="databaseName"]',
		'Group'        : 'input[name="databaseName"]'
	};

	const app        = await neuralLink.connectToApp('go'),
		  settingsId = await openSystemSettings(app, 'customfields'),
		  cardId     = await component(app, {className: 'GO.customfields.SystemSettingsPanel'}, {rootId: settingsId});

	await expect(row(page, cardId, 'Note')).toBeVisible({timeout: 20000});
	await row(page, cardId, 'Note').locator('button[data-action="goAction-edit"]').click();
	const entityId = await component(app, {className: 'GO.customfields.EntityDialog'}),
		  menu     = page.locator('.neo-menu-list:visible').last();

	await row(page, entityId, prefix + ' types').locator('button[data-action="goAction-addField"]').click();
	await expect(menu.locator('.neo-list-item').first()).toBeVisible();
	const offered = (await menu.locator('.neo-list-item').allInnerTexts()).map(text => text.replace(/^[a-z_0-9]+\n?/, '').trim());
	await page.keyboard.press('Escape');

	expect(offered).toEqual(expect.arrayContaining(Object.keys(TYPES)));

	for (const [label, setting] of Object.entries(TYPES)) {
		await row(page, entityId, prefix + ' types').locator('button[data-action="goAction-addField"]').click();
		await menu.getByText(label, {exact: true}).click();

		const dialogId = await component(app, {className: 'GO.customfields.FieldDialog'}),
			  dialog   = page.locator('#' + dialogId);

		await expect(dialog, label).toContainText('Type: ' + label);
		await expect(dialog.locator(setting).first(), label + ': ' + setting).toBeAttached();
		// Notes, Function and Template have no prefix / suffix; Notes not even a database name
		await expect(dialog.locator('input[name="prefix"]'), label + ' prefix').toHaveCount(['Notes', 'Function', 'Template'].includes(label) ? 0 : 1);
		await expect(dialog.locator('input[name="databaseName"]'), label + ' database name').toHaveCount(label === 'Notes' ? 0 : 1);

		await app.callMethod(dialogId, 'close');
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, label + ' dialog closed')
	}

	await app.callMethod(entityId, 'close');
	await app.callMethod(settingsId, 'close', [false])
});
