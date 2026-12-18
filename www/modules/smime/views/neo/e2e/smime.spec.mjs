import {component, expect, login, openModule, test} from 'go-neo-e2e';

// The S/MIME components in the e-mail client (PORTING.md): the e-mail ⋮ menu opens PublicCertsDialog,
// its import button opens ImportDialog.
test('smime: public certificates from the e-mail menu', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'email'),
		  moreId = await component(app, {reference: 'moreButton'}, {rootId: viewId});

	await page.locator('#' + moreId).click();
	await page.locator('.neo-menu-list:visible').getByText('Public SMIME certificates').click();

	const dialogId = await component(app, {className: 'GO.legacy.smime.PublicCertsDialog'}),
		  tableId  = await component(app, {className: 'GO.list.ActionTable'}, {rootId: dialogId});

	await expect(page.locator('#' + dialogId)).toBeVisible();
	expect(Array.isArray((await app.getComponent(tableId, ['records'])).records)).toBe(true);

	await app.callMethod(dialogId, 'importCertificate');

	const importId = await component(app, {className: 'GO.legacy.smime.ImportDialog'});

	await expect(page.locator('#' + importId)).toBeVisible();
	await page.locator('#' + dialogId).screenshot({path: test.info().outputPath('public-certs.png')});
	await app.callMethod(importId, 'close');
	await app.callMethod(dialogId, 'close')
});
