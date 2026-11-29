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
        heights,
        body       : {getRecordId: record => record.id},
        view       : {rowGeometry: {}, bodies: [], setRowHeights: map => heights.push(map)},
        store      : {items: records, sorters: [{property: 'group'}]},
        hasSummaries: proto.hasSummaries,
        summaryData : proto.summaryData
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
