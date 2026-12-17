import {component, expect, login, openModule, test, until} from 'go-neo-e2e';

// GO.toolbar.SearchButton of the notes list: filter-name suggestions and Escape (ExtJS toolbar/SearchButton.js:
// the ComboBoxMulti of the entity's filters, Escape = back())
const prefix = `e2e searchsuggest ${Date.now()}`;

test('notes search: typing suggests filter names, a pick inserts "name:", Escape closes the list, then the bar', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  newId  = await component(app, {reference: 'newButton'}, {rootId: viewId}),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  {parentId: toolbarId} = await app.getComponent(newId, ['parentId']),
		  buttonId = await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: toolbarId}),
		  overlay  = page.locator(`#${toolbarId} .go-toolbar-overlay`),
		  field    = overlay.locator('input'),
		  menu     = page.locator('.go-autocomplete-menu');

	await page.locator('#' + buttonId).click();
	await expect(field).toBeFocused();

	// "na" suggests the Name filter as "Name" and "Name (-)"
	await field.pressSequentially('na');
	await expect(menu).toBeVisible();
	await expect(menu.locator('.neo-list-item')).toHaveText(['Name', 'Name (-)']);

	// typing goes on in the field while the list shows (page.keyboard: no refocus by Playwright)
	await page.keyboard.type('m');
	await expect(field).toHaveValue('nam');
	await expect(field).toBeFocused();
	await expect(menu.locator('.neo-list-item')).toHaveText(['Name', 'Name (-)']);

	// the first Escape closes only the suggestions, the bar stays
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(overlay).toBeVisible();

	// a pick puts "name: " in place of the word, the field keeps the focus for the value
	await field.fill('');
	await field.pressSequentially('na');
	await menu.getByText('Name', {exact: true}).click();
	await expect(field).toHaveValue('name: ');
	await expect(field).toBeFocused();

	// the inserted filter searches by name: the grid's search filter is a name condition, not the free text
	await field.pressSequentially(`"${prefix} alpha"`);
	await field.press('Enter');
	await until(async () => JSON.stringify((await app.getComponent(gridId, ['store.sourceFilters.search']))['store.sourceFilters.search'])
		.includes(`"name":["${prefix} alpha"]`), 'a name condition in the search filter');

	// Escape without suggestions closes the search bar; the button keeps the searched text
	await page.keyboard.press('Escape');
	await expect(overlay).toBeHidden();
	expect((await app.getComponent(buttonId, ['text'])).text).toBe(`name: "${prefix} alpha"`);
});
