// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Grid} = await import('../src/grid/GridPanel.mjs');

const proto   = Grid.prototype,
      records = [
          {id: 1, group: 'A', amount: 10},
          {id: 2, group: 'A', amount: ''},
          {id: 3, group: 'B', amount: -4.5},
          {id: 4, group: 'C', amount: 7}
      ],
      columns = [
          {dataField: 'group', summaryRenderer: ({type}) => type},
          {dataField: 'id', summaryType: 'count'},
          {dataField: 'amount', summaryType: 'sum'}
      ];

/**
 * @summary A grid stand-in with the summary methods, a fake view and one body keyed by record id.
 * @param {Object} config
 * @returns {Object}
 */
function host(config) {
    const heights = [];

    return {
        ...config,
        allColumns : columns,
        rowHeight  : 35,
        dp         : 0.875,
        groupStarts: new Set(),
        sizedRows  : new Map(),
        rowExtras  : new Map(),
        summaryRows: new Map(),
        knownGroups    : new Set(),
        collapsedGroups: new Set(),
        collapsedStarts: new Set(),
        hiddenRows     : new Set(),
        heights,
        body       : {getRecordId: record => record.id},
        view       : {rowGeometry: {}, bodies: [], setRowHeights: map => heights.push(map)},
        store      : {items: records, sorters: [{property: 'group'}]},
        hasSummaries: proto.hasSummaries,
        summaryData : proto.summaryData,
        updateGroups(all) {proto.updateGroups.call(this, all)}
    }
}

describe('GO.grid.GridPanel summary lines', () => {
    it('summaryTypes fold the values and skip empty ones', () => {
        const fold = (type, field = 'amount') => proto.summaryData.call({allColumns: [{dataField: field, summaryType: type}]}, records)[field];

        assert.equal(fold('sum'), 12.5);
        assert.equal(fold('count'), 4);
        assert.equal(fold('min'), -4.5);
        assert.equal(fold('max'), 10);
        assert.equal(fold('average'), 12.5 / 3);
        assert.equal(fold((v, record) => (v || 0) + record.id), 10);
        assert.equal(fold('sum', 'missing'), 0)
    });

    it('updateGroups() puts subtotals on the last row of each group and the total on the last row', () => {
        const grid = host({groupBy: 'group', groupSummary: true, gridSummary: true});

        proto.updateGroups.call(grid);

        const lines = key => (grid.summaryRows.get(key) || []).map(line => line.type + ':' + line.data.amount);

        assert.deepEqual(lines('1'), []);
        assert.deepEqual(lines('2'), ['group:10']);
        assert.deepEqual(lines('3'), ['group:-4.5']);
        assert.deepEqual(lines('4'), ['group:7', 'grid:12.5']);

        const band = Grid.rowHeightFor(1, grid.dp);

        // row 1 starts group A, row 4 starts group C and carries two lines
        assert.equal(grid.heights[0].get(1), 35 + band);
        assert.equal(grid.heights[0].get(2), 35 + band);
        assert.equal(grid.heights[0].get(4), 35 + 3 * band)
    });

    it('without grouping only the total; a row losing its band gets the row height back', () => {
        const grid = host({groupBy: 'group', groupSummary: true, gridSummary: true});

        proto.updateGroups.call(grid);
        grid.groupBy = null;
        proto.updateGroups.call(grid);

        assert.deepEqual([...grid.summaryRows.keys()], ['4']);
        assert.equal(grid.heights[1].get(1), 35);
        assert.equal(grid.heights[1].get(4), 35 + Grid.rowHeightFor(1, grid.dp))
    });

    it('decorateSummaryRow() adds one cell per rendered column at its place', () => {
        const grid = host({gridSummary: true});

        grid.summaryRows.set('4', [{type: 'grid', records, data: {id: 4, amount: 12.5}}]);
        grid.renderSummary = proto.renderSummary;

        const row = {
            id    : 'row-1',
            record: records[3],
            parent: grid.body,
            vdom  : {cls: ['neo-grid-row'], cn: [
                {data: {field: 'group'}, cls: ['neo-grid-cell'], style: {left: '0px', width: '100px'}},
                {data: {field: 'amount'}, cls: ['neo-grid-cell', 'neo-right', 'neo-last-column'], style: {left: '100px', width: '80px'}},
                {style: {display: 'none'}}
            ]}
        };

        proto.decorateSummaryRow.call(grid, row);

        const band = row.vdom.cn.at(-1),
              [label, amount] = band.cn[0].cn;

        assert.ok(row.vdom.cls.includes('go-grid-summary-1'));
        assert.equal(band.removeDom, false);
        assert.equal(band.cn[0].cn.length, 2);
        assert.equal(label.html, 'grid');
        assert.equal(amount.html, '12.50');
        assert.deepEqual(amount.style, {left: '100px', width: '80px'});
        assert.deepEqual(amount.cls, ['go-grid-summary-cell', 'neo-right', 'neo-last-column']);

        // the row no longer ends the grid: the band stays in the vdom, out of the DOM
        grid.summaryRows.clear();
        row.vdom.cn.pop();
        proto.decorateSummaryRow.call(grid, row);

        assert.equal(row.vdom.cn.at(-1).removeDom, true);
        assert.ok(!row.vdom.cls.includes('go-grid-summary-1'))
    });

    it('renderSummary() leaves columns without a summary empty and escapes text', () => {
        const line = {type: 'grid', records: [], data: {name: '<b>', count: 3}};

        assert.equal(proto.renderSummary({dataField: 'name'}, line), '');
        assert.equal(proto.renderSummary({dataField: 'name', summaryType: () => ''}, line), '&lt;b&gt;');
        assert.equal(proto.renderSummary({dataField: 'count', summaryType: 'count'}, line), '3')
    });
});

describe('GO.grid.GridPanel collapsible groups', () => {
    const band = Grid.rowHeightFor(1, 0.875);

    it('startCollapsed: a collapsed group keeps its header and subtotal on its first row, its other rows get 0px', () => {
        const grid = host({groupBy: 'group', groupSummary: true, gridSummary: true, collapsibleGroups: true, startCollapsed: true});

        proto.updateGroups.call(grid);

        const lines = key => (grid.summaryRows.get(key) || []).map(line => line.type + ':' + line.data.amount);

        assert.deepEqual([...grid.collapsedStarts], ['1', '3', '4']);
        assert.deepEqual([...grid.hiddenRows], ['2']);
        // group A's subtotal moved to its first row; C is the last group, so the total goes with it
        assert.deepEqual(lines('1'), ['group:10']);
        assert.deepEqual(lines('2'), []);
        assert.deepEqual(lines('4'), ['group:7', 'grid:12.5']);
        assert.equal(grid.heights[0].get(1), 2 * band);
        assert.equal(grid.heights[0].get(2), 0);
        assert.equal(grid.heights[0].get(4), 3 * band)
    });

    it('expandGroup() opens a group, also before its first load; the state survives a reload', () => {
        const grid = host({groupBy: 'group', groupSummary: true, collapsibleGroups: true, startCollapsed: true});

        // a load listener that runs before the grid's own
        proto.expandGroup.call({...grid, toggleGroup: proto.toggleGroup, updateGroups() {}}, 'A');
        proto.updateGroups.call(grid);

        assert.deepEqual([...grid.collapsedStarts], ['3', '4']);
        assert.equal(grid.heights[0].get(2), 35 + band);

        // collapse A by hand, then reload the same groups: A stays collapsed, B and C too
        proto.toggleGroup.call(grid, 'A');
        assert.equal(grid.heights.at(-1).get(2), 0);

        const batches = grid.heights.length;
        proto.updateGroups.call(grid);

        assert.deepEqual([...grid.collapsedStarts], ['1', '3', '4']);
        assert.equal(grid.heights.length, batches);

        // expanding gives the hidden row its height again
        proto.toggleGroup.call(grid, 'A', false);

        assert.deepEqual([...grid.hiddenRows], []);
        // row 1 keeps 70px: header + cells as header + subtotal before
        assert.equal(grid.heights.at(-1).get(2), 35 + band);
        assert.deepEqual([...grid.collapsedStarts], ['3', '4'])
    });

    it('groupKey() keeps null apart from the text "null" and numbers like their strings', () => {
        assert.equal(Grid.groupKey(null), null);
        assert.equal(Grid.groupKey(undefined), null);
        assert.equal(Grid.groupKey('null'), 'null');
        assert.equal(Grid.groupKey(2025), Grid.groupKey('2025'))
    });

    it('without collapsibleGroups nothing collapses', () => {
        const grid = host({groupBy: 'group', startCollapsed: true});

        proto.updateGroups.call(grid);

        assert.equal(grid.collapsedStarts.size + grid.hiddenRows.size + grid.knownGroups.size, 0)
    });

    it('decorateGroupRow() marks collapsed and hidden rows and makes the header a toggle button', () => {
        const grid = host({groupBy: 'group', collapsibleGroups: true, renderGroup: () => 'A'});

        grid.groupStarts     = new Set(['1']);
        grid.collapsedStarts = new Set(['1']);
        grid.hiddenRows      = new Set(['2']);

        const row = (record) => ({id: 'row-' + record.id, record, parent: grid.body, vdom: {cls: ['neo-grid-row'], cn: []}}),
              start = row(records[0]), other = row(records[1]);

        proto.decorateGroupRow.call(grid, start);
        proto.decorateGroupRow.call(grid, other);

        const header = start.vdom.cn.at(-1);

        assert.ok(start.vdom.cls.includes('go-grid-group-collapsed'));
        assert.ok(other.vdom.cls.includes('go-grid-group-hidden'));
        assert.equal(header['aria-expanded'], 'false');
        assert.equal(header.role, 'button');
        assert.ok(header.cls.includes('go-grid-group-collapsible'));
        assert.match(header.html, /keyboard_arrow_right/);
        assert.equal(other.vdom.cn.at(-1).removeDom, true)
    });

    it('a hidden row of a collapsed group keeps its rowCls classes and stays at 0px', () => {
        const grid = host({groupBy: 'group', groupSummary: true, collapsibleGroups: true, startCollapsed: true, renderGroup: () => 'A', rowCls: () => 'go-row-conflict'}),
              body = {getRowClass: () => ['neo-grid-row'], isEditorEvent: () => false, createRowPool: () => null, items: [], createViewData() {}};

        proto.groupBody.call(grid, body);
        proto.updateGroups.call(grid);

        // neo builds the cls from getRowClass(), then the group decoration runs on it
        const row = {id: 'row-2', record: records[1], parent: grid.body, vdom: {cls: body.getRowClass(records[1], 1), cn: []}};

        proto.decorateGroupRow.call(grid, row);

        assert.deepEqual(row.vdom.cls, ['neo-grid-row', 'go-row-conflict', 'go-grid-group-hidden']);
        assert.equal(grid.heights.at(-1).get(2), 0)
    });

    it('selected rows of a collapsed group are left out of the selection actions', () => {
        const grid = host({groupBy: 'group', collapsibleGroups: true, startCollapsed: true});

        proto.updateGroups.call(grid);
        grid.store.get   = id => records.find(record => record.id === id);
        grid.view.selectionModel = {selectedRows: [1, 2, 3]};

        assert.deepEqual(proto.getSelectedRecords.call(grid).map(record => record.id), [1, 3])
    });

    it('a number and its string are one group', () => {
        const items = [{id: 1, group: 42, amount: 1}, {id: 2, group: '42', amount: 2}],
              grid  = host({groupBy: 'group', collapsibleGroups: true, startCollapsed: true});

        grid.store = {items, sorters: [{property: 'group'}]};
        proto.updateGroups.call(grid);

        assert.deepEqual([...grid.groupStarts], ['1']);
        assert.deepEqual([...grid.hiddenRows], ['2'])
    });

    it('forgets the rows that left the store once they got the row height back', () => {
        const grid = host({groupBy: 'group', collapsibleGroups: true, startCollapsed: true});

        proto.updateGroups.call(grid);
        assert.ok(grid.sizedRows.has('2'));

        grid.store = {items: records.filter(record => record.id !== 2), sorters: [{property: 'group'}]};
        proto.updateGroups.call(grid);

        assert.equal(grid.heights.at(-1).get(2), 35);
        assert.equal(grid.sizedRows.has('2'), false)
    });

    it('Enter and Space on a header toggle its group, other keys do not', () => {
        const toggled = [],
              grid    = {collapsibleGroups: true, groupBy: 'group', toggleGroup: value => toggled.push(value)},
              row     = {id: 'neo-row-x', record: records[0]},
              getComponent = Neo.getComponent;

        Neo.getComponent = id => id === row.id ? row : null;

        try {
            ['Enter', ' ', 'a', 'Tab'].forEach(key => proto.onGroupHeaderEvent.call(grid, {type: 'keydown', key, path: [{id: row.id + '__group', cls: ['go-grid-group-header']}]}))
        } finally {
            Neo.getComponent = getComponent
        }

        assert.deepEqual(toggled, ['A', 'A'])
    });

    it('the rows of a collapsed group take no pool slot, however many there are', () => {
        let passSize;
        const hidden = 5000,
              data   = [{id: 0, group: 'A'}, ...Array.from({length: hidden}, (_, i) => ({id: i + 1, group: 'A'})), ...Array.from({length: 8}, (_, i) => ({id: 'b' + i, group: 'B'}))],
              grid   = {
                  collapsibleGroups: true, rowHeight: 35, dp: 0.875,
                  hiddenRows: new Set(Array.from({length: hidden}, (_, i) => String(i + 1))),
                  groupRow  : proto.groupRow,
                  placeRows(body) {passSize = body.goRowPass.length; proto.placeRows.call(this, body)}
              },
              body   = {
                  availableHeight: 300, bufferRowRange: 3, items: [],
                  store          : {getKey: record => record.id, getRow: key => data.find(record => record.id === key), getAt: index => data[index]},
                  getRecordId    : record => record.id,
                  isEditorEvent  : () => false,
                  getRowClass    : () => [],
                  createRowPool  : () => {},
                  getRow         : () => 'neo',
                  updateScrollHeight() {},
                  updateAvailableRows() {this.availableRows = Math.ceil(this.availableHeight / 1)},
                  // neo's loop: store row i in slot i % pool size, then the unused slots empty
                  createViewData() {
                      const used = new Set();

                      for (let i = 0; i < data.length; i++) {
                          used.add(i % this.items.length);
                          this.items[i % this.items.length].updateContent({record: data[i], rowIndex: i, silent: true})
                      }

                      this.items.forEach((row, i) => !used.has(i) && row.updateContent({record: null, rowIndex: -1, silent: true}));
                      this.updateScrollHeight(true)
                  }
              };

        proto.groupBody.call(grid, body);
        body.updateAvailableRows();
        assert.equal(body.availableRows, Math.ceil(300 / Math.min(band, 35)) + 1);

        const pool = body.availableRows + 2 * body.bufferRowRange;

        for (let i = 0; i < pool; i++) {
            body.items.push({parent: body, record: null, rowIndex: -1, createVdom() {}, updateContent({record, rowIndex}) {this.record = record; this.rowIndex = rowIndex}})
        }

        body.items.forEach(row => proto.groupRow.call(grid, row));
        body.items[3].record = data.at(-1);  // a row keeps the record it shows
        body.createViewData();

        const shown = body.items.filter(row => row.record).map(row => row.record.id);

        assert.deepEqual([...shown].sort(), [0, ...data.slice(-8).map(record => record.id)].sort());
        assert.equal(body.items[3].record, data.at(-1));
        assert.equal(body.getRow(data[1]), null);
        assert.equal(body.getRow(data[0]).rowIndex, 0);
        assert.equal(body.goRowPass, undefined);

        // the lead row owns the row a locked end region shows for its record, whatever its slot
        const end = {items: [], store: body.store, getRow: () => 'neo', getAriaRowOwns: () => 'neo'};
        proto.groupBody.call(grid, end);
        end.items = [{id: 'end-0', record: null}, {id: 'end-1', record: data.at(-1)}];
        Object.assign(body, {isAriaLeadRegion: true, gridContainer: {body, bodyEnd: end}});
        assert.equal(body.getAriaRowOwns(data.length - 1), 'end-1');
        assert.equal(body.getAriaRowOwns(0), null);
        assert.equal(body.getAriaRowOwns(data.length), null);   // a stale row past the end

        // a record removed from the store keeps its pool slot until the next pass, but has no row
        const last = data.pop();
        assert.equal(body.getRow(last), null);
        data.push(last);

        // a cleared store leaves its records in the pool (neo does not render it again), they have no row
        body.store = null;
        assert.equal(body.getRow(data[0]), null);
        assert.equal(passSize, 9)   // a pass keeps the updates of shown rows only, not one per hidden row
    });

    it('autoHeight follows the shown rows after a toggle, up to maxAutoHeight', () => {
        const chrome = Grid.CHROME_HEIGHT + 1,
              grid   = host({groupBy: 'group', collapsibleGroups: true, startCollapsed: true, autoHeight: true,
                  heightForRows: proto.heightForRows, fitHeight: proto.fitHeight, toggleGroup: proto.toggleGroup});

        grid.updateGroups();
        assert.equal(grid.height, chrome + 3 * band);   // three headers

        grid.toggleGroup('A');
        assert.equal(grid.height, chrome + 3 * band + 2 * 35);   // A's header and both its rows

        grid.maxAutoHeight = chrome + 100;
        grid.toggleGroup('B');
        assert.equal(grid.height, chrome + 100)
    });

    it('autoHeight: a cleared store fits the grid to no rows instead of throwing', () => {
        const grid = host({groupBy: 'group', autoHeight: true, heightForRows: proto.heightForRows, fitHeight: proto.fitHeight});

        grid.updateGroups();
        grid.store = null;
        grid.updateGroups();
        assert.equal(grid.height, Grid.CHROME_HEIGHT + 1)
    });

    it('autoHeight: an initially empty store fits the grid on binding', () => {
        const grid = host({groupBy: 'group', autoHeight: true, height: 400, heightForRows: proto.heightForRows, fitHeight: proto.fitHeight});

        grid.store = {items: [], count: 0, sorters: [{property: 'group'}], on() {}};
        proto.initGroups.call(grid);
        assert.equal(grid.height, Grid.CHROME_HEIGHT + 1)
    });
});
