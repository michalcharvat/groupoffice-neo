import {expect, login, test} from './neuralLink.mjs';

// Like classic menus: a menu opened with the mouse has no active item (the menu itself holds the focus, ArrowDown
// activates the first item); opened with the keyboard, the first item is active (the avatar menu's first row, the
// user name, is disabled: "first" is the first enabled one) (GO.menu.List#focusOnArrival()).
const menu   = '.neo-menu-list:visible',
	  active = page => page.evaluate(() => {
		  const el = document.activeElement;

		  return {menu: el?.classList.contains('neo-menu-list'), first: el === document.querySelector('.neo-menu-list .neo-list-item:not(.neo-disabled):not(.neo-menu-separator)'),
			  activeItems: document.querySelectorAll('.neo-menu-list .neo-navigator-active-item').length}
	  });

test('a menu opened with the mouse has no active item, one opened with the keyboard has the first', async ({page}) => {
	await login(page);

	const avatar = page.locator('.go-header-avatar');

	await avatar.click();
	await expect(page.locator(menu)).toBeVisible();
	await expect.poll(() => active(page)).toEqual({menu: true, first: false, activeItems: 0});

	// the keyboard still reaches the items
	await page.keyboard.press('ArrowDown');
	await expect.poll(() => active(page)).toEqual({menu: false, first: true, activeItems: 1});

	await page.keyboard.press('Escape');
	await expect(page.locator(menu)).toHaveCount(0);
	// the focus went back to the button
	await expect(avatar).toBeFocused();

	await page.keyboard.press('Enter');
	await expect(page.locator(menu)).toBeVisible();
	await expect.poll(() => active(page)).toEqual({menu: false, first: true, activeItems: 1});
	await page.keyboard.press('Escape')
});
