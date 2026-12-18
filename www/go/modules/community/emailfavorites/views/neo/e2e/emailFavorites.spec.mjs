import {component, confirm, expect, jmap, test, until} from 'go-neo-e2e';
import {appendMessages, deleteAccount, imap, menu, openInbox} from '../../../../../../../modules/email/views/neo/e2e/emailE2e.mjs';

// E-mail favorites (FEATURES.md): a folder's menu adds it to the starred list on top of the e-mail tree, a click on
// a favorite opens its folder, its menu renames and deletes it, the folder's menu removes it again. In an e-mail
// account of its own on the Dovecot of emailE2e.mjs.

let account = null;

/**
 * The favorites of the test account on the server
 */
async function favorites(page) {
	const [, [, {list}]] = await jmap(page, [
		['Favoritefolder/query', {}, 'q'],
		['Favoritefolder/get', {'#ids': {resultOf: 'q', name: 'Favoritefolder/query', path: '/ids'}}, 'g']
	]);

	return list.filter(f => Number(f.account_id) === account.id)
}

test.afterEach(async ({browser, page}) => {
	if (account) {
		const ids = (await favorites(page).catch(() => [])).map(f => String(f.id));

		ids.length && await jmap(page, [['Favoritefolder/set', {destroy: ids}, 'd']]).catch(() => {});
	}

	await deleteAccount(browser, page, account?.id);
	account = null
});

test('emailfavorites: add a folder to the favorites, open, rename and delete it, remove it by the folder menu', async ({browser, neuralLink, page}) => {
	const {app, viewId, prefix} = await openInbox({browser, neuralLink, page}, 'fav', [], a => account = a);

	imap(account.email, [{op: 'create', mailbox: 'Projects'}]);
	appendMessages(account.email, [{subject: `${prefix} in projects`, text: 'p', mailbox: 'Projects'}]);
	await app.callMethod(await component(app, {reference: 'tree'}, {rootId: viewId}), 'reload');

	const tree     = page.locator('#' + await component(app, {reference: 'tree'}, {rootId: viewId})),
		  folder   = tree.locator('.neo-list-item:not(.go-emailfavorites-node) .go-tree-label', {hasText: /^Projects$/}).first(),
		  favorite = tree.locator('.go-emailfavorites-node');

	// the account's folders open: the new folder in the tree
	await expect(folder).toBeVisible({timeout: 20000});
	await folder.click({button: 'right'});
	await menu(page, 'Add to favorites');
	await expect(favorite).toHaveCount(1);
	await expect(favorite).toContainText('Projects');
	await until(async () => (await favorites(page)).map(f => f.mailbox).join() === 'Projects', 'the favorite on the server');

	// a click opens its folder
	await favorite.locator('.go-tree-label').click();
	await until(async () => {
		const {accountId, mailbox} = await app.getComponent(viewId, ['accountId', 'mailbox']);

		return accountId === account.id && mailbox === 'Projects'
	}, 'the favorite folder open');

	// Rename
	await favorite.locator('.go-tree-label').click({button: 'right'});
	await menu(page, 'Rename');
	const promptId = await component(app, {className: 'GO.email.PromptDialog'});

	await page.locator(`#${promptId} input`).fill(`${prefix} starred`);
	await page.locator('#' + promptId).getByRole('button', {name: 'Ok'}).click();
	await expect(favorite).toContainText(`${prefix} starred`);
	await until(async () => (await favorites(page))[0]?.name === `${prefix} starred`, 'renamed on the server');

	// Delete asks first
	await favorite.locator('.go-tree-label').click({button: 'right'});
	await menu(page, 'Delete');
	await confirm(app);
	await expect(favorite).toHaveCount(0);
	await until(async () => !(await favorites(page)).length, 'deleted on the server');

	// again by the folder menu, which then offers "Remove from favorites"
	await folder.click({button: 'right'});
	await menu(page, 'Add to favorites');
	await expect(favorite).toHaveCount(1);
	await folder.click({button: 'right'});
	await menu(page, 'Remove from favorites');
	await expect(favorite).toHaveCount(0);
	await until(async () => !(await favorites(page)).length, 'removed on the server')
});
