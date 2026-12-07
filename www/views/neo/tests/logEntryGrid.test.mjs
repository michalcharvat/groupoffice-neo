// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: LogEntryGrid} = await import('../src/detail/LogEntryGrid.mjs');

describe('GO.detail.LogEntryGrid', () => {
    const fields = forDetail => LogEntryGrid.columns(forDetail).map(column => column.dataField);

    it('the history module shows the entity columns, the detail card does not', () => {
        assert.deepEqual(fields(false), ['entityId', 'description', 'entity', 'creator', 'changes', 'action', 'createdAt', 'remoteIp', 'requestId']);
        assert.deepEqual(fields(true), ['creator', 'changes', 'action', 'createdAt', 'remoteIp', 'requestId']);
    });

    it('pages and sorts as before: 40 by id in the module, 20 by date in the detail', () => {
        const main = LogEntryGrid.storeConfig(false), detail = LogEntryGrid.storeConfig(true);

        assert.equal(main.pageSize, 40);
        assert.deepEqual(main.sorters, [{property: 'id', direction: 'DESC'}]);
        assert.equal(detail.pageSize, 20);
        assert.deepEqual(detail.sorters, [{property: 'createdAt', direction: 'DESC'}]);
        assert.ok(main.scrollLoad && detail.scrollLoad && !main.autoLoad && !detail.autoLoad, 'the host filters and loads');
        assert.ok(main.properties.includes('changes') && main.relations.includes('creator'));
        assert.ok(main.properties.includes('entity') && !detail.properties.includes('entity'), 'entity properties only for the module');
    });
});
