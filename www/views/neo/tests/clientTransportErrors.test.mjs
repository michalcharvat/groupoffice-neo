// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.jmap.Client: request timeout and translated transport errors (ExtJS Jmap.js:365-399, data/StoreTrait.js:52/76,
// legacy common.js:31-35 and data/JsonStore.js:100-127), and "Account disabled" at login (AuthenticationManager.js:99-101).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs');
const {notifyError}     = await import('../src/Notify.mjs');

const TIMEOUT     = /request timed out\. The server took too long to respond/,
      UNREACHABLE = /Failed to send the request to the server\. Please check your internet connection/,
      SERVER      = /An error occurred on the webserver\. Contact your system administrator/;

// a server that never answers: settles only when the request's signal aborts
const hang = async (url, init) => new Promise((resolve, reject) =>
    init.signal?.addEventListener('abort', () => reject(init.signal.reason), {once: true}));

describe('GO.jmap.Client transport errors', () => {
    let fetchBefore, timeoutBefore, warnBefore;

    beforeEach(() => {
        fetchBefore   = globalThis.fetch;
        timeoutBefore = client.timeout;
        warnBefore    = console.warn;
        console.warn  = () => {}
    });
    afterEach(() => {
        globalThis.fetch = fetchBefore;
        client.timeout   = timeoutBefore;
        console.warn     = warnBefore
    });

    it('waits 30 seconds by default, like ExtJS Ext.Ajax.timeout', () => {
        assert.equal(timeoutBefore, 30000)
    });

    it('a JMAP request the server does not answer rejects every call with the translated timeout', async () => {
        client.timeout   = 20;
        globalThis.fetch = hang;

        const results = await Promise.allSettled([client.call('A/get'), client.call('B/get')]);

        assert.deepEqual(results.map(r => r.status), ['rejected', 'rejected']);
        assert.match(results[0].reason.message, TIMEOUT);
        assert.equal(results[0].reason.title, 'Request error');
        assert.equal(results[0].reason.transport, true);
        // one error per request: the app shows it once
        assert.equal(results[0].reason, results[1].reason)
    });

    it('a timeout while the body is read is translated too', async () => {
        globalThis.fetch = async () => ({status: 200, ok: true, json: async () => {
            throw new DOMException('signal timed out', 'TimeoutError')
        }});

        await assert.rejects(client.call('A/get'), TIMEOUT)
    });

    it('an unreachable server (fetch TypeError) rejects with the translated connection message', async () => {
        globalThis.fetch = async () => {
            throw new TypeError('Failed to fetch')
        };

        await assert.rejects(client.call('A/get'), e => UNREACHABLE.test(e.message) && e.title === 'Request error' && e.cause.message === 'Failed to fetch');
        await assert.rejects(client.legacy('email/message/store'), UNREACHABLE)
    });

    it('a 5xx answer rejects with the translated server error, not "JMAP request failed: 500"', async () => {
        globalThis.fetch = async () => ({status: 500, ok: false, statusText: 'Internal Server Error', json: async () => ({})});

        await assert.rejects(client.call('A/get'), e => SERVER.test(e.message) && e.status === 500 && e.transport)
    });

    it('a legacy list with an HTTP error and no feedback gets the server error; its own feedback stays', async () => {
        globalThis.fetch = async () => ({status: 500, ok: false, statusText: 'Internal Server Error', text: async () => '<html>Fatal</html>'});
        await assert.rejects(client.legacy('email/message/store'), SERVER);
        await assert.rejects(client.legacyText('summary/rssFeed/proxy'), SERVER);

        globalThis.fetch = async () => ({status: 500, ok: false, text: async () => JSON.stringify({success: false, feedback: 'Mailbox not found'})});
        await assert.rejects(client.legacy('email/message/store'), /^Error: Mailbox not found$/);
        await assert.rejects(client.legacyText('summary/rssFeed/proxy'), /^Error: Mailbox not found$/)
    });

    it('a legacy request times out, a legacy upload (FormData) has no timeout', async () => {
        client.timeout = 20;
        const signals  = [];

        globalThis.fetch = async (url, init) => {
            signals.push(init.signal);
            return init.signal ? hang(url, init) : {status: 200, ok: true, text: async () => '{"success":true}'}
        };

        await assert.rejects(client.legacy('email/message/store', {limit: 10}), TIMEOUT);
        assert.deepEqual(await client.legacy('files/upload', new FormData()), {success: true});
        assert.equal(signals[1], undefined)
    });

    it('a timeout while a legacy or login body is read is translated too', async () => {
        const stalled = async () => {
            throw new DOMException('signal timed out', 'TimeoutError')
        };

        globalThis.fetch = async () => ({status: 200, ok: true, text: stalled, json: stalled});
        await assert.rejects(client.legacy('email/message/store'), TIMEOUT);
        await assert.rejects(client.legacyText('summary/rssFeed/proxy'), TIMEOUT);

        globalThis.fetch = async () => ({status: 201, ok: true, json: stalled});
        await assert.rejects(client.login('u', 'p'), TIMEOUT)
    });

    it('a legacy HTTP error with success false but no feedback gets the server error and keeps the response', async () => {
        globalThis.fetch = async () => ({status: 500, ok: false, text: async () => '{"success":false,"validationErrors":{}}'});

        await assert.rejects(client.legacy('email/message/store'), e => SERVER.test(e.message) && e.transport && e.response.success === false)
    });

    it('a legacy call can wait longer (classic GO.request timeout), 0: no timeout', async () => {
        client.timeout   = 20;
        globalThis.fetch = async (url, init) => {
            await new Promise(resolve => setTimeout(resolve, 60));
            return init.signal?.aborted ? Promise.reject(init.signal.reason) : {status: 200, ok: true, text: async () => '{"success":true}'}
        };

        await assert.rejects(client.legacy('files/folder/compress'), TIMEOUT);
        assert.deepEqual(await client.legacy('files/folder/compress', {}, {timeout: 300000}), {success: true});
        assert.deepEqual(await client.legacy('email/message/moveOld', {}, {timeout: 0}), {success: true})
    });

    it('the logged URL of a failed legacy request has no security token', async () => {
        const warned = [];
        console.warn     = (...args) => warned.push(args.join(' '));
        globalThis.fetch = async url => ({url, status: 500, ok: false, statusText: 'Internal Server Error', text: async () => ''});

        await assert.rejects(client.legacy('email/message/store'), SERVER);
        assert.ok(warned.length && warned.every(w => !w.includes('security_token')), warned.join('\n'))
    });

    it('a user abort (AbortError) is not turned into a transport error', async () => {
        globalThis.fetch = async () => {
            throw new DOMException('aborted', 'AbortError')
        };

        await assert.rejects(client.call('A/get'), e => e.name === 'AbortError' && !e.transport)
    });

    it('login: 403 says the account is disabled, with the reason when the status text carries one', async () => {
        globalThis.fetch = async () => ({status: 403, ok: false, statusText: 'Your account has been disabled.', json: async () => ({})});
        assert.deepEqual(await client.login('u', 'p'), {success: false, message: 'Account disabled: Your account has been disabled.'});

        // HTTP/2 has no status text
        globalThis.fetch = async () => ({status: 403, ok: false, statusText: '', json: async () => ({})});
        assert.deepEqual(await client.login('u', 'p'), {success: false, message: 'Account disabled'})
    });

    it('login: an unreachable server rejects with the translated connection message', async () => {
        globalThis.fetch = async () => {
            throw new TypeError('Failed to fetch')
        };

        await assert.rejects(client.login('u', 'p'), UNREACHABLE)
    });
});

describe('notifyError title', () => {
    let toastBefore, errorBefore;

    beforeEach(() => {
        toastBefore   = Neo.toast;
        errorBefore   = console.error;
        console.error = () => {}
    });
    afterEach(() => {
        Neo.toast     = toastBefore;
        console.error = errorBefore
    });

    it('shows a transport error under its own title "Request error", others under "Error"', () => {
        const shown = [];
        Neo.toast = config => shown.push(config);

        notifyError({appName: 'test', windowId: 1}, Object.assign(new Error('timed out'), {title: 'Request error'}));
        notifyError({appName: 'test', windowId: 1}, new Error('other'));

        assert.deepEqual(shown.map(s => [s.title, s.msg]), [['Request error', 'timed out'], ['Error', 'other']])
    });

    it('marks a shown error, so the app does not show it again when it is rethrown uncaught', () => {
        Neo.toast = () => {};
        const error = new Error('timed out');

        notifyError({appName: 'test', windowId: 1}, error);
        assert.equal(error.notified, true)
    });
});
