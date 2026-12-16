import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.pdf.PdfViewer on its dev demo (#dev/core/PdfViewer) at phone width: the PDF opens zoomed so its page fits the
// pages area, the label shows that zoom, it follows the width (rotation) until the user zooms by hand.
test.use({viewport: {width: 390, height: 844}, hasTouch: true});

test('PdfViewer: a PDF fits the width of a phone and follows it until zoomed by hand', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/core/PdfViewer', windowId);

	const viewerId = await component(app, {className: 'GO.pdf.PdfViewer', reference: 'viewer'});

	await page.getByText('Sample PDF (14 pages)').click();

	// the first page's width and the pages area's content width, once drawn
	const sizes = () => page.evaluate(id => {
		const host = document.getElementById(id + '__pages'),
			  div  = host?.querySelector('.go-pdf-page'),
			  css  = host && getComputedStyle(host);

		return div ? {
			page: div.getBoundingClientRect().width,
			area: host.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
		} : null
	}, viewerId);

	const zoom = async () => (await app.getComponent(viewerId, ['zoom'])).zoom;

	await until(async () => !!(await sizes()), 'first page placed');

	const phone = await sizes();
	expect(phone.page).toBeLessThanOrEqual(phone.area);
	expect(await zoom()).toBeLessThan(1);
	await expect(page.locator(`#${viewerId} .go-pdfviewer-zoom`)).toHaveText(Math.round(await zoom() * 100) + ' %');

	// landscape: wider area, a larger fitted zoom, still not wider than the area
	const portraitZoom = await zoom();
	await page.setViewportSize({width: 700, height: 390});
	await until(async () => (await zoom()) > portraitZoom, 'zoom follows the wider view');
	await until(async () => {
		const s = await sizes();
		return s && s.page <= s.area
	}, 'page fits the wider area');

	// zoomed by hand (one step up from between the steps): the zoom stays when the width changes
	const fitted = await zoom();
	await page.locator(`#${viewerId} .go-pdfviewer-tbar .neo-button`).last().click();
	await until(async () => (await zoom()) !== fitted, 'zoomed in');
	const handZoom = await zoom();
	expect([0.25, 0.5, 0.75, 1, 1.25]).toContain(handZoom);
	await page.setViewportSize({width: 390, height: 844});
	await page.waitForTimeout(800);
	expect(await zoom()).toBe(handZoom);
});
