import {component, confirm, expect, test, until} from 'go-neo-e2e';
import {deleteAccount, folderLabel, imap, menu, openInbox} from './emailE2e.mjs';

// The account's folder dialogs from the tree menus (FEATURES.md rows 11, 44): Subscribe to folders (FoldersDialog)
// and Share (ImapAclDialog, ImapAclUserDialog) on the Dovecot of emailE2e.mjs, which has IMAP ACL. Each test in an
// account of its own.

let account = null;

test.afterEach(async ({browser, page}) => {
	await deleteAccount(browser, page, account?.id);
	account = null
});

/**
 * Right clicks a label of the e-mail tree and picks a menu item
 */
async function treeMenu(page, app, viewId, text, item) {
	const tree = page.locator('#' + await component(app, {reference: 'tree'}, {rootId: viewId}));

	// a string is a folder of the test account, a RegExp a label (the account's)
	await (text instanceof RegExp ? tree.locator('.go-tree-label', {hasText: text}).first() : folderLabel(tree, account.id, text)).click({button: 'right'});
	await menu(page, item)
}

const closed = (app, className) => until(async () => !(await app.queryComponent({className})).length, className + ' closed');

test('email folders: Subscribe to folders unsubscribes and subscribes a folder, adds one', async ({browser, neuralLink, page}) => {
	const {app, viewId, prefix} = await openInbox({browser, neuralLink, page}, 'subs', [], a => account = a);

	imap(account.email, [{op: 'create', mailbox: 'Projects'}]);

	const subscribed = () => imap(account.email, [{op: 'lsub'}])[0];

	await treeMenu(page, app, viewId, new RegExp(RegExp.escape(prefix)), 'Subscribe to folders');

	const dialogId = await component(app, {className: 'GO.legacy.email.account.FoldersDialog'}),
		  dialog   = page.locator('#' + dialogId),
		  check    = name => dialog.locator('.neo-list-item', {has: page.locator('.go-tree-label', {hasText: new RegExp('^' + name + '$')})}).locator('.go-check');

	await expect(check('Projects')).toHaveAttribute('aria-checked', 'true');
	await check('Projects').click();
	await until(() => !subscribed().includes('Projects'), 'Projects unsubscribed on the server');
	await expect(check('Projects')).toHaveAttribute('aria-checked', 'false');
	await check('Projects').click();
	await until(() => subscribed().includes('Projects'), 'Projects subscribed again');

	// Add: a new folder of the account
	await dialog.locator('.neo-button', {hasText: 'Add'}).first().click();
	const promptId = await component(app, {className: 'GO.legacy.email.PromptDialog'});

	await page.locator(`#${promptId} input`).fill('Added');
	await page.locator('#' + promptId).getByRole('button', {name: 'Ok'}).click();
	await until(() => imap(account.email, [{op: 'list'}])[0].some(name => /(^|[./])Added$/.test(name)), 'the new folder on the server');
	await expect(dialog.locator('.go-tree-label', {hasText: /^Added$/})).toBeVisible();
	await app.callMethod(dialogId, 'close');
	await closed(app, 'GO.legacy.email.account.FoldersDialog')
});

test('email folders: Share gives another IMAP user rights on a folder and takes them away', async ({browser, neuralLink, page}) => {
	const {app, viewId, prefix} = await openInbox({browser, neuralLink, page}, 'share', [], a => account = a),
		  other = `other-${prefix}@m05.test`;

	imap(account.email, [{op: 'create', mailbox: 'Shared'}]);
	await app.callMethod(await component(app, {reference: 'tree'}, {rootId: viewId}), 'reload');
	await treeMenu(page, app, viewId, 'Shared', 'Share');

	const dialogId = await component(app, {className: 'GO.legacy.email.account.ImapAclDialog'}),
		  dialog   = page.locator('#' + dialogId),
		  acl      = () => imap(account.email, [{op: 'getacl', mailbox: 'Shared'}])[0];

	// the owner is listed
	await expect(dialog.getByText(account.email)).toBeVisible();

	await dialog.locator('.neo-button', {hasText: 'Add'}).first().click();
	const userId = await component(app, {className: 'GO.legacy.email.account.ImapAclUserDialog'}),
		  user   = page.locator('#' + userId);

	await user.getByRole('combobox', {name: 'Username'}).fill(other);
	await user.locator(`#${await component(app, {name: 'write'}, {rootId: userId})} .neo-checkbox-label`).click();
	await user.locator('.go-dialog-buttons .neo-button', {hasText: /^(Save|Ok)$/}).first().click();
	await closed(app, 'GO.legacy.email.account.ImapAclUserDialog');

	// listed with Read and Write; on the server the user has read (lrs) and write rights
	const rowLocator = dialog.locator('.neo-grid-row', {hasText: other}).filter({visible: true});

	await expect(rowLocator).toContainText('Read');
	await expect(rowLocator).toContainText('Write');
	// GETACL lists `<identifier> <rights>` pairs, the rights in the server's order
	const rights = () => acl().match(new RegExp(RegExp.escape(other) + ' ([a-z]+)'))?.[1] || '';

	await until(() => [...'lrsw'].every(right => rights().includes(right)), 'the rights on the server');

	// Delete takes them away
	await rowLocator.locator('.go-icon', {hasText: 'delete'}).click();
	await confirm(app);
	await until(() => !acl().includes(other), 'the rights removed on the server');
	await expect(rowLocator).toHaveCount(0);
	await app.callMethod(dialogId, 'close')
});
