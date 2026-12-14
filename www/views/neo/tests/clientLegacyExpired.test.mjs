// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.jmap.Client: a legacy controller answers an expired session with 200 + redirectToLogin
// (AbstractController catches AccessDenied), not 401: it must still fire 'unauthorized'.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs');

describe('GO.jmap.Client legacy expired session', () => {
    let fetchBefore;

    beforeEach(() => fetchBefore = globalThis.fetch);
    afterEach(() => globalThis.fetch = fetchBefore);

    const answer = body => globalThis.fetch = async () => ({status: 200, ok: true, text: async () => JSON.stringify(body)});

    it('fires unauthorized on redirectToLogin, not on a plain access denied', async () => {
        let fired = 0;
        const off = client.on('unauthorized', () => fired++);

        try {
            answer({success: false, feedback: 'Access denied', redirectToLogin: true});
            await assert.rejects(client.legacy('email/account/checkUnseen'), /Not authenticated/);
            assert.equal(fired, 1);

            answer({success: false, feedback: 'Access denied', redirectToLogin: false});
            await assert.rejects(client.legacy('email/account/checkUnseen'), /Access denied/);
            assert.equal(fired, 1)
        } finally {
            off()
        }
    });
});

describe('GO.jmap.Client legacyText expired session', () => {
    let fetchBefore;

    beforeEach(() => fetchBefore = globalThis.fetch);
    afterEach(() => globalThis.fetch = fetchBefore);

    it('rejects an expired session, returns other text, and fires unauthorized once per session', async () => {
        let fired = 0;
        const off = client.on('unauthorized', () => fired++);

        try {
            globalThis.fetch = async () => ({status: 200, ok: true, text: async () => '<rss/>'});
            assert.equal(await client.legacyText('summary/rssFeed/proxy'), '<rss/>');

            globalThis.fetch = async () => ({status: 200, ok: true, text: async () =>
                JSON.stringify({feedback: 'Access denied', success: false, redirectToLogin: true})});
            await assert.rejects(client.legacyText('summary/rssFeed/proxy'), /Not authenticated/);
            // the first test already fired it for this session
            assert.equal(fired, 0)
        } finally {
            off()
        }
    });
});
