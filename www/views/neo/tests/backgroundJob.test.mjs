// Run from www/views/neo: ../../node_modules/.bin/mocha tests/backgroundJob.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs'),
      {runBackgroundJob, waitForFinishedAlert, alertBlobId, dismissAlert} = await import('../src/data/backgroundJob.mjs');

const BLOB = 'a'.repeat(40);

/**
 * Replaces the client calls of backgroundJob.mjs: Alert/query returns the newest of `alerts`,
 * Alert queryGet returns `alerts` as they are at the time of the poll
 */
function mockClient(state) {
    const orig = {call: client.call, queryGet: client.queryGet, set: client.set, user: client.user};

    client.user     = {id: 7};
    client.call     = async (method, args) => {
        state.calls.push([method, args]);
        return method === 'Alert/query' ? {ids: state.alerts.map(a => a.id).sort((a, b) => b - a).slice(0, 1)} : state.start?.()
    };
    client.queryGet = async (entity, args) => (state.polls.push(args), state.onPoll?.(), {list: [...state.alerts]});
    client.set      = async (entity, args) => (state.calls.push([entity + '/set', args]), {});

    return () => Object.assign(client, orig)
}

describe('backgroundJob: export/import alerts', () => {
    let state, restore;

    beforeEach(() => {
        state   = {calls: [], polls: [], alerts: [{id: 3, entity: 'Module', data: {persistent: false, body: 'old export'}}]};
        restore = mockClient(state)
    });
    afterEach(() => restore());

    it('returns the finished alert of the job, not an older one or another module\'s alert', async () => {
        let poll = 0;
        state.onPoll = () => {
            poll++;
            if (poll === 1) {
                // the job started: its alert shows progress, a reminder arrives meanwhile
                state.alerts.push({id: 4, entity: 'Task', data: {persistent: false, body: 'reminder'}});
                state.alerts.push({id: 5, entity: 'Module', data: {progress: 10, persistent: true}});
            } else {
                state.alerts.find(a => a.id === 5).data = {persistent: false, body: `<a href="download.php?blob=${BLOB}">x</a>`};
            }
        };

        const seen  = [],
              alert = await runBackgroundJob(() => client.call('Contact/export', {background: true}), {interval: 1, onProgress: a => seen.push(a.data.progress)});

        assert.equal(alert.id, 5);
        assert.deepEqual(seen, [10], 'progress reported while the job ran');
        assert.equal(alertBlobId(alert), BLOB);
        assert.deepEqual(state.calls[0], ['Alert/query', {filter: {userId: 7}, sort: [{property: 'id', isAscending: false}], limit: 1}],
            'the newest alert of the user, taken before the job');
        assert.deepEqual(state.polls[0].filter, {userId: 7}, 'only the user\'s own alerts');
        assert.equal(state.calls[1][0], 'Contact/export', 'the newest alert id is taken before the job starts')
    });

    it('stays on the job\'s alert once it is seen, even while a newer finished converter alert is listed without it', async () => {
        let poll = 0, hidden = [];
        state.onPoll = () => {
            poll++;
            if (poll === 1) {
                state.alerts.push({id: 4, entity: 'Module', data: {progress: 50, persistent: true}});
            } else if (poll === 2) {
                // the job's alert is not in this answer, another job's finished one is
                hidden = state.alerts.splice(state.alerts.findIndex(a => a.id === 4), 1);
                state.alerts.push({id: 6, entity: 'Module', data: {persistent: false, body: 'other job'}});
            } else {
                state.alerts.push(...hidden.splice(0));
                state.alerts.find(a => a.id === 4).data = {persistent: false, body: 'mine'};
            }
        };

        const alert = await waitForFinishedAlert(3, {interval: 1});
        assert.equal(alert.data.body, 'mine')
    });

    it('of several new converter alerts the oldest is the job\'s, whatever order the server lists them in', async () => {
        state.onPoll = () => state.alerts.length === 1 && state.alerts.unshift(
            {id: 9, entity: 'Module', data: {persistent: false, body: 'later job'}},
            {id: 5, entity: 'Module', data: {persistent: false, body: 'mine'}});

        assert.equal((await waitForFinishedAlert(3, {interval: 1})).data.body, 'mine')
    });

    it('starts the next job only after the running one\'s alert finished', async () => {
        const order = [];
        let polls = 0;
        // the first job's alert shows progress for 3 polls, then finishes; the second's finishes at once
        state.onPoll = () => {
            polls++;
            if (polls === 1) {
                state.alerts.push({id: 4, entity: 'Module', data: {progress: 1, persistent: true}});
            } else if (polls === 4) {
                state.alerts.find(a => a.id === 4).data = {persistent: false, body: 'first'};
            } else if (polls > 4) {
                state.alerts.push({id: 5, entity: 'Module', data: {persistent: false, body: 'second'}});
            }
        };

        const first  = runBackgroundJob(async () => order.push('start 1'), {interval: 1, onProgress: () => order.push('progress 1')}),
              second = runBackgroundJob(async () => order.push('start 2'), {interval: 1});

        assert.equal((await first).data.body, 'first');
        assert.equal((await second).data.body, 'second');
        assert.deepEqual(order, ['start 1', 'progress 1', 'progress 1', 'progress 1', 'start 2'])
    });

    it('runs jobs one after the other, also after a job failed', async () => {
        const order = [];
        let n = 0, release;
        state.onPoll = () => state.alerts.push({id: 10 + n++, entity: 'Module', data: {persistent: false}});

        const failed = runBackgroundJob(async () => {
                  order.push('start 1');
                  await new Promise(resolve => release = resolve);
                  throw new Error('export refused')
              }, {interval: 1}),
              second = runBackgroundJob(async () => order.push('start 2'), {interval: 1});

        await new Promise(resolve => setTimeout(resolve, 20));
        assert.deepEqual(order, ['start 1'], 'the second waits while the first runs');

        release();
        await assert.rejects(failed, /export refused/);
        const alert = await second;
        assert.deepEqual(order, ['start 1', 'start 2']);
        assert.equal(alert.id, 10, 'the second job gets the alert created after it started')
    });

    it('gives up with "Timeout" when no alert finishes', async () => {
        state.alerts.push({id: 4, entity: 'Module', data: {progress: 1, persistent: true}});
        await assert.rejects(waitForFinishedAlert(3, {interval: 1, timeout: 20}), /Timeout/)
    });

    it('alertBlobId takes only a 40-hex blob id from the body, null for an export error', () => {
        assert.equal(alertBlobId({data: {body: `download.php?blob=${BLOB.toUpperCase()}`}}), BLOB.toUpperCase());
        assert.equal(alertBlobId({data: {body: 'Export error: no rights'}}), null);
        assert.equal(alertBlobId({data: {body: 'download.php?blob=abc'}}), null);
        assert.equal(alertBlobId(null), null)
    });

    it('dismissAlert destroys the alert and ignores a failure', async () => {
        await dismissAlert({id: 9});
        assert.deepEqual(state.calls.at(-1), ['Alert/set', {destroy: [9]}]);

        client.set = async () => {throw new Error('gone')};
        await dismissAlert({id: 9});
        await dismissAlert(null)
    });
});
