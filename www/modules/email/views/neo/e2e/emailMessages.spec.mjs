import {clickRow, component, expect, records, test, until} from 'go-neo-e2e';
import {deleteAccount, imap, mailpit, menu, openInbox as open, pickFolder, row, serverMessages, subjects} from './emailE2e.mjs';

// Reading mail in the e-mail module (FEATURES.md "Message list" and "Message view"): every test works in an
// account of its own on a fresh Dovecot login (emailE2e.mjs), deleted afterwards. The administrator of the
// credentials file may create accounts (module write).

let account = null;

test.afterEach(async ({browser, page}) => {
	await deleteAccount(browser, page, account?.id);
	account = null
});

const openInbox = (fixtures, name, messages) => open(fixtures, name, messages, a => account = a);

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
	await pickFolder(page, app, account, 'Archive');
	await until(() => onServer('Archive').join() === `${prefix} b`, 'b in Archive on the server');
	await until(async () => !(await row(app, gridId, `${prefix} b`)), 'b gone from the list');

	// Delete in the toolbar: the selected message goes to the trash
	await clickRow(page, app, gridId, (await row(app, gridId, `${prefix} c`)).id);
	await (await ref('deleteButton')).click();
	await until(() => onServer('Trash').join() === `${prefix} c`, 'c in the Trash on the server');
	expect(onServer()).toEqual([`${prefix} a`])
});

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
