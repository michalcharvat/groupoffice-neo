// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

// GOUI shell gaps of docs/neo-core-member-diff.md: MediaWindow, LinkDetailWindow stateId, SelectSearchPanel ArrowDown
// (ModulePanel closeEastButton() / openEastButton() / west + east state: tests/mainThreeColumnPanel.test.mjs)
const {default: client}            = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry}    = await import('../src/ModuleRegistry.mjs'),
      {isMedia, viewFile}          = await import('../src/util.mjs'),
      {default: FilePreviewWindow} = await import('../src/preview/FilePreviewWindow.mjs'),
      {default: CommentsPanel}     = await import('../src/detail/CommentsPanel.mjs'),
      {default: LinkDetailWindow}  = await import('../src/links/LinkDetailWindow.mjs'),
      {default: CreateLinkWindow}  = await import('../src/links/CreateLinkWindow.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('viewFile(): audio and video play in a window (GOUI MediaWindow)', () => {
    let show, windowOpen, shown, opened;

    beforeEach(() => {
        show       = FilePreviewWindow.show;
        windowOpen = Neo.Main.windowOpen;
        shown      = [];
        opened     = [];
        FilePreviewWindow.show = config => shown.push(config);
        Neo.Main.windowOpen    = async ({url}) => opened.push(url);
    });

    afterEach(() => {
        FilePreviewWindow.show = show;
        Neo.Main.windowOpen    = windowOpen
    });

    it('isMedia() by name or content type', () => {
        assert.equal(isMedia('song.MP3'), true);
        assert.equal(isMedia('clip.webm'), true);
        assert.equal(isMedia('memo.weba'), true);
        assert.equal(isMedia('memo.oga'), true);
        assert.equal(isMedia('blob', 'video/mp4'), true);
        assert.equal(isMedia('a.pdf'), false);
        assert.equal(isMedia(), false);
    });

    it('plays media in a FilePreviewWindow of the page, opens other files in a tab', async () => {
        const owner = {appName: 'test', windowId: 3};

        assert.equal(await viewFile(owner, 'u1', 'call.m4a'), true);
        assert.deepEqual(shown, [{appName: 'test', windowId: 3, files: [{src: 'u1', name: 'call.m4a', contentType: undefined}]}]);
        assert.deepEqual(opened, []);

        await viewFile(owner, 'u2', 'a.pdf');
        assert.deepEqual(opened, ['u2']);
        assert.equal(shown.length, 1);
    });

    it('comment attachments: audio and video have no href and play on click or Enter', async () => {
        const html = CommentsPanel.attachmentsHtml([{blobId: 'b1', name: 'memo.mp3'}, {blobId: 'b2', name: 'a.pdf'}]);

        assert.match(html, /<a class="go-comment-media" role="button" tabindex="0" data-blob-id="b1" data-name="memo.mp3">memo.mp3<\/a>/);
        assert.doesNotMatch(html, /href="[^"]*b1[^"]*&amp;inline=1"/);
        assert.match(html, /href="[^"]*b2&amp;inline=1" target="_blank"/);

        CommentsPanel.prototype.onMediaClick.call({appName: 'test', windowId: 1}, {path: [{data: {}}, {data: {blobId: 'b1', name: 'memo.mp3'}}]});
        await tick();
        assert.equal(shown.length, 1);
        assert.equal(shown[0].files[0].src, client.apiUrl + 'download.php?blob=b1&inline=1');
        assert.equal(shown[0].files[0].name, 'memo.mp3');
    });
});

describe('LinkDetailWindow: size remembered per entity (GOUI stateId)', () => {
    let user, session, create;

    before(() => { user = client.user; session = client.session; create = Neo.create });
    afterEach(() => {
        client.user = user;
        client.session = session;
        Neo.create = create;
        ModuleRegistry.unregister('statetest')
    });

    it('opens with stateId "go-link-detail-<entity>"', async () => {
        let config;

        ModuleRegistry.register({name: 'statetest', package: 'test', capability: 'go:test:statetest',
            detailViews: {StateTest: () => Promise.resolve({default: class {}})}});
        client.user    = {id: 9, isAdmin: false};
        client.session = {capabilities: {'go:core:core': {}, 'go:test:statetest': {}}};
        Neo.create     = (cls, c) => (config = c);

        await LinkDetailWindow.open({appName: 'test', windowId: 1, entity: 'StateTest', entityId: 5});
        assert.equal(config.stateId, 'go-link-detail-StateTest');
    });
});

describe('CreateLinkWindow: keyboard pick (GOUI SelectSearchPanel ArrowDown)', () => {
    let domAccess, domEvents, calls;

    beforeEach(() => {
        domAccess = Neo.main.DomAccess;
        calls     = [];
        domEvents = Neo.main.DomEvents;
        Neo.ns('Neo.main', true).DomAccess = {
            focus         : async ({id}) => calls.push(['focus', id]),
            scrollIntoView: async ({id}) => calls.push(['scroll', id])
        };
        Neo.main.DomEvents = {registerPreventDefaultKeys: async ({id, keys}) => calls.push(['prevent', id, keys])};
    });

    afterEach(() => {
        Neo.main.DomAccess = domAccess;
        Neo.main.DomEvents = domEvents
    });

    const proto = CreateLinkWindow.prototype;

    function fakeWindow(config = {}) {
        const win = {
            id          : 'w',
            windowId    : 1,
            cursor      : -1,
            records     : [{id: 'a'}, {id: 'b'}, {id: 'c'}],
            selected    : new Map(),
            renders     : 0,
            added       : 0,
            searchFocus : 0,
            renderResults() { this.renders++ },
            onAdd() { this.added++ },
            results     : {id: 'results', vdom: {}},
            getReference: name => name === 'results' ? win.results : {focus: () => win.searchFocus++},
            ...config
        };

        ['focusResults', 'moveCursor', 'onResultKeyDown', 'toggleRecord'].forEach(name => win[name] = proto[name]);
        return win
    }

    it('ArrowDown in the search field focuses the results with the first row as the cursor', async () => {
        const win = fakeWindow();

        win.focusResults();
        await tick();
        assert.equal(win.cursor, 0);
        assert.deepEqual(calls, [['prevent', 'results', [' ', 'ArrowDown', 'ArrowUp']], ['scroll', 'w__row-0'], ['focus', 'results']]);
        assert.equal(win.results.vdom['aria-activedescendant'], 'w__row-0');
    });

    it('nothing to focus without results', () => {
        const win = fakeWindow({records: []});

        win.focusResults();
        assert.equal(win.cursor, -1);
        assert.deepEqual(calls, []);
    });

    it('↑ ↓ move the cursor, ↑ on the first row goes back to the search field, Space toggles', () => {
        const win = fakeWindow();

        win.focusResults();
        win.onResultKeyDown({key: 'ArrowDown'});
        win.onResultKeyDown({key: 'ArrowDown'});
        win.onResultKeyDown({key: 'ArrowDown'});
        assert.equal(win.cursor, 2, 'stays on the last row');

        win.onResultKeyDown({key: ' '});
        assert.deepEqual([...win.selected.keys()], ['c']);
        win.onResultKeyDown({key: 'Enter'});
        assert.deepEqual([...win.selected.keys()], [], 'Enter toggles too');

        win.onResultKeyDown({key: 'ArrowUp'});
        win.onResultKeyDown({key: 'ArrowUp'});
        assert.equal(win.cursor, 0);
        win.onResultKeyDown({key: 'ArrowUp'});
        assert.equal(win.searchFocus, 1);
        assert.equal(win.added, 0);
    });

    it('singleSelect: Enter adds the cursor row', () => {
        const win = fakeWindow({singleSelect: true});

        win.selected.set('a', {id: 'a'});
        win.focusResults();
        win.onResultKeyDown({key: 'ArrowDown'});
        win.onResultKeyDown({key: 'Enter'});
        assert.deepEqual([...win.selected.keys()], ['b']);
        assert.equal(win.added, 1);
    });
});
