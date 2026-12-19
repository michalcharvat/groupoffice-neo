import {clickRow, component, confirm, expect, records, searchToolbar, test, until} from 'go-neo-e2e';
import {appendMessages, closeComposer, composerLoaded, deleteAccount, folderLabel, imap, menu, openInbox as open, pickFolder, row, serverMessages, subjects} from './emailE2e.mjs';

// The message list's actions on more than one message, the rest of the row menu, search and the folder menus of
// the tree (FEATURES.md rows 7, 8, 9, 11). Each test in an account of its own on a fresh Dovecot login.

let account = null;

test.afterEach(async ({browser, page}) => {
	await deleteAccount(browser, page, account?.id);
	account = null
});

const openInbox = (fixtures, name, messages) => open(fixtures, name, messages, a => account = a);

/**
 * The flags on the server of the INBOX message with this subject; null when it is not there (or the IMAP read failed:
 * an `until()` tries again)
 */
function flags(subject) {
	return serverMessages(account.email).find(m => m.subject === subject)?.flags ?? null
}

/**
 * Selects the messages with these subjects like a user: a click, then Ctrl / Cmd clicks
 */
async function select(page, app, gridId, subjectList) {
	for (const [i, subject] of subjectList.entries()) {
		await page.locator(`#${gridId} .neo-grid-row`, {hasText: subject}).click(i ? {modifiers: ['ControlOrMeta']} : {})
	}

	await until(async () => (await app.getComponent(gridId, ['view.selectionModel.selectedRows']))['view.selectionModel.selectedRows']?.length === subjectList.length,
		`${subjectList.length} messages selected`)
}

test('email: the multi select toolbar marks read / unread, flags, moves and deletes, on the server too', async ({browser, neuralLink, page}) => {
	const {app, viewId, gridId, prefix} = await openInbox({browser, neuralLink, page}, 'multi', [
		{subject: 'a', text: 'A'}, {subject: 'b', text: 'B'}, {subject: 'c', text: 'C'}, {subject: 'd', text: 'D'}
	]);

	imap(account.email, [{op: 'create', mailbox: 'Archive'}]);

	const button   = async reference => page.locator('#' + await component(app, {reference}, {rootId: viewId})),
		  s        = name => `${prefix} ${name}`,
		  onServer = subjects(account.email);

	await select(page, app, gridId, [s('a'), s('b')]);
	await (await button('mstbReadButton')).click();
	await until(() => flags(s('a'))?.includes('\\Seen') && flags(s('b'))?.includes('\\Seen'), 'a and b read on the server');
	await (await button('mstbFlagButton')).click();
	await until(() => flags(s('a'))?.includes('\\Flagged') && flags(s('b'))?.includes('\\Flagged'), 'a and b flagged on the server');
	await (await button('mstbUnreadButton')).click();
	await until(() => flags(s('a'))?.includes('\\Seen') === false && flags(s('b'))?.includes('\\Seen') === false, 'a and b unread again');
	// c and d were not selected
	expect(flags(s('c'))).toEqual([]);

	await (await button('mstbMoveButton')).click();
	await pickFolder(page, app, account, 'Archive');
	await until(() => onServer('Archive').join() === [s('a'), s('b')].join(), 'a and b in Archive on the server');
	await until(async () => (await records(app, gridId)).length === 2, 'a and b gone from the list');

	await select(page, app, gridId, [s('c'), s('d')]);
	await (await button('mstbDeleteButton')).click();
	await until(() => onServer('Trash').join() === [s('c'), s('d')].join(), 'c and d in the Trash on the server');
	expect(onServer()).toEqual([])
});

test('email: the row menu copies, moves to spam and back, forwards as attachment and adds senders to a new message', async ({browser, neuralLink, page}) => {
	const {app, viewId, gridId, prefix} = await openInbox({browser, neuralLink, page}, 'rowmenu', [
		{subject: 'a', text: 'A', from: 'Alice E2e <alice-e2e@m05.test>'}, {subject: 'b', text: 'B'}
	]);

	imap(account.email, [{op: 'create', mailbox: 'Archive'}]);

	const s        = name => `${prefix} ${name}`,
		  onServer = subjects(account.email),
		  rowMenu  = async (subject, item) => {
			  await page.locator(`#${gridId} .neo-grid-row`, {hasText: subject}).click({button: 'right'});
			  await menu(page, item)
		  },
		  composer = () => component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
		  value    = async (composerId, reference) => (await app.getComponent(await component(app, {reference}, {rootId: composerId}), ['value'])).value;

	// Copy email to...: a stays in the INBOX, a copy in Archive
	await rowMenu(s('a'), 'Copy email to...');
	await pickFolder(page, app, account, 'Archive');
	await until(() => onServer('Archive').join() === s('a'), 'a copied to Archive');
	expect(onServer()).toEqual([s('a'), s('b')]);

	// Move to spam folder asks, then b is in Spam
	await rowMenu(s('b'), 'Move to spam folder');
	await confirm(app);
	await until(() => onServer('Spam').join() === s('b'), 'b in Spam on the server');
	await until(async () => !(await row(app, gridId, s('b'))), 'b gone from the list');

	// in the Spam folder the menu offers "Not spam": back to the INBOX
	const tree = page.locator('#' + await component(app, {reference: 'tree'}, {rootId: viewId}));

	await folderLabel(tree, account.id, 'Spam').click();
	await until(async () => (await app.getComponent(viewId, ['mailbox'])).mailbox === 'Spam' && !!(await row(app, gridId, s('b'))), 'the Spam folder open');
	await rowMenu(s('b'), 'Not spam');
	await confirm(app);
	await until(() => onServer().includes(s('b')) && !onServer('Spam').length, 'b back in the INBOX');

	// the test account's Inbox: other accounts of the user show theirs above
	await tree.locator('.neo-list-item').filter({has: page.locator('.go-tree-label', {hasText: prefix})})
		.locator('xpath=following-sibling::*[1]').locator('.go-tree-label', {hasText: 'Inbox'}).click();
	await until(async () => (await records(app, gridId)).length === 2, 'the INBOX open again');

	// Forward as attachment: a new message with "Fwd:" and the message attached; closing asks, Save draft keeps it
	await rowMenu(s('a'), 'Forward as attachment');
	let composerId = await composer();

	await until(async () => (await value(composerId, 'subjectField')) === `Fwd: ${s('a')}`, 'the forward subject');
	await until(async () => JSON.stringify(await value(composerId, 'attachmentsField') ?? '').includes('.eml'), 'the message attached');
	// a changed message asks on close (an unchanged one just closes)
	await composerLoaded(app, composerId);
	await page.locator(`#${await component(app, {reference: 'htmlField'}, {rootId: composerId})} [contenteditable]`).first().click();
	await page.keyboard.type('See the attached message');
	await until(async () => String(await value(composerId, 'htmlField') ?? '').includes('See the attached message'), 'the text in the composer');
	await closeComposer(page, app, composerId, 'Save draft');
	await until(() => onServer('Drafts').join() === `Fwd: ${s('a')}`, 'the draft on the server');

	// Add senders to... CC: a new message with Alice in CC
	await rowMenu(s('a'), 'Add senders to...');
	await menu(page, 'CC');
	composerId = await composer();
	await until(async () => JSON.stringify(await value(composerId, 'ccField') ?? '').includes('alice-e2e@m05.test'), 'Alice in CC');
	await closeComposer(page, app, composerId);
	expect(onServer('Drafts')).toEqual([`Fwd: ${s('a')}`])
});

test('email: search by field, in all folders, the advanced search and Delete all of a result', async ({browser, neuralLink, page}) => {
	const {app, viewId, gridId, prefix} = await openInbox({browser, neuralLink, page}, 'search', [
		{subject: 'apple pie', text: 'the bakery list', from: 'Baker E2e <baker-e2e@m05.test>'},
		{subject: 'banana', text: 'an apple a day'},
		{subject: 'cherry', text: 'nothing here', from: 'Apple Grower <grower-e2e@m05.test>', flags: '\\Flagged'}
	]);

	imap(account.email, [{op: 'create', mailbox: 'Archive'}]);
	appendMessages(account.email, [{subject: `${prefix} archived apple`, text: 'old', mailbox: 'Archive'}]);

	const s         = name => `${prefix} ${name}`,
		  listed    = async () => (await records(app, gridId)).map(r => r.subject).sort().join(),
		  searchId  = await component(app, {reference: 'searchButton'}, {rootId: viewId}),
		  optionsId = await component(app, {reference: 'searchOptionsButton'}, {rootId: viewId}),
		  search    = text => searchToolbar(page, app, searchId, text),
		  {parentId: toolbarId} = await app.getComponent(searchId, ['parentId']),
		  overlay   = page.locator(`#${toolbarId} .go-toolbar-overlay`),
		  option    = async text => {
			  // the open search field covers the toolbar: its back chevron closes it and keeps the search
			  await overlay.isVisible() && await overlay.locator('.neo-button', {hasText: 'chevron_left'}).click();
			  await page.locator('#' + optionsId).click();
			  await menu(page, text)
		  };

	// any field (TEXT): without the server's XFTS GO searches the headers only (MessageController::allowFTS()): the
	// subject of one, the sender of another; the search type is kept per user, so pick it first
	await option('Any field');
	await search('apple');
	await until(async () => await listed() === [s('apple pie'), s('cherry')].join(), 'the header matches');

	// Body: the body match only
	await option('Body');
	await until(async () => await listed() === s('banana'), 'the body match');

	// Subject only
	await option('Subject');
	await until(async () => await listed() === s('apple pie'), 'the subject match only');

	// From
	await option('From');
	await search('baker-e2e');
	await until(async () => await listed() === s('apple pie'), 'the sender match');

	// All folders: the Archive message too (Subject again)
	await option('Subject');
	await search('apple');
	await option('All folders');
	await until(async () => await listed() === [s('apple pie'), s('archived apple')].join(), 'the Archive message found in all folders');
	await option('Current folder');
	await until(async () => await listed() === s('apple pie'), 'the current folder again');

	// the search field emptied: all messages
	await search('');
	await until(async () => (await records(app, gridId)).length === 3, 'all messages again');

	// Advanced: flagged messages only, then Reset search
	await option('Advanced');
	const dialogId = await component(app, {className: 'GO.legacy.email.SearchDialog'}),
		  flagged  = await component(app, {name: 'flagged'}, {rootId: dialogId});

	await app.setProperties(flagged, {value: 'FLAGGED'});
	await page.locator('#' + dialogId).getByRole('button', {name: 'Search', exact: true}).click();
	await until(async () => await listed() === s('cherry'), 'only the flagged message');
	await option('Reset search');
	await until(async () => (await records(app, gridId)).length === 3, 'the search reset');

	// Delete all of a search result asks with the count and deletes every found message
	await option('Any field');
	await search('apple');
	await until(async () => await listed() === [s('apple pie'), s('cherry')].join(), 'two found');
	await option('Delete all');
	const confirmId = await component(app, {className: 'GO.view.ConfirmDialog'});

	await expect(page.locator('#' + confirmId)).toContainText('(2 emails)');
	await confirm(app);
	await until(() => subjects(account.email)().join() === s('banana'), 'the found messages deleted on the server');
	await until(async () => await listed() === s('banana'), 'the list without the search')
});

test('email: folder menus add, rename, mark as read, empty and delete a folder, on the server too', async ({browser, neuralLink, page}) => {
	const {app, viewId, prefix} = await openInbox({browser, neuralLink, page}, 'folders', []);

	const tree     = page.locator('#' + await component(app, {reference: 'tree'}, {rootId: viewId})),
		  // a string is a folder of the test account, a RegExp the account's label (name and address)
		  label    = text => text instanceof RegExp ? tree.locator('.go-tree-label', {hasText: text}).first() : folderLabel(tree, account.id, text),
		  folders  = () => imap(account.email, [{op: 'list'}])[0],
		  prompt   = async (text, button = 'Ok') => {
			  const id = await component(app, {className: 'GO.legacy.email.PromptDialog'});

			  await page.locator(`#${id} input`).fill(text);
			  await page.locator('#' + id).getByRole('button', {name: button}).click()
		  },
		  // the tree renders again after a folder action (a menu of the old node closes): right click until the item shows
		  nodeMenu = async (text, item) => expect(async () => {
			  await label(text).click({button: 'right', timeout: 2000});
			  await menu(page, item, {timeout: 2000})
		  }).toPass({timeout: 20000});

	// Add folder under the account
	await nodeMenu(new RegExp(RegExp.escape(prefix)), 'Add folder');
	await prompt('Projects');
	await until(() => folders().includes('Projects'), 'Projects on the server');
	await expect(label('Projects')).toBeVisible();

	// Rename it
	await nodeMenu('Projects', 'Rename folder');
	await prompt('Clients');
	await until(() => folders().includes('Clients') && !folders().includes('Projects'), 'renamed on the server');
	await expect(label('Clients')).toBeVisible();

	// Mark as read: every message of the folder
	appendMessages(account.email, [{subject: `${prefix} x`, text: 'x', mailbox: 'Clients'}, {subject: `${prefix} y`, text: 'y', mailbox: 'Clients'}]);
	await nodeMenu('Clients', 'Mark as read');
	await confirm(app);
	await until(() => {
		const messages = serverMessages(account.email, 'Clients');

		return messages.length === 2 && messages.every(m => m.flags.includes('\\Seen'))
	}, 'both read on the server');

	// Empty folder: no messages left
	await nodeMenu('Clients', 'Empty folder');
	await confirm(app);
	await until(() => !serverMessages(account.email, 'Clients').length, 'Clients empty on the server');

	// Delete: an account with a Trash moves the folder there
	await nodeMenu('Clients', 'Delete');
	await until(async () => (await app.queryComponent({className: 'GO.view.ConfirmDialog'})).length || !folders().includes('Clients'), 'asked or deleted');
	(await app.queryComponent({className: 'GO.view.ConfirmDialog'})).length && await confirm(app);
	await until(() => !folders().includes('Clients'), 'Clients gone from the root on the server')
});
