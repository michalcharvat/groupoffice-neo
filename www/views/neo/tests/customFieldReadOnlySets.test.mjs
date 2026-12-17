// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}       = await import('../src/jmap/Client.mjs'),
      {default: customFields} = await import('../src/customfields/customFields.mjs'),
      {addCustomFieldsTo}     = await import('../src/customfields/form.mjs'),
      {getChildFieldSets}     = await import('../src/customfields/FormFieldSet.mjs');

// ExtJS form/Dialog.js getCustomFieldSets() skips sets with permissionLevel <= 10 (read)
describe('addCustomFieldsTo() and read-only field sets', () => {
    const get = client.get;

    beforeEach(async () => {
        client.get = async entity => entity === 'FieldSet'
            ? [{id: 1, entity: 'Contact', name: 'Writable', sortOrder: 0, permissionLevel: 30},
               {id: 2, entity: 'Contact', name: 'Read only', sortOrder: 1, permissionLevel: 10},
               {id: 3, entity: 'Contact', name: 'Read only tab', sortOrder: 2, permissionLevel: 10, isTab: true},
               {id: 4, entity: 'Contact', name: 'No level', sortOrder: 3},
               {id: 5, entity: 'Contact', name: 'Read only child', sortOrder: 4, permissionLevel: 10, parentFieldSetId: 1},
               {id: 6, entity: 'Contact', name: 'Writable child', sortOrder: 5, permissionLevel: 30, parentFieldSetId: 1}]
            : [{id: 10, fieldSetId: 1, databaseName: 'mine', type: 'Text', default: 'a', options: {}},
               {id: 11, fieldSetId: 2, databaseName: 'theirs', type: 'Text', default: 'b', options: {}},
               {id: 12, fieldSetId: 3, databaseName: 'tabbed', type: 'Text', default: 'c', options: {}},
               {id: 13, fieldSetId: 4, databaseName: 'none', type: 'Text', options: {}}];
        customFields.reset();
        await customFields.load()
    });

    afterEach(() => {
        client.get = get;
        customFields.reset()
    });

    const makeWin = entityId => {
        const win = {
            added     : [],
            entityName: 'Contact',
            entityId,
            form      : {properties: ['id'], on() {}},
            generalTab: {add: config => (win.added.push(config), {getConditionFieldNames: () => []})},
            addCard   : config => (win.added.push(config.items[0]), {items: [{getConditionFieldNames: () => []}]})
        };
        return win
    };

    it('adds only the sets the user may write, so read-only fields are neither shown nor submitted', async () => {
        const win = makeWin(null);

        await addCustomFieldsTo(win);

        assert.deepEqual(win.added.map(c => c.fieldSet.id), [1]);
        // a new entity gets no defaults of read-only fields either
        assert.deepEqual(win.values.customFields, {mine: 'a'})
    });

    it('nests only the child sets the user may write', () => {
        assert.deepEqual(getChildFieldSets(customFields.getFieldSets('Contact')[0]).map(fs => fs.id), [6])
    });

    it('adds nothing for a read-only set asked by fieldSetId', async () => {
        const win = makeWin(5);

        await addCustomFieldsTo(win, {fieldSetId: 2});

        assert.deepEqual(win.added, []);
        assert.deepEqual(win.form.properties, ['id'])
    });
});
