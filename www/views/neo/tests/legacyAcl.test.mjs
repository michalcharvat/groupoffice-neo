// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}     = await import('../src/jmap/Client.mjs'),
      {loadAcl, saveAcl}    = await import('../src/permissions/legacyAcl.mjs');

describe('GO legacyAcl (core/aclGroup as a SharePanel value)', () => {
    let legacy, calls, response;

    before(() => {
        legacy        = client.legacy;
        client.legacy = async (route, params) => {
            calls.push({route, params});
            return response
        }
    });

    after(() => {
        client.legacy = legacy
    });

    beforeEach(() => {
        calls    = [];
        response = {}
    });

    it('loads the groups and levels and the manage permission', async () => {
        response = {results: [{id: 2, level: '10'}, {id: 3, level: 50}], manage_permission: 1};

        assert.deepEqual(await loadAcl(7), {value: {2: 10, 3: 50}, manage: true});
        assert.deepEqual(calls, [{route: 'core/aclGroup/selectedStore', params: {model_id: 7, limit: 0}}])
    });

    it('reports a read-only ACL without manage permission', async () => {
        response = {results: [{id: 2, level: 10}], manage_permission: 0};

        assert.deepEqual(await loadAcl(7), {value: {2: 10}, manage: false})
    });

    it('saves added groups per level, changed levels and removed groups', async () => {
        await saveAcl(7, {2: 10, 3: 30, 4: 10}, {2: 10, 3: 50, 4: null, 5: 30, 6: 30, 8: 10});

        assert.deepEqual(calls.map(c => [c.route, c.params]), [
            ['core/aclGroup/selectedStore', {model_id: 7, add: '[8]', addAttributes: '{"level":10}', limit: 1}],
            ['core/aclGroup/selectedStore', {model_id: 7, add: '[5,6]', addAttributes: '{"level":30}', limit: 1}],
            ['core/aclGroup/updateRecord', {model_id: 7, record: '{"id":3,"level":50}'}],
            ['core/aclGroup/selectedStore', {model_id: 7, delete_keys: '[4]', limit: 1}]
        ])
    });

    it('calls nothing when nothing changed', async () => {
        await saveAcl(7, {2: 10}, {2: 10});
        assert.equal(calls.length, 0)
    });

    it('throws the server feedback when a delete is refused', async () => {
        response = {deleteSuccess: false, deleteFeedback: 'Not allowed'};

        await assert.rejects(saveAcl(7, {4: 10}, {4: null}), /Not allowed/)
    });

    it('throws "Delete failed" when a refused delete has no feedback', async () => {
        response = {deleteSuccess: false};

        await assert.rejects(saveAcl(7, {4: 10}, {4: null}), /Delete failed/)
    });
});
