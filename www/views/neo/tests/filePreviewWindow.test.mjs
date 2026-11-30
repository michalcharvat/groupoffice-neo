// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.preview.FilePreviewWindow: an ordered list of files with previous / next and the arrow keys
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});
// goUrl() resolves against the page; node has no location
globalThis.location ??= {href: 'http://localhost/views/neo/'};

const {default: FilePreviewWindow} = await import('../src/preview/FilePreviewWindow.mjs');

const FILES = [
    {src: 'a.png', name: 'a.png', contentType: 'image/png'},
    {src: 'b.mp3', name: 'b.mp3', contentType: 'audio/mpeg'},
    {src: 'c.zip', name: 'c.zip', contentType: 'application/zip'}
];

describe('GO.preview.FilePreviewWindow', () => {
    let win, getComponent;
    // the header's title label finds its toolbar by id: other test files replace Neo.getComponent (as filterDialog.test.mjs)
    beforeEach(() => {
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id)
    });
    afterEach(() => {
        win?.destroy();
        Neo.getComponent = getComponent
    });

    const state = () => ({
        title   : win.title,
        src     : win.getReference('preview').src,
        type    : win.getReference('preview').type,
        position: win.getReference('position').text,
        prev    : win.getReference('prevButton').disabled,
        next    : win.getReference('nextButton').disabled
    });

    it('opens at the start index with its name, type and position', () => {
        win = FilePreviewWindow.show({appName: 'test', files: FILES, index: 1});
        assert.deepEqual(state(), {title: 'b.mp3', src: 'b.mp3', type: 'audio/mpeg', position: '2 / 3', prev: false, next: false})
    });

    it('previous / next stop at the ends and disable their button', () => {
        win = FilePreviewWindow.show({appName: 'test', files: FILES});
        assert.equal(state().prev, true);
        win.showPrev();
        assert.equal(win.index, 0);
        win.showNext();
        win.showNext();
        win.showNext();
        assert.deepEqual(state(), {title: 'c.zip', src: 'c.zip', type: 'application/zip', position: '3 / 3', prev: false, next: true})
    });

    it('an index outside the list is clamped; one file shows no position', () => {
        win = FilePreviewWindow.show({appName: 'test', files: FILES, index: 9});
        assert.equal(win.index, 2);
        win.index = 1.5;
        assert.equal(win.index, 1);
        win.destroy();
        win = FilePreviewWindow.show({appName: 'test', files: FILES.slice(0, 1), index: -3});
        assert.deepEqual(state(), {title: 'a.png', src: 'a.png', type: 'image/png', position: '', prev: true, next: true})
    });

    it('← → page, except in a player or a field; on body too, other keys there do nothing', () => {
        win = FilePreviewWindow.show({appName: 'test', files: FILES});
        win.onArrowKey({key: 'ArrowRight', target: {tagName: 'div'}});
        assert.equal(win.index, 1);
        win.onArrowKey({key: 'ArrowRight', target: {tagName: 'AUDIO'}});
        win.onArrowKey({key: 'ArrowLeft', target: {tagName: 'input'}});
        assert.equal(win.index, 1);
        win.onBodyKeyDown({key: 'ArrowLeft', target: {tagName: 'body'}});
        assert.equal(win.index, 0);
        win.onBodyKeyDown({key: 'ArrowRight', altKey: true, target: {tagName: 'body'}});
        assert.equal(win.index, 0);
        win.onBodyKeyDown({key: 'Enter', target: {tagName: 'body'}});
        assert.equal(win.index, 0)
    });

    it('the window keys map ← → and Escape', () => {
        win = FilePreviewWindow.show({appName: 'test', files: FILES});
        assert.deepEqual(win.keys.keys.map(k => [k.key, k.fn]), [['Escape', 'onEscape'], ['Left', 'onArrowKey'], ['Right', 'onArrowKey']])
    })
});
