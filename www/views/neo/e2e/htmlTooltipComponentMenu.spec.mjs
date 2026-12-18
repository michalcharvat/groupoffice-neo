import {component, credentials, expect, login, test} from './neuralLink.mjs';

// htmlTooltips() on the Tooltip demo (#dev/tooltip): cells of an html string show data-tooltip as text and
// data-tooltip-html as HTML. GO.menu.ComponentMenu on its demo (#dev/menu/ComponentMenu): the button toggles it, a
// field inside keeps it open, Escape and a click outside close it, a showAt() menu is gone once closed.
// NEO_SCREENSHOTS=<folder> saves both.

/**
 * @summary Logs in as an administrator (the Dev module) and opens a dev demo.
 */
async function openDemo(neuralLink, page, route) {
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute(route, windowId);
	return app
}

test('htmlTooltips: data-tooltip as text, data-tooltip-html as HTML', async ({neuralLink, page}) => {
	await openDemo(neuralLink, page, 'dev/tooltip');

	const tip = page.locator('.go-html-tooltip');

	await page.locator('td[data-tooltip]').hover();
	await expect(tip).toBeVisible();
	await expect(tip).toHaveText('Plain text, <b>not bold</b>');
	await expect(tip.locator('b')).toHaveCount(0);

	await page.locator('td[data-tooltip-html]').hover();
	await expect(tip.locator('b')).toHaveText('Supplier A');

	const box = await tip.boundingBox(),
		  td  = await page.locator('td[data-tooltip-html]').boundingBox();

	// below the cell
	expect(box.y).toBeGreaterThan(td.y + td.height);
	process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/htmlTooltip.png`});

	await page.mouse.move(0, 0);
	await expect(tip).toHaveCount(0)
});

test('ComponentMenu: toggles, keeps focus inside, closes on Escape and outside', async ({neuralLink, page}) => {
	await openDemo(neuralLink, page, 'dev/menu/ComponentMenu');

	const button = page.getByRole('button', {name: 'Menu with a field'}),
		  menu   = page.locator('.go-component-menu');

	await button.click();
	await expect(menu).toBeVisible();

	// a field inside keeps it open
	await menu.locator('input').click();
	await page.keyboard.type('abc');
	await expect(menu).toBeVisible();
	process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/componentMenu.png`});

	// the button closes it again
	await button.click();
	await expect(menu).toHaveCount(0);

	await button.click();
	await expect(menu).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(menu).toHaveCount(0);

	await button.click();
	await expect(menu).toBeVisible();
	await page.getByRole('heading', {name: 'ComponentMenu', level: 2}).click();
	await expect(menu).toHaveCount(0);

	// showAt(): destroyed once closed, a second open makes a new one
	const showAt = page.getByRole('button', {name: 'showAt()'});

	await showAt.click();
	await expect(menu).toHaveCount(1);
	await page.keyboard.press('Escape');
	await expect(menu).toHaveCount(0);
	await showAt.click();
	await expect(menu).toHaveCount(1);

	// a click on its target closes it, the handler opens a new one: never two
	await showAt.click();
	await page.waitForTimeout(500);
	await expect(menu).toHaveCount(1)
});
