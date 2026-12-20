import {cleanUp, component, expect, jmap, login, openModule, routeTo, test, until} from './neuralLink.mjs';

// GO.modules.ModulePanel owns phone navigation: the module root route shows the list again (also when a module
// overrides onUnknownRoute()), and the detail's toolbar has the back button, which also puts the module root in
// the address, so a reload or the browser's Back does not show the record again. Email: emailPhoneBack.spec.mjs.

const name = `e2e phone back ${Date.now()}`;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Contact', 'name', name);
	await cleanUp(page, 'Note', 'name', name)
});

/**
 * Opens the module, creates a record by JMAP and returns the locators of the list and the detail
 */
async function setUp(page, neuralLink, module, create) {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, module),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  detail = await component(app, {reference: 'detail'}, {rootId: viewId}),
		  id     = String(await create());

	return {app, viewId, gridId, detail, id, grid: page.locator('#' + gridId), shown: page.locator('#' + detail)}
}

const modules = {
	addressbook: {
		route : id => 'addressbook/contact/' + id,
		create: async page => {
			const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
				  [[, {created}]] = await jmap(page, [['Contact/set', {create: {a: {firstName: name, name, addressBookId}}}, 's']]);

			return created.a.id
		}
	},
	notes: {
		route : id => 'notes/note/' + id,
		create: async page => {
			const [[, {ids: [noteBookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]),
				  [[, {created}]] = await jmap(page, [['Note/set', {create: {a: {name, noteBookId, content: '<p>a</p>'}}}, 's']]);

			return created.a.id
		}
	}
};

test.describe('phone', () => {
	test.use({viewport: {width: 390, height: 844}, hasTouch: true});

	for (const [module, {route, create}] of Object.entries(modules)) {
		test(`${module} on a phone: the browser's Back from a record shows the list`, async ({neuralLink, page}) => {
			const {app, detail, id, grid, shown} = await setUp(page, neuralLink, module, () => create(page));

			await routeTo(app, route(id));
			await until(async () => String((await app.getComponent(detail, ['record'])).record?.id) === id, 'the record in the detail');
			await expect(shown).toBeVisible();
			await expect(grid).toBeHidden();

			await page.goBack();
			await expect(page).toHaveURL(new RegExp(`#${module}$`));
			await expect(grid).toBeVisible();
			await expect(shown).toBeHidden()
		});

		test(`${module} on a phone: the detail's one back button shows the list and the module root`, async ({neuralLink, page}) => {
			const {app, detail, id, grid, shown} = await setUp(page, neuralLink, module, () => create(page));

			await routeTo(app, route(id));
			await until(async () => String((await app.getComponent(detail, ['record'])).record?.id) === id, 'the record in the detail');

			// ModulePanel put it there; a module's own one is not added twice
			const back = shown.locator('.go-show-center');

			await expect(back).toHaveCount(1);
			await back.click();
			await expect(grid).toBeVisible();
			await expect(shown).toBeHidden();
			await expect(page).toHaveURL(new RegExp(`#${module}$`));

			// a reload keeps the list: the address still names the module root after it
			await page.reload();
			await expect(page).toHaveURL(new RegExp(`#${module}$`));
			const app2 = await neuralLink.connectToApp('go'),
				  view = await openModule(app2, module);

			expect(view).toBeTruthy();
			await expect(page.locator('#' + await component(app2, {reference: 'grid'}, {rootId: view}))).toBeVisible()
		});
	}
	test('notes on a phone: the back button stays when the detail toolbar overflows', async ({neuralLink, page}) => {
		const {app, detail, id, shown} = await setUp(page, neuralLink, 'notes', () => modules.notes.create(page));

		await routeTo(app, modules.notes.route(id));
		await until(async () => String((await app.getComponent(detail, ['record'])).record?.id) === id, 'the record in the detail');

		// an item that has to stay and takes the whole row: every movable button goes to ⋮ (sf InstanceDetail's title)
		const toolbarId = await component(app, {reference: 'toolbar'}, {rootId: detail}),
			  toolbar   = page.locator('#' + toolbarId),
			  back      = toolbar.locator('> .go-show-center');

		await app.callMethod(toolbarId, 'insert', [1, {ntype: 'component', cls: ['e2e-wide'], flex: 'none', width: 400, html: name}]);
		// the detail's own ⋮ takes the moved buttons (phoneDetailOverflow.spec.mjs)
		await expect(page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: detail}))).toBeVisible();
		await expect(toolbar.locator('> .go-tb-overflowed')).not.toHaveCount(0);
		await expect(back).toBeVisible();
		await expect(back).not.toHaveClass(/go-tb-overflowed/);

		await back.tap();
		await expect(shown).toBeHidden();
		await expect(page).toHaveURL(/#notes$/)
	});
});

test('notes on a desktop: the back button is hidden, a record and the list show side by side', async ({neuralLink, page}) => {
	const {app, detail, id, grid, shown} = await setUp(page, neuralLink, 'notes', () => modules.notes.create(page));

	await routeTo(app, modules.notes.route(id));
	await until(async () => String((await app.getComponent(detail, ['record'])).record?.id) === id, 'the record in the detail');
	await expect(grid).toBeVisible();
	await expect(shown).toBeVisible();
	await expect(shown.locator('.go-show-center')).toHaveCount(1);
	await expect(shown.locator('.go-show-center')).toBeHidden();

	await page.goBack();
	await expect(page).toHaveURL(/#notes$/);
	await expect(grid).toBeVisible()
});
