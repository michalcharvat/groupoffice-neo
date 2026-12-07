import {component, expect, login, openModule, test, until} from './neuralLink.mjs';

// GO.Window ownerComponent: the module owns its dialogs (trackDialog()); closing it closes them and their mask
test('GO.Window: closing a module closes the dialog it owns', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();
	await until(async () => await page.locator('.neo-dialog').count() > 0, 'the note dialog');

	const [main] = await app.queryComponent({className: 'GO.view.MainView'}, ['id']);

	await app.callMethod(main.id, 'closeModule', ['notes']);

	await until(async () => await page.locator('.neo-dialog').count() === 0, 'the dialog to close with the module');
	await until(async () => !await page.locator('.neo-dialog-modal-mask').isVisible().catch(() => false), 'the mask to go');
});
