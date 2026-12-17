// Run from www/views/neo: ../../node_modules/.bin/mocha tests/clientLogin.test.mjs
// GO.jmap.Client login and logout (ExtJS AuthenticationManager.js, User.js): the answers of api/auth.php the login
// form shows, the session load that fires `login` (event `authenticated`), and logout.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: shared} = await import('../src/jmap/Client.mjs');

// a Client of its own per test: a login replaces the tokens and states of the instance (the app's is a singleton)
let client;

const answer = (status, body, statusText = '') => async (url, init) => (answer.sent.push({url: String(url), init}),
    {status, ok: status < 300, statusText, json: async () => body});

describe('GO.jmap.Client login', () => {
    let orig;

    beforeEach(() => {
        orig   = {fetch: globalThis.fetch};
        client = new shared.constructor();
        answer.sent    = [];
        // no format properties: userFormat is shared by every test file of the run
        client.get     = async (entity, ids, properties) => {
            assert.equal(entity, 'User');
            assert.ok(['displayName', 'avatarId', 'dateFormat', 'timezone'].every(p => properties.includes(p)), 'the user with its formats');
            const user = {id: ids[0], username: 'u' + ids[0], displayName: 'User ' + ids[0], avatarId: 'av' + ids[0]};
            return [Object.fromEntries(Object.entries(user).filter(([name]) => properties.includes(name)))]
        };
        client.call    = async method => {
            assert.equal(method, 'core/Webclient/getState');
            return {state: {grid: '{}'}, installedModules: [{name: 'notes'}]}
        }
    });
    afterEach(() => globalThis.fetch = orig.fetch);

    it('201: the session and its user are loaded before `login` fires; the tokens stay out of the session', async () => {
        const fired = [];
        const off   = client.on('login', session => fired.push({session, user: client.user}));

        globalThis.fetch = answer(201, {userId: 5, accessToken: 'secret', CSRFToken: 'csrf', securityToken: 'sec'});

        try {
            assert.deepEqual(await client.login('u5', 'pw', true), {success: true});
        } finally {
            off()
        }

        assert.match(answer.sent[0].url, /api\/auth\.php$/);
        assert.equal(answer.sent[0].init.method, 'POST');
        assert.deepEqual(JSON.parse(answer.sent[0].init.body), {username: 'u5', password: 'pw', rememberLogin: true});
        assert.equal(fired.length, 1);
        assert.deepEqual([fired[0].user.username, fired[0].user.displayName, fired[0].user.avatarId], ['u5', 'User 5', 'av5'],
            'client.user is set when `login` fires');
        assert.deepEqual(fired[0].session.neoState, {grid: '{}'}, 'the stored client state comes with the session');
        assert.deepEqual(fired[0].session.installedModules, [{name: 'notes'}]);
        for (const key of ['accessToken', 'CSRFToken', 'securityToken']) {
            assert.equal(key in client.session, false, key + ' not kept in the session')
        }
        assert.equal(client.csrfToken, 'csrf')
    });

    it('a login as another user in the same worker fires `userChanged`', async () => {
        const changed = [];
        const off     = client.on('userChanged', s => changed.push(s.userId));

        try {
            globalThis.fetch = answer(201, {userId: 5});
            await client.login('u5', 'pw');
            globalThis.fetch = answer(201, {userId: 5});
            await client.login('u5', 'pw');
            assert.deepEqual(changed, [], 'the same user again');

            globalThis.fetch = answer(201, {userId: 6});
            await client.login('u6', 'pw');
            assert.deepEqual(changed, [6])
        } finally {
            off()
        }
    });

    it('2FA: a loginToken asks for the authenticators; their errors come back with it', async () => {
        globalThis.fetch = answer(200, {loginToken: 'tok', authenticators: ['otpauthenticator']});
        assert.deepEqual(await client.login('u', 'p'), {success: false, loginToken: 'tok', authenticators: ['otpauthenticator'], errors: null});

        const errors = {otpauthenticator: {otp_code: {code: 1, description: 'Invalid code'}}};
        globalThis.fetch = answer(400, {loginToken: 'tok', authenticators: ['otpauthenticator'], errors});
        assert.deepEqual(await client.authenticate('tok', {otpauthenticator: {otp_code: '000000'}}), {success: false, loginToken: 'tok', authenticators: ['otpauthenticator'], errors});
        assert.deepEqual([answer.sent.at(-1).url.endsWith('api/auth.php'), answer.sent.at(-1).init.method], [true, 'POST']);
        assert.deepEqual(JSON.parse(answer.sent.at(-1).init.body), {loginToken: 'tok', authenticators: {otpauthenticator: {otp_code: '000000'}}, rememberLogin: false})
    });

    it('a wrong password, maintenance mode and other refusals show a message', async () => {
        globalThis.fetch = answer(400, {validationErrors: {username: {}}});
        assert.deepEqual(await client.login('u', 'p'), {success: false, message: 'Wrong username or password.'});

        globalThis.fetch = answer(503, null);
        assert.match((await client.login('u', 'p')).message, /^Sorry, maintenance mode is enabled and you can't login right now/);

        globalThis.fetch = answer(500, null, 'Internal Server Error');
        assert.deepEqual(await client.login('u', 'p'), {success: false, message: 'Internal Server Error'});

        // HTTP/2 has no status text
        globalThis.fetch = answer(500, null);
        assert.deepEqual(await client.login('u', 'p'), {success: false, message: 'Login failed'});
        assert.equal(client.session, null, 'no session after a refused login')
    });

    it('logout drops the session and fires `logout`; a session gone already (401) is no error, a server error is', async () => {
        const fired = [];
        const off   = client.on('logout', () => fired.push(true));

        try {
            globalThis.fetch = answer(201, {userId: 5, CSRFToken: 'csrf'});
            await client.login('u5', 'pw');

            globalThis.fetch = answer(401, null);
            await client.logout();
            assert.deepEqual([answer.sent.at(-1).url.endsWith('api/auth.php'), answer.sent.at(-1).init.method], [true, 'DELETE']);
            assert.deepEqual([client.session, client.user, client.csrfToken, fired.length], [null, null, null, 1]);

            globalThis.fetch = answer(500, null, 'Internal Server Error');
            await assert.rejects(client.logout(), /Logout failed: 500/);
            assert.equal(fired.length, 1)
        } finally {
            off()
        }
    });
});

describe('GO.jmap.Client reloadAuthDomains() (go.login.DomainCombo.reloadDomains())', () => {
    let orig;

    beforeEach(() => {
        orig   = {fetch: globalThis.fetch};
        client = new shared.constructor()
    });
    afterEach(() => globalThis.fetch = orig.fetch);

    it('takes the domains into the session and fires `authDomains`; an older answer arriving last is ignored', async () => {
        const fired   = [],
              off     = client.on('authDomains', e => fired.push(e.domains)),
              answers = [];

        client.session   = {userId: 1, auth: {domains: ['old.example']}};
        globalThis.fetch = (url, init) => new Promise(resolve => answers.push(Object.assign(domains =>
            resolve({ok: true, status: 200, json: async () => ({auth: {domains}})}), {url: String(url), method: init.method})));

        try {
            const first  = client.reloadAuthDomains(),
                  second = client.reloadAuthDomains();

            assert.ok(answers.every(a => a.url.endsWith('api/jmap.php') && !a.method), 'GET api/jmap.php');
            answers[1](['new.example']);
            assert.deepEqual(await second, ['new.example']);
            answers[0](['old.example', 'removed.example']);
            assert.deepEqual(await first, ['old.example', 'removed.example'], 'the caller still gets its own answer');

            assert.deepEqual(fired, [['new.example']]);
            assert.deepEqual(client.session.auth.domains, ['new.example'], 'a removed domain does not come back')
        } finally {
            off()
        }
    });

    it('a server error rejects', async () => {
        globalThis.fetch = async () => ({ok: false, status: 500, statusText: '', json: async () => null});
        await assert.rejects(client.reloadAuthDomains(), /An error occurred on the webserver/)
    });
});
