import {component, credentials, expect, login, openModule, test} from './neuralLink.mjs';

// GO.grid.GridPanel keeps its open column menu in `openHeaderMenu`: neo.mjs 14.2 made `headerMenu` a reactive config
// of Neo.grid.Container, and each menu opened through it added another "Columns" button above the grid.

test('opening the column menu adds no neo "Columns" button above the grid (notes)', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {className: 'GO.community.notes.view.NoteGrid'}, {rootId: viewId});

	const menu = page.locator('.neo-menu-list:visible');

	for (let i = 0; i < 3; i++) {
		await app.callMethod(gridId, 'showColumnMenu', [gridId]);
		await expect(menu).toBeVisible();
		// checked while open: closing clears our own member again
		expect((await app.getComponent(gridId, ['headerMenu'])).headerMenu).toBeFalsy();
		// a menu opened from code has no focus for Escape; a click outside closes it (MenuList)
		await page.mouse.click(5, 5);
		await expect(menu).toHaveCount(0)
	}

	expect(await page.locator('.neo-grid-columns-control').count()).toBe(0)
});
