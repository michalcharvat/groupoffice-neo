// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ArrayField}        = await import('../src/form/FormGroup.mjs'),
      {default: AutocompleteChips} = await import('../src/form/Chips.mjs'),
      {default: ChipsField}        = await import('../src/form/ChipsField.mjs'),
      {default: ContainerField}    = await import('../src/form/FormContainer.mjs'),
      {default: TextField}         = await import('../node_modules/neo.mjs/src/form/field/Text.mjs'),
      {default: ModuleRegistry}    = await import('../src/ModuleRegistry.mjs');

describe('ArrayField sortable', () => {
    // no main thread here: the drag and drop addon "loads" at once
    before(() => { Neo.Main ??= {}; Neo.Main.importAddon ??= async () => {} });

    function create(config = {}) {
        return Neo.create(ArrayField, {
            appName   : 'test',
            name      : 'steps',
            buildField: () => ({module: ContainerField, items: [ArrayField.dragHandle(), {module: TextField, name: 'name'}]}),
            ...config
        })
    }

    const names = field => field.getSubmitValue().map(v => v.name);

    it('moves a dropped row before or after another and turns dirty', () => {
        const field = create({sortable: true});

        field.reset([{name: 'a'}, {name: 'b'}, {name: 'c'}]);
        assert.equal(field.isDirty, false);

        const [a, b, c] = field.getRows();

        assert.ok(a.vdom.cls.includes('go-arrayfield-row'));

        field.onRowDrop(a.id, c.id, 'after');
        assert.deepEqual(names(field), ['b', 'c', 'a']);
        assert.equal(field.isDirty, true);

        field.onRowDrop(a.vdom.id, b.id, 'before');
        assert.deepEqual(names(field), ['a', 'b', 'c']);
        assert.equal(field.isDirty, false, 'back in the original order');
    });

    it('fires change on a move, ignores drops that do not move or come from elsewhere', () => {
        const field = create({sortable: true});
        let changes = 0;

        field.reset([{name: 'a'}, {name: 'b'}]);
        field.on('change', () => changes++);

        const [a, b] = field.getRows();

        field.onRowDrop(a.id, b.id, 'before');
        field.onRowDrop('other-row', b.id, 'after');
        field.onRowDrop(a.id, 'other-row', 'after');
        assert.deepEqual(names(field), ['a', 'b']);
        assert.equal(changes, 0);

        field.onRowDrop(b.id, a.id, 'before');
        assert.deepEqual(names(field), ['b', 'a']);
        assert.equal(changes, 1);
    });

    it('with other items between the rows, a drop that keeps the row order changes nothing', () => {
        const field = create({sortable: true});
        let changes = 0;

        field.reset([{name: 'a'}, {name: 'b'}]);
        const [a, b] = field.getRows(),
              note   = field.insert(1, {ntype: 'component', text: 'note'});

        field.on('change', () => changes++);

        field.onRowDrop(a.id, b.id, 'before');
        assert.equal(field.items[1], note);
        assert.equal(changes, 0);

        field.onRowDrop(a.id, b.id, 'after');
        assert.deepEqual(names(field), ['b', 'a']);
        assert.deepEqual(field.items.map(i => i === note ? 'note' : i === a ? 'a' : 'b'), ['note', 'b', 'a']);
        assert.equal(changes, 1);
    });

    it('a sortable ArrayField in a row sorts its own rows, the outer value follows', () => {
        const field = create({
            sortable  : true,
            buildField: () => ({module: ContainerField, items: [{module: TextField, name: 'title'}, {
                module    : ArrayField,
                name      : 'docs',
                sortable  : true,
                buildField: () => ({module: ContainerField, items: [{module: TextField, name: 'name'}]})
            }]})
        });

        field.reset([{title: 'x', docs: [{name: '1'}, {name: '2'}]}, {title: 'y', docs: []}]);

        const inner    = field.getRows()[0].getChildFields().find(f => f instanceof ArrayField),
              [d1, d2] = inner.getRows();

        // the outer field doesn't know the inner rows
        field.onRowDrop(d1.id, d2.id, 'after');
        assert.deepEqual(field.getSubmitValue()[0].docs.map(d => d.name), ['1', '2']);

        inner.onRowDrop(d1.id, d2.id, 'after');
        assert.deepEqual(field.getSubmitValue()[0].docs.map(d => d.name), ['2', '1']);
        assert.equal(field.isDirty, true);
    });

    describe('dragGroup', () => {
        // submitOnEnter.test stubs it for the whole run; removing a row needs the real one
        let getComponent;

        before(() => { getComponent = Neo.getComponent; Neo.getComponent = id => Neo.manager.Component.get(id) });
        after(() => Neo.getComponent = getComponent);

        const group = (config = {}) => create({
                  dragGroup : 'items',
                  dropValue : ({id, ...value}) => value,
                  buildField: () => ({module: ContainerField, items: [ArrayField.dragHandle(), {module: TextField, name: 'id'}, {module: TextField, name: 'name'}]}),
                  ...config
              }),
              ids   = field => field.getSubmitValue().map(v => v.id || null);

        function pair() {
            const a = group(), b = group();

            a.reset([{id: 1, name: 'a1'}, {id: 2, name: 'a2'}]);
            b.reset([{id: 3, name: 'b1'}]);
            return [a, b]
        }

        // the drop event as the addon sends it to the target
        const drop = async (target, from, row, targetId, position, copy = false) =>
            target.isOwnRoot(from.id) && !copy
                ? target.onRowDrop(row.id, targetId, position)
                : target.onForeignRowDrop(from, row.id, targetId, position, copy);

        it('a row dropped on a row of another FormGroup moves there, without its id; both change and are dirty', async () => {
            const [a, b] = pair();
            let changes = [];

            a.on('change', () => changes.push('a'));
            b.on('change', () => changes.push('b'));

            await drop(b, a, a.getRows()[0], b.getRows()[0].id, 'after');
            assert.deepEqual(names(a), ['a2']);
            assert.deepEqual(names(b), ['b1', 'a1']);
            assert.deepEqual(ids(b), [3, null]);
            assert.ok(changes.includes('a'));
            assert.ok(changes.includes('b'));
            assert.ok(a.isDirty && b.isDirty);
            assert.ok(b.getRows()[1].vdom.cls.includes('go-arrayfield-row'));
        });

        it('a reorder within one keeps the id, a copy (also within one) drops it', async () => {
            const [a, b] = pair();

            await drop(a, a, a.getRows()[1], a.getRows()[0].id, 'before');
            assert.deepEqual(ids(a), [2, 1]);

            await drop(a, a, a.getRows()[0], a.getRows()[1].id, 'after', true);
            assert.deepEqual(names(a), ['a2', 'a1', 'a2']);
            assert.deepEqual(ids(a), [2, 1, null]);

            await drop(b, a, a.getRows()[1], b.getRows()[0].id, 'before', true);
            assert.deepEqual(names(b), ['a1', 'b1']);
            assert.deepEqual(names(a), ['a2', 'a1', 'a2'], 'the copied row stays');
        });

        it('a drop on an empty FormGroup appends; other groups and plain FormGroups are refused', async () => {
            const [a] = pair(),
                  empty = group(),
                  other = group({dragGroup: 'other'}),
                  plain = create({sortable: true});

            empty.reset([]);
            await drop(empty, a, a.getRows()[0], empty.id, 'on');
            assert.deepEqual(names(empty), ['a1']);

            other.reset([]);
            plain.reset([]);
            await drop(other, a, a.getRows()[0], other.id, 'on');
            await drop(plain, a, a.getRows()[0], plain.id, 'on');
            assert.deepEqual(names(other), []);
            assert.deepEqual(names(plain), []);
            assert.deepEqual(names(a), ['a2']);
        });

        it('a row never moves into a FormGroup inside itself', async () => {
            const outer = create({
                dragGroup : 'items',
                buildField: () => ({module: ContainerField, items: [{module: TextField, name: 'name'}, {
                    module: ArrayField, name: 'docs', dragGroup: 'items',
                    buildField: () => ({module: ContainerField, items: [{module: TextField, name: 'name'}]})
                }]})
            });

            outer.reset([{name: 'x', docs: []}]);

            const row   = outer.getRows()[0],
                  inner = row.getChildFields().find(f => f instanceof ArrayField);

            await drop(inner, outer, row, inner.id, 'on');
            assert.equal(outer.getRows().length, 1);
            assert.deepEqual(inner.getSubmitValue(), []);
        });
    });

    it('addValue(value, index) inserts before the row at the index, at the end past the last', () => {
        const field = create();

        field.reset([{name: 'a'}, {name: 'c'}]);
        field.addValue({name: 'b'}, 1);
        field.addValue({name: 'd'}, 9);
        field.addValue({name: '0'}, 0);
        assert.deepEqual(names(field), ['0', 'a', 'b', 'c', 'd']);
        assert.equal(field.isDirty, true);
    });

    it('rows of a plain ArrayField get no drag class', () => {
        const field = create();

        field.reset([{name: 'a'}]);
        assert.ok(!field.getRows()[0].vdom.cls?.includes('go-arrayfield-row'));
    });
});

describe('ChipsField clickable', () => {
    const getAvailable = ModuleRegistry.getAvailable,
          setRoute     = Neo.Main?.setRoute;
    let routes;

    beforeEach(() => {
        routes = [];
        ModuleRegistry.getAvailable = () => [{name: 'notes', routes: {Note: id => 'note/' + id}}];
        Neo.Main ??= {};
        Neo.Main.setRoute = data => routes.push(data.value)
    });

    afterEach(() => {
        ModuleRegistry.getAvailable = getAvailable;
        Neo.Main.setRoute           = setRoute
    });

    function chips(config) {
        return Neo.create(AutocompleteChips, {appName: 'test', name: 'noteIds', entity: 'Note', value: [5, 6], ...config})
    }

    const chip   = index => ({cls: ['go-chip', 'go-chip-link'], data: {index: String(index)}}),
          remove = {cls: ['go-chip-remove']};

    it('a chip opens its entity, the remove button still removes', () => {
        const field = chips({clickable: true});

        assert.equal(field.chipRoute(6), 'notes/note/6');

        field.onBoxClick({path: [{cls: ['go-chip-text']}, chip(1)]});
        assert.deepEqual(routes, ['notes/note/6']);

        field.onBoxClick({path: [remove, chip(0)]});
        assert.deepEqual(field.value, [6]);
        assert.equal(routes.length, 1);
    });

    it('opens nothing without clickable, an entity no module shows, or a plain ChipsField', () => {
        assert.equal(chips().chipRoute(5), null);
        assert.equal(chips({clickable: true, entity: 'Unknown'}).chipRoute(5), null);
        assert.equal(Neo.create(ChipsField, {appName: 'test', name: 'tags', clickable: true}).chipRoute('red'), null);
        assert.equal(chips({clickable: true}).chipEntity({id: 5}), null, 'an object value brings its own chipEntity');
    });
});

describe('ContainerField / ArrayField flush', () => {
    it('forwards flush() to the fields of its rows, nested ones too', async () => {
        const flushed = [],
              late    = name => ({module: TextField, name, flush: async () => { flushed.push(name) }}),
              field   = Neo.create(ArrayField, {
                  appName   : 'test',
                  name      : 'steps',
                  buildField: () => ({module: ContainerField, items: [late('text'), {
                      module: ContainerField, name: 'inner', items: [late('inner')]
                  }]})
              });

        let release;
        const gate = new Promise(resolve => release = resolve);

        field.reset([{text: 'a', inner: {}}, {text: 'b', inner: {}}]);
        // the nested leaf of the last row finishes late: the outer flush() waits for it
        field.getRows()[1].getChildFields()[1].getChildFields()[0].flush = async () => { await gate; flushed.push('late') };

        let done = false;
        const flushing = field.flush().then(() => done = true);

        await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(done, false);
        release();
        await flushing;

        assert.deepEqual(flushed.sort(), ['inner', 'late', 'text', 'text']);
    });
});
