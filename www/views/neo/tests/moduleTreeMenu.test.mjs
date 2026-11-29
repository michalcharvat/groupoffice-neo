// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import SelectionModel from '../node_modules/neo.mjs/src/selection/Model.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}          = await import('../src/jmap/Client.mjs');
const {default: AddressBookTree} = await import('../../../go/modules/community/addressbook/views/neo/view/AddressBookTree.mjs');
const {default: SiteTree}        = await import('../../../modules/site/views/neo/view/SiteTree.mjs');

const nodes = () => [{id: 'a', text: 'A', children: []}];

// the module trees use the TreePanel row menu: the icon and a right click fire `menu`, only a
// plain row click fires `nodeSelect`
[['AddressBookTree', AddressBookTree], ['SiteTree', SiteTree]].forEach(([name, Cls]) => {
    describe(name + ' row menu', () => {
        let tree, getComponent, watch;

        before(() => {
            getComponent = Neo.getComponent;
            Neo.getComponent = id => Neo.manager.Component.get(id);
            watch = client.watch;
            client.watch = () => {}
        });
        after(() => {
            Neo.getComponent = getComponent;
            client.watch = watch
        });
        afterEach(() => tree?.destroy());

        it('the ⋮ icon fires menu, not nodeSelect; a row click fires nodeSelect', async () => {
            tree = Neo.create(Cls, {appName: 'test', autoLoad: false, nodeMenu: true, dragNodes: false, dropOn: false, dropBetween: false, nodeProvider: nodes, selectionModel: {module: SelectionModel}});
            await tree.reload();

            const row  = {id: tree.id + '__a', cls: [tree.itemCls]},
                  menu = [], select = [];

            tree.on({menu: data => menu.push(data), nodeSelect: ({node}) => select.push(node.id)});

            assert.ok(tree.createItemContent(tree.store.get('a')).find(item => item.cls?.includes('go-row-menu')));

            tree.onClick({path: [{id: 'icon-1', cls: ['go-row-menu']}, row]});
            assert.deepEqual(menu.map(m => [m.node.id, m.target]), [['a', 'icon-1']]);
            assert.deepEqual(select, []);

            tree.onContextMenu({path: [row]});
            assert.equal(menu.length, 2);

            // the caret, and the checkbox of the address books, are not a row click
            tree.onClick({path: [{id: 'caret-1', cls: ['go-tree-caret']}, row]});
            Cls === AddressBookTree && tree.onClick({path: [{id: 'check-1', cls: ['go-check']}, row]});
            assert.deepEqual(select, []);

            tree.onClick({path: [row]});
            assert.deepEqual(select, ['a'])
        })
    })
});
