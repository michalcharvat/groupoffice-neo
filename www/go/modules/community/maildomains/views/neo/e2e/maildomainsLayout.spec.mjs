import {apiSession, cleanUp, component, credentials, expect, jmap, login, openModule, test, until} from 'go-neo-e2e';

// Layout v2 of the domain detail (field card `header`, view/domainFields.mjs), saved through the API as the layout
// editor does: a removed field and a field moved to an own card

const VIEW   = 'GO.community.maildomains.view.DomainDetail',
	  stamp  = Date.now(),
	  LAYOUT = {
		  order       : ['own-1', 'header'],
		  hiddenFields: ['totalQuota'],
		  cards       : {'own-1': {title: 'Usage', columns: 1, fields: ['sumUsedQuota']}}
	  };

// the instance's own layout of the detail, put back after the test; undefined: not read yet, nothing to restore
let original;

/** Saves the layout of the detail as admin */
async function saveLayout(baseURL, layout, read = false) {
	const admin = await apiSession(baseURL, credentials('admin_'));

	try {
		if (read) {
			const [[, state]] = await admin.call([['core/Webclient/getState', {}, 'g']]);
			original = state.viewLayouts[VIEW] || null
		}
		await admin.call([['core/Webclient/saveViewLayout', {viewKey: VIEW, layout}, 'r']])
	} finally {
		await admin.dispose()
	}
}

test.afterEach(async ({baseURL, page}) => {
	try {
		await cleanUp(page, 'MailDomain', 'domain', `e2e${stamp}`)
	} finally {
		original === undefined || await saveLayout(baseURL, original);
		original = undefined
	}
});

test('domain detail layout v2: a removed field and a field moved to an own card', async ({baseURL, neuralLink, page}) => {
	await saveLayout(baseURL, LAYOUT, true);
	await login(page, credentials('admin_'));

	const [[, {created: {d}}]] = await jmap(page, [['MailDomain/set', {create: {d: {
		domain: `e2e${stamp}layout.example`, description: 'Layout domain', active: true, transport: 'virtual', totalQuota: 2048
	}}}, 's']]);

	const app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'maildomains/' + d.id),
		  detailId = await component(app, {reference: 'detail'}, {rootId: viewId});

	await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(d.id), 'the domain in the detail');

	const header = page.locator('#' + await component(app, {reference: 'header'}, {rootId: detailId})),
		  own    = page.locator('#' + await component(app, {ownCard: true}, {rootId: detailId})),
		  labels = async locator => locator.locator('label').allTextContents();

	// the owner's name is a lookup: the card shows when it resolved
	await expect(header).toContainText(`e2e${stamp}layout.example`);
	await expect(header).toContainText('Layout domain');
	await until(async () => (await labels(header)).join() === 'User', 'the header without Quota and Used quota');
	// the owner (the admin who created it) resolved, not "Not found"
	await expect(header.locator('p', {hasText: 'User'})).not.toContainText('Not found');
	await expect(own.locator('.go-detail-card-header')).toContainText('Usage');
	expect(await labels(own)).toEqual(['Used quota']);
	expect((await own.boundingBox()).y).toBeLessThan((await header.boundingBox()).y)
});
