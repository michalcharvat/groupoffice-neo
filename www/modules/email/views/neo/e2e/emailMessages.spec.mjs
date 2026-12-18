import {clickRow, component, credentials, expect, login, openModule, records, test, until} from 'go-neo-e2e';
import {appendMessages, createAccount, deleteAccount, imap, serverMessages} from './emailE2e.mjs';

// Reading mail in the e-mail module (FEATURES.md "Message list" and "Message view"): every test works in an
// account of its own on a fresh Dovecot login (emailE2e.mjs), deleted afterwards. The administrator of the
// credentials file may create accounts (module write).

let account = null;

test.afterEach(async ({browser, page}) => {
	await deleteAccount(browser, page, account?.id);
	account = null
});

/**
 * Logs in, adds the account with `messages` in its INBOX, opens the module and the account's INBOX by the tree
 * @returns {Promise<{app: Object, viewId: String, gridId: String, panelId: String, prefix: String}>}
 */
async function openInbox({browser, neuralLink, page}, name, messages = []) {
	const prefix = `e2e-${name}-${Date.now()}`;

	await login(page, credentials('admin_'));
	account = await createAccount(browser, page, prefix);
	appendMessages(account.email, messages.map(m => ({...m, subject: m.subject && `${prefix} ${m.subject}`})));

	const app     = await neuralLink.connectToApp('go'),
		  viewId  = await openModule(app, 'email'),
		  treeId  = await component(app, {reference: 'tree'}, {rootId: viewId}),
		  gridId  = await component(app, {className: 'GO.legacy.email.view.MessagesGrid'}, {rootId: viewId}),
		  panelId = await component(app, {className: 'GO.legacy.email.message.MessagePanel'}, {rootId: viewId}),
		  tree    = page.locator('#' + treeId);

	// the new account in the tree: a click opens it, its INBOX shows the messages
	await app.callMethod(treeId, 'reload');
	const accountRow = tree.locator('.neo-list-item').filter({has: page.locator('.go-tree-label', {hasText: prefix})});

	await accountRow.locator('.go-tree-label').click();
	// the account's first folder: its INBOX
	const inbox = accountRow.locator('xpath=following-sibling::*[1]');

	// the tree renders again while the account's folders and counts arrive: click until the INBOX is open
	await expect(async () => {
		await inbox.locator('.go-tree-label', {hasText: 'Inbox'}).click({timeout: 2000});
		expect((await app.getComponent(viewId, ['accountId'])).accountId).toBe(account.id)
	}).toPass({timeout: 30000});
	await until(async () => (await records(app, gridId)).length === messages.length, 'the messages listed');

	return {app, viewId, gridId, panelId, prefix}
}

/**
 * The record of the message with this subject in the list
 */
async function row(app, gridId, subject) {
	return (await records(app, gridId)).find(r => r.subject === subject)
}

/**
 * Clicks an item of the open menu
 */
async function menu(page, text) {
	await page.locator('.go-menu .neo-list-item', {hasText: text}).filter({visible: true}).first().click()
}

test('email: the INBOX lists the messages, a click shows one and marks it read', async ({browser, neuralLink, page}) => {
	const {app, viewId, gridId, panelId, prefix} = await openInbox({browser, neuralLink, page}, 'read', [
		{subject: 'plain', text: 'Plain body line'},
		{subject: 'html', html: '<p>Hello <b>bold</b> world</p>', text: 'Hello bold world',
			attachments: [{name: 'notes.txt', type: 'text/plain', content: 'attached text'}]}
	]);

	const html = await row(app, gridId, `${prefix} html`);

	expect(html.seen).toBeFalsy();
	expect((await app.getComponent(await component(app, {reference: 'tableTitle'}, {rootId: viewId}), ['subtitle'])).subtitle).toBe('2 messages');

	await clickRow(page, app, gridId, html.id);

	const panel = page.locator('#' + panelId);

	await expect(panel.getByText('Hello')).toBeVisible();
	await expect(panel.locator('b', {hasText: 'bold'})).toBeVisible();
	await expect(panel.getByText('notes.txt')).toBeVisible();
	await expect(panel.getByText('sender-e2e@m05.test')).toBeVisible();
	// the address shows the message
	expect(await page.evaluate(() => location.hash)).toBe(`#email/${account.id}/INBOX/${html.uid}`);

	// opening marks it read, on the server too
	await until(async () => (await row(app, gridId, `${prefix} html`)).seen, 'the message read');
	await until(() => serverMessages(account.email).find(m => m.subject === `${prefix} html`)?.flags.includes('\\Seen'), '\\Seen on the server')
});

/**
 * Picks a folder of the test account in the open GO.legacy.email.FolderPickerDialog: opens the account, clicks the folder, Ok
 */
async function pickFolder(page, app, prefix, folder) {
	const dialogId = await component(app, {className: 'GO.legacy.email.FolderPickerDialog'}),
		  dialog   = page.locator('#' + dialogId),
		  label    = text => dialog.locator('.go-tree-label', {hasText: text});

	await label(prefix).click();
	// the folder under the test account: the account's row is followed by its folders (other accounts stay closed)
	await label(new RegExp('^' + RegExp.escape(folder) + '$')).first().click();
	await dialog.getByRole('button', {name: 'Ok'}).click();
	await until(async () => !(await app.queryComponent({className: 'GO.legacy.email.FolderPickerDialog'})).length, 'the folder picker closed')
}

const subjects = user => (mailbox = 'INBOX') => serverMessages(user, mailbox).map(m => m.subject).sort();

test('email: the message menus mark, flag, filter, move and delete, on the server too', async ({browser, neuralLink, page}) => {
	const {app, viewId, gridId, panelId, prefix} = await openInbox({browser, neuralLink, page}, 'menu', [
		{subject: 'a', text: 'A'}, {subject: 'b', text: 'B'}, {subject: 'c', text: 'C', flags: '\\Seen'}
	]);

	imap(account.email, [{op: 'create', mailbox: 'Archive'}]);

	const ref     = async reference => page.locator('#' + await component(app, {reference}, {rootId: viewId})),
		  onServer = subjects(account.email),
		  flags   = subject => {
			  const message = serverMessages(account.email).find(m => m.subject === `${prefix} ${subject}`);

			  // a missing message (or a failed IMAP call) must not pass as "no flag"
			  if (!message) {
				  throw new Error(`${subject} is not in the INBOX on the server`)
			  }

			  return message.flags
		  };

	// the shown message's "more" menu: unread and flag
	await clickRow(page, app, gridId, (await row(app, gridId, `${prefix} a`)).id);
	await until(() => flags('a').includes('\\Seen'), 'a read');
	const panelMore = page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: panelId}));

	await panelMore.click();
	await menu(page, 'Mark as unread');
	await until(() => !flags('a').includes('\\Seen'), 'a unread on the server');
	await panelMore.click();
	await menu(page, 'Add flag');
	await until(() => flags('a').includes('\\Flagged'), 'a flagged on the server');

	// "Show flagged" lists only a; "Show unread" (with it) too, c is read
	await (await ref('flaggedButton')).click();
	await until(async () => (await records(app, gridId)).map(r => r.subject).join() === `${prefix} a`, 'only the flagged message');
	await (await ref('flaggedButton')).click();
	await (await ref('unreadButton')).click();
	await until(async () => (await records(app, gridId)).length === 2, 'only the unread messages');
	expect((await records(app, gridId)).some(r => r.subject === `${prefix} c`)).toBe(false);
	await (await ref('unreadButton')).click();
	await until(async () => (await records(app, gridId)).length === 3, 'all messages again');

	// the row menu (right click) of b: Move email to... Archive
	await page.locator(`#${gridId} .neo-grid-row`, {hasText: `${prefix} b`}).click({button: 'right'});
	await menu(page, 'Move email to...');
	await pickFolder(page, app, prefix, 'Archive');
	await until(() => onServer('Archive').join() === `${prefix} b`, 'b in Archive on the server');
	await until(async () => !(await row(app, gridId, `${prefix} b`)), 'b gone from the list');

	// Delete in the toolbar: the selected message goes to the trash
	await clickRow(page, app, gridId, (await row(app, gridId, `${prefix} c`)).id);
	await (await ref('deleteButton')).click();
	await until(() => onServer('Trash').join() === `${prefix} c`, 'c in the Trash on the server');
	expect(onServer()).toEqual([`${prefix} a`])
});

const MAILPIT = process.env.NEO_MAILPIT || 'http://localhost:8025';

/**
 * The messages in the shared mailpit sent to `to` with this subject
 */
async function mailpit(page, to, subject) {
	const response = await page.request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}" subject:"${subject}"`)}`);

	return response.ok() ? (await response.json()).messages || [] : []
}

test('email: Reply sends to the sender with "Re:", keeps a copy in Sent and marks the message answered', async ({browser, neuralLink, page}) => {
	const {app, gridId, panelId, prefix} = await openInbox({browser, neuralLink, page}, 'reply', [
		{subject: 'question', text: 'Can you answer this?', from: 'Asker E2e <asker-e2e@m05.test>'}
	]);

	await clickRow(page, app, gridId, (await row(app, gridId, `${prefix} question`)).id);
	await expect(page.locator('#' + panelId).getByText('Can you answer this?')).toBeVisible();
	await page.locator('#' + await component(app, {reference: 'replyButton'}, {rootId: panelId})).click();

	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
		  subjectId  = await component(app, {reference: 'subjectField'}, {rootId: composerId}),
		  toId       = await component(app, {reference: 'toField'}, {rootId: composerId});

	await until(async () => (await app.getComponent(subjectId, ['value'])).value === `Re: ${prefix} question`, 'the reply subject');
	expect(JSON.stringify((await app.getComponent(toId, ['value'])).value)).toContain('asker-e2e@m05.test');
	// the quoted message in the body
	await expect(page.locator('#' + composerId).getByText('Can you answer this?')).toBeVisible();

	await page.locator('#' + await component(app, {reference: 'sendButton'}, {rootId: composerId})).click();
	await until(async () => !(await app.queryComponent({className: 'GO.legacy.email.composer.ComposerWindow'})).length, 'the composer closed after sending', 30000);

	await until(async () => (await mailpit(page, 'asker-e2e@m05.test', `Re: ${prefix} question`)).length === 1, 'the reply in mailpit', 30000);
	await until(() => subjects(account.email)('Sent').includes(`Re: ${prefix} question`), 'the copy in Sent');
	await until(() => serverMessages(account.email).find(m => m.subject === `${prefix} question`)?.flags.includes('\\Answered'), 'the message answered')
});
