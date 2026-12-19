import {component, confirm, expect, test, until} from 'go-neo-e2e';
import {deleteAccount, imap, legacy, menu, openInbox} from '../../../../email/views/neo/e2e/emailE2e.mjs';

// Sieve filters of an e-mail account (sieve FEATURES.md): the account dialog's Filters card (SieveRulesPanel,
// RuleDialog, CriteriumDialog, ActionDialog) and its Out of office card, on the Dovecot of emailE2e.mjs with
// ManageSieve (createAccount() sets port 4190 without TLS). Each test in an account of its own.

let account = null;

test.afterEach(async ({browser, page}) => {
	await deleteAccount(browser, page, account?.id);
	account = null
});

/**
 * Opens the account dialog of the test account by its tree menu (Properties) and shows a card by its tab text
 * @returns {Promise<String>} the dialog's id
 */
async function accountDialog(page, app, viewId, prefix, cardText) {
	const tree = page.locator('#' + await component(app, {reference: 'tree'}, {rootId: viewId}));

	await tree.locator('.go-tree-label', {hasText: prefix}).first().click({button: 'right'});
	await menu(page, 'Properties');

	const dialogId = await component(app, {className: 'GO.legacy.email.account.AccountDialog'}),
		  tabs     = page.locator(`#${dialogId} .neo-tab-header-toolbar`),
		  tab      = tabs.getByText(cardText, {exact: true}).filter({visible: true});

	// the sieve cards show once the server said it supports sieve; Out of office comes after the Filters card,
	// which hides the e-mail module's own Filters card
	await expect(tabs.getByText('Out of office', {exact: true})).toBeVisible({timeout: 20000});
	await expect(tab).toHaveCount(1);
	await tab.click();

	return dialogId
}

/**
 * Sets a field of a dialog by its name (the combos of the rule dialogs: LocalCombo picks by id)
 */
async function set(app, dialogId, name, value) {
	await app.setProperties(await component(app, {name}, {rootId: dialogId}), {value})
}

const save = async (page, dialogId) => page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: /^(Save|Ok)$/}).first().click();

const closed = (app, className) => until(async () => !(await app.queryComponent({className})).length, className + ' closed');

test('sieve: a rule with a criterium and an action is saved in the active script, listed, then deleted', async ({browser, neuralLink, page}) => {
	const {app, viewId, prefix} = await openInbox({browser, neuralLink, page}, 'sieve', [], a => account = a);

	imap(account.email, [{op: 'create', mailbox: 'Invoices'}]);

	const dialogId = await accountDialog(page, app, viewId, prefix, 'Filters'),
		  panelId  = await component(app, {className: 'GO.legacy.sieve.SieveRulesPanel'}, {rootId: dialogId}),
		  panel    = page.locator('#' + panelId);

	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: panelId})).click();

	const ruleId = await component(app, {className: 'GO.legacy.sieve.RuleDialog'}),
		  rule   = page.locator('#' + ruleId),
		  parts  = async reference => page.locator(`#${await component(app, {reference}, {rootId: ruleId})} .neo-button`, {hasText: 'Add'});

	await page.locator(`#${await component(app, {name: 'rule_name'}, {rootId: ruleId})} input`).fill(`${prefix} invoices`);

	// the criterium: Subject contains "invoice"
	await (await parts('criteriaPanel')).click();
	const criteriumId = await component(app, {className: 'GO.legacy.sieve.CriteriumDialog'});

	await set(app, criteriumId, 'kind', 'Subject');
	await set(app, criteriumId, 'operator', 'contains');
	await page.locator(`#${await component(app, {name: 'value'}, {rootId: criteriumId})} input`).fill('invoice');
	await save(page, criteriumId);
	await closed(app, 'GO.legacy.sieve.CriteriumDialog');
	await expect(rule.getByText('Subject contains invoice')).toBeVisible();

	// the action: move to Invoices
	await (await parts('actionsPanel')).click();
	const actionId = await component(app, {className: 'GO.legacy.sieve.ActionDialog'});

	await set(app, actionId, 'type', 'fileinto');
	await set(app, actionId, 'folder', 'Invoices');
	await save(page, actionId);
	await closed(app, 'GO.legacy.sieve.ActionDialog');
	await expect(rule.getByText('Move email to the folder: Invoices')).toBeVisible();

	await save(page, ruleId);
	await closed(app, 'GO.legacy.sieve.RuleDialog');
	await expect(panel.getByText(`${prefix} invoices`)).toBeVisible();

	// on the server: the active script has the rule with its test and action
	const {active} = await legacy(browser, page, 'sieve/sieve/scripts', {account_id: account.id});

	expect(active).toBeTruthy();
	const rules = (await legacy(browser, page, 'sieve/sieve/rules', {account_id: account.id, script_name: active})).results,
		  saved = rules.find(r => r.name === `${prefix} invoices`);

	expect(saved).toBeTruthy();
	const detail = await legacy(browser, page, 'sieve/sieve/rule', {account_id: account.id, script_name: active, script_index: saved.index});

	expect(detail.criteria).toEqual([expect.objectContaining({test: 'header', type: 'contains', arg1: 'Subject', arg2: 'invoice'})]);
	expect(detail.actions).toEqual([expect.objectContaining({type: 'fileinto', target: 'Invoices'})]);

	// the row's Delete asks, then the rule is gone on the server too
	await panel.locator('.neo-grid-row', {hasText: `${prefix} invoices`}).locator('.go-icon', {hasText: 'delete'}).click();
	await confirm(app);
	// the table keeps rendered rows hidden for reuse: only the shown ones count
	await expect(panel.getByText(`${prefix} invoices`).filter({visible: true})).toHaveCount(0);
	await until(async () => !(await legacy(browser, page, 'sieve/sieve/rules', {account_id: account.id, script_name: active})).results
		.some(r => r.name === `${prefix} invoices`), 'the rule deleted on the server')
});

test('sieve: Out of office is switched on with a message and saved with the account', async ({browser, neuralLink, page}) => {
	const {app, viewId, prefix} = await openInbox({browser, neuralLink, page}, 'ooo', [], a => account = a);

	const dialogId = await accountDialog(page, app, viewId, prefix, 'Out of office'),
		  message  = `Away until Monday ${prefix}`;

	await page.locator(`#${await component(app, {name: 'sieveOutOfOffice.active'}, {rootId: dialogId})} .neo-checkbox-label`).click();
	await page.locator(`#${await component(app, {reference: 'sieveOooMessage'}, {rootId: dialogId})} textarea`).fill(message);
	await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
	await closed(app, 'GO.legacy.email.account.AccountDialog');

	// the account load reads the vacation rule back from the server's script
	await until(async () => {
		const {data} = await legacy(browser, page, 'email/account/load', {id: account.id});

		return data.ooo_message === message && !!Number(data.ooo_script_active)
	}, 'the out of office rule on the server')
});
