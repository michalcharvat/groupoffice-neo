// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.form.EntityPanel submit(): what a module's beforesave listener can change, and what the user is told when the
// server refuses the save (card C02, docs/neo-test-coverage.md; ExtJS EntityPanel beforesubmit / "Sorry, you don't
// have permissions to update this item").
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: EntityPanel} = await import('../src/form/EntityPanel.mjs'),
      {default: client}      = await import('../src/jmap/Client.mjs'),
      {default: TextField}   = await import('../node_modules/neo.mjs/src/form/field/Text.mjs');

describe('GO.form.EntityPanel submit()', () => {
    const saved = {call: client.call, get: client.get};
    let panel, calls, setResponse, stored;

    beforeEach(async () => {
        calls       = [];
        setResponse = null;
        stored      = {id: '5', name: 'old', notes: 'kept'};
        client.call = async (method, args) => {
            calls.push([method, Neo.clone(args, true)]);
            return setResponse || {updated: {5: null}, created: {new: {id: '6'}}}
        };
        client.get = async (entity, ids) => ids.map(id => ({...stored, id}));

        panel = Neo.create(EntityPanel, {appName: 'test', windowId: 1, entity: 'Note',
            items: [{module: TextField, name: 'name'}, {module: TextField, name: 'notes'}]});
        await panel.load('5')
    });

    afterEach(() => {
        Object.assign(client, saved);
        panel.destroy()
    });

    const nameField = async () => panel.getField('name');

    it('sends only what changed; a beforesave listener can add to it', async () => {
        (await nameField()).value = 'new';
        panel.on('beforesave', ({data, isNew}) => {
            assert.equal(isNew, false);
            data.extra = 'from the module'
        });

        const result = await panel.submit();

        // the untouched "notes" field is not sent
        assert.deepEqual(calls[0], ['Note/set', {update: {5: {name: 'new', extra: 'from the module'}}}]);
        assert.equal(result.id, '5')
    });

    it('the saved entity goes through beforeload before the fields take it (Apply)', async () => {
        (await nameField()).value = 'new';
        stored = {id: '5', name: 'new', notes: 'from the server'};

        const loads = [];
        panel.on('beforeload', ({data}) => {
            loads.push(data.notes);
            data.notes = 'prepared'
        });

        await panel.submit();

        assert.deepEqual(loads, ['from the server']);
        assert.equal((await panel.getField('notes')).value, 'prepared');
        assert.equal(panel.originalValues.notes, 'prepared', 'the unmodified state is the prepared one')
    });

    it('a beforesave listener that sets cancel stops the save', async () => {
        (await nameField()).value = 'new';
        panel.on('beforesave', event => event.cancel = true);

        assert.equal(await panel.submit(), false);
        assert.equal(calls.length, 0)
    });

    it('a refused update fires saveerror with the server\'s description (no permission)', async () => {
        (await nameField()).value = 'new';
        setResponse = {notUpdated: {5: {type: 'forbidden', description: 'Permission denied'}}};

        let error;
        panel.on('saveerror', data => error = data);

        assert.equal(await panel.submit(), false);
        assert.equal(error.error.message, 'Permission denied');
        assert.equal(error.validationErrors, null);
        assert.equal(EntityPanel.describeError({type: 'forbidden'}), 'forbidden', 'the type when there is no description')
    });

    it('validation errors of the server mark the field and say so', async () => {
        (await nameField()).value = 'new';
        setResponse = {notUpdated: {5: {type: 'invalidProperties', validationErrors: {name: {code: 1, description: 'Name taken'}}}}};

        let error;
        panel.on('saveerror', data => error = data);

        assert.equal(await panel.submit(), false);
        assert.equal(error.error.message, 'You have errors in your form. The invalid fields are marked.');
        assert.equal((await nameField()).error, 'Name taken')
    });
});
