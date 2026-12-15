// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: LookupListPanel, lookupFilter, mayEditLookup, mayDeleteLookup} = await import('../src/systemsettings/LookupListPanel.mjs'),
      {default: LookupSettingsDialog} = await import('../src/systemsettings/LookupSettingsDialog.mjs'),
      {default: LookupSettingsPanel}  = await import('../src/systemsettings/LookupSettingsPanel.mjs'),
      {default: ModuleRegistry}       = await import('../src/ModuleRegistry.mjs'),
      {default: SettingsCards}        = await import('../src/tab/SettingsCards.mjs'),
      {default: TabContainer}         = await import('../node_modules/neo.mjs/src/tab/Container.mjs'),
      {default: client}               = await import('../src/jmap/Client.mjs');

const proto = LookupListPanel.prototype;

describe('GO.systemsettings.LookupListPanel', () => {
    const queryGet = client.queryGet;

    afterEach(() => client.queryGet = queryGet);

    it('searches with a trimmed text filter, none when empty', () => {
        assert.equal(lookupFilter(''), null);
        assert.equal(lookupFilter('   '), null);
        assert.equal(lookupFilter(undefined), null);
        assert.deepEqual(lookupFilter(' usd '), {text: 'usd'});
    });

    it('parses "name: value" through the search filters', () => {
        const filters = [{name: 'text', type: 'string'}, {name: 'name', type: 'string', multiple: true}];

        assert.deepEqual(lookupFilter('name: usd, eur', filters),
            {operator: 'AND', conditions: [{name: ['%usd%', '%eur%']}]});
        assert.deepEqual(lookupFilter('-name: "USD"', filters),
            {operator: 'AND', conditions: [{operator: 'NOT', conditions: [{name: ['USD']}]}]});
        // without a name filter (the default) the whole input is the free text
        assert.deepEqual(lookupFilter('name: usd'), {text: 'name: usd'});
    });

    it('gates edit and delete by the record permission level', () => {
        assert.equal(mayEditLookup({permissionLevel: 10}), false);
        assert.equal(mayEditLookup({permissionLevel: 30}), true);
        assert.equal(mayDeleteLookup({permissionLevel: 30}), false);
        assert.equal(mayDeleteLookup({permissionLevel: 40}), true);
        assert.equal(mayEditLookup(null), false);
    });

    it('applies the definition prepare() to the queried entities', async () => {
        const list = [{id: 1}];

        assert.deepEqual(await proto.prepareRecords.call({prepare: async l => l.map(r => ({...r, extra: 'x'}))}, list), [{id: 1, extra: 'x'}]);
        assert.equal(await proto.prepareRecords.call({prepare: null}, list), list);
    });

    it('passes defaults to a new record only', async () => {
        const configs = [],
              panel   = {
                  entity      : 'TestLookup',
                  dialogTitle : 'Lookup',
                  defaults    : {isActive: true},
                  createDialog: config => (configs.push(config), {on: () => {}})
              };

        await proto.edit.call(panel, null);
        await proto.edit.call(panel, '5');

        assert.deepEqual(configs[0].values, {isActive: true});
        assert.equal(configs[0].entityName, 'TestLookup');
        assert.equal('values' in configs[1], false);
        assert.equal(configs[1].entityId, '5');
    });

    it('titles the dialog with the record name, overridable per lookup', async () => {
        const configs      = [],
              createDialog = config => (configs.push(config), {on: () => {}});

        assert.equal(LookupListPanel.config.titleField, 'name');

        await proto.edit.call({entity: 'TestLookup', dialogTitle: 'Currency', titleField: 'name', createDialog}, '5');
        await proto.edit.call({entity: 'TestLookup', dialogTitle: 'Port', titleField: 'code', createDialog}, '6');

        assert.equal(configs[0].title, 'Currency');
        assert.equal(configs[0].titleField, 'name');
        assert.equal(configs[1].titleField, 'code');
    });
});

describe('GO.systemsettings.LookupSettingsDialog', () => {
    it('has no lookups by default', () => {
        assert.deepEqual(LookupSettingsDialog.config.lookups, []);
        assert.equal(LookupSettingsDialog.config.className, 'GO.systemsettings.LookupSettingsDialog');
    });
});

/**
 * Runs fn with the Container method `name` a no-op: the panel's own code runs on a plain object
 * (a real tab container needs a rendered tab strip)
 */
function withoutSuper(name, fn) {
    const base = Object.getPrototypeOf(LookupSettingsPanel.prototype),
          orig = base[name];

    base[name] = function() {};
    try {
        return fn()
    } finally {
        base[name] = orig
    }
}

/**
 * A stand-in for a lookup list: counts its loads, keeps its change listeners
 */
function fakeList() {
    const listeners = [];

    return {loads: 0, load() {this.loads++; return Promise.resolve()}, on: (name, fn) => name === 'change' && listeners.push(fn), fire: () => listeners.forEach(fn => fn())}
}

describe('GO.systemsettings.LookupSettingsPanel', () => {
    const panelProto = LookupSettingsPanel.prototype;

    it('makes one tab per definition with the definition as the list config', () => {
        const fake = {lookups: [{itemId: 'a', tab: 'A', entity: 'X', dialogTitle: 'D'}, {itemId: 'b', tab: 'B', panel: 'Custom'}], tabBarPosition: 'top'};

        withoutSuper('construct', () => panelProto.construct.call(fake, {}));

        const [tabs] = fake.items,
              [a, b] = tabs.items;

        assert.equal(tabs.tabBarPosition, 'top');
        assert.equal(tabs.module, TabContainer);
        assert.equal(a.header.text, 'A');
        assert.deepEqual(a.items[0], {module: LookupListPanel, reference: 'lookup-a', flex: 1, entity: 'X', dialogTitle: 'D'});
        assert.equal(b.items[0].module, 'Custom');

        fake.tabBarPosition = 'left';
        fake.lookups[1].toolbarTitle = 'Own';
        withoutSuper('construct', () => panelProto.construct.call(fake, {}));
        assert.equal(fake.items[0].module, SettingsCards);
        // left tabs: the tab name titles the list's toolbar, unless the definition sets its own
        assert.equal(fake.items[0].items[0].items[0].toolbarTitle, 'A');
        assert.equal(fake.items[0].items[1].items[0].toolbarTitle, 'Own');
    });

    it('loads every list and reloads the others on a change', async () => {
        const lists = [fakeList(), fakeList(), fakeList()],
              fake  = {panels: lists};

        withoutSuper('onConstructed', () => panelProto.onConstructed.call(fake));
        await panelProto.load.call(fake);
        assert.deepEqual(lists.map(l => l.loads), [1, 1, 1]);

        lists[0].fire();
        assert.deepEqual(lists.map(l => l.loads), [1, 2, 2]);
    });

    it('is a top tab bar by default; onLoad() (My account) loads the lists', async () => {
        const lists = [fakeList()];

        assert.equal(LookupSettingsPanel.config.tabBarPosition, 'top');
        assert.ok(LookupSettingsPanel.config.baseCls.includes('go-lookup-settings-panel'));
        await panelProto.onLoad.call({panels: lists, load: panelProto.load});
        assert.equal(lists[0].loads, 1);
    });

    it('LookupSettingsDialog: a left LookupSettingsPanel with its lookups, panels from it, loads on construction', () => {
        const dialogProto = LookupSettingsDialog.prototype,
              base        = Object.getPrototypeOf(dialogProto),
              lookups     = [{itemId: 'a', tab: 'A'}],
              loads       = [],
              inner       = {panels: ['p'], load: () => loads.push(1)},
              fake        = {lookups, getReference: name => name === 'lookups' ? inner : null},
              {construct, onConstructed} = base;

        base.construct = base.onConstructed = function() {};
        try {
            dialogProto.construct.call(fake, {});
            dialogProto.onConstructed.call(fake);
        } finally {
            Object.assign(base, {construct, onConstructed})
        }

        assert.equal(fake.items[0].module, LookupSettingsPanel);
        assert.equal(fake.items[0].tabBarPosition, 'left');
        assert.equal(fake.items[0].lookups, lookups);
        assert.deepEqual(Object.getOwnPropertyDescriptor(dialogProto, 'panels').get.call(fake), ['p']);
        assert.equal(loads.length, 1);
    });
});

describe('ModuleRegistry systemSettings lookups', () => {
    afterEach(() => ModuleRegistry.unregister('lookupTest'));

    it('loads a LookupSettingsPanel with the lookup definitions', async () => {
        const definitions = [{itemId: 'a', tab: 'A', entity: 'TestLookup'}];

        ModuleRegistry.register({package: 'test', name: 'lookupTest', systemSettings: {title: 'T', lookups: async () => definitions}});

        const [entry] = (await ModuleRegistry.loadSettingsPanels('systemSettings')).filter(e => e.module.name === 'lookupTest');

        assert.equal(entry.panel, LookupSettingsPanel);
        assert.deepEqual(entry.config, {lookups: definitions});
        assert.equal(entry.itemId, 'test-lookupTest');
    });
});
