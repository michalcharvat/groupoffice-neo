// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import SelectionModel from '../node_modules/neo.mjs/src/selection/Model.mjs';

setup({appConfig: {name: 'test'}});

const {default: Tree} = await import('../src/tree/TreePanel.mjs');
const {default: TreeSelectionModel} = await import('../src/tree/SelectionModel.mjs');
const {default: client} = await import('../src/jmap/Client.mjs');

const create = (nodeProvider, config = {}) => Neo.create(Tree, {appName: 'test', autoLoad: false, nodeProvider, selectionModel: {module: SelectionModel}, ...config}),
      ids    = tree => tree.store.items.map(record => record.id),
      find   = (content, cls) => content.find(item => item.cls?.includes(cls));

describe('GO.tree.TreePanel', () => {
    let tree, getComponent, importAddon;

    // the selection model finds its view through the component manager; another test file stubs it
    before(() => {
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        // drag and drop loads WS/DragDrop in the main thread
        importAddon = Neo.Main.importAddon;
        Neo.Main.importAddon = async () => {}
    });
    after(() => {
        Neo.getComponent = getComponent;
        Neo.Main.importAddon = importAddon
    });
    afterEach(() => tree?.destroy());

    it('renders a badge as escaped text, hidden at 0, and repaints on a change', async () => {
        tree = create(() => [
            {id: 'a', text: 'A', badge: 3, children: []},
            {id: 'b', text: 'B', badge: 0, children: []},
            {id: 'c', text: 'C', badge: '<b>x</b>', children: []}
        ]);
        await tree.reload();

        const content = id => tree.createItemContent(tree.store.get(id));

        assert.equal(find(content('a'), 'go-tree-badge').text, '3');
        assert.equal(find(content('b'), 'go-tree-badge'), undefined);
        // vdom text, not html: neo sets it as textContent
        assert.equal(find(content('c'), 'go-tree-badge').text, '<b>x</b>');
        assert.equal(find(content('c'), 'go-tree-badge').html, undefined);

        const state = tree.store.get('b').state;
        tree.setBadge('b', 5);
        assert.notEqual(tree.store.get('b').state, state);
        assert.equal(find(content('b'), 'go-tree-badge').text, '5');
    });

    it('puts a node\'s iconCls on its icon and marks a muted node, repainting on a change', async () => {
        tree = create(() => [
            {id: 'a', text: 'Trash', icon: 'delete', iconCls: 'go-danger', children: []},
            {id: 'b', text: 'Old', icon: 'folder', iconCls: ['go-info'], muted: true, children: []}
        ]);
        await tree.reload();

        const content = id => tree.createItemContent(tree.store.get(id)),
              item    = id => tree.createItem(tree.store.get(id), tree.store.indexOf(tree.store.get(id)));

        assert.deepEqual(find(content('a'), 'go-tree-icon').cls, ['go-icon', 'go-tree-icon', 'go-danger']);
        assert.ok(find(content('b'), 'go-tree-icon').cls.includes('go-info'));
        assert.ok(item('b').cls.includes('go-tree-muted'));
        assert.ok(!item('a').cls.includes('go-tree-muted'));

        const state = tree.store.get('a').state;
        tree.updateNode('a', {iconCls: 'go-success'});
        assert.notEqual(tree.store.get('a').state, state);
        assert.ok(find(content('a'), 'go-tree-icon').cls.includes('go-success'))
    });

    it('shows a row menu icon per nodeMenu and fires menu on its click', async () => {
        tree = create(() => [{id: 'a', text: 'A', children: []}, {id: 'b', text: 'B', children: []}], {nodeMenu: node => node.id === 'a'});
        await tree.reload();

        assert.ok(find(tree.createItemContent(tree.store.get('a')), 'go-row-menu'));
        assert.equal(find(tree.createItemContent(tree.store.get('b')), 'go-row-menu'), undefined);

        const fired = [];
        tree.on('menu', data => fired.push(data));
        tree.onClick({path: [{id: 'icon-1', cls: ['go-row-menu']}, {id: tree.id + '__a', cls: [tree.itemCls]}]});

        assert.equal(fired.length, 1);
        assert.equal(fired[0].node.id, 'a');
        assert.equal(fired[0].target, 'icon-1');
    });

    it('aims the context menu at the nearest node with an id, not at id-less label markup', async () => {
        tree = create(() => [{id: 'a', text: 'A', children: []}], {nodeMenu: () => true});
        await tree.reload();

        const fired = [];
        tree.on('menu', data => fired.push(data));
        tree.onContextMenu({path: [{cls: [], tagName: 'b'}, {id: tree.id + '__a', cls: [tree.itemCls]}]});

        assert.equal(fired.length, 1);
        assert.equal(fired[0].target, tree.id + '__a');
    });

    it('openPath() loads lazy levels down the path and selects the last node', async () => {
        const asked = [];

        tree = create(async node => {
            asked.push(node?.id ?? null);
            await new Promise(resolve => setTimeout(resolve, 5));
            return node ? [{id: node.id + '/x', text: 'x'}, {id: node.id + '/y', text: 'y'}] : [{id: 'r', text: 'R'}]
        }, {autoLoad: true});

        let selected;
        tree.selectNode = id => selected = id;

        // autoLoad still runs: openPath waits for it
        const node = await tree.openPath(['r', 'r/y', 'r/y/x']);

        assert.equal(node.id, 'r/y/x');
        assert.equal(selected, 'r/y/x');
        assert.deepEqual(asked, [null, 'r', 'r/y']);
        assert.deepEqual(ids(tree), ['r', 'r/x', 'r/y', 'r/y/x', 'r/y/y']);

        assert.equal(await tree.openPath(['r', 'nope']), null);
        // a node that exists, but not under the previous one of the path
        assert.equal(await tree.openPath(['r/y', 'r/x']), null);
    });

    it('pages: "Show more..." loads the next page with its position, openPath() pages on', async () => {
        const positions = [];

        tree = create((node, {position}) => {
            positions.push(position);
            const all = ['1', '2', '3', '4', '5'];
            return {nodes: all.slice(position, position + 2).map(id => ({id, text: id, children: []})), hasMore: position + 2 < all.length}
        });
        await tree.reload();

        assert.deepEqual(ids(tree), ['1', '2', '__more__']);
        assert.ok(tree.createItem(tree.store.get('__more__'), 2).cls.includes('go-tree-more'));

        // a click on the row asks for the next page
        tree.onClick({path: [{id: tree.id + '____more__', cls: [tree.itemCls]}]});
        await tree.pending.get(tree.roots);
        assert.deepEqual(ids(tree), ['1', '2', '3', '4', '__more__']);

        tree.selectNode = () => {};
        assert.equal((await tree.openPath(['5'])).id, '5');
        assert.deepEqual(ids(tree), ['1', '2', '3', '4', '5']);
        assert.deepEqual(positions, [0, 2, 4]);
    });

    it('without consumed, a page whose nodes are shown already ends the paging, also in openPath()', async () => {
        let calls = 0;

        tree = create(() => (calls++, {nodes: [{id: '1', text: '1', children: []}], hasMore: true}));
        await tree.reload();
        await tree.loadMore(null);

        assert.deepEqual(ids(tree), ['1']);

        await tree.reload();
        calls = 0;
        assert.equal(await tree.openPath(['missing']), null);
        assert.equal(calls, 1);
    });

    it('a parent whose child page brought no nodes but has more keeps its expander', async () => {
        let lastEmpty = false;

        tree = create((node, {position}) => node
            ? (position && !lastEmpty ? {nodes: [{id: 'c', text: 'C', children: []}], hasMore: false, consumed: 1} : {nodes: [], hasMore: !position, consumed: 1})
            : [{id: 'p', text: 'P', expanded: true}]);
        await tree.reload();

        const caret = () => find(tree.createItemContent(tree.store.get('p')), 'go-tree-caret');

        assert.deepEqual(ids(tree), ['p', '__more__p']);
        assert.ok(!caret().cls.includes('go-tree-leaf'));
        assert.equal(caret().text, 'expand_more');

        await tree.loadMore('p');
        assert.deepEqual(ids(tree), ['p', 'c']);

        // the last page empty too: the parent becomes a leaf
        lastEmpty = true;
        await tree.reloadNode('p');
        assert.ok(!caret().cls.includes('go-tree-leaf'));
        await tree.loadMore('p');
        assert.deepEqual(ids(tree), ['p']);
        assert.ok(tree.store.get('p').state.includes('leaf'));
        assert.equal(caret().text, '');
    });

    it('pages by the rows the provider consumed, also over a page without nodes', async () => {
        const positions = [];

        // a page of 2 query rows of which /get returned 1, then one of which it returned none
        tree = create((node, {position}) => {
            positions.push(position);
            const pages = {0: ['1'], 2: [], 4: ['5']};
            return {nodes: pages[position].map(id => ({id, text: id, children: []})), hasMore: position + 2 < 5, consumed: position < 4 ? 2 : 1}
        });
        await tree.reload();
        assert.deepEqual(ids(tree), ['1', '__more__']);

        await tree.loadMore(null);
        assert.deepEqual(ids(tree), ['1', '__more__']);

        tree.selectNode = () => {};
        assert.equal((await tree.openPath(['5'])).id, '5');
        assert.deepEqual(ids(tree), ['1', '5']);
        assert.deepEqual(positions, [0, 2, 4]);
    });

    it('a node moved out of a paged level moves its next page up one', async () => {
        const positions = [];

        tree = create((node, {position}) => {
            positions.push(position);
            return node ? [] : {nodes: [{id: 'a', text: 'a', children: []}, {id: 'b', text: 'b', children: []}].slice(position, position + 2), hasMore: true}
        });
        await tree.reload();
        tree.moveNode('a', 'b');
        await tree.loadMore(null);

        assert.deepEqual(positions, [0, 1])
    });

    it('a page of shown nodes only that moves on keeps paging', async () => {
        // page size 1: a child of A moved to the roots before A brings A again at position 1
        let server = ['A', 'B'];
        const positions = [];

        tree = create((node, {position}) => {
            if (node) {
                return [{id: 'c', text: 'c', children: []}]
            }
            positions.push(position);
            return {nodes: server.slice(position, position + 1).map(id => ({id, text: id})), hasMore: position + 1 < server.length, consumed: 1}
        });
        await tree.reload();
        await tree.expand('A');
        tree.moveNode('c', 'A', 'before');
        server = ['c', 'A', 'B'];

        assert.equal(await tree.loadMore(null), true);
        assert.deepEqual(ids(tree), ['c', 'A', '__more__']);
        await tree.loadMore(null);
        assert.deepEqual(ids(tree), ['c', 'A', 'B']);
        assert.deepEqual(positions, [0, 1, 2]);
    });

    it('a page that does not move on ends paging, the first one too', async () => {
        tree = create(() => ({nodes: [], hasMore: true, consumed: 0}));
        await tree.reload();
        assert.deepEqual(ids(tree), []);
        assert.equal(await tree.loadMore(null), undefined);
        tree.destroy();

        tree = create((node, {position}) => position ? {nodes: [], hasMore: true, consumed: 0} : {nodes: [{id: 'a', text: 'a'}], hasMore: true});
        await tree.reload();
        assert.deepEqual(ids(tree), ['a', '__more__']);
        assert.equal(await tree.loadMore(null), false);
        assert.deepEqual(ids(tree), ['a']);
    });

    it('a move into a paged level while a page loads drops the page and reads it again', async () => {
        // page size 2, roots A B C D, children x y of A
        let server = ['A', 'B', 'C', 'D'], release;
        const positions = [];

        tree = create(async (node, {position}) => {
            if (node) {
                return node.id === 'A' ? [{id: 'x', text: 'x'}, {id: 'y', text: 'y'}] : []
            }
            positions.push(position);
            const page = {nodes: server.slice(position, position + 2).map(id => ({id, text: id})), hasMore: position + 2 < server.length, consumed: Math.min(2, server.length - position)};
            positions.length === 2 && await new Promise(resolve => release = resolve);
            return page
        });
        await tree.reload();
        await tree.expand('A');
        tree.moveNode('x', 'A', 'before');
        server = ['x', 'A', 'B', 'C', 'D'];

        const loading = tree.loadMore(null);
        await new Promise(resolve => setTimeout(resolve));
        tree.moveNode('y', 'B', 'after');
        server = ['x', 'A', 'B', 'y', 'C', 'D'];
        release();
        await loading;
        while (await tree.loadMore(null));

        assert.deepEqual(tree.roots.map(node => node.id), ['x', 'A', 'B', 'y', 'C', 'D']);
    });

    for (const readsAfter of [false, true]) {
        it(`a move out of the level while a page loads drops the page and reads again from the shifted position (provider reads ${readsAfter ? 'after' : 'before'} the move)`, async () => {
            let server = ['a', 'b', 'c', 'd', 'e'], release;
            const positions = [];

            tree = create(async (node, {position}) => {
                if (node) {
                    return []
                }
                positions.push(position);
                const read = () => ({nodes: server.slice(position, position + 2).map(id => ({id, text: id, children: []})), hasMore: position + 2 < server.length});
                let page = read();
                if (positions.length === 2) {
                    await new Promise(resolve => release = resolve);
                    readsAfter && (page = read());
                }
                return page
            });
            await tree.reload();

            const loading = tree.loadMore(null);
            await new Promise(resolve => setTimeout(resolve));
            tree.moveNode('a', 'b');
            server = ['b', 'c', 'd', 'e'];
            release();
            assert.equal(await loading, true);
            while (await tree.loadMore(null));

            assert.deepEqual(positions, [0, 2, 1, 3]);
            assert.deepEqual(ids(tree), ['b', 'c', 'd', 'e']);
        });
    }

    describe('saved moves never make paging skip a root (page size 1, roots A B C, child x of A)', () => {
        let server;

        const pageTree = () => {
            server = ['A', 'B', 'C'];
            tree = create((node, {position}) => {
                if (node) {
                    return node.id === 'A' ? [{id: 'x', text: 'x'}] : []
                }
                return {nodes: server.slice(position, position + 1).map(id => ({id, text: id})), hasMore: position + 1 < server.length, consumed: 1}
            });
            return tree.reload()
        };

        const rootsAfterPaging = async () => {
            while (await tree.loadMore(null));
            return tree.roots.map(node => node.id)
        };

        it('x moved to the roots and back before paging', async () => {
            await pageTree();
            await tree.expand('A');
            tree.moveNode('x', null);
            tree.moveNode('x', 'A');

            assert.deepEqual(await rootsAfterPaging(), ['A', 'B', 'C']);
        });

        it('x moved before A, a page, x moved back', async () => {
            await pageTree();
            await tree.expand('A');
            tree.moveNode('x', 'A', 'before');
            server = ['x', 'A', 'B', 'C'];
            await tree.loadMore(null);
            tree.moveNode('x', 'A');
            server = ['A', 'B', 'C'];

            assert.deepEqual(await rootsAfterPaging(), ['A', 'B', 'C']);
        });

        it('A moved to the end of the roots', async () => {
            await pageTree();
            tree.moveNode('A', null);
            server = ['B', 'C', 'A'];

            assert.deepEqual(await rootsAfterPaging(), ['B', 'C', 'A']);
        });

        it('A moved to the end of the roots at position 0 while a page that reads A loads', async () => {
            let release;

            await pageTree();
            await tree.expand('A');
            tree.moveNode('x', null);
            tree.moveNode('x', 'A');
            const provider = tree.nodeProvider;
            tree.nodeProvider = async (node, options) => {
                const page = provider(node, options);
                await new Promise(resolve => release = resolve);
                return page
            };
            const loading = tree.loadMore(null);
            await new Promise(resolve => setTimeout(resolve));
            tree.moveNode('A', null);
            server = ['B', 'C', 'A'];
            tree.nodeProvider = provider;
            release();
            await loading;

            assert.deepEqual(await rootsAfterPaging(), ['B', 'C', 'A']);
        });

        it('A moved under x (children not loaded) while a page that brings A again loads', async () => {
            let release;

            await pageTree();
            await tree.expand('A');
            tree.moveNode('x', 'A', 'before');
            server = ['x', 'A', 'B', 'C'];
            const provider = tree.nodeProvider;
            tree.nodeProvider = async (node, options) => {
                const page = provider(node, options);
                await new Promise(resolve => release = resolve);
                return page
            };
            const loading = tree.loadMore(null);
            await new Promise(resolve => setTimeout(resolve));
            tree.moveNode('A', 'x');
            server = ['x', 'B', 'C'];
            tree.nodeProvider = provider;
            release();
            await loading;

            assert.deepEqual(await rootsAfterPaging(), ['x', 'B', 'C']);
        });
    });

    it('a badge change is part of the row state, also in reloadNode()', async () => {
        let badge = 1;

        tree = create(node => node ? [{id: 'c', text: 'C', badge, children: []}] : [{id: 'p', text: 'P', expanded: true}]);
        await tree.reload();

        const before = tree.store.get('c').state;
        badge = 2;
        await tree.reloadNode('p');

        assert.notEqual(tree.store.get('c').state, before);
        assert.ok(tree.expandedIds.has('p'));
    });

    it('updateNode() patches a loaded node in place, getNodes() lists the loaded nodes', async () => {
        let loads = 0;
        tree = create(node => {
            loads++;
            return node ? [{id: 'a1', text: 'A1', children: []}] : [{id: 'a', text: 'A', expanded: true}, {id: 'b', text: 'B', children: []}]
        });
        await tree.reload();
        loads = 0;

        assert.deepEqual(tree.getNodes().map(node => node.id).sort(), ['a', 'a1', 'b']);
        assert.equal(tree.updateNode('missing', {text: 'X'}), false);

        const a = tree.getNode('a');
        assert.equal(tree.updateNode('a', {id: 'z', text: 'Renamed', icon: 'build', cls: ['red']}), true);
        assert.equal(tree.getNode('a'), a);
        assert.equal(tree.store.get('a').text, 'Renamed');
        assert.ok(tree.store.get('a').state.includes('build'));
        assert.ok(tree.createItem(tree.store.get('a'), 0).cls.includes('red'));

        // new children replace the loaded subtree; undefined makes the node lazy again
        tree.updateNode('a', {children: [{id: 7, text: 'Seven', children: []}]});
        assert.equal(tree.getNode('a1'), undefined);
        assert.equal(tree.getParentNode('7').id, 'a');
        assert.deepEqual(ids(tree), ['a', '7', 'b']);

        tree.updateNode('a', {children: undefined});
        assert.equal(tree.getNode('7'), undefined);
        await tree.expand('a');
        assert.deepEqual(ids(tree), ['a', 'a1', 'b']);
        assert.equal(loads, 1);
    });

    it('updateNode() children: string ids on all levels, expanded children load, ignored during a load', async () => {
        let release;
        tree = create(node => {
            if (!node) return [{id: 'a', text: 'A', expanded: true, children: []}, {id: 'b', text: 'B'}];
            if (node.id === 'b') return new Promise(resolve => release = () => resolve([{id: 'b1', text: 'B1', children: []}]));
            return [{id: 'lazy1', text: 'L1', children: []}]
        });
        await tree.reload();

        tree.updateNode('a', {children: [{id: 1, text: 'One', expanded: true, children: [{id: 77, text: 'Deep', children: []}]},
            {id: 2, text: 'Lazy', expanded: true}]});
        assert.equal(tree.getParentNode(77).id, '1');
        await new Promise(resolve => setTimeout(resolve, 5));
        assert.deepEqual(ids(tree), ['a', '1', '77', '2', 'lazy1', 'b']);

        const expanding = tree.expand('b');
        assert.equal(tree.updateNode('b', {text: 'Bee', children: [{id: 'x', text: 'X', children: []}]}), true);
        release();
        await expanding;
        assert.equal(tree.getNode('x'), undefined);
        assert.equal(tree.store.get('b').text, 'Bee');
        assert.deepEqual(tree.getNode('b').children.map(node => node.id), ['b1']);
    });

    it('updateNode() check goes through setChecked()', async () => {
        tree = create(() => [{id: 'a', text: 'A', check: true, children: []}]);
        await tree.reload();
        const fired = [];
        tree.on('checkChange', data => fired.push(data.checked));

        tree.updateNode('a', {check: false});
        assert.equal(tree.getNode('a').check, false);
        assert.deepEqual(fired, [false]);
    });

    it('dragNodes / dropOn / dropBetween switch the drag and drop attributes after construction', async () => {
        tree = create(() => [{id: 'a', text: 'A', children: []}]);
        assert.equal(tree.vdom.data?.goDrag, undefined);

        tree.dragNodes = true;
        assert.equal(tree.vdom.data.goDrag, '.' + tree.itemCls);
        assert.equal(tree.vdom.data.goDrop, undefined);

        tree.dropOn = true;
        tree.dropBetween = true;
        assert.equal(tree.vdom.data.goDrop, '.' + tree.itemCls);
        assert.equal(tree.vdom.data.goDropPos, 'both');

        tree.dropOn = false;
        assert.equal(tree.vdom.data.goDropPos, 'between');

        tree.dragNodes = false;
        tree.dropBetween = false;
        assert.equal(tree.vdom.data.goDrag, undefined);
        assert.equal(tree.vdom.data.goDrop, undefined);
        assert.equal(tree.vdom.data.goDropPos, undefined);
        // the group stays: switching on again needs no new setup
        assert.equal(tree.vdom.data.goDropGroup, tree.id);
    });

    it('a tree created with dragNodes has the drag attribute', () => {
        tree = create(() => [], {dragNodes: true});
        assert.equal(tree.vdom.data.goDrag, '.' + tree.itemCls);
    });

    describe('multi-selection', () => {
        const nodes = () => [
                  {id: 'a', text: 'A', expanded: true, children: [{id: 'a1', text: 'A1', children: []}, {id: 'a2', text: 'A2', children: []}]},
                  {id: 'b', text: 'B', children: []},
                  {id: 'c', text: 'C', children: []}
              ],
              multi = (config = {}) => create(nodes, {multiSelect: true, selectionModel: {module: TreeSelectionModel}, ...config}),
              click = (id, keys = {}) => tree.selectionModel.onListClick({currentTarget: tree.id + '__' + id, ...keys}),
              selected = () => tree.getSelectedNodes().map(node => node.id);

        it('a click on a caret, check box or row menu keeps the selection (neo 14.2 delegates by the item)', async () => {
            tree = multi();
            await tree.reload();

            click('a');
            click('b', {ctrlKey: true});
            ['go-tree-caret', 'go-check', 'go-row-menu'].forEach(cls => tree.selectionModel.onListClick({
                currentTarget: tree.id + '__c',
                path         : [{id: 'x', cls: ['go-icon', cls]}, {id: tree.id + '__c', cls: ['neo-list-item']}]
            }));

            assert.deepEqual(selected(), ['a', 'b'])
        });

        it('a click selects one node, Ctrl / Cmd toggles, Shift adds', async () => {
            tree = multi();
            await tree.reload();

            const fired = [];
            tree.on('selectionChange', ({nodes}) => fired.push(nodes.map(node => node.id)));

            click('a');
            click('b', {ctrlKey: true});
            click('c', {metaKey: true});
            assert.deepEqual(selected(), ['a', 'b', 'c']);

            click('b', {metaKey: true});
            assert.deepEqual(selected(), ['a', 'c']);

            click('a1', {shiftKey: true});
            // Shift never removes
            click('a1', {shiftKey: true});
            assert.deepEqual(selected(), ['a', 'c', 'a1']);

            const before = fired.length;
            click('b');
            assert.deepEqual(selected(), ['b']);
            // one event, no empty one in between
            assert.deepEqual(fired.slice(before), [['b']]);

            // a click on one of several selected nodes keeps only that one
            click('c', {ctrlKey: true});
            click('c');
            assert.deepEqual(selected(), ['c']);
            assert.deepEqual(fired.at(-1), ['c']);

            // selectNode() selects only that node
            click('c', {ctrlKey: true});
            tree.selectNode('a2');
            assert.deepEqual(selected(), ['a2']);
        });

        it('a click selects the node of an id with "__"; selectNode() of the selected one fires nothing', async () => {
            tree = create(() => [{id: 'a', text: 'A', children: []}, {id: 'a__b', text: 'AB', children: []}], {selectionModel: {module: TreeSelectionModel}});
            await tree.reload();

            click('a__b');
            assert.deepEqual(selected(), ['a__b']);

            let count = 0;
            tree.on('selectionChange', () => count++);
            tree.selectNode('a__b');
            assert.equal(count, 0);
        });

        it('without multiSelect the modifiers select one node', async () => {
            tree = create(nodes, {selectionModel: {module: TreeSelectionModel}});
            await tree.reload();

            click('a');
            click('b', {ctrlKey: true});
            click('c', {shiftKey: true});
            assert.deepEqual(selected(), ['c']);
        });

        it('the selection is locked while dragging', async () => {
            tree = multi();
            await tree.reload();

            click('a');
            tree.dragging = true;
            click('b');
            click('c', {ctrlKey: true});
            tree.selectNode('b');
            tree.selectionModel.deselectAll();
            assert.deepEqual(selected(), ['a']);

            tree.dragging = false;
            click('b');
            assert.deepEqual(selected(), ['b']);
        });

        it('a drag of a selected node drops all selected (topmost) nodes, not into their subtree', async () => {
            tree = multi();
            tree.dropOn = true;
            await tree.reload();

            const drops = [],
                  drop  = (target, source) => tree.onNodeDrop({targetId: tree.id + '__' + target, position: 'on', source: {rootId: tree.id, itemId: tree.id + '__' + source}});

            tree.on('drop', data => drops.push(data));

            click('a');
            click('a1', {ctrlKey: true});
            click('b', {ctrlKey: true});

            drop('c', 'b');
            assert.equal(drops.length, 1);
            assert.equal(drops[0].dragNode.id, 'b');
            assert.equal(drops[0].dragSource.itemId, tree.id + '__b');
            // a1 goes with a
            assert.deepEqual(drops[0].dragNodes.map(node => node.id), ['a', 'b']);

            // c is not selected: only c is dragged
            drop('b', 'c');
            assert.deepEqual(drops[1].dragNodes.map(node => node.id), ['c']);

            // a2 is in the subtree of a, which is dragged along with b
            drop('a2', 'b');
            assert.equal(drops.length, 2);
        });

        it('the drag ghost lists up to five names and "and N more"', async () => {
            tree = create(() => Array.from({length: 7}, (_, i) => ({id: 'n' + i, text: 'N' + i, children: []})),
                {multiSelect: true, selectionModel: {module: TreeSelectionModel}});
            tree.dragNodes = true;
            await tree.reload();

            click('n0');
            assert.deepEqual(JSON.parse(tree.vdom.data.goDragGhost), []);

            for (let i = 1; i < 7; i++) {
                click('n' + i, {ctrlKey: true});
            }

            assert.deepEqual(JSON.parse(tree.vdom.data.goDragGhost), ['N0', 'N1', 'N2', 'N3', 'N4', 'and 2 more']);
        });
    });

    describe('search', () => {
        // r ─ p ─ hit1 ─ (lazy)
        //       └ q
        //   └ s
        const children = {r: ['p', 's'], p: ['hit1', 'q'], hit1: ['deep'], q: [], s: [], deep: []},
              provider = node => (node ? children[node.id] : ['r']).map(id => ({id, text: id.toUpperCase(), ...(children[id].length ? {} : {children: []})}));

        it('nests the flat hits and ancestors, marks the hits, keeps a hit lazy, puts an orphan on top', async () => {
            tree = create(provider, {searchProvider: query => [
                {id: 'r', parentId: null, text: 'R'},
                {id: 'p', parentId: 'r', text: 'P'},
                {id: 'hit1', parentId: 'p', text: 'HIT1', hit: true},
                // its parent is not readable
                {id: 'orphan', parentId: 'secret', text: 'ORPHAN', hit: true, children: []}
            ]});
            await tree.reload();

            const fired = [];
            tree.on('search', data => fired.push(data.query));

            await tree.search(' hit ');
            assert.equal(tree.isSearching(), true);
            assert.deepEqual(fired, ['hit']);
            assert.deepEqual(ids(tree), ['r', 'p', 'hit1', 'orphan']);
            assert.ok(tree.createItem(tree.store.get('hit1'), 2).cls.includes('go-tree-hit'));
            assert.ok(!tree.createItem(tree.store.get('p'), 1).cls.includes('go-tree-hit'));

            // the hit's own children come from the nodeProvider
            await tree.expand('hit1');
            assert.deepEqual(ids(tree), ['r', 'p', 'hit1', 'deep', 'orphan']);
        });

        it('reloadNode() while searching settles with the search run, also when it fails', async () => {
            let fail = false, runs = 0;

            tree = create(provider, {searchProvider: async () => {
                runs++;
                if (fail) throw new Error('offline');
                return [{id: 'r', text: 'R', hit: true, children: []}]
            }});
            await tree.search('r');
            runs = 0;

            fail = true;
            const first  = tree.reloadNode('r'),
                  second = tree.reloadNode('r');
            await assert.rejects(first, /offline/);
            await assert.rejects(second, /offline/);
            assert.equal(runs, 1);

            fail = false;
            await tree.reloadNode('r');
            assert.equal(runs, 2);

            // leaving the search settles a scheduled run
            const left = tree.reloadNode('r');
            await tree.search('');
            await left;
            assert.equal(runs, 2);
        });

        it('drops an older answer', async () => {
            const answers = {};

            tree = create(provider, {searchProvider: query => new Promise(resolve => answers[query] = resolve)});

            const first  = tree.search('first'),
                  second = tree.search('second');

            answers.second([{id: 'b', text: 'B', hit: true, children: []}]);
            await second;
            answers.first([{id: 'a', text: 'A', hit: true, children: []}]);
            await first;

            assert.deepEqual(ids(tree), ['b']);
        });

        it('re-runs on reload() and, debounced, on reloadNode() / moveNode()', async () => {
            let runs = 0;

            tree = create(provider, {searchProvider: () => {
                runs++;
                return [{id: 'r', text: 'R'}, {id: 's', parentId: 'r', text: 'S', hit: true, children: []}]
            }});

            await tree.search('s');
            await tree.reload();
            assert.equal(runs, 2);

            tree.reloadNode('r');
            assert.equal(tree.moveNode('s', null), true);
            assert.equal(runs, 2);

            await new Promise(resolve => setTimeout(resolve, 350));
            await tree.loadPromise;
            assert.equal(runs, 3);
            assert.deepEqual(ids(tree), ['r', 's']);
        });

        it('reset restores the expanded nodes of before and reveals the node selected during the search', async () => {
            tree = create(provider, {
                selectionModel: {module: TreeSelectionModel},
                searchProvider: () => [
                    {id: 'r', text: 'R'},
                    {id: 'p', parentId: 'r', text: 'P'},
                    {id: 'q', parentId: 'p', text: 'Q', hit: true, children: []}
                ]
            });
            await tree.reload();
            await tree.expand('r');
            assert.deepEqual(ids(tree), ['r', 'p', 's']);

            await tree.search('q');
            tree.selectionModel.onListClick({currentTarget: tree.id + '__q'});

            await tree.search('');
            assert.equal(tree.isSearching(), false);
            // r was expanded before; p is expanded to reveal q
            assert.deepEqual(ids(tree), ['r', 'p', 'hit1', 'q', 's']);
            assert.deepEqual(tree.getSelectedNodes().map(node => node.id), ['q']);
        });
    });

    describe('stateId', () => {
        // r > p > q (lazy), r > s; parents for revealNode()
        const parents  = {r: null, p: 'r', q: 'p', s: 'r', x: 'gone'},
              provider = async node => {
                  await new Promise(resolve => setTimeout(resolve, 2));
                  if (!node) return [{id: 'r', text: 'R'}];
                  if (node.id === 'r') return [{id: 'p', text: 'P'}, {id: 's', text: 'S', children: []}];
                  if (node.id === 'p') return [{id: 'q', text: 'Q', children: []}];
                  return []
              },
              stateTree = (stored, config = {}) => {
                  const t = create(provider, {
                      stateId       : 'test-tree',
                      selectionModel: {module: TreeSelectionModel},
                      parentProvider: id => parents[id],
                      ...config
                  });

                  t.written   = [];
                  t.readState = async () => stored;
                  t.writeState = state => {t.saveTimer = null; t.written.push(structuredClone(state))};
                  return t
              };

        it('cleanState() keeps the latest 200 ids as strings and drops empty ones', () => {
            const ids = Array.from({length: 250}, (_, i) => i);

            assert.deepEqual(Tree.cleanState({expandedIds: [1, '', null, '2', 1], selectedId: 5}), {expandedIds: ['1', '2'], selectedId: '5'});
            assert.equal(Tree.cleanState({expandedIds: ids}).expandedIds.length, 200);
            assert.equal(Tree.cleanState({expandedIds: ids}).expandedIds[0], '50');
            assert.deepEqual(Tree.cleanState(null), {expandedIds: [], selectedId: null});
        });

        it('after a load expands the saved ids level by level and selects the saved node with ignoreDetail', async () => {
            tree = stateTree({expandedIds: ['r', 'p'], selectedId: 'q'});

            const changes = [];
            tree.on('selectionChange', ({nodes, ignoreDetail}) => changes.push([nodes.map(n => n.id), ignoreDetail]));

            await tree.reload();

            assert.deepEqual(ids(tree), ['r', 'p', 'q', 's']);
            assert.deepEqual(changes.at(-1), [['q'], true]);

            // a click afterwards is a normal selection
            tree.selectionModel.onListClick({currentTarget: tree.id + '__s'});
            assert.deepEqual(changes.at(-1), [['s'], false]);
        });

        it('reveals a saved node whose parents are not expanded through parentProvider', async () => {
            tree = stateTree({expandedIds: [], selectedId: 'q'});
            await tree.reload();

            assert.deepEqual(ids(tree), ['r', 'p', 'q', 's']);
            assert.deepEqual(tree.getSelectedNodes().map(n => n.id), ['q']);
        });

        it('does not select the saved node when it is not in the tree or the user selected one meanwhile', async () => {
            tree = stateTree({expandedIds: [], selectedId: 'x'});
            await tree.reload();
            assert.deepEqual(tree.getSelectedNodes(), []);
            assert.equal(await tree.revealNode('x'), null);
            tree.destroy();

            tree = stateTree({expandedIds: ['r'], selectedId: 'q'});
            tree.on('load', () => tree.selectNode('r'));
            await tree.reload();
            assert.deepEqual(tree.getSelectedNodes().map(n => n.id), ['r']);
        });

        it('saves expanded and selected ids debounced, keeping saved ids of nodes not loaded', async () => {
            tree = stateTree({expandedIds: ['other-vessel', 'r'], selectedId: null});
            await tree.reload();
            await new Promise(resolve => setTimeout(resolve, 600));
            tree.written.length = 0;

            await tree.expand('p');
            tree.collapse('r');
            tree.selectionModel.onListClick({currentTarget: tree.id + '__r'});
            assert.equal(tree.written.length, 0);

            await new Promise(resolve => setTimeout(resolve, 600));
            assert.deepEqual(tree.written, [{expandedIds: ['other-vessel', 'p'], selectedId: 'r'}]);
        });

        it('keeps a saved child expansion while its parent is restored, and a click before the read is saved', async () => {
            let release;
            tree = stateTree({expandedIds: ['r', 'p'], selectedId: null});
            const read = tree.readState;
            tree.readState = () => new Promise(resolve => release = () => resolve(read()));

            const loading = tree.reload();
            await new Promise(resolve => setTimeout(resolve, 10));
            tree.selectNode('r');
            release();
            await loading;
            await new Promise(resolve => setTimeout(resolve, 600));

            assert.deepEqual(tree.written.at(-1), {expandedIds: ['r', 'p'], selectedId: 'r'});
        });

        it('a destroy during the restore does not reject reload()', async () => {
            tree = stateTree({expandedIds: ['r', 'p'], selectedId: 'q'});
            const loading = tree.reload();
            tree.on('expand', () => tree.destroy());
            await loading;
            tree = null;
        });

        it('writes a pending change on destroy and nothing before the state was read', async () => {
            tree = stateTree({expandedIds: [], selectedId: null});
            tree.saveState();
            assert.equal(tree.saveTimer, null);

            await tree.reload();
            await tree.expand('r');

            const written = tree.written;
            tree.destroy();
            tree = null;
            assert.deepEqual(written, [{expandedIds: ['r'], selectedId: null}]);
        });
    });
    describe('checked state', () => {
        // r > p > q (lazy), r > s; u lazy under q
        const parents  = {r: null, p: 'r', q: 'p', s: 'r', u: 'q', far: 'gone'},
              provider = async node => {
                  await new Promise(resolve => setTimeout(resolve, 2));
                  if (!node) return [{id: 'r', text: 'R', check: false}];
                  if (node.id === 'r') return [{id: 'p', text: 'P', check: false}, {id: 's', text: 'S', check: false, children: []}];
                  if (node.id === 'p') return [{id: 'q', text: 'Q', check: false}];
                  if (node.id === 'q') return [{id: 'u', text: 'U', check: false, children: []}];
                  return []
              },
              checkTree = (stored, config = {}) => {
                  const t = create(provider, {
                      stateId       : 'test-tree',
                      parentProvider: id => parents[id],
                      ...config
                  });

                  t.written   = [];
                  t.readState = async () => stored;
                  t.writeState = state => {t.saveTimer = null; t.written.push(structuredClone(state))};
                  return t
              },
              checked = tree => tree.getChecked().map(n => n.id).sort(),
              click   = id => tree.onClick({path: [{cls: ['go-check']}, {cls: [tree.itemCls], id: tree.id + '__' + id}]});

        it('a lazy node is born with its saved check, also loaded an hour later', async () => {
            tree = checkTree({expandedIds: ['r'], selectedId: null, checkedIds: ['q', 'far']});
            await tree.reload();
            assert.deepEqual(checked(tree), []);

            await tree.expand('p');
            assert.deepEqual(checked(tree), ['q']);
            assert.deepEqual(tree.getCheckedIds().sort(), ['far', 'q']);
        });

        it('without saved checks the provider decides; a click saves them, ids not loaded included', async () => {
            tree = checkTree({expandedIds: ['r'], selectedId: null});
            await tree.reload();
            assert.equal(tree.savedChecks, null);

            tree.setChecked('s', true);
            await new Promise(resolve => setTimeout(resolve, 600));
            assert.deepEqual(tree.written.at(-1).checkedIds, ['s']);
        });

        it('checkCascade: a click checks the loaded subtree, the ancestors follow, one checkChange', async () => {
            tree = checkTree({expandedIds: ['r', 'p'], selectedId: null, checkedIds: []}, {checkCascade: true});
            await tree.reload();

            const events = [];
            tree.on('checkChange', ({node, checked}) => events.push([node.id, checked]));

            click('p');
            await new Promise(resolve => setTimeout(resolve, 5));
            assert.deepEqual(checked(tree), ['p', 'q']);
            assert.deepEqual(events, [['p', true]]);

            // the last unchecked child checks the parent
            click('s');
            await new Promise(resolve => setTimeout(resolve, 5));
            assert.deepEqual(checked(tree), ['p', 'q', 'r', 's']);

            // a child loaded under a checked node is born checked and saved
            await tree.expand('q');
            assert.deepEqual(checked(tree), ['p', 'q', 'r', 's', 'u']);

            // unchecking a child unchecks every ancestor
            click('u');
            await new Promise(resolve => setTimeout(resolve, 5));
            assert.deepEqual(checked(tree), ['s']);
            assert.deepEqual(tree.getCheckedIds(), ['s']);
        });

        it('checkCascade down: the subtree follows a click, the ancestors keep their own check', async () => {
            tree = checkTree({expandedIds: ['r', 'p'], selectedId: null, checkedIds: []}, {checkCascade: 'down'});
            await tree.reload();

            click('p');
            await new Promise(resolve => setTimeout(resolve, 5));
            assert.deepEqual(checked(tree), ['p', 'q']);

            // all children checked: the parent stays unchecked
            click('s');
            await new Promise(resolve => setTimeout(resolve, 5));
            assert.deepEqual(checked(tree), ['p', 'q', 's']);

            click('r');
            await new Promise(resolve => setTimeout(resolve, 5));
            assert.deepEqual(checked(tree), ['p', 'q', 'r', 's']);

            // unchecking a child leaves its ancestors checked
            click('q');
            await new Promise(resolve => setTimeout(resolve, 5));
            assert.deepEqual(checked(tree), ['p', 'r', 's']);

            // a reload keeps the saved uncheck under the checked parent
            await tree.reload();
            assert.deepEqual(checked(tree), ['p', 'r', 's']);
            assert.deepEqual(tree.getCheckedIds().sort(), ['p', 'r', 's']);
        });

        it('checkCascade: unchecking a node drops saved ids under it that are not loaded', async () => {
            tree = checkTree({expandedIds: ['r'], selectedId: null, checkedIds: ['p', 'u', 'far']}, {checkCascade: true});
            await tree.reload();

            click('p');
            await new Promise(resolve => setTimeout(resolve, 10));
            assert.deepEqual(tree.getCheckedIds(), ['far']);
        });

        it('soloNode() unchecks everything, saved ids included, and checks the subtree', async () => {
            tree = checkTree({expandedIds: ['r', 'p'], selectedId: null, checkedIds: ['s', 'far']});
            await tree.reload();

            const events = [];
            tree.on('checkChange', ({node}) => events.push(node.id));

            tree.soloNode('p');
            assert.deepEqual(checked(tree), ['p', 'q']);
            assert.deepEqual(tree.getCheckedIds().sort(), ['p', 'q']);
            assert.deepEqual(events, ['p']);
        });

        it('a check clicked before the State was read wins over the saved ones and is saved', async () => {
            for (const stored of [{checkedIds: []}, {}]) {
                let release;
                tree = checkTree({expandedIds: [], selectedId: null, ...stored});
                const read = tree.readState;
                tree.readState = () => new Promise(resolve => release = () => resolve(read()));

                const loading = tree.reload();
                await new Promise(resolve => setTimeout(resolve, 10));
                tree.setChecked('r', true);
                release();
                await loading;
                await new Promise(resolve => setTimeout(resolve, 600));

                assert.deepEqual(checked(tree), ['r']);
                assert.deepEqual(tree.written.at(-1).checkedIds, ['r']);
                tree.destroy();
            }
            tree = null;
        });

        it('checkCascade: a search hiding a sibling does not check the parent', async () => {
            tree = checkTree({expandedIds: [], selectedId: null, checkedIds: []}, {
                checkCascade  : true,
                searchProvider: () => [{id: 'r', text: 'R', check: false}, {id: 'p', parentId: 'r', text: 'P', check: false, hit: true}]
            });
            await tree.reload();
            await tree.search('p');

            click('p');
            await new Promise(resolve => setTimeout(resolve, 5));
            assert.deepEqual(tree.getCheckedIds(), ['p']);
        });

        it('soloNode() of an only child leaves its parent unchecked', async () => {
            tree = checkTree({expandedIds: ['r', 'p'], selectedId: null, checkedIds: []});
            await tree.reload();

            tree.soloNode('q');
            assert.deepEqual(tree.getCheckedIds(), ['q']);
        });

        it('reloadBranches() of the old and the new parent keeps the moved node, in any answer order', async () => {
            for (const first of ['p', 's']) {
                let moved = false;
                const hold = {};
                tree = create(async node => {
                    if (!node) return [{id: 'r', text: 'R', expanded: true}];
                    if (node.id === 'r') return [{id: 'p', text: 'P', expanded: true}, {id: 's', text: 'S', expanded: true}];
                    await new Promise(resolve => hold[node.id] = resolve);
                    const inP = node.id === 'p' ? !moved : moved;
                    return inP ? [{id: 'x', text: 'X', children: []}] : []
                });
                const loading = tree.reload();
                await new Promise(resolve => setTimeout(resolve, 5));
                hold.p();
                await new Promise(resolve => setTimeout(resolve, 5));
                hold.s();
                await loading;
                assert.equal(tree.getParentNode('x').id, 'p');

                moved = true;
                const reloading = tree.reloadBranches(['p', 's']);
                await new Promise(resolve => setTimeout(resolve, 5));
                hold[first]();
                await new Promise(resolve => setTimeout(resolve, 5));
                hold[first === 'p' ? 's' : 'p']();
                await reloading;

                assert.equal(tree.getParentNode('x')?.id, 's', 'first answer ' + first);
                tree.destroy();
            }
            tree = null;
        });

        it('an expand requested while a reload is in flight survives the reload, in any answer order', async () => {
            for (const rootsFirst of [true, false]) {
                const answers = [];
                tree?.destroy();
                tree = create(node => new Promise(resolve => answers.push({
                    node, resolve: () => resolve(node ? [{id: 'sub', text: 'Sub', children: []}] : [{id: 'f', text: 'F'}])
                })));
                const load = tree.reload();
                answers.shift().resolve();
                await load;

                const reload = tree.reload(),
                      expand = tree.expand('f'),
                      // a second expand() of the same node waits for the first one's load
                      again  = tree.expand('f');
                await new Promise(resolve => setTimeout(resolve, 0));
                const [rootsAnswer, childAnswer] = answers.splice(0);
                assert.equal(rootsAnswer.node, null);
                assert.equal(childAnswer.node.id, 'f');

                if (rootsFirst) {
                    let againDone = false;
                    again.then(() => againDone = true);
                    rootsAnswer.resolve();
                    await reload;
                    // an expand() of the new node while the old one's answer is still out waits for its retry
                    let newDone = false;
                    tree.expand('f').then(() => newDone = true);
                    childAnswer.resolve();
                    await new Promise(resolve => setTimeout(resolve, 0));
                    // the stale answer is dropped and the new node asked; the other callers wait for that too
                    assert.equal(answers.length, 1);
                    assert.equal(answers[0].node, tree.getNode('f'));
                    assert.equal(againDone, false);
                    assert.equal(newDone, false)
                } else {
                    childAnswer.resolve();
                    await new Promise(resolve => setTimeout(resolve, 0));
                    rootsAnswer.resolve()
                }
                // the retried expand (or the reload's populate) asks again for the new node
                let settled = false;
                const both = Promise.all([expand, again, reload]).finally(() => settled = true);
                for (let i = 0; i < 20 && !settled; i++) {
                    answers.splice(0).forEach(answer => answer.resolve());
                    await new Promise(resolve => setTimeout(resolve, 0))
                }
                await both;
                assert.deepEqual(ids(tree), ['f', 'sub'], 'rootsFirst=' + rootsFirst);
                // under the node the reload put in place, not the replaced one
                assert.equal(tree.parents.get('sub'), tree.getNode('f'));
            }
        });

        it('an expand requested while an ancestor\'s reloadNode() is in flight survives it', async () => {
            const answers = [],
                  kids    = {a: [{id: 'b', text: 'B', expanded: true}], b: [{id: 'f', text: 'F'}], f: [{id: 'sub', text: 'Sub', children: []}]},
                  answer  = id => {
                      const index = answers.findIndex(item => (item.node?.id ?? null) === id);
                      assert.notEqual(index, -1, 'asked for ' + id);
                      answers.splice(index, 1)[0].resolve()
                  },
                  tick    = () => new Promise(resolve => setTimeout(resolve, 0));
            tree = create(node => new Promise(resolve => answers.push({
                node, resolve: () => resolve(node ? kids[node.id] : [{id: 'a', text: 'A', expanded: true}])
            })));
            const load = tree.reload();
            for (const id of [null, 'a', 'b']) {
                await tick();
                answer(id)
            }
            await load;

            const expand = tree.expand('f'),
                  reload = tree.reloadNode('a');
            await tick();
            answer('a');
            await tick();
            // the new B waits for its children while the old F's answer comes
            answer('f');
            await tick();
            answer('b');
            await tick();
            answer('f');
            await Promise.all([expand, reload]);
            assert.deepEqual(ids(tree), ['a', 'b', 'f', 'sub']);
            assert.equal(tree.parents.get('sub'), tree.getNode('f'));
        });

        it('reloadNode() during a running reload loads again and waits for it', async () => {
            let version = 1;
            tree = create(async node => {
                await new Promise(resolve => setTimeout(resolve, 5));
                if (!node) return [{id: 'r', text: 'R', expanded: true}];
                return [{id: 'v' + version, text: 'V', children: []}]
            });
            await tree.reload();

            const first = tree.reloadNode('r');
            version = 2;
            await tree.reloadNode('r');
            await first;
            assert.deepEqual(tree.getNode('r').children.map(n => n.id), ['v2']);
        });

        it('reloadBranches() reloads an outer branch once, null reloads the tree', async () => {
            tree = checkTree({expandedIds: ['r', 'p'], selectedId: null});
            await tree.reload();

            const reloaded = [];
            let reloads = 0;
            tree.reloadNode = async id => reloaded.push(id);
            tree.reload = async () => reloads++;

            await tree.reloadBranches(['q', 'p', undefined, 's']);
            assert.deepEqual(reloaded, ['p', 's']);

            await tree.reloadBranches(['p', null]);
            assert.equal(reloads, 1);
        });
    });
    describe('reloadOnChanges', () => {
        let watch, watched;

        // watch() would open the push stream
        before(() => {
            watch = client.watch;
            client.watch = types => watched.push(...types)
        });
        after(() => client.watch = watch);
        beforeEach(() => watched = []);

        // a root provider whose loads wait until release() is called
        const gated = () => {
            const gate = {loads: 0, waiting: []};
            gate.provider = () => {
                gate.loads++;
                return new Promise(resolve => gate.waiting.push(() => resolve([{id: 'a', text: 'A' + gate.loads, children: []}])))
            };
            gate.release = () => gate.waiting.splice(0).forEach(resolve => resolve());
            return gate
        };
        const tick = () => new Promise(resolve => setTimeout(resolve, 0));

        it('watches the entities and coalesces pushes during a reload into one more reload', async () => {
            const gate = gated(), events = [];

            tree = create(gate.provider, {reloadOnChanges: ['Folder']});
            tree.on('entitiesChanged', data => events.push(data.entities));
            assert.deepEqual(watched, ['Folder']);

            client.fire('stateChange', {changed: ['Note']});
            assert.equal(gate.loads, 0);

            client.fire('stateChange', {changed: ['Folder']});
            assert.equal(gate.loads, 1);
            // three pushes during the running reload: one more reload
            client.fire('stateChange', {changed: ['Folder', 'Note']});
            client.fire('stateChange', {changed: ['Folder']});
            client.fire('stateChange', {changed: ['Folder']});
            assert.equal(gate.loads, 1);

            gate.release();
            await tick();
            assert.equal(gate.loads, 2);
            assert.deepEqual(events, []);

            gate.release();
            await tick();
            assert.equal(gate.loads, 2);
            assert.deepEqual(ids(tree), ['a']);
            assert.equal(tree.getNode('a').text, 'A2');
            assert.deepEqual(events, [['Folder']]);

            // the next push reloads again
            client.fire('stateChange', {changed: ['Folder']});
            assert.equal(gate.loads, 3);
            gate.release();
            await tick();
            assert.deepEqual(events, [['Folder'], ['Folder']]);
        });

        it('reloads once per own set: by the stateChange the client fires for it, not by its change event too', async () => {
            const gate = gated(), events = [],
                  change = (entity, changes) => client.fire('change', {entity, changes: {created: [], updated: [], destroyed: [], ...changes}});

            tree = create(gate.provider, {reloadOnChanges: ['Folder']});
            tree.on('entitiesChanged', data => events.push(data.entities));

            // the change event alone reloads nothing
            change('Folder', {created: ['7'], newState: 's1'});
            assert.equal(gate.loads, 0);

            // the stateChange of the same set (Client #followOwnSet()), another type's does nothing
            client.fire('stateChange', {changed: ['Note'], states: {Note: 'n1'}});
            assert.equal(gate.loads, 0);
            client.fire('stateChange', {changed: ['Folder'], states: {Folder: 's1'}});
            assert.equal(gate.loads, 1);
            gate.release();
            await tick();
            assert.deepEqual(events, [['Folder']]);

            tree.destroy();
            tree = null;
            client.fire('stateChange', {changed: ['Folder'], states: {Folder: 's2'}});
            assert.equal(gate.loads, 1);
        });

        it('reloads once more for a push queued during a failed reload', async () => {
            let loads = 0, fail;
            const events = [], error = console.error;

            tree = create(() => {
                loads++;
                return new Promise((resolve, reject) => fail = reject)
            }, {reloadOnChanges: ['Folder']});
            tree.on('entitiesChanged', data => events.push(data.entities));
            console.error = () => {};

            try {
                client.fire('stateChange', {changed: ['Folder']});
                client.fire('stateChange', {changed: ['Folder']});
                fail(new Error('offline'));
                await tick();
                assert.equal(loads, 2);
                fail(new Error('offline'));
                await tick();
            } finally {
                console.error = error
            }
            assert.deepEqual(events, [['Folder']]);
        });

        it('stops listening on destroy, also during a reload', async () => {
            const gate = gated();
            let fired = 0;

            tree = create(gate.provider, {reloadOnChanges: ['Folder']});
            tree.on('entitiesChanged', () => fired++);
            client.fire('stateChange', {changed: ['Folder']});
            tree.destroy();
            gate.release();
            await tick();
            client.fire('stateChange', {changed: ['Folder']});
            assert.equal(gate.loads, 1);
            assert.equal(fired, 0);
            tree = null
        });

        // neo swallows Neo.isDestroyed rejections (process.emit in Neo.mjs): listen around that
        it('a destroy during a pending load settles it and leaves no unhandled rejection', async () => {
            const unhandled = [], logged = [], emit = process.emit, error = console.error;
            // onEntityChanges() logs a failed reload instead of rejecting
            console.error = (...args) => logged.push(args);
            process.emit = function(name, reason) {
                name === 'unhandledRejection' && unhandled.push(reason);
                return emit.apply(this, arguments)
            };

            // start() makes the load pending and returns [its promise]; the tree is destroyed then
            const run = async start => {
                const waiting = [],
                      // the roots come as a page with more (provide() keeps the list in moreLists)
                      provide = node => new Promise(resolve => waiting.push(() => resolve(node ? [{id: 'a1', text: 'A1'}] : {nodes: [{id: 'a', text: 'A', expanded: true}, {id: 'b', text: 'B'}], hasMore: true}))),
                      release = () => waiting.splice(0).forEach(resolve => resolve());

                tree = create(provide, {reloadOnChanges: ['Folder'], searchProvider: provide});
                // past neo's own construction tick (Store.onConstructed())
                await tick();
                const [pending] = await start(release);
                tree.destroy();
                tree = null;
                for (let i = 0; i < 3; i++) {
                    release();
                    await tick()
                }
                await pending
            };

            try {
                await run(async () => [tree.reload()]);
                await run(async release => {
                    const loading = tree.reload();
                    // destroyed while the expanded node's children load
                    release();
                    await tick();
                    return [loading]
                });
                await run(async () => [tree.search('x')]);
                await run(async () => [tree.onEntityChanges(['Folder'])]);
                await run(async release => {
                    const loading = tree.reload();
                    release();
                    await tick();
                    release();
                    await loading;
                    assert.ok(tree.getNode('a'));
                    return [tree.reloadNode('a')]
                });
                await run(async release => {
                    const loading = tree.reload();
                    release();
                    await tick();
                    release();
                    await loading;
                    return [tree.expand('b')]
                });
                // openPath() waits for the running reload, then expands
                await run(async () => {
                    tree.reload();
                    return [tree.openPath(['b', 'b1'])]
                });
                await new Promise(resolve => setTimeout(resolve, 10));
            } finally {
                process.emit = emit;
                console.error = error
            }
            assert.deepEqual(unhandled, []);
            assert.deepEqual(logged, []);
        });

        it('fires no push reload without the option', async () => {
            const gate = gated();

            tree = create(gate.provider);
            client.fire('stateChange', {changed: ['Folder']});
            assert.equal(gate.loads, 0);
            assert.deepEqual(watched, []);
        });
    });
});
