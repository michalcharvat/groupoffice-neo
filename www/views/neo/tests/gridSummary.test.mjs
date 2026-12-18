// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Grid}        = await import('../src/grid/GridPanel.mjs'),
      {default: Store}       = await import('../node_modules/neo.mjs/src/data/Store.mjs'),
      {default: Body}        = await import('../node_modules/neo.mjs/src/grid/Body.mjs'),
      {default: RowGeometry} = await import('../node_modules/neo.mjs/src/grid/RowGeometry.mjs');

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
    const heights = [],
          grid    = {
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
        view       : {rowGeometry: {get totalHeight() {return geometryTotal(this.grid)}}, bodies: [], setRowHeights: map => heights.push(map), createViewData() {}},
        store      : {items: records, sorters: [{property: 'group'}]},
        hasSummaries: proto.hasSummaries,
        summaryData : proto.summaryData,
        updateGroups(all) {proto.updateGroups.call(this, all)}
    };

    grid.view.rowGeometry.grid = grid;
    return grid
}

/**
 * @summary A neo 14.2 grid.View stand-in for a real body: neo's pool sizing (updateAvailableRows()), the row
 * windows of a pass and its ARIA ownership.
 * @param {Neo.grid.RowGeometry} rowGeometry
 * @returns {Object}
 */
function viewStub(rowGeometry) {
    return {
        rowGeometry, availableHeight: 0, availableRows: 0, bufferRowRange: 3, scrollTop: 0, bodies: [], mountedRows: [0, 0],
        updateBodies() {}, refreshRowGeometry() {}, getAriaRowOwns: () => null,
        updateAvailableRows() {this.availableRows = Math.ceil(this.availableHeight / Math.max(1, rowGeometry.minHeight))}
    }
}

/**
 * @summary One pass of neo 14.2's View.renderBodies() over a body, scrolled to `scrollTop`:
 * the mounted row window of View.updateMountedAndVisibleRows(), then Body.renderWindow().
 * @param {Object} view a viewStub()
 * @param {Neo.grid.Body} body
 * @param {Number} scrollTop
 */
function renderPass(view, body, scrollTop) {
    const {availableRows, bufferRowRange, rowGeometry} = view,
          count      = rowGeometry.store.count,
          windowSize = availableRows + 2 * bufferRowRange,
          start      = rowGeometry.indexAt(scrollTop),
          end        = Math.min(count, rowGeometry.indexAt(scrollTop + view.availableHeight));

    let mountedStart = start - bufferRowRange,
        mountedEnd   = end + bufferRowRange;

    if (mountedStart < 0) {
        mountedEnd  += -mountedStart;
        mountedStart = 0
    }

    mountedEnd = Math.min(count, mountedEnd);
    mountedEnd - mountedStart < windowSize && (mountedStart = Math.max(0, mountedStart - (windowSize - (mountedEnd - mountedStart))));

    view.scrollTop   = scrollTop;
    view.mountedRows = [mountedStart, mountedEnd];
    body.renderWindow({mountedStart, mountedEnd, poolSize: Math.min(Math.max(windowSize, mountedEnd - mountedStart), Math.max(body.items.length, count))})
}

/**
 * @summary The RowGeometry total of a host(): the last height set per row, 35px for the others.
 * @param {Object} grid
 * @returns {Number}
 */
function geometryTotal(grid) {
    const known = new Map();

    grid.heights.forEach(batch => batch.forEach((height, id) => known.set(id, height)));
    return (grid.store?.items || []).reduce((sum, record) => sum + (known.get(record.id) ?? 35), 0)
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
                {data: {field: 'group'}, cls: ['neo-grid-cell'], style: {insetInlineStart: '0px', width: '100px'}},
                {data: {field: 'amount'}, cls: ['neo-grid-cell', 'neo-right', 'neo-last-column'], style: {insetInlineStart: '100px', width: '80px'}},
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
        assert.deepEqual(amount.style, {insetInlineStart: '100px', width: '80px'});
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
                  collapsibleGroups: true, hookRows: true, rowHeight: 35, dp: 0.875,
                  hiddenRows: new Set(Array.from({length: hidden}, (_, i) => String(i + 1))),
                  groupRow  : proto.groupRow, groupBody: proto.groupBody,
                  trackRow  : proto.trackRow,
                  minShownRowHeight: proto.minShownRowHeight,
                  placeRows(body) {passSize = body.goRowPass.length; proto.placeRows.call(this, body)}
              },
              body   = {
                  items        : [],
                  store        : {getKey: record => record.id, get map() {return new Map(data.map(record => [record.id, record]))}, getAt: index => data[index]},
                  getRecordId  : record => record.id,
                  isEditorEvent: () => false,
                  getRowClass  : () => [],
                  createRowPool: () => {},
                  getRow       : () => 'neo',
                  // neo's loop: store row i in slot i % pool size, then the unused slots empty
                  renderWindow() {
                      const used = new Set();

                      for (let i = 0; i < data.length; i++) {
                          used.add(i % this.items.length);
                          this.items[i % this.items.length].updateContent({record: data[i], rowIndex: i, silent: true})
                      }

                      this.items.forEach((row, i) => !used.has(i) && row.updateContent({record: null, rowIndex: -1, silent: true}));
                      return false
                  }
              },
              // neo 14.2: the view sizes the pool and owns the ARIA row ownership
              view   = grid.view = {
                  availableHeight: 300, bufferRowRange: 3, bodies: [body], store: body.store,
                  updateBodies() {}, refreshRowGeometry() {},
                  updateAvailableRows() {this.availableRows = Math.ceil(this.availableHeight / 1)},
                  getAriaRowOwns: () => 'neo'
              };

        proto.hookBodies.call(grid);
        proto.hookAvailableRows.call(grid);
        view.updateAvailableRows();
        assert.equal(view.availableRows, Math.ceil(300 / Math.min(band, 35)) + 1);

        const pool = view.availableRows + 2 * view.bufferRowRange;

        for (let i = 0; i < pool; i++) {
            body.items.push({parent: body, record: null, rowIndex: -1, createVdom() {}, updateContent({record, rowIndex}) {this.record = record; this.rowIndex = rowIndex}})
        }

        body.items.forEach(row => proto.groupRow.call(grid, row));
        body.items[3].record = data.at(-1);  // a row keeps the record it shows
        body.renderWindow();

        const shown = body.items.filter(row => row.record).map(row => row.record.id);

        assert.deepEqual([...shown].sort(), [0, ...data.slice(-8).map(record => record.id)].sort());
        assert.equal(body.items[3].record, data.at(-1));
        assert.equal(body.getRow(data[1]), null);
        assert.equal(body.getRow(data[0]).rowIndex, 0);
        assert.equal(body.goRowPass, undefined);

        // the lead row owns the row a locked end region shows for its record, whatever its slot
        const end = {items: [], store: body.store, getRow: () => 'neo'};
        proto.groupBody.call(grid, end);
        end.items = [{id: 'end-0', record: null}, {id: 'end-1', record: data.at(-1)}];
        end.items.forEach(row => proto.trackRow.call(grid, end, row, null));
        Object.assign(body, {isAriaLeadRegion: true});
        Object.assign(view, {body, bodyEnd: end});
        assert.equal(view.getAriaRowOwns(body, data.length - 1), 'end-1');
        assert.equal(view.getAriaRowOwns(body, 0), null);
        assert.equal(view.getAriaRowOwns(body, data.length), null);   // a stale row past the end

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

    it('autoHeight refits after neo measured a wrapped row taller', () => {
        const grid = host({groupBy: 'group', autoHeight: true, fitHeight: proto.fitHeight, groupListeners: {}});

        Object.assign(grid.view, {updateBodies() {}, refreshRowGeometry() {}});
        proto.hookBodies.call(grid);
        proto.hookAvailableRows.call(grid);
        grid.updateGroups();

        const before = grid.height;

        // neo's measure pass: View.setRowHeights() -> refreshRowGeometry()
        grid.view.setRowHeights(new Map([[3, 35 + band + 40]]));
        grid.view.refreshRowGeometry();
        assert.equal(grid.height, before + 40)
    });

    it('lays out the groups once neo attached the row geometry late (neo 14.2 lazy content-sized rows)', async () => {
        const grid     = host({groupBy: 'group', groupSummary: true, onRowGeometryChange: proto.onRowGeometryChange, groupListeners: {}}),
              geometry = grid.view.rowGeometry;

        grid.view.rowGeometry = null;
        grid.updateGroups();
        assert.equal(grid.groupStarts.size, 0, 'no geometry yet: nothing laid out');

        // neo fires the change while it attaches the plugin: the layout waits for contentSizedRowsReady
        let ready;
        grid.view.contentSizedRowsReady = new Promise(resolve => ready = resolve);
        grid.view.rowGeometry = geometry;
        grid.onRowGeometryChange({rowGeometry: geometry});
        await Promise.resolve();
        assert.equal(grid.groupStarts.size, 0, 'not while the plugin attaches');

        ready();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(grid.groupStarts.size, 3);
        assert.ok(grid.heights.at(-1).size, 'every band height set on the new geometry');

        // a cleared geometry (content-sized rows off) changes nothing
        grid.onRowGeometryChange({rowGeometry: null});
        assert.equal(grid.groupStarts.size, 3)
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

    it('a real neo body scrolled across a collapsed group shows only open rows, a filtered-out record has no row', () => {
        const hidden = 500,
              data   = [{id: 'a', group: 'A'}, ...Array.from({length: hidden}, (_, i) => ({id: 'a' + i, group: 'A'})),
                        ...Array.from({length: 30}, (_, i) => ({id: 'b' + i, group: 'B'}))],
              store  = Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id', type: 'String'}, {name: 'group'}]}, data}),
              geometry = Neo.create(RowGeometry, {store, estimate: 35, getRecordId: record => body.getRecordId(record)}),
              view   = viewStub(geometry),
              body   = Neo.create(Body, {appName: 'test', windowId: 1, gridContainer: {store, view, getPlugin: () => null, rowHeight: 35}}),
              column = {dataField: 'id', hideMode: 'removeDom'},
              grid   = {
                  collapsibleGroups: true, hookRows: true, rowHeight: 35, dp: 0.875, view,
                  // keyed like updateGroups(): neo's row key (internal id)
                  hiddenRows: new Set(data.slice(1, hidden + 1).map(record => String(body.getRecordId(store.get(record.id))))),
                  groupRow: proto.groupRow, groupBody: proto.groupBody, trackRow: proto.trackRow, placeRows: proto.placeRows, minShownRowHeight: proto.minShownRowHeight
              };

        const hiddenIds = new Set(data.slice(1, hidden + 1).map(record => record.id));
        geometry.setHeights(new Map(data.slice(1, hidden + 1).map(record => [body.getRecordId(store.get(record.id)), 0])));

        // neo builds Rows from the grid's columns; stand-ins record what each one shows, with neo's
        // pool ids and their one pooled cell (bound to another pool cell than in row 0 on odd rows,
        // as after a column move), and get destroyed when the pool shrinks
        body.createRowPool = function(size = this.items.length) {
            while (this.items.length < size) {
                const id  = `${this.id}__row-${this.items.length}`,
                      row = {id, parent: this, record: null, rowIndex: -1, vdom: {cn: [{id: id + '__cell-' + this.items.length % 2, data: {field: 'id'}}]},
                             createVdom() {}, updateContent({record, rowIndex}) {this.record = record; this.rowIndex = rowIndex}};
                this.items.push(row);
                proto.groupRow.call(grid, row)
            }

            this.items.splice(size).forEach(row => row.isDestroyed = true)
        };
        body.gridContainer.columns = {get: field => field === 'id' ? column : null};
        view.bodies.push(body);
        proto.hookBodies.call(grid);
        proto.hookAvailableRows.call(grid);
        view.availableHeight = 300;
        view.updateAvailableRows();

        const shown = () => body.items.filter(row => row.record).map(row => row.record.id),
              check = () => {
                  const ids = shown(), pool = body.items.length;

                  assert.ok(pool <= view.availableRows + 2 * view.bufferRowRange, 'pool ' + pool);
                  assert.ok(ids.every(id => !hiddenIds.has(id)), 'no hidden row in the pool');
                  // every open row in the viewport has a row of its own
                  const first = geometry.indexAt(view.scrollTop), last = geometry.indexAt(view.scrollTop + view.availableHeight);
                  for (let i = first; i <= Math.min(last, data.length - 1); i++) {   // the last row partly visible too
                      hiddenIds.has(data[i].id) || assert.ok(ids.includes(data[i].id), data[i].id + ' shown')
                  }
                  assert.equal(new Set(ids).size, ids.length)
              };

        renderPass(view, body, 0);
        check();
        assert.ok(shown().includes('a') && shown().includes('b0'));

        // scroll into B past the collapsed group and back over its boundary
        [200, 700, 35, 0].forEach(top => {
            renderPass(view, body, top);
            check()
        });

        assert.equal(body.getRow(store.get('b0')).record.id, 'b0');

        // a cell id names the cell of the row showing the record, not the modulo slot of its index
        renderPass(view, body, 700);
        const moved = data.map((record, index) => index).filter(index => {
            const row = body.getRow(store.getAt(index));
            return row && row.id !== body.getRowId(index)
        });
        assert.ok(moved.length, 'records past the collapsed group sit in other slots');
        moved.forEach(index => assert.equal(body.getCellId(index, 'id'), body.getRow(store.getAt(index)).vdom.cn[0].id));

        // a shorter grid shrinks the pool: retired rows leave the record -> row map
        view.availableHeight = 100;
        view.updateAvailableRows();
        body.createRowPool(view.availableRows + 2 * view.bufferRowRange);
        renderPass(view, body, 700);
        check();
        assert.ok(body.items.length < 20, 'pool ' + body.items.length);
        assert.ok([...body.goRowByRecord.values()].every(row => !row.isDestroyed && body.items.includes(row)));
        assert.ok(body.goRowByRecord.size <= body.items.length);

        renderPass(view, body, 0);
        assert.equal(body.getRow(store.get('a3')), null);

        // a record filtered out while the body's pass is deferred (a running vdom update) keeps its
        // pool row, but has no row: neo's store.getRow() still finds it among all records
        const b1 = store.get('b1');
        store.filters = [{property: 'id', operator: '!==', value: 'b1'}];
        assert.equal(store.count, data.length - 1);
        assert.ok(body.items.some(row => row.record === b1));
        assert.equal(body.getRow(b1), null);

        body.items.length = 0;   // stand-ins, nothing to destroy
        body.destroy();
        geometry.destroy();
        store.destroy()
    });

    it('rows shorter than a band after a collapsed group still fill the viewport; a hidden record has no cell id', () => {
        const hidden = 100,
              data   = [{id: 'a', group: 'A'}, ...Array.from({length: hidden}, (_, i) => ({id: 'a' + i, group: 'A'})),
                        ...Array.from({length: 200}, (_, i) => ({id: 'b' + i, group: 'B'}))],
              store    = Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id', type: 'String'}, {name: 'group'}]}, data}),
              geometry = Neo.create(RowGeometry, {store, estimate: 35, getRecordId: record => body.getRecordId(record)}),
              view     = viewStub(geometry),
              body     = Neo.create(Body, {appName: 'test', windowId: 1, gridContainer: {store, view, getPlugin: () => null, rowHeight: 35}}),
              grid     = {
                  collapsibleGroups: true, hookRows: true, rowHeight: 35, dp: 0.875, view,
                  hiddenRows: new Set(data.slice(1, hidden + 1).map(record => String(body.getRecordId(store.get(record.id))))),
                  groupRow: proto.groupRow, groupBody: proto.groupBody, trackRow: proto.trackRow, placeRows: proto.placeRows, minShownRowHeight: proto.minShownRowHeight
              },
              idOf     = id => body.getRecordId(store.get(id));

        // the collapsed header is a band, its rows 0px, the open group's rows 10px
        geometry.setHeights(new Map(data.map((record, index) => [idOf(record.id), index === 0 ? band : index <= hidden ? 0 : 10])));

        body.createRowPool = function(size = this.items.length) {
            while (this.items.length < size) {
                const id  = `${this.id}__row-${this.items.length}`,
                      row = {id, parent: this, record: null, rowIndex: -1, vdom: {cn: [{id: id + '__cell-0', data: {field: 'id'}}]},
                             createVdom() {}, updateContent({record, rowIndex}) {this.record = record; this.rowIndex = rowIndex}};
                this.items.push(row);
                proto.groupRow.call(grid, row)
            }
        };
        body.gridContainer.columns = {get: field => field === 'id' ? {dataField: 'id', hideMode: 'removeDom'} : null};
        view.bodies.push(body);
        proto.hookBodies.call(grid);
        proto.hookAvailableRows.call(grid);
        view.availableHeight = 300;
        view.updateAvailableRows();
        assert.equal(view.availableRows, 31);   // ceil(300 / 10) + 1
        body.createRowPool(view.availableRows + 2 * view.bufferRowRange);

        // scrolled to the 10px rows right after the collapsed group: the viewport shows rows 102-132
        renderPass(view, body, band + 10);

        const ids = body.items.filter(row => row.record).map(row => row.record.id);

        for (let i = geometry.indexAt(view.scrollTop); i <= geometry.indexAt(view.scrollTop + view.availableHeight); i++) {
            assert.ok(ids.includes(data[i].id), data[i].id + ' shown')
        }

        // hidden index 1 and the open record placeRows() put in the slot neo names for index 1 do not share a cell id
        const slot = body.items.find(row => row.id === body.getRowId(1));
        assert.ok(slot.rowIndex > hidden, 'an open record in the slot of index 1');
        assert.equal(body.getCellId(1, 'id'), null);
        assert.equal(body.getCellId(slot.rowIndex, 'id'), slot.vdom.cn[0].id);

        // a filter that takes the 10px rows away keeps the pool: neo does not size it again when they return
        store.filters = [{property: 'group', value: 'A'}];
        grid.shownRowMinFresh = false;
        view.updateAvailableRows();
        assert.equal(view.availableRows, 31);
        store.filters = [];

        body.items.length = 0;
        body.destroy();
        geometry.destroy();
        store.destroy()
    });
});
