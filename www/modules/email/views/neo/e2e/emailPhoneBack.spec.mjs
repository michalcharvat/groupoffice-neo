import {expect, test} from 'go-neo-e2e';
import {deleteAccount, openInbox} from './emailE2e.mjs';

// A phone goes back from a message to the list (GO.modules.ModulePanel owns phone navigation): the browser's Back
// to the folder's route and the message's back button, which leaves the message's route.

let account = null;

test.afterEach(async ({browser, page}) => {
	await deleteAccount(browser, page, account?.id);
	account = null
});

/**
 * Opens the account's INBOX, taps the message and returns the list, the message pane and the message's route
 */
async function openMessage(fixtures) {
	const {page} = fixtures,
		  {app, viewId, gridId, panelId, prefix} = await openInbox(fixtures, 'phoneback', [{subject: 'back', text: 'phone back'}], a => account = a),
		  grid  = page.locator('#' + gridId),
		  panel = page.locator('#' + panelId);

	// openInbox() clicks the tree, which a phone hides: the phone size after it
	await page.setViewportSize({width: 390, height: 844});
	await app.callMethod(viewId, 'activatePanel', ['center']);
	await expect(grid).toBeVisible();
	// the phone list's tile: the message's route on top of the folder's
	await grid.locator('.go-list-tile', {hasText: `${prefix} back`}).first().click();
	await expect(panel.getByText('phone back')).toBeVisible();
	await expect(grid).toBeHidden();
	await expect(page).toHaveURL(new RegExp(`#email/${account.id}/INBOX/\\d+$`));

	return {grid, panel}
}

test("email on a phone: the browser's Back from a message shows the list, Forward the message", async ({browser, neuralLink, page}) => {
	const {grid, panel} = await openMessage({browser, neuralLink, page});

	await page.goBack();
	await expect(page).toHaveURL(new RegExp(`#email/${account.id}/INBOX$`));
	await expect(grid).toBeVisible();
	await expect(panel).toBeHidden();

	// and Forward shows the message again
	await page.goForward();
	await expect(panel.getByText('phone back')).toBeVisible();
	await expect(grid).toBeHidden()
});

test("email on a phone: the message's one back button shows the list and leaves the message's route", async ({browser, neuralLink, page}) => {
	const {grid, panel} = await openMessage({browser, neuralLink, page}),
		  back = panel.locator('.go-show-center');

	await expect(back).toHaveCount(1);
	await back.click();
	await expect(grid).toBeVisible();
	await expect(panel).toBeHidden();
	// the module root: the message pane has no route of its own to compare
	await expect(page).toHaveURL(/#email$/)
});
