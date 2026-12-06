import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// The core components of the module style audits, batch 2, on their dev demo (#dev/modulecomponents):
// toggle button, Add button of a FormGroup, the action column and the row click of a grid.
// NEO_SCREENSHOTS=<folder> also saves the page in the light and the dark theme.
test('module components (batch 2) work on their demo page', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/modulecomponents', windowId);

	const demoId = await component(app, {className: 'GO.dev.demo.ModuleComponents'}),
		  find   = selector => component(app, selector, {rootId: demoId}),
		  log    = async () => (await app.getComponent(await find({reference: 'output'}), ['html'])).html;

	// enableToggle: starts pressed (config), a click unpresses it and runs the handler
	const [mapButton] = (await app.queryComponent({className: 'GO.button.Button', text: 'Map'}, ['pressed', 'mounted']))
		.filter(b => b.properties.mounted);

	expect(mapButton.properties.pressed).toBe(true);
	await page.locator('#' + mapButton.id).click();
	await until(async () => (await app.getComponent(mapButton.id, ['pressed'])).pressed === false, 'Map unpressed');
	await until(async () => (await log()).includes('map toggled'), 'toggle handler ran');

	// FormGroup addButtonText: the button adds a row before itself
	const formGroupId = await find({className: 'GO.form.FormGroup'}),
		  rowsBefore  = (await app.callMethod(formGroupId, 'getSubmitValue')).length,
		  {'addButton.id': addId} = await app.getComponent(formGroupId, ['addButton.id']);

	expect(rowsBefore).toBe(2);
	await page.locator('#' + addId).click();
	await until(async () => (await app.callMethod(formGroupId, 'getSubmitValue')).length === 3, 'a third row');

	// the action column runs its handler and does not navigate; a row click navigates
	const gridId = await find({reference: 'grid'});

	await page.locator(`#${gridId} .go-row-action`).first().click();
	await until(async () => (await log()).includes('pair Paid invoice'), 'action handler ran');
	expect(await log()).not.toContain('navigate Paid invoice');

	await page.locator(`#${gridId} .neo-grid-row`, {hasText: 'Due soon'}).first().click({position: {x: 60, y: 10}});
	await until(async () => (await log()).includes('navigate Due soon'), 'row click navigates');

	// a disabled row takes no click
	await page.locator(`#${gridId} .neo-grid-row.go-row-disabled`).first().click({force: true, position: {x: 60, y: 10}});
	await new Promise(resolve => setTimeout(resolve, 300));
	expect(await log()).not.toContain('navigate Locked');

	if (process.env.NEO_SCREENSHOTS) {
		const demo = page.locator('#' + demoId);

		// tall enough for the whole page without scrolling
		await page.setViewportSize({width: 1280, height: 2600});
		await new Promise(resolve => setTimeout(resolve, 500));

		await demo.screenshot({path: `${process.env.NEO_SCREENSHOTS}/module-components-light.png`});
		await page.evaluate(() => document.body.classList.add('dark'));
		await demo.screenshot({path: `${process.env.NEO_SCREENSHOTS}/module-components-dark.png`});
		await page.evaluate(() => document.body.classList.remove('dark'))
	}
});
