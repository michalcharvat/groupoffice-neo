// Run from www/views/neo: ../../node_modules/.bin/mocha tests/formGroupStarterRow.test.mjs
// GO.form.FormGroup: ready empty row (ExtJS startWithItem), focus on Add, drag handle tooltip
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: FormGroup}     = await import('../src/form/FormGroup.mjs'),
      {default: FormContainer} = await import('../src/form/FormContainer.mjs'),
      {default: TextField}     = await import('../node_modules/neo.mjs/src/form/field/Text.mjs');

describe('GO.form.FormGroup starter row, focus on Add, drag tooltip', () => {
    const roots  = [],
          create = config => {
              const cmp = Neo.create(FormGroup, {
                  appName: 'test', windowId: 1, name: 'rows',
                  buildField: () => ({module: FormContainer, items: [{module: TextField, name: 'name'}]}),
                  ...config
              });
              roots.push(cmp);
              return cmp
          },
          edit = (row, value) => {
              const field = row.items[0];
              field.value = value;
              // what a typed value does: fieldChange on every form container above the field
              row.fire('fieldChange', {component: field, value});
              Neo.manager.Component.get(row.parentId).fire('fieldChange', {component: field, value})
          };

    afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

    it('startWithItem: an empty FormGroup shows one ready row that is no value and not dirty', () => {
        const group = create({startWithItem: true});

        assert.equal(group.getRows().length, 1);
        assert.deepEqual(group.getSubmitValue(), []);

        group.reset([]);
        assert.equal(group.getRows().length, 1);
        assert.deepEqual(group.getSubmitValue(), []);
        assert.equal(group.isDirty, false);

        group.applyValue([{name: 'a'}], true);
        assert.equal(group.getRows().length, 1, 'loaded rows: no ready row after them until the last is edited');
        assert.deepEqual(group.getSubmitValue(), [{name: 'a'}])
    });

    it('editing the ready row makes it a value and adds the next ready row', () => {
        const group = create({startWithItem: true});

        edit(group.getRows()[0], 'x');
        assert.equal(group.getRows().length, 2);
        assert.deepEqual(group.getSubmitValue(), [{name: 'x'}]);
        assert.equal(group.isDirty, true);

        // editing a loaded last row adds a ready row too (ExtJS checkForNewRow)
        group.applyValue([{name: 'a'}], true);
        edit(group.getRows()[0], 'b');
        assert.equal(group.getRows().length, 2);
        assert.deepEqual(group.getSubmitValue(), [{name: 'b'}])
    });

    it('required implies startWithItem; an untouched ready row leaves it empty and invalid', () => {
        const group = create({required: true});

        assert.equal(group.getRows().length, 1);
        assert.equal(group.isValid(), false);
        edit(group.getRows()[0], 'x');
        assert.equal(group.isValid(), true);

        assert.equal(create({required: true, startWithItem: false}).getRows().length, 0);
        assert.equal(create({}).getRows().length, 0)
    });

    it('addValue() goes before the ready row, and removing the last row brings a ready row back', () => {
        const group = create({startWithItem: true}),
              row   = group.addValue({name: 'v'});

        assert.equal(group.getRows().length, 2);
        assert.equal(group.getRows()[0], row);
        assert.deepEqual(group.getSubmitValue(), [{name: 'v'}]);

        group.removeRow(group.getRows()[1]);
        group.removeRow(row);
        assert.equal(group.getRows().length, 1);
        assert.deepEqual(group.getSubmitValue(), [])
    });

    it('the ready row stays last: no move to or from it, no drag of it into another FormGroup', async () => {
        Neo.Main ??= {}; Neo.Main.importAddon ??= async () => {};

        const group = create({startWithItem: true, dragGroup: 'g'}),
              other = create({dragGroup: 'g'}),
              row   = group.addValue({name: 'a'}),
              ready = group.getRows()[1];

        group.moveRow(0, 1);
        group.moveRow(1, 0);
        assert.equal(group.getRows()[0], row);
        assert.equal(group.getRows()[1], ready);

        await other.onForeignRowDrop(group, ready.id, other.id, 'on', true);
        assert.equal(other.getRows().length, 0);
        // a real row still goes
        await other.onForeignRowDrop(group, row.id, other.id, 'on', true);
        assert.equal(other.getRows().length, 1)
    });

    it('flush() waits for the ready row too', async () => {
        const group = create({startWithItem: true});
        let flushed = false;

        group.getRows()[0].flush = async () => {flushed = true};
        await group.flush();
        assert.ok(flushed)
    });

    it('a failing buildField for the next ready row leaves change handling on', () => {
        let fail = false;
        const group = create({startWithItem: true, buildField: () => {
            if (fail) throw new Error('build');
            return {module: FormContainer, items: [{module: TextField, name: 'name'}]}
        }});

        fail = true;
        assert.throws(() => edit(group.getRows()[0], 'x'));
        assert.ok(!group.suspendChange)
    });

    it('Add focuses the new row, or the waiting ready row instead of adding one', async () => {
        const focused = [],
              access  = Neo.main.DomAccess,
              focus   = access.focus;

        access.focus = async opts => {focused.push(opts)};

        try {
            const plain = create({addButtonText: 'Add'});
            plain.promiseUpdate = async () => {};
            plain.addButton.handler();
            await new Promise(r => setTimeout(r, 0));
            assert.equal(plain.getRows().length, 1);
            assert.equal(focused.at(-1).id, plain.getRows()[0].id);
            assert.equal(focused.at(-1).children, true);

            const ready = create({addButtonText: 'Add', startWithItem: true});
            ready.promiseUpdate = async () => {};
            ready.addButton.handler();
            await new Promise(r => setTimeout(r, 0));
            assert.equal(ready.getRows().length, 1);
            assert.equal(focused.at(-1).id, ready.getRows()[0].id)
        } finally {
            access.focus = focus
        }
    });

    it('dragHandle() has the "Drag to sort" tooltip', () => {
        assert.equal(FormGroup.dragHandle().tooltip, 'Drag to sort');
        assert.equal(FormGroup.dragHandle({tooltip: 'x'}).tooltip, 'x')
    });
});
