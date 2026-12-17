// Run from www/views/neo: ../../node_modules/.bin/mocha tests/oauthConsentOverwrite.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: OAuthConsentDialog} = await import('../src/view/OAuthConsentDialog.mjs'),
      {default: OverwriteDialog}    = await import('../src/view/OverwriteDialog.mjs'),
      {default: ModuleRegistry}     = await import('../src/ModuleRegistry.mjs'),
      {default: client}             = await import('../src/jmap/Client.mjs');

const owner = {appName: 'test', windowId: 'w1'},
      // down() compares configs as they are: a cls array never matches
      byCls = (root, cls) => {
          const CM = Neo.manager.Component, todo = [...CM.getOwnedChildren(root)];

          while (todo.length) {
              const c = todo.shift();

              if (c.cls?.includes(cls)) return c;
              todo.push(...CM.getOwnedChildren(c))
          }
          return null
      },
      tick  = () => new Promise(r => setTimeout(r, 10));

describe('GO.view.OAuthConsentDialog', () => {
    let saved, posts, toasts, fetched, response, dialogs, postFails;

    beforeEach(() => {
        saved     = {fetch: globalThis.fetch, main: Neo.Main, toast: Neo.toast, ns: Neo.ns, create: Neo.create, error: console.error};
        posts     = [];
        toasts    = [];
        fetched   = [];
        dialogs   = [];
        postFails = false;
        response  = {status: 200, ok: true, json: async () => ({
            clientName  : 'Claude <script>',
            redirectHost: 'localhost:3000',
            requestId   : 'r1',
            scopes      : [{name: 'openid', description: 'Know who you are'}, {name: 'e2etest', description: 'Use <b>tools</b>'}]
        })};
        globalThis.fetch = async (url, opts) => (fetched.push([url, opts]), response);
        Neo.Main  = {importAddon: async () => {}};
        Neo.toast = cfg => toasts.push(cfg);
        Neo.ns    = (name, ...args) => name === 'GO.main.addon.PostForm'
            ? {post: async cfg => { if (postFails) throw new Error('offline'); posts.push(cfg) }}
            : saved.ns.call(Neo, name, ...args);
        Neo.create = (...args) => {
            const c = saved.create.apply(Neo, args);
            c?.className === 'GO.view.OAuthConsentDialog' && dialogs.push(c);
            return c
        };
        console.error = () => {}
    });

    afterEach(() => {
        ModuleRegistry.unregister('e2etest');
        dialogs.forEach(d => d.isDestroyed || d.destroy());
        Object.assign(Neo, {Main: saved.main, toast: saved.toast, ns: saved.ns, create: saved.create});
        globalThis.fetch = saved.fetch;
        console.error    = saved.error
    });

    const message = dialog => byCls(dialog, 'go-oauth-consent-message').html,
          button  = (dialog, ref) => dialog.getReference(ref);

    it('names the application, what it may do and where the user goes back, all escaped; Deny posts the decision', async () => {
        const dialog = await OAuthConsentDialog.open(owner);

        assert.equal(fetched[0][0], client.apiUrl + 'oauth.php/consent');
        assert.equal(fetched[0][1].credentials, 'same-origin');
        assert.equal(dialog.title, 'Connect Claude <script>', 'a title is text');
        assert.match(message(dialog), /<b>Claude &lt;script&gt;<\/b> wants to access your GroupOffice account\./);
        assert.match(message(dialog), /<li>Know who you are<\/li><li>Use &lt;b&gt;tools&lt;\/b&gt;<\/li>/);
        assert.match(message(dialog), /sent back to <b>localhost:3000<\/b>/);
        assert.doesNotMatch(message(dialog), /go-oauth-consent-warning/, 'no warning for a remote application');

        dialog.onKeyDownEscape();
        assert.ok(!dialog.isDestroyed, 'Escape does not close it: only a decision does');

        await button(dialog, 'denyButton').handler();
        assert.equal(posts.length, 1);
        assert.equal(posts[0].url, client.apiUrl + 'oauth.php/authorize');
        assert.equal(posts[0].target, '_self', 'the page follows the redirect to the application');
        assert.deepEqual(posts[0].fields, {requestId: 'r1', decision: 'deny', data: '{}', CSRFToken: client.csrfToken || ''},
            'with the session\'s CSRF token, without which the server refuses the decision');
        assert.equal(button(dialog, 'allowButton').disabled, true, 'once: the page is leaving');
        assert.equal(button(dialog, 'denyButton').disabled, true)
    });

    it('a module panel of a requested scope: Allow sends its data, a failing validate() keeps the dialog', async () => {
        let valid = false;

        ModuleRegistry.register({name: 'e2etest', oauthConsentPanels: {
            e2etest: async details => ({
                component: {ntype: 'component', cls: ['e2e-panel'], text: details.clientName},
                getData  : () => ({tools: ['a', 'b']}),
                validate : () => valid
            }),
            unrequested: async () => { throw new Error('not asked for') }
        }});

        const dialog = await OAuthConsentDialog.open(owner);

        assert.ok(byCls(dialog, 'e2e-panel'), 'the panel below the text');
        assert.equal(button(dialog, 'allowButton').disabled, false);

        await button(dialog, 'allowButton').handler();
        assert.equal(posts.length, 0, 'invalid: nothing posted');

        valid = true;
        await button(dialog, 'allowButton').handler();
        assert.equal(posts[0].fields.decision, 'approve');
        assert.deepEqual(JSON.parse(posts[0].fields.data), {e2etest: {tools: ['a', 'b']}})
    });

    it('a module panel that fails: the error is shown and only Deny is possible', async () => {
        ModuleRegistry.register({name: 'e2etest', oauthConsentPanels: {e2etest: async () => { throw new Error('panel broke') }}});

        const dialog = await OAuthConsentDialog.open(owner);

        assert.deepEqual(toasts.map(t => t.msg), ['panel broke']);
        assert.equal(button(dialog, 'allowButton').disabled, true);
        dialog.approve();
        await tick();
        assert.equal(posts.length, 0, 'Allow cannot post without the panel\'s data')
    });

    it('a failed post shows the error and enables the buttons again', async () => {
        const dialog = await OAuthConsentDialog.open(owner);

        postFails = true;
        await dialog.decide('deny', {});
        assert.deepEqual(toasts.map(t => t.msg), ['offline']);
        assert.equal(button(dialog, 'allowButton').disabled, false);
        assert.equal(button(dialog, 'denyButton').disabled, false)
    });

    it('an application on the user\'s own computer gets a warning', async () => {
        const details = await response.json();

        response = {status: 200, ok: true, json: async () => ({...details, localhostOnly: true})};

        const dialog = await OAuthConsentDialog.open(owner);

        assert.match(message(dialog), /<p class="go-oauth-consent-warning">This application runs on your own computer\. Only allow it if you started it yourself\.<\/p>/)
    });

    it('an expired request (404) says so, another failure shows its status; no dialog', async () => {
        response = {status: 404, ok: false};
        assert.equal(await OAuthConsentDialog.open(owner), null);
        assert.deepEqual(toasts.map(t => t.msg), ['The authorization request expired. Please connect the application again.']);

        response = {status: 500, ok: false, statusText: 'Internal Server Error'};
        assert.equal(await OAuthConsentDialog.open(owner), false);
        assert.equal(toasts[1].msg, 'Internal Server Error');
        assert.equal(dialogs.length, 0)
    });
});

describe('GO.view.OverwriteDialog', () => {
    const create = Neo.create;
    let dialog;

    beforeEach(() => Neo.create = (...args) => (dialog = create.apply(Neo, args)));
    afterEach(() => Neo.create = create);

    const press = text => {
        const button = dialog.down({ntype: 'button', text});
        button.handler.call(button)
    };

    for (const [text, answer] of [['Yes', 'yes'], ['Yes to all', 'yestoall'], ['No', 'no'], ['No to all', 'notoall'], ['Cancel', null]]) {
        it(`ask(): "${text}" answers ${answer}`, async () => {
            const result = OverwriteDialog.ask({...owner, file: 'docs/report.pdf'});

            assert.equal(byCls(dialog, 'go-confirm-message').text, "Do you wish to overwrite the file 'docs/report.pdf'?");
            press(text);
            assert.equal(await result, answer)
        });
    }

    it('lists the files that were not stored, as text', async () => {
        const result = OverwriteDialog.ask({...owner, file: 'a.txt', failed: ['<img src=x>', 'b.txt']}),
              failed = dialog.getReference('failed');

        assert.equal(failed.vdom.cn[0].text, 'These files were not stored (no permission, or an error):');
        assert.deepEqual(failed.vdom.cn[1].cn, [{tag: 'li', text: '<img src=x>'}, {tag: 'li', text: 'b.txt'}]);
        dialog.close();
        assert.equal(await result, null, 'closed: cancelled')
    });
});
