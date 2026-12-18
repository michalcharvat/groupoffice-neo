import {cleanUp, component, expect, jmap, login, openModule, test, until} from 'go-neo-e2e';

// GO.form.Chips multiSelect (GOUI AutocompleteChips with rowSelectionConfig {multiSelect: true}), on the categories
// of the New task dialog: the ▾ menu lists check boxes and stays open while the user ticks; on close the ticked
// categories become chips, and unticking one in a later menu removes it.
const name = `e2e cat ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'TaskCategory', 'name', name));

test('task categories: tick several in the open menu, untick removes', async ({neuralLink, page}) => {
	await login(page);

	const [[, {created}]] = await jmap(page, [['TaskCategory/set', {create: {a: {name: name + ' A'}, b: {name: name + ' B'}}}, 's']]),
		  idA = String(created.a.id),
		  idB = String(created.b.id);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'tasks');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
		  chipsId  = await component(app, {className: 'GO.community.tasks.form.TaskCategoryChips'}, {rootId: dialogId}),
		  value    = async () => ((await app.getComponent(chipsId, ['value'])).value || []).map(String),
		  field    = page.locator('#' + chipsId),
		  menuItem = text => page.locator('.go-menu .neo-list-item', {hasText: text}).first();

	// only this test's categories in the menu
	await field.locator('input').first().fill(name);
	await field.locator('.go-chips-trigger').click();

	await menuItem(name + ' A').click();
	await menuItem(name + ' B').click();
	await expect(menuItem(name + ' A'), 'the menu stays open').toBeVisible();
	await expect(menuItem(name + ' A').locator('.go-icon'), 'A is ticked').toHaveText('check_box');
	expect(await value(), 'nothing applied while the menu is open').toEqual([]);

	await page.keyboard.press('Escape');
	await until(async () => (await value()).join() === [idA, idB].join(), 'both ticked categories as chips');
	await expect(field.locator('.go-chip', {hasText: name + ' B'})).toBeVisible();

	// the chosen ones are listed ticked; unticking A removes its chip
	await field.locator('input').first().fill(name);
	await field.locator('.go-chips-trigger').click();
	await expect(menuItem(name + ' B').locator('.go-icon')).toHaveText('check_box');
	await menuItem(name + ' A').click();
	await page.keyboard.press('Escape');
	await until(async () => (await value()).join() === idB, 'A unticked, B kept');

	await app.callMethod(dialogId, 'close')
});
