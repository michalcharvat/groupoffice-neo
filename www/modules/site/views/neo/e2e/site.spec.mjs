import {component, confirm, credentials, expect, login, openModule, saveDialog, test, until} from 'go-neo-e2e';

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
async function legacy(api, route, params = {}, method = 'post') {
	return (await api(credentials('admin_'))).legacy(route, params, method)
}

/** The whole tree of the server, menu items of menus included (site/site/tree sends them nested). */
async function tree(api) {
	const nodes = await legacy(api, 'site/site/tree', {node: 'root'}),
		  all   = [];

	// menu items with children load them on expand
	const walk = async list => {
		for (const n of list || []) {
			all.push(n);
			await walk(Array.isArray(n.children) ? n.children : n.hasChildren ? await legacy(api, 'site/site/tree', {node: n.id}) : [])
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
async function expandedState(api) {
	return (await tree(api)).flatMap(n => /^site_/.test(n.id) ? (n.children?.[0]?.expanded ? [n.id] : [])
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
	await saveDialog(app, 'GO.legacy.site.view.ContentDialog', {meta_title: prefix + 'meta'}, page);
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
	await saveDialog(app, 'GO.legacy.site.view.MenuDialog', {label: prefix + 'menu', menu_slug: 'e2e-menu-' + Date.now()}, page);

	const menu   = await until(() => find(prefix + 'menu'), 'the menu on the server'),
		  menuId = String(menu.menu_id ?? menu.id.split('_')[2]);

	await expand(app, page, treeId, `${siteId}_menu`);
	await until(async () => await app.callMethod(treeId, 'getNode', [`${siteId}_menu_${menuId}`]), 'the menu in the tree');

	// Properties: the label changes
	await nodeMenu(page, treeId, `${siteId}_menu_${menuId}`, 'Properties');
	await saveDialog(app, 'GO.legacy.site.view.MenuDialog', {label: prefix + 'menu renamed'}, page);
	await until(async () => (await legacy(api, 'site/menu/load', {id: menuId, site_id: siteId}, 'get')).data?.label === prefix + 'menu renamed', 'the label saved');

	// New item with a content item and a target
	await nodeMenu(page, treeId, `${siteId}_menu_${menuId}`, 'New item');
	await saveDialog(app, 'GO.legacy.site.view.MenuItemDialog', {label: prefix + 'item', content_id: String(contentId), target: '_blank'}, page);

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
	await saveDialog(app, 'GO.legacy.site.view.MenuItemDialog', {label: prefix + 'sub item'}, page);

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
		await saveDialog(app, 'GO.legacy.site.view.SiteDialog', {base_path: path}, page);
		await until(async () => (await legacy(api, 'site/site/load', {id: siteId}, 'get')).data.base_path === path, 'the base path saved')
	} finally {
		await legacy(api, 'site/site/submit', {id: siteId, base_path: before})
	}
});
