// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Grid}     = await import('../src/grid/GridPanel.mjs'),
      {default: MenuList} = await import('../src/menu/List.mjs'),
      {default: Column}   = await import('../src/grid/Column.mjs');
const proto = Grid.prototype;

describe('GO.grid.GridPanel list wiring', () => {
    it('rowMenuColumn() is pinned to the row end', () => {
        assert.equal(Grid.rowMenuColumn().locked, 'end')
    });

    it('the ⋮ has no id, its menu anchors to the row cell', () => {
        // a hidden pooled row may still hold the same record: a record-keyed id would repeat in the DOM
        const html = Grid.rowMenuColumn().renderer({record: {id: 7}, gridContainer: {id: 'g'}});

        assert.ok(html.includes('go-row-menu'));
        assert.doesNotMatch(html, /\sid=/);

        const shown = [],
              grid  = {store: {get: id => ({id})}, showRowMenu: (record, target) => shown.push([record.id, target])};

        proto.onRowMenuEvent.call(grid, {type: 'click', path: [
            {cls: ['go-icon', 'go-row-menu']},
            {id: 'neo-grid-body-8__row-0__rowMenu', cls: ['neo-grid-cell']},
            {id: 'neo-grid-body-8__row-0', cls: ['neo-grid-row'], data: {recordId: '7'}}
        ]});
        assert.deepEqual(shown, [['7', 'neo-grid-body-8__row-0__rowMenu']])
    });

    it('navigate fires on a plain row click only', () => {
        const fired = [],
              grid  = {fire: (name, data) => fired.push([name, data.record.id])},
              click = (data, record = {id: 1}) => proto.onNavigateRowClick.call(grid, {data, record});

        click({path: [{cls: ['neo-grid-cell']}]});
        click({path: [{cls: ['go-icon', 'go-row-menu']}]});
        click({path: [], ctrlKey: true});
        click({path: [], metaKey: true});
        click({path: [], shiftKey: true});
        click({path: []}, null);

        assert.deepEqual(fired, [['navigate', 1]])
    });

    it('keeps the last visible center column, a locked column may hide', async () => {
        const grid = {
            allColumns    : [
                {dataField: 'name', hideable: true, hidden: false},
                {dataField: 'mail', hideable: true, hidden: true},
                {dataField: 'pin', hideable: true, hidden: false, locked: 'end'}
            ],
            touchedColumns: new Set(),
            applied       : 0,
            applyColumns  : async () => grid.applied++,
            saveColumnState() {}
        };

        await proto.setColumnHidden.call(grid, 'name', true);
        assert.equal(grid.allColumns[0].hidden, false);

        await proto.setColumnHidden.call(grid, 'pin', true);
        assert.equal(grid.allColumns[2].hidden, true);

        await proto.setColumnHidden.call(grid, 'mail', false);
        await proto.setColumnHidden.call(grid, 'name', true);
        assert.equal(grid.allColumns[0].hidden, true);
        assert.equal(grid.applied, 3)
    })

    describe('column sizing', () => {
        const cols = () => [
            {dataField: 'id', text: 'ID', width: 160},
            {dataField: 'type', text: 'Type', width: 100},
            {dataField: 'rowMenu', text: '', width: 48},
            {dataField: 'pin', text: 'Pin', width: 80, locked: 'end'}
        ],
            byField = columns => Object.fromEntries(columns.map(c => [c.dataField, c]));

        it('without a flex column the last text column fills the row', () => {
            const c = byField(Grid.visibleColumns(cols()));

            assert.deepEqual([c.type.flex, c.type.minWidth], [1, 100]);
            assert.equal(c.id.flex, undefined);
            assert.equal(c.rowMenu.flex, undefined);
            assert.equal(c.pin.flex, undefined)
        });

        it('a configured flex column fills instead', () => {
            const columns = cols();

            columns[0].flex = 1;
            assert.equal(byField(Grid.visibleColumns(columns)).type.flex, undefined)
        });

        it('autoExpandColumn picks the column, forceFit flexes by width', () => {
            assert.deepEqual(byField(Grid.visibleColumns(cols(), {autoExpandColumn: 'id'})).id.minWidth, 160);
            assert.equal(byField(Grid.visibleColumns(cols(), {autoExpandColumn: 'id'})).type.flex, undefined);

            const fit = byField(Grid.visibleColumns(cols(), {forceFit: true}));
            assert.deepEqual([fit.id.flex, fit.type.flex, fit.rowMenu.flex], [160, 100, undefined])
        });

        it('a resized column keeps its width, false turns the fill off', () => {
            const columns = cols();

            columns[1].resized = true;
            const c = byField(Grid.visibleColumns(columns));
            assert.deepEqual([c.type.flex, c.id.flex], [undefined, 1]);
            assert.equal(byField(Grid.visibleColumns(cols(), {autoExpandColumn: false})).type.flex, undefined)
        });

        it('forceFit weighs a configured flex column by its width too', () => {
            const columns = cols();

            columns[0].flex = 1;
            const fit = byField(Grid.visibleColumns(columns, {forceFit: true}));
            assert.deepEqual([fit.id.flex, fit.type.flex], [160, 100])
        });

        it('configured widths are dp, a resized width is px', () => {
            const columns = cols();

            columns[0].minWidth = 100;
            columns[2].resized  = true;
            const c = byField(Grid.visibleColumns(columns, {dp: .5}));
            assert.deepEqual([c.id.width, c.id.minWidth, c.type.width, c.type.minWidth, c.rowMenu.width], [80, 50, 50, 50, 48]);
            assert.equal(byField(Grid.visibleColumns(cols(), {forceFit: true, dp: .5})).id.flex, 80)
        });

        it('a header width equal to the scaled config width is no drag, the dp number in px is one', () => {
            const grid = {dp: .864, allColumns: [{dataField: 'id', width: 100}], touchedColumns: new Set(), saved: 0,
                saveColumnStateSoon() {this.saved++}};

            proto.onColumnResize.call(grid, {dataField: 'id'}, 86);
            assert.deepEqual([grid.allColumns[0].resized, grid.saved], [undefined, 0]);
            proto.onColumnResize.call(grid, {dataField: 'id'}, 100);
            assert.deepEqual([grid.allColumns[0].resized, grid.allColumns[0].width, grid.saved], [true, 100, 1])
        });

        it('a check column keeps its config width px: equal is no drag, its dp number in px is one', () => {
            const grid = {dp: .864, allColumns: [{dataField: 'done', type: 'check', width: 120}], touchedColumns: new Set(), saved: 0,
                saveColumnStateSoon() {this.saved++}};

            proto.onColumnResize.call(grid, {dataField: 'done'}, 120);
            assert.deepEqual([grid.allColumns[0].resized, grid.saved], [undefined, 0]);
            proto.onColumnResize.call(grid, {dataField: 'done'}, 104);
            assert.deepEqual([grid.allColumns[0].resized, grid.allColumns[0].width, grid.saved], [true, 104, 1])
        });

        it('an all-locked grid keeps its last visible column', async () => {
            const grid = {
                allColumns    : [{dataField: 'a', hideable: true, hidden: false, locked: 'start'}],
                touchedColumns: new Set(),
                applyColumns  : async () => {},
                saveColumnState() {}
            };

            await proto.setColumnHidden.call(grid, 'a', true);
            assert.equal(grid.allColumns[0].hidden, false)
        });

        it('does not change the given columns', () => {
            const columns = cols();

            Grid.visibleColumns(columns);
            assert.equal(columns[1].flex, undefined)
        })
    });

    it('the header ⋮ clicked again closes its menu instead of opening a second one', () => {
        const shown = [],
              show  = MenuList.showAt;

        MenuList.showAt = config => {
            const menu = {config, hidden: false, isDestroyed: false};
            shown.push(menu);
            return menu
        };

        try {
            const grid = {appName: 'test', windowId: 1, headerMenu: null, columnMenuItems: () => [],
                showHeaderMenuList: proto.showHeaderMenuList};
            const toggle = target => proto.toggleColumnMenu.call(grid, target);

            toggle('trigger');
            toggle('trigger');
            assert.equal(shown.length, 1);
            assert.equal(shown[0].hidden, true);

            // closed by the press on the ⋮ (focus left the menu) just before this click
            toggle('trigger');
            shown[1].onClose();
            toggle('trigger');
            assert.equal(shown.length, 2);

            // a right click on the same header (no toggle) reopens; another header replaces it
            proto.showHeaderMenuList.call(grid, 'trigger', []);
            proto.showHeaderMenuList.call(grid, 'trigger', []);
            assert.equal(shown.length, 4);
            assert.equal(shown[2].hidden, true);

            // a replaced menu closing late does not swallow the next ⋮ click
            shown[2].onClose();
            proto.showHeaderMenuList.call(grid, 'other', []);
            shown[3].onClose();
            toggle('trigger');
            assert.equal(shown.length, 6)
        } finally {
            MenuList.showAt = show
        }
    })
});

describe('GO.grid.Column', () => {
    it('is the plain column type of the grid and escapes the value unless htmlValue', () => {
        assert.equal(Grid.columnTypes.column, Column);

        const column = Neo.create(Column, {dataField: 'name'}),
              render = value => column.renderer.call({htmlValue: true}, {column, value});

        assert.equal(render('<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;');
        assert.equal(render('R&D'), 'R&amp;D');
        assert.equal(render(5), '5');
        assert.equal(render(null), null);
        column.htmlValue = true;
        assert.equal(render('<b>x</b>'), '<b>x</b>');
        column.destroy()
    });
});

describe('GO.grid.GridPanel static columns and dialog', () => {
    it('a subclass keeps its static columns when the instance config has none', () => {
        class StaticColumns extends Grid {
            static config = {
                className: 'Test.grid.StaticColumns',
                columns  : [{dataField: 'name', text: 'Name'}]
            }
        }
        Neo.setupClass(StaticColumns);

        // neo's grid container needs a DOM: record what GridPanel hands it
        const parent = Object.getPrototypeOf(Grid.prototype),
              superConstruct = parent.construct,
              build  = config => {
                  const grid = Object.create(StaticColumns.prototype);
                  grid.removeThemeListener = null;
                  proto.construct.call(grid, config);
                  return grid
              };
        let passed;

        parent.construct = function(config) {passed = config};
        try {
            const own = build({});

            assert.deepEqual(own.allColumns.map(column => column.dataField), ['name']);
            assert.deepEqual(passed.columns.map(column => column.dataField), ['name']);
            assert.deepEqual(build({columns: [{dataField: 'id'}]}).allColumns.map(column => column.dataField), ['id']);
        } finally {
            parent.construct = superConstruct
        }
    });

    it('sizes construct() columns with a subclass default autoExpandColumn / forceFit', () => {
        class ClassDefaults extends Grid {
            static config = {
                className       : 'Test.grid.ClassDefaults',
                autoExpandColumn: 'a'
            }
        }
        Neo.setupClass(ClassDefaults);
        class FitDefault extends Grid {
            static config = {
                className: 'Test.grid.FitDefault',
                forceFit : true
            }
        }
        Neo.setupClass(FitDefault);

        const parent = Object.getPrototypeOf(Grid.prototype),
              superConstruct = parent.construct,
              columns = ['a', 'b', 'c'].map(dataField => ({dataField, text: dataField, width: 100})),
              sized  = (cls, config) => {
                  let passed;
                  parent.construct = function(c) {passed = c};
                  const grid = Object.create(cls.prototype);
                  grid.removeThemeListener = null;
                  proto.construct.call(grid, {columns, ...config});
                  grid.removeThemeListener();
                  return Object.fromEntries(passed.columns.map(column => [column.dataField, column]))
              };

        try {
            const byDefault = sized(ClassDefaults, {});
            assert.equal(byDefault.a.flex, 1);
            assert.equal(byDefault.c.flex, undefined);
            // the instance config still wins, also false (no filling column) and null (the last one fills)
            assert.equal(sized(ClassDefaults, {autoExpandColumn: 'b'}).b.flex, 1);
            assert.ok(Object.values(sized(ClassDefaults, {autoExpandColumn: false})).every(column => column.flex === undefined));
            assert.equal(sized(ClassDefaults, {autoExpandColumn: null}).c.flex, 1);
            assert.ok(sized(FitDefault, {}).a.flex > 0)
        } finally {
            parent.construct = superConstruct
        }
    });

    it('openDialog() notifies a failed dialog import instead of rejecting', async () => {
        const error = console.error,
              toast = Neo.toast,
              shown = [],
              grid  = {appName: 'test', entityActions: {dialog: async () => {throw new Error('offline')}}};

        console.error = () => {};
        Neo.toast     = config => shown.push(config.msg);
        try {
            assert.equal(await proto.openDialog.call(grid, {entityId: 1}), null);
        } finally {
            console.error = error;
            Neo.toast     = toast
        }
        assert.deepEqual(shown, ['offline']);
    });
});

describe('GO.grid.GridPanel setColumns()', () => {
    const stub = (extra = {}) => {
        const grid = {
            customColumnsLoaded: null,
            defaultColumns     : [{dataField: 'name', hideable: true, hidden: false, flex: 1}, {dataField: 'cf1', goCustomField: {}, hideable: true, hidden: false}],
            allColumns         : [
                {dataField: 'name', hideable: true, hidden: false, width: 300, resized: true},
                {dataField: 'old', hideable: true, hidden: true},
                {dataField: 'cf1', goCustomField: {}, hideable: true, hidden: true}
            ],
            applied     : 0,
            restored    : 0,
            applyColumns: async () => grid.applied++,
            restoreColumnState: async () => grid.restored++,
            hasSummaries      : () => false,
            replaceColumns    : columns => proto.replaceColumns.call(grid, columns),
            ...extra
        };

        return grid
    };

    it('replaces the configured columns, keeps the custom field columns and what the user changed', async () => {
        const grid = stub();

        await proto.setColumns.call(grid, [{dataField: 'name', text: 'Name', flex: 1}, {dataField: 'fuel', text: 'Fuel'}]);

        assert.deepEqual(grid.allColumns.map(c => c.dataField), ['name', 'fuel', 'cf1']);
        assert.deepEqual(grid.defaultColumns.map(c => c.dataField), ['name', 'fuel', 'cf1']);
        // the dragged width of a kept column, without flex; the hidden custom field column stays hidden
        assert.equal(grid.allColumns[0].width, 300);
        assert.equal('flex' in grid.allColumns[0], false);
        assert.equal(grid.allColumns[2].hidden, true);
        assert.equal(grid.allColumns[1].hidden, false);
        // the defaults keep the flex, with the minimum width next to custom field columns
        assert.equal(grid.defaultColumns[0].flex, 1);
        assert.equal(grid.defaultColumns[0].minWidth, Grid.FLEX_MIN_WIDTH);
        assert.equal(grid.applied, 1);
        assert.equal(grid.restored, 0)
    });

    it('shows a center column when the kept hidden flags would hide them all', async () => {
        const grid = stub();

        await proto.setColumns.call(grid, [{dataField: 'old'}]);
        assert.equal(grid.allColumns.find(c => c.dataField === 'old').hidden, false)
    });

    it('a state save waits for the whole replacement', async () => {
        let release;
        const grid = stub({stateId: 's', restoreColumnState: () => new Promise(resolve => release = resolve)});

        const done = proto.setColumns.call(grid, [{dataField: 'fuel'}]);

        await new Promise(resolve => setTimeout(resolve, 0));
        let saved = false;
        grid.stateRestoring.then(() => saved = true);
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(saved, false);
        release();
        await done;
        assert.equal(saved, true)
    });

    it('keeps a column order the user dragged, new columns at their configured place', async () => {
        const grid = stub({
            touchedColumns: new Set(['#order']),
            allColumns    : [
                {dataField: 'b', hideable: true, hidden: false},
                {dataField: 'a', hideable: true, hidden: false},
                {dataField: 'cf1', goCustomField: {}, hideable: true, hidden: false}
            ]
        });

        await proto.setColumns.call(grid, [{dataField: 'a'}, {dataField: 'new'}, {dataField: 'b'}]);
        assert.deepEqual(grid.allColumns.map(c => c.dataField), ['b', 'new', 'a', 'cf1']);
        // the defaults keep the configured order
        assert.deepEqual(grid.defaultColumns.map(c => c.dataField), ['a', 'new', 'b', 'cf1'])
    });

    it('takes the order of a drag that ended just before (its 100 ms sync still pending)', async () => {
        const grid = stub({
            touchedColumns  : new Set(),
            columnOrderTimer: setTimeout(() => assert.fail('the pending sync must be cancelled'), 100),
            // neo's headers after the drag: b before a
            columns         : {items: [{dataField: 'b'}, {dataField: 'a'}]},
            allColumns      : [
                {dataField: 'a', hideable: true, hidden: false},
                {dataField: 'b', hideable: true, hidden: false},
                {dataField: 'cf1', goCustomField: {}, hideable: true, hidden: false}
            ],
            syncColumnOrder: () => proto.syncColumnOrder.call(grid)
        });

        await proto.setColumns.call(grid, [{dataField: 'a'}, {dataField: 'b'}]);
        assert.deepEqual(grid.allColumns.map(c => c.dataField), ['b', 'a', 'cf1']);
        assert.equal(grid.columnOrderTimer, null)
    });

    it('takes the configured order when the user did not drag', async () => {
        const grid = stub({touchedColumns: new Set()});

        await proto.setColumns.call(grid, [{dataField: 'fuel'}, {dataField: 'name'}]);
        assert.deepEqual(grid.allColumns.map(c => c.dataField), ['fuel', 'name', 'cf1'])
    });

    it('applies the stored state with a stateId', async () => {
        const grid = stub({stateId: 'tanks-totals'});

        await proto.setColumns.call(grid, [{dataField: 'fuel'}]);
        assert.equal(grid.restored, 1)
    });
});

describe('GO.grid.GridPanel header groups', () => {
    it('flattenGroups() gives each column of a group the group, the group\'s locked wins', () => {
        const flat = Grid.flattenGroups([
            {dataField: 'date', text: 'Date'},
            {text: 'Fuel', columns: [{dataField: 'fuelRob', text: 'ROB', locked: 'start'}, {dataField: 'fuelUsed', text: 'Used'}]},
            {text: 'LO', id: 'lo', locked: 'end', columns: [{dataField: 'loRob', text: 'ROB'}]}
        ]);

        assert.deepEqual(flat.map(c => c.dataField), ['date', 'fuelRob', 'fuelUsed', 'loRob']);
        assert.equal(flat[0].headerGroup, undefined);
        assert.equal(flat[1].headerGroup, flat[2].headerGroup);
        assert.equal(flat[1].headerGroup.text, 'Fuel');
        assert.equal('locked' in flat[1], false);
        assert.equal(flat[3].headerGroup.text, 'LO');
        assert.ok(flat[3].headerGroup.id.includes('lo-'));
        assert.equal(flat[3].locked, 'end')
    });

    it('nested groups take the outer one, ids are unique per grid', () => {
        const config = [{text: 'Fuel', id: 'fuel', columns: [{text: 'Inner', columns: [{dataField: 'a'}]}, {dataField: 'b'}]}],
              one    = Grid.flattenGroups(config),
              two    = Grid.flattenGroups(config);

        assert.deepEqual(one.map(c => c.dataField), ['a', 'b']);
        assert.equal(one[0].headerGroup, one[1].headerGroup);
        assert.equal(one[0].headerGroup.text, 'Fuel');
        assert.notEqual(one[0].headerGroup.id, two[0].headerGroup.id)
    });

    it('the column menu names a grouped column with its group', () => {
        const grid = {allColumns: [
            {dataField: 'fuelRob', text: 'ROB', hideable: true, headerGroup: {id: 'g', text: 'Fuel'}},
            {dataField: 'date', text: 'Date', hideable: true}
        ]};

        assert.deepEqual(proto.columnMenuItems.call(grid).map(item => item.text), ['Fuel ROB', 'Date'])
    });
});

describe('GO.grid.GridPanel empty state of a fitted grid', () => {
    const fake = (extra = {}) => {
        const grid = {
            emptyText : 'No subfolders', emptyIcon: 'article', emptyRow: false, fittedRows: 1, autoHeight: false,
            store     : {isLoaded: true, count: 0},
            vdom      : {}, cls: ['go-grid'], updates: 0,
            toggleCls : (cls, on) => grid.cls = on ? [...grid.cls, cls] : grid.cls.filter(c => c !== cls),
            update    : () => grid.updates++,
            ...extra
        };

        grid.updateEmptyState = proto.updateEmptyState;
        return grid
    };

    it('stays hidden in a fitted grid, emptyRow shows the text (no icon) in its empty row', () => {
        const hidden = fake();
        hidden.updateEmptyState();
        assert.equal(hidden.vdom['data-empty-text'], undefined);
        assert.equal(hidden.cls.includes('go-grid-empty'), false);

        const row = fake({emptyRow: true});
        row.updateEmptyState();
        assert.equal(row.vdom['data-empty-text'], 'No subfolders');
        assert.equal(row.vdom['data-empty-icon'], null);
        assert.deepEqual(row.cls, ['go-grid', 'go-grid-empty-row', 'go-grid-empty']);

        // a row added: gone again
        row.store.count = 1;
        row.updateEmptyState();
        assert.deepEqual(row.cls, ['go-grid'])
    });

    it('an autoHeight grid acts as a fitted one: the text only with emptyRow, in a row its height keeps', () => {
        const hidden = fake({fittedRows: null, autoHeight: true});
        hidden.updateEmptyState();
        assert.equal(hidden.vdom['data-empty-text'], undefined);

        const row = fake({fittedRows: null, autoHeight: true, emptyRow: true, hideHeaders: false, rowHeight: 35, view: {rowGeometry: {totalHeight: 0}}});
        row.updateEmptyState();
        assert.equal(row.vdom['data-empty-text'], 'No subfolders');
        assert.ok(row.cls.includes('go-grid-empty-row'));

        proto.fitHeight.call(row);
        assert.equal(row.height, Grid.chromeHeight(false) + 35 + 1, 'one row for the text');

        row.store.count = 2;
        row.view.rowGeometry.totalHeight = 70.4;
        proto.fitHeight.call(row);
        assert.equal(row.height, Math.ceil(Grid.chromeHeight(false) + 70.4 + 1), 'the rows, no extra one, in whole px (neo writes no unit for a fraction)')
    });

    it('a grid that is not fitted keeps its icon and no row class', () => {
        const grid = fake({fittedRows: null, emptyRow: true});
        grid.updateEmptyState();
        assert.equal(grid.vdom['data-empty-icon'], 'article');
        assert.deepEqual(grid.cls, ['go-grid', 'go-grid-empty'])
    });
});
