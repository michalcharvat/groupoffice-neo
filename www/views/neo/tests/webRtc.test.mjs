// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs');
const {default: WebRtc} = await import('../src/WebRtc.mjs');
const {default: Video}  = await import('../src/component/Video.mjs');
// The main thread addon imports DomAccess and DomEvents: their namespaces hold the App worker's remote proxies
// (set aside while they load), and they listen on the document and the window when created (a jsdom one).
const proxies    = {DomAccess: Neo.main?.DomAccess, DomEvents: Neo.main?.DomEvents},
      bootWindow = new JSDOM('').window,
      hadWindow  = 'window' in globalThis;
Object.keys(proxies).forEach(name => delete Neo.main?.[name]);
globalThis.document ??= bootWindow.document;
hadWindow || (globalThis.window = bootWindow);
const {default: Addon}  = await import('../src/main/addon/WebRtc.mjs');
hadWindow || delete globalThis.window;
Object.entries(proxies).forEach(([name, proxy]) => proxy ? (Neo.main[name] = proxy) : delete Neo.main[name]);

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

    ['attach', 'detach', 'setTrackEnabled', 'stopAll', 'createPeer', 'createOffer', 'createAnswer',
        'setRemoteDescription', 'addIceCandidate', 'closePeer', 'bindScreenShare'].forEach(name => {
        addon[name] = async args => {addon.calls.push([name, args]); return true}
    });

    addon.videoInputCount = async args => {addon.calls.push(['videoInputCount', args]); return 2};
    addon.switchCamera    = async args => {addon.calls.push(['switchCamera', args]); return {ok: true}};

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

    it('device and screen share calls go to the owner window with the session token; without a session they fail', async () => {
        assert.equal(await WebRtc.videoInputCount(), 0);
        assert.deepEqual(await WebRtc.switchCamera(), {ok: false, code: 'aborted'});
        assert.equal(await WebRtc.bindScreenShare('button-1'), false);
        assert.equal(addon.calls.length, 0);

        await WebRtc.capture({windowId: 'w1'});

        assert.equal(await WebRtc.videoInputCount(), 2);
        assert.deepEqual(await WebRtc.switchCamera(), {ok: true});
        assert.equal(await WebRtc.bindScreenShare('button-1'), true);
        assert.deepEqual(addon.calls.slice(1), [
            ['videoInputCount', {token: WebRtc.token, windowId: 'w1'}],
            ['switchCamera',    {token: WebRtc.token, windowId: 'w1'}],
            ['bindScreenShare', {token: WebRtc.token, windowId: 'w1', id: 'button-1'}]
        ])
    });

    it('peer calls go to the owner window with the session token; without a session they fail', async () => {
        assert.equal(await WebRtc.createPeer('7', []), false);
        assert.equal(await WebRtc.createOffer('7'), null);

        await WebRtc.capture({windowId: 'w1'});
        addon.createOffer = async () => 'v=0 offer';

        const token = WebRtc.token,
              ice   = [{urls: 'stun:stun.example.org'}];

        assert.equal(await WebRtc.createPeer(7, ice), true);
        assert.equal(await WebRtc.createOffer(7), 'v=0 offer');
        assert.equal(await WebRtc.setRemoteDescription(7, 'answer', 'v=0 answer'), true);
        assert.equal(await WebRtc.addIceCandidate(7, {candidate: 'c', sdpMid: '0', sdpMLineIndex: 0}), true);
        await WebRtc.closePeer(7);
        await WebRtc.closePeer();

        assert.deepEqual(addon.calls.slice(1), [
            ['createPeer', {key: '7', iceServers: ice, token, windowId: 'w1'}],
            ['setRemoteDescription', {key: '7', type: 'answer', sdp: 'v=0 answer', token, windowId: 'w1'}],
            ['addIceCandidate', {key: '7', candidate: {candidate: 'c', sdpMid: '0', sdpMLineIndex: 0}, token, windowId: 'w1'}],
            ['closePeer', {key: '7', token, windowId: 'w1'}],
            ['closePeer', {key: null, token, windowId: 'w1'}]
        ]);

        // the owner window went: the lost reply is a failure
        addon.createAnswer = () => Promise.reject(new Error('port closed'));
        assert.equal(await WebRtc.createAnswer(7), null)
    });

    it('a reply that comes after the session ended is dropped', async () => {
        await WebRtc.capture({windowId: 'w1'});
        let reply;
        addon.createOffer = () => new Promise(resolve => {reply = resolve});

        const offer = WebRtc.createOffer('7');
        await tick();
        WebRtc.stop();
        await WebRtc.capture({windowId: 'w1'});
        reply('v=0 old offer');

        assert.equal(await offer, null)
    });

    it('forwards the peer events of the session', async () => {
        const events = [];
        ['iceCandidate', 'track', 'connectionState'].forEach(e => offs.push(WebRtc.on(e, data => events.push([e, data]))));

        await WebRtc.capture({windowId: 'w1'});
        const forward = view.listeners[0].webRtc,
              token   = WebRtc.token,
              candidate = {candidate: 'c', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'u'};

        forward({type: 'webRtc', event: 'iceCandidate', token, key: '7', candidate, path: [], id: 'view-1'});
        forward({type: 'webRtc', event: 'connectionState', token, key: '7', state: 'connected', path: []});

        assert.deepEqual(events, [['iceCandidate', {key: '7', candidate}], ['connectionState', {key: '7', state: 'connected'}]])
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

/**
 * A fake RTCPeerConnection: descriptions resolve at once, added candidates are recorded
 */
class FakePeerConnection {
    static all = []

    constructor(config) {
        this.config = config;
        this.tracks = [];
        this.senders = [];
        this.added  = [];
        this.closed = false;
        this.listeners = {};
        this.remoteDescription = null;
        this.localDescription  = null;
        this.connectionState   = 'new';
        FakePeerConnection.all.push(this)
    }

    addEventListener(type, fn) {(this.listeners[type] ??= []).push(fn)}
    emit(type, e = {}) {(this.listeners[type] || []).forEach(fn => fn(e))}
    addTrack(track, stream) {
        this.tracks.push(track);
        const sender = {track, replaceTrack: async next => {sender.track = next}};
        this.senders.push(sender);
        return sender
    }
    async createOffer()  {return {type: 'offer',  sdp: 'v=0 offer'}}
    async createAnswer() {
        if (!this.remoteDescription) throw new Error('no remote offer');
        return {type: 'answer', sdp: 'v=0 answer'}
    }
    async setLocalDescription(d)  {this.localDescription = d}
    async setRemoteDescription(d) {
        if (d.sdp === 'bad') throw new Error('bad sdp');
        await null;
        this.remoteDescription = d
    }
    async addIceCandidate(c) {this.added.push(c)}
    close() {this.closed = true}
}

describe('GO.main.addon.WebRtc peers', () => {
    let addon, sent, rtc, stream, error;
    const token = 5;

    before(() => {
        addon = Neo.create(Addon);
        rtc   = globalThis.RTCPeerConnection;
        globalThis.RTCPeerConnection = FakePeerConnection
    });

    after(() => {
        globalThis.RTCPeerConnection = rtc
    });

    beforeEach(() => {
        FakePeerConnection.all = [];
        sent   = [];
        stream = {getTracks: () => [{kind: 'audio', stop() {}}, {kind: 'video', stop() {}}]};
        Object.assign(addon, {token, receiverId: 'view-1', peers: Object.create(null), streams: Object.assign(Object.create(null), {local: stream}), videos: {}});
        addon.send = (t, event, data) => sent.push([t, event, data]);
        error = console.error;
        console.error = () => {}
    });

    afterEach(() => {
        console.error = error
    });

    it('opens a peer with the ICE servers as data and the local tracks; refuses another session or the local key', () => {
        const ice = [{urls: 'turn:turn.example.org', username: 'u', credential: 'p'}];

        assert.equal(addon.createPeer({token, key: '7', iceServers: ice}), true);

        const pc = FakePeerConnection.all[0];

        assert.deepEqual(pc.config, {iceServers: ice});
        assert.equal(pc.tracks.length, 2);
        assert.equal(addon.createPeer({token: token + 1, key: '8'}), false);
        assert.equal(addon.createPeer({token, key: 'local'}), false);

        // a key named like an Object property is just a key
        assert.equal(addon.createPeer({token, key: 'constructor'}), true);
        addon.closePeer({token, key: 'constructor'});

        // again with the same key: the old one is closed
        addon.createPeer({token, key: '7'});
        assert.equal(pc.closed, true);
        assert.equal(addon.peers['7'].pc, FakePeerConnection.all[2])
    });

    it('refuses a peer while the capture is not there (permission prompt open)', () => {
        delete addon.streams.local;
        assert.equal(addon.createPeer({token, key: '7'}), false)
    });

    it('an offer or a remote description still running when the peer closes resolves null / false', async () => {
        addon.createPeer({token, key: '7'});
        const pc = FakePeerConnection.all[0];
        // the browser never settles them after close()
        pc.createOffer = () => new Promise(() => {});
        pc.setRemoteDescription = () => new Promise(() => {});

        const offer  = addon.createOffer({token, key: '7'}),
              remote = addon.setRemoteDescription({token, key: '7', type: 'answer', sdp: 'v=0'});

        addon.closePeer({token, key: '7'});

        assert.equal(await offer, null);
        assert.equal(await remote, false)
    });

    it('keeps audio and video of different remote streams in one stream of the peer', () => {
        const added = [];
        globalThis.MediaStream = class {
            getTracks() {return added}
            addTrack(track) {added.push(track)}
        };

        try {
            addon.createPeer({token, key: '7'});
            const pc    = FakePeerConnection.all[0],
                  audio = {kind: 'audio'},
                  video = {kind: 'video'};

            pc.emit('track', {track: audio, streams: [{id: 's1'}]});
            const stream = addon.streams['7'];
            pc.emit('track', {track: video, streams: [{id: 's2'}]});

            assert.equal(addon.streams['7'], stream);
            assert.deepEqual(added, [audio, video])
        } finally {
            delete globalThis.MediaStream
        }
    });

    it('offer and answer go as SDP strings', async () => {
        addon.createPeer({token, key: 'a'});
        addon.createPeer({token, key: 'b'});

        const offer = await addon.createOffer({token, key: 'a'});

        assert.equal(offer, 'v=0 offer');
        assert.equal(await addon.createAnswer({token, key: 'b'}), null, 'no remote offer yet');
        assert.equal(await addon.setRemoteDescription({token, key: 'b', type: 'offer', sdp: offer}), true);
        assert.equal(await addon.createAnswer({token, key: 'b'}), 'v=0 answer');
        assert.equal(await addon.setRemoteDescription({token, key: 'a', type: 'pranswer', sdp: 'x'}), false);
        assert.equal(await addon.setRemoteDescription({token, key: 'a', type: 'answer', sdp: 'bad'}), false);
        assert.equal(await addon.createOffer({token: token + 1, key: 'a'}), null)
    });

    it('queues ICE candidates until the remote description, then adds them in order', async () => {
        addon.createPeer({token, key: '7'});
        const pc = FakePeerConnection.all[0],
              c1 = {candidate: 'c1', sdpMid: '0', sdpMLineIndex: 0},
              c2 = {candidate: 'c2', sdpMid: '0', sdpMLineIndex: 0},
              c3 = {candidate: 'c3', sdpMid: '1', sdpMLineIndex: 1};

        assert.equal(addon.addIceCandidate({token, key: '7', candidate: c1}), true);
        assert.equal(addon.addIceCandidate({token, key: '7', candidate: c2}), true);
        assert.equal(addon.addIceCandidate({token, key: '8', candidate: c1}), false, 'no such peer');
        assert.equal(addon.addIceCandidate({token, key: '7', candidate: null}), false);
        assert.deepEqual(pc.added, []);

        const remote = addon.setRemoteDescription({token, key: '7', type: 'offer', sdp: 'v=0'});
        // while it is being set: still queued
        addon.addIceCandidate({token, key: '7', candidate: c3});
        await remote;

        assert.deepEqual(pc.added, [c1, c2, c3]);
        assert.deepEqual(addon.peers['7'].queue, []);

        addon.addIceCandidate({token, key: '7', candidate: c1});
        assert.equal(pc.added.length, 4)
    });

    it('sends candidates as objects, tracks and connection states; nothing after the peer is closed', () => {
        addon.createPeer({token, key: '7'});
        const pc   = FakePeerConnection.all[0],
              init = {candidate: 'c1', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'u'},
              track  = {kind: 'video'},
              remote = {getTracks: () => [track], addTrack() {}};

        addon.streams['7'] = remote;
        pc.emit('icecandidate', {candidate: {toJSON: () => init}});
        pc.emit('icecandidate', {candidate: null});
        pc.emit('track', {track, streams: [remote]});
        pc.connectionState = 'connected';
        pc.emit('connectionstatechange');

        assert.deepEqual(sent, [
            [token, 'iceCandidate', {key: '7', candidate: init}],
            [token, 'track', {key: '7', kind: 'video'}],
            [token, 'connectionState', {key: '7', state: 'connected'}]
        ]);
        assert.equal(addon.streams['7'], remote);

        addon.closePeer({token, key: '7'});

        assert.equal(pc.closed, true);
        assert.equal(addon.streams['7'], undefined);

        pc.emit('connectionstatechange');
        assert.equal(sent.length, 3)
    });

    it('closePeer() of another session does nothing; without a key it closes all; stopAll() closes all', () => {
        addon.createPeer({token, key: 'a'});
        addon.createPeer({token, key: 'b'});

        addon.closePeer({token: token + 1, key: 'a'});
        assert.equal(FakePeerConnection.all[0].closed, false);

        addon.closePeer({token});
        assert.ok(FakePeerConnection.all.every(pc => pc.closed));
        assert.deepEqual(Object.keys(addon.peers), []);

        addon.createPeer({token, key: 'c'});
        addon.stopAll({token});
        assert.equal(FakePeerConnection.all[2].closed, true);
        assert.equal(addon.token, null)
    });
});

/**
 * A fake MediaStreamTrack: stop() fires no "ended", as in the browser; end() is the browser's own stop
 */
let trackCount = 0;

function fakeTrack(kind, deviceId = null) {
    const track = {
        id: 'track-' + ++trackCount, kind, enabled: true, stopped: false, listeners: [],
        stop() {track.stopped = true; track.readyState = 'ended'},
        getSettings: () => ({deviceId}),
        addEventListener(type, fn) {type === 'ended' && track.listeners.push(fn)},
        end() {track.stopped = true; track.readyState = 'ended'; track.listeners.forEach(fn => fn())}
    };
    return track
}

function fakeStream(tracks) {
    return {
        getTracks     : () => [...tracks],
        getVideoTracks: () => tracks.filter(track => track.kind === 'video'),
        getAudioTracks: () => tracks.filter(track => track.kind === 'audio'),
        addTrack      : track => tracks.push(track),
        removeTrack   : track => tracks.splice(tracks.indexOf(track), 1)
    }
}

describe('GO.main.addon.WebRtc devices and screen share', () => {
    let addon, sent, rtc, devices, camera, mic, local, media, error, warn;
    const token = 5;

    before(() => {
        addon = Neo.create(Addon);
        rtc   = globalThis.RTCPeerConnection;
        globalThis.RTCPeerConnection = FakePeerConnection;
        Object.defineProperty(globalThis.navigator, 'mediaDevices', {configurable: true, get: () => media})
    });

    after(() => {
        globalThis.RTCPeerConnection = rtc;
        delete globalThis.navigator.mediaDevices
    });

    beforeEach(() => {
        FakePeerConnection.all = [];
        sent    = [];
        devices = [{kind: 'audioinput', deviceId: 'mic'}, {kind: 'videoinput', deviceId: 'front'}, {kind: 'videoinput', deviceId: 'back'}];
        camera  = fakeTrack('video', 'front');
        mic     = fakeTrack('audio');
        local   = fakeStream([mic, camera]);
        media   = {
            opened : [],
            screen : null,
            enumerateDevices: async () => devices,
            getUserMedia    : async ({video}) => {
                media.opened.push(video.deviceId.exact);
                return fakeStream([fakeTrack('video', video.deviceId.exact)])
            },
            getDisplayMedia : () => media.screen ? Promise.resolve(media.screen) : Promise.reject(Object.assign(new Error('cancel'), {name: 'NotAllowedError'}))
        };
        Object.assign(addon, {token, receiverId: 'view-1', peers: Object.create(null), streams: Object.assign(Object.create(null), {local}),
            videos: {}, screen: null, screenRequest: null, shareButtons: {}, videoEnabled: true, switchRequest: null});
        addon.send = (t, event, data = {}) => sent.push([t, event, data]);
        error = console.error;
        warn  = console.warn;
        console.error = console.warn = () => {}
    });

    afterEach(() => {
        console.error = error;
        console.warn  = warn
    });

    const sender = i => FakePeerConnection.all[i].senders.find(s => s.track.kind === 'video'),
          peer   = key => addon.createPeer({token, key}),
          flush  = () => new Promise(resolve => setTimeout(resolve)),
          refuse = (i, keep) => sender(i).replaceTrack = async next => {
              if (next !== keep) throw new Error('refused');
              sender(i).track = next
          };

    it('counts the video inputs', async () => {
        assert.equal(await addon.videoInputCount(), 2);
        media = undefined;
        assert.equal(await addon.videoInputCount(), 0)
    });

    it('switches to the next camera, keeps camera off, replaces the track on every peer and stops the old one', async () => {
        peer('a');
        peer('b');
        addon.setTrackEnabled({token, kind: 'video', enabled: false});

        assert.deepEqual(await addon.switchCamera({token}), {ok: true});

        const next = local.getVideoTracks()[0];

        assert.deepEqual(media.opened, ['back']);
        assert.equal(next.getSettings().deviceId, 'back');
        assert.equal(next.enabled, false);
        assert.equal(camera.stopped, true);
        assert.equal(sender(0).track, next);
        assert.equal(sender(1).track, next);
        assert.equal(mic.stopped, false);

        // the last camera is followed by the first
        await addon.switchCamera({token});
        assert.deepEqual(media.opened, ['back', 'front'])
    });

    it('a phone that opens one camera at a time: stops the old one first and tries again', async () => {
        const open = media.getUserMedia;
        let first = true;
        media.getUserMedia = async constraints => {
            if (first) {
                first = false;
                assert.equal(camera.stopped, false);
                throw Object.assign(new Error('busy'), {name: 'NotReadableError'})
            }
            assert.equal(camera.stopped, true);
            return open(constraints)
        };

        assert.deepEqual(await addon.switchCamera({token}), {ok: true});
        assert.equal(local.getVideoTracks()[0].getSettings().deviceId, 'back')
    });

    it('does not switch with one camera, in another session, or when the session ended meanwhile', async () => {
        devices.pop();
        assert.deepEqual(await addon.switchCamera({token}), {ok: false, code: 'notFound'});
        devices.push({kind: 'videoinput', deviceId: 'back'});

        assert.equal((await addon.switchCamera({token: token + 1})).ok, false);

        const opened = addon.switchCamera({token});
        addon.stopAll({token});
        assert.deepEqual(await opened, {ok: false, code: 'aborted'});
        assert.equal(local.getVideoTracks()[0], camera)
    });

    it('shares the screen on every video sender, new peers and the preview, keeps camera off, reverts on the browser stop', async () => {
        const preview = document.createElement('video');
        preview.id   = 'preview-1';
        preview.play = async () => {};
        document.body.appendChild(preview);
        addon.attach({id: 'preview-1', key: 'local'});
        assert.equal(preview.srcObject, local);
        assert.equal(preview.hasAttribute('data-screen'), false);

        peer('a');
        addon.setTrackEnabled({token, kind: 'video', enabled: false});

        const screen = fakeTrack('video');
        media.screen = fakeStream([screen]);

        await addon.toggleScreenShare(token);

        assert.equal(preview.srcObject, media.screen, 'the preview shows the screen');
        assert.equal(preview.hasAttribute('data-screen'), true, 'not mirrored');
        assert.equal(sender(0).track, screen);
        assert.equal(screen.enabled, false);
        assert.equal(addon.activeVideo(), screen);

        peer('b');
        assert.equal(sender(1).track, screen, 'a new peer gets the screen');

        // the camera toggle covers the screen
        assert.equal(addon.setTrackEnabled({token, kind: 'video', enabled: true}), true);
        assert.equal(screen.enabled, true);

        // a camera switch while sharing changes the camera, not what is sent
        await addon.switchCamera({token});
        assert.equal(sender(0).track, screen);

        screen.end();
        await flush();

        const cameraNow = local.getVideoTracks()[0];
        assert.equal(preview.srcObject, local, 'the preview shows the camera again');
        assert.equal(preview.hasAttribute('data-screen'), false, 'mirrored again');
        preview.remove();
        assert.equal(sender(0).track, cameraNow);
        assert.equal(sender(1).track, cameraNow);
        assert.equal(cameraNow.enabled, true);
        assert.deepEqual(sent.map(([, event, data]) => [event, data]), [
            ['screenShareStarted', {trackId: screen.id}],
            ['screenShareEnded', {trackId: screen.id, reason: 'ended'}]
        ])
    });

    it('the second click stops sharing; stopAll() stops the screen', async () => {
        peer('a');
        const screen = fakeTrack('video');
        media.screen = fakeStream([screen]);

        await addon.toggleScreenShare(token);
        await addon.toggleScreenShare(token);

        assert.equal(screen.stopped, true);
        assert.equal(sender(0).track, camera);
        assert.deepEqual(sent.at(-1), [token, 'screenShareEnded', {trackId: screen.id, reason: 'stopped'}]);

        const again = fakeTrack('video');
        media.screen = fakeStream([again]);
        await addon.toggleScreenShare(token);
        addon.stopAll({token});
        assert.equal(again.stopped, true);
        assert.equal(addon.screen, null)
    });

    it('a cancelled picker changes nothing; a picker that resolves after the session ended is stopped', async () => {
        peer('a');
        await addon.toggleScreenShare(token);

        assert.equal(sender(0).track, camera);
        assert.equal(addon.screen, null);
        assert.deepEqual(sent, [[token, 'screenShareFailed', {code: 'denied'}]]);

        let resolve;
        const screen = fakeTrack('video');
        media.getDisplayMedia = () => new Promise(r => resolve = r);

        const shared = addon.toggleScreenShare(token);
        addon.stopAll({token});
        resolve(fakeStream([screen]));
        await shared;

        assert.equal(screen.stopped, true);
        assert.equal(addon.screen, null);
        assert.equal(sent.length, 1)
    });

    it('a hang up while the devices are listed opens no camera; the next session can switch at once', async () => {
        let list;
        media.enumerateDevices = () => new Promise(resolve => list = resolve);

        const old = addon.switchCamera({token});
        addon.stopAll({token});

        // the next session
        const next = fakeStream([fakeTrack('video', 'front')]);
        Object.assign(addon, {token: token + 1, streams: Object.assign(Object.create(null), {local: next})});
        media.enumerateDevices = async () => devices;
        assert.deepEqual(await addon.switchCamera({token: token + 1}), {ok: true});

        list(devices);
        assert.deepEqual(await old, {ok: false, code: 'aborted'});
        assert.deepEqual(media.opened, ['back'], 'only the new session opened a camera')
    });

    it('a sender that refuses the screen: back to the camera on every peer, screenShareFailed', async () => {
        peer('a');
        peer('b');
        sender(1).replaceTrack = async next => {
            if (next !== camera) throw new Error('refused');
        };
        const screen = fakeTrack('video');
        media.screen = fakeStream([screen]);

        await addon.toggleScreenShare(token);

        assert.equal(addon.screen, null);
        assert.equal(screen.stopped, true);
        assert.equal(sender(0).track, camera);
        assert.deepEqual(sent, [[token, 'screenShareFailed', {code: 'failed'}]])
    });

    it('a peer refusing the new camera: the old one comes back on every peer and in the preview', async () => {
        peer('a');
        peer('b');
        refuse(1, camera);

        assert.deepEqual(await addon.switchCamera({token}), {ok: false, code: 'failed', failed: ['b']});

        assert.equal(local.getVideoTracks()[0], camera);
        assert.equal(local.getVideoTracks().length, 1);
        assert.equal(camera.stopped, false);
        assert.equal(sender(0).track, camera);
        assert.equal(sender(1).track, camera)
    });

    it('a peer refusing the new camera after the old one was closed (one camera at a time): the new one stays, the peer is reported', async () => {
        const open = media.getUserMedia;
        let first = true;
        media.getUserMedia = async constraints => {
            if (first) {
                first = false;
                throw Object.assign(new Error('busy'), {name: 'NotReadableError'})
            }
            return open(constraints)
        };
        peer('a');
        peer('b');
        refuse(1, camera);

        assert.deepEqual(await addon.switchCamera({token}), {ok: true, failed: ['b']});

        const next = local.getVideoTracks()[0];
        assert.equal(next.getSettings().deviceId, 'back');
        assert.equal(next.stopped, false);
        assert.equal(sender(0).track, next)
    });

    it('a hang up while the peers take the new camera stops both cameras', async () => {
        peer('a');
        let release;
        sender(0).replaceTrack = () => new Promise(resolve => release = resolve);

        const switched = addon.switchCamera({token});
        await flush();
        const next    = local.getVideoTracks().find(track => track !== camera),
              request = addon.switchRequest;

        assert.equal(request.old, camera, 'held while the peers switch');
        addon.stopAll({token});
        release();

        assert.deepEqual(await switched, {ok: false, code: 'aborted'});
        assert.equal(request.old, null, 'the settled switch lets the old camera go');
        assert.equal(next.stopped, true);
        assert.equal(camera.stopped, true)
    });

    it('a peer refusing the camera when sharing stops: the screen stops anyway, screenShareEnded reports the peer', async () => {
        peer('a');
        peer('b');
        const screen = fakeTrack('video');
        media.screen = fakeStream([screen]);
        await addon.toggleScreenShare(token);

        refuse(1, screen);
        await addon.toggleScreenShare(token);

        assert.equal(screen.stopped, true);
        assert.equal(addon.screen, null);
        assert.equal(sender(0).track, camera);
        assert.deepEqual(sent.at(-1), [token, 'screenShareEnded', {trackId: screen.id, reason: 'stopped', failed: ['b']}])
    });

    it('a peer closing while its sender switches neither blocks nor rolls back the others', async () => {
        peer('a');
        peer('b');
        peer('c');
        // b never settles (the browser drops it on close), c rejects once closed
        sender(1).replaceTrack = () => new Promise(() => {});
        let rejectC;
        sender(2).replaceTrack = () => new Promise((resolve, reject) => rejectC = reject);
        const screen = fakeTrack('video');
        media.screen = fakeStream([screen]);

        const shared = addon.toggleScreenShare(token);
        await flush();
        addon.closePeer({token, key: 'b'});
        addon.closePeer({token, key: 'c'});
        rejectC(new Error('closed'));
        await shared;

        assert.equal(addon.screen?.track, screen);
        assert.equal(sender(0).track, screen);
        assert.deepEqual(sent, [[token, 'screenShareStarted', {trackId: screen.id}]]);

        // the same for a camera switch
        peer('d');
        await addon.toggleScreenShare(token);
        sender(3).replaceTrack = () => new Promise(() => {});
        const switched = addon.switchCamera({token});
        await flush();
        addon.closePeer({token, key: 'd'});
        assert.deepEqual(await switched, {ok: true})
    });

    it('camera off while the peers still take the new camera also turns off the old one, also after going back to it', async () => {
        peer('a');
        let reject;
        sender(0).replaceTrack = () => new Promise((resolve, r) => reject = r);

        const switched = addon.switchCamera({token});
        await flush();
        addon.setTrackEnabled({token, kind: 'video', enabled: false});
        assert.equal(camera.enabled, false, 'the peer still sends the old camera');

        reject(new Error('refused'));
        sender(0).replaceTrack = async next => {sender(0).track = next};
        assert.deepEqual(await switched, {ok: false, code: 'failed', failed: ['a']});
        assert.equal(local.getVideoTracks()[0], camera);
        assert.equal(camera.enabled, false)
    });

    it('going back to the old camera reports the peers that refuse it as well', async () => {
        peer('a');
        peer('b');
        sender(0).replaceTrack = async next => {
            if (next === camera) throw new Error('refused');
            sender(0).track = next
        };
        refuse(1, camera);

        assert.deepEqual(await addon.switchCamera({token}), {ok: false, code: 'failed', failed: ['b', 'a']})
    });

    it('a refusing peer that closes before the others finish does not roll back the screen', async () => {
        peer('a');
        peer('b');
        sender(0).replaceTrack = async () => {throw new Error('refused')};
        let release;
        sender(1).replaceTrack = next => new Promise(resolve => release = () => {sender(1).track = next; resolve()});
        const screen = fakeTrack('video');
        media.screen = fakeStream([screen]);

        const shared = addon.toggleScreenShare(token);
        await flush();
        addon.closePeer({token, key: 'a'});
        release();
        await shared;

        assert.equal(addon.screen?.track, screen);
        assert.deepEqual(sent, [[token, 'screenShareStarted', {trackId: screen.id}]])
    });

    it('a switch while sharing asks no peer: a peer refusing the screen does not fail it', async () => {
        peer('a');
        const screen = fakeTrack('video');
        media.screen = fakeStream([screen]);
        await addon.toggleScreenShare(token);
        sender(0).replaceTrack = async () => {throw new Error('refused')};

        assert.deepEqual(await addon.switchCamera({token}), {ok: true});
        assert.equal(camera.stopped, true)
    });

    it('an old camera that already ended (a failed earlier switch) is not restored', async () => {
        peer('a');
        camera.readyState = 'ended';
        refuse(0, camera);

        assert.deepEqual(await addon.switchCamera({token}), {ok: true, failed: ['a']});
        assert.equal(local.getVideoTracks()[0].getSettings().deviceId, 'back')
    });

    it('a new camera that ends while the peers take it: back to the old one, no trackEnded', async () => {
        peer('a');
        let release;
        sender(0).replaceTrack = next => new Promise(resolve => release = () => {sender(0).track = next; resolve()});

        const switched = addon.switchCamera({token});
        await flush();
        const next = local.getVideoTracks().find(track => track !== camera);
        next.end();
        assert.deepEqual(sent, [], 'held back while the old camera may come back');
        sender(0).replaceTrack = async track => {sender(0).track = track};
        release();

        assert.deepEqual(await switched, {ok: false, code: 'failed', failed: []});
        assert.equal(local.getVideoTracks()[0], camera);
        assert.equal(sender(0).track, camera);
        assert.deepEqual(sent, [])
    });

    it('a new camera that ends after the old one was closed (one camera at a time) fails the switch, one trackEnded', async () => {
        const open = media.getUserMedia;
        let first = true, release;
        media.getUserMedia = async constraints => {
            if (first) {
                first = false;
                throw Object.assign(new Error('busy'), {name: 'NotReadableError'})
            }
            return open(constraints)
        };
        peer('a');
        sender(0).replaceTrack = () => new Promise(resolve => release = resolve);

        const switched = addon.switchCamera({token});
        await flush();
        local.getVideoTracks()[0].end();
        release();

        assert.deepEqual(await switched, {ok: false, code: 'failed'});
        assert.deepEqual(sent, [[token, 'trackEnded', {kind: 'video'}]]);

        // after the switch the listener reports on its own
        sent.length = 0;
        local.getVideoTracks()[0].listeners.forEach(fn => fn());
        assert.deepEqual(sent, [[token, 'trackEnded', {kind: 'video'}]])
    });

    it('an audio-only call: refuses sharing before the picker when no peer has a video sender', async () => {
        local.removeTrack(camera);
        peer('a');
        let calls = 0;
        media.getDisplayMedia = () => {calls++; return Promise.resolve(fakeStream([fakeTrack('video')]))};

        await addon.toggleScreenShare(token);

        assert.equal(calls, 0);
        assert.equal(addon.screen, null);
        assert.deepEqual(sent, [[token, 'screenShareFailed', {code: 'noVideo'}]])
    });

    it('an audio-only call: the first peer joining while the picker is open fails the share', async () => {
        local.removeTrack(camera);
        const screen = fakeTrack('video');
        let pick;
        media.getDisplayMedia = () => new Promise(resolve => pick = resolve);

        const shared = addon.toggleScreenShare(token);
        peer('a');
        pick(fakeStream([screen]));
        await shared;

        assert.equal(screen.stopped, true);
        assert.equal(addon.screen, null);
        assert.equal(addon.screenRequest, null);
        assert.deepEqual(sent, [[token, 'screenShareFailed', {code: 'noVideo'}]])
    });

    it('an audio-only call: camera off without a video track does not turn off a later screen share', async () => {
        local.removeTrack(camera);
        assert.equal(addon.setTrackEnabled({token, kind: 'video', enabled: false}), false);

        const screen = fakeTrack('video');
        media.screen = fakeStream([screen]);
        await addon.toggleScreenShare(token);

        assert.equal(screen.enabled, true)
    });

    it('a camera closed by a failed switch (one camera at a time) is reported once, not again on the next try', async () => {
        media.getUserMedia = async () => {throw Object.assign(new Error('busy'), {name: 'NotReadableError'})};

        assert.equal((await addon.switchCamera({token})).code, 'inUse');
        assert.equal((await addon.switchCamera({token})).code, 'inUse');
        assert.deepEqual(sent, [[token, 'trackEnded', {kind: 'video'}]])
    });

    it('an audio-only call: screenShareStarted reports the peers without a video sender', async () => {
        local.removeTrack(camera);
        peer('a');
        // a peer that joins while the screen is shared gets a video sender
        addon.screen = {stream: fakeStream([]), track: fakeTrack('video')};
        peer('b');
        addon.screen = null;
        media.screen = fakeStream([fakeTrack('video')]);

        await addon.toggleScreenShare(token);

        const screen = media.screen.getVideoTracks()[0];
        assert.equal(sender(1).track, screen);
        assert.deepEqual(sent, [[token, 'screenShareStarted', {trackId: screen.id, failed: ['a']}]])
    });

    it('a share that ends before it was announced sends its own trackId, also after a newer share started', async () => {
        peer('a');
        const pending = [];
        sender(0).replaceTrack = next => new Promise(resolve => pending.push(() => {sender(0).track = next; resolve()}));
        const first = fakeTrack('video');
        media.screen = fakeStream([first]);

        const sharing = addon.toggleScreenShare(token);
        await flush();
        // the browser's stop while the peers still take the screen: its end waits for the camera on the peer
        first.end();
        assert.equal(pending.length, 2);

        const second = fakeTrack('video');
        media.screen = fakeStream([second]);
        sender(0).replaceTrack = async next => {sender(0).track = next};
        await addon.toggleScreenShare(token);
        pending.forEach(release => release());
        await sharing;
        await flush();

        assert.deepEqual(sent.map(([, event, data]) => [event, data]), [
            ['screenShareStarted', {trackId: second.id}],
            ['screenShareEnded', {trackId: first.id, reason: 'ended'}]
        ]);
        assert.notEqual(first.id, second.id)
    });

    it('the old camera ending while it is switched out sends no trackEnded', async () => {
        const secure = globalThis.isSecureContext;
        globalThis.isSecureContext = true;
        const old = fakeTrack('video', 'front');
        media.getUserMedia = async ({video}) => fakeStream(video === true ? [old] : [fakeTrack('video', video.deviceId.exact)]);

        try {
            await addon.capture({token, receiverId: 'view-1'});
            peer('a');
            let release;
            sender(0).replaceTrack = () => new Promise(resolve => release = resolve);

            const switched = addon.switchCamera({token});
            await flush();
            old.end();
            release();

            assert.deepEqual(await switched, {ok: true});
            assert.deepEqual(sent, [])
        } finally {
            globalThis.isSecureContext = secure
        }
    });

    it('a camera-off session that ended: overlapping captures of the next session start with the camera on', async () => {
        const secure = globalThis.isSecureContext;
        globalThis.isSecureContext = true;
        const opened = [];
        media.getUserMedia = () => new Promise(resolve => opened.push(resolve));

        try {
            addon.setTrackEnabled({token, kind: 'video', enabled: false});
            addon.stopAll({token});

            const first  = addon.capture({token: token + 1, receiverId: 'view-1'}),
                  second = addon.capture({token: token + 1, receiverId: 'view-1'});
            const video  = fakeTrack('video');

            opened[0](fakeStream([fakeTrack('video')]));
            opened[1](fakeStream([fakeTrack('audio'), video]));

            assert.deepEqual(await first, {ok: false, code: 'aborted'});
            assert.equal((await second).ok, true);
            assert.equal(video.enabled, true)
        } finally {
            globalThis.isSecureContext = secure
        }
    });

    it('a bound button calls getDisplayMedia() in the click itself, also for a click on its icon', () => {
        const button = document.createElement('button'),
              icon   = document.createElement('span');
        let calls = 0;

        button.id = 'share-1';
        button.appendChild(icon);
        document.body.appendChild(button);
        let toggles = 0;
        media.getDisplayMedia = () => {calls++; return new Promise(() => {})};
        // a second document listener would toggle twice per click; the second call starts no capture (one runs)
        addon.toggleScreenShare = function(...args) {
            toggles++;
            return Object.getPrototypeOf(this).toggleScreenShare.apply(this, args)
        };

        try {
            assert.equal(addon.bindScreenShare({token: token + 1, id: 'share-1'}), false);
            assert.equal(addon.bindScreenShare({token, id: 'share-1'}), true);

            icon.dispatchEvent(new document.defaultView.MouseEvent('click', {bubbles: true}));
            assert.equal(calls, 1, 'called synchronously in the click');

            // a binding of an ended session does nothing
            addon.stopAll({token});
            addon.token = token;
            button.click();
            assert.equal(calls, 1);
            assert.equal(addon.onShareClick, null, 'stopAll() removes the document listener');

            // the next session binds again, with one listener
            addon.streams.local = local;
            assert.equal(addon.bindScreenShare({token, id: 'share-1'}), true);
            button.click();
            assert.equal(calls, 2);
            assert.equal(toggles, 2, 'one toggle per click');
            addon.stopAll({token})
        } finally {
            delete addon.toggleScreenShare;
            button.remove()
        }
    });
});

describe('GO.dev.demo.WebRtc', () => {
    it('a second Start while the first runs is ignored: the first creates the peers', async () => {
        const {default: Demo} = await import('../src/dev/demo/WebRtc.mjs'),
              names   = ['capture', 'videoInputCount', 'bindScreenShare', 'createPeer', 'createOffer', 'createAnswer', 'setRemoteDescription', 'on'],
              saved   = Object.fromEntries(names.map(name => [name, Object.getOwnPropertyDescriptor(WebRtc, name)])),
              peers   = [],
              logs    = [];
        let counted,
            captures = 0;

        Object.defineProperty(WebRtc, 'token', {configurable: true, value: 7});
        Object.assign(WebRtc, {
            on                  : () => () => {},
            bindScreenShare     : async () => true,
            // the second click comes while the first start counts the cameras
            videoInputCount     : () => new Promise(resolve => counted = resolve),
            createPeer          : async key => peers.push(key),
            createOffer         : async () => 'offer',
            createAnswer        : async () => 'answer',
            setRemoteDescription: async () => true
        });

        const me = {starting: false, token: null, offs: [], windowId: 'w1', id: 'demo', log: text => logs.push(text)};
        Object.setPrototypeOf(me, Demo.prototype);

        try {
            WebRtc.capture = async () => (captures++, {ok: true, token: 7});
            const first = me.start();
            await tick();
            await me.start();
            counted(1);
            await first;
            assert.equal(captures, 1);
            assert.deepEqual(peers, ['a', 'b']);
            assert.equal(me.starting, false)
        } finally {
            delete WebRtc.token;
            names.forEach(name => saved[name] ? Object.defineProperty(WebRtc, name, saved[name]) : delete WebRtc[name])
        }
    });
});
