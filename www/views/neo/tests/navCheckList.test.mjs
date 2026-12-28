// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import Store from '../node_modules/neo.mjs/src/data/Store.mjs';
import VDomUtil from '../node_modules/neo.mjs/src/util/VDom.mjs';
import ListModel from '../node_modules/neo.mjs/src/selection/ListModel.mjs';
import {setDataAndFireLoad} from '../src/data/setData.mjs';

setup({appConfig: {name: 'test'}});

const {default: NavCheckList} = await import('../src/NavGrid.mjs');
const {default: client} = await import('../src/jmap/Client.mjs');

/**
 * A plain store standing in for a JmapStore: setFilter() keeps the filter and loads the given rows.
 */
class FakeStore extends Store {
    static config = {
        className  : 'Test.NavCheckList.FakeStore',
        keyProperty: 'id',
        // string ids: without a model the store generates its own
        model      : {fields: [{name: 'id', type: 'String'}, {name: 'name', type: 'String'}, {name: 'isHeader', type: 'Boolean'}, {name: 'disabled', type: 'Boolean'}]}
    }

    entity     = 'Thing'
    jmapFilter = {}
    more       = false

    hasMore() {
        return this.more
    }

    loadMore() {
        return Promise.resolve()
    }

    load() {
        return Promise.resolve()
    }

    show(rows, filter = {}) {
        this.jmapFilter = filter;
        setDataAndFireLoad(this, rows.map(([id, name]) => ({id, name})))
    }
}

Neo.setupClass(FakeStore);

// dropMissing() runs 50 ms after a load
const settle = () => new Promise(resolve => setTimeout(resolve, 80));

const ROWS = [['1', 'One'], ['2', 'Two'], ['3', 'Three']];

describe('GO.NavGrid', () => {
    let nav, store, events, getComponent, clientGet;

    const box     = () => nav.getReference('selectAll'),
          clickRow = id => {
              const model = nav.list.selectionModel,
                    item  = nav.list.getItemId(id);

              model.isSelected(item) ? model.deselect(item) : model.select(item)
          };

    beforeEach(() => {
        // the selection model finds its view through the component manager; another test file stubs it
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        clientGet = client.get;

        nav = Neo.create(NavCheckList, {appName: 'test', heading: 'Things', store: {module: FakeStore}});
        store = nav.list.store;
        events = [];
        nav.on('selectionChange', ({ids}) => events.push([...ids].sort()));
        store.show(ROWS)
    });

    afterEach(() => {
        nav.destroy();
        client.get = clientGet;
        Neo.getComponent = getComponent
    });

    it('fires selectionChange with the checked ids and keeps the select-all box in sync', () => {
        clickRow('1');
        assert.deepEqual(events, [['1']]);
        assert.equal(box().checked, false);
        assert.equal(box().indeterminate, true);

        nav.onSelectAll(true);
        assert.deepEqual(events.at(-1), ['1', '2', '3']);
        assert.equal(box().checked, true);
        assert.equal(box().indeterminate, false);

        nav.onSelectAll(false);
        assert.deepEqual(events.at(-1), []);
        assert.equal(box().checked, false);
        assert.equal(box().indeterminate, false)
    });

    it('itemClickOnBox false: a click on the check box fires no itemClick, a click on the row text does', async () => {
        const clicks = [],
              item   = VDomUtil.find(nav.list.vdom, nav.list.getItemId('1')).vdom,
              onBox  = {path: [{cls: ['go-check']}, {id: item.id, cls: item.cls}]};

        nav.on('itemClick', ({record}) => clicks.push(record.id));
        // the default: as before
        nav.onRowClick(onBox);
        await Promise.resolve();
        assert.deepEqual(clicks, ['1']);

        nav.itemClickOnBox = false;
        nav.onRowClick(onBox);
        await Promise.resolve();
        assert.deepEqual(clicks, ['1']);

        nav.onRowClick({path: [{cls: ['go-check-list-text']}, {id: item.id, cls: item.cls}]});
        await Promise.resolve();
        assert.deepEqual(clicks, ['1', '1']);
        nav.itemClickOnBox = true
    });

    it('keeps checked rows hidden by a search, they count for the box', async () => {
        client.get = async (entity, ids) => ids.map(id => ({id}));
        clickRow('1');
        clickRow('3');

        store.show([['2', 'Two']], {text: 'tw'});
        await settle();
        assert.deepEqual(nav.getCheckedIds().sort(), ['1', '3']);
        assert.equal(box().indeterminate, true);
        assert.deepEqual(nav.getCheckedRecords().map(r => r.name).sort(), ['One', 'Three']);

        // checking a row while searching adds it to the hidden ones
        clickRow('2');
        assert.deepEqual(events.at(-1), ['1', '2', '3']);

        store.show(ROWS);
        assert.deepEqual(nav.list.getCheckedIds().sort(), ['1', '2', '3']);
        assert.equal(box().checked, true)
    });

    it('a click on a name keeps only that row, also the checks a search hides go', async () => {
        client.get = async (entity, ids) => ids.map(id => ({id}));
        clickRow('1');
        clickRow('2');
        store.show([['2', 'Two'], ['3', 'Three']], {text: 't'});
        await settle();
        assert.deepEqual(nav.getCheckedIds().sort(), ['1', '2']);

        // the already checked row: the list does not change, the hidden one goes
        const name = id => nav.list.selectionModel.onListClick({currentTarget: nav.list.getItemId(id), detail: 1,
            path: [{cls: ['go-check-list-text']}, {id: nav.list.getItemId(id), cls: ['neo-list-item']}]});

        events.length = 0;
        name('2');
        assert.deepEqual(nav.getCheckedIds(), ['2']);
        assert.deepEqual(events, [['2']]);

        name('3');
        assert.deepEqual(nav.getCheckedIds(), ['3']);
        assert.deepEqual(events, [['2'], ['3']])
    });

    it('drops checked rows that are gone after an unfiltered complete load', async () => {
        clickRow('1');
        clickRow('3');
        store.show([['1', 'One'], ['2', 'Two']]);
        await settle();

        assert.deepEqual(nav.getCheckedIds(), ['1']);
        assert.deepEqual(events.at(-1), ['1'])
    });

    it('asks the server about hidden checked rows of a filtered or paged list', async () => {
        const asked = [];

        client.get = async (entity, ids) => {
            asked.push([entity, ids]);
            return ids.filter(id => id !== '3').map(id => ({id}))
        };
        clickRow('1');
        clickRow('3');
        store.more = true;
        store.show([['2', 'Two']], {text: 'tw'});
        await settle();

        assert.deepEqual(asked, [['Thing', ['1', '3']]]);
        assert.deepEqual(nav.getCheckedIds(), ['1']);
        assert.deepEqual(events.at(-1), ['1'])
    });

    it('asks the server, not drops, when a paged store shows another page', async () => {
        const asked = [];

        client.get = async (entity, ids) => (asked.push(ids), ids.map(id => ({id})));
        clickRow('1');
        store.totalCount = 4;
        store.show([['4', 'Four']]);
        await settle();

        assert.deepEqual(asked, [['1']]);
        assert.deepEqual(nav.getCheckedIds(), ['1'])
    });

    it('ignores an Entity/get answer of an older load', async () => {
        let answer;

        client.get = () => new Promise(resolve => answer = resolve);
        clickRow('1');
        store.show([['2', 'Two']], {text: 'tw'});
        await settle();
        store.show(ROWS, {text: 'o'});
        answer([]);
        await settle();

        assert.deepEqual(nav.getCheckedIds(), ['1']);
        assert.deepEqual(events, [['1']])
    });

    it('the half checked box clears hidden checks when the search shows nothing', async () => {
        client.get = async (entity, ids) => ids.map(id => ({id}));
        clickRow('1');
        store.show([], {text: 'none'});
        await settle();
        assert.equal(box().indeterminate, true);

        box().onClick();
        assert.deepEqual(nav.getCheckedIds(), []);
        assert.equal(box().indeterminate, false)
    });

    it('fires selectionChange after the list shows the checks', () => {
        const seen = [];

        nav.on('selectionChange', () => seen.push(nav.list.getCheckedIds().sort()));
        nav.onSelectAll(true);
        assert.deepEqual(seen, [['1', '2', '3']])
    });

    it('setCheckedIds() checks saved ids, silent without selectionChange', () => {
        nav.setCheckedIds(['2'], true);
        assert.deepEqual(events, []);
        assert.deepEqual(nav.list.getCheckedIds(), ['2']);

        nav.setCheckedIds([]);
        assert.deepEqual(events, [[]]);
        assert.deepEqual(nav.list.getCheckedIds(), [])
    });

    it('shows "Show more..." (the list\'s showMore item) while the store has more', () => {
        const more = () => nav.list.getVdomRoot().cn.some(node => node.cls?.includes('go-list-more'));

        assert.equal(more(), false);
        store.more = true;
        store.show(ROWS, {text: 'x'});
        assert.equal(more(), true);
        store.more = false;
        store.show(ROWS, {text: 'y'});
        assert.equal(more(), false)
    });

    it('loads the next page from a click on "Show more..."', () => {
        let calls = 0;

        store.loadMore = async () => {calls++};
        nav.list.onClick({path: [{cls: ['go-list-more-button']}, {cls: ['go-list-more']}]});
        assert.equal(calls, 1)
    });
});

describe('GO.NavGrid singleSelect', () => {
    let nav, store, events, clicks, getComponent, clientGet;

    // a row click: the DOM click with the rendered row as path, NavGrid's listener (priority 2) before the selection model's
    const rowClick = id => {
        const itemId = nav.list.getItemId(id),
              path   = [VDomUtil.find(nav.list.vdom, itemId).vdom],
              before = clicks.length;

        nav.onRowClick({path});
        nav.list.getInteractiveItemIndex(path) === undefined || nav.list.selectionModel.onListClick({currentTarget: itemId});
        assert.equal(clicks.length, before, 'itemClick waits for a microtask')
    };

    beforeEach(() => {
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        clientGet = client.get;

        nav = Neo.create(NavCheckList, {appName: 'test', heading: 'Things', singleSelect: true, store: {module: FakeStore}});
        store = nav.list.store;
        events = [];
        clicks = [];
        nav.on('selectionChange', ({ids}) => events.push(ids));
        nav.on('itemClick', ({record}) => clicks.push(record.id));
        store.show(ROWS)
    });

    afterEach(() => {
        nav.destroy();
        client.get = clientGet;
        Neo.getComponent = getComponent
    });

    it('has no select-all box and no checks', () => {
        assert.equal(nav.getReference('selectAll'), null);
        assert.ok(nav.cls.includes('go-nav-single'))
    });

    it('a click selects one row, a click on the selected row keeps it and fires itemClick', async () => {
        nav.on('itemClick', () => clicks.push(nav.getCheckedIds()[0]));
        rowClick('1');
        await Promise.resolve();
        rowClick('2');
        await Promise.resolve();
        assert.deepEqual(events, [['1'], ['2']]);
        assert.deepEqual(nav.list.getCheckedIds(), ['2']);

        rowClick('2');
        assert.deepEqual(events, [['1'], ['2']]);
        assert.deepEqual(nav.list.getCheckedIds(), ['2']);
        await Promise.resolve();
        // itemClick after the selection: record id, then the selected id
        assert.deepEqual(clicks, ['1', '1', '2', '2', '2', '2'])
    });

    it('toggleOnClick: a click on the selected row clears it, then fires itemClick', async () => {
        nav.toggleOnClick = true;
        const order = [];
        nav.on('selectionChange', ({ids}) => order.push(['change', ids]));
        nav.on('itemClick', ({record}) => order.push(['click', record.id, nav.getCheckedIds()]));

        rowClick('1');
        await Promise.resolve();
        rowClick('1');
        await Promise.resolve();
        assert.deepEqual(nav.getCheckedIds(), []);
        assert.deepEqual(nav.list.getCheckedIds(), []);
        assert.deepEqual(order, [['change', ['1']], ['click', '1', ['1']], ['change', []], ['click', '1', []]]);

        // the next click selects it again
        rowClick('1');
        await Promise.resolve();
        assert.deepEqual(nav.getCheckedIds(), ['1'])
    });

    it('drops the selected row when it is gone', async () => {
        rowClick('3');
        store.show([['1', 'One'], ['2', 'Two']]);
        await settle();

        assert.deepEqual(nav.getCheckedIds(), []);
        assert.deepEqual(nav.list.getCheckedIds(), []);
        assert.deepEqual(events, [['3'], []])
    });

    it('keeps the selected row hidden by a search, a pick while searching replaces it', async () => {
        client.get = async (entity, ids) => ids.map(id => ({id}));
        rowClick('1');
        store.show([['2', 'Two']], {text: 'tw'});
        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['1']);
        assert.deepEqual(nav.getCheckedRecords().map(r => r.name), ['One']);

        rowClick('2');
        assert.deepEqual(events.at(-1), ['2']);

        store.show(ROWS);
        assert.deepEqual(nav.list.getCheckedIds(), ['2'])
    });

    it('setCheckedIds() restores one id silently', () => {
        nav.setCheckedIds(['3', '1'], true);
        assert.deepEqual(events, []);
        assert.deepEqual(nav.getCheckedIds(), ['3']);
        assert.deepEqual(nav.list.getCheckedIds(), ['3'])
    });

    it('a click on a header or disabled row fires no itemClick and keeps the selection', async () => {
        nav.destroy();
        nav = Neo.create(NavCheckList, {appName: 'test', heading: 'Things', singleSelect: true, listConfig: {useHeaders: true}, store: {module: FakeStore}});
        nav.on('itemClick', ({record}) => clicks.push(record.id));
        nav.list.store.add([{id: 'h', name: 'Group', isHeader: true}, {id: '1', name: 'One'}, {id: '2', name: 'Two', disabled: true}]);

        rowClick('1');
        rowClick('h');
        rowClick('2');
        await Promise.resolve();
        assert.deepEqual(clicks, ['1']);
        assert.deepEqual(nav.getCheckedIds(), ['1'])
    });

    it('registers its click listener before the selection model, also when the list re-registers its listeners', () => {
        const listeners = () => Neo.manager.DomEvent.items[nav.list.id].click,
              ours      = () => listeners().find(listener => listener.scope === nav);

        assert.equal(ours().fn, nav.onRowClick);
        assert.equal(ours().priority, 2);
        assert.ok(listeners().indexOf(ours()) < listeners().findIndex(listener => listener.scope === nav.list.selectionModel));
        // the options belong inside the click config: a sibling key would register a DOM event named "priority"
        assert.equal(Neo.manager.DomEvent.items[nav.list.id].priority, undefined);
        assert.doesNotThrow(() => nav.list.addDomListeners({mouseover: () => {}}));
        assert.equal(listeners().filter(listener => listener.scope === nav).length, 1)
    });

    it('a programmatic clear of the list clears the selection and the next load does not restore it', async () => {
        rowClick('1');
        nav.list.selectionModel.deselectAll();
        await Promise.resolve();
        assert.deepEqual(nav.getCheckedIds(), []);
        assert.deepEqual(events, [['1'], []]);

        store.show(ROWS);
        await settle();
        assert.deepEqual(nav.list.getCheckedIds(), []);
        assert.deepEqual(events, [['1'], []])
    });

    it('a programmatic clear keeps a selected row a search hides, setCheckedIds([]) clears it', async () => {
        client.get = async (entity, ids) => ids.map(id => ({id}));
        rowClick('1');
        store.show([['2', 'Two']], {text: 'tw'});
        await settle();
        nav.list.selectionModel.deselectAll();
        await Promise.resolve();
        assert.deepEqual(nav.getCheckedIds(), ['1']);

        nav.setCheckedIds([]);
        store.show(ROWS);
        await settle();
        assert.deepEqual(nav.getCheckedIds(), []);
        assert.deepEqual(nav.list.getCheckedIds(), [])
    });

    it('a clear followed by a load in the same tick still clears', async () => {
        rowClick('1');
        nav.list.selectionModel.deselectAll();
        store.show(ROWS);
        await Promise.resolve();
        assert.deepEqual(nav.getCheckedIds(), []);
        assert.deepEqual(nav.list.getCheckedIds(), []);
        assert.deepEqual(events, [['1'], []])
    });

    it('a setCheckedIds() right after a clear wins over the clear', async () => {
        rowClick('1');
        nav.list.selectionModel.deselectAll();
        nav.setCheckedIds(['2'], true);
        await Promise.resolve();
        assert.deepEqual(nav.getCheckedIds(), ['2']);
        assert.deepEqual(nav.list.getCheckedIds(), ['2'])
    });

    // a real click through neo's DOM event manager: delegates and listener priorities as in the browser
    const domClick = (id, icon = false) => {
        const item = VDomUtil.find(nav.list.vdom, nav.list.getItemId(id)).vdom,
              // the rendered icon: the last tag of the row content
              menu = item.cn.at(-1);

        icon && assert.equal(menu.tag, 'i');
        Neo.manager.DomEvent.fire({eventName: 'click', data: {path: [
            ...icon ? [{id: menu.id, cls: menu.cls}] : [],
            {id: item.id, cls: item.cls},
            {id: nav.list.id, cls: nav.list.vdom.cls},
            {id: nav.id, cls: nav.vdom.cls}
        ]}})
    };

    it('a DOM click selects the row, then fires itemClick; a click on the row menu icon does neither', async () => {
        nav.destroy();
        nav = Neo.create(NavCheckList, {appName: 'test', singleSelect: true, rowMenu: () => [], store: {module: FakeStore}});
        nav.on('selectionChange', ({ids}) => events.push(ids));
        nav.on('itemClick', ({record}) => clicks.push([record.id, nav.getCheckedIds()[0]]));
        nav.list.store.show(ROWS);

        domClick('2');
        assert.deepEqual(events, [['2']]);
        await Promise.resolve();
        assert.deepEqual(clicks, [['2', '2']]);

        domClick('1', true);
        await Promise.resolve();
        assert.deepEqual(events, [['2']]);
        assert.deepEqual(clicks, [['2', '2']]);
        assert.deepEqual(nav.list.getCheckedIds(), ['2'])
    });

    it('merges a listConfig selection model and stays single select', async () => {
        nav.destroy();
        nav = Neo.create(NavCheckList, {appName: 'test', singleSelect: true, listConfig: {selectionModel: {toggleOnClick: true, singleSelect: false}}, store: {module: FakeStore}});
        nav.on('selectionChange', ({ids}) => events.push(ids));
        nav.list.store.show(ROWS);

        assert.equal(nav.list.selectionModel.singleSelect, true);
        assert.equal(nav.list.selectionModel.toggleOnClick, true);
        domClick('1');
        domClick('2');
        domClick('2');
        await Promise.resolve();
        assert.deepEqual(nav.list.getCheckedIds(), ['2']);
        assert.deepEqual(events, [['1'], ['2']])
    });

    it('passes a listConfig selection model instance through and makes it single select', async () => {
        const model = Neo.create(ListModel, {singleSelect: false, toggleOnClick: true});

        nav.destroy();
        nav = Neo.create(NavCheckList, {appName: 'test', singleSelect: true, listConfig: {selectionModel: model}, store: {module: FakeStore}});
        nav.list.store.show(ROWS);

        assert.equal(nav.list.selectionModel, model);
        assert.equal(model.singleSelect, true);
        domClick('1');
        domClick('2');
        assert.deepEqual(nav.list.getCheckedIds(), ['2'])
    });

    it('a programmatic select() of several rows keeps one, as setCheckedIds() does', () => {
        nav.list.selectionModel.select([nav.list.getItemId('2'), nav.list.getItemId('3')]);
        assert.deepEqual(nav.getCheckedIds(), ['2']);
        assert.deepEqual(nav.list.getCheckedIds(), ['2']);
        assert.deepEqual(events, [['2']])
    });

    it('a clear, a load and a pick of the same row in one tick: the pick wins', async () => {
        rowClick('1');
        nav.list.selectionModel.deselectAll();
        store.show(ROWS);
        nav.list.selectionModel.select(nav.list.getItemId('1'));
        await Promise.resolve();
        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['1']);
        assert.deepEqual(nav.list.getCheckedIds(), ['1']);
        assert.deepEqual(events, [['1']])
    });

    it('Enter on the focused row clicks it (neo\'s Navigator): selects it and fires itemClick', async () => {
        // a private window, the global one while the test runs: the Navigator finds the row by id in `document`,
        // and the run must not depend on the document another test file left behind
        const win     = new JSDOM('<body></body>').window,
              names   = ['window', 'document', 'getComputedStyle', 'Node', 'NodeFilter', 'MutationObserver', 'MouseEvent'],
              saved   = names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
              restore = () => saved.forEach(([name, desc]) => desc ? Object.defineProperty(globalThis, name, desc) : delete globalThis[name]);

        names.forEach(name => Object.defineProperty(globalThis, name, {value: name === 'window' ? win : win[name], configurable: true, writable: true}));

        // the App worker's remote stubs own the main thread namespaces here: set aside while the real ones load
        const stubs = [[Neo.main, 'DomAccess'], [Neo.main, 'DomEvents'], [Neo.main.addon, 'Navigator']].map(([ns, name]) => [ns, name, ns[name]]);

        let DomEvents, sendMessageToApp, navigator, data;

        try {
            stubs.forEach(([ns, name]) => delete ns[name]);

            try {
                // main's DomEvents builds the click path the App worker gets (App.onDomEvent())
                DomEvents = (await import('../src/main/DomEvents.mjs')).default;
                // 14.1 keeps the subscriptions in an instance field
                navigator = Object.assign(Object.create((await import('../node_modules/neo.mjs/src/main/addon/Navigator.mjs')).default.prototype), {subscriptions: new Map()})
            } finally {
                stubs.forEach(([ns, name, stub]) => stub === undefined ? delete ns[name] : ns[name] = stub)
            }

            const itemVdom = VDomUtil.find(nav.list.vdom, nav.list.getItemId('2')).vdom,
                  el       = (tag, id, cls) => Object.assign(win.document.createElement(tag), {id, className: cls.join(' ')}),
                  root     = el('div', nav.id, nav.vdom.cls),
                  subject  = el('ul', nav.list.id, nav.list.vdom.cls),
                  row      = el('li', itemVdom.id, itemVdom.cls);

            // jsdom has no scrolling
            row.scrollIntoView = () => {};
            subject.append(row);
            root.append(subject);
            win.document.body.append(root);
            // what neo's DomEvents adds to document.body on DOMContentLoaded (addGlobalDomListeners()), which a
            // jsdom document made before DomEvents does not fire; the private window dies with the test
            win.document.body.addEventListener('click', event => DomEvents.onClick(event));
            sendMessageToApp = DomEvents.sendMessageToApp;
            DomEvents.sendMessageToApp = msg => msg.type === 'click' && Neo.manager.DomEvent.fire({eventName: msg.type, data: msg});

            // what the list subscribes (list.Base afterSetMounted()); the keys given: jsdom has no layout to detect them
            data = {id: nav.list.id, selector: nav.list.getNavigableItemSelector(), nextKey: 'ArrowDown', previousKey: 'ArrowUp'};
            // jsdom only takes its own AbortSignal
            const {AbortController} = globalThis;
            globalThis.AbortController = win.AbortController;
            try {navigator.subscribe(data)} finally {globalThis.AbortController = AbortController}
            row.focus();
            assert.equal(data.activeItem, row, 'the focused row is the active item');
            // the key event's target is the focused row, as in a browser
            row.dispatchEvent(new win.KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));
            assert.deepEqual(events, [['2']]);
            await Promise.resolve();
            assert.deepEqual(clicks, ['2'])
        } finally {
            try {
                data && navigator.unsubscribe(data);
                // the focus's selectionchange event comes later
                await new Promise(resolve => setTimeout(resolve))
            } finally {
                sendMessageToApp && (DomEvents.sendMessageToApp = sendMessageToApp);
                restore();
                win.close()
            }
        }
    });

    it('fires no itemClick while the list disables selection', async () => {
        nav.list.disableSelection = true;
        rowClick('1');
        await Promise.resolve();
        assert.deepEqual(clicks, []);
        assert.deepEqual(nav.getCheckedIds(), [])
    });
});

describe('GO.NavGrid selectFirst, saveSelection, selectAllButton', () => {
    let getComponent, read, write, saved, writes, navs;

    const create = (config, rows = ROWS) => {
        const nav    = Neo.create(NavCheckList, {appName: 'test', store: {module: FakeStore}, ...config}),
              events = [];

        navs.push(nav);
        nav.on('selectionChange', ({ids}) => events.push([...ids].sort()));
        rows && nav.list.store.show(rows);
        return {nav, events}
    };

    beforeEach(() => {
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        read = NavCheckList.prototype.readState;
        write = NavCheckList.prototype.writeState;
        saved = {};
        writes = [];
        NavCheckList.prototype.readState = function() {
            return Promise.resolve(saved[this.stateId])
        };
        NavCheckList.prototype.writeState = function(state) {
            writes.push([this.stateId, state]);
            return Promise.resolve()
        };
        navs = []
    });

    afterEach(() => {
        navs.forEach(nav => nav.destroy());
        NavCheckList.prototype.readState = read;
        NavCheckList.prototype.writeState = write;
        Neo.getComponent = getComponent
    });

    it('selectAllButton false: no select-all box', () => {
        assert.equal(create({selectAllButton: false}).nav.getReference('selectAll'), null);
        assert.ok(create({}).nav.getReference('selectAll'))
    });

    it('selectFirst: checks the first row after a load when nothing is checked, with selectionChange', async () => {
        const {nav, events} = create({selectFirst: true});

        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['1']);
        assert.deepEqual(events, [['1']]);

        // a later load keeps a check the user made
        nav.setCheckedIds(['2']);
        nav.list.store.show(ROWS);
        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['2'])
    });

    it('selectFirst: "uncheck all" leaves the first row checked; the user unchecking the last row leaves none', async () => {
        const {nav, events} = create({selectFirst: true});

        await settle();
        nav.onSelectAll(true);
        nav.onSelectAll(false);
        assert.deepEqual(nav.getCheckedIds(), ['1']);
        assert.deepEqual(events.at(-1), ['1']);

        nav.list.selectionModel.deselect(nav.list.getItemId('1'));
        assert.deepEqual(nav.getCheckedIds(), [])
    });

    it('selectFirst: a deleted checked row gives way to the first row', async () => {
        const {nav} = create({selectFirst: true, singleSelect: true});

        await settle();
        nav.setCheckedIds(['3']);
        nav.list.store.show([['1', 'One'], ['2', 'Two']]);
        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['1'])
    });

    it('without selectFirst nothing is checked after a load', async () => {
        const {nav} = create({});

        await settle();
        assert.deepEqual(nav.getCheckedIds(), [])
    });

    it('saveSelection: restores the saved ids with selectionChange, without writing them back', async () => {
        saved.things = {ids: ['2', 3]};

        const {nav, events} = create({saveSelection: true, stateId: 'things', selectFirst: true});

        await settle();
        assert.deepEqual(nav.getCheckedIds().sort(), ['2', '3']);
        assert.deepEqual(events, [['2', '3']]);
        assert.deepEqual(writes, [])
    });

    it('saveSelection: a restore that comes after the load also checks the loaded rows', async () => {
        let resolve;

        saved.things = {ids: ['2']};
        NavCheckList.prototype.readState = () => new Promise(r => resolve = r);

        const {nav} = create({saveSelection: true, stateId: 'things', selectFirst: true});

        // selectFirst waits for the saved checks
        await settle();
        assert.deepEqual(nav.getCheckedIds(), []);
        resolve(saved.things);
        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['2']);
        assert.ok(nav.list.selectionModel.isSelected(nav.list.getItemId('2')))
    });

    it('saveSelection: saves a change of the checks under stateId', async () => {
        const {nav} = create({saveSelection: true, stateId: 'things'});

        await settle();
        nav.list.selectionModel.select(nav.list.getItemId('1'));
        nav.onSelectAll(false);
        assert.deepEqual(writes, [['things', {ids: ['1']}], ['things', {ids: []}]])
    });

    it('saveSelection: saved rows that are gone are dropped, then selectFirst checks the first row', async () => {
        saved.things = {ids: ['9']};

        const {nav, events} = create({saveSelection: true, stateId: 'things', selectFirst: true});

        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['1']);
        assert.deepEqual(events, [['9'], [], ['1']]);
        assert.deepEqual(writes.at(-1), ['things', {ids: ['1']}])
    });

    it('saveSelection: the owner changing the checks while the saved ones are read wins, also a clear', async () => {
        let resolve;

        NavCheckList.prototype.readState = () => new Promise(r => resolve = r);

        const {nav} = create({saveSelection: true, stateId: 'things'});

        nav.setCheckedIds(['2']);
        nav.setCheckedIds([]);
        resolve({ids: ['1']});
        await settle();
        assert.deepEqual(nav.getCheckedIds(), []);
        assert.deepEqual(writes.at(-1), ['things', {ids: []}])
    });

    it('saveSelection with singleSelect restores one id', async () => {
        saved.things = {ids: ['1', '2']};

        const {nav} = create({saveSelection: true, stateId: 'things', singleSelect: true});

        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['1'])
    });

    it('selectFirst skips a header and a disabled row', async () => {
        const {nav} = create({selectFirst: true, listConfig: {useHeaders: true}}, null);

        nav.list.store.add([{id: 'h', name: 'Group', isHeader: true}, {id: '1', name: 'One', disabled: true}, {id: '2', name: 'Two'}]);
        nav.onStoreLoad();
        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['2']);
        nav.onSelectAll(false);
        assert.deepEqual(nav.getCheckedIds(), ['2'])
    });

    it('a store passed in with its rows already loaded gets selectFirst and drops gone saved ids', async () => {
        saved.things = {ids: ['9']};

        const store = Neo.create(FakeStore);

        store.show(ROWS);

        const {nav} = create({saveSelection: true, stateId: 'things', selectFirst: true, autoLoad: false, store}, null);

        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['1'])
    });

    it('saveSelection: a restore before the first load keeps the saved ids (autoLoad false)', async () => {
        saved.things = {ids: ['2']};

        const {nav} = create({saveSelection: true, stateId: 'things', autoLoad: false}, null);

        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['2']);
        nav.list.store.show(ROWS);
        await settle();
        assert.deepEqual(nav.getCheckedIds(), ['2'])
    });
});
