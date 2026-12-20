// Run from www/views/neo: ../../node_modules/.bin/mocha tests/detailFieldsDeclared.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');

// the details that declare their fields (layout v2): module folder (Index.mjs registers `detailFields`), registry name,
// detail class, the entities whose declarations its field cards use
const DETAILS = [
    {dir: '../../../go/modules/community/addressbook/views/neo', name: 'addressbook', detail: 'view/ContactDetail.mjs', entities: ['Contact']},
    {dir: '../../../go/modules/community/maildomains/views/neo', name: 'maildomains', detail: 'view/DomainDetail.mjs', entities: ['MailDomain']},
    {dir: '../../../modules/files/views/neo', name: 'files', detail: 'view/FileDetail.mjs', entities: ['File', 'Folder']},
    {dir: '../../../go/modules/community/tasks/views/neo', name: 'tasks', detail: 'view/TaskDetail.mjs', entities: ['Task']}
];

/**
 * @param {Object} item a createBody() item
 * @returns {String[]} the keys of its default fields
 */
const fieldKeys = item => item.fields.map(f => typeof f === 'string' ? f : f.key);

describe('detailFields of the converted details', () => {
    // the modules this test registered (importing their Index.mjs): other tests count the registered modules
    const registered = [];

    after(() => registered.forEach(name => ModuleRegistry.unregister(name)));

    for (const {dir, name, detail, entities} of DETAILS) {
        it(`${name}: each field card field is declared once for ${entities.join(', ')}`, async () => {
            ModuleRegistry.get(name) || registered.push(name);
            await import(`${dir}/Index.mjs`);

            const {default: Detail} = await import(`${dir}/${detail}`),
                  module = ModuleRegistry.getModules('detailFields', false).find(m => m.name === name),
                  cards  = Detail.prototype.createBody.call({}).filter(item => item.fields);

            assert.ok(cards.length, 'a field card');

            for (const entity of entities) {
                assert.equal(typeof module?.detailFields?.[entity], 'function', `${entity} registered`);

                const {default: fields} = await module.detailFields[entity](),
                      keys = fields.map(f => f.key);

                assert.deepEqual(keys.filter((key, i) => keys.indexOf(key) !== i), [], `unique keys of ${entity}`);
                fields.forEach(f => assert.equal(typeof f.value, 'function', `${entity} ${f.key} has a value`));

                const placed = cards.flatMap(fieldKeys);

                assert.deepEqual(placed.filter(key => !keys.includes(key)), [], `the card fields are declared for ${entity}`);
                assert.deepEqual(placed.filter((key, i) => placed.indexOf(key) !== i), [], 'a field in one card only')
            }
        })
    }
});
