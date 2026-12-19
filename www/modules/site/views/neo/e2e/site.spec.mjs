import {attachPageSharedAppWorker, component, confirm, credentials, expect, login, openModule, records, test, until} from 'go-neo-e2e';

// Website Manager (legacy site module) as the administrator: tree, node menus, content editor, dialogs.
// Sites can't be deleted (no site/site/delete): the spec reuses the site "e2e site" and makes it once. Its module is
// "defaultsite", which must be installed (site/content/* read the site's templates from it).

const SITE   = 'e2e site',
	  // unique per run: the cleanup of another run must not delete this run's items
	  prefix = `e2e site ${Date.now()} `;

/**
 * Calls a legacy controller route as the administrator over the test's API session (`apiSessions` fixture: one
 * login per test, logged out after it). An error page (e.g. a deleted item) answers `{success: false}`.
 */
async function legacy(api, route, params = {}, method = 'post', user = credentials('admin_')) {
	return (await api(user)).legacy(route, params, method)
}

/** The whole tree of the server, menu items of menus included (site/site/tree sends them nested). */
async function tree(api, user = undefined) {
	const nodes = await legacy(api, 'site/site/tree', {node: 'root'}, 'post', user),
		  all   = [];

	// menu items with children load them on expand
	const walk = async list => {
		for (const n of list || []) {
			all.push(n);
			await walk(Array.isArray(n.children) ? n.children : n.hasChildren ? await legacy(api, 'site/site/tree', {node: n.id}, 'post', user) : [])
		}
	};

	await walk(nodes);
	return all
}

/** Id of the e2e site, made the first time; null when its module "defaultsite" is not installed */
async function ensureSite(api) {
	let site = (await tree(api)).find(n => /^site_/.test(n.id) && n.text === SITE);

	const id = site ? site.site_id : (await legacy(api, 'site/site/submit', {
		id: 0, name: SITE, domain: 'e2e.example.com', module: 'defaultsite', mod_rewrite_base_path: '/', language: 'en'
	})).id;

	const templates = await legacy(api, 'site/content/templateStore', {siteId: id}, 'get').catch(() => null);

	return templates?.success ? String(id) : null
}

// the administrator's expanded tree nodes (site_tree_state): the tests expand folders, which the tree saves
let treeState;

/**
 * A site_tree_state that gives the same tree as the stored one, read back from the tree (no route reads the setting):
 * a site's id stands for both its folders (Site::isExpandedNode('site_<id>')), other nodes count only with children
 * (a leaf is always "expanded"); folders and leaves themselves have no effect.
 * shortcut: an empty setting (the server's default) comes back as the list of what it opened; read the setting
 * itself if a route ever offers it
 */
async function expandedState(api, user = undefined) {
	return (await tree(api, user)).flatMap(n => /^site_/.test(n.id) ? (n.children?.[0]?.expanded ? [n.id] : [])
		: /_(content|menu)$/.test(n.id) ? []
		: (n.hasChildren || n.children?.length) && n.expanded ? [n.id] : [])
}

test.beforeEach(async ({apiSessions: api}) => {
	treeState = await expandedState(api)
});

// left behind by a failed run: the items of this run, children first; the tree state as it was
test.afterEach(async ({apiSessions: api, page}) => {
	// a save the tree still has scheduled (SAVE_STATE_DELAY) must not land after the restore below: the page (and its
	// App worker with the timer) goes first, then a save already sent gets time to arrive
	await page.close();
	await new Promise(resolve => setTimeout(resolve, 1000));

	const nodes = (await tree(api)).filter(n => String(n.text).startsWith(prefix)).reverse();

	for (const n of nodes) {
		const [siteId, type, id] = n.id.split('_');

		type === 'content'  && await legacy(api, 'site/content/delete', {id});
		type === 'menuitem' && await legacy(api, 'site/menuItem/delete', {id, menu_id: n.menu_id});
	}

	for (const n of nodes.filter(n => n.id.split('_')[1] === 'menu')) {
		const [siteId, , id] = n.id.split('_');

		await legacy(api, 'site/menu/delete', {id, site_id: siteId})
	}
	treeState && await legacy(api, 'site/site/saveTreeState', {expandedNodes: JSON.stringify(treeState)})
});

/** The view, its tree and content editor, the site id */
async function open(page, neuralLink, api) {
	const siteId = await ensureSite(api);

	test.skip(!siteId, 'the "defaultsite" module is not installed on this instance');

	await login(page, credentials('admin_'));

	const app     = await neuralLink.connectToApp('go'),
		  viewId  = await openModule(app, 'site'),
		  treeId  = await component(app, {reference: 'tree'}, {rootId: viewId}),
		  editId  = await component(app, {reference: 'content'}, {rootId: viewId});

	await until(async () => await app.callMethod(treeId, 'getNode', ['site_' + siteId]), 'the e2e site in the tree');

	return {app, viewId, treeId, editId, siteId}
}

/** The DOM row of a tree node */
const row = (page, treeId, nodeId) => page.locator(`[id="${treeId}__${nodeId}"]`);

/** Opens a node's ⋮ menu and clicks an item like a user */
async function nodeMenu(page, treeId, nodeId, text) {
	const r = row(page, treeId, nodeId);

	await r.hover();
	await r.locator('.go-row-menu').click();
	await page.locator('.neo-menu-list:visible').getByText(text, {exact: true}).click()
}

/** The node is expanded in the tree */
const expanded = (app, treeId, nodeId) => app.callMethod(treeId, 'expandedIds.has', [nodeId]);

/** Expands a node with its caret unless it is open */
async function expand(app, page, treeId, nodeId) {
	if (!await expanded(app, treeId, nodeId)) {
		await row(page, treeId, nodeId).locator('.go-tree-caret').click();
		await until(() => expanded(app, treeId, nodeId), `${nodeId} expanded`)
	}
}

/** The menu texts of a node's ⋮ menu */
async function menuTexts(page, treeId, nodeId) {
	const r = row(page, treeId, nodeId);

	await r.hover();
	await r.locator('.go-row-menu').click();

	const list  = page.locator('.neo-menu-list:visible');

	await list.locator('li').first().waitFor();

	const texts = (await list.locator('li').allInnerTexts()).map(s => s.replace(/^\S+\s*/, '').trim());

	await page.keyboard.press('Escape');
	return texts
}

/**
 * Fills the open dialog of `className` like a user: types into its text fields, picks the options of its select
 * fields by their text, then clicks Save and waits until it closes.
 * @param {Object} page
 * @param {Object} app
 * @param {String} className
 * @param {Object} texts by field name
 * @param {Object} [selects] option text by field name
 */
async function fillDialog(page, app, className, texts, selects = {}) {
	const dialogId = await component(app, {className}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, `${className} ready`);

	for (const [name, text] of Object.entries(texts)) {
		const id = await component(app, {name}, {rootId: dialogId});

		await page.locator(`#${id} input`).fill(text);
		await until(async () => (await app.getComponent(id, ['value'])).value === text, `${name} typed`)
	}

	for (const [name, text] of Object.entries(selects)) {
		const id = await component(app, {name}, {rootId: dialogId});

		await page.locator(`#${id} .go-field-box`).click();
		await page.locator('.neo-menu-list:visible').getByText(text, {exact: true}).click();
		await until(async () => (await page.locator(`#${id} .go-selectfield-text`).innerText()).trim() === text, `${name} picked`)
	}

	await page.locator('#' + saveId).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, `${className} to close after save`)
}

/** Types into a text field of the editor like a user */
async function type(page, app, fieldId, text) {
	await page.locator(`#${fieldId} input`).fill(text)
}

/** Types Markdown into the editor's text */
async function typeMarkdown(page, app, editId, text) {
	const editorId = await component(app, {reference: 'editor'}, {rootId: editId});

	await page.locator(`#${editorId} .CodeMirror, #${editorId} textarea`).first().click();
	await page.keyboard.type(text)
}

test('site: the tree, the cheat sheet and the node menus of each node type', async ({neuralLink, page, apiSessions: api}) => {
	const {app, viewId, treeId, siteId} = await open(page, neuralLink, api);

	// the site with its two folders
	await expect(row(page, treeId, `${siteId}_content`)).toBeVisible();
	await expect(row(page, treeId, `${siteId}_menu`)).toBeVisible();

	// node menus offer changes to a manager of the site (the administrator)
	// the user's level on the site loads after the tree (site/site/load): until then the menu has no changes
	await until(async () => (await menuTexts(page, treeId, 'site_' + siteId)).includes('Properties'), 'the site menu with Properties');
	expect(await menuTexts(page, treeId, 'site_' + siteId)).toEqual(['View', 'Properties']);
	expect(await menuTexts(page, treeId, `${siteId}_content`)).toEqual(['Add content']);
	expect(await menuTexts(page, treeId, `${siteId}_menu`)).toEqual(['Add menu']);

	// the cheat sheet: the help button shows it with the Markdown examples, its × hides it
	const eastId = await component(app, {reference: 'east'}, {rootId: viewId}),
		  sheetId = await component(app, {reference: 'cheatSheet'}, {rootId: viewId}),
		  shown  = async () => !(await app.getComponent(eastId, ['hidden'])).hidden;

	const wasShown = await shown();

	await page.locator(`#${viewId} .neo-button`).filter({hasText: 'help'}).click();
	await until(async () => await shown() !== wasShown, 'the cheat sheet toggled');

	if (!await shown()) {
		await page.locator(`#${viewId} .neo-button`).filter({hasText: 'help'}).click();
		await until(shown, 'the cheat sheet shown')
	}

	await until(async () => String((await app.getComponent(sheetId, ['html'])).html).includes('go-site-cheatsheet'), 'the cheat sheet text');
	await page.locator(`#${eastId} .neo-button`).filter({hasText: 'close'}).click();
	await until(async () => !await shown(), 'the cheat sheet hidden')
});

test('site: content items: add, slug from the title, save, child, refused delete, leave unsaved, advanced options, delete', async ({neuralLink, page, apiSessions: api}) => {
	test.setTimeout(120_000);

	const {app, treeId, editId, siteId} = await open(page, neuralLink, api),
		  titleId  = await component(app, {reference: 'title'}, {rootId: editId}),
		  slugId   = await component(app, {reference: 'baseslug'}, {rootId: editId}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: editId}),
		  current  = async () => (await app.getComponent(editId, ['current'])).current,
		  title    = prefix + 'Page One!';

	// "Add content" on the Content folder: an empty item, Save waits for a title
	await nodeMenu(page, treeId, `${siteId}_content`, 'Add content');
	await until(async () => (await current())?.siteId === siteId && !(await current()).id, 'a new item in the editor');

	// the slug follows the title (GO.site.ContentPanel.formatSlug())
	await type(page, app, titleId, title);
	await until(async () => (await app.getComponent(slugId, ['value'])).value === `e2e-site-${prefix.split(' ')[2]}-page-one`, 'the slug from the title');
	await typeMarkdown(page, app, editId, 'Hello **site**');

	await page.locator('#' + saveId).click();

	// saved: the tree selects the new item, the server has it
	const parentId = await until(async () => (await current())?.id, 'the saved item');

	await until(async () => (await app.callMethod(treeId, 'getSelectedNodes'))?.[0]?.id === `${siteId}_content_${parentId}`, 'the new item selected in the tree');

	const {data: saved} = await legacy(api, 'site/content/update', {id: parentId}, 'get');

	expect(saved.title).toBe(title);
	expect(saved.content).toContain('Hello **site**');
	// unchanged since the save: nothing to save
	expect((await app.getComponent(saveId, ['disabled'])).disabled).toBe(true);

	// a child item through the item's own menu
	await nodeMenu(page, treeId, `${siteId}_content_${parentId}`, 'Add content');
	await until(async () => (await current())?.parentId == parentId && !(await current()).id, 'a new child item');
	await type(page, app, titleId, prefix + 'child');
	await page.locator('#' + saveId).click();

	const childId = await until(async () => (await current())?.id, 'the saved child');

	expect(+(await legacy(api, 'site/content/update', {id: childId}, 'get')).data.parent_id).toBe(+parentId);

	// a parent with sub items can't be deleted: a notice, no question, the item stays
	await until(async () => (await app.callMethod(treeId, 'getNode', [`${siteId}_content_${parentId}`]))?.hasChildren, 'the parent with children');
	await nodeMenu(page, treeId, `${siteId}_content_${parentId}`, 'Delete content');
	await expect(page.getByText('You cannot delete this item because it has subitems.', {exact: false})).toBeVisible();
	expect((await app.queryComponent({className: 'GO.view.ConfirmDialog'}, ['id'])).length).toBe(0);
	expect((await legacy(api, 'site/content/update', {id: parentId}, 'get')).success).toBe(true);

	// unsaved typing: opening another item asks; No keeps the changed item in the editor
	await type(page, app, titleId, prefix + 'child edited');
	await row(page, treeId, `${siteId}_content_${parentId}`).click();
	await confirm(app, false);
	expect((await current()).id).toBe(childId);
	expect((await app.getComponent(titleId, ['value'])).value).toBe(prefix + 'child edited');
	await page.locator('#' + saveId).click();
	await until(async () => (await legacy(api, 'site/content/update', {id: childId}, 'get')).data.title === prefix + 'child edited', 'the edited title saved');

	// "Advanced options" of the editor: the meta title saved through the dialog's Save
	await page.locator('#' + await component(app, {reference: 'advancedButton'}, {rootId: editId})).click();
	// the meta fields are on the dialog's Meta tab
	await page.locator('#' + await component(app, {className: 'GO.legacy.site.view.ContentDialog'})).getByText('Meta', {exact: true}).first().click();
	await fillDialog(page, app, 'GO.legacy.site.view.ContentDialog', {meta_title: prefix + 'meta'});
	await until(async () => (await legacy(api, 'site/content/update', {id: childId}, 'get')).data.meta_title === prefix + 'meta', 'the meta title saved');

	// delete the child through its menu: asked, gone from the tree and the server, the editor is empty
	await nodeMenu(page, treeId, `${siteId}_content_${childId}`, 'Delete content');
	await confirm(app);
	await until(async () => !await app.callMethod(treeId, 'getNode', [`${siteId}_content_${childId}`]), 'the child gone from the tree');
	await until(async () => !await current(), 'the editor cleared');
	expect((await legacy(api, 'site/content/update', {id: childId}, 'get')).success).toBeFalsy();

	// the Content folder's expanded state is the user's (site/site/saveTreeState): kept after Refresh
	await expand(app, page, treeId, `${siteId}_content`);
	await page.waitForTimeout(800); // SAVE_STATE_DELAY
	await app.callMethod(treeId, 'reload');
	await until(() => expanded(app, treeId, `${siteId}_content`), 'the folder still expanded after a reload')
});

test('site: menus and menu items: add, properties, nested item with content and target, refused delete, delete', async ({neuralLink, page, apiSessions: api}) => {
	test.setTimeout(120_000);

	const {app, treeId, siteId} = await open(page, neuralLink, api),
		  {id: contentId}       = await legacy(api, 'site/content/create', {site_id: siteId, title: prefix + 'linked', baseslug: 'e2e-linked-' + Date.now(), content: 'x'}),
		  find = async text => (await tree(api)).find(n => n.text === text);

	await app.callMethod(treeId, 'reload');

	// "Add menu" on the Menu's folder
	await nodeMenu(page, treeId, `${siteId}_menu`, 'Add menu');
	await fillDialog(page, app, 'GO.legacy.site.view.MenuDialog', {label: prefix + 'menu', menu_slug: 'e2e-menu-' + Date.now()});

	const menu   = await until(() => find(prefix + 'menu'), 'the menu on the server'),
		  menuId = String(menu.menu_id ?? menu.id.split('_')[2]);

	await expand(app, page, treeId, `${siteId}_menu`);
	await until(async () => await app.callMethod(treeId, 'getNode', [`${siteId}_menu_${menuId}`]), 'the menu in the tree');

	// Properties: the label changes
	await nodeMenu(page, treeId, `${siteId}_menu_${menuId}`, 'Properties');
	await fillDialog(page, app, 'GO.legacy.site.view.MenuDialog', {label: prefix + 'menu renamed'});
	await until(async () => (await legacy(api, 'site/menu/load', {id: menuId, site_id: siteId}, 'get')).data?.label === prefix + 'menu renamed', 'the label saved');

	// New item with a content item and a target
	await nodeMenu(page, treeId, `${siteId}_menu_${menuId}`, 'New item');
	await fillDialog(page, app, 'GO.legacy.site.view.MenuItemDialog', {label: prefix + 'item'}, {content_id: prefix + 'linked', target: '_BLANK'});

	const item = await until(() => find(prefix + 'item'), 'the menu item on the server'),
		  itemId = item.id.split('_')[2],
		  {data: itemData} = await legacy(api, 'site/menuItem/load', {id: itemId, menu_id: menuId}, 'get');

	expect(+itemData.content_id).toBe(+contentId);
	expect(itemData.target).toBe('_blank');

	// New item on the item: the dialog has the item as the parent
	await until(async () => await app.callMethod(treeId, 'getNode', [`${siteId}_menuitem_${itemId}`]), 'the item in the tree');
	await expand(app, page, treeId, `${siteId}_menu_${menuId}`);
	await nodeMenu(page, treeId, `${siteId}_menuitem_${itemId}`, 'New item');

	const dialogId = await component(app, {className: 'GO.legacy.site.view.MenuItemDialog'}),
		  parentId = await component(app, {name: 'parent_id'}, {rootId: dialogId});

	await until(async () => String((await app.getComponent(parentId, ['value'])).value) === String(itemId), 'the item as the parent');
	await fillDialog(page, app, 'GO.legacy.site.view.MenuItemDialog', {label: prefix + 'sub item'});

	const sub = await until(() => find(prefix + 'sub item'), 'the sub item on the server');

	expect(+(await legacy(api, 'site/menuItem/load', {id: sub.id.split('_')[2], menu_id: menuId}, 'get')).data.parent_id).toBe(+itemId);

	// an item with children can't be deleted
	await app.callMethod(treeId, 'reload');
	await until(async () => (await app.callMethod(treeId, 'getNode', [`${siteId}_menuitem_${itemId}`]))?.hasChildren, 'the item with its child');
	await nodeMenu(page, treeId, `${siteId}_menuitem_${itemId}`, 'Delete');
	await expect(page.getByText('The selected menu-item has children and cannot be deleted.').first()).toBeVisible();
	expect((await app.queryComponent({className: 'GO.view.ConfirmDialog'}, ['id'])).length).toBe(0);

	// delete the sub item through its menu (asked), then the item
	await expand(app, page, treeId, `${siteId}_menuitem_${itemId}`);
	await nodeMenu(page, treeId, sub.id, 'Delete');
	await confirm(app);
	await until(async () => !await find(prefix + 'sub item'), 'the sub item deleted');
	await app.callMethod(treeId, 'reload');
	await until(async () => !(await app.callMethod(treeId, 'getNode', [`${siteId}_menuitem_${itemId}`]))?.hasChildren, 'the item without children');
	await nodeMenu(page, treeId, `${siteId}_menuitem_${itemId}`, 'Delete');
	await confirm(app);
	await until(async () => !await find(prefix + 'item'), 'the item deleted');

	// and the menu
	await nodeMenu(page, treeId, `${siteId}_menu_${menuId}`, 'Delete');
	await confirm(app);
	await until(async () => !await find(prefix + 'menu renamed'), 'the menu deleted');
	await legacy(api, 'site/content/delete', {id: contentId})
});

test('site: Properties of the site save its fields', async ({neuralLink, page, apiSessions: api}) => {
	const {app, treeId, siteId} = await open(page, neuralLink, api),
		  before = (await legacy(api, 'site/site/load', {id: siteId}, 'get')).data.base_path || '',
		  path   = '/e2e-' + Date.now();

	try {
		await nodeMenu(page, treeId, 'site_' + siteId, 'Properties');
		await fillDialog(page, app, 'GO.legacy.site.view.SiteDialog', {base_path: path});
		await until(async () => (await legacy(api, 'site/site/load', {id: siteId}, 'get')).data.base_path === path, 'the base path saved')
	} finally {
		await legacy(api, 'site/site/submit', {id: siteId, base_path: before})
	}
});

/** A content item of this run made over the API, the tree reloaded: {id, slug, title} */
async function contentItem(api, app, treeId, siteId, name) {
	const slug  = 'e2e-' + name.replace(/\W+/g, '-') + '-' + Date.now(),
		  title = prefix + name,
		  {id}  = await legacy(api, 'site/content/create', {site_id: siteId, title, baseslug: slug, content: 'x'});

	await app.callMethod(treeId, 'reload');
	await until(async () => await app.callMethod(treeId, 'getNode', [`${siteId}_content_${id}`]), 'the item in the tree');

	return {id: String(id), slug, title}
}

/** Opens a content item in the editor with a click on its tree row */
async function openItem(page, app, treeId, editId, siteId, id) {
	await row(page, treeId, `${siteId}_content_${id}`).click();
	await until(async () => (await app.getComponent(editId, ['current'])).current?.id === String(id), 'the item in the editor')
}

/** Runs `click` and returns the URL of the browser tab it opens (closed again) */
async function newTab(page, click) {
	const [tab] = await Promise.all([page.context().waitForEvent('page'), click()]),
		  url   = tab.url() === 'about:blank' ? await tab.waitForURL(u => String(u) !== 'about:blank').then(() => tab.url()) : tab.url();

	await tab.close();
	return url
}

// classic SiteNode "View" and the editor's View (site/content/redirect): the site and the item in a new browser tab
test('site: View of the site and of a content item open them in a new tab', async ({neuralLink, page, apiSessions: api}) => {
	const {app, treeId, editId, siteId} = await open(page, neuralLink, api),
		  item = await contentItem(api, app, treeId, siteId, 'view');

	await expand(app, page, treeId, `${siteId}_content`);

	const siteUrl = await newTab(page, () => nodeMenu(page, treeId, 'site_' + siteId, 'View'));

	expect(siteUrl).toContain('modules/site/index.php?site_id=' + siteId);

	const nodeUrl = await newTab(page, () => nodeMenu(page, treeId, `${siteId}_content_${item.id}`, 'View'));

	expect(nodeUrl).toContain('site_id=' + siteId);
	expect(nodeUrl).toContain('slug=' + encodeURIComponent(item.slug));

	await openItem(page, app, treeId, editId, siteId, item.id);

	const viewId  = await component(app, {reference: 'viewButton'}, {rootId: editId}),
		  editUrl = await newTab(page, () => page.locator('#' + viewId).click());

	// site/content/redirect sends the tab on to the item's page
	expect(editUrl).toContain('site_id=' + siteId);
	expect(editUrl).toContain('slug=' + encodeURIComponent(item.slug))
});

// GO.site.ContentPanel: a content item dragged from the tree onto the text becomes a link to it at the cursor
test('site: a content item dragged from the tree onto the editor inserts a slug link', async ({neuralLink, page, apiSessions: api}) => {
	const {app, treeId, editId, siteId} = await open(page, neuralLink, api),
		  target = await contentItem(api, app, treeId, siteId, 'drop target'),
		  linked = await contentItem(api, app, treeId, siteId, 'dragged');

	await expand(app, page, treeId, `${siteId}_content`);
	await openItem(page, app, treeId, editId, siteId, target.id);

	const editorId = await component(app, {reference: 'editor'}, {rootId: editId}),
		  from     = await row(page, treeId, `${siteId}_content_${linked.id}`).boundingBox(),
		  to       = await page.locator(`#${editorId} .CodeMirror, #${editorId} textarea`).first().boundingBox(),
		  sx = from.x + 40, sy = from.y + from.height / 2, tx = to.x + to.width / 2, ty = to.y + 30;

	await page.mouse.move(sx, sy);
	await page.mouse.down();
	await page.waitForTimeout(200);

	for (let step = 1; step <= 20; step++) {
		await page.mouse.move(sx + (tx - sx) * step / 20, sy + (ty - sy) * step / 20);
		await page.waitForTimeout(40)
	}

	await page.mouse.up();

	await until(async () => String((await app.getComponent(editorId, ['value'])).value).includes(`[${linked.title}](slug://${linked.slug})`), 'the link in the text');

	// the text is the item's: Save stores it
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: editId})).click();
	await until(async () => String((await legacy(api, 'site/content/update', {id: target.id}, 'get')).data.content).includes(`slug://${linked.slug}`), 'the link saved')
});

// GO.site.ContentPanel save(): a new item without a title is not sent, the title gets the focus
test('site: Save without a title shows an error, focuses the title and creates nothing', async ({neuralLink, page, apiSessions: api}) => {
	const {app, treeId, editId, siteId} = await open(page, neuralLink, api),
		  titleId = await component(app, {reference: 'title'}, {rootId: editId}),
		  current = async () => (await app.getComponent(editId, ['current'])).current,
		  before  = (await tree(api)).length;

	await nodeMenu(page, treeId, `${siteId}_content`, 'Add content');
	await until(async () => (await current())?.siteId === siteId && !(await current()).id, 'a new item in the editor');
	await typeMarkdown(page, app, editId, prefix + 'text without a title');
	await page.locator(`#${await component(app, {reference: 'parentslug'}, {rootId: editId})} input`).click();
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: editId})).click();

	await until(async () => (await app.queryComponent({ntype: 'toast'}, ['msg'])).some(c => String(c.properties.msg).includes('You have errors in your form')), 'the error');
	await expect(page.locator(`#${titleId} input`)).toBeFocused();
	expect((await current()).id).toBeNull();
	expect((await tree(api)).length).toBe(before)
});

// SiteDialog addPermissionsPanel(): the site's ACL in its Properties
test('site: the Permissions tab of the site\'s Properties saves a group to the site\'s ACL', async ({neuralLink, page, apiSessions: api}) => {
	const {app, treeId, siteId} = await open(page, neuralLink, api),
		  aclId = (await legacy(api, 'site/site/load', {id: siteId}, 'get')).data.acl_id;

	let added = null;

	try {
		await nodeMenu(page, treeId, 'site_' + siteId, 'Properties');

		const dialogId = await component(app, {className: 'GO.legacy.site.view.SiteDialog'}),
			  panelId  = await component(app, {reference: 'sharePanel'}, {rootId: dialogId}),
			  gridId   = await component(app, {reference: 'grid'}, {rootId: panelId});

		await page.locator(`#${dialogId}`).getByText('Permissions', {exact: true}).first().click();
		await until(async () => {
			const g = await app.getComponent(gridId, ['store.isLoading', 'store.count']);

			return !g['store.isLoading'] && g['store.count'] > 0
		}, 'the groups of the ACL');
		await until(async () => (await app.getComponent(panelId, ['readOnly'])).readOnly === false, 'the panel editable');

		const group = (await records(app, gridId)).find(r => !r.selected);

		test.skip(!group, 'every group already has the site');
		added = group.id;

		await page.locator(`#${panelId} .neo-grid-row`).filter({has: page.locator(`.go-sharepanel-members[data-group-id="${group.id}"]`)})
			.locator('.go-check-column').click();
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save');

		const {results = []} = await legacy(api, 'core/aclGroup/selectedStore', {model_id: aclId, limit: 0});

		expect(+results.find(r => String(r.id) === String(group.id))?.level).toBeGreaterThan(0)
	} finally {
		if (added) {
			await legacy(api, 'core/aclGroup/selectedStore', {model_id: aclId, delete_keys: JSON.stringify([added]), limit: 0});

			const {results = []} = await legacy(api, 'core/aclGroup/selectedStore', {model_id: aclId, limit: 0});

			expect(results.some(r => String(r.id) === String(added) && +r.level > 0), 'the group taken off the site again').toBe(false)
		}
	}
});

// GO.site.ContentPanel syncButtons(): a user who may only read the site sees its items read-only
test('site: a reader sees a content item read-only; Save, Advanced options and Insert file are disabled', async ({browser, neuralLink, page, apiSessions: api}) => {
	test.setTimeout(90_000);

	const user   = credentials(),
		  admin  = await api(credentials('admin_')),
		  reader = await api(user),
		  siteId = await ensureSite(api);

	test.skip(!siteId, 'the "defaultsite" module is not installed on this instance');

	const [[, {list: [{personalGroup}]}]] = await admin.call([['User/get', {ids: [reader.userId], properties: ['personalGroup']}, 'g']]),
		  groupId = personalGroup.id,
		  aclId   = (await legacy(api, 'site/site/load', {id: siteId}, 'get')).data.acl_id,
		  [, [, {list: [module]}]] = await admin.call([['Module/query', {filter: {name: 'site'}}, 'q'],
			  ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'permissions']}, 'g']]),
		  hadModule = module.permissions?.[groupId] ?? null,
		  {results: aclGroups = []} = await legacy(api, 'core/aclGroup/selectedStore', {model_id: aclId, limit: 0}),
		  hadSite   = aclGroups.some(r => String(r.id) === String(groupId) && +r.level > 0),
		  item      = await legacy(api, 'site/content/create', {site_id: siteId, title: prefix + 'read only', baseslug: 'e2e-read-' + Date.now(), content: 'x'});

	test.skip(hadSite && aclGroups.find(r => String(r.id) === String(groupId)).level > 10, 'the user may change the site');

	// the reader expands the site's folder, which the tree saves for that user
	let readerState = null;

	try {
		// the module and read access to the site for the user's own group
		hadModule || await admin.call([['Module/set', {update: {[module.id]: {['permissions/' + groupId]: {rights: {mayRead: true}}}}}, 's']]);
		hadSite || await legacy(api, 'core/aclGroup/selectedStore', {model_id: aclId, add: JSON.stringify([groupId]), limit: 0});
		readerState = await expandedState(api, user);

		await login(page, user);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'site'),
			  treeId = await component(app, {reference: 'tree'}, {rootId: viewId}),
			  editId = await component(app, {reference: 'content'}, {rootId: viewId}),
			  state  = async reference => app.getComponent(await component(app, {reference}, {rootId: editId}), ['disabled', 'readOnly']);

		await until(async () => await app.callMethod(treeId, 'getNode', ['site_' + siteId]), 'the site in the reader\'s tree');
		await expand(app, page, treeId, `${siteId}_content`);
		await until(async () => await app.callMethod(treeId, 'getNode', [`${siteId}_content_${item.id}`]), 'the item in the tree');
		await openItem(page, app, treeId, editId, siteId, item.id);

		// the site's level reached the editor (site/site/load): no change offered
		await until(async () => (await state('title')).readOnly === true, 'the title read-only');
		expect((await state('baseslug')).readOnly).toBe(true);
		expect((await state('editor')).readOnly).toBe(true);
		expect((await state('saveButton')).disabled).toBe(true);
		expect((await state('advancedButton')).disabled).toBe(true);
		expect((await state('insertFileButton')).disabled).toBe(true);
		expect((await state('viewButton')).disabled).toBe(false);
		await expect(page.locator(`#${await component(app, {reference: 'title'}, {rootId: editId})} input`)).toHaveValue(prefix + 'read only');

		// and its menu offers only View
		expect(await menuTexts(page, treeId, `${siteId}_content_${item.id}`)).toEqual(['View'])
	} finally {
		// each restore on its own: one that fails must not leave the other access behind
		const restores = await Promise.allSettled([
			(async () => {
				if (readerState) {
					await page.close();
					await new Promise(resolve => setTimeout(resolve, 1000)); // a tree state save still on its way
					await legacy(api, 'site/site/saveTreeState', {expandedNodes: JSON.stringify(readerState)}, 'post', user)
				}
			})(),
			(async () => {
				if (!hadSite) {
					await legacy(api, 'core/aclGroup/selectedStore', {model_id: aclId, delete_keys: JSON.stringify([groupId]), limit: 0});
					const {results = []} = await legacy(api, 'core/aclGroup/selectedStore', {model_id: aclId, limit: 0});

					expect(results.some(r => String(r.id) === String(groupId) && +r.level > 0), 'the site access taken back').toBe(false)
				}
			})(),
			(async () => {
				if (!hadModule) {
					const [[, {notUpdated}]] = await admin.call([['Module/set', {update: {[module.id]: {['permissions/' + groupId]: null}}}, 's']]);

					expect(notUpdated, 'the module access taken back').toBeFalsy()
				}
			})()
		]);

		for (const {status, reason} of restores) {
			if (status === 'rejected') {
				throw reason
			}
		}
	}
});

// GO.site.ContentPanel: "Browse files" opens the site's folder, "Insert file" links a file of it as [name](file://path)
test('site: Browse files opens the site\'s folder; Insert file links a picked file', async ({browser, neuralLink, page, apiSessions: api}) => {
	test.setTimeout(90_000);

	const {app, treeId, editId, siteId} = await open(page, neuralLink, api),
		  session = await (await page.request.get('/api/jmap.php')).json();

	test.skip(!session.capabilities?.['go:legacy:files'], 'no files module');

	const item   = await contentItem(api, app, treeId, siteId, 'files'),
		  name   = `e2e-site-${Date.now()}.txt`,
		  {files_folder_id: folderId} = await legacy(api, 'files/folder/checkModelFolder', {mustExist: 1, model: 'Site', id: siteId});

	try {
		// a file in the site's folder, uploaded by the App worker (the blob upload needs the browser session)
		const worker = await attachPageSharedAppWorker({browser, page});

		try {
			await worker.evaluate(async ({folderId, name}) => {
				const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href),
					  blob = await client.upload(new File(['hello'], name, {type: 'text/plain'}));

				await client.legacy('files/folder/processUploadQueue', {upload: 1, destination_folder_id: folderId,
					overwrite: 'yes', blobs: JSON.stringify([{id: blob.blobId, name}])})
			}, {folderId, name})
		} finally {
			await worker.close()
		}

		await expand(app, page, treeId, `${siteId}_content`);
		await openItem(page, app, treeId, editId, siteId, item.id);

		// Browse files: a file browser window rooted at the site's folder
		await page.locator('#' + await component(app, {reference: 'browseButton'}, {rootId: editId})).click();

		const browserId = await component(app, {className: 'GO.legacy.files.view.FileBrowserWindow'});

		expect(String((await app.getComponent(browserId, ['rootId'])).rootId)).toBe(String(folderId));
		await app.callMethod(browserId, 'close');
		await until(async () => !(await app.queryComponent({id: browserId}, ['id'])).length, 'the file browser closed');

		// Insert file: the picked file as a file:// link below the site's files folder
		const editorId = await component(app, {reference: 'editor'}, {rootId: editId});

		await page.locator('#' + await component(app, {reference: 'insertFileButton'}, {rootId: editId})).click();

		const dialogId = await component(app, {className: 'GO.legacy.files.view.SelectFilesDialog'}),
			  dialog   = page.locator('#' + dialogId);

		expect(String((await app.getComponent(dialogId, ['folderId'])).folderId)).toBe(String(folderId));
		await until(async () => (await dialog.getByRole('listitem').filter({hasText: name}).count()) > 0, 'the site\'s file listed');
		await dialog.getByRole('listitem').filter({hasText: name}).getByRole('checkbox').click();
		await dialog.getByRole('button', {name: 'Ok', exact: true}).click();

		await until(async () => /\[[^\]]+\]\(file:\/\/[^)]+\)/.test(String((await app.getComponent(editorId, ['value'])).value))
			&& String((await app.getComponent(editorId, ['value'])).value).includes(`[${name}](file://`), 'the file link in the text');

		const link = String((await app.getComponent(editorId, ['value'])).value).match(/\(file:\/\/([^)]+)\)/)[1];

		// shortcut: the server renders no file:// link (classic inserted the path after "files/" as well); only the name is checked
		expect(link.endsWith(name), link).toBe(true);

		// saved with the item
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: editId})).click();
		await until(async () => String((await legacy(api, 'site/content/update', {id: item.id}, 'get')).data.content).includes(`[${name}](file://${link})`), 'the link saved')
	} finally {
		const {results = []} = await legacy(api, 'files/folder/list', {folder_id: folderId, limit: 0});

		for (const file of results.filter(f => f.name === name)) {
			await legacy(api, 'files/folder/list', {folder_id: folderId, delete_keys: JSON.stringify([file.type_id])})
		}
	}
});

test.describe('on a phone', () => {
	test.use({viewport: {width: 390, height: 844}, hasTouch: true});

	// core ModulePanel: the tree is a card of its own; show-sidebar opens it, a content item or close-sidebar goes back
	test('site: the sidebar buttons switch between the tree and the editor', async ({neuralLink, page, apiSessions: api}) => {
		const {app, viewId, treeId, editId, siteId} = await open(page, neuralLink, api),
			  item   = await contentItem(api, app, treeId, siteId, 'phone'),
			  active = async region => String((await app.getComponent(viewId, [`panels.${region}.cls`]))[`panels.${region}.cls`]).includes('go-active'),
			  tree   = page.locator('#' + treeId);

		const editor = page.locator('#' + editId);

		// the editor first
		await until(async () => await active('center'), 'the editor shown');
		await expect(tree).toBeHidden();
		await expect(editor).toBeVisible();

		// show-sidebar: the tree
		await page.locator(`#${editId} .go-show-west`).click();
		await until(async () => await active('west') && !await active('center'), 'the tree shown');
		await expect(tree).toBeVisible();

		// a content item: back to the editor with it
		await expand(app, page, treeId, `${siteId}_content`);
		await openItem(page, app, treeId, editId, siteId, item.id);
		await until(async () => await active('center'), 'the editor with the item');
		await expect(tree).toBeHidden();
		await expect(editor).toBeVisible();

		// close-sidebar: the editor again
		await page.locator(`#${editId} .go-show-west`).click();
		await until(async () => await active('west'), 'the tree again');
		await page.locator(`#${viewId} .go-hide-west:visible`).click();
		await until(async () => await active('center'), 'the editor after close-sidebar');
		await expect(tree).toBeHidden();
		await expect(editor).toBeVisible()
	});
});
