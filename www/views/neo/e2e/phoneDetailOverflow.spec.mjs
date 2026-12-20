import {cleanUp, component, credentials, expect, jmap, login, openModule, routeTo, test, until} from './neuralLink.mjs';

// A GO.detail.Panel toolbar on a phone: the buttons that don't fit go to the detail's own ⋮ (More), listed above its
// items, so the toolbar shows one ⋮ and nothing runs off the right edge (src/toolbar/overflow.mjs). amd crew, when the
// card mounts amd: its member detail (five Add buttons) and the empty PMS - Reports grid as a phone list.

const name = `e2e detail overflow ${Date.now()}`;

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

/**
 * The detail's toolbar: one ⋮ (the detail's More), at least one moved button, nothing past the right edge
 */
async function expectOneMoreMenu(page, app, detailId) {
	const toolbarId = await component(app, {reference: 'toolbar'}, {rootId: detailId}),
		  toolbar   = page.locator('#' + toolbarId),
		  more      = page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: detailId}));

	await expect(toolbar.locator('> .go-tb-overflowed')).not.toHaveCount(0);
	await expect(more).toBeVisible();
	await expect(toolbar.locator('> .go-tb-overflow-button:visible')).toHaveCount(0);
	expect(await toolbar.evaluate(el => el.scrollWidth <= el.clientWidth), 'the toolbar fits the phone').toBe(true);

	return {toolbar, more}
}

test('notes: the detail toolbar overflows into the detail\'s own ⋮, moved buttons first', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  detail = await component(app, {reference: 'detail'}, {rootId: viewId}),
		  [[, {ids: [noteBookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
		  [[, {created}]] = await jmap(page, [['Note/set', {create: {a: {name, noteBookId, content: '<p>a</p>'}}}, 's']]);

	try {
		await routeTo(app, 'notes/note/' + created.a.id);
		await until(async () => String((await app.getComponent(detail, ['record'])).record?.id) === String(created.a.id), 'the note in the detail');

		// an item that has to stay and takes most of the row (sf InstanceDetail's title): the buttons move
		const toolbarId = await component(app, {reference: 'toolbar'}, {rootId: detail});

		await app.callMethod(toolbarId, 'insert', [1, {ntype: 'component', flex: 'none', width: 250, html: name}]);

		const {toolbar, more} = await expectOneMoreMenu(page, app, detail);

		await expect(toolbar.locator('> .go-tb-overflowed').first()).toBeHidden();
		await more.tap();

		const menu = page.locator('.go-menu:visible');

		await expect(menu.getByText('Print', {exact: true})).toBeVisible();
		const texts = await menu.locator('li').allInnerTexts();

		// the moved buttons above the detail's own items, one separator between
		expect(texts.findIndex(text => text.includes('Edit'))).toBeLessThan(texts.findIndex(text => text.includes('Print')));

		// a moved button runs from the menu: Edit opens the note
		await menu.getByText('Edit', {exact: true}).tap();
		await component(app, {className: 'GO.community.notes.view.NoteDialog'});
	} finally {
		await cleanUp(page, 'Note', 'name', name)
	}
});

test('amd crew: the member detail toolbar fits, the empty PMS - Reports grid is a phone list', async ({neuralLink, page}) => {
	test.setTimeout(60000);
	await login(page, credentials('admin_'));

	const {capabilities = {}} = await (await page.request.get('/api/jmap.php')).json();

	test.skip(!Object.keys(capabilities).some(key => /:crew$/.test(key)), 'needs amd crew mounted (NEO_E2E_MODULES / the card\'s amd)');

	const [[, company]] = await jmap(page, [['AmdFleetCompany/set', {create: {c: {name}}}, 'c']]),
		  companyId = company.created.c.id,
		  [[, {created, notCreated}]] = await jmap(page, [['AmdCrewMember/set', {create: {m: {firstName: 'Neo', lastName: name, companyId}}}, 'm']]);

	expect(notCreated, 'the member').toBeFalsy();

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'crew');

		await app.setRoute('crew/amdcrewmember/' + created.m.id, (await app.getComponent(viewId, ['windowId'])).windowId);

		const detailId = await component(app, {className: 'GO.amd.crew.view.MemberDetail'}, {rootId: viewId});

		await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(created.m.id), 'the member in the detail');

		const {more} = await expectOneMoreMenu(page, app, detailId);

		await more.tap();
		await expect(page.locator('.go-menu:visible').getByText('Add Certificate', {exact: true})).toBeVisible();
		await expect(page.locator('.go-menu:visible').getByText('Download CV')).toBeVisible();

		// the moved Add from file (an UploadButton) opens the file chooser from the menu
		const chooser = page.waitForEvent('filechooser', {timeout: 10000});

		await page.locator('.go-menu:visible').getByText('Add Certificate From File').tap();
		expect((await chooser).isMultiple()).toBe(false);
		await page.keyboard.press('Escape');

		// a new member never was on a job: the phone list's empty state, no desktop column header
		const card = await component(app, {reference: 'jobReports'}, {rootId: detailId}),
			  grid = page.locator('#' + await component(app, {reference: 'grid'}, {rootId: card}));

		await grid.scrollIntoViewIfNeeded();
		await expect(grid).toHaveClass(/go-grid-phone/);
		// the empty text is the grid's ::before/::after (data-empty-text, GO.grid.GridPanel)
		await expect(grid).toHaveClass(/go-grid-empty/);
		await expect(grid).toHaveAttribute('data-empty-text', 'Member was never assigned');
		await expect(grid.locator('.neo-grid-header-toolbar:visible')).toHaveCount(0);
		await page.screenshot({path: test.info().outputPath('crew-detail-phone.png')})
	} finally {
		await jmap(page, [['AmdCrewMember/set', {destroy: [created.m.id]}, 'd'], ['AmdFleetCompany/set', {destroy: [companyId]}, 'c']])
	}
});
