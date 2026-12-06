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

    it('renders a check box icon, dimmed when it cannot be toggled', () => {
        const {column, record} = checkColumn({record: {disabled: true}});

        assert.match(column.cellRenderer({column, record, value: true}), /go-disabled.*>check_box</);
        assert.match(column.cellRenderer({column, record: {}, value: false}), /class="go-icon go-check-column".*check_box_outline_blank/)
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
              field = Object.assign(Object.create(proto, {appName: {value: 'test'}, windowId: {value: 1}}), {
                  fields : ['name'],
                  columns: [],
                  newRow : {},
                  rowKey : 0,
                  dialogs: new Set(),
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
