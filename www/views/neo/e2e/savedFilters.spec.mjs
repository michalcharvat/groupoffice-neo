import {apiSession, cleanUp, component, confirm, credentials, expect, jmap, login, openModule, records, searchToolbar, stopPush, test, until} from './neuralLink.mjs';

// GO.filter.FilterPanel as a user works it, on the notes module's west panel (card C09, docs/neo-test-coverage.md):
// "Add filter" → Filter opens GO.filter.FilterDialog (name, conditions of GO.filter.FieldSet, a sub group in
// GO.filter.SubConditionsDialog), the saved EntityFilter shows in the list, checking it filters the notes, the row
// menu edits and deletes it; "Add filter" → Input field (GO.filter.VariableFilterDialog) adds a field whose values
// match with OR. A filter the user may only read has Edit and Delete disabled.

const prefix = `e2e savedfilter ${Date.now()}`;

// neotest's language: another browser locale reloads the page after the login (docs/neo-testing.md)
test.use({locale: 'en-GB'});

test.afterEach(async ({page}) => {
	await cleanUp(page, 'EntityFilter', 'name', prefix, {filter: {entity: 'Note'}});
	await cleanUp(page, 'Note', 'name', prefix);
	await cleanUp(page, 'NoteBook', 'name', prefix)
});

/**
 * Logs in, makes a note book with the notes "<prefix> alpha|beta|gamma", opens notes with only that book checked
 * and the prefix searched. Returns the helpers of the tests.
 */
async function notesWithFilterPanel(page, neuralLink) {
	await login(page);

	const [[, {created: books}]] = await jmap(page, [['NoteBook/set', {create: {b: {name: prefix + ' book'}}}, 's']]);

	await jmap(page, [['Note/set', {create: Object.fromEntries(['alpha', 'beta', 'gamma'].map(n => [n,
		{name: `${prefix} ${n}`, noteBookId: books.b.id, content: '<p>n</p>'}]))}, 's']]);

	const app           = await neuralLink.connectToApp('go'),
		  viewId        = await openModule(app, 'notes'),
		  gridId        = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  listId        = await component(app, {reference: 'noteBookList'}, {rootId: viewId}),
		  filterPanelId = await component(app, {reference: 'filterPanel'}, {rootId: viewId}),
		  filterListId  = await component(app, {reference: 'list'}, {rootId: filterPanelId}),
		  names         = async () => {
			  await until(async () => !(await app.getComponent(gridId, ['store.isLoading']))['store.isLoading'], 'the grid to load');
			  return (await records(app, gridId)).map(n => n.name.slice(prefix.length + 1)).sort()
		  },
		  shows         = (want, message) => until(async () => JSON.stringify(await names()) === JSON.stringify([...want].sort()), message),
		  // the user's Note filters named after the prefix; `all`: every one (an input field is named after its filter)
		  savedFilters  = async (all = false) => (await jmap(page, [['EntityFilter/query', {filter: {entity: 'Note'}}, 'q'],
			  ['EntityFilter/get', {'#ids': {resultOf: 'q', name: 'EntityFilter/query', path: '/ids'}}, 'g']]))[1][1].list
			  .filter(f => all || String(f.name).startsWith(prefix)),
		  filterRow     = name => page.locator(`#${filterListId} .neo-list-item`).filter({hasText: name}),
		  // a non-editable ComboBox: a click on its input opens the list, a click on an item picks it
		  pick          = async (comboId, text) => {
			  await page.locator('#' + await app.callMethod(comboId, 'getInputElId')).click();
			  const pickerList = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the combo list');
			  await page.locator(`#${pickerList} .neo-list-item`).filter({hasText: new RegExp('^' + text + '$')}).click();
			  await until(async () => (await app.getComponent(comboId, ['value'])).value, `${text} picked`)
		  },
		  // the row menu item of a saved filter; a click on ⋮ while the list re-renders after a reload opens nothing
		  rowMenu       = async (name, item) => {
			  await expect(async () => {
				  await filterRow(name).locator('.go-row-menu').click();
				  await expect(page.getByRole('menuitem', {name: item})).toBeVisible({timeout: 1000})
			  }).toPass({timeout: 15000});
			  await page.getByRole('menuitem', {name: item}).click()
		  },
		  addMenu       = async item => {
			  await page.locator(`#${filterPanelId} .go-menu-button`).first().click();
			  await page.getByRole('menuitem', {name: new RegExp(item + '$')}).click()
		  };

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator(`#${listId} .neo-list-item`).filter({hasText: prefix + ' book'}).locator('.go-check').click();
	await searchToolbar(page, app, await component(app, {reference: 'newButton'}, {rootId: viewId}), prefix);
	await shows(['alpha', 'beta', 'gamma'], 'the three notes');

	return {app, filterPanelId, filterRow, names, shows, savedFilters, pick, addMenu, rowMenu}
}

test('saved filter: create, check, edit with a sub group, delete', async ({browser, neuralLink, page}) => {
	test.setTimeout(120000);

	const {app, filterRow, shows, savedFilters, pick, addMenu, rowMenu} = await notesWithFilterPanel(page, neuralLink),
		  filterName = `${prefix} f`;

	// no push: the list shows its own saves and deletes without it (FilterPanel.reloadFilters())
	await stopPush(browser, page);

	// Add filter → Filter: a "New filter" dialog, Save enabled once the conditions and the ACL are there
	await addMenu('Filter');

	const dialogId = await component(app, {className: 'GO.filter.FilterDialog'}),
		  dialog   = page.locator('#' + dialogId),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
		  fieldSet = await component(app, {className: 'GO.filter.FieldSet'}, {rootId: dialogId}),
		  rowCombo = async n => component(app, {reference: 'condition-' + n}, {rootId: fieldSet})
			  .then(rowId => app.callMethod(rowId, 'down', [{className: 'Neo.form.field.ComboBox'}]))
			  .then(c => c.id);

	expect((await app.getComponent(dialogId, ['title'])).title).toBe('New filter');
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'Save enabled');

	// a condition (Name contains "alpha") but no name: the required name keeps the dialog open, nothing is saved
	const allBefore = (await savedFilters(true)).map(f => f.id);
	await pick(await rowCombo(1), 'Name');
	const valueInput = page.locator(`#${await component(app, {goPart: 'value'}, {rootId: fieldSet})} input`),
		  nameId     = await component(app, {reference: 'name'}, {rootId: dialogId});
	await valueInput.fill('alpha');
	await page.locator('#' + saveId).click();
	await until(async () => (await app.getComponent(nameId, ['error'])).error, 'the empty name marked');
	expect((await app.queryComponent({id: dialogId}, ['id'])).length, 'still open without a name').toBe(1);
	expect((await savedFilters(true)).map(f => f.id), 'nothing saved without a name').toEqual(allBefore);

	// a name but no value: "Add at least one condition."
	await dialog.locator('input').first().fill(filterName);
	await valueInput.fill('');
	await page.locator('#' + saveId).click();
	await expect(dialog.locator('.go-form-error')).toHaveText('Add at least one condition.');
	expect(await savedFilters(), 'nothing saved without a condition').toEqual([]);

	// Name contains "alpha"
	await valueInput.fill('alpha');
	await page.locator('#' + saveId).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog closes after Save');

	let [saved] = await until(async () => (await savedFilters()).length && savedFilters(), 'the saved EntityFilter');
	expect(saved.type).toBe('fixed');
	expect(saved.filter).toEqual({operator: 'AND', conditions: [{name: ['%alpha%']}]});

	// it shows in the list; checking it filters the notes
	await expect(filterRow(filterName)).toBeVisible();
	await filterRow(filterName).locator('.go-check').click();
	await shows(['alpha'], 'only alpha with the filter checked');

	// row menu → Edit: "Edit filter" with the saved name and condition
	await rowMenu(filterName, /Edit$/);

	const editId   = await component(app, {className: 'GO.filter.FilterDialog'}),
		  edit     = page.locator('#' + editId),
		  editSave = await component(app, {reference: 'saveButton'}, {rootId: editId}),
		  editSet  = await component(app, {className: 'GO.filter.FieldSet'}, {rootId: editId});

	expect((await app.getComponent(editId, ['title'])).title).toBe('Edit filter');
	await until(async () => (await app.getComponent(editSave, ['disabled'])).disabled === false, 'Save enabled');
	await expect(edit.locator('input').first()).toHaveValue(filterName);
	expect(await app.callMethod(editSet, 'getValue')).toEqual(saved.filter);

	// None of: Name alpha, (sub group: Name beta)
	await edit.getByText('None', {exact: true}).click();
	await edit.locator('button', {hasText: 'Add sub group'}).click();

	const subId  = await component(app, {className: 'GO.filter.SubConditionsDialog'}),
		  subSet = await component(app, {className: 'GO.filter.FieldSet'}, {rootId: subId}),
		  subRow = await component(app, {reference: 'condition-1'}, {rootId: subSet}),
		  subCombo = (await app.callMethod(subRow, 'down', [{className: 'Neo.form.field.ComboBox'}])).id;

	await pick(subCombo, 'Name');
	await page.locator(`#${await component(app, {goPart: 'value'}, {rootId: subSet})} input`).fill('beta');
	await page.locator(`#${subId} button`, {hasText: 'Ok'}).click();
	await until(async () => !(await app.queryComponent({id: subId}, ['id'])).length, 'the sub group dialog closes on Ok');

	// the sub group's row says what it holds
	await expect(edit.locator('.go-filter-subgroup')).toHaveText('All: Name: %beta%');

	await page.locator('#' + editSave).click();
	await until(async () => !(await app.queryComponent({id: editId}, ['id'])).length, 'the edit dialog closes');

	[saved] = await until(async () => {
		const [f] = await savedFilters();
		return f?.filter.operator === 'NOT' && [f]
	}, 'the edited filter');
	expect(saved.filter).toEqual({operator: 'NOT', conditions: [{name: ['%alpha%']}, {operator: 'AND', conditions: [{name: ['%beta%']}]}]});

	// the checked filter follows the edit: neither alpha nor beta
	await shows(['gamma'], 'only gamma with the edited filter');

	// row menu → Delete asks, Yes destroys it and the notes are no longer filtered
	await rowMenu(filterName, /Delete$/);

	const confirmId = await component(app, {className: 'GO.view.ConfirmDialog'});
	await expect(page.locator('#' + confirmId)).toContainText(`Are you sure you want to delete '${filterName}'?`);
	await confirm(app, true);

	await until(async () => !(await savedFilters()).length, 'the EntityFilter destroyed');
	await expect(filterRow(filterName)).toHaveCount(0);
	await shows(['alpha', 'beta', 'gamma'], 'no filter after the delete')
});

test('input field: values match with OR, its menu deletes it', async ({browser, neuralLink, page}) => {
	test.setTimeout(120000);

	const {app, filterPanelId, shows, savedFilters, pick, addMenu} = await notesWithFilterPanel(page, neuralLink),
		  before = (await savedFilters(true)).map(f => f.id);
	let fieldId     = null,
		saveClicked = false;

	// no push: the new field and its delete show without it (FilterPanel.reloadFilters())
	await stopPush(browser, page);

	try {
		// Add filter → Input field: the dialog keeps its title and offers the module's filters
		await addMenu('Input field');

		const dialogId = await component(app, {className: 'GO.filter.VariableFilterDialog'}),
			  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
			  comboId  = await component(app, {reference: 'name'}, {rootId: dialogId});

		expect((await app.getComponent(dialogId, ['title'])).title).toBe('Input field');
		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'Save enabled');
		await pick(comboId, 'Name');
		saveClicked = true;
		await page.locator('#' + saveId).click();

		// the card's own database: no other run adds Note filters meanwhile. Kept for the cleanup before anything else
		const created = await until(async () => (await savedFilters(true)).find(f => !before.includes(f.id)), 'the variable EntityFilter');
		fieldId = created.id;
		expect(created).toMatchObject({type: 'variable', name: 'name'});
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog closes after Save');

		// a field labelled after the filter appears in the panel; a reload of the input fields makes new editors, so
		// each step looks it up again
		const editorId = () => component(app, {goFilterId: fieldId}, {rootId: filterPanelId}),
			  input    = async () => page.locator(`#${await editorId()} input`).first();

		expect((await app.getComponent(await editorId(), ['labelText'])).labelText).toBe('Name');

		// each value typed + Enter is a chip; the chips match with OR. A reload of the input fields rebuilds the
		// editors: a value typed into one that goes is typed again into the new one
		const chip    = async value => page.locator(`#${await editorId()} .go-chip-text`).filter({hasText: new RegExp('^' + value + '$')}),
			  addChip = value => until(async () => {
				  if (await (await chip(value)).isVisible()) return true;
				  try {
					  const field = await input();
					  await field.fill(value, {timeout: 2000});
					  await field.press('Enter', {timeout: 2000})
				  } catch {
					  // the editor went meanwhile: type it into the new one
					  return false
				  }
				  return (await chip(value)).isVisible()
			  }, `the chip ${value}`);

		await addChip('alpha');
		await shows(['alpha'], 'alpha typed');
		await addChip('beta');
		await shows(['alpha', 'beta'], 'alpha or beta');
		await expect(await chip('alpha')).toBeVisible();
		await expect(await chip('beta')).toBeVisible();

		// its ⋮ menu → Delete, Yes: the field goes and so does its filter
		const rowId = (await app.callMethod(await editorId(), 'up', [])).id;
		await page.locator(`#${rowId} button`).last().click();
		await page.getByRole('menuitem', {name: /Delete$/}).click();
		await confirm(app, true);

		await until(async () => !(await savedFilters(true)).some(f => f.id === fieldId), 'the variable EntityFilter destroyed');
		fieldId = null;
		await until(async () => !(await app.queryComponent({goFilterId: created.id}, ['id'])).length, 'the field removed');
		await shows(['alpha', 'beta', 'gamma'], 'no input field filter')
	} finally {
		// not named after the prefix: cleanUp() can't find it. Saved but not found in time: the new one of this run
		if (!fieldId && saveClicked) {
			fieldId = (await savedFilters(true)).find(f => !before.includes(f.id) && f.type === 'variable' && f.name === 'name')?.id ?? null
		}

		if (fieldId) {
			const [[, {destroyed}]] = await jmap(page, [['EntityFilter/set', {destroy: [fieldId]}, 'd']]);
			expect(destroyed, 'input field left behind').toEqual([fieldId])
		}
	}
});

test('a filter shared read-only: Edit and Delete are disabled', async ({baseURL, neuralLink, page}) => {
	test.setTimeout(120000);

	const admin = await apiSession(baseURL, credentials('admin_'));
	let filterId = null;

	try {
		const [[, {ids: [userId]}]] = await admin.call([['User/query', {filter: {text: credentials().username}}, 'q']]),
			  [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [userId], properties: ['personalGroup']}, 'g']]),
			  [[, {created}]] = await admin.call([['EntityFilter/set', {create: {f: {entity: 'Note', type: 'fixed', name: `${prefix} shared`,
				  filter: {operator: 'AND', conditions: [{name: ['%beta%']}]}, acl: {[personalGroup.id]: 10}}}}, 's']]);

		filterId = created.f.id;

		const {filterRow, shows} = await notesWithFilterPanel(page, neuralLink),
			  row = filterRow(`${prefix} shared`);

		// reading is enough to use it
		await row.locator('.go-check').click();
		await shows(['beta'], 'the shared filter applies');

		await row.locator('.go-row-menu').click();
		await expect(page.getByRole('menuitem', {name: /Edit$/})).toBeDisabled();
		await expect(page.getByRole('menuitem', {name: /Delete$/})).toBeDisabled();
		await page.keyboard.press('Escape')
	} finally {
		try {
			if (filterId) {
				const [[, {destroyed}]] = await admin.call([['EntityFilter/set', {destroy: [filterId]}, 'd']]);
				expect(destroyed, 'shared filter left behind').toEqual([filterId])
			}
		} finally {
			await admin.dispose()
		}
	}
});
