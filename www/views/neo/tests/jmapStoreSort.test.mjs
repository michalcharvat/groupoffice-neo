// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapStore} = await import('../src/data/JmapStore.mjs'),
      {default: client}    = await import('../src/jmap/Client.mjs');

describe('JmapStore server sort names', () => {
    it('keeps serverSortProperties after a header sort and sends the mapped name', () => {
        const store = Neo.create(JmapStore, {
            entity              : 'Contact',
            autoLoad            : false,
            model               : {fields: [{name: 'id'}, {name: 'createdBy'}]},
            serverSortProperties: {createdBy: 'creator'}
        });

        try {
            store.load = () => {};  // no server here
            store.sorters = [{property: 'createdBy', direction: 'DESC'}];

            assert.deepEqual(store.serverSortProperties, {createdBy: 'creator'});
            assert.deepEqual(store.getJmapSort(), [{property: 'creator', isAscending: false}]);
        } finally {
            store.destroy()
        }
    });

    describe('sortTieBreaker on paged stores', () => {
        const sortOf = (config, sorters) => {
            const store = Neo.create(JmapStore, {entity: 'Contact', autoLoad: false, model: {fields: [{name: 'id'}, {name: 'name'}]}, ...config});

            try {
                store.load = () => {};  // no server here
                if (sorters) store.sorters = sorters;
                return store.getJmapSort()
            } finally {
                store.destroy()
            }
        };

        it('appends id in the direction of the last sorter', () => {
            assert.deepEqual(sortOf({pageSize: 50}, [{property: 'name', direction: 'DESC'}]),
                [{property: 'name', isAscending: false}, {property: 'id', isAscending: false}]);
            assert.deepEqual(sortOf({pageSize: 50, jmapSort: [{property: 'name', isAscending: true}]}),
                [{property: 'name', isAscending: true}, {property: 'id', isAscending: true}]);
        });

        it('leaves the sort alone when unpaged, empty, already holding id or switched off', () => {
            const byName = [{property: 'name', isAscending: true}];

            assert.deepEqual(sortOf({jmapSort: byName}), byName);
            assert.deepEqual(sortOf({pageSize: 50}), []);
            assert.deepEqual(sortOf({pageSize: 50, jmapSort: [{property: 'id', isAscending: false}]}), [{property: 'id', isAscending: false}]);
            assert.deepEqual(sortOf({pageSize: 50, sortTieBreaker: null, jmapSort: byName}), byName);
        });
    });

    it('sorts by each server property of a list mapping; the grid state keeps only the first', async () => {
        const {default: GridPanel} = await import('../src/grid/GridPanel.mjs'),
              store = Neo.create(JmapStore, {
                  entity              : 'Task',
                  autoLoad            : false,
                  pageSize            : 50,
                  model               : {fields: [{name: 'id'}, {name: 'tasklistId'}, {name: 'start'}]},
                  serverSortProperties: {tasklistId: ['tasklist', 'tasklistId']}
              });

        try {
            store.load = () => {};  // no server here
            store.sorters = [{property: 'tasklistId', direction: 'ASC'}, {property: 'start', direction: 'ASC'}];

            assert.deepEqual(store.getJmapSort(), [{property: 'tasklist', isAscending: true}, {property: 'tasklistId', isAscending: true},
                {property: 'start', isAscending: true}, {property: 'id', isAscending: true}]);

            const grid  = {store},
                  state = GridPanel.prototype.stateSort.call(grid);

            assert.deepEqual(state, [{property: 'tasklist', isAscending: true}, {property: 'start', isAscending: true}]);
            assert.deepEqual(GridPanel.prototype.sortersOfState.call(grid, state),
                [{property: 'tasklistId', direction: 'ASC'}, {property: 'start', direction: 'ASC'}])
        } finally {
            store.destroy()
        }
    });

    describe('autoSort', () => {
        const queryGet = client.queryGet;

        // sorted by the creator's name on the server: the raw createdBy ids are out of order
        beforeEach(() => client.queryGet = async () => ({list: [{id: 'a', createdBy: 3}, {id: 'b', createdBy: 1}, {id: 'c', createdBy: 2}], total: 3}));
        afterEach(() => client.queryGet = queryGet);

        const loaded = async config => {
            const store = Neo.create(JmapStore, {
                entity              : 'Contact',
                autoLoad            : false,
                model               : {fields: [{name: 'id'}, {name: 'createdBy', type: 'Integer'}]},
                serverSortProperties: {createdBy: 'creator'},
                sorters             : [{property: 'createdBy', direction: 'ASC'}],
                ...config
            });

            try {
                await store.load();
                return store.items.map(record => record.id)
            } finally {
                store.destroy()
            }
        };

        it('keeps the server order by default (no local re-sort by the raw field)', async () => {
            assert.deepEqual(await loaded({}), ['a', 'b', 'c'])
        });

        it('sorts locally with an explicit autoSort: true', async () => {
            assert.deepEqual(await loaded({autoSort: true}), ['b', 'c', 'a'])
        });
    });
    it('holds the first load for the saved sort (loadHold): one query, with the saved sort', async () => {
        const queryGet = client.queryGet,
              sorts    = [];
        let release;

        client.queryGet = async (entity, {sort}) => (sorts.push(sort), {list: [], total: 0});

        const store = Neo.create(JmapStore, {
            entity  : 'Note',
            autoLoad: false,
            model   : {fields: [{name: 'id'}, {name: 'name'}]},
            sorters : [{property: 'name', direction: 'ASC'}]
        });

        try {
            store.loadHold = new Promise(resolve => release = resolve);

            const first = store.load();                                // the module's setFilter()
            store.sorters = [{property: 'name', direction: 'DESC'}];   // the grid's restoreSortState() reloads
            release();

            assert.equal(await first, null);
            await new Promise(resolve => setTimeout(resolve, 10));
            assert.deepEqual(sorts, [[{property: 'name', isAscending: false}]])
        } finally {
            client.queryGet = queryGet;
            store.destroy()
        }
    });
});
