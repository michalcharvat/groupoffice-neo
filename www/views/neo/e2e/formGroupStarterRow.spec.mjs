import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.form.FormGroup on the dev demo (#dev/modulecomponents): the ready empty row (startWithItem), Add focuses the
// new row, the drag handle's "Drag to sort" tooltip.
test('FormGroup: ready row, focus on Add, drag handle tooltip', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/modulecomponents', windowId);

	const demoId   = await component(app, {className: 'GO.dev.demo.ModuleComponents'}),
		  starterId = await component(app, {reference: 'starterRows'}, {rootId: demoId}),
		  value    = () => app.callMethod(starterId, 'getSubmitValue'),
		  rows     = page.locator(`[id="${starterId}"] > .go-arrayfield-item`),
		  focusedIn = selector => page.evaluate(sel => !!document.activeElement?.closest(sel), selector);

	// one ready row that is no value
	await expect(rows).toHaveCount(1);
	expect(await value()).toEqual([]);

	// Add with the ready row waiting focuses it, no second row
	const {'addButton.id': addId} = await app.getComponent(starterId, ['addButton.id']);

	await page.locator('#' + addId).click();
	await until(async () => focusedIn(`[id="${starterId}"] > .go-arrayfield-item`), 'the ready row focused');
	await expect(rows).toHaveCount(1);

	// typing makes it a value and adds the next ready row
	await page.keyboard.type('123');
	await expect(rows).toHaveCount(2);
	await until(async () => JSON.stringify(await value()) === JSON.stringify([{number: '123'}]), 'the edited row is the value');

	// Add of a FormGroup without a ready row adds a row and focuses its field
	const notificationsId = await component(app, {className: 'GO.form.FormGroup', name: 'notifications'}, {rootId: demoId}),
		  {'addButton.id': notifyAddId} = await app.getComponent(notificationsId, ['addButton.id']),
		  notifyRows = page.locator(`[id="${notificationsId}"] > .go-arrayfield-item`),
		  before     = await notifyRows.count();

	await page.locator('#' + notifyAddId).click();
	await expect(notifyRows).toHaveCount(before + 1);
	await until(async () => page.evaluate(sel => document.activeElement?.tagName === 'INPUT'
		&& document.activeElement.closest(sel) === [...document.querySelectorAll(sel)].at(-1),
		`[id="${notificationsId}"] > .go-arrayfield-item`), 'the new row\'s field focused');

	// the drag handle of a sortable FormGroup: "Drag to sort"
	await page.locator('.go-arrayfield-handle').first().hover();
	await expect(page.getByText('Drag to sort')).toBeVisible()
});
