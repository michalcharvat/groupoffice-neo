import {component, credentials, expect, login, openModule, test, until} from './neuralLink.mjs';

// GO.pdf.PdfViewer and GO.pdf.PdfPageExportDialog on their dev demo (#dev/core/PdfViewer, a 14 page sample PDF),
// coverage card C10: the preview title and a page list, zoom by hand, a page range with thumbnails, an invalid range,
// Save as / Send by email of the host and Download. The fit to the width: e2e/pdfViewerFitWidth.spec.mjs.
test('PdfViewer and PdfPageExportDialog: preview, page list, zoom, a page range to save, mail or download', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'dev/core/PdfViewer'),
		  viewerId = await component(app, {className: 'GO.pdf.PdfViewer', reference: 'viewer'}, {rootId: viewId}),
		  ref      = (reference, rootId = viewerId) => component(app, {reference}, {rootId}),
		  text     = async (id, path = 'text') => (await app.getComponent(id, [path]))[path],
		  pageDivs = id => page.locator(`#${id}__pages .go-pdf-page`);

	await page.getByText('Sample PDF (14 pages)').click();

	// a preview of the first 10 pages, said in the title
	const titleId = await ref('title');
	await until(async () => await text(titleId) === 'PDF - preview of the first 10 pages', 'the preview title');
	await expect(pageDivs(viewerId)).toHaveCount(10);
	await expect(page.getByText('load: 14 pages')).toBeVisible();

	// a page list: only those pages, listed in the title
	await page.locator('#' + await ref('pagesField', viewId) + ' input').fill('3, 12');
	await until(async () => await text(titleId) === 'PDF - pages 3, 12', 'the page list title');
	await expect(pageDivs(viewerId)).toHaveCount(2);

	// zoom by hand: the label follows, at the smallest step Zoom out is disabled
	const zoomOut = await ref('zoomOut'), label = await ref('zoomLabel');
	for (let i = 0; i < 8; i++) {
		(await app.getComponent(zoomOut, ['disabled'])).disabled || await page.locator('#' + zoomOut).click()
	}
	await until(async () => await text(label) === '25 %', 'the smallest zoom');
	expect((await app.getComponent(zoomOut, ['disabled'])).disabled).toBe(true);
	await page.locator('#' + await ref('zoomIn')).click();
	await until(async () => await text(label) === '50 %', 'one step in');

	// Print or export pages: thumbnails of every page
	await page.locator('#' + await ref('exportButton', viewId)).click();
	const dialogId = await component(app, {className: 'GO.pdf.PdfPageExportDialog'}),
		  thumbsId = await ref('thumbs', dialogId),
		  range    = page.locator('#' + await ref('range', dialogId) + ' input'),
		  button   = name => page.locator(`#${dialogId} button`).filter({hasText: name}).first();

	await until(async () => (await app.getComponent(thumbsId, ['pages'])).pages?.length === 14, 'thumbnails of all pages');
	await expect(button('Save as')).toBeVisible();
	await expect(button('Send by email')).toBeVisible();

	// a range: its thumbnails; out of the document: said under the field, nothing happens
	await range.fill('2-4');
	await until(async () => JSON.stringify((await app.getComponent(thumbsId, ['pages'])).pages) === '[2,3,4]', 'the thumbnails of 2-4');
	await range.fill('2-40');
	await button('Save as').click();
	await expect(page.locator(`#${dialogId}`)).toContainText('Invalid page range');
	expect(await app.queryComponent({id: dialogId}, ['id'])).toHaveLength(1);

	// Enter is Save as: the host gets the range, the dialog closes
	await range.fill('1,5-6');
	await range.press('Enter');
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close');
	await expect(page.getByText('saveHandler("1,5-6")')).toBeVisible();

	// Send by email with an empty range: every page
	await page.locator('#' + await ref('exportButton', viewId)).click();
	let otherId = await component(app, {className: 'GO.pdf.PdfPageExportDialog'});
	await page.locator(`#${otherId} button`).filter({hasText: 'Send by email'}).first().click();
	await expect(page.getByText('emailHandler("1-14")')).toBeVisible();

	// Download: the pages' URL as an attachment
	await page.locator('#' + await ref('exportButton', viewId)).click();
	otherId = await component(app, {className: 'GO.pdf.PdfPageExportDialog'});
	const downloading = page.waitForEvent('download');
	await page.locator(`#${otherId} button`).filter({hasText: 'Download'}).first().click();
	expect((await downloading).suggestedFilename()).toMatch(/\.pdf$/);
	await expect(page.getByText('pageExportUrl("1-14", false)')).toBeVisible();

	// Clear: nothing shown, no title
	await page.getByText('Clear', {exact: true}).click();
	await until(async () => await text(titleId) === '', 'no title');
	await expect(pageDivs(viewerId)).toHaveCount(0)
});
