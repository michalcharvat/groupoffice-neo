// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep entityFilters
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');
const {default: customFields} = await import('../src/customfields/customFields.mjs');
const {extraFilters, moduleFilters, parseQuery} = await import('../src/filter/filterTypes.mjs');

const flag = name => ({name, title: name, type: 'select', multiple: false, options: [{value: true, title: 'Yes'}, {value: false, title: 'No'}]});

describe('entityFilters: filters other modules add to an entity', () => {
    const errors = [];
    let consoleError;

    before(() => {
        consoleError  = console.error;
        console.error = (...args) => errors.push(args);
        ModuleRegistry.register({package: 'eftest', name: 'sync', entityFilters: {Contact: () => [flag('isCustomer'), flag('isVendor')]}});
        ModuleRegistry.register({package: 'eftest', name: 'async', entityFilters: {Contact: async () => flag('isFuelStation'), Task: () => [flag('isLate')]}});
        ModuleRegistry.register({package: 'eftest', name: 'broken', entityFilters: {Contact: () => {throw new Error('broken')}}});
        // an unrelated module whose available() check throws: the others' filters still load
        ModuleRegistry.register({package: 'eftest', name: 'throwing', available: () => {throw new Error('available')}, entityFilters: {Contact: () => [flag('isThrowing')]}});
        ModuleRegistry.register({package: 'eftest', name: 'invalid', entityFilters: {Contact: () => [null, {title: 'no name'}]}});
        ModuleRegistry.register({package: 'eftest', name: 'hidden', available: () => false, entityFilters: {Contact: () => [flag('isHidden')]}})
    });

    after(() => {
        console.error = consoleError;
        ['sync', 'async', 'broken', 'hidden', 'throwing', 'invalid'].forEach(name => ModuleRegistry.unregister(name))
    });

    it('collects the definitions of the accessible modules for the entity; a failing module adds nothing', async () => {
        assert.deepEqual((await moduleFilters('Contact')).map(f => f.name), ['isCustomer', 'isVendor', 'isFuelStation']);
        // the throwing filter provider and the throwing available() check
        assert.equal(errors.length, 2);
        assert.deepEqual((await moduleFilters('Task')).map(f => f.name), ['isLate']);
        assert.deepEqual(await moduleFilters('Note'), [])
    });

    it('extraFilters() skips names already known or given by an earlier module, and keeps them when the custom fields fail', async () => {
        const load = customFields.load;

        ModuleRegistry.register({package: 'eftest', name: 'dup', entityFilters: {Contact: () => [{...flag('isVendor'), title: 'dup'}, flag('isUser')]}});
        customFields.load = async () => {throw new Error('Field/get failed')};

        try {
            const {filters, error} = await extraFilters('Contact', [flag('isCustomer')]);

            assert.deepEqual(filters.map(f => [f.name, f.title]), [['isVendor', 'isVendor'], ['isFuelStation', 'isFuelStation'], ['isUser', 'isUser']]);
            assert.equal(error?.message, 'Field/get failed')
        } finally {
            customFields.load = load;
            ModuleRegistry.unregister('dup')
        }
    });

    it('a "name:value" query of a module filter parses with its definitions', async () => {
        const text = {name: 'text', type: 'string', multiple: false, title: 'Query'};

        assert.deepEqual(parseQuery('isVendor: Yes', [text, ...await moduleFilters('Contact')]), {operator: 'AND', conditions: [{isVendor: true}]})
    })
});
