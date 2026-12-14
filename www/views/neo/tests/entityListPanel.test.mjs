// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: EntityListPanel, listFilter} = await import('../src/systemsettings/EntityListPanel.mjs'),
      {default: ActionTable}                 = await import('../src/list/ActionTable.mjs'),
      {default: client}                      = await import('../src/jmap/Client.mjs');

const proto = EntityListPanel.prototype;

/**
 * A stand-in for an EntityListPanel: its search field and table as plain objects, the class methods on it
 */
function fakePanel(config = {}) {
    const refs  = {search: {value: ''}, table: {records: null}},
          panel = {
              entity      : 'TestEntity',
              properties  : ['id', 'name'],
              jmapSort    : [],
              jmapFilter  : null,
              loadCounter : 0,
              getReference: name => refs[name],
              refs,
              ...config
          };

    ['load', 'onSort', 'prepareRecords', 'createToolbarItems'].forEach(name => panel[name] = proto[name]);
    return panel
}

describe('GO.systemsettings.EntityListPanel search and sort', () => {
    const queryGet = client.queryGet;
    let calls;

    beforeEach(() => {
        calls = [];
        client.queryGet = async (entity, args) => (calls.push(args), {list: [{id: 1, name: 'a'}]});
    });

    afterEach(() => client.queryGet = queryGet);

    it('has a search box only when searchable', () => {
        assert.deepEqual(fakePanel().createToolbarItems(), []);
        assert.equal(fakePanel({searchable: true}).createToolbarItems()[0].reference, 'search');
    });

    it('ANDs the search with jmapFilter, either alone otherwise', () => {
        assert.equal(listFilter(null, null), undefined);
        assert.deepEqual(listFilter({a: 1}, null), {a: 1});
        assert.deepEqual(listFilter(null, {text: 'x'}), {text: 'x'});
        assert.deepEqual(listFilter({a: 1}, {text: 'x'}), {operator: 'AND', conditions: [{a: 1}, {text: 'x'}]});
    });

    it('loads with the search text and without a search field', async () => {
        const panel = fakePanel({jmapFilter: {userId: 2}, searchable: true});

        panel.refs.search.value = ' abc ';
        await panel.load();
        delete panel.refs.search;
        await panel.load();

        assert.deepEqual(calls.map(c => c.filter), [
            {operator: 'AND', conditions: [{userId: 2}, {text: 'abc'}]},
            {userId: 2}
        ]);

        // not searchable: a subclass's own 'search' field is left alone
        panel.searchable = false;
        panel.refs.search = {value: 'abc'};
        await panel.load();
        assert.deepEqual(calls[2].filter, {userId: 2});
        assert.deepEqual(panel.refs.table.records, [{id: 1, name: 'a'}]);
    });

    it('a header sort becomes the jmapSort of the next query', async () => {
        const panel = fakePanel();

        await panel.onSort([{property: 'name', isAscending: false}]);

        assert.deepEqual(panel.jmapSort, [{property: 'name', isAscending: false}]);
        assert.deepEqual(calls[0].sort, [{property: 'name', isAscending: false}]);
    });

    it('drops the answer of an older load', async () => {
        const answers = [];

        client.queryGet = () => new Promise(resolve => answers.push(resolve));

        const panel  = fakePanel(),
              first  = panel.load(),
              second = panel.load();

        answers[1]({list: [{id: 2}]});
        await second;
        answers[0]({list: [{id: 1}]});
        await first;

        assert.deepEqual(panel.refs.table.records, [{id: 2}]);
    });
});

describe('GO.list.ActionTable header sorting', () => {
    it('sorts a sortable column by its field or the given property', () => {
        assert.equal(ActionTable.sortProperty({field: 'name', sortable: true}), 'name');
        assert.equal(ActionTable.sortProperty({field: 'userId', sortable: 'userName'}), 'userName');
        assert.equal(ActionTable.sortProperty({field: 'name'}), null);
    });

    it('a click sorts ascending, the same column again reverses', () => {
        assert.deepEqual(ActionTable.nextSort([], 'name'), [{property: 'name', isAscending: true}]);
        assert.deepEqual(ActionTable.nextSort([{property: 'name', isAscending: true}], 'name'), [{property: 'name', isAscending: false}]);
        assert.deepEqual(ActionTable.nextSort([{property: 'name', isAscending: false}], 'name'), [{property: 'name', isAscending: true}]);
        assert.deepEqual(ActionTable.nextSort([{property: 'name', isAscending: false}], 'code'), [{property: 'code', isAscending: true}]);
        // JMAP default: an omitted isAscending is ascending, so the first click reverses
        assert.deepEqual(ActionTable.nextSort([{property: 'name'}], 'name'), [{property: 'name', isAscending: false}]);
    });

    it('renders a header button with aria-sort and fires sort on a click', () => {
        const table = Neo.create(ActionTable, {
                  columns: [{text: 'Name', field: 'name', sortable: true}, {text: 'Code', field: 'code'}],
                  sort   : [{property: 'name', isAscending: false}]
              }),
              fired = [],
              [name, code] = table.vdom.cn[0].cn[0].cn;

        assert.equal(name['aria-sort'], 'descending');
        assert.equal(name.cn[0]['data-sort'], 'name');
        assert.equal(name.cn[0].cn[1].text, 'arrow_downward');
        assert.equal(code.text, 'Code');
        assert.equal(code.cn, undefined);

        table.on('sort', ({sort}) => fired.push(sort));
        table.onSortClick({path: [{data: {}}, {data: {sort: 'name'}}]});

        assert.deepEqual(fired, [[{property: 'name', isAscending: true}]]);
        assert.equal(table.vdom.cn[0].cn[0].cn[0]['aria-sort'], 'ascending');

        table.destroy();
    });

    it('leaves hidden columns out and right aligns align: end on th and td', () => {
        const table = Neo.create(ActionTable, {
                  columns: [{text: 'ID', field: 'id', hidden: true}, {text: 'Name', field: 'name'}, {text: 'Rate', field: 'rate', align: 'end'}],
                  actions: [{action: 'delete', icon: 'delete'}],
                  records: [{id: 7, name: 'A', rate: 21}]
              }),
              [thead, tbody] = table.vdom.cn;

        assert.deepEqual(thead.cn[0].cn.map(th => th.text), ['Name', 'Rate', undefined]);
        assert.deepEqual(tbody.cn[0].cn.slice(0, 2).map(td => td.text), ['A', '21']);
        assert.ok(thead.cn[0].cn[1].cls.includes('go-actiontable-end'));
        assert.ok(tbody.cn[0].cn[1].cls.includes('go-actiontable-end'));
        // the hidden field stays in the record: the row key, getRecord()
        assert.equal(table.getRecord(7).id, 7);

        table.records = [];
        assert.equal(table.vdom.cn[1].cn[0].cn[0].colspan, 3);

        table.destroy();
    });
});

describe('GO.list.ActionTable deleteKey', () => {
    const row = key => ({tagName: 'tr', data: {key}});

    it('makes rows focusable and fires deleteKey on Delete or ctrl/⌘+Backspace of a focused row', () => {
        const table = Neo.create(ActionTable, {deleteKey: true, columns: [{text: 'Name', field: 'name'}], records: [{id: 7, name: 'A'}]}),
              fired = [];

        assert.equal(table.vdom.cn[1].cn[0].tabIndex, 0);
        table.on('deleteKey', ({record}) => fired.push(record.id));

        table.onRowKeyDown({key: 'Delete', path: [row('7')]});
        table.onRowKeyDown({key: 'Backspace', metaKey: true, path: [row('7')]});
        table.onRowKeyDown({key: 'Backspace', path: [row('7')]});
        // on a button or checkbox inside the row
        table.onRowKeyDown({key: 'Delete', path: [{tagName: 'button', data: {key: '7'}}, row('7')]});

        assert.deepEqual(fired, [7, 7]);
        table.destroy();
    });

    it('does nothing without deleteKey', () => {
        const table = Neo.create(ActionTable, {columns: [{text: 'Name', field: 'name'}], records: [{id: 7, name: 'A'}]}),
              fired = [];

        assert.equal(table.vdom.cn[1].cn[0].tabIndex, null);
        table.on('deleteKey', () => fired.push(1));
        table.onRowKeyDown({key: 'Delete', path: [row('7')]});

        assert.deepEqual(fired, []);
        table.destroy();
    });
});
