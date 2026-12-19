// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModulePanel} = await import('../src/modules/ModulePanel.mjs');
const {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');
const {default: Toolbar} = await import('../node_modules/neo.mjs/src/toolbar/Base.mjs');
const {default: Button} = await import('../src/button/Button.mjs');

/**
 * A stand-in for a module panel whose east panel holds a detail showing `shown`
 */
function fakePanel(detail) {
    const panel = {
        windowId : 1,
        activated: [],
        // the phone shows the east panel (activatePanel() marks it go-active)
        panels   : {east: {cls: ['go-active'], down: (config, first = true) => config.isDetailPanel && first === false ? [].concat(detail || []) : null}},
        activatePanel: name => panel.activated.push(name)
    };

    panel.leaveDeletedRecords = ModulePanel.prototype.leaveDeletedRecords;
    return panel
}

function fakeDetail(entityName, {record = null, requestedId = null, hostRecord = null} = {}) {
    return {
        entityName, record, requestedId, hostRecord, loads: [],
        getRoute: ({id}) => `suppliers/supplier/${id}`,
        load(id) {this.loads.push(id)}
    }
}

describe('GO.modules.ModulePanel leaveDeletedRecords()', () => {
    const main    = Neo.Main,
          addon   = Neo.ns('GO.main.addon', true),
          hadHist = 'History' in addon,
          history = addon.History;
    let replaced, hash;

    beforeEach(() => {
        replaced = [];
        hash     = null;
        Neo.Main = {...main, importAddon: async () => {}};
        // like the addon: skipped while the window shows another hash than ifHash
        Neo.ns('GO.main.addon', true).History = {replaceRoute: async args => {
            if (hash !== null && hash !== args.ifHash) {
                return false
            }
            replaced.push(args);
            return true
        }};
    });

    afterEach(() => {
        Neo.Main = main;
        hadHist ? addon.History = history : delete addon.History
    });

    it('empties the detail, shows the center and routes to the module root while the hash is still the record', async () => {
        const detail = fakeDetail('Supplier', {requestedId: '5'}),
              panel  = fakePanel(detail);

        assert.equal(await panel.leaveDeletedRecords('Supplier', [4, 5]), true);

        assert.deepEqual(detail.loads, [null]);
        assert.deepEqual(panel.activated, ['center']);
        assert.deepEqual(replaced, [{value: 'suppliers', windowId: 1, ifHash: 'suppliers/supplier/5'}]);
    });

    it('forgets a deep link still waiting for its row when that record is deleted, keeps another one', async () => {
        const panel = fakePanel(null);

        panel.pendingRecordId = '5';
        await panel.leaveDeletedRecords('Supplier', [5]);
        assert.equal(panel.pendingRecordId, null);

        panel.pendingRecordId = '6';
        await panel.leaveDeletedRecords('Supplier', ['5']);
        assert.equal(panel.pendingRecordId, '6');
    });

    it('showCenter(): the center, and the module root while the hash is still the shown record', async () => {
        const shown = fakeDetail('Supplier', {requestedId: '5'}),
              empty = fakeDetail('Supplier'),
              panel = fakePanel([shown, empty]);

        panel.showCenter = ModulePanel.prototype.showCenter;
        hash = 'suppliers/supplier/5';
        panel.showCenter();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(panel.activated, ['center']);
        assert.deepEqual(replaced, [{value: 'suppliers', windowId: 1, ifHash: 'suppliers/supplier/5'}]);

        // the user went elsewhere meanwhile: the hash stays
        replaced.length = 0;
        hash = 'notes';
        panel.showCenter();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(replaced, [])
    });

    it('showCenter(): a record whose relations still load (only hostRecord) goes back to the root too', async () => {
        const panel = fakePanel([fakeDetail('Supplier', {hostRecord: {id: 6}})]);

        panel.showCenter = ModulePanel.prototype.showCenter;
        replaced.length = 0;
        hash = 'suppliers/supplier/6';
        panel.showCenter();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(replaced, [{value: 'suppliers', windowId: 1, ifHash: 'suppliers/supplier/6'}])
    });

    it('showCenter(): an east panel without a route (no detail) leaves the last route for the module root', async () => {
        const panel = fakePanel(null);

        Object.assign(panel, {moduleName: 'email', routedPath: '1/INBOX/5', showCenter: ModulePanel.prototype.showCenter});
        replaced.length = 0;
        hash = 'email/1/INBOX/5';
        panel.showCenter();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(panel.activated, ['center']);
        assert.deepEqual(replaced, [{value: 'email', windowId: 1, ifHash: 'email/1/INBOX/5'}]);

        // a detail without getRoute() (email's message is an isDetailPanel for printing) counts as none
        replaced.length = 0;
        panel.panels.east.down = (config, first = true) => config.isDetailPanel && first === false ? [{entityName: 'Message'}] : null;
        panel.showCenter();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(replaced, [{value: 'email', windowId: 1, ifHash: 'email/1/INBOX/5'}]);

        // the module root: nothing to leave
        replaced.length = 0;
        panel.routedPath = '';
        panel.showCenter();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(replaced, [])
    });

    it('addDetailBackButtons(): the back button first in each east detail toolbar', () => {
        const toolbar = items => ({items, inserted: [], insert(index, item) {this.inserted.push([index, item])}}),
              first   = toolbar([{cls: ['small']}]),
              second  = toolbar([]),
              detail  = tb => ({getReference: name => name === 'toolbar' ? tb : null}),
              panel   = fakePanel([detail(first), detail(second), detail(null)]);

        panel.panels.east.items = [{items: [first]}, {items: [second]}];
        panel.showCenterButton = ModulePanel.prototype.showCenterButton;
        ModulePanel.prototype.addDetailBackButtons.call(panel);

        [first, second].forEach(tb => {
            assert.equal(tb.inserted.length, 1);
            assert.equal(tb.inserted[0][0], 0);
            assert.ok(tb.inserted[0][1].cls.includes('go-show-center'))
        })
    });

    it('addDetailBackButtons(): none while the module put its own anywhere in the east (a toolbar above the detail too)', () => {
        const tb     = {items: [], inserted: [], insert(index, item) {this.inserted.push([index, item])}},
              panel  = fakePanel([{getReference: () => tb}]);

        // crew: ['->', showCenterButton()] in a toolbar of its own above the detail
        panel.panels.east.items = [{items: ['->', {cls: ['small', 'go-for-small-device', 'go-show-center']}]}, {items: [tb]}];
        panel.showCenterButton = ModulePanel.prototype.showCenterButton;
        ModulePanel.prototype.addDetailBackButtons.call(panel);
        assert.deepEqual(tb.inserted, [])
    });

    it('showCenter(): with a detail in the east the last route stays when it is no record route (files: a folder)', async () => {
        const panel = fakePanel([fakeDetail('File', {record: {id: 9}})]);

        Object.assign(panel, {moduleName: 'files', routedPath: 'folder/12', showCenter: ModulePanel.prototype.showCenter});
        replaced.length = 0;
        hash = 'files/folder/12';
        panel.showCenter();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(replaced, [])
    });

    it('keeps a phone on the west panel while it empties the detail', async () => {
        const detail = fakeDetail('Supplier', {requestedId: '5'}),
              panel  = fakePanel(detail);

        panel.panels.east.cls = [];

        assert.equal(await panel.leaveDeletedRecords('Supplier', ['5']), true);
        assert.deepEqual(detail.loads, [null]);
        assert.deepEqual(panel.activated, []);
    });

    it('finds the detail of the deleted entity among several in the east', async () => {
        const other  = fakeDetail('Component', {requestedId: '5'}),
              detail = fakeDetail('Job', {requestedId: '5'});

        assert.equal(await fakePanel([other, detail]).leaveDeletedRecords('Job', ['5']), true);
        assert.deepEqual(other.loads, []);
        assert.deepEqual(detail.loads, [null]);
    });

    it('leaves a record the visible detail shows by setRecord() while the hash is the module root', async () => {
        const detail = {...fakeDetail('Supplier', {record: {id: 7}}), isVisible: true},
              hidden = fakeDetail('Supplier', {record: {id: 7}});

        // a grid selection fills the detail: the window stays at the module root, ifHash does not match
        hash = 'suppliers';

        assert.equal(await fakePanel(detail).leaveDeletedRecords('Supplier', ['7']), true);
        assert.deepEqual(detail.loads, [null]);
        // the second check: the hash is the module root
        assert.deepEqual(replaced, [{value: 'suppliers', windowId: 1, ifHash: 'suppliers'}]);

        assert.equal(await fakePanel(hidden).leaveDeletedRecords('Supplier', ['7']), false);
        assert.deepEqual(hidden.loads, []);
    });

    it('leaves a setRecord() record nothing while the hash already names another record', async () => {
        const detail = {...fakeDetail('Supplier', {record: {id: 7}}), isVisible: true},
              panel  = fakePanel(detail);

        // the user opened record 8: its detail is still on the way
        hash = 'suppliers/supplier/8';

        assert.equal(await panel.leaveDeletedRecords('Supplier', ['7']), false);
        assert.deepEqual(detail.loads, []);
        assert.deepEqual(panel.activated, []);
    });

    it('leaves a setRecord() record nothing when its detail was hidden during the module root check', async () => {
        const detail = {...fakeDetail('Supplier', {record: {id: 7}}), isVisible: true},
              panel  = fakePanel(detail);

        hash = 'suppliers';
        // the record's hash fails; during the root check the user shows another east card
        Neo.ns('GO.main.addon', true).History = {replaceRoute: async ({ifHash}) => {
            ifHash === hash && (detail.isVisible = false);
            return ifHash === hash
        }};

        assert.equal(await panel.leaveDeletedRecords('Supplier', ['7']), false);
        assert.deepEqual(detail.loads, []);
        assert.deepEqual(panel.activated, []);
    });

    it('leaves a record setRecord() shows once its relations loaded', async () => {
        // setRecord() with relations: record stays null until they resolve
        const detail = {...fakeDetail('Supplier', {}), hostRecord: {id: 7}, isVisible: true};

        hash = 'suppliers';

        assert.equal(await fakePanel(detail).leaveDeletedRecords('Supplier', ['7']), true);
        assert.deepEqual(detail.loads, [null]);
    });

    it('leaves nothing when the window moved on to another detail while the delete ran', async () => {
        // a hidden detail still holds the deleted record, the window shows another entity's detail
        const hidden = fakeDetail('Supplier', {requestedId: '5'}),
              open   = fakeDetail('Contact', {requestedId: '9'}),
              panel  = fakePanel([hidden, open]);

        hidden.hidden = true;
        hash          = 'suppliers/contact/9';

        assert.equal(await panel.leaveDeletedRecords('Supplier', ['5']), false);
        assert.deepEqual(panel.activated, []);
        assert.deepEqual(hidden.loads, []);
        assert.deepEqual(replaced, []);
    });

    it('tries the next matching detail when the first one is not the shown record', async () => {
        // two details of the entity: a hidden one on deleted 5, the shown one on deleted 6
        const hidden = fakeDetail('Supplier', {requestedId: '5'}),
              shown  = fakeDetail('Supplier', {requestedId: '6'}),
              panel  = fakePanel([hidden, shown]);

        hash = 'suppliers/supplier/6';

        assert.equal(await panel.leaveDeletedRecords('Supplier', ['5', '6']), true);
        // the hidden one is on a deleted record too
        assert.deepEqual(hidden.loads, [null]);
        assert.deepEqual(shown.loads, [null]);
        assert.deepEqual(replaced.map(r => r.ifHash), ['suppliers/supplier/6']);
        assert.deepEqual(panel.activated, ['center']);
    });

    it('skips a detail that opened a surviving record while an earlier route check ran', async () => {
        const first  = fakeDetail('Supplier', {requestedId: '5'}),
              second = fakeDetail('Supplier', {requestedId: '6'}),
              panel  = fakePanel([first, second]);

        hash = 'suppliers/supplier/7';
        Neo.ns('GO.main.addon', true).History = {replaceRoute: async ({ifHash}) => {
            // the user opens supplier 7 in the second detail while the first check runs
            second.requestedId = '7';
            return ifHash === hash
        }};

        assert.equal(await panel.leaveDeletedRecords('Supplier', ['5', '6']), false);
        assert.deepEqual(second.loads, []);
        assert.deepEqual(panel.activated, []);
    });

    it('empties every detail on the deleted record when a hidden one shares the route of the shown one', async () => {
        const hidden = fakeDetail('Supplier', {requestedId: '5'}),
              shown  = fakeDetail('Supplier', {requestedId: '5'}),
              panel  = fakePanel([hidden, shown]);

        hash = 'suppliers/supplier/5';

        assert.equal(await panel.leaveDeletedRecords('Supplier', ['5']), true);
        assert.deepEqual(hidden.loads, [null]);
        assert.deepEqual(shown.loads, [null]);
    });

    it('leaves nothing when the detail loaded another record while the route changed', async () => {
        const detail = fakeDetail('Supplier', {requestedId: '5'}),
              panel  = fakePanel(detail);
        let release;

        Neo.ns('GO.main.addon', true).History = {replaceRoute: () => new Promise(resolve => release = resolve)};

        const left = panel.leaveDeletedRecords('Supplier', ['5']);

        await new Promise(resolve => setTimeout(resolve));
        detail.requestedId = '6';
        release(true);

        assert.equal(await left, false);
        assert.deepEqual(panel.activated, []);
        assert.deepEqual(detail.loads, []);
    });

    it('acts on a detail without a route only while it is visible', async () => {
        // isVisible: false also when an ancestor (an inactive east card) is hidden
        const visible = {...fakeDetail('Supplier', {requestedId: '5'}), getRoute: () => null, isVisible: true},
              hidden  = {...fakeDetail('Book', {requestedId: '5'}), getRoute: () => null, hidden: false, isVisible: false};

        assert.equal(await fakePanel(visible).leaveDeletedRecords('Supplier', ['5']), true);
        assert.deepEqual(visible.loads, [null]);
        assert.equal(await fakePanel(hidden).leaveDeletedRecords('Book', ['5']), false);
        assert.deepEqual(hidden.loads, []);
    });

    it('does nothing for another record, another entity or without a detail', async () => {
        const detail = fakeDetail('Supplier', {requestedId: '5'});

        assert.equal(await fakePanel(detail).leaveDeletedRecords('Supplier', ['6']), false);
        assert.equal(await fakePanel(detail).leaveDeletedRecords('Book', ['5']), false);
        assert.equal(await fakePanel(null).leaveDeletedRecords('Supplier', ['5']), false);
        assert.equal(await fakePanel(fakeDetail('Supplier')).leaveDeletedRecords('Supplier', ['5']), false);

        assert.deepEqual(detail.loads, []);
        assert.deepEqual(replaced, []);
    });
});

describe('GO.modules.ModulePanel withModuleTitle()', () => {
    const withTitle = config => ModulePanel.prototype.withModuleTitle.call({moduleName: 'testtitle'}, config);

    before(() => ModuleRegistry.register({name: 'testtitle', title: 'Test module'}));
    after(() => ModuleRegistry.unregister('testtitle'));

    it('gives a center list (tbarStart) the module title, a module may set its own moduleTitle', () => {
        assert.deepEqual(withTitle({tbarStart: []}), {moduleTitle: 'Test module', tbarStart: []});
        assert.deepEqual(withTitle({tbarStart: [], moduleTitle: null}), {moduleTitle: null, tbarStart: []});
    });

    it('leaves a center that is no list or a panel without a registered module as it is', () => {
        const noList = {ntype: 'container'};

        assert.equal(withTitle(noList), noList);
        assert.deepEqual(ModulePanel.prototype.withModuleTitle.call({}, {tbarStart: []}), {tbarStart: []});
    });
});

describe('GO.modules.ModulePanel withWestTitle()', () => {
    const withWest = config => ModulePanel.prototype.withWestTitle.call({moduleName: 'testwest'}, config),
          hide     = {module: Button, cls: ['small', 'go-hide-west']};

    before(() => ModuleRegistry.register({name: 'testwest', title: 'West module'}));
    after(() => ModuleRegistry.unregister('testwest'));

    it('puts the module title in front of a west toolbar that only has the close sidebar button', () => {
        const list   = {ntype: 'component'},
              bar    = {module: Toolbar, items: ['->', hide]},
              result = withWest({ntype: 'container', items: [bar, list]});

        // the module's own config stays as it was
        assert.deepEqual(bar, {module: Toolbar, items: ['->', hide]});

        assert.deepEqual(result.items[0].cls, ['go-west-title']);
        assert.deepEqual(result.items[0].items[0], {ntype: 'component', tag: 'h4', cls: ['go-toolbar-title'], text: 'West module'});
        assert.deepEqual(result.items[0].items.slice(1), ['->', hide]);
        assert.equal(result.items[1], list);
    });

    it('leaves a west with a title, without the close button or starting with another component as it is', () => {
        const titled  = {items: [{module: Toolbar, items: [{tag: 'h4', text: 'Folders'}, '->', hide]}]},
              table   = {items: [{module: Toolbar, items: [{ntype: 'go-table-title', title: 'Mine'}, hide]}]},
              noHide  = {items: [{module: Toolbar, items: ['->']}]},
              menu    = {items: [{ntype: 'component'}]};

        [titled, table, noHide, menu].forEach(config => assert.equal(withWest(config), config));
        assert.equal(ModulePanel.prototype.withWestTitle.call({}, noHide), noHide);
    });
});

describe('GO.modules.ModulePanel route()', () => {
    const proto = ModulePanel.prototype;

    before(() => ModuleRegistry.register({name: 'testroute', routes: {Item: id => 'item/' + id, Other: id => 'x/' + id + '/view'}}));
    after(() => ModuleRegistry.unregister('testroute'));

    /**
     * A module panel stand-in: an empty grid, a detail that records load() and the base routing methods
     */
    function fakeRouted(extra = {}) {
        const detail = {requestedId: null, loads: [], load(id) {this.requestedId = String(id); this.loads.push(id)}},
              grid   = {store: {get: () => null, on: () => {}}},
              panel  = {
                  moduleName: 'testroute', routeGrid: 'grid', routeDetail: 'detail', pendingRecordId: null,
                  routeReady: null, routeSeq: 0, pathRoutes: null, activated: [], unknown: [], detail, grid, panels: {},
                  getReference: name => ({grid, detail})[name],
                  activatePanel(name) {this.activated.push(name)},
                  ...extra
              };

        ['route', 'parseRecordRoute', 'recordRoute', 'showRecord', 'watchRouteGrid', 'fetchIntoDetail', 'showInDetail', 'leaveRecordRoute']
            .forEach(name => panel[name] ??= proto[name]);
        panel.onUnknownRoute ??= function(path) {this.unknown.push(path)};
        return panel
    }

    it('shows a record of the registry routes: east panel, pending id, detail loads it', async () => {
        const panel = fakeRouted();

        await panel.route('item/5');
        assert.deepEqual(panel.activated, ['east']);
        assert.equal(panel.pendingRecordId, '5');
        assert.deepEqual(panel.detail.loads, ['5']);

        // the same id again does not load twice
        await panel.route('item/5');
        assert.deepEqual(panel.detail.loads, ['5'])
    });

    it('matches a route with text after the id and passes the entity', async () => {
        const shown = [],
              panel = fakeRouted({showRecord: (id, entity) => shown.push([id, entity])});

        await panel.route('x/7/view');
        assert.deepEqual(shown, [['7', 'Other']])
    });

    it('sends an unknown path and the root to onUnknownRoute()', async () => {
        const panel = fakeRouted();

        await panel.route('item/abc');
        await panel.route('');
        await panel.route(undefined);
        assert.deepEqual(panel.unknown, ['item/abc', '', '']);
        assert.deepEqual(panel.detail.loads, [])
    });

    it('the module root leaves the record, a phone on the east shows the center, also when onUnknownRoute() is overridden without super', async () => {
        const east  = {cls: []},
              panel = fakeRouted({
                  panels        : {east},
                  activatePanel(name) {this.activated.push(name); east.cls = name === 'east' ? ['go-active'] : []}
              });

        await panel.route('item/5');
        assert.equal(panel.pendingRecordId, '5');
        await panel.route('nosuch/path');
        assert.deepEqual(panel.activated, ['east']);
        assert.equal(panel.pendingRecordId, '5');

        await panel.route('');
        assert.deepEqual(panel.activated, ['east', 'center']);
        assert.equal(panel.pendingRecordId, null);

        // west (or center) shown: the root keeps it (a delete that replaces the hash with the root)
        await panel.route('');
        assert.deepEqual(panel.activated, ['east', 'center']);
        // the module's override still ran for every unknown path and the root
        assert.deepEqual(panel.unknown, ['nosuch/path', '', ''])
    });

    it('a pathRoutes handler that shows no record calls leaveRecordRoute(): a phone on the east shows the center', async () => {
        const east  = {cls: ['go-active']},
              panel = fakeRouted({
                  panels    : {east},
                  pathRoutes: {'^\\d+(?:/|$)': function(match) {match.input.includes('/m') || this.leaveRecordRoute()}},
                  activatePanel(name) {this.activated.push(name); east.cls = name === 'east' ? ['go-active'] : []}
              });

        await panel.route('1/INBOX/m5');
        assert.deepEqual(panel.activated, []);
        await panel.route('1/INBOX');
        assert.deepEqual(panel.activated, ['center']);
        assert.deepEqual(panel.unknown, [])
    });

    it('remembers the path of the route that ran for showCenter()', async () => {
        const panel = fakeRouted();

        await panel.route('item/5');
        assert.equal(panel.routedPath, 'item/5');
        await panel.route(undefined);
        assert.equal(panel.routedPath, '')
    });

    it('tries pathRoutes first, by method name or function', async () => {
        const calls = [],
              panel = fakeRouted({
                  pathRoutes: {'^item/(\\d+)$': 'byName', '^settings$': () => calls.push('settings')},
                  byName(match) {calls.push(['byName', match[1]])}
              });

        await panel.route('item/3');
        await panel.route('settings');
        assert.deepEqual(calls, [['byName', '3'], 'settings']);
        assert.deepEqual(panel.detail.loads, [])
    });

    it('waits for routeReady, also when it fails, and stops when the view is gone', async () => {
        let resolve;
        const panel = fakeRouted({routeReady: new Promise(r => resolve = r)}),
              done  = panel.route('item/9');

        await Promise.resolve();
        assert.deepEqual(panel.detail.loads, []);
        resolve();
        await done;
        assert.deepEqual(panel.detail.loads, ['9']);

        const failed = fakeRouted({routeReady: Promise.reject(new Error('load failed'))});
        await failed.route('item/4');
        assert.deepEqual(failed.detail.loads, ['4']);

        const gone = fakeRouted({routeReady: Promise.resolve(), isDestroyed: true});
        await gone.route('item/4');
        assert.deepEqual(gone.detail.loads, []);

        const destroyed = fakeRouted({isDestroyed: true});
        await destroyed.route('item/4');
        assert.deepEqual(destroyed.detail.loads, [])
    });

    it('runs only the last of the routes that waited for routeReady', async () => {
        let resolve;
        const panel = fakeRouted({routeReady: new Promise(r => resolve = r)}),
              first = panel.route('item/1'),
              last  = panel.route('item/2');

        resolve();
        await Promise.all([first, last]);
        assert.deepEqual(panel.detail.loads, ['2'])
    });

    it('keeps a pending record pending through a load without it', async () => {
        let onLoad;
        const rows  = new Map(),
              panel = fakeRouted();

        panel.grid.store = {get: id => rows.get(String(id)) || null, on: (event, fn) => onLoad = fn};
        panel.selected = [];
        panel.selectPendingRecord = function() {this.selected.push(this.pendingRecordId); this.pendingRecordId = null};

        await panel.route('item/8');
        onLoad();
        assert.equal(panel.pendingRecordId, '8');
        rows.set('8', {id: '8'});
        onLoad();
        assert.deepEqual(panel.selected, ['8'])
    });

    it('builds the route of a record from the registry', () => {
        const panel = fakeRouted();

        assert.equal(panel.recordRoute(5), 'testroute/item/5');
        assert.equal(panel.recordRoute(5, 'Other'), 'testroute/x/5/view');
        assert.equal(panel.recordRoute(5, 'Missing'), null)
    });
});
