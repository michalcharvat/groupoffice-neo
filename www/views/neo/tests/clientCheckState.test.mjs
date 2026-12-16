// Run from www/views/neo: ../../node_modules/.bin/mocha tests/clientCheckState.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs');

describe('client.checkState() (pull to refresh)', () => {
    let call, server, events, off;

    before(() => {
        call        = client.call;
        client.call = async (method, args) => {
            const entity = method.split('/')[0];
            if (server[entity] instanceof Error) throw server[entity];
            return {state: server[entity], list: [], ids: args.ids}
        };
        off = client.on('stateChange', data => events.push(data))
    });

    after(() => {
        client.call = call;
        off()
    });

    beforeEach(() => events = []);

    it('fires no stateChange while the server state is the known one', async () => {
        server = {CheckNote: 's1'};
        await client.get('CheckNote', []);

        assert.deepEqual(await client.checkState(['CheckNote']), []);
        assert.equal(events.length, 0)
    });

    it('fires stateChange with the entity whose state moved, once', async () => {
        server = {CheckTask: 't1', CheckBook: 'b1'};
        await client.get('CheckTask', []);
        await client.get('CheckBook', []);
        server = {CheckTask: 't2', CheckBook: 'b1'};

        assert.deepEqual(await client.checkState(['CheckTask', 'CheckBook']), ['CheckTask']);
        assert.equal(events.length, 1);
        assert.deepEqual(events[0].changed, ['CheckTask']);

        assert.deepEqual(await client.checkState(['CheckTask']), [], 'the new state is the known one now');
        assert.equal(events.length, 1)
    });

    it('a type that fails does not hide the change of another; all failing rejects', async () => {
        server = {CheckEvent: 'e1'};
        await client.get('CheckEvent', []);
        server = {CheckEvent: 'e2', CheckForbidden: new Error('forbidden')};

        assert.deepEqual(await client.checkState(['CheckForbidden', 'CheckEvent']), ['CheckEvent']);

        server = {CheckEvent: new Error('offline'), CheckForbidden: new Error('offline')};
        await assert.rejects(client.checkState(['CheckForbidden', 'CheckEvent']), /offline/)
    })
});
