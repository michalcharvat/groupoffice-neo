import {generateKeyPairSync} from 'node:crypto';
import {cleanUp, component, confirm, credentials, expect, jmap, login, openModule, openSystemSettings, records, searchToolbar, test, until} from 'go-neo-e2e';
import {openCard, settingsReady} from 'go-neo-e2e/settings';

// Mail domains (docs/neo-test-coverage.md, card M07; checklist views/neo/FEATURES.md): the list (search, inactive
// domains, a deep link, double click), the detail (header, Check DNS, DKIM keys, ⋮ Export and Delete), the aliases
// card and the System settings card. Each test deletes its domains; their mailboxes and aliases go with them.

const stamp  = Date.now(),
	  domain = suffix => `e2e${stamp}${suffix}.example`;

test.afterEach(({page}) => cleanUp(page, 'MailDomain', 'domain', `e2e${stamp}`));

/** Mail domains of this run by name, over JMAP */
async function createDomains(page, create) {
	const [[, {created, notCreated}]] = await jmap(page, [['MailDomain/set', {create: Object.fromEntries(
		Object.entries(create).map(([key, values]) => [key, {active: true, transport: 'virtual', ...values, domain: domain(values.domain)}]))}, 's']]);

	expect(notCreated, 'domains').toBeFalsy();
	return created
}

/** Opens the module on a domain's route, returns the view and detail ids */
async function openDomain(app, id) {
	const viewId   = await openModule(app, 'maildomains/' + id),
		  detailId = await component(app, {reference: 'detail'}, {rootId: viewId});

	await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(id), 'the domain in the detail');
	return {viewId, detailId}
}

/** A shown row of a grid by a text in it */
const row = (page, gridId, text) => page.locator(`#${gridId} [role=row]`, {hasText: text}).filter({visible: true});

test('maildomains: search, inactive domains, a deep link and double click; the header, Check DNS and ⋮ Delete', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const {a, off} = await createDomains(page, {a: {domain: 'a', description: 'First domain', totalQuota: 2048}, off: {domain: 'off', active: false}}),
		  app = await neuralLink.connectToApp('go'),
		  {viewId, detailId} = await openDomain(app, a.id),
		  gridId = await component(app, {className: 'GO.community.maildomains.view.DomainTable'}, {rootId: viewId}),
		  names  = async () => (await records(app, gridId)).map(r => r.domain).filter(n => n.startsWith(`e2e${stamp}`)).sort();

	// the deep link selected it; the header shows domain, description, owner and quota
	const header = page.locator('#' + await component(app, {reference: 'header'}, {rootId: detailId}));

	await expect(header).toContainText(domain('a'));
	await expect(header).toContainText('First domain');
	await expect(header).toContainText('User');
	await expect(header).toContainText('Quota');

	// the server's PTR status in the toolbar
	await expect(page.locator('#' + await component(app, {reference: 'ptrStatus'}, {rootId: viewId}))).toContainText(/PTR (OK|error)/);

	// active domains only at first; "Show inactive" adds the inactive one; the search narrows to one
	await until(async () => (await names()).join() === domain('a'), 'only the active domain');
	await page.locator('#' + await component(app, {reference: 'showInactive'}, {rootId: viewId})).locator('.neo-checkbox-label').click();
	await until(async () => (await names()).join() === [domain('a'), domain('off')].sort().join(), 'the inactive domain too');
	await searchToolbar(page, app, await component(app, {reference: 'addButton'}, {rootId: viewId}), domain('off'));
	await until(async () => (await names()).join() === domain('off'), 'the searched domain');

	// a click on a row shows it and puts it in the address; a double click opens its dialog
	await row(page, gridId, domain('off')).click();
	await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(off.id), 'the inactive domain in the detail');
	await expect(page).toHaveURL(new RegExp(`#maildomains/${off.id}$`));
	await row(page, gridId, domain('off')).dblclick();

	const dialogId = await component(app, {className: 'GO.community.maildomains.view.DomainDialog'});

	await until(async () => (await app.getComponent(await component(app, {name: 'domain'}, {rootId: dialogId}), ['value'])).value === domain('off'), 'the domain in its dialog');
	await app.callMethod(dialogId, 'close');

	// Check DNS: the server checks, the user is told
	const checkId = await component(app, {reference: 'checkDnsButton'}, {rootId: detailId});

	await page.locator('#' + checkId).click();
	await expect(page.getByText('DNS check completed')).toBeVisible({timeout: 30000});

	// ⋮ Delete: asked with its name, gone, the list back
	await page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: detailId})).click();
	await page.locator('.go-menu').getByText('Delete', {exact: true}).click();
	await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'}))).toContainText(domain('off'));
	await confirm(app);
	await until(async () => !(await names()).includes(domain('off')), 'the domain deleted from the list');

	const [[, {list}]] = await jmap(page, [['MailDomain/get', {ids: [off.id]}, 'g']]);

	expect(list).toEqual([]);
	await expect(page).toHaveURL(/#maildomains$/)
});

test('maildomains: DKIM keys are added, enabled, imported from a PEM key and deleted', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const {d} = await createDomains(page, {d: {domain: 'dkim'}}),
		  app = await neuralLink.connectToApp('go'),
		  {detailId} = await openDomain(app, d.id),
		  dnsId  = await component(app, {reference: 'dns'}, {rootId: detailId}),
		  panel  = page.locator('#' + dnsId),
		  dkim   = async () => (await jmap(page, [['MailDomain/get', {ids: [d.id], properties: ['dkim']}, 'g']]))[0][1].list[0].dkim || {};

	await expect(page.locator('#' + await component(app, {reference: 'dkimEmpty'}, {rootId: dnsId}))).toBeVisible();

	// Add: the server generates "mail1" with its DNS record, off
	await page.locator('#' + await component(app, {reference: 'addKeyButton'}, {rootId: dnsId})).click();
	await until(async () => (await dkim()).mail1, 'the generated key');
	expect((await dkim()).mail1.enabled).toBe(false);
	await expect(panel.locator('.go-md-dkim-key textarea').first()).toHaveValue(/p=/);
	await expect(panel).toContainText('mail1._domainkey');

	// Enabled
	await panel.locator('.go-md-dkim-key').first().getByText('Enabled', {exact: true}).click();
	await until(async () => (await dkim()).mail1?.enabled === true, 'the key enabled');

	// Import: a PEM private key under its own selector
	const {privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048, privateKeyEncoding: {type: 'pkcs8', format: 'pem'}, publicKeyEncoding: {type: 'spki', format: 'pem'}});

	await page.locator('#' + await component(app, {reference: 'importButton'}, {rootId: dnsId})).click();

	const importId = await component(app, {className: 'GO.community.maildomains.view.ImportDkimKeyDialog'}),
		  dialog   = page.locator('#' + importId);

	// a key that is no key: the server's error in the dialog
	await dialog.locator(`#${await component(app, {name: 'selector'}, {rootId: importId})} input`).fill('imported');
	await dialog.locator(`#${await component(app, {name: 'privateKey'}, {rootId: importId})} textarea`).fill('not a key');
	await dialog.getByText('Save', {exact: true}).click();
	await expect(page.locator('#' + await component(app, {reference: 'error'}, {rootId: importId}))).not.toBeEmpty();
	await dialog.locator(`#${await component(app, {name: 'privateKey'}, {rootId: importId})} textarea`).fill(privateKey);
	await dialog.getByText('Save', {exact: true}).click();
	await until(async () => !(await app.queryComponent({id: importId}, ['id'])).length, 'the import dialog closed');
	await until(async () => (await dkim()).imported, 'the imported key');
	// the first key stays as it was
	expect((await dkim()).mail1.enabled).toBe(true);
	await expect(panel).toContainText('imported._domainkey');

	// Delete (asked): only that key goes
	await panel.locator('.go-md-dkim-key', {hasText: 'mail1._domainkey'}).locator('.neo-button').filter({hasText: 'delete'}).click();
	await confirm(app);
	await until(async () => !(await dkim()).mail1, 'mail1 deleted');
	expect(Object.keys(await dkim())).toEqual(['imported'])
});

test('maildomains: an alias is added with mailboxes and typed addresses, edited, a catch all, and deleted from its menu', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const {d} = await createDomains(page, {d: {domain: 'alias'}}),
		  name = domain('alias');

	await jmap(page, [['MailBox/set', {create: {m: {domainId: d.id, username: 'box@' + name, password: 'e2e-Secret-1', active: true}}}, 'm']]);

	const app = await neuralLink.connectToApp('go'),
		  {detailId} = await openDomain(app, d.id),
		  cardId = await component(app, {reference: 'aliases'}, {rootId: detailId}),
		  gridId = await component(app, {reference: 'grid'}, {rootId: cardId}),
		  aliases = async () => (await jmap(page, [['MailAlias/query', {filter: {domainId: d.id}}, 'q'],
			  ['MailAlias/get', {'#ids': {resultOf: 'q', name: 'MailAlias/query', path: '/ids'}, properties: ['id', 'address', 'recipients', 'active']}, 'g']]))[1][1].list,
		  addId = await component(app, {reference: 'addButton'}, {rootId: cardId});

	await until(async () => !(await app.getComponent(addId, ['disabled'])).disabled, 'Add enabled');
	await page.locator('#' + addId).click();

	let dialogId = await component(app, {className: 'GO.community.maildomains.view.AliasDialog'});

	const field = async name => component(app, {name}, {rootId: dialogId});

	// the address field shows "@domain" after it
	await expect(page.locator('#' + dialogId)).toContainText('@' + name);
	await page.locator(`#${await field('address')} input`).fill('info');

	// a mailbox of the domain picked in "Add mailbox" becomes a recipient, the combo empties again
	const comboId = await component(app, {reference: 'mailboxCombo'}, {rootId: dialogId}),
		  chipsId = await component(app, {reference: 'recipients'}, {rootId: dialogId});

	await page.locator(`#${comboId}-trigger-picker`).click();
	await page.locator(`#${comboId}__picker`).getByRole('option', {name: 'box@' + name, exact: true}).click();
	await until(async () => ((await app.getComponent(chipsId, ['value'])).value || []).includes('box@' + name), 'the mailbox as recipient');

	// a typed address
	await page.locator(`#${chipsId} input`).fill('outside@example.org');
	await page.locator(`#${chipsId} input`).press('Enter');
	await until(async () => ((await app.getComponent(chipsId, ['value'])).value || []).length === 2, 'the typed recipient');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();

	const [saved] = await until(async () => (await aliases()).filter(a => a.address === 'info@' + name).length && aliases(), 'the alias on the server');

	expect([...saved.recipients].sort()).toEqual(['box@' + name, 'outside@example.org']);
	await expect(row(page, gridId, 'info@' + name)).toBeVisible();

	// Created at / Modified at: core GO.grid.DateColumn (smartDate): the smart date without the time, the full
	// date-time (with the time) as title
	const dates = row(page, gridId, 'info@' + name).locator('span[title]');

	await expect(dates).toHaveCount(2);
	for (const date of await dates.all()) {
		await expect(date).toHaveAttribute('title', /\d{1,2}:\d{2}/);
		await expect(date).not.toHaveText(/\d{1,2}:\d{2}/)
	}

	// edit (double click): the address without the domain, read only
	await row(page, gridId, 'info@' + name).dblclick();
	dialogId = await component(app, {className: 'GO.community.maildomains.view.AliasDialog'});

	const addressId = await field('address');

	await until(async () => (await app.getComponent(addressId, ['value'])).value === 'info', 'the address without the domain');
	expect((await app.getComponent(addressId, ['readOnly'])).readOnly).toBe(true);
	await page.locator('#' + dialogId).getByText('Active', {exact: true}).click();
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await until(async () => (await aliases()).find(a => a.address === 'info@' + name)?.active === false, 'the alias inactive');

	// "*" is the catch all "@domain"
	await page.locator('#' + addId).click();
	dialogId = await component(app, {className: 'GO.community.maildomains.view.AliasDialog'});
	await page.locator(`#${await field('address')} input`).fill('*');
	await page.locator(`#${await component(app, {reference: 'recipients'}, {rootId: dialogId})} input`).fill('all@example.org');
	await page.locator(`#${await component(app, {reference: 'recipients'}, {rootId: dialogId})} input`).press('Enter');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await until(async () => (await aliases()).some(a => a.address === '@' + name), 'the catch all alias');

	// ⋮ Delete of a row: asked, gone
	await row(page, gridId, 'info@' + name).locator('.go-md-row-menu').click();
	await page.locator('.go-menu').getByText('Delete', {exact: true}).click();
	await confirm(app);
	await until(async () => (await aliases()).map(a => a.address).join() === '@' + name, 'only the catch all left', 60000);
	await expect(row(page, gridId, 'info@' + name)).toHaveCount(0)
});

test('maildomains: ⋮ Export offers the mailboxes as a CSV file', async ({neuralLink, page}) => {
	test.setTimeout(150000);
	await login(page, credentials('admin_'));

	const {d} = await createDomains(page, {d: {domain: 'export'}});

	await jmap(page, [['MailBox/set', {create: {m: {domainId: d.id, username: 'exported@' + domain('export'), password: 'e2e-Secret-1', active: true}}}, 'm']]);

	const app = await neuralLink.connectToApp('go'),
		  {detailId} = await openDomain(app, d.id);

	await page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: detailId})).click();
	await page.locator('.go-menu').getByText('Export', {exact: true}).click();

	const dialogId = await component(app, {className: 'GO.community.maildomains.view.MailboxExportDialog'}),
		  dialog   = page.locator('#' + dialogId);

	await dialog.locator('.go-dialog-buttons .neo-button', {hasText: 'Export'}).click();

	const link = dialog.locator('a[download]');

	await expect(link).toBeVisible({timeout: 90000});

	const csv = await (await page.request.get(await link.getAttribute('href'))).text();

	expect(csv).toContain('exported@' + domain('export'))
});

test('maildomains: the System settings card saves the mail host', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	const module = async () => (await jmap(page, [['Module/query', {filter: {package: 'community', name: 'maildomains'}}, 'q'],
			  ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'settings']}, 'g']]))[1][1].list[0],
		  before = await module(),
		  host   = `mx${stamp}.example`;

	try {
		const app      = await neuralLink.connectToApp('go'),
			  dialogId = await openSystemSettings(app),
			  saveId   = await settingsReady(app, dialogId, 90000),
			  panelId  = await openCard(page, app, dialogId, 'Mail domains', 'GO.community.maildomains.view.SystemSettingsPanel'),
			  input    = page.locator(`#${await component(app, {name: 'settings.mailHost'}, {rootId: panelId})} input`);

		await expect(input).toHaveValue(before.settings.mailHost || '');
		await input.fill(host);
		await page.locator('#' + saveId).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'System settings to close after save');
		await until(async () => (await module()).settings.mailHost === host, 'the saved mail host')
	} finally {
		await jmap(page, [['Module/set', {update: {[before.id]: {settings: {mailHost: before.settings.mailHost || ''}}}}, 's']])
	}
});

test('maildomains: the mailbox dialog checks the password, takes the quota in MB; the card searches, edits and deletes several', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const {d} = await createDomains(page, {d: {domain: 'box', defaultQuota: 0}}),
		  name = domain('box');

	await jmap(page, [['MailBox/set', {create: {o: {domainId: d.id, username: 'other@' + name, password: 'e2e-Secret-1', active: true}}}, 'm']]);

	const app = await neuralLink.connectToApp('go'),
		  {detailId} = await openDomain(app, d.id),
		  cardId = await component(app, {reference: 'mailboxes'}, {rootId: detailId}),
		  gridId = await component(app, {reference: 'grid'}, {rootId: cardId}),
		  addId  = await component(app, {reference: 'addButton'}, {rootId: cardId}),
		  boxes  = async () => (await jmap(page, [['MailBox/query', {filter: {domainId: d.id}}, 'q'],
			  ['MailBox/get', {'#ids': {resultOf: 'q', name: 'MailBox/query', path: '/ids'}, properties: ['id', 'username', 'quota', 'description']}, 'g']]))[1][1].list;

	await until(async () => !(await app.getComponent(addId, ['disabled'])).disabled, 'Add enabled');
	await page.locator('#' + addId).click();

	let dialogId = await component(app, {className: 'GO.community.maildomains.view.MailboxDialog'});

	const input  = async (name, tag = 'input') => page.locator(`#${await component(app, {name}, {rootId: dialogId})} ${tag}`),
		  ref    = async reference => page.locator(`#${await component(app, {reference}, {rootId: dialogId})} input`),
		  saveId = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	await expect(page.locator('#' + dialogId)).toContainText('@' + name);
	await (await input('username')).fill('new');
	await (await ref('password')).fill('e2e-Secret-1');
	await (await ref('passwordConfirm')).fill('e2e-Secret-2');
	await (await input('quota')).fill('5');
	await page.locator('#' + saveId).click();
	// refused: the passwords differ
	await expect(page.locator('#' + dialogId)).toContainText('The passwords do not match');
	expect((await boxes()).length).toBe(1);

	await (await ref('passwordConfirm')).fill('e2e-Secret-1');
	await page.locator('#' + saveId).click();

	const created = await until(async () => (await boxes()).find(b => b.username === 'new@' + name), 'the new mailbox', 60000);

	expect(created.quota).toBe(5 * 1024 * 1024);
	await expect(row(page, gridId, 'new@' + name)).toBeVisible();

	// edit (⋮ Edit): the user name without the domain and read only, the password may stay empty
	await row(page, gridId, 'new@' + name).locator('.go-md-row-menu').click();
	await page.locator('.go-menu').getByText('Edit', {exact: true}).click();
	dialogId = await component(app, {className: 'GO.community.maildomains.view.MailboxDialog'});

	const userId = await component(app, {name: 'username'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(userId, ['value'])).value === 'new', 'the user name without the domain');
	expect((await app.getComponent(userId, ['readOnly'])).readOnly).toBe(true);
	await expect(await input('quota')).toHaveValue('5');
	await (await input('description')).fill('Edited box');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await until(async () => (await boxes()).find(b => b.username === 'new@' + name)?.description === 'Edited box', 'the description saved');

	// the card's search
	await searchToolbar(page, app, addId, 'other');
	await expect(row(page, gridId, 'other@' + name)).toBeVisible();
	await expect(row(page, gridId, 'new@' + name)).toHaveCount(0);
	await searchToolbar(page, app, addId, '');
	await expect(row(page, gridId, 'new@' + name)).toBeVisible();

	// select both, Delete in the selection toolbar: asked, both gone, "No items to display"
	await row(page, gridId, 'new@' + name).click();
	await row(page, gridId, 'other@' + name).click({modifiers: ['ControlOrMeta']});

	const multiId = await component(app, {reference: 'multiSelectToolbar'}, {rootId: cardId});

	await page.locator(`#${multiId} .neo-button`).filter({hasText: 'delete'}).click();
	await confirm(app);
	await until(async () => !(await boxes()).length, 'both mailboxes deleted');
	await expect(page.locator('#' + await component(app, {reference: 'empty'}, {rootId: cardId}))).toBeVisible()
});
