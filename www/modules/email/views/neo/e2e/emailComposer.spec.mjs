import {component, expect, test, until} from 'go-neo-e2e';
import {composerLoaded, deleteAccount, MAILPIT, mailpit, menu, openInbox as open, serverMessages, subjects} from './emailE2e.mjs';

// The composer of a new message (FEATURES.md row 32): recipients, CC, options, Save draft, Send. In an account of
// its own on a fresh Dovecot login; mail goes out through the shared go-mailpit.

let account = null;

test.afterEach(async ({browser, page}) => {
	await deleteAccount(browser, page, account?.id);
	account = null
});

test('email composer: a new message with To and CC, high priority, saved as draft and then sent', async ({browser, neuralLink, page}) => {
	const {app, viewId, prefix} = await open({browser, neuralLink, page}, 'compose', [], a => account = a);

	await page.locator('#' + await component(app, {reference: 'composeButton'}, {rootId: viewId})).click();

	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
		  ref        = async reference => component(app, {reference}, {rootId: composerId}),
		  click      = async reference => page.locator('#' + await ref(reference)).click(),
		  subject    = `${prefix} new`,
		  to         = `to-${prefix}@m05.test`,
		  cc         = `cc-${prefix}@m05.test`;

	// text typed before the composer's load answered would be replaced by it
	await composerLoaded(app, composerId);

	// a typed address becomes a chip on ";"
	await page.locator(`#${await ref('toField')} input`).pressSequentially(to + ';');
	await until(async () => JSON.stringify((await app.getComponent(await ref('toField'), ['value'])).value).includes(to), 'the To chip');

	// "Add recipients" toggles the CC field (shown or not by the user's settings): off and on again
	const ccHidden = async () => (await app.getComponent(await ref('ccField'), ['hidden'])).hidden,
		  hiddenBefore = await ccHidden();

	await click('fieldsButton');
	await menu(page, 'CC field');
	await until(async () => await ccHidden() === !hiddenBefore, 'the CC field toggled');
	if (await ccHidden()) {
		await click('fieldsButton');
		await menu(page, 'CC field');
		await until(async () => !await ccHidden(), 'the CC field shown');
	}
	await page.locator(`#${await ref('ccField')} input`).pressSequentially(cc + ';');

	await page.locator(`#${await ref('subjectField')} input`).fill(subject);
	await page.locator(`#${await ref('htmlField')} [contenteditable]`).first().click();
	await page.keyboard.type('Hello from the composer');

	await click('optionsButton');
	await menu(page, 'High');

	// Save draft: the message in Drafts on the server, the composer stays open
	await click('saveButton');
	await until(() => subjects(account.email)('Drafts').join() === subject, 'the draft on the server');

	await click('sendButton');
	await until(async () => !(await app.queryComponent({className: 'GO.legacy.email.composer.ComposerWindow'})).length, 'the composer closed after sending', 30000);

	let sent;

	await until(async () => (sent = (await mailpit(page, to, subject))[0]), 'the message in mailpit', 30000);
	expect(sent.Cc.map(a => a.Address)).toEqual([cc]);

	const headers = await (await page.request.get(`${MAILPIT}/api/v1/message/${sent.ID}/headers`)).json();

	expect(headers['X-Priority']?.[0]).toMatch(/^1/);
	expect(sent.Snippet).toContain('Hello from the composer');

	// the copy in Sent, the draft gone
	await until(() => subjects(account.email)('Sent').includes(subject), 'the copy in Sent');
	await until(() => !serverMessages(account.email, 'Drafts').length, 'the draft removed after sending')
});
