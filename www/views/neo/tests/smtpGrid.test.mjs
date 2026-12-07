// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: SmtpGrid} = await import('../src/smtp/GridPanel.mjs'),
      {default: client}   = await import('../src/jmap/Client.mjs'),
      proto               = SmtpGrid.prototype;

describe('GO.smtp.GridPanel search and sort', () => {
    const queryGet = client.queryGet;
    let calls;

    beforeEach(() => calls = []);
    afterEach(() => client.queryGet = queryGet);

    const fake = () => {
        const table = {records: null, sort: []},
              grid  = {smtpModule: {package: 'community', name: 'newsletters'}, searchText: '', table, getReference: () => table};

        grid.load   = proto.load;
        grid.search = proto.search;
        return grid
    };

    it('queries with the module, the search text and the header sort', async () => {
        const grid = fake();

        client.queryGet = async (entity, args) => (calls.push(args), {list: [{id: 1}]});
        await grid.load();
        assert.deepEqual(calls[0].filter, {module: {package: 'community', name: 'newsletters'}});
        assert.equal('sort' in calls[0], false);

        grid.table.sort = [{property: 'hostname', isAscending: false}];
        await grid.search('  smtp.example ');
        assert.deepEqual(calls[1].filter, {module: {package: 'community', name: 'newsletters'}, text: 'smtp.example'});
        assert.deepEqual(calls[1].sort, [{property: 'hostname', isAscending: false}]);
        assert.deepEqual(grid.table.records, [{id: 1}])
    });

    it('a later load wins over an earlier answer', async () => {
        const grid = fake(),
              answers = [];

        client.queryGet = () => new Promise(resolve => answers.push(resolve));
        const first  = grid.search('a'),
              second = grid.search('b');

        answers[1]({list: [{id: 'b'}]});
        answers[0]({list: [{id: 'a'}]});
        await Promise.all([first, second]);
        assert.deepEqual(grid.table.records, [{id: 'b'}])
    });

    it('has sortable Hostname and E-mail headers', () => {
        const grid = Neo.create(SmtpGrid, {appName: 'test'});

        assert.deepEqual(grid.getReference('table').columns.map(c => c.sortable), [true, true]);
        grid.destroy()
    });
});
