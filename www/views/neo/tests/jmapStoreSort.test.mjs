// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapStore} = await import('../src/data/JmapStore.mjs');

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
});
