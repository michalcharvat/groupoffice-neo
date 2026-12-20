import {component, credentials, expect, login, openModule, test} from './neuralLink.mjs';

// On a touch screen without hover a tap fires mouseenter and focus, so neo's tooltip (and htmlTooltips()) showed and
// stayed over the phone until the next tap. resources/scss/go/shared/_components.scss hides them there; a desktop
// keeps them on hover. The Tooltip demo (#dev/tooltip) has an icon button with a tooltip and table cells with
// data-tooltip. NEO_SCREENSHOTS=<folder> saves the phone after the taps and the desktop hover.

const tips = '.neo-tooltip, .go-html-tooltip';

/**
 * @summary Logs in as an administrator (the Dev module) and opens the Tooltip demo.
 */
async function openDemo(neuralLink, page) {
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/tooltip', windowId);
	await expect(page.getByRole('button', {name: 'Delete'})).toBeVisible()
}

/**
 * @summary Taps the middle of an element with the touch screen.
 */
async function tap(page, locator) {
	const box = await locator.boundingBox();

	await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
}

test.describe('phone with a touch screen', () => {
	test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});

	test('a tap on a button or a cell with a tooltip shows no tooltip', async ({neuralLink, page}) => {
		await openDemo(neuralLink, page);

		await tap(page, page.getByRole('button', {name: 'Delete'}));
		// longer than showDelay (200 ms): a tooltip would be up by now
		await page.waitForTimeout(600);
		await expect(page.locator(tips).filter({visible: true})).toHaveCount(0);

		const cell = page.locator('td[data-tooltip]');

		// the addon's mousedown also cancels a pending show, so this one holds without the CSS rule too
		await cell.scrollIntoViewIfNeeded();
		await tap(page, cell);
		await page.waitForTimeout(600);
		await expect(page.locator(tips).filter({visible: true})).toHaveCount(0);

		// the accessible name stays
		await expect(page.getByRole('button', {name: 'Delete'})).toHaveCount(1)
	});

	test('a tap on a list toolbar button shows no tooltip', async ({neuralLink, page}) => {
		await login(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'notes'),
			  // the icon button that searches the notes (its icon is the text)
			  search = page.locator('#' + viewId).locator('.neo-toolbar .neo-button', {hasText: /^search$/}).filter({visible: true}).first();

		await expect(search).toBeVisible();
		// the module's toolbar gets its tooltip a moment after it shows; without this wait the tap came too early to
		// show one even without the fix
		await page.waitForTimeout(1500);
		await tap(page, search);
		await page.waitForTimeout(600);
		process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/touchTooltipsPhone.png`});
		await expect(page.locator(tips).filter({visible: true})).toHaveCount(0)
	});
});

test('desktop: hovering shows the tooltips', async ({neuralLink, page}) => {
	await openDemo(neuralLink, page);

	await page.getByRole('button', {name: 'Delete'}).hover();
	await expect(page.locator('.neo-tooltip').filter({visible: true})).toHaveText('Delete');
	process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/touchTooltipsDesktop.png`});

	await page.locator('td[data-tooltip]').hover();
	await expect(page.locator('.go-html-tooltip')).toBeVisible()
});
