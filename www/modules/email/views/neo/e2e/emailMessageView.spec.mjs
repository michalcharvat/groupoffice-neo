import {clickRow, component, expect, records, test, until} from 'go-neo-e2e';
import {appendMessages, deleteAccount, menu, openInbox as open, row} from './emailE2e.mjs';

// The message pane (FEATURES.md rows 10, 20, 23): header, Reply all, Forward, plain text / HTML, source, download,
// a draft opens in the composer. In an account of its own on a fresh Dovecot login.

let account = null;

test.afterEach(async ({browser, page}) => {
	await deleteAccount(browser, page, account?.id);
	account = null
});

const composerClass = {className: 'GO.email.composer.ComposerWindow'};

/**
 * Closes the open composer without saving
 */
async function discard(page, app) {
	await app.callMethod(await component(app, composerClass), 'requestClose');

	// an unchanged composer closes without asking
	if ((await app.queryComponent({className: 'GO.email.composer.CloseDialog'})).length) {
		await page.locator('#' + await component(app, {className: 'GO.email.composer.CloseDialog'})).getByRole('button', {name: 'Discard'}).click()
	}

	await until(async () => !(await app.queryComponent(composerClass)).length, 'the composer closed')
}

test('email message view: header, Reply all, Forward, plain text, source and download', async ({browser, neuralLink, page}) => {
	const {account: {email}, app, gridId, panelId, prefix} = await open({browser, neuralLink, page}, 'view', [{
		subject: 'meeting', from: 'Boss E2e <boss-e2e@m05.test>', cc: 'Colleague E2e <colleague-e2e@m05.test>',
		html: '<p>See you at <i>noon</i></p>', text: 'PLAIN VERSION see you at noon',
		attachments: [{name: 'agenda.txt', type: 'text/plain', content: 'agenda'}]
	}], a => account = a);

	const subject = `${prefix} meeting`,
		  panel   = page.locator('#' + panelId),
		  button  = async reference => page.locator('#' + await component(app, {reference}, {rootId: panelId})),
		  more    = async item => {
			  await (await button('moreButton')).click();
			  await menu(page, item)
		  },
		  value   = async reference => (await app.getComponent(await component(app, {reference}, {rootId: await component(app, composerClass)}), ['value'])).value;

	await clickRow(page, app, gridId, (await row(app, gridId, subject)).id);

	// the header: subject, sender, the account as To, the CC
	await expect(panel.getByText(subject)).toBeVisible();
	await expect(panel.getByText('boss-e2e@m05.test')).toBeVisible();
	await expect(panel.getByText('colleague-e2e@m05.test')).toBeVisible();
	await expect(panel.getByText(email).first()).toBeVisible();
	await expect(panel.locator('i', {hasText: 'noon'})).toBeVisible();

	// Reply all: the sender in To, the CC kept, the own address left out
	await (await button('replyAllButton')).click();
	await until(async () => (await value('subjectField')) === `Re: ${subject}`, 'the reply all subject');
	expect(JSON.stringify(await value('toField'))).toContain('boss-e2e@m05.test');
	expect(JSON.stringify(await value('ccField'))).toContain('colleague-e2e@m05.test');
	expect(JSON.stringify([await value('toField'), await value('ccField')])).not.toContain(email);
	await discard(page, app);

	// Forward: "Fwd:", no recipient, the attachment kept
	await (await button('forwardButton')).click();
	await until(async () => (await value('subjectField')) === `Fwd: ${subject}`, 'the forward subject');
	expect(await value('toField')).toEqual([]);
	await until(async () => JSON.stringify(await value('attachmentsField') ?? '').includes('agenda.txt'), 'the attachment forwarded');
	await discard(page, app);

	// Show plain text, then HTML again
	await more('Show plain text');
	await expect(panel.getByText('PLAIN VERSION')).toBeVisible();
	await more('Show HTML');
	await expect(panel.locator('i', {hasText: 'noon'})).toBeVisible();

	// View source opens the raw message in a new window
	const [source] = await Promise.all([page.context().waitForEvent('page'), more('View source')]);

	await expect(source.locator('body')).toContainText(`Subject: ${subject}`);
	await source.close();

	// Download as file: an .eml
	const [download] = await Promise.all([page.waitForEvent('download'), more('Download as file')]);

	expect(download.suggestedFilename()).toMatch(/\.eml$/)
});

test('email message view: a draft opens in the composer by Edit and by a double click, other mail in a window', async ({browser, neuralLink, page}) => {
	const {app, viewId, gridId, panelId, prefix} = await open({browser, neuralLink, page}, 'draft', [{subject: 'inbox mail', text: 'in the inbox'}], a => account = a);

	appendMessages(account.email, [{subject: `${prefix} my draft`, text: 'unfinished', mailbox: 'Drafts', flags: '\\Seen \\Draft'}]);

	// a double click on other mail opens it in a window of its own
	await page.locator(`#${gridId} .neo-grid-row`, {hasText: `${prefix} inbox mail`}).dblclick();
	const windowId = await component(app, {className: 'GO.email.message.MessageDialog'});

	await expect(page.locator('#' + windowId).getByText('in the inbox')).toBeVisible();
	await app.callMethod(windowId, 'close');

	// the Drafts folder: Edit shows for a draft and opens it in the composer
	const tree = page.locator('#' + await component(app, {reference: 'tree'}, {rootId: viewId}));

	await tree.locator('.go-tree-label', {hasText: /^Drafts$/}).first().click();
	await until(async () => (await records(app, gridId)).some(r => r.subject === `${prefix} my draft`), 'the draft listed');
	await clickRow(page, app, gridId, (await row(app, gridId, `${prefix} my draft`)).id);

	const edit = page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: panelId}));

	await expect(edit).toBeVisible();
	await edit.click();
	let composerId = await component(app, composerClass);

	await until(async () => (await app.getComponent(await component(app, {reference: 'subjectField'}, {rootId: composerId}), ['value'])).value === `${prefix} my draft`, 'the draft in the composer');
	await discard(page, app);

	// a double click on a draft opens the composer too
	await page.locator(`#${gridId} .neo-grid-row`, {hasText: `${prefix} my draft`}).dblclick();
	composerId = await component(app, composerClass);
	await until(async () => (await app.getComponent(await component(app, {reference: 'subjectField'}, {rootId: composerId}), ['value'])).value === `${prefix} my draft`, 'the draft opened by a double click');
	await discard(page, app)
});
