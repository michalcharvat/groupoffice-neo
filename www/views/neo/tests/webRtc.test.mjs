// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs');
const {default: WebRtc} = await import('../src/WebRtc.mjs');
const {default: Video}  = await import('../src/component/Video.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

/**
 * A fake main thread addon that records its calls; capture() answers with `answer` or waits for release()
 */
function fakeAddon() {
    const addon = {
        calls  : [],
        answer : {ok: true, audio: true, video: true},
        waiting: null,
        release(result) {
            const resolve = addon.waiting;
            addon.waiting = null;
            resolve(result)
        }
    };

    ['attach', 'detach', 'setTrackEnabled', 'stopAll'].forEach(name => {
        addon[name] = async args => {addon.calls.push([name, args]); return true}
    });

    addon.capture = args => {
        addon.calls.push(['capture', args]);
        return addon.answer ? Promise.resolve(addon.answer) : new Promise(resolve => {addon.waiting = resolve})
    };

    return addon
}

describe('GO.WebRtc', () => {
    let addon, importAddon, apps, workerOn, workerEvents, view, ended, offs;

    before(() => {
        // the helper subscribes the worker's events on its first capture
        workerOn     = Neo.currentWorker.on;
        workerEvents = {};
        Neo.currentWorker.on = (event, fn) => {(workerEvents[event] ??= []).push(fn)}
    });

    after(() => {
        Neo.currentWorker.on = workerOn
    });

    beforeEach(() => {
        addon = fakeAddon();
        Neo.ns('GO.main.addon', true).WebRtc = addon;
        importAddon = Neo.Main.importAddon;
        Neo.Main.importAddon = async () => {};
        view  = {id: 'view-1', listeners: [], addDomListeners(l) {this.listeners.push(l)}};
        apps  = Neo.apps;
        Neo.apps = {w1: {mainView: view}, w2: {mainView: {id: 'view-2', addDomListeners() {}}}};
        ended = [];
        offs  = [WebRtc.on('ended', data => ended.push(data))]
    });

    afterEach(() => {
        WebRtc.stop();
        offs.forEach(off => off());
        Neo.Main.importAddon = importAddon;
        Neo.apps = apps
    });

    const leave = windowId => (workerEvents.goWindowLeft || []).forEach(fn => fn({windowId}));

    it('captures in the owner window with the session token and the main view as receiver', async () => {
        const result = await WebRtc.capture({windowId: 'w1', audio: true, video: false}),
              [name, args] = addon.calls[0];

        assert.deepEqual(result, {ok: true, audio: true, video: true, token: WebRtc.token});
        assert.equal(name, 'capture');
        assert.equal(args.windowId, 'w1');
        assert.equal(args.receiverId, 'view-1');
        assert.equal(args.audio, true);
        assert.equal(args.video, false);
        assert.equal(args.token, WebRtc.token);
        assert.equal(WebRtc.ownerWindowId, 'w1');
        assert.equal(view.listeners.length, 1)
    });

    it('refuses a capture in another window while a session runs', async () => {
        await WebRtc.capture({windowId: 'w1'});

        assert.deepEqual(await WebRtc.capture({windowId: 'w2'}), {ok: false, code: 'busy'});
        assert.equal(WebRtc.ownerWindowId, 'w1')
    });

    it('a second capture in the owner window keeps the session and wires the view once', async () => {
        await WebRtc.capture({windowId: 'w1'});
        const token = WebRtc.token;
        await WebRtc.capture({windowId: 'w1', video: false});

        assert.equal(addon.calls[1][1].token, token);
        assert.equal(view.listeners.length, 1)
    });

    it('stop() stops the captures of the session once and fires ended', async () => {
        await WebRtc.capture({windowId: 'w1'});
        const token = WebRtc.token;

        WebRtc.stop();
        WebRtc.stop();

        const stops = addon.calls.filter(([name]) => name === 'stopAll');

        assert.equal(stops.length, 1);
        assert.deepEqual(stops[0][1], {token, windowId: 'w1'});
        assert.deepEqual(ended, [{reason: 'stopped', windowId: 'w1'}]);
        assert.equal(WebRtc.ownerWindowId, null);
        assert.equal(WebRtc.token, null)
    });

    for (const event of ['logout', 'userChanged']) {
        it(`${event} while the permission prompt is open ends the session; the late capture is aborted`, async () => {
            addon.answer = null;
            const pending = WebRtc.capture({windowId: 'w1'});
            await tick();

            client.fire(event, {});

            assert.deepEqual(ended, [{reason: event, windowId: 'w1'}]);
            assert.ok(addon.calls.some(([name]) => name === 'stopAll'));

            addon.release({ok: true, audio: true, video: true});
            assert.deepEqual(await pending, {ok: false, code: 'aborted'})
        })
    }

    it('the owner window leaving ends the session and still tells the window (a cancelled unload)', async () => {
        addon.answer = null;
        const pending = WebRtc.capture({windowId: 'w1'});
        await tick();

        leave('w2');
        assert.equal(ended.length, 0);

        leave('w1');
        assert.deepEqual(ended, [{reason: 'windowLeft', windowId: 'w1'}]);
        assert.ok(addon.calls.some(([name, args]) => name === 'stopAll' && args.windowId === 'w1'));

        addon.release({ok: true, audio: true, video: true});
        assert.deepEqual(await pending, {ok: false, code: 'aborted'});

        // neo's disconnect works the same
        addon.answer = {ok: true};
        await WebRtc.capture({windowId: 'w2'});
        workerEvents.disconnect.forEach(fn => fn({windowId: 'w2'}));
        assert.equal(WebRtc.ownerWindowId, null)
    });

    it('a late stop() of an old session leaves the new one running', async () => {
        const first = await WebRtc.capture({windowId: 'w1'});
        WebRtc.stop('stopped', first.token);
        const second = await WebRtc.capture({windowId: 'w1'});

        WebRtc.stop('stopped', first.token);
        assert.equal(WebRtc.ownerWindowId, 'w1');

        WebRtc.stop('stopped', second.token);
        assert.equal(WebRtc.ownerWindowId, null)
    });

    it('an overtaken first capture (aborted) does not end the session of the newer one', async () => {
        addon.answer = null;
        const first = WebRtc.capture({windowId: 'w1'});
        await tick();
        addon.answer = {ok: true, audio: true, video: false};
        const second = WebRtc.capture({windowId: 'w1', video: false});

        addon.release({ok: false, code: 'aborted'});
        assert.deepEqual(await first, {ok: false, code: 'aborted'});
        assert.equal(WebRtc.ownerWindowId, 'w1');
        assert.equal((await second).ok, true);
        assert.equal(ended.length, 0)
    });

    it('setTrackEnabled() is false while the addon is still loading', async () => {
        let release;
        delete Neo.ns('GO.main.addon').WebRtc;
        Neo.Main.importAddon = () => new Promise(resolve => {release = resolve});

        const pending = WebRtc.capture({windowId: 'w1'});
        assert.equal(await WebRtc.setTrackEnabled('audio', false), false);

        Neo.ns('GO.main.addon').WebRtc = addon;
        release();
        assert.equal((await pending).ok, true)
    });

    it('a failed first capture leaves no session and passes the code', async () => {
        addon.answer = {ok: false, code: 'denied'};

        assert.deepEqual(await WebRtc.capture({windowId: 'w1'}), {ok: false, code: 'denied'});
        assert.equal(WebRtc.ownerWindowId, null);
        assert.equal(ended[0].reason, 'failed')
    });

    it('a failed new capture keeps the running session', async () => {
        await WebRtc.capture({windowId: 'w1'});
        addon.answer = {ok: false, code: 'notFound'};

        assert.deepEqual(await WebRtc.capture({windowId: 'w1'}), {ok: false, code: 'notFound'});
        assert.equal(WebRtc.ownerWindowId, 'w1');
        assert.equal(ended.length, 0)
    });

    it('a window without a main view is gone', async () => {
        Neo.apps = {};

        assert.deepEqual(await WebRtc.capture({windowId: 'w1'}), {ok: false, code: 'ownerGone'});
        assert.equal(WebRtc.ownerWindowId, null);
        assert.ok(!addon.calls.some(([name]) => name === 'capture'))
    });

    it('a lost reply (window closed) ends the session', async () => {
        addon.capture = () => Promise.reject(new Error('port closed'));
        const error = console.error;
        console.error = () => {};

        try {
            assert.deepEqual(await WebRtc.capture({windowId: 'w1'}), {ok: false, code: 'ownerGone'})
        } finally {
            console.error = error
        }

        assert.equal(WebRtc.ownerWindowId, null);
        assert.equal(ended[0].reason, 'windowLeft')
    });

    it('fires addon events of the running session only', async () => {
        const events = [];
        offs.push(WebRtc.on('trackEnded', data => events.push(data)));

        await WebRtc.capture({windowId: 'w1'});
        const forward = view.listeners[0].webRtc,
              token   = WebRtc.token;

        forward({type: 'webRtc', event: 'trackEnded', token: token - 1, kind: 'video', path: []});
        WebRtc.onAddonEvent('w2', {event: 'trackEnded', token, kind: 'video'});
        forward({type: 'webRtc', event: 'trackEnded', token, kind: 'audio', path: [], id: 'view-1'});

        assert.deepEqual(events, [{kind: 'audio'}]);

        // a listener that throws does not stop the others
        const error = console.error;
        console.error = () => {};
        offs.push(WebRtc.on('trackEnded', () => {throw new Error('x')}));
        offs.push(WebRtc.on('trackEnded', data => events.push(data)));

        try {
            forward({event: 'trackEnded', token, kind: 'video'})
        } finally {
            console.error = error
        }

        assert.equal(events.length, 3)
    });

    it('setTrackEnabled() goes to the session, false without one', async () => {
        assert.equal(await WebRtc.setTrackEnabled('audio', false), false);

        await WebRtc.capture({windowId: 'w1'});
        assert.equal(await WebRtc.setTrackEnabled('audio', false), true);

        const [name, args] = addon.calls.at(-1);

        assert.equal(name, 'setTrackEnabled');
        assert.deepEqual(args, {token: WebRtc.token, kind: 'audio', enabled: false, windowId: 'w1'})
    });

    it('errorText() has a text for every code', () => {
        const texts = ['insecure', 'noMediaDevices', 'denied', 'notFound', 'inUse', 'failed'].map(code => WebRtc.errorText(code));

        assert.ok(texts.every(text => typeof text === 'string' && text.length));
        assert.equal(new Set(texts).size, texts.length);
        assert.equal(WebRtc.errorText('aborted'), WebRtc.errorText('failed'))
    });
});

describe('GO.component.Video', () => {
    let addon, importAddon, videos = [];

    beforeEach(() => {
        addon = fakeAddon();
        Neo.ns('GO.main.addon', true).WebRtc = addon;
        importAddon = Neo.Main.importAddon;
        Neo.Main.importAddon = async () => {}
    });

    afterEach(() => {
        Neo.Main.importAddon = importAddon;
        videos.forEach(v => v.isDestroyed || v.destroy());
        videos = []
    });

    function create(config) {
        const video = Neo.create(Video, {appName: 'test', windowId: 1, ...config});
        videos.push(video);
        return video
    }

    it('renders a muted, mirrored inline video', () => {
        const video = create({stream: 'local', muted: true, mirror: true, pip: true});

        assert.equal(video.vdom.tag, 'video');
        assert.equal(video.vdom.autoplay, true);
        assert.equal(video.vdom.playsinline, true);
        assert.equal(video.vdom.muted, true);
        assert.ok(video.cls.includes('go-video-mirror'));
        assert.ok(video.cls.includes('go-video-pip'))
    });

    it('attaches the stream key when mounted and detaches when unmounted', async () => {
        const video = create({stream: 'local', pip: true});

        video.mounted = true;
        await tick();

        assert.deepEqual(addon.calls[0], ['attach', {id: video.id, key: 'local', pip: true, token: addon.calls[0][1].token, windowId: 1}]);

        video.mounted = false;
        await tick();

        assert.deepEqual(addon.calls[1], ['detach', {id: video.id, windowId: 1}])
    });

    it('attaches again on a new stream key, detaches on none', async () => {
        const video = create({stream: 'local'});

        video.mounted = true;
        await tick();
        video.stream = 'peer-7';
        await tick();

        assert.equal(addon.calls[1][0], 'attach');
        assert.equal(addon.calls[1][1].key, 'peer-7');

        video.stream = null;
        await tick();

        assert.deepEqual(addon.calls.at(-1), ['detach', {id: video.id, windowId: 1}])
    });

    it('an attach that ends after the unmount is taken back with its token', async () => {
        const video = create({stream: 'local'});
        let release;

        Neo.Main.importAddon = () => new Promise(resolve => {release = resolve});
        video.mounted = true;
        await tick();
        video.mounted = false;
        release();
        await tick();

        assert.equal(addon.calls.length, 0);

        // the addon answered after a re-mount: the old mount's element is detached by token
        Neo.Main.importAddon = async () => {};
        addon.attach = async args => {addon.calls.push(['attach', args]); video.mounted = false; return true};
        video.mounted = true;
        await tick();
        await tick();

        const detach = addon.calls.find(([name, args]) => name === 'detach' && args.token !== undefined);

        assert.ok(detach);
        assert.equal(detach[1].token, addon.calls[0][1].token)
    });

    it('destroy detaches', async () => {
        const video = create({stream: 'local'});

        video.mounted = true;
        await tick();
        video.destroy();

        assert.equal(addon.calls.at(-1)[0], 'detach')
    });
});
