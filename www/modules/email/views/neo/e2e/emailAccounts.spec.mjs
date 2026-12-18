import {component, confirm, credentials, expect, login, openModule, test, until} from 'go-neo-e2e';
import {deleteAccount, ensureDovecot, HOST, imap, legacy} from './emailE2e.mjs';

// E-mail accounts (FEATURES.md "Accounts"): the Accounts dialog and the account dialog with its cards, on the Dovecot
// of emailE2e.mjs. The administrator of the credentials file may create accounts (module write).

let accountId = null,
	login_      = null;

test.afterEach(async ({browser, page}) => {
	// saved, but the test failed before it read the id: find it by its unique login
	if (!accountId && login_) {
		const {results} = await legacy(browser, page, 'email/account/store', {query: login_}).catch(() => ({results: []}));

		accountId = +results.find(a => a.username === login_)?.id || null
	}

	await deleteAccount(browser, page, accountId);
	accountId = login_ = null
});

/**
 * A field of the dialog by its name: its input
 */
async function input(page, app, dialogId, name) {
	return page.locator(`#${await component(app, {name}, {rootId: dialogId})} input`).first()
}

/**
 * Shows a card of the dialog by its tab text
 */
async function card(page, dialogId, text) {
	await page.locator(`#${dialogId} .neo-tab-header-toolbar`).getByText(text, {exact: true}).click()
}

const closed = (app, className) => until(async () => !(await app.queryComponent({className})).length, className + ' closed');

test('email accounts: add an account in the dialog, its alias, then delete it from the list', async ({browser, neuralLink, page}) => {
	const prefix = `e2e-acc-${Date.now()}`,
		  email  = `${prefix}@m05.test`;

	login_ = email;
	ensureDovecot();
	imap(email, [{op: 'create', mailbox: 'Sent'}]);
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'email');

	// the west toolbar's Accounts button → the list → Add
	await page.locator(`#${viewId} .neo-button`).filter({has: page.locator('.go-icon', {hasText: 'manage_accounts'})}).first().click();

	const listId = await component(app, {className: 'GO.legacy.email.account.AccountsDialog'}),
		  list   = page.locator('#' + listId);

	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: listId})).click();

	const dialogId = await component(app, {className: 'GO.legacy.email.account.AccountDialog'}),
		  dialog   = page.locator('#' + dialogId),
		  fill     = async (name, value) => (await input(page, app, dialogId, name)).fill(value);

	// a new account starts with the user's name and the default folders
	await until(async () => (await app.getComponent(await component(app, {name: 'name'}, {rootId: dialogId}), ['value'])).value, 'the defaults');
	await fill('name', prefix);
	await fill('email', email);
	await card(page, dialogId, 'Server');
	// FIXED: the sieve module's required port was empty for a new account, which could not be saved
	// (config sieve_port / sieve_usetls, the card's config sets neither)
	await expect(await input(page, app, dialogId, 'sieve_port')).toHaveValue('4190');
	await expect(page.locator(`#${await component(app, {name: 'sieve_usetls'}, {rootId: dialogId})} input[type=checkbox]`)).toBeChecked();
	await fill('host', HOST);
	await fill('port', '143');
	await fill('username', email);
	await fill('password', 'x');
	await fill('smtp_host', 'go-mailpit');
	await fill('smtp_port', '1025');
	await dialog.locator('.go-dialog-buttons .neo-button', {hasText: 'Save'}).click();

	// the first save keeps the dialog open with the new account ("Apply"), its alias made from the address
	await expect(page.locator('.neo-toast', {hasText: 'The account was created'})).toBeVisible({timeout: 30000});
	await until(async () => {
		const {results} = await legacy(browser, page, 'email/account/store', {query: prefix});

		accountId = +results.find(a => a.username === email)?.id || null;
		return accountId
	}, 'the account on the server');

	const {data} = await legacy(browser, page, 'email/account/load', {id: accountId});

	expect(data).toMatchObject({host: HOST, username: email, smtp_host: 'go-mailpit'});
	expect(+data.port).toBe(143);

	// Aliases: Add → a second sender address
	await card(page, dialogId, 'Aliases');

	const aliases = await component(app, {reference: 'aliasesCard'}, {rootId: dialogId});

	await page.locator(`#${aliases} .neo-button`, {hasText: 'Add'}).click();

	const aliasId = await component(app, {className: 'GO.legacy.email.account.AliasDialog'});

	await (await input(page, app, aliasId, 'name')).fill(prefix + ' alias');
	await (await input(page, app, aliasId, 'email')).fill(`alias-${email}`);
	await page.locator(`#${aliasId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
	await closed(app, 'GO.legacy.email.account.AliasDialog');
	await expect(page.locator('#' + aliases).getByText(`alias-${email}`)).toBeVisible();
	expect((await legacy(browser, page, 'email/alias/store', {account_id: accountId})).results.map(a => a.email)).toContain(`alias-${email}`);

	// close the dialog: the list shows the account; its row Delete asks first
	await dialog.locator('.go-dialog-buttons .neo-button', {hasText: 'Close'}).or(dialog.locator('.go-dialog-buttons .neo-button', {hasText: 'Cancel'})).first().click();
	await closed(app, 'GO.legacy.email.account.AccountDialog');

	// the grid keeps rendered rows hidden for reuse: only the shown ones count
	const rowLocator = list.locator('.neo-grid-row', {hasText: email}).filter({visible: true});

	await list.locator('input').first().fill(prefix);
	await expect(rowLocator).toBeVisible();
	await expect(rowLocator).toHaveCount(1);
	await rowLocator.locator('.go-icon', {hasText: 'delete'}).click();
	await confirm(app);
	await until(async () => !(await legacy(browser, page, 'email/account/store', {query: prefix})).results.length, 'the account deleted on the server');
	await expect(rowLocator).toHaveCount(0, {timeout: 15000});
	accountId = null
});
