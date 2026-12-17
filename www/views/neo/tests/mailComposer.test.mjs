// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// showComposer() (go.showComposer): the e-mail module's composer or the desktop mail program (mailto:).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}                  = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry}          = await import('../src/ModuleRegistry.mjs'),
      {showComposer, mailtoUrl, mailto}  = await import('../src/Mail.mjs');

describe('showComposer()', () => {
    const owner = {appName: 'test', windowId: 'w1'};
    let opened, composed, desktop, saved, toasts;

    beforeEach(() => {
        saved    = {call: client.call, legacy: client.legacy, user: client.user, main: Neo.Main, toast: Neo.toast};
        opened   = [];
        composed = [];
        toasts   = [];
        desktop  = false;
        client.user  = {id: 7};
        client.call  = async (method, args) => {
            assert.equal(method, 'User/get');
            assert.deepEqual(args.ids, [7]);
            return {list: [{id: 7, emailSettings: {use_desktop_composer: desktop}}]}
        };
        Neo.Main  = {windowOpen: async cfg => (opened.push(cfg), true)};
        Neo.toast = cfg => toasts.push(cfg);
        ModuleRegistry.register({name: 'mailtest', showComposer: async cfg => (composed.push(cfg), {id: 'composer'})})
    });

    afterEach(() => {
        ModuleRegistry.unregister('mailtest');
        Object.assign(client, {call: saved.call, legacy: saved.legacy, user: saved.user});
        Neo.Main  = saved.main;
        Neo.toast = saved.toast
    });

    it('opens the e-mail composer with a named single address', async () => {
        const win = await showComposer({...owner, to: 'john@example.com', name: 'John', subject: 'Hi'});

        assert.deepEqual(win, {id: 'composer'});
        assert.deepEqual(composed[0].values, {to: [{name: 'John', email: 'john@example.com'}], subject: 'Hi', body: ''});
        assert.equal(opened.length, 0)
    });

    it('keeps an address list as text and passes values, links and loadUrl unchanged', async () => {
        await showComposer({...owner, to: 'a@x.org, b@x.org', name: 'Ignored'});
        assert.equal(composed[0].values.to, 'a@x.org, b@x.org');

        const values = {to: 'c@x.org', cc: 'd@x.org'}, links = [{entity: 'Contact', entityId: 5}];

        await showComposer({...owner, values, links, loadUrl: 'files/file/emailDownloadLink'});
        assert.equal(composed[1].values, values);
        assert.equal(composed[1].links, links);
        assert.equal(composed[1].loadUrl, 'files/file/emailDownloadLink')
    });

    it('uses mailto: when the user chose the desktop composer', async () => {
        desktop = true;

        const win = await showComposer({...owner, to: 'john@example.com', name: 'John', subject: 'Hi there', body: 'a&b'});

        assert.equal(win, null);
        assert.equal(composed.length, 0);
        assert.deepEqual(opened, [{url: 'mailto:%22John%22%20%3Cjohn@example.com%3E?subject=Hi%20there&body=a%26b', windowId: 'w1', windowName: 'go-mailto'}])
    });

    it('uses mailto: without an e-mail module, taking to/cc/bcc/subject/body from values', async () => {
        ModuleRegistry.unregister('mailtest');

        await showComposer({...owner, values: {to: [{name: 'A', email: 'a@x.org'}, 'b@x.org'], cc: 'c@x.org', bcc: ['d@x.org'], subject: 'S', body: 'B'}});

        assert.equal(opened[0].url, 'mailto:a@x.org,b@x.org?cc=c%40x.org&bcc=d%40x.org&subject=S&body=B')
    });

    it('loads loadUrl as plain text without a template for mailto:', async () => {
        desktop = true;
        let legacy;
        client.legacy = async (route, params) => (legacy = {route, params}, {data: {to: 'x@y.org', subject: 'File', plainbody: 'link'}});

        await showComposer({...owner, loadUrl: 'files/file/emailDownloadLink', loadParams: {ids: '[1]'}});

        assert.deepEqual(legacy, {route: 'files/file/emailDownloadLink', params: {ids: '[1]', content_type: 'plain', template_id: 0}});
        assert.equal(opened[0].url, 'mailto:x@y.org?subject=File&body=link')
    });

    it('opens the composer when emailSettings is unknown (no e-mail module on the server) or nobody is logged in', async () => {
        client.call = async () => {
            throw new Error('Unknown property emailSettings')
        };
        await showComposer({...owner, to: 'a@x.org'});
        client.user = null;
        await showComposer({...owner, to: 'b@x.org'});

        assert.deepEqual(composed.map(c => c.values.to), ['a@x.org', 'b@x.org'])
    });

    it('shows an error toast when the composer fails, and returns null', async () => {
        ModuleRegistry.get('mailtest').showComposer = async () => {
            throw new Error('Composer broke')
        };
        const errorLog = console.error;
        console.error = () => {};

        try {
            assert.equal(await showComposer({...owner, to: 'a@x.org'}), null)
        } finally {
            console.error = errorLog
        }

        assert.equal(toasts.length, 1);
        assert.equal(toasts[0].msg, 'Composer broke');
        assert.equal(toasts[0].windowId, 'w1')
    });

    it('mailto() reports a blocked window', async () => {
        Neo.Main = {windowOpen: async () => false};
        assert.equal(await mailto(owner, {to: 'a@x.org'}), false)
    });
});

describe('mailtoUrl()', () => {
    it('quotes the display name of a single address and escapes its quotes', () => {
        assert.equal(mailtoUrl({to: 'a@x.org', name: 'Doe, "J"'}), 'mailto:%22Doe,%20%5C%22J%5C%22%22%20%3Ca@x.org%3E')
    });

    it('leaves out the name for several addresses and empty parts of the query', () => {
        assert.equal(mailtoUrl({to: ['a@x.org', 'b@x.org'], name: 'N', subject: '', cc: null}), 'mailto:a@x.org,b@x.org');
        assert.equal(mailtoUrl({}), 'mailto:')
    });
});
