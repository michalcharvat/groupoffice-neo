// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapStore}   = await import('../src/data/JmapStore.mjs'),
      {default: CellEditing} = await import('../src/grid/CellEditing.mjs'),
      {default: CheckColumn} = await import('../src/grid/CheckColumn.mjs'),
      {default: GridField}   = await import('../src/form/GridField.mjs'),
      {default: GridPanel}   = await import('../src/grid/GridPanel.mjs'),
      {default: client}      = await import('../src/jmap/Client.mjs');

const MODEL = {keyProperty: 'id', fields: [{name: 'id', type: 'String'}, {name: 'name'}, {name: 'done'}]};

/**
 * @param {Object} [config]
 * @returns {GO.data.JmapStore} with records 1 and 2
 */
function createStore(config = {}) {
    const store = Neo.create(JmapStore, {entity: 'Thing', model: MODEL, trackChanges: true, ...config});

    store.data = [{id: '1', name: 'a', done: false}, {id: '2', name: 'b', done: true}];
    return store
}

describe('GO.data.JmapStore save()', () => {
    it('writes the changed fields of the changed records with Entity/set', async () => {
        const set   = client.set,
              calls = [],
              store = createStore();

        client.set = async (entity, args) => (calls.push([entity, args]), {updated: {}});

        try {
            store.get('1').set({name: 'A'});
            store.get('1').set({done: true});
            assert.ok(store.hasChanges());
            await store.save();
            assert.equal(store.hasChanges(), false);
            assert.equal(await store.save(), null);
        } finally {
            client.set = set;
            store.destroy()
        }

        assert.deepEqual(calls, [['Thing', {update: {1: {name: 'A', done: true}}}]])
    });

    it('resolves (or rejects) with the request when the store is destroyed while the save runs', async () => {
        const set = client.set;

        // the request answers after its grid closed and destroyed the store it made
        const saveAndClose = async answer => {
            let done;
            client.set = () => new Promise(resolve => done = resolve).then(answer);

            const store = createStore();
            store.get('1').set({name: 'A'});

            const saving = store.save();
            await new Promise(resolve => setTimeout(resolve, 0));
            store.destroy();
            done();
            return saving
        };

        try {
            assert.deepEqual(await saveAndClose(() => ({updated: {1: null}})), {updated: {1: null}});
            await assert.rejects(saveAndClose(() => {throw Object.assign(new Error('refused'), {response: {updated: {}}})}), /refused/)
        } finally {
            client.set = set
        }
    });

    it('tracks nothing without trackChanges', () => {
        const store = createStore({trackChanges: false});

        store.get('2').set({name: 'display only'});
        assert.equal(store.hasChanges(), false);
        store.destroy()
    });

    it('keeps the changes when the save fails, a local sort keeps them, load() drops them', async () => {
        const {set, queryGet} = client,
              store = createStore();

        client.set      = async () => {throw new Error('nope')};
        client.queryGet = async () => ({list: [{id: '1', name: 'a', done: false}], total: 1});

        try {
            store.get('2').set({name: 'B'});
            await assert.rejects(store.save(), /nope/);
            assert.deepEqual([...store.changes.get('2')], ['name']);
            store.fire('load', {items: store.items, isSort: true});
            assert.equal(store.hasChanges(), true);
            await store.load();
            assert.equal(store.hasChanges(), false)
        } finally {
            Object.assign(client, {set, queryGet});
            store.destroy()
        }
    });

    it('a push load keeps an unsaved edit and runs again after the save', async () => {
        const {set, queryGet} = client,
              store = createStore();
        let loads = 0;

        client.set      = async () => ({updated: {2: null}});
        client.queryGet = async () => (loads++, {list: [{id: '2', name: 'server', done: true}], total: 1});

        try {
            store.isLoaded = true;
            store.get('2').set({name: 'B'});
            assert.equal(await store.load({push: true}), null);
            assert.equal(loads, 0);
            assert.equal(store.get('2').name, 'B');
            await store.save();
            await new Promise(resolve => setTimeout(resolve, 10));
            assert.equal(loads, 1)
        } finally {
            Object.assign(client, {set, queryGet});
            store.destroy()
        }
    });

    it('a partly failed save keeps only the changes of the records the server did not update', async () => {
        const set   = client.set,
              store = createStore();

        client.set = async () => {throw Object.assign(new Error('nope'), {response: {updated: {1: null}, notUpdated: {2: {}}}})};

        try {
            store.get('1').set({name: 'A'});
            store.get('2').set({name: 'B'});
            await assert.rejects(store.save(), /nope/);
            assert.deepEqual([...store.changes.keys()], ['2'])
        } finally {
            client.set = set;
            store.destroy()
        }
    });
});

describe('GO.data.JmapStore save() order and reloads', () => {
    it('a second save waits for the first, so the last edit is written last', async () => {
        const set   = client.set,
              calls = [],
              store = createStore();
        let release;

        client.set = (entity, args) => {
            calls.push(args.update);
            return calls.length === 1 ? new Promise(resolve => release = () => resolve({})) : Promise.resolve({})
        };

        try {
            store.get('1').set({name: 'first'});
            const first = store.save();
            await new Promise(resolve => setTimeout(resolve, 10));
            store.get('1').set({name: 'second'});
            const second = store.save();
            await new Promise(resolve => setTimeout(resolve, 10));
            assert.equal(calls.length, 1);
            release();
            await Promise.all([first, second])
        } finally {
            client.set = set;
            store.destroy()
        }

        assert.deepEqual(calls, [{1: {name: 'first'}}, {1: {name: 'second'}}])
    });

    it('a push reload drops its answer when a record was edited while it ran', async () => {
        const queryGet = client.queryGet,
              store    = createStore();

        client.queryGet = async () => {
            store.get('1').set({name: 'edited meanwhile'});
            return {list: [{id: '1', name: 'server', done: false}], total: 1}
        };

        try {
            assert.equal(await store.load({push: true}), null);
            assert.equal(store.get('1').name, 'edited meanwhile');
            assert.ok(store.hasChanges())
        } finally {
            client.queryGet = queryGet;
            store.destroy()
        }
    });
});

describe('GO.data.JmapStore tracked changes, edge cases', () => {
    it('saves a record of an untyped numeric id', async () => {
        const set   = client.set,
              calls = [],
              store = Neo.create(JmapStore, {entity: 'Thing', trackChanges: true, model: {keyProperty: 'id', fields: [{name: 'id'}, {name: 'name'}]}});

        store.data = [{id: 1, name: 'a'}];
        client.set = async (entity, args) => (calls.push(args.update), {});

        try {
            store.get(1).set({name: 'A'});
            await store.save()
        } finally {
            client.set = set;
            store.destroy()
        }

        assert.deepEqual(calls, [{1: {name: 'A'}}])
    });

    it('load() puts the server values back over an unsaved edit, also when they equal the last data', async () => {
        const queryGet = client.queryGet,
              store    = createStore();

        client.queryGet = async () => ({list: [{id: '1', name: 'a', done: false}, {id: '2', name: 'b', done: true}], total: 2});

        try {
            store.get('1').set({name: 'A'});
            await store.load();
            assert.equal(store.get('1').name, 'a');
            assert.equal(store.hasChanges(), false)
        } finally {
            client.queryGet = queryGet;
            store.destroy()
        }
    });

    it('a push reload waits for a running save, then reloads', async () => {
        const {set, queryGet} = client,
              store = createStore();
        let release, loads = 0;

        client.set      = () => new Promise(resolve => release = () => resolve({}));
        client.queryGet = async () => (loads++, {list: [{id: '1', name: 'saved', done: false}], total: 1});

        try {
            store.isLoaded = true;
            store.get('1').set({name: 'saved'});
            const saving = store.save();
            await new Promise(resolve => setTimeout(resolve, 5));
            store.pushReload();
            assert.equal(loads, 0);
            release();
            await saving;
            await new Promise(resolve => setTimeout(resolve, 5));
            assert.equal(loads, 1)
        } finally {
            Object.assign(client, {set, queryGet});
            store.destroy()
        }
    });
});

describe('GO.grid.CheckColumn', () => {
    /**
     * @param {Object} [config]
     * @returns {{column: GO.grid.CheckColumn, fired: Object[], record: Object}}
     */
    function checkColumn(config = {}) {
        const fired  = [],
              data   = {done: false, disabled: false, ...config.record},
              record = {get: name => data[name], set: values => Object.assign(data, values), get disabled() {return data.disabled}},
              column = Neo.create(CheckColumn, {
                  dataField: 'done',
                  readOnly : !!config.readOnly,
                  parent   : {
                      mayEditCell: config.mayEditCell || null,
                      on         : () => 'listener-1',
                      fire       : (name, event) => fired.push([name, event.value, event.oldValue])
                  }
              });

        return {column, fired, record, data}
    }

    it('a click toggles the value and fires afterEdit', () => {
        const {column, fired, data, record} = checkColumn();

        column.onCellClick({dataField: 'done', record});
        column.onCellClick({dataField: 'other', record});
        assert.equal(data.done, true);
        assert.deepEqual(fired, [['afterEdit', true, false]])
    });

    it('keeps the value of a disabled row, a refused cell and a read-only column', () => {
        for (const config of [{record: {disabled: true}}, {mayEditCell: () => false}, {readOnly: true}]) {
            const {column, fired, data, record} = checkColumn(config);

            assert.equal(column.toggle(record), false);
            assert.equal(data.done, false);
            assert.deepEqual(fired, [])
        }
    });

    it('renders a check box button (Tab, Space), aria-disabled, dimmed and out of the Tab order when it cannot be toggled', () => {
        const {column, record} = checkColumn({record: {disabled: true}}),
              row = {getCellId: dataField => 'row1__' + dataField},
              [off] = column.cellRenderer({column, record, row, value: true}),
              [on]  = column.cellRenderer({column, record: {}, row, value: false});

        assert.deepEqual({tag: off.tag, id: off.id, checked: off['aria-checked'], disabled: off['aria-disabled'], tabIndex: off.tabIndex, text: off.text},
            {tag: 'button', id: 'row1__done__box', checked: 'true', disabled: 'true', tabIndex: -1, text: 'check_box'});
        assert.ok(off.cls.includes('go-disabled'));
        assert.deepEqual({cls: on.cls, disabled: on['aria-disabled'], tabIndex: on.tabIndex, text: on.text},
            {cls: ['go-icon', 'go-check-column', 'go-print-show'], disabled: undefined, tabIndex: undefined, text: 'check_box_outline_blank'})
    });

    /**
     * @param {Object} [config] column config
     * @returns {{column: GO.grid.CheckColumn, grid: Object, rows: Object[]}} rows 1 (unchecked), 2 (checked), 3 (disabled)
     */
    function headerColumn(config = {}) {
        const rows = [{done: false}, {done: true}, {done: false, disabled: true}].map(data => ({
                  data, get: name => data[name], set: values => Object.assign(data, values), get disabled() {return data.disabled}
              })),
              grid = {
                  fired: [], selected: [], button: {text: null},
                  store      : {items: rows, get count() {return rows.length}, getAt: i => rows[i]},
                  on         : () => 'listener-1',
                  fire(name, event) {this.fired.push([name, event.value])},
                  getButton  : dataField => dataField === column.dataField ? grid.button : null,
                  allRecordsSelected() {return this.selected.length === rows.length},
                  selectAllRecords() {this.selected = [...rows]},
                  clearSelection() {this.selected = []}
              },
              column = Neo.create(CheckColumn, {dataField: 'done', headerCheck: true, parent: grid, ...config});

        return {column, grid, rows}
    }

    it('headerCheck: the header box checks every row that may be toggled, then clears them, with an afterEdit each', () => {
        const {column, grid, rows} = headerColumn();

        column.syncHeader();
        assert.equal(grid.button.text[0].text, 'check_box_outline_blank');
        column.toggleAll();
        assert.deepEqual(rows.map(row => row.data.done), [true, true, false]);
        assert.deepEqual(grid.fired, [['afterEdit', true]]);
        assert.equal(grid.button.text[0].text, 'check_box');
        assert.equal(grid.button.text[0]['aria-checked'], 'true');
        column.toggleAll();
        assert.deepEqual(rows.map(row => row.data.done), [false, false, false]);
        assert.equal(grid.button.text[0].text, 'check_box_outline_blank')
    });

    it('selection: the header box selects every row or none, cells draw the row selection, a cell click edits nothing', () => {
        const {column, grid, rows} = headerColumn({selection: true, dataField: null});

        assert.equal(column.dataField, 'goCheckSelection');
        assert.equal(column.clickListener, null);
        assert.match(column.cellRenderer({column, record: rows[0], value: undefined}), /go-check-selection/);
        column.toggleAll();
        assert.equal(grid.selected.length, 3);
        assert.equal(grid.button.text[0].text, 'check_box');
        column.toggleAll();
        assert.equal(grid.selected.length, 0);
        assert.deepEqual(grid.fired, [])
    });

    it('CheckboxSelectionModel: a plain click toggles like ctrl + click, shift + click keeps its range', async () => {
        const {default: CheckboxSelectionModel} = await import('../src/grid/CheckboxSelectionModel.mjs'),
              {default: RowSelectionModel}      = await import('../src/grid/RowSelectionModel.mjs'),
              seen = [],
              original = RowSelectionModel.prototype.onRowClick;

        RowSelectionModel.prototype.onRowClick = event => seen.push(event.data);

        try {
            CheckboxSelectionModel.prototype.onRowClick.call({}, {data: {}});
            CheckboxSelectionModel.prototype.onRowClick.call({}, {data: {shiftKey: true}})
        } finally {
            RowSelectionModel.prototype.onRowClick = original
        }

        assert.deepEqual(seen, [{ctrlKey: true}, {shiftKey: true}])
    });

    it('selectTraitRecords() selects one row by the store\'s keyProperty (CheckboxSelectionModel select all of one row)', async () => {
        const rows     = [{code: 'x'}],
              selected = [],
              grid     = {
                  store  : {get: key => rows.find(row => row.code === key), getKey: row => row.code, items: rows},
                  view   : {
                      getRecordId   : row => row.code,
                      bodies        : [],
                      selectionModel: {
                          selectedRows : selected,
                          isSelectedRow: id => selected.includes(id),
                          selectRow    : id => selected.push(id),
                          deselectRow  : id => selected.splice(selected.indexOf(id), 1)
                      }
                  },
                  getTraitSelectionModel() {
                      return this.view.selectionModel
                  },
                  // the first wait selects, the next ends the repaint watch
                  timeout: async () => grid.waits = (grid.waits || 0) + 1 > 1 ? (grid.isDestroyed = true) : 1
              };

        await GridPanel.prototype.selectTraitRecords.call(grid, rows);
        assert.deepEqual(selected, ['x'])
    });

    it('is the check column type of GO.grid.GridPanel, next to the date / number / valuta types', () => {
        assert.equal(GridPanel.columnTypes.check, CheckColumn);
        ['datecolumn', 'numbercolumn', 'valutacolumn'].forEach(type => assert.ok(GridPanel.columnTypes[type], type))
    });

    it('visibleColumns() keeps the check column width and applies the defaults of a typed column', () => {
        const [check, number, byModule] = GridPanel.visibleColumns([
            {type: 'check', dataField: 'done', text: 'Done', width: 60},
            {type: 'numbercolumn', dataField: 'qty', text: 'Qty', width: 100, editable: true},
            {module: CheckColumn, dataField: 'ok', text: 'OK', width: 60}
        ], {forceFit: true});

        assert.equal(check.flex, undefined);
        assert.equal(byModule.flex, undefined);
        assert.equal(number.cellAlign, 'right');
        assert.equal(number.editable, true)
    });

    it('visibleColumns() keeps a check column px in a density, so a narrow last one keeps its header box clear of the ⋮', () => {
        const [name, done, selection] = GridPanel.visibleColumns([
            {dataField: 'name', text: 'Name', width: 100},
            {type: 'check', dataField: 'done', headerCheck: true, width: 48, minWidth: 48},
            {type: 'check', selection: true, headerCheck: true}
        ], {dp: .863, autoExpandColumn: false});

        assert.equal(name.width, 86);
        assert.equal(done.width, 48);
        assert.equal(done.minWidth, 48);
        assert.equal(selection.width, 60)
    });
});

describe('GO.grid.CellEditing', () => {
    const proto = CellEditing.prototype;

    it('mayEditCell refuses a cell before neo starts an edit', () => {
        const plugin = {owner: {mayEditCell: (record, field) => field !== 'locked'}, disabled: true};

        // disabled: neo's startEdit returns false too, but only after mayEditCell let the cell pass
        assert.equal(proto.startEdit.call(plugin, {id: 1}, 'locked'), false)
    });

    it('fires afterEdit with the editor value after a changed commit, not after an unchanged one', () => {
        const fired = [];

        for (const [isDirty, submit] of [[true, '5'], [false, '1']]) {
            const data   = {unitId: '1'},
                  record = {get: name => data[name], set: values => Object.assign(data, values)},
                  plugin = {
                      session      : {dataField: 'unitId', editor: {validate: () => true, isDirty, getSubmitValue: () => submit, value: {id: submit, name: 'kg'}}},
                      owner        : {fire: (name, event) => fired.push([name, event.oldValue, event.value, event.editorValue.name])},
                      getRecord    : () => record,
                      // neo 14.2: the write of a commit, null when it took the value
                      writeEdit    : ({dataField, record, value}) => (record.set({[dataField]: value}), null),
                      setSession(session) {this.session = session},
                      repaint      : () => {},
                      destroyEditor: () => {}
                  };

            assert.equal(proto.completeEdit.call(plugin), true)
        }

        assert.deepEqual(fired, [['afterEdit', '1', '5', 'kg']])
    });
});

describe('GO.form.GridField', () => {
    const proto = GridField.prototype;

    it('its value is the rows with the field names, without the row key', () => {
        const items = [{goRowKey: '1', name: 'a', qty: 2}, {goRowKey: '2', name: 'b'}],
              field = Object.assign(Object.create(proto), {
                  fields : null,
                  columns: [{dataField: 'name'}, {dataField: 'qty'}],
                  getGrid: () => ({store: {items: items.map(item => ({get: name => item[name]}))}})
              });

        assert.deepEqual(field.getSubmitValue(), [{name: 'a', qty: 2}, {name: 'b', qty: null}]);
        assert.deepEqual(proto.toRecords.call(Object.assign(field, {rowKey: 0}), [{name: 'x'}]), [{name: 'x', goRowKey: '1'}])
    });

    it('reset([]) empties the rows also after a row was added to an empty value', () => {
        const store = Neo.create(JmapStore, {entity: 'Row', model: {keyProperty: 'goRowKey', fields: [{name: 'goRowKey', type: 'String'}, {name: 'name'}]}}),
              field = Object.assign(Object.create(proto), {
                  fields : ['name'],
                  columns: [],
                  rowKey : 0,
                  getGrid: () => ({store, fitToRows: () => {}, getPlugin: () => null})
              });

        store.data = [];
        store.add({goRowKey: 'x', name: 'added'});
        field.reset([]);
        assert.equal(store.count, 0);
        assert.deepEqual(field.originalValue, []);
        store.destroy()
    });

    /**
     * @param {Object} [config]
     * @returns {Object} field over a real store, no grid component
     */
    function dialogField(config = {}) {
        const store = Neo.create(JmapStore, {entity: 'Row', keyProperty: 'goRowKey',
                  model: {keyProperty: 'goRowKey', fields: [{name: 'goRowKey', type: 'String'}, {name: 'name'}]}}),
              // appName / windowId are neo configs: own values, not their setters
              field = Object.assign(Object.create(proto, {appName: {value: 'test'}, windowId: {value: 1}, mayAdd: {value: true}}), {
                  fields : ['name'],
                  columns: [],
                  newRow : {},
                  rowKey : 0,
                  valueGeneration: 0,
                  getGrid: () => ({store, fitToRows: () => {}, getPlugin: () => null, columns: {items: []}}),
                  onRowsChange() {this.changes = (this.changes || 0) + 1},
                  ...config
              });

        store.data = [];
        return {field, store}
    }

    it('the first Apply of a new row adds it, the next ones update it', () => {
        let submit, seen;
        const {field, store} = dialogField({rowDialog: config => (seen = config, submit = config.onSubmit, null)});

        field.reset([{name: 'a'}]);
        field.openRowDialog(null);
        assert.equal(seen.isNew, true);
        submit({name: 'b', other: 'dropped'});
        submit({name: 'c'});
        assert.deepEqual(field.getSubmitValue(), [{name: 'a'}, {name: 'c'}]);

        field.openRowDialog(store.getAt(0));
        assert.deepEqual(seen.row, {name: 'a'});
        assert.equal(seen.isNew, false);
        seen.onSubmit({name: 'A'});
        assert.deepEqual(field.getSubmitValue(), [{name: 'A'}, {name: 'c'}]);

        // a dialog opened before the rows were replaced writes nothing
        field.reset([{name: 'z'}]);
        seen.onSubmit({name: 'stale'});
        assert.deepEqual(field.getSubmitValue(), [{name: 'z'}]);
        store.destroy()
    });

    it('a Promise of the dialog function adds its values, null adds nothing', async () => {
        const {field, store} = dialogField({rowDialog: ({isNew}) => Promise.resolve(isNew ? {name: 'x'} : null)});

        field.reset([]);
        await field.openRowDialog(null);
        await field.openRowDialog(store.getAt(0));
        assert.deepEqual(field.getSubmitValue(), [{name: 'x'}]);
        store.destroy()
    });

    it('moveRow() puts a row before or after another and reports the change', () => {
        const {field, store} = dialogField();

        field.reset([{name: 'a'}, {name: 'b'}, {name: 'c'}]);
        const key = i => store.getAt(i).goRowKey;

        field.moveRow(key(0), key(2), 'after');
        assert.deepEqual(field.getSubmitValue().map(r => r.name), ['b', 'c', 'a']);
        field.moveRow(key(2), key(0), 'before');
        assert.deepEqual(field.getSubmitValue().map(r => r.name), ['a', 'b', 'c']);
        field.moveRow(key(0), 'missing', 'before');
        assert.equal(field.changes, 2);
        store.destroy()
    });
});

describe('GO.grid.GridPanel with a check column', () => {
    it('the check column keeps its width, the text column before it fills the row', () => {
        const [name, done] = GridPanel.visibleColumns([
            {dataField: 'name', text: 'Name', width: 100},
            {type: 'check', dataField: 'done', text: 'Done', width: 60}
        ]);

        assert.equal(name.flex, 1);
        assert.equal(done.flex, undefined)
    });
});

describe('GO.data.JmapStore reload after a save', () => {
    it('load() shows the server value over a saved edit, firing one load event', async () => {
        const {set, queryGet} = client,
              store = createStore();
        let loads = 0;

        client.set      = async () => ({});
        client.queryGet = async () => ({list: [{id: '1', name: 'a', done: false}, {id: '2', name: 'b', done: true}], total: 2});

        try {
            // neo fires the load of the constructed store a tick later
            await new Promise(resolve => setTimeout(resolve, 5));
            store.on('load', () => loads++);
            store.get('1').set({name: 'A'});
            await store.save();
            await store.load();
            assert.equal(store.get('1').name, 'a');
            assert.equal(loads, 1)
        } finally {
            Object.assign(client, {set, queryGet});
            store.destroy()
        }
    });

    it('a failed save does not bring back changes a load dropped meanwhile', async () => {
        const {set, queryGet} = client,
              store = createStore();
        let fail;

        client.set      = () => new Promise((resolve, reject) => fail = () => reject(new Error('nope')));
        client.queryGet = async () => ({list: [{id: '1', name: 'a', done: false}], total: 1});

        try {
            store.get('1').set({name: 'A'});
            const saving = store.save();
            await new Promise(resolve => setTimeout(resolve, 5));
            await store.load();
            fail();
            await assert.rejects(saving, /nope/);
            assert.equal(store.hasChanges(), false)
        } finally {
            Object.assign(client, {set, queryGet});
            store.destroy()
        }
    });
});

describe('GO.form.GridField add and remove policies, toolbar and row menu hooks', () => {
    let getComponent, domEvents;
    const columns = [{dataField: 'name', text: 'Name', editable: true}];

    beforeEach(() => {
        getComponent     = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        Neo.main ??= {};
        domEvents = Neo.main.DomEvents;
        Neo.main.DomEvents ??= {registerPreventDefaultTargets: async () => {}}
    });

    afterEach(() => {
        Neo.getComponent   = getComponent;
        Neo.main.DomEvents = domEvents
    });

    const removeColumn = field => field.getGrid().columns.items.find(column => column.dataField === 'goRowKey');

    it('keeps Add and the bin column by default', () => {
        const field = Neo.create(GridField, {appName: 'test', columns});

        assert.equal(field.getReference('addButton').hidden, false);
        assert.ok(removeColumn(field));
        field.destroy()
    });

    it('mayAdd hides or disables Add, follows a later change, and the handler checks it', () => {
        const field = Neo.create(GridField, {appName: 'test', columns, mayAdd: false, addText: 'Add account'}),
              add   = field.getReference('addButton');

        assert.equal(add.hidden, true);
        assert.equal(add.text, 'Add account');
        add.handler();
        assert.equal(field.getSubmitValue().length, 0, 'no row added while mayAdd is false');
        field.mayAdd = true;
        assert.equal(add.hidden, false);
        field.destroy();

        const disabled = Neo.create(GridField, {appName: 'test', columns, mayAdd: false, addDenied: 'disable'});

        assert.equal(disabled.getReference('addButton').disabled, true);
        assert.equal(disabled.getReference('addButton').hidden, false);
        disabled.mayAdd = true;
        assert.equal(disabled.getReference('addButton').disabled, false);
        disabled.destroy()
    });

    it('mayRemove false drops the bin column; a function decides per row, also on a bin click', () => {
        const fixed = Neo.create(GridField, {appName: 'test', columns, mayRemove: false});

        assert.equal(removeColumn(fixed), undefined);
        fixed.destroy();

        const field = Neo.create(GridField, {appName: 'test', columns, mayRemove: row => row.name !== 'keep'});

        field.reset([{name: 'keep'}, {name: 'drop'}]);
        const [keep, drop] = field.getGrid().store.items;

        assert.equal(field.mayRemoveRow(keep), false);
        assert.equal(field.mayRemoveRow(drop), true);
        assert.equal(removeColumn(field).renderer({record: keep}), '', 'no bin on a row that stays');
        assert.match(removeColumn(field).renderer({record: drop}), /go-gridfield-remove/);
        field.getGrid().fire('cellClick', {data: {}, dataField: 'goRowKey', record: keep});
        field.getGrid().fire('cellClick', {data: {}, dataField: 'goRowKey', record: drop});
        assert.deepEqual(field.getSubmitValue(), [{name: 'keep'}]);
        field.destroy()
    });

    it('rowDialog: toolbarItems builds the bar, rowMenuItems the row ⋮, Delete follows mayRemove', async () => {
        const field = Neo.create(GridField, {
            appName     : 'test',
            columns,
            rowDialog   : () => null,
            mayRemove   : row => row.name !== 'keep',
            toolbarItems: ({add}) => [{ntype: 'component', reference: 'extra', text: 'x'}, '->', add],
            rowMenuItems: ({edit, delete: del}) => [edit, {text: 'Change password'}, del]
        });

        assert.ok(field.getReference('toolbar').getReference('extra'));
        assert.ok(field.getReference('addButton'));

        field.reset([{name: 'keep'}]);
        const [keep] = field.getGrid().store.items,
              items  = field.rowMenuItemsOf(keep);

        assert.deepEqual(items.map(item => item.text), ['Edit', 'Change password', 'Delete']);
        assert.equal(items[2].disabled, true);
        assert.equal(await field.deleteRow(keep), false, 'no confirmation for a row that may not be removed');
        assert.equal(field.getSubmitValue().length, 1);
        field.destroy()
    });

    it('an Add dialog opened before mayAdd turned false adds nothing; an edit still saves', () => {
        let submit;
        const field = Neo.create(GridField, {appName: 'test', columns, rowDialog: config => (submit = config.onSubmit, null)});

        field.reset([{name: 'a'}]);
        field.getReference('addButton').handler();
        const addSubmit = submit;

        field.openRowDialog(field.getGrid().store.items[0]);
        field.mayAdd = false;
        addSubmit({name: 'new'});
        submit({name: 'edited'});
        assert.deepEqual(field.getSubmitValue(), [{name: 'edited'}]);
        field.destroy()
    });

    it('rowDialog without hooks: Add in the bar, the row ⋮ is Edit, separator, Delete', () => {
        const field = Neo.create(GridField, {appName: 'test', columns, rowDialog: () => null});

        field.reset([{name: 'a'}]);
        assert.deepEqual(field.rowMenuItemsOf(field.getGrid().store.items[0]).map(item => item.text || 'sep'), ['Edit', 'sep', 'Delete']);
        assert.equal(field.getReference('toolbar').items.at(-1).reference, 'addButton');
        assert.equal(field.getReference('search'), null, 'no search without searchFields');
        field.destroy()
    });

    describe('searchFields', () => {
        const names = field => field.getGrid().store.items.map(record => record.name),
              create = config => Neo.create(GridField, {appName: 'test', columns, rowDialog: () => null, searchFields: ['name'], ...config});

        it('puts the search before Add, also into toolbarItems', () => {
            const field = create();

            assert.deepEqual(field.getReference('toolbar').items.slice(-2).map(item => item.reference), ['search', 'addButton']);
            field.destroy();

            const custom = create({toolbarItems: ({add, search}) => [search, '->', add]});

            assert.equal(custom.getReference('toolbar').items[0].reference, 'search');
            custom.destroy()
        });

        it('shows the matching rows (case ignored); the value, getRecords() and getRecord() keep all rows', () => {
            const field = create();

            field.reset([{name: 'Alpha'}, {name: 'beta'}, {name: 'alphabet'}]);
            const hiddenKey = field.getGrid().store.items[1].goRowKey;

            field.getReference('search').fire('search', {text: 'ALPHA'});
            assert.deepEqual(names(field), ['Alpha', 'alphabet']);
            assert.deepEqual(field.getSubmitValue().map(row => row.name), ['Alpha', 'beta', 'alphabet']);
            assert.equal(field.getRecords().length, 3);
            assert.equal(field.getRecord(hiddenKey).name, 'beta');
            assert.equal(field.isDirty, false, 'a search is no change');

            field.searchRows('');
            assert.deepEqual(names(field), ['Alpha', 'beta', 'alphabet']);
            field.destroy()
        });

        it('a dialog of a row hidden meanwhile still updates it; Delete removes a row while others are hidden', async () => {
            let submit;
            const field = create({rowDialog: config => (submit = config.onSubmit, null)});

            field.reset([{name: 'one'}, {name: 'two'}]);
            field.openRowDialog(field.getGrid().store.items[1]);
            field.searchRows('one');
            submit({name: 'TWO'});
            assert.deepEqual(field.getSubmitValue().map(row => row.name), ['one', 'TWO']);

            field.removeRow(field.getGrid().store.items[0]);
            assert.deepEqual(field.getSubmitValue().map(row => row.name), ['TWO']);
            assert.equal(field.isDirty, true);
            field.destroy()
        });

        it('Add and a new value clear the search: the new rows show', () => {
            const field = create();

            field.reset([{name: 'one'}, {name: 'two'}]);
            field.searchRows('one');
            field.addRow({name: 'three'});
            assert.deepEqual(names(field), ['one', 'two', 'three']);
            assert.deepEqual(field.getSubmitValue().map(row => row.name), ['one', 'two', 'three']);
            field.searchRows('one');

            field.getReference('search').lastText = 'one';
            field.reset([{name: 'x'}, {name: 'y'}]);
            assert.deepEqual(names(field), ['x', 'y']);
            assert.equal(field.searchText, '');
            assert.equal(field.getReference('search').value, '');
            field.destroy()
        });

        it('an edited row shows or hides by its new values', () => {
            let submit;
            const field = create({rowDialog: config => (submit = config.onSubmit, null)});

            field.reset([{name: 'Alpha'}, {name: 'Gamma'}]);
            field.searchRows('alpha');
            field.openRowDialog(field.getGrid().store.items[0]);
            submit({name: 'Beta'});
            assert.deepEqual(names(field), []);

            field.openRowDialog(field.getRecords()[1]);
            submit({name: 'alphabet'});
            assert.deepEqual(names(field), ['alphabet']);
            field.destroy()
        });

        it('keeps the other filters of the store; a new value drops only the search', () => {
            const field = create(),
                  store = () => field.getGrid().store;

            field.reset([{name: 'a1'}, {name: 'a2'}, {name: 'b'}]);
            store().filters = [{filterBy: ({item}) => item.name === 'a2'}];
            field.searchRows('a');
            assert.deepEqual(names(field), ['a1']);
            field.searchRows('');
            assert.deepEqual(names(field), ['a1', 'b']);
            field.searchRows('b');
            field.reset([{name: 'a1'}, {name: 'a2'}, {name: 'c'}]);
            assert.deepEqual(names(field), ['a1', 'c']);
            field.destroy()
        });

        it('keeps a property filter of the store (no filterBy) on the first search', () => {
            const field = create();

            field.reset([{name: 'a1'}, {name: 'a2'}, {name: 'b'}]);
            field.getGrid().store.filters = [{property: 'name', operator: '!==', value: 'a2'}];
            field.searchRows('a');
            assert.deepEqual(names(field), ['a1']);
            field.searchRows('');
            assert.deepEqual(names(field), ['a1', 'b']);
            field.destroy()
        });

        it('a new value stops a search still being typed', async () => {
            const field  = create(),
                  button = field.getReference('search');

            field.reset([{name: 'Beta'}]);
            button.open();
            button.onSearchChange('Beta');
            field.reset([{name: 'Gamma'}]);
            await new Promise(resolve => setTimeout(resolve, 400));
            assert.deepEqual(names(field), ['Gamma']);
            assert.equal(button.value, '');
            field.destroy()
        });

        it('isEmptyAndRequired counts the hidden rows', () => {
            const field = create({required: true});

            field.reset([{name: 'one'}]);
            field.searchRows('zzz');
            assert.equal(field.getGrid().store.count, 0);
            assert.equal(field.isEmptyAndRequired(), false);
            field.destroy()
        });

        it('a moved row keeps the hidden rows and the search', () => {
            const field = create({sortable: true});

            field.reset([{name: 'a1'}, {name: 'b'}, {name: 'a2'}]);
            field.searchRows('a');
            const [a1, a2] = field.getGrid().store.items;

            field.moveRow(a1.goRowKey, a2.goRowKey, 'after');
            assert.deepEqual(field.getSubmitValue().map(row => row.name), ['b', 'a2', 'a1']);
            assert.deepEqual(names(field), ['a2', 'a1']);
            field.destroy()
        });
    });
});
