import {component, expect, expectReadableFloatedLabels, login, openModule, test} from './neuralLink.mjs';

// A filled inline-label field floats its label onto the outline at a readable size (GOUI sp(13)); neo's own 70 % of
// the field's font was 9.8px and sat below the line (amd/printers PrinterDialog). Modules check their dialogs with
// expectReadableFloatedLabels().
test('floated labels of a filled dialog are readable and sit on the outline', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  nameId   = await component(app, {name: 'name'}, {rootId: dialogId});

	try {
		await page.locator(`#${nameId} input`).fill('Floated label check');
		await page.locator(`#${nameId} input`).blur();
		await expect(page.locator(`#${nameId}.neo-has-content`)).toBeVisible();
		await expectReadableFloatedLabels(page, dialogId)
	} finally {
		await app.callMethod(dialogId, 'close', [false])
	}
});
