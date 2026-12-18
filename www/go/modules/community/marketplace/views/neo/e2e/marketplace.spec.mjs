import {existsSync, readdirSync, rmSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {apiSession, component, confirm, credentials, expect, jmap, login, openSystemSettings, records, test, until} from 'go-neo-e2e';
import {openCard, settingsReady} from 'go-neo-e2e/settings';
import {cleanUpServer, create, customerTokens, modulePackage, serverSettingsBackup, setServerSettings, uploadBlob} from '../../../../marketplaceserver/views/neo/e2e/mpHelpers.mjs';

// Marketplace (docs/neo-test-coverage.md, card M07): System settings → Marketplace against the marketplace server
// of the same instance (its own catalogue over http://localhost:<port>, which the client allows for local hosts).
// The server publishes into package "mpe2e": downloads land in go/modules/mpe2e of the served checkout, which
// afterEach removes again together with the server's products, customers and users, the repositories and the
// installed module, and puts the server settings back.

const prefix  = `mpe2e${Date.now()}`,
	  PACKAGE = 'mpe2e',
	  // the served checkout (the spec runs from it on a card): where the downloads land
	  modulesDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..', PACKAGE);

let backup = null,
	// repositories there before the test: the teardown leaves them alone
	before = null;

test.beforeEach(async ({baseURL}) => {
	const admin = await apiSession(baseURL, credentials('admin_')),
		  [[, {ids}]] = await admin.call([['MarketplaceRepository/query', {}, 'q']]);

	before = new Set(ids.map(String))
});

test.afterEach(async ({page}) => {
	const [[, {ids}]] = await jmap(page, [['MarketplaceRepository/query', {}, 'q']]),
		  mine = before ? ids.filter(id => !before.has(String(id))) : [];

	mine.length && await jmap(page, [['MarketplaceRepository/set', {destroy: mine}, 'd']]);

	const [[, {ids: installed}]] = await jmap(page, [['Module/query', {filter: {package: PACKAGE}}, 'q']]),
		  [[, {list: modules}]] = installed.length ? await jmap(page, [['Module/get', {ids: installed, properties: ['id', 'name']}, 'g']]) : [[, {list: []}]];

	for (const {name} of modules.filter(m => m.name.startsWith(prefix))) {
		await jmap(page, [['Module/uninstall', {package: PACKAGE, name}, 'u']])
	}

	await cleanUpServer(page, prefix);
	backup && await setServerSettings(page, backup);

	if (existsSync(modulesDir)) {
		// the module folders and the download's backups (.marketplace_*) of this run
		readdirSync(modulesDir).filter(name => name.includes(prefix)).forEach(name => rmSync(resolve(modulesDir, name), {recursive: true, force: true}));
		readdirSync(modulesDir).length || rmSync(modulesDir, {recursive: true, force: true})
	}
});

/**
 * Opens System settings → Marketplace like a user
 * @returns {Promise<{dialogId: String, panelId: String}>}
 */
async function openMarketplace(page, app) {
	const dialogId = await openSystemSettings(app);

	await settingsReady(app, dialogId, 90000);
	return {dialogId, panelId: await openCard(page, app, dialogId, 'Marketplace', 'GO.community.marketplace.view.SystemSettingsPanel')}
}

/** clicks a component like a user */
async function click(page, id) {
	await page.locator('#' + id).click()
}

/** clicks the visible menu item `text` */
async function menuItem(page, text) {
	await page.locator('.neo-menu-list:visible .neo-list-item', {hasText: text}).first().click()
}

/** the toast with `text` */
function toast(page, text) {
	return expect(page.locator('.neo-toast', {hasText: text}).first()).toBeVisible({timeout: 20000})
}

test('marketplace: a repository — Register account, Log in fills the token, Save validates and pins the server, Edit, Delete', async ({neuralLink, page, baseURL}) => {
	test.setTimeout(150000);
	await login(page, credentials('admin_'));

	backup = await serverSettingsBackup(page);
	await setServerSettings(page, {packageName: PACKAGE, registrationEnabled: true});

	const app  = await neuralLink.connectToApp('go'),
		  port = new URL(baseURL).port,
		  url  = `http://localhost:${port}`,
		  // the server allows 5 register / login calls per client IP and hour: on go-cards the container's own name is a
		  // second client IP, so a rerun within the hour still passes
		  registerUrl = /^803\d$/.test(port) ? `http://go-cards:${port}` : url,
		  email = prefix + '@example.com',
		  password = 'Tst-' + prefix + '-pw!',
		  {panelId} = await openMarketplace(page, app);

	await expect(page).toHaveURL(/#systemsettings\/marketplace$/);

	// Add repository (administrators)
	await click(page, await component(app, {icon: 'add'}, {rootId: panelId}));

	const dialogId = await component(app, {className: 'GO.community.marketplace.view.RepositoryDialog'}),
		  ref = reference => component(app, {reference}, {rootId: dialogId}),
		  urlInput = page.locator(`#${await ref('url')} input`);

	expect((await app.getComponent(await ref('name'), ['readOnly'])).readOnly).toBe(true);
	expect((await app.getComponent(await ref('keyMismatch'), ['hidden'])).hidden).toBe(true);

	// Register account needs the URL first
	await page.locator(`#${dialogId} .neo-button`, {hasText: 'Register account'}).click();
	await toast(page, 'Enter the repository URL first.');

	await urlInput.fill(registerUrl);
	await page.locator(`#${dialogId} .neo-button`, {hasText: 'Register account'}).click();

	const registerId = await component(app, {className: 'GO.community.marketplace.view.RegisterWindow'}),
		  regField = async reference => page.locator(`#${await component(app, {reference}, {rootId: registerId})} input`);

	await (await regField('name')).fill(prefix + ' Buyer');
	await (await regField('email')).fill(email);
	await (await regField('password')).fill('short');
	await (await regField('companyName')).fill(prefix + ' Co');
	await page.locator(`#${registerId} .go-dialog-buttons .neo-button`, {hasText: 'Register account'}).click();
	// the typed password is too short: nothing sent
	await until(async () => (await app.getComponent(await component(app, {reference: 'password'}, {rootId: registerId}), ['error'])).error, 'the password length error');

	await (await regField('password')).fill(password);
	await page.locator(`#${registerId} .go-dialog-buttons .neo-button`, {hasText: 'Register account'}).click();

	const doneId = await component(app, {className: 'GO.view.ConfirmDialog'});

	await expect(page.locator('#' + doneId)).toContainText('Check your e-mail to verify your account');
	await confirm(app);
	await until(async () => !(await app.queryComponent({id: registerId}, ['id'])).length, 'the register window to close');

	// the server made a locked account and a customer; the vendor verifies it (what the e-mail link does)
	const [, [, {list: customers}]] = await jmap(page, [['MarketplaceServerCustomer/query', {filter: {}}, 'q'],
		['MarketplaceServerCustomer/get', {'#ids': {resultOf: 'q', name: 'MarketplaceServerCustomer/query', path: '/ids'}, properties: ['id', 'companyName', 'enabled']}, 'g']]);
	const customer = customers.find(c => c.companyName === prefix + ' Co');

	expect(customer?.enabled).toBe(false);
	await jmap(page, [['MarketplaceServerCustomer/setEnabled', {customerId: customer.id, enabled: true}, 'e']]);

	// Log in: the token goes into the dialog's token field
	await urlInput.fill(url);
	await page.locator(`#${dialogId} .neo-button`, {hasText: 'Log in'}).click();

	const loginId = await component(app, {className: 'GO.community.marketplace.view.LoginWindow'});

	await page.locator(`#${await component(app, {reference: 'email'}, {rootId: loginId})} input`).fill(email);
	await page.locator(`#${await component(app, {reference: 'password'}, {rootId: loginId})} input`).fill(password);
	await page.locator(`#${loginId} .go-dialog-buttons .neo-button`, {hasText: 'Log in'}).click();
	await until(async () => !(await app.queryComponent({id: loginId}, ['id'])).length, 'the login window to close');
	await until(async () => ((await app.getComponent(await ref('token'), ['value'])).value || '').length > 20, 'the token in the dialog');

	// Save asks validate first (the name comes from the server), then the server pins package and key
	await click(page, await ref('saveButton'));
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the repository dialog to close');

	const repo = await until(async () => {
		const [, [, {list}]] = await jmap(page, [['MarketplaceRepository/query', {}, 'q'],
			['MarketplaceRepository/get', {'#ids': {resultOf: 'q', name: 'MarketplaceRepository/query', path: '/ids'},
				properties: ['id', 'name', 'url', 'tokenConfigured', 'package', 'keyMismatch']}, 'g']]);

		return list.find(r => r.url === url)
	}, 'the repository on the server');

	expect(repo).toMatchObject({tokenConfigured: true, package: PACKAGE, keyMismatch: false});
	expect(repo.name).toBeTruthy();
	// the token is write only: not even a get without properties returns it
	const [[, {list: [full]}]] = await jmap(page, [['MarketplaceRepository/get', {ids: [repo.id]}, 'g']]);

	expect('token' in full, 'the token in MarketplaceRepository/get').toBe(false);

	// the push adds its section, titled with the server's name
	const sectionId = await until(async () => (await app.queryComponent({className: 'GO.community.marketplace.view.RepositorySection'}, ['id', 'repo']))
		.find(s => String(s.properties.repo?.id) === String(repo.id))?.id, 'the new section', 60000);

	await expect(page.locator('#' + sectionId)).toContainText(repo.name);

	// ⚙ Edit: a new address needs the token again
	await click(page, await component(app, {reference: 'gear'}, {rootId: sectionId}));
	await menuItem(page, 'Edit');

	const editId = await component(app, {className: 'GO.community.marketplace.view.RepositoryDialog'}),
		  editUrl = await component(app, {reference: 'url'}, {rootId: editId}),
		  editSave = await component(app, {reference: 'saveButton'}, {rootId: editId});

	await until(async () => (await app.getComponent(editUrl, ['value'])).value === url, 'the loaded URL');
	expect((await app.getComponent(await component(app, {reference: 'name'}, {rootId: editId}), ['value'])).value).toBe(repo.name);
	await page.locator(`#${editUrl} input`).fill(url + '/other');
	await click(page, editSave);
	await until(async () => (await app.getComponent(await component(app, {reference: 'token'}, {rootId: editId}), ['error'])).error === 'Enter the API token for the new address.', 'the token error');
	await page.locator(`#${editUrl} input`).fill(url);
	await app.callMethod(editId, 'close');
	await until(async () => !(await app.queryComponent({id: editId}, ['id'])).length, 'the edit dialog to close');

	// ⚙ Delete asks; the push removes the section
	await click(page, await component(app, {reference: 'gear'}, {rootId: sectionId}));
	await menuItem(page, 'Delete');
	await confirm(app);
	await until(async () => {
		const [[, {ids}]] = await jmap(page, [['MarketplaceRepository/query', {}, 'q']]);
		return !ids.map(String).includes(String(repo.id))
	}, 'the repository deleted');
	await until(async () => !(await app.queryComponent({id: sectionId}, ['id'])).length, 'the section gone');

	// without repositories the card says how to start
	const [[, {ids: left}]] = await jmap(page, [['MarketplaceRepository/query', {}, 'q']]);

	await until(async () => (await app.getComponent(await component(app, {reference: 'empty'}, {rootId: panelId}), ['hidden'])).hidden === left.length > 0,
		'the empty notice only without repositories')
});

test('marketplace: the catalogue — rows and actions, Download, Install, Update all, Buy, Changelog, filters, cards, upgrade readiness, My account, errors', async ({neuralLink, page, baseURL}) => {
	test.setTimeout(240000);
	await login(page, credentials('admin_'));

	backup = await serverSettingsBackup(page);
	// no payment provider: Buy says online payment is not available
	await setServerSettings(page, {packageName: PACKAGE, supportedGoBranches: '26,27,28', registrationEnabled: false, paymentGateway: ''});

	// the vendor: a free module (builds for 26 and 27), a paid one and a free collection of the free one
	const free = prefix + 'free',
		  paid = prefix + 'paid',
		  release = async (productId, moduleName, goVersion, version, changelog) => create(page, 'MarketplaceServerRelease', {r: {
			  productId, moduleName, goVersion, version, changelog, active: true, publishedAt: new Date().toISOString().slice(0, 19),
			  blobId: await uploadBlob(page, `${moduleName}-${version}.zip`, modulePackage(PACKAGE, moduleName, changelog))}}),
		  products = await create(page, 'MarketplaceServerProduct', {
			  f: {title: prefix + ' Free', type: 'module', moduleName: free, description: 'Free module', active: true, sortOrder: 1},
			  p: {title: prefix + ' Paid', type: 'module', moduleName: paid, price: 10, currency: 'EUR', active: true, sortOrder: 2},
			  c: {title: prefix + ' Pack', type: 'collection', modules: [free], active: true, sortOrder: 3}
		  });

	await release(products.f, free, '26', '1.0.0', 'Free 1.0.0');
	await release(products.f, free, '27', '1.0.0', 'Free 1.0.0 for 27');
	await release(products.p, paid, '26', '2.0.0', 'Paid 2.0.0');

	// a customer with a token, and the repository of this server
	const [[, {ids: [groupId]}]] = await jmap(page, [['Group/query', {filter: {text: 'Marketplace Customers'}}, 'q']]),
		  {u: userId} = await create(page, 'User', {u: {username: prefix + 'cust', displayName: prefix + ' Customer',
			  email: prefix + 'cust@example.com', password: 'Tst-' + prefix + '-pw!', enabled: true, groups: [groupId]}}),
		  {c: customerId} = await create(page, 'MarketplaceServerCustomer', {c: {userId, companyName: prefix + ' Co', enabled: true}}),
		  [[, {token}]] = await jmap(page, [['MarketplaceServerApiToken/issue', {customerId}, 't']]),
		  url = `http://localhost:${new URL(baseURL).port}`,
		  {r: repoId} = await create(page, 'MarketplaceRepository', {r: {url, token}});

	const app = await neuralLink.connectToApp('go');
	let {dialogId, panelId} = await openMarketplace(page, app);

	const section = async () => until(async () => (await app.queryComponent({className: 'GO.community.marketplace.view.RepositorySection'}, ['id', 'repo', 'mounted']))
		.find(s => s.properties.mounted && String(s.properties.repo?.id) === repoId)?.id, 'the section of the repository');

	let sectionId = await section(),
		catalogId = await component(app, {reference: 'catalog'}, {rootId: sectionId}),
		gridId = await component(app, {reference: 'grid'}, {rootId: catalogId});

	const rows = async () => Object.fromEntries((await records(app, gridId)).filter(r => r.title.startsWith(prefix)).map(r => [r.title.slice(prefix.length + 1), r])),
		  untilRows = (fn, message) => until(async () => fn(await rows()), message),
		  row = title => page.locator(`#${gridId} [role=row]:visible`, {hasText: prefix + ' ' + title}).first(),
		  rowAction = async (title, text) => {
			  // the ⋮ sits in the locked columns' body, in the row this one owns
			  const owns = await row(title).getAttribute('aria-owns');
			  await (owns ? page.locator('#' + owns) : row(title)).locator('.go-row-action').click();
			  await menuItem(page, text)
		  },
		  button = icon => component(app, {icon}, {rootId: panelId}),
		  ref = reference => component(app, {reference}, {rootId: panelId});

	// the table (a failed run may have left the cards chosen)
	await click(page, await ref('view-table'));
	await until(async () => (await app.getComponent(gridId, ['hidden'])).hidden === false, 'the table');

	// the rows: state, actions and cells
	let r = await untilRows(r => r.Free && r.Paid && r.Pack && r, 'the catalogue rows');

	expect([r.Free.state, r.Free.actions]).toEqual(['free', ['download', 'changelog']]);
	expect([r.Paid.state, r.Paid.actions]).toEqual(['buy', ['buy', 'changelog']]);
	expect([r.Pack.state, r.Pack.actions, r.Pack.type]).toEqual(['free', ['downloadCollection'], 'collection']);
	await expect(row('Free')).toContainText('Free');
	await expect(row('Free')).toContainText('1.0.0');
	await expect(row('Paid')).toContainText(/10[.,]00 EUR/);
	for (const branch of ['26', '27', '28']) {
		await expect(row('Free')).toContainText(branch)
	}

	// Changelog: the release's text in a window
	await rowAction('Paid', 'Changelog');

	const textId = await component(app, {className: 'GO.TextWindow'});

	await expect(page.locator('#' + textId)).toContainText('Paid 2.0.0');
	await app.callMethod(textId, 'close');

	// Buy: the vendor has no payment gateway, its message shows
	await rowAction('Paid', 'Buy');
	await toast(page, 'Online payment is not available');

	// Download: the files land in go/modules/mpe2e, the row is "installed" and offers Install
	await rowAction('Free', 'Download');
	await toast(page, `The module ${free} was downloaded`);
	r = await untilRows(r => r.Free?.installedVersion === '1.0.0' && r, 'the downloaded module');
	expect([r.Free.state, r.Free.actions]).toEqual(['installed', ['download', 'install', 'changelog']]);
	expect(existsSync(resolve(modulesDir, free, 'Module.php')), 'the module files on disk').toBe(true);

	// Install: the module is registered, its group permissions open, Install is gone
	await rowAction('Free', 'Install');

	const rightsId = await component(app, {className: 'GO.modules.GroupRights'});

	await toast(page, 'was installed');
	await app.callMethod(rightsId, 'close');
	const [[, {ids: installed}]] = await jmap(page, [['Module/query', {filter: {package: PACKAGE, name: free}}, 'q']]);
	expect(installed.length).toBe(1);
	await untilRows(r => JSON.stringify(r.Free?.actions) === '["download","changelog"]', 'no Install after installing');

	// a newer build: Refresh shows the update in the row, the section title and the toolbar
	await release(products.f, free, '26', '1.1.0', 'Free 1.1.0');
	await click(page, await button('refresh'));
	r = await untilRows(r => r.Free?.state === 'update' && r, 'the update');
	await expect(row('Free')).toContainText('1.0.0');
	await until(async () => String((await app.getComponent(await ref('updates'), ['html'])).html).includes('1 updates'), 'the toolbar update chip');
	await expect(page.locator('#' + sectionId)).toContainText('1 updates');

	// Update all asks, downloads, reads the catalogue again
	await click(page, await button('get_app'));

	const askId = await component(app, {className: 'GO.view.ConfirmDialog'});

	await expect(page.locator('#' + askId)).toContainText('Download 1 available updates now?');
	await confirm(app);
	await toast(page, 'All updates downloaded');
	await untilRows(r => r.Free?.installedVersion === '1.1.0' && r.Free.state === 'installed', 'the updated module');
	await until(async () => !(await app.getComponent(await ref('updates'), ['html'])).html, 'the toolbar chip gone');

	// nothing left to update: Update all says so
	await click(page, await button('get_app'));
	await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'}))).toContainText('All installed modules are up to date.');
	await confirm(app);

	// Download all of the collection: its member modules one by one
	await rowAction('Pack', 'Download all');
	await toast(page, `The collection ${prefix} Pack was downloaded`);

	// type and "My modules" filters, in every section
	const shown = async () => Object.keys(await rows()).sort().join();

	await click(page, await ref('type-collection'));
	await until(async () => await shown() === 'Pack', 'only the collection');
	expect((await app.getComponent(await ref('type-collection'), ['pressed'])).pressed).toBe(true);
	await click(page, await ref('type-module'));
	await until(async () => await shown() === 'Free,Paid', 'only modules');
	await click(page, await ref('type-all'));
	await until(async () => await shown() === 'Free,Pack,Paid', 'every row');
	// owned (a free collection whose modules are all licensed counts) or downloaded
	const mineOnly = Object.entries(await rows()).filter(([, x]) => x.owned || x.installedVersion).map(([k]) => k).sort().join();

	expect(mineOnly).toContain('Free');
	expect(mineOnly).not.toContain('Paid');
	await click(page, await ref('ownedButton'));
	await until(async () => await shown() === mineOnly, 'only owned or downloaded rows');
	expect((await app.getComponent(await ref('ownedButton'), ['pressed'])).pressed).toBe(true);
	await click(page, await ref('ownedButton'));
	await until(async () => await shown() === 'Free,Pack,Paid', 'every row again');

	// cards: the same rows as tiles with a ⋮; the choice is kept
	const cardsId = await component(app, {reference: 'cards'}, {rootId: catalogId});

	await click(page, await ref('view-cards'));
	await until(async () => (await app.getComponent(gridId, ['hidden'])).hidden && !(await app.getComponent(cardsId, ['hidden'])).hidden, 'the cards');
	await expect(page.locator(`#${cardsId} .go-module-tile`, {hasText: prefix + ' Paid'})).toContainText(/10[.,]00 EUR/);
	await page.locator(`#${cardsId} .go-module-tile`, {hasText: prefix + ' Paid'}).locator('[data-action=menu]').click();
	await expect(page.locator('.neo-menu-list:visible .neo-list-item', {hasText: 'Buy'})).toBeVisible();
	await page.keyboard.press('Escape');

	await app.callMethod(dialogId, 'close');
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'System settings to close');
	({dialogId, panelId} = await openMarketplace(page, app));
	sectionId = await section();
	catalogId = await component(app, {reference: 'catalog'}, {rootId: sectionId});
	gridId = await component(app, {reference: 'grid'}, {rootId: catalogId});
	await until(async () => (await app.getComponent(await ref('view-cards'), ['pressed'])).pressed, 'the cards kept');
	expect((await app.getComponent(gridId, ['hidden'])).hidden).toBe(true);
	await click(page, await ref('view-table'));
	await until(async () => (await app.getComponent(gridId, ['hidden'])).hidden === false, 'the table again');

	// Upgrade readiness: the next published branch first, a branch without a build in red
	await click(page, await button('system_update_alt'));

	const readyId = await component(app, {className: 'GO.community.marketplace.view.UpgradeReadinessWindow'}),
		  branchId = await component(app, {reference: 'branch'}, {rootId: readyId}),
		  summaryId = await component(app, {reference: 'summary'}, {rootId: readyId}),
		  readyGridId = await component(app, {reference: 'grid'}, {rootId: readyId}),
		  mineReady = async () => (await records(app, readyGridId)).filter(x => x.title.startsWith(prefix));

	expect((await app.getComponent(branchId, ['value'])).value).toBe('27');
	expect((await app.getComponent(summaryId, ['text'])).text).toMatch(/of \d+ modules ready for Group-Office 27/);
	expect((await mineReady()).map(x => [x.title, x.installed, x.version])).toEqual([[prefix + ' Free', '1.1.0', '1.0.0']]);
	await app.setProperties(branchId, {value: '28'});
	await until(async () => (await mineReady())[0]?.version === null, 'no build for 28');
	expect((await app.getComponent(summaryId, ['type'])).type).toBe('warning');
	await expect(page.locator('#' + readyGridId)).toContainText('No build yet');
	await app.callMethod(readyId, 'close');

	// a grant for the paid module: ⚙ Refresh licenses, then it is owned with its expiry; My account lists it
	await create(page, 'MarketplaceServerEntitlement', {e: {customerId, productId: products.p, expiresAt: '2099-01-31', source: 'manual'}});
	await click(page, await component(app, {reference: 'gear'}, {rootId: sectionId}));
	await menuItem(page, 'Refresh licenses');
	r = await untilRows(r => r.Paid?.state === 'ownedNotDownloaded' && r, 'the paid module owned');
	expect(r.Paid.actions).toEqual(['download', 'changelog']);
	await expect(row('Paid')).toContainText('Expires');

	await click(page, await component(app, {reference: 'gear'}, {rootId: sectionId}));
	await menuItem(page, 'My account');

	const accountId = await component(app, {className: 'GO.community.marketplace.view.AccountWindow'});

	expect((await app.getComponent(accountId, ['title'])).title).toBe(`My account — ${prefix} Co`);
	expect((await records(app, await component(app, {reference: 'grid'}, {rootId: accountId}))).map(e => [e.product, e.expired]))
		// the downloaded free module is listed too
		.toContainEqual([prefix + ' Paid', false]);
	await app.callMethod(accountId, 'close');

	// the vendor revokes the token: the section shows the error with Refresh and Edit; Refresh licenses offers Edit
	const tokens = await customerTokens(page, customerId);

	await jmap(page, [['MarketplaceServerApiToken/set', {destroy: tokens}, 'd']]);
	await click(page, await component(app, {reference: 'gear'}, {rootId: sectionId}));
	await menuItem(page, 'Refresh');

	const errorBoxId = await component(app, {reference: 'errorBox'}, {rootId: sectionId});

	await until(async () => (await app.getComponent(errorBoxId, ['hidden'])).hidden === false, 'the error box');
	expect((await app.getComponent(catalogId, ['hidden'])).hidden).toBe(true);
	expect((await app.getComponent(await component(app, {reference: 'errorText'}, {rootId: sectionId}), ['text'])).text).toBeTruthy();
	expect((await app.getComponent(await component(app, {reference: 'errorEdit'}, {rootId: sectionId}), ['hidden'])).hidden).toBe(false);

	await click(page, await component(app, {reference: 'gear'}, {rootId: sectionId}));
	await menuItem(page, 'Refresh licenses');
	await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'}))).toContainText('Open it to re-enter the API token and re-confirm?');
	await confirm(app, false);

	// Update all and the Upgrade readiness leave out a repository whose catalogue failed and name it
	await click(page, await button('get_app'));
	await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'}))).toContainText('Not included, could not be loaded');
	await confirm(app);
	await click(page, await button('system_update_alt'));
	await toast(page, 'Not included, could not be loaded');
	// with no catalogue read there is no branch to check
	await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'}))).toContainText('has not published any Group-Office versions yet');
	await confirm(app)
});
