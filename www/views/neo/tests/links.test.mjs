// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {linkTypeOptions}         = await import('../src/links/linkTypes.mjs'),
      {matchesEntities}         = await import('../src/links/EntityGrid.mjs'),
      {detailViewLoader}        = await import('../src/links/LinkDetailWindow.mjs'),
      {createLinks, renderLinks} = await import('../src/links/links.mjs');

describe('links: types, detail views, create and render', () => {
    let user, session, call;

    before(() => { user = client.user; session = client.session; call = client.call });
    afterEach(() => { client.user = user; client.session = session; client.call = call; ModuleRegistry.unregister('linktest') });

    const as = capabilities => { client.user = {id: 9, isAdmin: false}; client.session = {capabilities} };

    it('linkTypeOptions() offers the types of the modules the user has, contacts and organizations apart', () => {
        as({'go:core:core': {}, 'go:community:addressbook': {}, 'go:community:notes': {}});

        const ids = linkTypeOptions().map(o => o.id);

        assert.deepEqual([...ids].sort(), ['Contact,isContact', 'Contact,isOrganization', 'Note']);
        assert.deepEqual(linkTypeOptions().find(o => o.id === 'Contact,isOrganization'),
            {id: 'Contact,isOrganization', entity: 'Contact', filter: 'isOrganization', title: 'Organization', icon: 'business'})
    });

    it('matchesEntities() passes everything without a filter and checks the Search filter when given', () => {
        assert.equal(matchesEntities([], 'Note', null), true);
        assert.equal(matchesEntities([{name: 'Note'}], 'Note', null), true);
        assert.equal(matchesEntities([{name: 'Note'}], 'Task', null), false);
        assert.equal(matchesEntities([{name: 'Contact', filter: 'isOrganization'}], 'Contact', 'isContact'), false);
        assert.equal(matchesEntities([{name: 'Contact', filter: 'isOrganization'}], 'Contact', 'isOrganization'), true)
    });

    it('detailViewLoader() finds the registered detail view of a module the user has, case-insensitive', () => {
        const load = () => Promise.resolve({default: class {}});

        ModuleRegistry.register({name: 'linktest', package: 'test', capability: 'go:test:linktest', detailViews: {LinkTest: load}});

        as({'go:core:core': {}});
        assert.equal(detailViewLoader('LinkTest'), null);

        as({'go:core:core': {}, 'go:test:linktest': {}});
        assert.equal(detailViewLoader('linktest'), load);
        assert.equal(detailViewLoader('Other'), null)
    });

    it('createLinks() sends the description only when one is given', async () => {
        const sent = [];

        client.call = async (method, args) => {
            sent.push(args.create);
            return {created: Object.fromEntries(Object.keys(args.create).map(k => [k, {id: 1}]))}
        };

        await createLinks('Note', 1, [{entity: 'Task', entityId: 2}], 'why');
        await createLinks('Note', 1, [{entity: 'Task', entityId: 2}]);

        assert.deepEqual(sent[0].link0, {fromEntity: 'Note', fromId: 1, toEntity: 'Task', toId: 2, description: 'why'});
        assert.equal('description' in sent[1].link0, false)
    });

    it('renderLinks() adds the edit button only on request', () => {
        const items = [{link: {id: 1, toEntity: 'Note', toId: 3, createdAt: '2026-01-01T00:00:00Z'}, to: {name: 'A'}}];

        assert.equal(renderLinks(items).includes('go-link-edit'), false);
        assert.equal(renderLinks(items, {edit: true}).includes('go-link-edit'), true)
    })
});
