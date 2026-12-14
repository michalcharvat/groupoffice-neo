// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}          = await import('../src/jmap/Client.mjs'),
      {default: uploader}        = await import('../src/jmap/Uploader.mjs'),
      {default: OverwriteDialog} = await import('../src/view/OverwriteDialog.mjs'),
      {default: FilesPanel}      = await import('../src/detail/FilesPanel.mjs');

describe('OverwriteDialog.storeInFolder()', () => {
    const legacy = client.legacy, ask = OverwriteDialog.ask;

    afterEach(() => {
        client.legacy       = legacy;
        OverwriteDialog.ask = ask
    });

    /** Server where `existing` names collide; records every request's overwrite and blob name */
    function fakeServer(existing) {
        const calls = [];

        client.legacy = async (route, params) => {
            const [blob] = JSON.parse(params.blobs);
            calls.push(`${blob.name}:${params.overwrite}`);
            return params.overwrite === 'ask' && existing.includes(blob.name) ? {fileExists: blob.name} : {}
        };

        return calls
    }

    const owner = {appName: 'test', windowId: 1, isDestroyed: false},
          blobs = names => names.map(name => ({id: 'b-' + name, name}));

    it('asks per collision and resends that file with the answer', async () => {
        const calls = fakeServer(['a.txt', 'c.txt']), asked = [], answers = ['yes', 'no'];

        OverwriteDialog.ask = async ({file}) => (asked.push(file), answers.shift());

        assert.equal(await OverwriteDialog.storeInFolder(blobs(['a.txt', 'b.txt', 'c.txt']), 7, owner), true);
        assert.deepEqual(asked, ['a.txt', 'c.txt']);
        assert.deepEqual(calls, ['a.txt:ask', 'a.txt:yes', 'b.txt:ask', 'c.txt:ask'])
    });

    it('"Yes to all" overwrites the rest without asking; Cancel stops', async () => {
        let calls = fakeServer(['a.txt', 'b.txt']);
        OverwriteDialog.ask = async () => 'yestoall';

        await OverwriteDialog.storeInFolder(blobs(['a.txt', 'b.txt']), 7, owner);
        assert.deepEqual(calls, ['a.txt:ask', 'a.txt:yestoall', 'b.txt:yestoall']);

        calls = fakeServer(['a.txt']);
        OverwriteDialog.ask = async () => null;

        assert.equal(await OverwriteDialog.storeInFolder(blobs(['a.txt', 'b.txt']), 7, owner), false);
        assert.deepEqual(calls, ['a.txt:ask'], 'nothing after a cancel')
    });

    it('asks nothing once the owner is destroyed: the rest goes on as "No to all"', async () => {
        const calls = fakeServer(['a.txt', 'c.txt']);
        OverwriteDialog.ask = async () => assert.fail('asked');

        assert.equal(await OverwriteDialog.storeInFolder(blobs(['a.txt', 'b.txt', 'c.txt']), 7, {...owner, isDestroyed: true}), true);
        assert.deepEqual(calls, ['a.txt:ask', 'b.txt:notoall', 'c.txt:notoall'])
    });

    it('drops an answer given after `active` turned false (another entity is shown)', async () => {
        const calls = fakeServer(['a.txt', 'b.txt']);
        let active = true;

        OverwriteDialog.ask = async () => (active = false, 'yes');

        await OverwriteDialog.storeInFolder(blobs(['a.txt', 'b.txt']), 7, owner, () => active);
        assert.deepEqual(calls, ['a.txt:ask', 'b.txt:notoall'], 'a.txt is not overwritten')
    });
});

describe('GO.detail.FilesPanel canUpload / canBrowse', () => {
    const uploadMany = uploader.uploadMany, hasCapability = client.hasCapability;

    afterEach(() => {
        uploader.uploadMany  = uploadMany;
        client.hasCapability = hasCapability
    });

    /** A FilesPanel's methods over plain stand-ins for its references (nothing is mounted here) */
    function panel(config) {
        const refs = {uploadButton: {}, browseButton: {}, list: {html: ''}, error: {text: ''}},
              p    = {uploads: 0, empty: false, canUpload: null, canBrowse: null, isDestroyed: false,
                      appName: 'test', filesModule: {name: 'files'}, getReference: name => refs[name], reload() {},
                      fired: [], fire(name, data) {this.fired.push({name, data})}, ...config};

        ['mayUpload', 'mayBrowse', 'updateAccess', 'renderEmpty', 'showData', 'clearData', 'upload', 'showError']
            .forEach(name => p[name] = FilesPanel.prototype[name].bind(p));
        p.current  = {entity: 'Job', entityId: '5', record: {id: 5, permissionLevel: 30}};
        p.folderId = 9;
        return p
    }

    it('refused: no upload button, no drop zone, and a drop uploads nothing', async () => {
        const p = panel({canUpload: r => r.permissionLevel >= 40});
        let uploaded = false;

        uploader.uploadMany = async () => (uploaded = true, []);

        p.showData({results: []});
        assert.equal(p.getReference('uploadButton').hidden, true);
        assert.match(p.getReference('list').html, /go-empty/);

        // the drop path calls upload() as well
        await p.upload([{name: 'x.txt'}]);
        assert.equal(uploaded, false);

        // the host's value changes (a status in a dialog): updateAccess() follows it
        p.current.record.permissionLevel = 50;
        p.updateAccess();
        assert.equal(p.getReference('uploadButton').hidden, false);
        assert.match(p.getReference('list').html, /go-dropzone/);

        await p.upload([{name: 'x.txt'}]);
        assert.equal(uploaded, true)
    });

    it('canBrowse hides "Browse files"; without an entity (new one in a dialog) upload is disabled', () => {
        const p = panel({canBrowse: () => false});

        p.updateAccess();
        assert.equal(p.getReference('browseButton').hidden, true);

        p.current = null;
        p.clearData();
        assert.equal(p.getReference('uploadButton').hidden, false);
        assert.equal(p.getReference('uploadButton').disabled, true)
    });

    it('without a folder "Browse files" (it creates one) needs write access and upload; the toolbar hears it', () => {
        const p = panel();

        p.folderId = null;
        p.current.record.permissionLevel = 10;
        p.updateAccess();
        assert.equal(p.getReference('browseButton').hidden, true, 'read only, no folder');
        assert.deepEqual(p.fired.at(-1), {name: 'accessChange', data: {mayBrowse: false}});

        p.folderId = 9;
        p.updateAccess();
        assert.equal(p.getReference('browseButton').hidden, false, 'read only may browse an existing folder');
        assert.deepEqual(p.fired.at(-1), {name: 'accessChange', data: {mayBrowse: true}});

        p.folderId = null;
        p.current.record.permissionLevel = 30;
        p.canUpload = () => false;
        p.updateAccess();
        assert.equal(p.getReference('browseButton').hidden, true, 'the host refuses uploads');

        p.canUpload = null;
        p.updateAccess();
        assert.equal(p.getReference('browseButton').hidden, false, 'write access creates the folder')
    });
});
