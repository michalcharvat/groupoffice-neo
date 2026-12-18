// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const M = '../../../modules/';

const {default: client}                       = await import('../src/jmap/Client.mjs'),
      {default: SiteTree, parseNodeId}        = await import(M + 'site/views/neo/view/SiteTree.mjs'),
      {formatSlug}                            = await import(M + 'site/views/neo/view/ContentPanel.mjs'),
      {default: SiteMain}                     = await import(M + 'site/views/neo/view/Main.mjs'),
      {default: MenuItemDialog}               = await import(M + 'site/views/neo/view/MenuItemDialog.mjs');

// Website Manager logic the tree, the node menus and the dialogs rely on (the UI itself: site.spec)
describe('site: node ids, slugs', () => {
    it('parses the server node ids of site/site/tree', () => {
        assert.deepEqual(parseNodeId('site_6'), {siteId: '6', type: 'site', modelId: null});
        assert.deepEqual(parseNodeId('6_content'), {siteId: '6', type: 'content', modelId: null});
        assert.deepEqual(parseNodeId('6_content_12'), {siteId: '6', type: 'content', modelId: '12'});
        assert.deepEqual(parseNodeId('6_menuitem_3'), {siteId: '6', type: 'menuitem', modelId: '3'})
    });

    it('makes the slug of a title like classic formatSlug()', () => {
        assert.equal(formatSlug('Hello, World!  Ünïcode 2'), 'hello-world-n-code-2');
        assert.equal(formatSlug('--a--'), 'a');
        assert.equal(formatSlug(null), '')
    });
});

describe('GO.legacy.site.view.SiteTree toNode()', () => {
    const toNode = data => SiteTree.prototype.toNode.call({toNode: d => SiteTree.prototype.toNode.call({toNode}, d)}, data);

    it('gives folders a folder icon, items their type icon, and refuses drops on a site', () => {
        const site = toNode({id: 'site_6', text: 's', expanded: true, children: [
            {id: '6_content', text: 'Content', children: []},
            {id: '6_menu_2', text: 'm', menu_id: 2, hasChildren: false, children: null}
        ]});

        assert.equal(site.icon, 'language');
        assert.deepEqual(site.cls, ['go-no-drop']);
        assert.equal(site.children[0].icon, 'folder');
        assert.equal(site.children[1].icon, 'menu');
        assert.equal(site.children[1].menuId, 2);
        // a leaf has an empty list: nothing loads on expand
        assert.deepEqual(site.children[1].children, [])
    });

    it('is expanded only with children, and loads the children of a menu item on expand', () => {
        assert.equal(toNode({id: '6_content', expanded: true, children: []}).expanded, false);
        assert.equal(toNode({id: 'site_6', expanded: true, children: [{id: '6_content', children: []}]}).expanded, true);

        const item = toNode({id: '6_menuitem_3', hasChildren: true, expanded: true});

        assert.equal(item.children, undefined);
        assert.equal(item.hasChildren, true);
        assert.equal(item.expanded, false)
    });
});

describe('GO.legacy.site.view.SiteTree onTreeDrop()', () => {
    const legacy = client.legacy;
    let calls, fired;

    afterEach(() => client.legacy = legacy);

    const tree = ({mayChange = () => true, parents = {}} = {}) => {
        calls = [];
        fired = [];
        client.legacy = async (route, params) => {calls.push([route, params]); return {}};

        return {
            mayChange,
            getParentNode: id => parents[id] || null,
            loadNodes    : async () => [{id: '6_menuitem_8'}, {id: '6_menuitem_9'}],
            fire         : (name, data) => fired.push([name, data]),
            reload       : async () => {},
            isDestroyed  : false
        }
    };

    const node = (id, extra = {}) => ({id, site: parseNodeId(id), ...extra});

    it('turns a content item dropped on a menu into a menu item (asks first: contentToMenu)', async () => {
        const me = tree(), content = node('6_content_1'), menu = node('6_menu_2', {children: []});

        await SiteTree.prototype.onTreeDrop.call(me, {dragNode: content, node: menu, position: 'on'});

        assert.deepEqual(fired, [['contentToMenu', {content, target: menu}]]);
        assert.equal(calls.length, 0)
    });

    it('saves the parent\'s children in their new order for before, after and on', async () => {
        const folder = node('6_content', {children: [{id: '6_content_1'}, {id: '6_content_2'}, {id: '6_content_3'}]}),
              me     = tree({parents: {'6_content_1': folder, '6_content_3': folder}}),
              drag   = node('6_content_3');

        await SiteTree.prototype.onTreeDrop.call(me, {dragNode: drag, node: node('6_content_1'), position: 'before'});
        await SiteTree.prototype.onTreeDrop.call(me, {dragNode: node('6_content_1'), node: node('6_content_3'), position: 'after'});
        await SiteTree.prototype.onTreeDrop.call(me, {dragNode: drag, node: folder, position: 'on'});

        assert.deepEqual(calls.map(([route, p]) => [route, p.parent, JSON.parse(p.sortOrder)]), [
            ['site/site/treeSort', '6_content', ['6_content_3', '6_content_1', '6_content_2']],
            ['site/site/treeSort', '6_content', ['6_content_2', '6_content_3', '6_content_1']],
            ['site/site/treeSort', '6_content', ['6_content_1', '6_content_2', '6_content_3']]
        ])
    });

    it('loads the children of a collapsed menu item before it saves their order', async () => {
        const me = tree();

        await SiteTree.prototype.onTreeDrop.call(me, {dragNode: node('6_menuitem_9'), node: node('6_menuitem_7'), position: 'on'});

        assert.deepEqual(JSON.parse(calls[0][1].sortOrder), ['6_menuitem_8', '6_menuitem_9'])
    });

    it('refuses drops across sites, on another kind of parent and without write permission', async () => {
        const other = node('7_content', {children: []});

        let me = tree({parents: {'7_content_1': other}});
        await SiteTree.prototype.onTreeDrop.call(me, {dragNode: node('6_content_1'), node: node('7_content_1'), position: 'before'});
        await SiteTree.prototype.onTreeDrop.call(me, {dragNode: node('6_menuitem_1'), node: node('6_content', {children: []}), position: 'on'});
        assert.equal(calls.length, 0);

        me = tree({mayChange: () => false});
        await SiteTree.prototype.onTreeDrop.call(me, {dragNode: node('6_content_1'), node: node('6_content', {children: []}), position: 'on'});
        assert.equal(calls.length + fired.length, 0)
    });
});

describe('GO.legacy.site.view.Main nodeMenu()', () => {
    const texts = (levels, n) => SiteMain.prototype.nodeMenu.call({
        mayChange: (siteId, level = 30) => (levels[siteId] ?? 0) >= level
    }, n).map(item => item.text);

    const content = {site: parseNodeId('6_content_1'), slug: 's'};

    it('offers changes with write permission and Delete only with delete permission', () => {
        assert.deepEqual(texts({6: 10}, content), ['View']);
        assert.deepEqual(texts({6: 30}, content), ['Advanced options', 'View', 'Add content']);
        assert.deepEqual(texts({6: 40}, content), ['Advanced options', 'View', 'Add content', 'Delete content']);
        assert.deepEqual(texts({6: 10}, {site: parseNodeId('site_6')}), ['View']);
        assert.deepEqual(texts({6: 50}, {site: parseNodeId('6_menu')}), ['Add menu']);
        assert.deepEqual(texts({6: 30}, {site: parseNodeId('6_menuitem_3'), menuId: 2}), ['Properties', 'New item'])
    });
});

describe('GO.legacy.site.view.MenuItemDialog save()', () => {
    const legacy = client.legacy;
    let calls;

    beforeEach(() => {
        calls = [];
        client.legacy = async (route, params) => {calls.push([route, params]); return {data: {id: 99}}}
    });

    afterEach(() => client.legacy = legacy);

    const values = {label: 'L', url: '', display_children: true, parent_id: null, content_id: '4', target: '_blank'};

    it('posts every field of a new item, a boolean as 1 / 0 and an empty choice as ""', async () => {
        const result = await MenuItemDialog.prototype.save.call({menuId: 2, itemId: null}, values, values);

        assert.deepEqual(calls, [['site/menuItem/create', {menu_id: 2, label: 'L', url: '', display_children: 1, parent_id: '', content_id: '4', target: '_blank'}]]);
        assert.deepEqual(result, {id: 99})
    });

    it('posts only the changed fields of an item, and nothing when nothing changed', async () => {
        await MenuItemDialog.prototype.save.call({menuId: 2, itemId: 5}, {label: 'L'}, values);
        await MenuItemDialog.prototype.save.call({menuId: 2, itemId: 5}, {}, values);

        assert.deepEqual(calls, [['site/menuItem/update', {menu_id: 2, label: 'L', id: 5}]])
    });
});
