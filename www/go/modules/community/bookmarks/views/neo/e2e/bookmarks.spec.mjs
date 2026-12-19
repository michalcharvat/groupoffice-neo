import {apiSession, component, confirm, credentials, expect, jmap, login, openModule, searchToolbar, test, until} from 'go-neo-e2e';

// Bookmarks (docs/neo-test-coverage.md, card M07; checklist views/neo/FEATURES.md): categories, the bookmark dialog,
// the tiles and their menu, opening a bookmark, the view toggle, filter and search, a bookmark as a module, and the
// rights of a user who may only read. Each test deletes the categories it made (their bookmarks go with them).

const prefix = `e2e bookmarks ${Date.now()}`;

/**
 * Deletes the categories whose name starts with the prefix, as the administrator
 */
test.afterEach(async ({baseURL}) => {
	const admin = await apiSession(baseURL, credentials('admin_'));

	try {
		const [, [, {list}]] = await admin.call([['BookmarksCategory/query', {}, 'q'],
			['BookmarksCategory/get', {'#ids': {resultOf: 'q', name: 'BookmarksCategory/query', path: '/ids'}, properties: ['id', 'name']}, 'g']]),
			  ids = list.filter(c => c.name.startsWith(prefix)).map(c => c.id);

		ids.length && await admin.call([['BookmarksCategory/set', {destroy: ids}, 'd']])
	} finally {
		await admin.dispose()
	}
});

/**
 * Bookmarks of the prefix on the server
 */
/**
 * The open dialog of `className` once it loaded (its Save button is enabled then): typing earlier is lost
 */
async function dialog(app, className) {
	const id     = await component(app, {className}),
		  saveId = await component(app, {reference: 'saveButton'}, {rootId: id});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, className + ' ready');
	return id
}

async function bookmarks(page) {
	const [, [, {list}]] = await jmap(page, [['Bookmark/query', {filter: {text: prefix}}, 'q'],
		['Bookmark/get', {'#ids': {resultOf: 'q', name: 'Bookmark/query', path: '/ids'},
			properties: ['id', 'name', 'content', 'description', 'categoryId', 'openExtern', 'behaveAsModule']}, 'g']]);

	return list.filter(b => b.name.startsWith(prefix))
}

/**
 * Categories (and bookmarks in them) made over JMAP: `{a: {name, bookmarks: {x: {...}}}}`
 * @returns {Promise<{categories: Object, bookmarks: Object}>} created ids by key
 */
async function seed(call, data) {
	const [[, {created: categories, notCreated}]] = await call([['BookmarksCategory/set', {create: Object.fromEntries(
		Object.entries(data).map(([key, {name, acl}]) => [key, {name: `${prefix} ${name}`, ...acl ? {acl} : {}}]))}, 'c']]);

	expect(notCreated, 'categories').toBeFalsy();

	const create = Object.fromEntries(Object.entries(data).flatMap(([key, {bookmarks = {}}]) => Object.entries(bookmarks)
			  .map(([bKey, b]) => [bKey, {categoryId: categories[key].id, openExtern: true, ...b, name: `${prefix} ${b.name}`}]))),
		  [[, {created: marks = {}, notCreated: failed}]] = Object.keys(create).length
			  ? await call([['Bookmark/set', {create}, 'b']]) : [[, {}]];

	expect(failed, 'bookmarks').toBeFalsy();

	return {categories, bookmarks: marks}
}

/**
 * The module's parts by reference
 */
async function main(app, viewId) {
	await app.callMethod(viewId, 'initialLoad.then');

	const ref = reference => component(app, {reference}, {rootId: viewId});

	return {ref, viewComp: await ref('view')}
}

/** The tile of a bookmark */
const tile = (page, viewComp, id) => page.locator(`[id="${viewComp}__bm-${id}"]`);

test('bookmarks: categories are added, listed with their owner, renamed by double click and deleted with their bookmarks', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'bookmarks'),
		  {ref}  = await main(app, viewId),
		  categoryButton = await ref('categoriesButton');

	// a module manager sees "Administrate categories"
	await until(async () => !(await app.getComponent(categoryButton, ['hidden'])).hidden, 'the categories button');
	await page.locator('#' + categoryButton).click();

	const dialogId = await component(app, {className: 'GO.community.bookmarks.CategoriesDialog'}),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: dialogId}),
		  row      = text => page.locator(`#${gridId} [role=row]`, {hasText: text}).filter({visible: true}),
		  {username} = credentials('admin_'),
		  [, [, {list: users}]] = await jmap(page, [['User/query', {filter: {text: username}}, 'q'],
			  ['User/get', {'#ids': {resultOf: 'q', name: 'User/query', path: '/ids'}, properties: ['username', 'displayName']}, 'g']]),
		  me = users.find(u => u.username === username);

	// Add: the category dialog with a name (and its permissions tab)
	await page.locator('#' + dialogId).getByText('Add', {exact: true}).click();

	let categoryId = await dialog(app, 'GO.community.bookmarks.CategoryDialog');

	await page.locator(`#${await component(app, {name: 'name'}, {rootId: categoryId})} input`).fill(`${prefix} cat`);
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: categoryId})).click();
	await until(async () => !(await app.queryComponent({id: categoryId}, ['id'])).length, 'the category dialog to close');

	const category = await until(async () => {
		const [, [, {list}]] = await jmap(page, [['BookmarksCategory/query', {}, 'q'],
			['BookmarksCategory/get', {'#ids': {resultOf: 'q', name: 'BookmarksCategory/query', path: '/ids'}, properties: ['id', 'name']}, 'g']]);

		return list.find(c => c.name === `${prefix} cat`)
	}, 'the category on the server');

	// listed, with the owner's name
	// the list follows the server's push
	await expect(row(`${prefix} cat`)).toBeVisible({timeout: 20000});
	await expect(row(`${prefix} cat`)).toContainText(me.displayName);

	// a double click renames it
	await row(`${prefix} cat`).dblclick();
	categoryId = await dialog(app, 'GO.community.bookmarks.CategoryDialog');

	const nameId = await component(app, {name: 'name'}, {rootId: categoryId});

	await until(async () => (await app.getComponent(nameId, ['value'])).value === `${prefix} cat`, 'the category loaded');
	await page.locator(`#${nameId} input`).fill(`${prefix} cat renamed`);
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: categoryId})).click();
	await expect(row(`${prefix} cat renamed`)).toBeVisible({timeout: 20000});

	// a bookmark in it, then Delete with the category selected: asked, both gone
	await jmap(page, [['Bookmark/set', {create: {b: {categoryId: category.id, name: `${prefix} in cat`, content: 'https://example.com/'}}}, 'b']]);
	await row(`${prefix} cat renamed`).click();

	const deleteId = await component(app, {reference: 'deleteButton'}, {rootId: dialogId});

	await until(async () => !(await app.getComponent(deleteId, ['disabled'])).disabled, 'Delete enabled for a managed category');
	await page.locator('#' + deleteId).click();
	await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'}))).toContainText(`${prefix} cat renamed`);
	await confirm(app);
	await expect(row(`${prefix} cat renamed`)).toHaveCount(0, {timeout: 20000});
	await until(async () => !(await bookmarks(page)).length, 'the bookmark deleted with its category')
});

test('bookmarks: the dialog adds a bookmark to the filtered category, its tile and menu edit and delete it', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const {categories} = await seed(call => jmap(page, call), {a: {name: 'A'}, b: {name: 'B'}}),
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'bookmarks'),
		  {ref, viewComp} = await main(app, viewId),
		  filterId = await ref('categoryFilter'),
		  addId    = await ref('addButton');

	await until(async () => !(await app.getComponent(addId, ['disabled'])).disabled, 'Add enabled');

	// the category filter: B; Add then starts in B
	await page.locator(`#${filterId}-trigger-picker`).click();
	await page.locator(`#${filterId}__picker`).getByRole('option', {name: `${prefix} B`, exact: true}).click();
	await until(async () => String((await app.getComponent(filterId, ['value'])).value?.id) === String(categories.b.id), 'filtered by B');
	await page.locator('#' + addId).click();

	let dialogId = await dialog(app, 'GO.community.bookmarks.BookmarkDialog');

	const field = async name => component(app, {name}, {rootId: dialogId}),
		  categoryField = await field('categoryId');

	await until(async () => String((await app.getComponent(categoryField, ['value'])).value?.id ?? (await app.getComponent(categoryField, ['value'])).value) === String(categories.b.id), 'the new bookmark in B');

	// opens in a new tab by default; "behave as a module" clears and locks that
	const externId = await field('openExtern'), moduleId = await field('behaveAsModule');

	expect((await app.getComponent(externId, ['checked'])).checked).toBe(true);
	await page.locator('#' + moduleId).locator('.neo-checkbox-label').click();
	await until(async () => {
		const {checked, disabled} = await app.getComponent(externId, ['checked', 'disabled']);
		return !checked && disabled
	}, 'open in new tab cleared and locked');
	await page.locator('#' + moduleId).locator('.neo-checkbox-label').click();
	await until(async () => !(await app.getComponent(externId, ['disabled'])).disabled, 'open in new tab unlocked');
	// it stays cleared: this bookmark opens inside GO
	expect((await app.getComponent(externId, ['checked'])).checked).toBe(false);

	// a URL that is no web address is refused
	await page.locator(`#${await field('content')} input`).fill('javascript:alert(1)');
	await page.locator(`#${await field('name')} input`).fill(`${prefix} site`);
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await expect(page.locator('#' + await field('content'))).toContainText('Invalid URL');
	expect((await bookmarks(page)).length).toBe(0);

	// a typed URL: its page information is fetched 800 ms after typing (nothing here: a page the server can't read),
	// let it land before typing the rest
	await page.locator(`#${await field('content')} input`).fill('http://localhost/e2e-bookmark');
	await page.waitForTimeout(1500);
	await until(async () => !(await app.getComponent(dialogId, ['isLoading'])).isLoading, 'the page information fetched');
	await page.locator(`#${await field('name')} input`).fill(`${prefix} site`);
	await page.locator(`#${await field('description')} textarea`).fill('Described');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();

	const [saved] = await until(async () => (await bookmarks(page)).length && bookmarks(page), 'the bookmark on the server');

	expect(saved).toMatchObject({content: 'http://localhost/e2e-bookmark', description: 'Described', openExtern: false, behaveAsModule: false});
	expect(String(saved.categoryId)).toBe(String(categories.b.id));

	// its tile under the heading of B: name, description, a link that opens inside GO
	const item = tile(page, viewComp, saved.id);

	// the tiles follow the server's push
	await expect(item).toContainText(`${prefix} site`, {timeout: 20000});
	await expect(item).toContainText('Described');
	await expect(item).toHaveAttribute('href', 'http://localhost/e2e-bookmark');
	await expect(item).not.toHaveAttribute('target', '_blank');
	await expect(page.locator(`[id="${viewComp}"] .go-bookmarks-section`, {has: item}).locator('h3')).toHaveText(`${prefix} B`);

	// right click: Edit opens it
	await item.click({button: 'right'});
	await page.locator('.neo-menu-list:visible').getByText('Edit', {exact: true}).click();
	dialogId = await dialog(app, 'GO.community.bookmarks.BookmarkDialog');

	const nameId = await component(app, {name: 'name'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(nameId, ['value'])).value === `${prefix} site`, 'the bookmark loaded');
	await page.locator(`#${nameId} input`).fill(`${prefix} site edited`);
	// the typed text reaches the field's value (App worker) before Save
	await until(async () => (await app.getComponent(nameId, ['value'])).value === `${prefix} site edited`, 'the edited name in the field');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await until(async () => (await bookmarks(page))[0]?.name === `${prefix} site edited`, 'the edited name on the server');
	await expect(item).toContainText(`${prefix} site edited`, {timeout: 20000});

	// right click: Delete asks, then it is gone
	await item.click({button: 'right'});
	await page.locator('.neo-menu-list:visible').getByText('Delete', {exact: true}).click();
	await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'}))).toContainText(`${prefix} site edited`);
	await confirm(app);
	await until(async () => !(await bookmarks(page)).length, 'the bookmark deleted');
	await expect(item).toHaveCount(0)
});

test('bookmarks: tiles open in a new tab or inside GO, search narrows them, the view toggle is remembered', async ({neuralLink, page, baseURL}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	// a page of the instance itself in frames: the e2e fixture fetches every page a frame loads
	const internal = new URL('/e2e-bookmark-int.txt', baseURL).href;

	const {bookmarks: ids} = await seed(call => jmap(page, call), {
			  a: {name: 'A', bookmarks: {ext: {name: 'external', content: 'https://example.com/ext'},
				  int: {name: 'internal', content: internal, openExtern: false},
				  bad: {name: 'script', content: 'javascript:alert(1)', openExtern: false}}},
			  b: {name: 'B', bookmarks: {other: {name: 'other', content: 'https://example.com/other'}}}});

	let app = await neuralLink.connectToApp('go'),
		viewId = await openModule(app, 'bookmarks'),
		{ref, viewComp} = await main(app, viewId);

	// external: a link to a new browser tab; a URL that is no web address is no link at all
	await expect(tile(page, viewComp, ids.ext.id)).toHaveAttribute('target', '_blank');
	await expect(tile(page, viewComp, ids.ext.id)).toHaveAttribute('href', 'https://example.com/ext');
	await expect(tile(page, viewComp, ids.bad.id)).not.toHaveAttribute('href');

	// search
	await searchToolbar(page, app, await ref('addButton'), `${prefix} internal`);
	await expect(tile(page, viewComp, ids.int.id)).toBeVisible();
	await expect(tile(page, viewComp, ids.ext.id)).toHaveCount(0);
	await searchToolbar(page, app, await ref('addButton'), prefix);
	await expect(tile(page, viewComp, ids.other.id)).toBeVisible();

	// internal: the page in the frame with its name and a link to a new tab; back returns
	await tile(page, viewComp, ids.int.id).click();

	const frameId = await ref('frame');

	await until(async () => (await app.getComponent(viewId, ['layout.activeIndex']))['layout.activeIndex'] === 1, 'the frame card');
	await expect(page.locator(`#${frameId} iframe`)).toHaveAttribute('src', internal);
	await expect(page.locator(`#${frameId} h3`)).toHaveText(`${prefix} internal`);
	await expect(page.locator(`#${frameId} a[target=_blank]`)).toHaveAttribute('href', internal);
	await page.locator(`#${frameId} .neo-button`).filter({hasText: 'arrow_back'}).click();
	await until(async () => (await app.getComponent(viewId, ['layout.activeIndex']))['layout.activeIndex'] === 0, 'back to the tiles');

	// the toggle switches tiles and columns and is remembered after a reload (the search bar closed: it lies over it)
	await page.locator(`#${viewId} .go-toolbar-overlay .neo-button`).filter({hasText: 'chevron_left'}).click();
	await expect(page.locator(`#${viewId} .go-toolbar-overlay input`)).toBeHidden();
	const viewMode = async () => (await app.getComponent(viewComp, ['mode'])).mode,
		  start    = await viewMode(),
		  other    = start === 'grid' ? 'columns' : 'grid';

	await page.locator('#' + await ref('toggleButton')).click();
	await until(async () => await viewMode() === other, 'the other view');
	await expect(page.locator(`[id="${viewComp}"]`)).toHaveClass(new RegExp('go-bookmarks-mode-' + other));

	// saved on the server (2 s after the toggle) before the reload: its copy counts over the browser's
	await expect.poll(async () => {
		const [[, {state}]] = await jmap(page, [['core/Webclient/getState', {}, 's']]);

		return Object.values(state || {}).some(value => (typeof value === 'string' ? value : JSON.stringify(value)).includes(`"mode":"${other}"`))
	}, {message: 'the view saved on the server', timeout: 20000}).toBe(true);

	try {
		await page.reload();
		app    = await neuralLink.connectToApp('go');
		viewId = await openModule(app, 'bookmarks');
		({viewComp} = await main(app, viewId));
		await until(async () => (await app.getComponent(viewComp, ['mode'])).mode === other, 'the view remembered')
	} finally {
		// back as it was
		if ((await app.getComponent(viewComp, ['mode'])).mode !== start) {
			await page.locator('#' + await component(app, {reference: 'toggleButton'}, {rootId: viewId})).click();
			await until(async () => (await app.getComponent(viewComp, ['mode'])).mode === start, 'the view put back')
		}
	}
});

test('bookmarks: a logo shows its blob inline (blobUrl)', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const {CSRFToken} = await (await page.request.get('/api/jmap.php')).json(),
		  // 1 × 1 PNG
		  png    = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
		  upload = await (await page.request.post('/api/upload.php', {
			  headers: {'X-CSRF-Token': CSRFToken, 'Content-Type': 'image/png', 'X-File-Name': "UTF-8''logo.png"},
			  data   : png
		  })).json(),
		  {bookmarks: ids} = await seed(call => jmap(page, call), {
			  a: {name: 'logo', bookmarks: {x: {name: 'with logo', content: 'https://example.com/logo', logo: upload.blobId}}}});

	const app = await neuralLink.connectToApp('go'),
		  {viewComp} = await main(app, await openModule(app, 'bookmarks')),
		  logo = tile(page, viewComp, ids.x.id).locator('img.go-bookmark-logo');

	await expect(logo).toHaveAttribute('src', new RegExp('api/download\\.php\\?blob=' + upload.blobId + '$'));
	// the browser loaded the image from that URL
	await expect.poll(() => logo.evaluate(img => img.complete && img.naturalWidth), {message: 'the logo loaded'}).toBe(1)
});

test('bookmarks: "Behave as a module" gives a bookmark its own module after a reload, with the page in a frame', async ({neuralLink, page, baseURL}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const url = new URL('/e2e-bookmark-mod.txt', baseURL).href;

	const {bookmarks: ids} = await seed(call => jmap(page, call), {a: {name: 'A', bookmarks: {
			  mod: {name: 'module <b>x</b>', content: url, openExtern: false, behaveAsModule: true}}}}),
		  name = `bookmarks-${ids.mod.id}`;

	// registered at login
	await page.reload();

	const app    = await neuralLink.connectToApp('go'),
		  mainId = await component(app, {className: 'GO.view.MainView'}),
		  button = await component(app, {reference: 'module-' + name}, {rootId: mainId});

	// its name as text in the header, not as HTML
	await until(async () => (await app.getComponent(button, ['text'])).text === `${prefix} module <b>x</b>`, 'the bookmark module in the header');

	// a click on its tile in the bookmarks module routes to it
	const viewId = await openModule(app, 'bookmarks'),
		  {viewComp} = await main(app, viewId);

	await tile(page, viewComp, ids.mod.id).click();
	await until(async () => (await app.getComponent(mainId, ['activeModule'])).activeModule === name, 'the bookmark module open');

	const frameView = await component(app, {className: 'GO.community.bookmarks.BookmarkFrame', moduleName: name});

	await expect(page.locator(`#${frameView} iframe`)).toHaveAttribute('src', url);
	await expect(page.locator(`#${frameView} a[target=_blank]`)).toHaveAttribute('href', url);
	// no back button in a module of its own
	await expect(page.locator(`#${frameView} .neo-button`).filter({hasText: 'arrow_back'})).toBeHidden()
});

test('bookmarks: a user who may only read sees the bookmarks without Add, categories or Edit and Delete', async ({neuralLink, page, baseURL}) => {
	test.setTimeout(120000);

	const user  = await apiSession(baseURL, credentials()),
		  admin = await apiSession(baseURL, credentials('admin_'));

	try {
		const [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [user.userId], properties: ['personalGroup']}, 'g']]),
			  [[, {list: categories}]] = await user.call([['BookmarksCategory/get', {properties: ['id', 'permissionLevel']}, 'g']]),
			  [[, {list: [rights]}]] = await admin.call([['User/get', {ids: [user.userId], properties: ['isAdmin']}, 'r']]);

		test.skip(rights.isAdmin || categories.some(c => c.permissionLevel >= 30), 'the test user must not write in any bookmarks category');

		const {bookmarks: ids} = await seed(call => admin.call(call), {r: {name: 'read', acl: {[personalGroup.id]: 10},
			bookmarks: {x: {name: 'read only', content: 'https://example.com/r'}}}});

		await login(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'bookmarks'),
			  {ref, viewComp} = await main(app, viewId);

		await expect(tile(page, viewComp, ids.x.id)).toBeVisible();
		expect((await app.getComponent(await ref('addButton'), ['disabled'])).disabled).toBe(true);
		expect((await app.getComponent(await ref('categoriesButton'), ['hidden'])).hidden).toBe(true);

		await tile(page, viewComp, ids.x.id).click({button: 'right'});

		const menu = page.locator('.neo-menu-list:visible');

		await expect(menu.locator('.neo-list-item', {hasText: 'Edit'})).toHaveClass(/neo-disabled/);
		await expect(menu.locator('.neo-list-item', {hasText: 'Delete'})).toHaveClass(/neo-disabled/)
	} finally {
		await user.dispose();
		await admin.dispose()
	}
});
