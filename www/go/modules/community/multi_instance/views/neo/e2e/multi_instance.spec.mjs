import {component, credentials, ensureModule, expect, login, openModule, searchToolbar, test, until} from 'go-neo-e2e';

// Multi instance in neo (FEATURES.md of this folder): the instances list, its toolbar filters and search, the instance
// dialog and the site config download. A new instance needs its own database and /etc/groupoffice folder, which a
// card instance can't make (the server refuses every create): what the selected rows do (edit, log in, (de)activate,
// e-mail, delete) is in tests/multiInstance.test.mjs.

test.beforeEach(async ({baseURL}) => {
	await ensureModule(baseURL, 'community', 'multi_instance')
});

test('Multi instance: filters, search, the buttons a selection needs, the dialog and the site config', async ({context, neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'multi_instance'),
		  view   = page.locator('#' + viewId),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  filter = async () => (await app.getComponent(gridId, ['store.jmapFilter']))['store.jmapFilter'],
		  ref    = reference => component(app, {reference}, {rootId: viewId});

	// enabled instances only, with trials
	await until(async () => (await filter())?.enabled === true, 'the enabled filter');

	// nothing selected: the row buttons wait
	for (const reference of ['editButton', 'loginButton', 'activateButton', 'emailButton', 'deleteButton']) {
		expect((await app.getComponent(await ref(reference), ['disabled'])).disabled, reference).toBe(true)
	}

	// Show disabled: all; Show trials off: no trials
	await page.locator('#' + await ref('showDisabled')).click();
	await until(async () => (await filter())?.enabled === undefined, 'disabled ones shown');
	expect((await app.getComponent(await ref('showDisabled'), ['pressed'])).pressed).toBe(true);
	await page.locator('#' + await ref('showTrials')).click();
	await until(async () => (await filter())?.isTrial === false, 'no trials');
	await page.locator('#' + await ref('showTrials')).click();
	await until(async () => (await filter())?.isTrial === undefined, 'trials again');

	// ⋮ Download site config: the server's site config file
	const request = context.waitForEvent('request', request => request.url().includes('api/download.php?blob=community%2Fmulti_instance%2FsiteConfig'));
	await view.getByRole('button', {name: 'more_vert', exact: true}).first().click();
	await page.locator('.neo-menu-list:visible').getByText('Download site config', {exact: true}).click();
	// a new window that downloads the file
	const siteConfig = await request;
	expect(siteConfig.frame().page()).not.toBe(page);
	expect((await siteConfig.response())?.status()).toBe(200);

	// Add: the instance dialog; the modules come after the first save, the host name is required
	await view.locator('.neo-button').filter({has: page.locator('.go-icon', {hasText: 'add'})}).first().click();
	const dialogId = await until(() => component(app, {className: 'GO.community.multi_instance.view.InstanceDialog'}), 'the instance dialog'),
		  dialog   = page.locator('#' + dialogId),
		  hostId   = await component(app, {reference: 'hostname'}, {rootId: dialogId});

	expect((await app.getComponent(hostId, ['disabled', 'required']))).toMatchObject({disabled: false, required: true});
	await dialog.locator('.neo-tab-header-toolbar').getByText('Modules', {exact: true}).click();
	// the empty text is CSS content of this attribute (GridPanel.updateEmptyState())
	await expect(dialog.locator('[data-empty-text="Save the instance first"]')).toBeVisible();
	await app.callMethod(dialogId, 'close', [false]);

	// the search takes GO's "name: value" filters (last: the open search field covers the toolbar)
	await searchToolbar(page, app, await ref('editButton'), 'adminEmail: piet');
	await until(async () => /"adminEmail".*piet/.test(JSON.stringify((await filter())?.search)), 'the adminEmail filter');
});
