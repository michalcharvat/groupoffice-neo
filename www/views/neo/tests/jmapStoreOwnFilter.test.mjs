// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapStore} = await import('../src/data/JmapStore.mjs');

describe('JmapStore jmapFilter', () => {
    it('is the store\'s own object: an in-place change does not reach another store', () => {
        const a = Neo.create(JmapStore, {entity: 'Note', autoLoad: false}),
              b = Neo.create(JmapStore, {entity: 'Task', autoLoad: false});

        try {
            Object.assign(a.jmapFilter, {companyId: '2'});
            assert.deepEqual(b.jmapFilter, {})
        } finally {
            a.destroy();
            b.destroy()
        }
    });
});
