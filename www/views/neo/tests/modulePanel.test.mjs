// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModulePanel} = await import('../src/modules/ModulePanel.mjs');

/**
 * A stand-in for a module panel whose east panel holds a detail showing `shown`
 */
function fakePanel(detail) {
    const panel = {
        windowId : 1,
        activated: [],
        panels   : {east: {down: (config, first = true) => config.isDetailPanel && first === false ? [].concat(detail || []) : null}},
        activatePanel: name => panel.activated.push(name)
    };

    panel.leaveDeletedRecords = ModulePanel.prototype.leaveDeletedRecords;
    return panel
}

function fakeDetail(entityName, {record = null, requestedId = null} = {}) {
    return {
        entityName, record, requestedId, loads: [],
        getRoute: ({id}) => `suppliers/supplier/${id}`,
        load(id) {this.loads.push(id)}
    }
}

describe('GO.modules.ModulePanel leaveDeletedRecords()', () => {
    const main    = Neo.Main,
          addon   = Neo.ns('GO.main.addon', true),
          hadHist = 'History' in addon,
          history = addon.History;
    let replaced;

    beforeEach(() => {
        replaced = [];
        Neo.Main = {...main, importAddon: async () => {}};
        Neo.ns('GO.main.addon', true).History = {replaceRoute: async args => replaced.push(args)};
    });

    afterEach(() => {
        Neo.Main = main;
        hadHist ? addon.History = history : delete addon.History
    });

    it('empties the detail, shows the center and routes to the module root while the hash is still the record', async () => {
        const detail = fakeDetail('Supplier', {requestedId: '5'}),
              panel  = fakePanel(detail);

        assert.equal(panel.leaveDeletedRecords('Supplier', [4, 5]), true);
        await new Promise(resolve => setTimeout(resolve));

        assert.deepEqual(detail.loads, [null]);
        assert.deepEqual(panel.activated, ['center']);
        assert.deepEqual(replaced, [{value: 'suppliers', windowId: 1, ifHash: 'suppliers/supplier/5'}]);
    });

    it('finds the detail of the deleted entity among several in the east', () => {
        const other  = fakeDetail('Component', {requestedId: '5'}),
              detail = fakeDetail('Job', {requestedId: '5'});

        assert.equal(fakePanel([other, detail]).leaveDeletedRecords('Job', ['5']), true);
        assert.deepEqual(other.loads, []);
        assert.deepEqual(detail.loads, [null]);
    });

    it('leaves a record the detail shows by setRecord()', () => {
        const detail = fakeDetail('Supplier', {record: {id: 7}});

        assert.equal(fakePanel(detail).leaveDeletedRecords('Supplier', ['7']), true);
    });

    it('does nothing for another record, another entity or without a detail', async () => {
        const detail = fakeDetail('Supplier', {requestedId: '5'});

        assert.equal(fakePanel(detail).leaveDeletedRecords('Supplier', ['6']), false);
        assert.equal(fakePanel(detail).leaveDeletedRecords('Book', ['5']), false);
        assert.equal(fakePanel(null).leaveDeletedRecords('Supplier', ['5']), false);
        assert.equal(fakePanel(fakeDetail('Supplier')).leaveDeletedRecords('Supplier', ['5']), false);
        await new Promise(resolve => setTimeout(resolve));

        assert.deepEqual(detail.loads, []);
        assert.deepEqual(replaced, []);
    });
});
