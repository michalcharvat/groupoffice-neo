// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');

describe('ModuleRegistry entities', () => {
    let user, session;

    before(() => {
        user = client.user; session = client.session;
        ModuleRegistry.register({
            package: 'entest', name: 'mine', capability: 'go:entest:mine',
            routes: {EnNote: id => 'note/' + id}, linkTypes: {EnLink: {title: 'Link'}, 'Contact,isOrganization': {title: 'Org'}}, entities: ['EnBook']
        });
        ModuleRegistry.register({
            package: 'entest', name: 'secret', capability: 'go:entest:secret',
            detailViews: {EnSecret: () => null}, badge: {entities: ['EnNote']}
        })
    });
    after(() => {
        client.user = user; client.session = session;
        ['mine', 'secret'].forEach(name => ModuleRegistry.unregister(name))
    });

    beforeEach(() => {
        client.user    = {id: 9, isAdmin: false};
        client.session = {capabilities: {'go:entest:mine': {mayRead: true}}}
    });

    it('collects a module\'s entities from entities, routes, linkTypes without a filter and detailViews', () => {
        assert.deepEqual(ModuleRegistry.entitiesOf(ModuleRegistry.get('mine')).sort(), ['EnBook', 'EnLink', 'EnNote']);
        // a badge watching another module's entity does not own it
        assert.deepEqual(ModuleRegistry.entitiesOf(ModuleRegistry.get('secret')), ['EnSecret']);
        assert.deepEqual(ModuleRegistry.entityModules('Contact'), [])
    });

    it('finds the module of an entity case-insensitively', () => {
        assert.deepEqual(ModuleRegistry.entityModules('ennote').map(m => m.name), ['mine']);
        assert.deepEqual(ModuleRegistry.entityModules('EnUnknown'), [])
    });

    it('an entity of a module without access is not available, its own and unknown ones are', () => {
        assert.equal(ModuleRegistry.isEntityAvailable('EnNote'), true);
        assert.equal(ModuleRegistry.isEntityAvailable('EnBook'), true);
        assert.equal(ModuleRegistry.isEntityAvailable('EnSecret'), false);
        assert.equal(ModuleRegistry.isEntityAvailable('EnLink'), true);
        assert.equal(ModuleRegistry.isEntityAvailable('EnUnknown'), true)
    });

    it('becomes available with access to the module', () => {
        client.session = {capabilities: {'go:entest:secret': {mayRead: true}}};
        assert.equal(ModuleRegistry.isEntityAvailable('EnSecret'), true);
        assert.equal(ModuleRegistry.isEntityAvailable('EnNote'), false)
    });
});
