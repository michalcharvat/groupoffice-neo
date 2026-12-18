import {component, confirm, credentials, expect, jmap, login, openModule, records, routeTo, saveDialog, test, until} from 'go-neo-e2e';
import {cleanUpServer, create, customerTokens, modulePackage, serverModule, serverSettingsBackup, setServerSettings} from './mpHelpers.mjs';

// Marketplace server (docs/neo-test-coverage.md, card M07): the admin view with its Products, Releases, Customers,
// Entitlements, Activity and Settings tabs, as an administrator. Everything made carries the prefix and goes in
// afterEach; the Settings test puts the settings back.

const prefix = `mse2e${Date.now()}`;

// the admin's tests only: the module refuses the others
test.afterEach(({page}, {title}) => title.includes('without the module') || cleanUpServer(page, prefix));

/**
 * Opens the module and returns the ids of the view and its tab container
 * @param {Object} app
 * @returns {Promise<{viewId: String, tabsId: String}>}
 */
async function openMain(app) {
	const viewId = await openModule(app, 'marketplaceserver');

	return {viewId, tabsId: await component(app, {reference: 'tabs'}, {rootId: viewId})}
}

/**
 * Clicks a tab of the main view like a user and returns the id of its panel
 * @param {Object} page
 * @param {Object} app
 * @param {String} tabsId
 * @param {String} title
 * @param {String} reference
 */
async function openTab(page, app, tabsId, title, reference) {
	await page.locator(`#${tabsId} > .neo-tab-header-toolbar`).getByText(title, {exact: true}).click();
	return component(app, {reference}, {rootId: tabsId})
}

/**
 * The grid of an EntityList once its store holds a row with `text` in `field`
 * @param {Object} app
 * @param {String} listId
 * @returns {Promise<String>}
 */
async function gridOf(app, listId) {
	return component(app, {reference: 'grid'}, {rootId: listId})
}

/**
 * A visible grid row by its text
 * @param {Object} page
 * @param {String} gridId
 * @param {String} text
 */
function row(page, gridId, text) {
	return page.locator(`#${gridId} [role=row]:visible`, {hasText: text}).first()
}

/**
 * Opens a row's ⋮ and clicks its menu item `text`
 * @param {Object} page
 * @param {String} gridId
 * @param {String} rowText
 * @param {String} text
 */
async function rowMenu(page, gridId, rowText, text) {
	const r = row(page, gridId, rowText),
		  // the ⋮ sits in the locked columns' body, in the row this one owns
		  owns = await r.getAttribute('aria-owns');

	await r.hover();
	await (owns ? page.locator('#' + owns) : r).locator('.go-row-menu').click();
	await page.locator('.neo-menu-list:visible .neo-list-item', {hasText: text}).first().click()
}

/**
 * Waits until the grid's records match
 * @param {Object} app
 * @param {String} gridId
 * @param {Function} fn records → Boolean
 * @param {String} message
 */
function untilRecords(app, gridId, fn, message) {
	return until(async () => fn(await records(app, gridId)), message)
}

/**
 * Entities of the server by a property prefix
 * @param {Object} page
 * @param {String} entity
 * @param {String[]} properties the first one is matched
 * @param {Object} [filter={}]
 */
async function list(page, entity, properties, filter = {}) {
	const [, [, {list}]] = await jmap(page, [[entity + '/query', {filter}, 'q'],
		[entity + '/get', {'#ids': {resultOf: 'q', name: entity + '/query', path: '/ids'}, properties: ['id', ...properties]}, 'g']]);

	return list.filter(item => String(item[properties[0]] ?? '').startsWith(prefix))
}

test('marketplaceserver: products — Add a module and a collection of it, type filter, Edit, Delete', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go'),
		  {tabsId} = await openMain(app),
		  listId = await component(app, {reference: 'products'}, {rootId: tabsId}),
		  gridId = await gridOf(app, listId),
		  addId = await component(app, {reference: 'addButton'}, {rootId: listId}),
		  module = prefix + 'mod';

	// a module product: the dialog starts as an active module product in EUR
	await page.locator('#' + addId).click();

	const dialogId = await component(app, {className: 'GO.community.marketplaceserver.view.ProductDialog'}),
		  field = name => component(app, {name}, {rootId: dialogId});

	await until(async () => (await app.getComponent(await field('type'), ['value'])).value === 'module', 'type module');
	expect((await app.getComponent(await field('currency'), ['value'])).value).toBe('EUR');
	expect((await app.getComponent(await field('moduleName'), ['hidden'])).hidden).toBe(false);
	expect((await app.getComponent(await field('modules'), ['hidden'])).hidden).toBe(true);
	await saveDialog(app, 'GO.community.marketplaceserver.view.ProductDialog', {title: prefix + ' Module', moduleName: module, price: 12.5,
		description: 'Sold by the e2e test', stripePriceId: 'price_e2e', currency: 'USD', sortOrder: 4}, page);

	const [made] = await until(async () => {
		const found = await list(page, 'MarketplaceServerProduct', ['title', 'type', 'moduleName', 'price', 'currency', 'active', 'description', 'stripePriceId', 'sortOrder']);
		return found.length && found
	}, 'the product on the server');

	expect(made).toMatchObject({type: 'module', moduleName: module, price: 12.5, currency: 'USD', active: true,
		description: 'Sold by the e2e test', stripePriceId: 'price_e2e', sortOrder: 4});
	await untilRecords(app, gridId, rs => rs.some(r => r.title === prefix + ' Module'), 'the product in the grid');
	await expect(row(page, gridId, prefix + ' Module')).toContainText(/12[.,]50 USD/);

	// a collection: no module name, the other module products as member chips
	await page.locator('#' + addId).click();

	const collId = await component(app, {className: 'GO.community.marketplaceserver.view.ProductDialog'}),
		  modulesId = await component(app, {name: 'modules'}, {rootId: collId});

	await until(async () => (await app.getComponent(await component(app, {reference: 'saveButton'}, {rootId: collId}), ['disabled'])).disabled === false, 'the dialog ready');
	await app.callMethod(await component(app, {reference: 'form'}, {rootId: collId}), 'setValues', [{type: 'collection'}]);
	await until(async () => (await app.getComponent(modulesId, ['hidden'])).hidden === false, 'the member chips');
	expect((await app.getComponent(await component(app, {name: 'moduleName'}, {rootId: collId}), ['hidden'])).hidden).toBe(true);
	await until(async () => (await app.getComponent(modulesId, ['options'])).options?.some(o => o.value === module && o.text === prefix + ' Module'),
		'the module product as a member choice');
	await saveDialog(app, 'GO.community.marketplaceserver.view.ProductDialog', {title: prefix + ' Pack', modules: [module]}, page);

	const pack = await until(async () => (await list(page, 'MarketplaceServerProduct', ['title', 'type', 'modules'])).find(p => p.type === 'collection'), 'the collection');

	expect(pack.modules).toEqual([module]);

	// the type buttons: one pressed, the rows follow
	const typeButton = reference => component(app, {reference}, {rootId: listId});

	await page.locator('#' + await typeButton('typeCollection')).click();
	await untilRecords(app, gridId, rs => rs.some(r => r.title === prefix + ' Pack') && !rs.some(r => r.title === prefix + ' Module'), 'only collections');
	expect((await app.getComponent(await typeButton('typeCollection'), ['pressed'])).pressed).toBe(true);
	expect((await app.getComponent(await typeButton('typeAll'), ['pressed'])).pressed).toBe(false);
	await page.locator('#' + await typeButton('typeModule')).click();
	await untilRecords(app, gridId, rs => rs.some(r => r.title === prefix + ' Module') && !rs.some(r => r.title === prefix + ' Pack'), 'only modules');
	await page.locator('#' + await typeButton('typeAll')).click();
	await untilRecords(app, gridId, rs => rs.some(r => r.title === prefix + ' Pack') && rs.some(r => r.title === prefix + ' Module'), 'all products');

	// ⋮ Edit: an expired "available until" shows red in the grid
	await rowMenu(page, gridId, prefix + ' Module', 'Edit');
	await saveDialog(app, 'GO.community.marketplaceserver.view.ProductDialog', {availableUntil: '2020-01-31', active: false}, page);
	await until(async () => (await list(page, 'MarketplaceServerProduct', ['title', 'active', 'availableUntil'])).some(p => p.active === false && String(p.availableUntil).startsWith('2020-01-31')), 'the edited product');
	await expect(row(page, gridId, prefix + ' Module').locator('.go-status-danger, [class*=danger]').first()).toBeVisible();

	// ⋮ Delete asks first
	await rowMenu(page, gridId, prefix + ' Pack', 'Delete');
	await confirm(app);
	await until(async () => !(await list(page, 'MarketplaceServerProduct', ['title'])).some(p => p.title === prefix + ' Pack'), 'the collection deleted');
	await untilRecords(app, gridId, rs => !rs.some(r => r.title === prefix + ' Pack'), 'the collection gone from the grid')
});

test('marketplaceserver: releases — upload a package (changelog from it), Release new version, latest only, product dialog lists them', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const module = prefix + 'rel',
		  {p: productId} = await create(page, 'MarketplaceServerProduct', {p: {title: prefix + ' Released', type: 'module', moduleName: module, active: true}});

	const app = await neuralLink.connectToApp('go'),
		  {tabsId} = await openMain(app),
		  listId = await openTab(page, app, tabsId, 'Releases', 'releases'),
		  gridId = await gridOf(app, listId);

	/**
	 * Fills the open release dialog: version and a package; returns the dialog id
	 */
	const fillRelease = async (version, changelog, values = {}) => {
		const dialogId = await component(app, {className: 'GO.community.marketplaceserver.view.ReleaseDialog'}),
			  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
			  formId   = await component(app, {reference: 'form'}, {rootId: dialogId}),
			  logId    = await component(app, {reference: 'changelog'}, {rootId: dialogId}),
			  pkgId    = await component(app, {reference: 'package'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the release dialog ready');
		await app.callMethod(formId, 'setValues', [{version, ...values}]);
		await page.locator(`#${pkgId} input[type=file]`).setInputFiles({name: `${module}-${version}.zip`, mimeType: 'application/zip',
			buffer: modulePackage('mpe2e', module, changelog)});
		// an empty changelog is filled from the package's CHANGELOG.md
		await until(async () => (await app.getComponent(logId, ['value'])).value === changelog, 'the changelog from the package');
		return dialogId
	};

	// Add: the product, the branch, a package; the title follows the fields
	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: listId})).click();

	const firstId = await fillRelease('1.0.0', '1.0.0: first', {productId, goVersion: '26'});

	await until(async () => (await app.getComponent(firstId, ['title'])).title === `Release: [26] ${prefix} Released 1.0.0`, 'the release title');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: firstId})).click();
	await until(async () => !(await app.queryComponent({id: firstId}, ['id'])).length, 'the dialog to close');

	const releases = () => jmap(page, [['MarketplaceServerRelease/query', {filter: {productId, latest: false}}, 'q'],
		['MarketplaceServerRelease/get', {'#ids': {resultOf: 'q', name: 'MarketplaceServerRelease/query', path: '/ids'},
			properties: ['id', 'version', 'goVersion', 'changelog', 'active', 'moduleName', 'blobId']}, 'g']]).then(([, [, {list}]]) => list);

	const [first] = await until(async () => (await releases()).length === 1 && releases(), 'the release on the server');

	expect(first).toMatchObject({version: '1.0.0', goVersion: '26', changelog: '1.0.0: first', active: true, moduleName: module});
	expect(first.blobId).toBeTruthy();

	// ⋮ Release new version: a new release of the row's module and branch
	await untilRecords(app, gridId, rs => rs.some(r => r.version === '1.0.0' && r.moduleName === module), 'the release in the grid');
	await rowMenu(page, gridId, prefix + ' Released', 'Release new version');

	const secondId = await fillRelease('1.1.0', '1.1.0: second');

	expect((await app.getComponent(await component(app, {reference: 'goVersion'}, {rootId: secondId}), ['value'])).value).toBe('26');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: secondId})).click();
	await until(async () => !(await app.queryComponent({id: secondId}, ['id'])).length, 'the second dialog to close');
	await until(async () => (await releases()).length === 2, 'two releases on the server');

	// latest version only (pressed): one row per module and branch; off: every version
	const toggleId = await component(app, {reference: 'latestToggle'}, {rootId: listId}),
		  mine = rs => rs.filter(r => r.moduleName === module).map(r => r.version).sort();

	await untilRecords(app, gridId, rs => JSON.stringify(mine(rs)) === '["1.1.0"]', 'only the latest release');
	await page.locator('#' + toggleId).click();
	await untilRecords(app, gridId, rs => JSON.stringify(mine(rs)) === '["1.0.0","1.1.0"]', 'every release');
	expect((await app.getComponent(toggleId, ['text'])).text).toBe('Show all versions');

	// the product dialog of a module product lists its releases
	await app.callMethod(await gridOf(app, await component(app, {reference: 'products'}, {rootId: tabsId})), 'openDialog', [{entityId: productId}]);

	const productDialogId = await component(app, {className: 'GO.community.marketplaceserver.view.ProductDialog'}),
		  releasesId = await component(app, {reference: 'releases'}, {rootId: productDialogId});

	await until(async () => (await records(app, releasesId)).map(r => r.version).sort().join() === '1.0.0,1.1.0', 'the releases in the product dialog');
	expect((await app.getComponent(await component(app, {reference: 'releasesSet'}, {rootId: productDialogId}), ['hidden'])).hidden).toBe(false);
	await app.callMethod(productDialogId, 'close')
});

test('marketplaceserver: customers, entitlements and activity — Add, disable / enable, Issue token, grant, Revoke, Restore', async ({neuralLink, page}) => {
	test.setTimeout(150000);
	await login(page, credentials('admin_'));

	// a customer account is a user in the "Marketplace Customers" group (the server refuses others' enable switch)
	const [[, {ids: [groupId]}]] = await jmap(page, [['Group/query', {filter: {text: 'Marketplace Customers'}}, 'q']]),
		  {u: userId} = await create(page, 'User', {u: {username: prefix + 'cust', displayName: prefix + ' Customer',
			  email: prefix + 'cust@example.com', password: 'Tst-' + prefix + '-pw!', enabled: true, groups: [groupId]}}),
		  {p: productId} = await create(page, 'MarketplaceServerProduct', {p: {title: prefix + ' Granted', type: 'module',
			  moduleName: prefix + 'grant', active: true}}),
		  company = prefix + ' Co';

	const app = await neuralLink.connectToApp('go'),
		  {tabsId} = await openMain(app),
		  listId = await openTab(page, app, tabsId, 'Customers', 'customers'),
		  gridId = await gridOf(app, listId);

	// Add: a manual customer for the user, one seat, active
	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: listId})).click();

	const dialogId = await component(app, {className: 'GO.community.marketplaceserver.view.CustomerDialog'});

	await until(async () => (await app.getComponent(await component(app, {name: 'maxInstances'}, {rootId: dialogId}), ['value'])).value === 1, 'one seat by default');
	await saveDialog(app, 'GO.community.marketplaceserver.view.CustomerDialog', {userId, companyName: company}, page);

	const customer = async () => (await list(page, 'MarketplaceServerCustomer', ['companyName', 'userId', 'enabled', 'verifiedAt', 'maxInstances']))[0];
	const made = await until(customer, 'the customer on the server');

	expect(made).toMatchObject({userId: Number(userId), enabled: true, maxInstances: 1});
	await untilRecords(app, gridId, rs => rs.some(r => r.companyName === company), 'the customer in the grid');
	await expect(row(page, gridId, company)).toContainText('Active');

	// a saved customer's user is fixed
	await rowMenu(page, gridId, company, 'Edit');

	const editId = await component(app, {className: 'GO.community.marketplaceserver.view.CustomerDialog'});

	await until(async () => (await app.getComponent(await component(app, {reference: 'userId'}, {rootId: editId}), ['readOnly'])).readOnly === true, 'the user read only');
	await app.callMethod(editId, 'close');

	// ⋮ Disable account, then (never verified) Verify & enable
	await rowMenu(page, gridId, company, 'Disable account');
	await until(async () => (await customer()).enabled === false, 'the account disabled');
	await expect(row(page, gridId, company)).toContainText('Pending verification');
	// an account awaiting its first verification gets the e-mail again; the card's mail setup may refuse the
	// e-mail, then the server's reason shows instead (both say the server sent or tried to send it)
	await rowMenu(page, gridId, company, 'Resend verification e-mail');
	await expect(page.locator('.neo-toast', {hasText: /Verification e-mail sent\.|The verification e-mail could not be sent/}).first()).toBeVisible({timeout: 30000});
	await rowMenu(page, gridId, company, 'Verify & enable');
	await until(async () => (await customer()).enabled === true, 'the account enabled');

	// ⋮ Issue token: shown once in an alert, stored as a token of the customer
	await rowMenu(page, gridId, company, 'Issue token');

	const alertId = await component(app, {className: 'GO.view.ConfirmDialog'});

	await expect(page.locator('#' + alertId)).toContainText('It will not be shown again');
	expect((await page.locator(`#${alertId} pre`).innerText()).trim().length).toBeGreaterThan(20);
	await confirm(app);

	expect((await customerTokens(page, made.id)).length).toBe(1);

	// Entitlements: Add stays disabled until a customer is picked
	const panelId = await openTab(page, app, tabsId, 'Entitlements', 'entitlements'),
		  grantsId = await component(app, {reference: 'grantList'}, {rootId: panelId}),
		  grantGridId = await gridOf(app, grantsId),
		  westId = await component(app, {reference: 'west'}, {rootId: panelId}),
		  westGridId = await gridOf(app, westId),
		  grantAddId = await component(app, {reference: 'addButton'}, {rootId: grantsId});

	expect((await app.getComponent(grantAddId, ['disabled'])).disabled).toBe(true);
	await untilRecords(app, westGridId, rs => rs.some(r => r.companyName === company), 'the customer in the west list');
	await row(page, westGridId, company).click();
	await until(async () => (await app.getComponent(grantAddId, ['disabled'])).disabled === false, 'Add enabled');

	await page.locator('#' + grantAddId).click();

	const grantDialogId = await component(app, {className: 'GO.community.marketplaceserver.view.EntitlementDialog'});

	await until(async () => (await app.getComponent(grantDialogId, ['title'])).title === 'Entitlement: ' + company, 'the dialog titled with the customer');
	expect((await app.getComponent(await component(app, {name: 'bindingMode'}, {rootId: grantDialogId}), ['value'])).value).toBe('seats');
	await saveDialog(app, 'GO.community.marketplaceserver.view.EntitlementDialog', {productId}, page);

	const grant = async () => {
		const [, [, {list}]] = await jmap(page, [['MarketplaceServerEntitlement/query', {filter: {customerId: made.id}}, 'q'],
			['MarketplaceServerEntitlement/get', {'#ids': {resultOf: 'q', name: 'MarketplaceServerEntitlement/query', path: '/ids'},
				properties: ['id', 'productId', 'revokedAt', 'source', 'bindingMode']}, 'g']]);

		return list[0]
	};

	expect(await until(grant, 'the grant on the server')).toMatchObject({productId: Number(productId), revokedAt: null, bindingMode: 'seats'});
	await untilRecords(app, grantGridId, rs => rs.some(r => r.product?.title === prefix + ' Granted'), 'the grant in the list');

	// ⋮ Edit of a saved grant reads its customer for the title
	await rowMenu(page, grantGridId, prefix + ' Granted', 'Edit');

	const grantEditId = await component(app, {className: 'GO.community.marketplaceserver.view.EntitlementDialog'});

	await until(async () => (await app.getComponent(grantEditId, ['title'])).title === 'Entitlement: ' + company, 'the loaded grant titled with its customer');
	await saveDialog(app, 'GO.community.marketplaceserver.view.EntitlementDialog', {bindingMode: 'hostname', boundHostname: prefix + '.example'}, page);
	await until(async () => (await grant()).bindingMode === 'hostname', 'the grant bound to a host');

	// ⋮ Revoke asks, ⋮ Restore does not
	await rowMenu(page, grantGridId, prefix + ' Granted', 'Revoke');
	await confirm(app);
	await until(async () => (await grant()).revokedAt, 'the grant revoked');
	// the grid follows the server's push
	await expect(row(page, grantGridId, prefix + ' Granted')).toContainText('Revoked', {timeout: 20000});
	await rowMenu(page, grantGridId, prefix + ' Granted', 'Restore');
	await until(async () => (await grant()).revokedAt === null, 'the grant restored');

	// Activity: this week's rows of the customer, filtered by event type
	const activityId = await openTab(page, app, tabsId, 'Activity', 'activity'),
		  activityListId = await component(app, {reference: 'activityList'}, {rootId: activityId}),
		  activityGridId = await gridOf(app, activityListId),
		  customerComboId = await component(app, {reference: 'customer'}, {rootId: activityId}),
		  types = rs => rs.filter(r => String(r.customerId) === String(made.id)).map(r => r.type).sort().join();

	expect((await app.getComponent(await component(app, {reference: 'period'}, {rootId: activityId}), ['value'])).value).toBeTruthy();
	await app.setProperties(customerComboId, {value: made.id});
	await untilRecords(app, activityGridId, rs => rs.length && rs.every(r => String(r.customerId) === String(made.id)) && types(rs) === 'grant,restore,revoke',
		'the grant, revoke and restore rows of the customer');
	await page.locator('#' + await component(app, {reference: 'type-revoke'}, {rootId: activityId})).locator('.neo-checkbox-label').click();
	await untilRecords(app, activityGridId, rs => types(rs) === 'revoke' && rs.length === 1, 'only the revoke row');

	// a customer that leaves the west list (deleted) clears the licenses and disables Add again
	await openTab(page, app, tabsId, 'Customers', 'customers');
	await rowMenu(page, gridId, company, 'Delete');
	await confirm(app);
	await until(async () => !(await customer()), 'the customer deleted');
	await openTab(page, app, tabsId, 'Entitlements', 'entitlements');
	await until(async () => (await app.getComponent(grantAddId, ['disabled'])).disabled === true, 'Add disabled again');
	expect((await records(app, grantGridId)).length).toBe(0)
});

test('marketplaceserver: settings tab — loads, saves package, branches and seat days; Stripe fields only for Stripe', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const backup = await serverSettingsBackup(page);

	await setServerSettings(page, {...backup, packageName: prefix, supportedGoBranches: '25,26', seatActivityDays: 7, paymentGateway: ''});

	try {
		const app = await neuralLink.connectToApp('go'),
			  {tabsId} = await openMain(app),
			  panelId = await openTab(page, app, tabsId, 'Settings', 'settings'),
			  field = name => component(app, {name: 'settings.' + name}, {rootId: panelId}),
			  branchesId = await field('supportedGoBranches'),
			  stripeId = await component(app, {reference: 'stripeFields'}, {rootId: panelId});

		await until(async () => (await app.getComponent(await field('packageName'), ['value'])).value === prefix, 'the loaded package');
		expect((await app.getComponent(branchesId, ['value'])).value).toEqual(['25', '26']);
		expect((await app.getComponent(stripeId, ['hidden'])).hidden).toBe(true);

		// a branch chip by typing and Enter; a listed one is not added twice
		const input = page.locator(`#${branchesId} input`);

		await input.fill('27');
		await input.press('Enter');
		await input.fill('26');
		await input.press('Enter');
		await until(async () => JSON.stringify((await app.getComponent(branchesId, ['value'])).value) === '["25","26","27"]', 'the new branch chip');

		await page.locator(`#${await field('seatActivityDays')} input`).fill('9');

		// Stripe shows its secrets (write only: never sent back, an example as placeholder) and the webhook URL
		await app.setProperties(await field('paymentGateway'), {value: 'stripe'});
		await until(async () => (await app.getComponent(stripeId, ['hidden'])).hidden === false, 'the Stripe fields');
		await expect(page.locator('#' + await component(app, {reference: 'webhookHint'}, {rootId: panelId}))).toContainText('/api/page.php/community/marketplaceserver/paymentWebhook/stripe');
		expect((await app.getComponent(await field('stripeSecretKey'), ['value'])).value || '').toBe('');
		await app.setProperties(await field('paymentGateway'), {value: ''});
		await until(async () => (await app.getComponent(stripeId, ['hidden'])).hidden === true, 'the Stripe fields hidden again');

		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: panelId})).click();
		await expect(page.locator('.neo-toast', {hasText: 'Saved'})).toBeVisible();

		const {settings} = await serverModule(page);

		expect(settings).toMatchObject({packageName: prefix, supportedGoBranches: '25,26,27', paymentGateway: ''});
		expect(Number(settings.seatActivityDays)).toBe(9);
		// the secrets never reach the browser
		expect(settings.stripeSecretKey ?? null).toBeNull()
	} finally {
		await setServerSettings(page, backup)
	}
});

test('marketplaceserver: a user without the module\'s manage right gets no view', async ({neuralLink, page}) => {
	await login(page);

	const app = await neuralLink.connectToApp('go');

	expect(await routeTo(app, 'marketplaceserver')).toBeNull()
});
