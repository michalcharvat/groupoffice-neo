// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GOUI table gaps: shift + arrow range (RowSelect), the selection check box menu (checkboxselectcolumn), datecolumn smart date
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: RowSelectionModel} = await import('../src/grid/RowSelectionModel.mjs'),
      {default: CheckColumn}       = await import('../src/grid/CheckColumn.mjs'),
      {default: GridPanel}         = await import('../src/grid/GridPanel.mjs'),
      {default: MenuList}          = await import('../src/menu/List.mjs'),
      {default: DateColumn}        = await import('../src/grid/DateColumn.mjs'),
      {userFormat, formatDate}     = await import('../src/Format.mjs'),
      {userNow}                    = await import('../src/DateUtil.mjs');

/**
 * @summary A RowSelectionModel's state over rows a..e: the prototype's methods on a plain object
 * @returns {Object}
 */
function selectionOf() {
    const ids   = ['a', 'b', 'c', 'd', 'e'],
          proto = RowSelectionModel.prototype,
          sm    = {
              anchorId: null, cursorId: null, singleSelect: false, selectedRows: [],
              view: {
                  store      : {getCount: () => ids.length, get: id => ids.includes(id) ? id : null, indexOf: id => ids.indexOf(id), getAt: i => ids[i]},
                  getRecordId: id => id,
                  scrollByRows() {},
                  fire() {}
              },
              hasAnnotations: () => false,
              isSelectedRow(id) {return this.selectedRows.includes(id)},
              setSelection(next) {this.selectedRows = [...next]},
              rangeIds      : proto.rangeIds,
              onNavKeyRow   : proto.onNavKeyRow,
              onRowClick    : proto.onRowClick,
              canNavigate   : () => true,
              onKeyDownDown : proto.onKeyDownDown,
              onKeyDownUp   : proto.onKeyDownUp
          };

    sm.getRecord = () => null;
    return sm
}

describe('GO.grid.RowSelectionModel shift + arrow keys (GOUI RowSelect)', () => {
    it('shift + Down grows the range from the clicked row, shift + Up shrinks it, then grows it the other way', () => {
        const sm = selectionOf();

        sm.onRowClick({record: 'b', data: {}});
        sm.onKeyDownDown({shiftKey: true});
        sm.onKeyDownDown({shiftKey: true});
        assert.deepEqual(sm.selectedRows, ['b', 'c', 'd']);
        sm.onKeyDownUp({shiftKey: true});
        assert.deepEqual(sm.selectedRows, ['b', 'c']);
        sm.onKeyDownUp({shiftKey: true});
        sm.onKeyDownUp({shiftKey: true});
        assert.deepEqual(sm.selectedRows, ['a', 'b']);
        assert.equal(sm.anchorId, 'b')
    });

    it('shift + arrow stops at the first and last row (no wrap), a plain arrow moves one row from the moved end', () => {
        const sm = selectionOf();

        sm.onRowClick({record: 'd', data: {}});
        sm.onKeyDownDown({shiftKey: true});
        sm.onKeyDownDown({shiftKey: true});
        assert.deepEqual(sm.selectedRows, ['d', 'e']);
        sm.onKeyDownUp({});
        assert.deepEqual(sm.selectedRows, ['d']);
        assert.equal(sm.anchorId, 'd')
    });

    it('shift + click then shift + arrow keeps the clicked anchor', () => {
        const sm = selectionOf();

        sm.onRowClick({record: 'a', data: {}});
        sm.onRowClick({record: 'c', data: {shiftKey: true}});
        sm.onKeyDownDown({shiftKey: true});
        assert.deepEqual(sm.selectedRows, ['a', 'b', 'c', 'd'])
    });

    it('a single select model moves one row on shift + arrow', () => {
        const sm = selectionOf();

        sm.singleSelect = true;
        sm.onRowClick({record: 'b', data: {}});
        sm.onKeyDownDown({shiftKey: true});
        assert.deepEqual(sm.selectedRows, ['c'])
    });
});

describe('GO.grid.CheckColumn selection menu (GOUI checkboxselectcolumn)', () => {
    const rows = [{id: '1'}, {id: '2'}, {id: '3'}];

    /**
     * @param {Object} [target] node the right click was on
     * @returns {{grid: Object, shown: Object[]}}
     */
    function rightClick(target = {cls: ['go-check-selection-cell'], id: 'cell-2'}) {
        const shown    = [],
              original = MenuList.showAt,
              grid     = {
                  appName : 'test', windowId: 1, selected: [rows[0], rows[2]],
                  store   : {get: id => rows.find(row => row.id === id)},
                  selectAllRecords() {this.selected = [...rows]},
                  clearSelection() {this.selected = []},
                  selectTraitRecords(records) {this.selected = [...records]}
              };

        MenuList.showAt = config => shown.push(config);

        try {
            CheckColumn.prototype.onSelectionMenu.call({parent: grid, isDestroyed: false},
                {type: 'contextmenu', path: [target, {cls: ['neo-grid-row'], data: {recordId: '2'}}]})
        } finally {
            MenuList.showAt = original
        }

        return {grid, shown}
    }

    it('a right click on a row box opens Select all / Select none / Deselect others at the cell', () => {
        const {grid, shown} = rightClick(),
              [all, none, others] = shown[0].items;

        assert.equal(shown.length, 1);
        assert.equal(shown[0].target, 'cell-2');
        assert.deepEqual(shown[0].items.map(item => item.text), ['Select all', 'Select none', 'Deselect others']);
        all.handler();
        assert.equal(grid.selected.length, 3);
        none.handler();
        assert.equal(grid.selected.length, 0);
        others.handler();
        assert.deepEqual(grid.selected, [rows[1]])
    });

    it('a right click elsewhere in the row opens no selection menu', () => {
        assert.equal(rightClick({cls: ['neo-grid-cell'], id: 'cell-x'}).shown.length, 0)
    });

    it('a selection column marks its cells, the grid row menu skips them', () => {
        const column = Neo.create(CheckColumn, {selection: true}),
              shown  = [],
              grid   = {store: {get: id => ({id})}, showRowMenu: record => shown.push(record)},
              row    = {cls: ['neo-grid-row'], data: {recordId: '1'}};

        assert.equal(column.cellCls, 'go-check-selection-cell');
        column.destroy();
        GridPanel.prototype.onRowMenuEvent.call(grid, {type: 'contextmenu', path: [{cls: ['go-check-selection-cell']}, row]});
        assert.equal(shown.length, 0);
        GridPanel.prototype.onRowMenuEvent.call(grid, {type: 'contextmenu', path: [{cls: ['neo-grid-cell'], id: 'c'}, row]});
        assert.equal(shown.length, 1)
    });
});

describe('GO.grid.DateColumn smartDate (GOUI datecolumn)', () => {
    const saved = {...userFormat};

    beforeEach(() => Object.assign(userFormat, {dateFormat: 'd-m-Y', timeFormat: 'G:i'}));
    after(() => Object.assign(userFormat, saved));

    it('shows "Today" without the time, the full value as title, and emptyText for an empty value', () => {
        const proto = DateColumn.prototype,
              today = formatDate(userNow(), 'Y-m-d');

        assert.equal(proto.cellRenderer({column: {smartDate: true}, value: today + ' 10:05'}),
            `<span title="${formatDate(userNow(), 'd-m-Y')} 10:05">Today</span>`);
        assert.equal(proto.cellRenderer({column: {smartDate: true, dateOnly: true}, value: today}),
            `<span title="${formatDate(userNow(), 'd-m-Y')}">Today</span>`);
        assert.equal(proto.cellRenderer({column: {smartDate: true, dateOnly: true}, value: '2001-02-03'}),
            '<span title="03-02-2001">03-02-2001</span>');
        assert.equal(proto.cellRenderer({column: {smartDate: true, emptyText: '-'}, value: null}), '-');
        assert.equal(proto.cellRenderer({column: {}, value: ''}), '')
    });

    it('is 128 wide like the GOUI datecolumn', () => {
        assert.equal(DateColumn.columnDefaults({smartDate: true, shortDate: false}).width, 128);
        assert.equal(DateColumn.columnDefaults({shortDate: false}).width, 190)
    })
});
