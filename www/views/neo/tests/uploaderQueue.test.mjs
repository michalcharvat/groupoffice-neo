// Run from www/views/neo: ../../node_modules/.bin/mocha tests/uploaderQueue.test.mjs
// GO.jmap.Uploader (ExtJS go.Uploader): the size limit, the concurrency limit of the queue, abort, and the
// per-window list the upload panel shows ("Failed" for a failed upload, Uploader.js "Upload failed").
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs'),
      {Uploader}        = await import('../src/jmap/Uploader.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('GO.jmap.Uploader queue', () => {
    let orig, uploader, pending;

    beforeEach(() => {
        orig     = {upload: client.upload, session: client.session};
        pending  = [];
        client.session = {userId: 1, capabilities: {maxSizeUpload: 1000, maxConcurrentUpload: 2}};
        // an upload the test settles itself; the abort signal rejects it like fetch() does
        client.upload  = (file, {signal}) => new Promise((resolve, reject) => {
            pending.push({file, resolve, reject});
            signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        });
        uploader = new Uploader();
        uploader.panelClass = null
    });
    afterEach(() => {
        uploader.destroy();
        Object.assign(client, orig)
    });

    it('refuses a file over the server\'s maxSizeUpload without sending it', async () => {
        await assert.rejects(uploader.upload({name: 'big.iso', size: 1001}), /^Error: big\.iso: File size exceeds the maximum of /);
        assert.equal(pending.length, 0)
    });

    it('runs at most maxConcurrentUpload uploads; the next starts when one ends', async () => {
        const files    = ['a', 'b', 'c'].map(name => ({name, size: 1})),
              promises = files.map(file => uploader.upload(file));

        await tick();
        assert.deepEqual(pending.map(p => p.file.name), ['a', 'b']);

        pending[0].resolve({blobId: 'x', name: 'stored-name'});
        assert.deepEqual(await promises[0], {blobId: 'x', name: 'a'}, 'the blob gets the name of the file chosen');
        await tick();
        assert.deepEqual(pending.map(p => p.file.name), ['a', 'b', 'c']);

        pending[1].resolve({blobId: 'y'});
        pending[2].resolve({blobId: 'z'});
        await Promise.all(promises)
    });

    it('lists the window\'s uploads with their status until all ended; abortAll() stops them', async () => {
        client.session.capabilities.maxConcurrentUpload = 4;

        const owner = {windowId: 7, appName: 'test'},
              a     = uploader.upload({name: 'a', size: 1}, {component: owner}),
              b     = uploader.upload({name: 'b', size: 1}, {component: owner}),
              c     = uploader.upload({name: 'c', size: 1}, {component: owner}),
              other = uploader.upload({name: 'd', size: 1}, {component: {windowId: 9, appName: 'test'}});

        await tick();
        pending[0].reject(new Error('disk full'));
        await assert.rejects(a, /disk full/);
        assert.deepEqual(uploader.getItems(7).map(i => i.status), ['failed', 'uploading', 'uploading']);

        uploader.abortAll(7);
        await assert.rejects(b, {name: 'AbortError'});
        await assert.rejects(c, {name: 'AbortError'});
        assert.deepEqual(uploader.getItems(7), [], 'the batch is gone once nothing runs');

        assert.deepEqual(uploader.getItems(9).map(i => [i.name, i.status]), [['d', 'uploading']], 'another window keeps its upload');
        pending[3].resolve({blobId: 'd'});
        assert.equal((await other).blobId, 'd')
    });

    it('abort(id) of a queued upload never sends it', async () => {
        const owner = {windowId: 8, appName: 'test'};
        client.session.capabilities.maxConcurrentUpload = 1;

        const first  = uploader.upload({name: 'a', size: 1}, {component: owner}),
              queued = uploader.upload({name: 'b', size: 1}, {component: owner});

        uploader.abort(uploader.getItems(8)[1].id);
        await assert.rejects(queued, {name: 'AbortError'});
        assert.ok(Uploader.isAbort(await queued.catch(e => e)));

        pending[0].resolve({blobId: 'x'});
        await first;
        await tick();
        assert.deepEqual(pending.map(p => p.file.name), ['a'])
    });

    it('uploadMany() returns the uploaded blobs, reports a failure and keeps quiet about an abort', async () => {
        const errors = [],
              error  = console.error;
        console.error = e => errors.push(e.message);

        try {
            const many = uploader.uploadMany([{name: 'ok', size: 1}, {name: 'bad', size: 1}, {name: 'huge', size: 5000}]);
            await tick();
            pending[0].resolve({blobId: 'x'});
            pending[1].reject(new DOMException('aborted', 'AbortError'));

            assert.deepEqual(await many, [{blobId: 'x', name: 'ok'}]);
            assert.equal(errors.length, 1);
            assert.match(errors[0], /^huge: File size exceeds/)
        } finally {
            console.error = error
        }
    });

    it('a logout aborts what was chosen under the account', async () => {
        const upload = uploader.upload({name: 'a', size: 1});
        await tick();
        // Client.logout() drops the session, then fires `logout`
        client.session = null;
        client.fire('logout');
        await assert.rejects(upload, {name: 'AbortError'})
    });
});

describe('GO.jmap.Uploader progress panel', () => {
    let orig, uploader, pending, panels;

    class FakePanel {
        constructor(config) {
            Object.assign(this, config, {refreshes: 0});
            panels.push(this)
        }
        initVnode() {}
        refresh() {this.refreshes++}
        destroy() {this.isDestroyed = true}
    }

    beforeEach(() => {
        orig    = {upload: client.upload, session: client.session, create: Neo.create};
        pending = [];
        panels  = [];
        client.session = {userId: 1, capabilities: {}};
        client.upload  = (file, {onProgress}) => new Promise((resolve, reject) => pending.push({resolve, reject, onProgress}));
        Neo.create     = (cls, config) => cls === FakePanel ? new FakePanel(config) : orig.create(cls, config);
        uploader = new Uploader();
        Object.assign(uploader, {panelClass: FakePanel, showDelay: 20, hideDelay: 20})
    });
    afterEach(() => {
        uploader.destroy();
        Object.assign(client, {upload: orig.upload, session: orig.session});
        Neo.create = orig.create
    });

    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

    it('a fast upload never shows the panel', async () => {
        const upload = uploader.upload({name: 'a', size: 1}, {component: {windowId: 1, appName: 'test'}});
        await tick();
        pending[0].resolve({blobId: 'x'});
        await upload;
        await wait(40);
        assert.equal(panels.length, 0)
    });

    it('a slow upload shows the panel in the window that started it, refreshes on progress, closes after the end', async () => {
        const upload = uploader.upload({name: 'a', size: 10}, {component: {windowId: 3, appName: 'test'}});
        await wait(40);
        assert.equal(panels.length, 1);
        assert.deepEqual([panels[0].windowId, panels[0].appName, panels[0].uploader], [3, 'test', uploader]);

        pending[0].onProgress(5);
        assert.equal(uploader.getItems(3)[0].loaded, 5);
        await wait(150);
        assert.ok(panels[0].refreshes >= 1, 'the progress reaches the panel');

        pending[0].resolve({blobId: 'x'});
        await upload;
        assert.equal(uploader.getItems(3)[0].loaded, 10, 'done shows 100 %');
        assert.equal(panels[0].isDestroyed, undefined, 'stays a moment at 100 %');
        await wait(40);
        assert.equal(panels[0].isDestroyed, true);
        assert.deepEqual(uploader.getItems(3), [])
    });
});

describe('GO.jmap.Client upload() (upload.php)', () => {
    let origXhr, origSession, xhrs;

    class FakeXhr {
        constructor() {
            this.listeners = {};
            this.headers   = {};
            this.upload    = {listeners: {}, addEventListener(name, fn) {this.listeners[name] = fn}};
            xhrs.push(this)
        }
        open(method, url) {Object.assign(this, {method, url})}
        uploadEvent(name, event) {this.upload.listeners[name]?.(event)}
        setRequestHeader(name, value) {this.headers[name] = value}
        addEventListener(name, fn) {(this.listeners[name] ??= []).push(fn)}
        send(body) {this.body = body}
        abort() {this.emit('abort'); this.emit('loadend')}
        emit(name) {(this.listeners[name] || []).forEach(fn => fn())}
        answer(status, responseText, statusText = '') {
            Object.assign(this, {status, responseText, statusText});
            this.emit('load');
            this.emit('loadend')
        }
    }

    beforeEach(() => {
        xhrs        = [];
        origXhr     = globalThis.XMLHttpRequest;
        origSession = client.session;
        globalThis.XMLHttpRequest = FakeXhr
    });
    afterEach(() => {
        globalThis.XMLHttpRequest = origXhr;
        client.session = origSession
    });

    it('posts the file with its name (RFC 5987) and type, reports progress and resolves the blob', async () => {
        const progress = [],
              file     = {name: 'café.txt', type: 'text/plain', size: 4, lastModified: 1700000000000},
              upload   = client.upload(file, {onProgress: (loaded, total) => progress.push([loaded, total])});

        const xhr = xhrs[0];
        assert.equal(xhr.method, 'POST');
        assert.match(xhr.url, /upload\.php$/);
        assert.equal(xhr.headers['X-File-Name'], "UTF-8''caf%C3%A9.txt");
        assert.equal(xhr.headers['Content-Type'], 'text/plain');
        assert.equal(xhr.headers['X-File-LastModified'], '1700000000');
        assert.equal(xhr.body, file);

        xhr.uploadEvent('progress', {loaded: 2, lengthComputable: false});
        xhr.answer(201, '{"blobId":"abc","size":4}');

        assert.deepEqual(await upload, {blobId: 'abc', size: 4});
        assert.deepEqual(progress, [[2, 4]], 'without a computable length the file size is the total')
    });

    it('a refused upload says why: the server\'s error, else the status', async () => {
        const tooBig = client.upload({name: 'a', size: 1});
        xhrs[0].answer(413, '{"error":"File exceeds maximum size of 10 bytes"}');
        await assert.rejects(tooBig, /^Error: Upload failed: File exceeds maximum size of 10 bytes$/);

        const html = client.upload({name: 'a', size: 1});
        xhrs[1].answer(500, '<b>Fatal error</b>', 'Internal Server Error');
        await assert.rejects(html, /^Error: Upload failed: 500 Internal Server Error$/);

        const offline = client.upload({name: 'a', size: 1});
        xhrs[2].emit('error');
        await assert.rejects(offline, /^Error: Upload failed$/)
    });

    it('the signal aborts a running upload, an aborted signal sends nothing', async () => {
        const controller = new AbortController(),
              upload     = client.upload({name: 'a', size: 1}, {signal: controller.signal});

        controller.abort();
        await assert.rejects(upload, {name: 'AbortError'});

        await assert.rejects(client.upload({name: 'b', size: 1}, {signal: controller.signal}), {name: 'AbortError'});
        assert.ok(xhrs.slice(1).every(xhr => xhr.url === undefined && xhr.body === undefined), 'never opened or sent')
    });
});
