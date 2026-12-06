// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}     = await import('../src/jmap/Client.mjs'),
      {default: JmapStore}  = await import('../src/data/JmapStore.mjs'),
      {exportMenuItem}      = await import('../src/export/exportEntities.mjs');

describe('exportMenuItem() over a store the grid destroyed', () => {
    it('exports nothing: the filter of the destroyed store is gone', async () => {
        const call  = client.call,
              calls = [],
              store = Neo.create(JmapStore, {entity: 'Note', autoLoad: false, jmapFilter: {noteBookId: ['1']}}),
              item  = exportMenuItem({appName: 'test'}, {entity: 'Note', store, formats: ['json']});

        client.call = async (...args) => (calls.push(args), {ids: []});

        try {
            // replaced while the menu was open
            store.destroy();
            await item.items[0].handler();
            assert.deepEqual(calls, [], 'no query without the filter')
        } finally {
            client.call = call
        }
    });
});
