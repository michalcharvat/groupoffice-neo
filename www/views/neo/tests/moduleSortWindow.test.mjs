// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// System settings → Modules → "Modules sorting" (GO.modules.ModuleSortWindow): a move puts the module at its new
// place, saves sort_order 1, 2, ... only for the modules whose number changed, a refused save reloads the server's
// order. (The e2e can't open it on go-cards, see moduleGridToggle.test.)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}           = await import('../src/jmap/Client.mjs'),
      {default: ModuleSortWindow} = await import('../src/modules/ModuleSortWindow.mjs');

describe('ModuleSortWindow move() and saveOrder()', () => {
    let set;

    beforeEach(() => set = client.set);
    afterEach(() => client.set = set);

    // the window's state without rendering it: its table holds the rows
    const sorter = list => {
        const {move, saveOrder} = ModuleSortWindow.prototype,
              me = {
                  table: {records: list}, order: list, saved: new Map(list.map(r => [String(r.id), r.sort_order])),
                  saving: Promise.resolve(), pendingSaves: 0, isDestroyed: false, appName: 'test', windowId: 1, loads: 0,
                  fire() {}, move, saveOrder
              };

        me.load = async () => me.loads++;
        return me
    };

    const modules = () => [{id: 'a', sort_order: 1}, {id: 'b', sort_order: 2}, {id: 'c', sort_order: 3}];

    it('moving the last module to the top saves only the numbers that changed', async () => {
        const updates = [];
        client.set = async (entity, {update}) => {updates.push([entity, update]); return {}};

        const me = sorter(modules());
        me.move(2, 0);
        assert.deepEqual(me.table.records.map(r => r.id), ['c', 'a', 'b']);
        await me.saving;

        assert.deepEqual(updates, [['Module', {c: {sort_order: 1}, a: {sort_order: 2}, b: {sort_order: 3}}]]);

        // moving it back sends the old numbers again; a second move to the same place sends nothing
        me.move(0, 2);
        await me.saving;
        assert.deepEqual(updates[1], ['Module', {a: {sort_order: 1}, b: {sort_order: 2}, c: {sort_order: 3}}]);
        me.move(1, 1);
        await me.saving;
        assert.equal(updates.length, 2)
    });

    it('swapping two neighbours sends just those two', async () => {
        const updates = [];
        client.set = async (entity, {update}) => {updates.push(update); return {}};

        const me = sorter([...modules(), {id: 'd', sort_order: 4}]);
        me.move(1, 2);
        await me.saving;
        assert.deepEqual(updates, [{c: {sort_order: 2}, b: {sort_order: 3}}])
    });

    it('a move out of the list is ignored', async () => {
        let calls = 0;
        client.set = async () => {calls++; return {}};

        const me = sorter(modules());
        me.move(0, -1);
        me.move(2, 3);
        me.move(-1, 0);
        await me.saving;
        assert.deepEqual(me.table.records.map(r => r.id), ['a', 'b', 'c']);
        assert.equal(calls, 0)
    });

    it('a refused save reloads the server\'s order', async () => {
        client.set = async () => {throw new Error('Forbidden')};

        const me = sorter(modules());
        me.move(0, 1);
        await me.saving.catch(() => {});
        assert.equal(me.loads, 1);
        assert.equal(me.pendingSaves, 0)
    })
});
