import {component, confirm, expect, openMyAccount, test, until} from 'go-neo-e2e';
import {deleteAccount, legacy, menu, openInbox} from './emailE2e.mjs';

// E-mail templates (FEATURES.md row 50): My account → E-mail lists the templates; Add opens the template dialog,
// the composer's template menu applies a template to a new message, the grid deletes it. In an e-mail account of
// its own on the Dovecot of emailE2e.mjs (the composer needs one).

let account = null,
	name    = null;

/**
 * The templates named `text` on the server
 */
async function serverTemplates(browser, page, text) {
	return (await legacy(browser, page, 'email/template/store', {query: text, limit: 100})).results.filter(r => r.name === text)
}

test.afterEach(async ({browser, page}) => {
	if (name) {
		const ids = (await serverTemplates(browser, page, name).catch(() => [])).map(r => r.id);

		ids.length && await legacy(browser, page, 'email/template/store', {delete_keys: JSON.stringify(ids)}).catch(() => {})
	}

	await deleteAccount(browser, page, account?.id);
	account = name = null
});

test('email templates: add a template in My account, apply it in the composer, delete it', async ({browser, neuralLink, page}) => {
	test.setTimeout(90000);

	const {app, viewId, prefix} = await openInbox({browser, neuralLink, page}, 'tpl', [], a => account = a);

	name = `${prefix} template`;

	// My account → E-mail: the templates grid
	const settingsId = await openMyAccount(app),
		  cardsId    = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: settingsId});

	await page.locator(`#${cardsId} > .neo-tab-header-toolbar`).getByText('E-mail', {exact: true}).click();

	const gridId = await component(app, {className: 'GO.email.settings.TemplatesGrid'}, {rootId: settingsId}),
		  grid   = page.locator('#' + gridId);

	await grid.locator('.neo-button', {hasText: 'Add'}).first().click();

	const dialogId = await component(app, {className: 'GO.email.settings.EmailTemplateDialog'}),
		  field    = async fieldName => page.locator(`#${await component(app, {name: fieldName}, {rootId: dialogId})} input`).first();

	await (await field('name')).fill(name);
	await (await field('subject')).fill(`${prefix} from template`);
	await page.locator(`#${await component(app, {reference: 'body'}, {rootId: dialogId})} [contenteditable]`).first().click();
	await page.keyboard.type('Template body text');
	await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
	await until(async () => !(await app.queryComponent({className: 'GO.email.settings.EmailTemplateDialog'})).length, 'the template dialog closed');

	const rowLocator = grid.locator('.neo-grid-row', {hasText: name}).filter({visible: true});

	await expect(rowLocator).toHaveCount(1);
	await until(async () => (await serverTemplates(browser, page, name)).length === 1, 'the template on the server');
	await app.callMethod(settingsId, 'close');

	// the composer's template menu lists it; picking it puts its body in the message
	await page.locator('#' + await component(app, {reference: 'composeButton'}, {rootId: viewId})).click();
	const composerId = await component(app, {className: 'GO.email.composer.ComposerWindow'});

	await page.locator('#' + await component(app, {reference: 'templatesButton'}, {rootId: composerId})).click();
	await menu(page, name);
	await expect(page.locator(`#${await component(app, {reference: 'htmlField'}, {rootId: composerId})}`)).toContainText('Template body text');
	await app.callMethod(composerId, 'requestClose');
	if ((await app.queryComponent({className: 'GO.email.composer.CloseDialog'})).length) {
		await page.locator('#' + await component(app, {className: 'GO.email.composer.CloseDialog'})).getByRole('button', {name: 'Discard'}).click()
	}
	await until(async () => !(await app.queryComponent({className: 'GO.email.composer.ComposerWindow'})).length, 'the composer closed');

	// delete it in the grid
	const settings2 = await openMyAccount(app),
		  cards2    = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: settings2});

	await page.locator(`#${cards2} > .neo-tab-header-toolbar`).getByText('E-mail', {exact: true}).click();
	const grid2 = page.locator('#' + await component(app, {className: 'GO.email.settings.TemplatesGrid'}, {rootId: settings2})),
		  row2  = grid2.locator('.neo-grid-row', {hasText: name}).filter({visible: true});

	await row2.click();
	await page.locator('#' + await component(app, {reference: 'deleteButton'}, {rootId: await component(app, {className: 'GO.email.settings.TemplatesGrid'}, {rootId: settings2})})).click();
	await confirm(app);
	await expect(row2).toHaveCount(0);
	await until(async () => !(await serverTemplates(browser, page, name)).length, 'deleted on the server');
	name = null
});
