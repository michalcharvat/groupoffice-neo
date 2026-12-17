// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: relations} = await import('../src/Relations.mjs'),
      {default: JmapStore} = await import('../src/data/JmapStore.mjs'),
      {default: Panel}     = await import('../src/detail/Panel.mjs'),
      {default: client}    = await import('../src/jmap/Client.mjs');

const PRINCIPALS = {1: {id: '1', name: 'Ann'}, 2: {id: '2', name: 'Bob'}, 3: {id: '3', name: 'Cid'}};

describe('GO.Relations', () => {
    const get = client.get;
    let calls;

    beforeEach(() => {
        calls = [];
        client.get = async (entity, ids) => {
            calls.push([entity, ids]);
            if (entity === 'Forbidden') {
                throw new Error('forbidden')
            }
            return ids.map(id => PRINCIPALS[id]).filter(Boolean)
        };
        relations.register('RelTest', {
            users      : {store: 'Principal', fk: 'userIds'},
            secret     : {store: 'Forbidden', fk: 'secretId'},
            customFields: {user: {store: 'Principal', fk: 'user'}},
            rows       : {owner: {store: 'Principal', fk: 'ownerId'}}
        })
    });

    afterEach(() => client.get = get);

    it('find() resolves names, paths and the default creator / modifier', () => {
        assert.deepEqual(relations.find('RelTest', 'customFields.user'), {store: 'Principal', fk: 'user', name: 'user', path: 'customFields.'});
        assert.deepEqual(relations.find('Anything', 'creator'), {store: 'Principal', fk: 'createdBy', name: 'creator', path: ''});
        assert.equal(relations.find('RelTest', 'nope'), null);
        assert.equal(relations.find('RelTest', 'customFields.creator'), null);
        assert.deepEqual(relations.stores('RelTest', ['creator', {name: 'users'}, 'secret']), ['Principal', 'Forbidden'])
    });

    it('register() adds to the relations of an entity, nested ones merged', () => {
        relations.register('RelTest', {customFields: {contact: {store: 'Contact', fk: 'contact'}}});
        assert.ok(relations.find('RelTest', 'customFields.user'));
        assert.equal(relations.find('RelTest', 'customFields.contact').store, 'Contact')
    });

    it('get() asks once per related entity and puts the entities on all records', async () => {
        const records = [
            {id: 'a', createdBy: 1, userIds: [2, 3, 9], customFields: {user: 2}, rows: [{ownerId: 3}, {ownerId: null}]},
            {id: 'b', createdBy: 9, userIds: [], customFields: {user: null}}
        ];

        const watch = await relations.get('RelTest', records, ['creator', 'users', 'customFields.user', 'rows.owner']);

        assert.equal(calls.length, 1);
        assert.deepEqual(calls[0], ['Principal', ['1', '9', '2', '3']]);
        assert.deepEqual(watch, {Principal: ['1', '9', '2', '3']});
        assert.equal(records[0].creator.name, 'Ann');
        assert.equal(records[1].creator, null, 'not found: null');
        assert.deepEqual(records[0].users.map(u => u.name), ['Bob', 'Cid'], 'not found: left out');
        assert.deepEqual(records[1].users, []);
        assert.equal(records[0].customFields.user.name, 'Bob');
        assert.equal(records[1].customFields.user, null);
        assert.equal(records[0].rows[0].owner.name, 'Cid');
        assert.equal(records[0].rows[1].owner, null);

        // resolved again (a relation named as its fk): the entities count by their id
        relations.register('RelTest', {userIds: {store: 'Principal', fk: 'userIds'}});
        await relations.get('RelTest', records, ['userIds']);
        await relations.get('RelTest', records, ['userIds']);
        assert.deepEqual(records[0].userIds.map(u => u.name), ['Bob', 'Cid'])
    });

    it('get() with a limit resolves the first ids and counts all in _meta', async () => {
        const record = {id: 'a', userIds: [1, 2, 3]};

        await relations.get('RelTest', [record], [{name: 'users', limit: 2}]);

        assert.deepEqual(calls[0], ['Principal', ['1', '2']]);
        assert.deepEqual(record.users.map(u => u.name), ['Ann', 'Bob']);
        assert.deepEqual(record._meta, {users: {total: 3}})
    });

    it('get() sets null when the related entity cannot be read, and throws for an unknown relation', async () => {
        const record = {id: 'a', secretId: 5};

        await relations.get('RelTest', [record], ['secret']);
        assert.equal(record.secret, null);

        await assert.rejects(relations.get('RelTest', [record], ['nope']), /Relation nope not found for RelTest/)
    });

    it('GO.data.JmapStore resolves relations on load() and loadMore() and follows the related entity', async () => {
        const queryGet = client.queryGet,
              watch    = client.watch,
              watched  = [];

        client.watch = types => watched.push(...types);
        client.queryGet = async (entity, {position}) => ({list: [{id: String(position + 1), createdBy: position + 1}], total: 2});

        try {
            const store = Neo.create(JmapStore, {entity: 'RelTest', relations: ['creator'], pageSize: 1, scrollLoad: true,
                model: {fields: [{name: 'id', type: 'String'}, {name: 'createdBy'}, {name: 'creator'}]}});

            assert.deepEqual(watched, ['RelTest', 'Principal']);
            await store.load();
            await store.loadMore();
            assert.deepEqual(store.items.map(r => r.creator?.name), ['Ann', 'Bob']);
            store.destroy()
        } finally {
            client.queryGet = queryGet;
            client.watch    = watch
        }
    });

    it('GO.data.JmapStore trackChanges: resolved relations are no changes, a saved record keeps them', async () => {
        const queryGet = client.queryGet,
              set      = client.set,
              updates  = [];

        client.queryGet = async () => ({list: [{id: '1', name: 'a', createdBy: 1}], total: 1});
        client.set      = async (entity, {update}) => (updates.push(update), {updated: {}});

        try {
            const store = Neo.create(JmapStore, {entity: 'RelTest', relations: ['creator'], trackChanges: true,
                model: {fields: [{name: 'id', type: 'String'}, {name: 'name'}, {name: 'createdBy'}, {name: 'creator'}]}});

            await store.load();
            assert.equal(store.hasChanges(), false);
            store.get('1').set({name: 'A'});
            await store.save();
            assert.deepEqual(updates, [{1: {name: 'A'}}]);
            assert.equal(store.get('1').creator?.name, 'Ann');
            store.destroy()
        } finally {
            client.queryGet = queryGet;
            client.set      = set
        }
    });

    it('toIds() leaves out a relation key the server did not send and matches rows by id', () => {
        relations.register('RelRows', {customFields: {user: {store: 'Principal', fk: 'user'}}, rows: {owner: {store: 'Principal', fk: 'owner'}}});
        assert.deepEqual(relations.toIds('RelRows', 'customFields', {qty: 2, user: null}, {raw: {customFields: {qty: 1}}, resolved: {customFields: {qty: 1, user: null}}}),
            {qty: 2});
        const raw = {rows: [{id: 1, owner: '8'}, {id: 2, owner: '9'}]}, resolved = {rows: [{id: 1, owner: null}, {id: 2, owner: null}]};
        assert.deepEqual(relations.toIds('RelRows', 'rows', [{id: 2, owner: null}], {raw, resolved}), [{id: 2, owner: '9'}]);
        assert.deepEqual(relations.toIds('RelRows', 'rows', [{owner: {id: '3'}}], {raw, resolved}), [{owner: '3'}])
    });

    it('GO.data.JmapStore save() sends a relation named as its fk as its id again', async () => {
        const queryGet = client.queryGet,
              set      = client.set,
              updates  = [];

        relations.register('RelTest', {customFields: {vessel: {store: 'Principal', fk: 'vesselId'}}});
        client.queryGet = async () => ({list: [{id: '1', userIds: ['1'], customFields: {user: '2', vesselId: '3', qty: 1}},
            {id: '2', customFields: {user: '9', qty: 1}}, {id: '3', customFields: {user: '9', qty: 1}}], total: 3});
        client.set      = async (entity, {update}) => (updates.push(update), {updated: {}});

        try {
            const store = Neo.create(JmapStore, {entity: 'RelTest', relations: ['customFields.user', 'customFields.vessel'], trackChanges: true,
                model: {fields: [{name: 'id', type: 'String'}, {name: 'userIds'}, {name: 'customFields'}]}});

            await store.load();
            assert.equal(store.get('1').customFields.user.name, 'Bob');
            store.get('1').set({customFields: {...store.get('1').customFields, qty: 2}});
            // user 9 cannot be read (null): an edit of qty keeps the id, a changed user is sent
            assert.equal(store.get('2').customFields.user, null);
            store.get('2').set({customFields: {...store.get('2').customFields, qty: 2}});
            store.get('3').set({customFields: {...store.get('3').customFields, user: '1'}});
            await store.save();
            assert.deepEqual(updates, [{1: {customFields: {user: '2', vesselId: '3', qty: 2}},
                2: {customFields: {user: '9', qty: 2}}, 3: {customFields: {user: '1', qty: 1}}}]);
            assert.deepEqual(relations.toIds('Group', 'users', [{id: '1', name: 'Ann'}, '2']), ['1', '2']);
            // saved: user 1 is the server's now, clearing it again is sent as null
            store.get('3').set({customFields: {...store.get('3').customFields, user: null}});
            await store.save();
            assert.deepEqual(updates[1], {3: {customFields: {user: null, qty: 1}}});
            store.destroy()
        } finally {
            client.queryGet = queryGet;
            client.set      = set
        }
    });

    it('GO.detail.Panel shows a host record with its relations on a copy', async () => {
        const shown = [],
              panel = {
                  entityName    : 'RelTest',
                  relations     : ['creator'],
                  record        : null,
                  showRecord    : record => {shown.push(record); panel.record = record},
                  setRecord     : Panel.prototype.setRecord,
                  hideLoadMask  : Panel.prototype.hideLoadMask
              },
              host  = {id: '7', createdBy: 2, customFields: {x: 1}};

        panel.setRecord(host);
        assert.deepEqual(shown, [null], 'another record: none while the relations load');
        await new Promise(resolve => setTimeout(resolve, 0));

        assert.equal(shown[1].creator.name, 'Bob');
        assert.notEqual(shown[1], host);
        assert.equal(host.creator, undefined, 'the host record stays as it is');
        assert.notEqual(shown[1].customFields, host.customFields, 'a deep copy');
        assert.equal(panel.hostRecord, host);

        // a later setRecord() wins over a pending one
        panel.setRecord({id: '7', createdBy: 1});
        panel.setRecord(null);
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(shown.at(-1), null);
        assert.equal(panel.hostRecord, null)
    });
});
