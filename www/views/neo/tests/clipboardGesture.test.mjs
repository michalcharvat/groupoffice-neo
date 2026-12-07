// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// The main thread copy of a data-go-copy element in the click itself (older Safari refuses a write after the worker
// round trip), and the worker's writeText() of the same text reporting that copy.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Addon} = await import('../src/main/addon/ClipboardWriter.mjs'),
      proto            = Addon.prototype;

/** an addon stand-in whose write() records the texts */
function fakeAddon() {
    const addon = {lastCopy: null, written: [], write: async text => (addon.written.push(text), true)};

    addon.onCopyClick = proto.onCopyClick;
    addon.writeText   = proto.writeText;
    return addon
}

const click = text => ({target: {closest: selector => selector === '[data-go-copy]' && text !== null ? {dataset: {goCopy: text}} : null}});

describe('GO.main.addon.ClipboardWriter data-go-copy', () => {
    it('copies in the click, the worker\'s writeText() of the same text reports it without writing again', async () => {
        const addon = fakeAddon();

        addon.onCopyClick(click('ssh web@host'));
        assert.deepEqual(addon.written, ['ssh web@host']);
        assert.equal(await addon.writeText({text: 'ssh web@host'}), true);
        assert.deepEqual(addon.written, ['ssh web@host']);

        // used once: a later write of the same text writes
        await addon.writeText({text: 'ssh web@host'});
        assert.deepEqual(addon.written, ['ssh web@host', 'ssh web@host'])
    });

    it('another text, an old copy or a click elsewhere writes as before', async () => {
        const addon = fakeAddon();

        addon.onCopyClick(click(null));
        assert.equal(addon.lastCopy, null);

        addon.onCopyClick(click('a'));
        await addon.writeText({text: 'b'});
        assert.deepEqual(addon.written, ['a', 'b']);

        addon.onCopyClick(click('c'));
        addon.lastCopy.time -= 10000;
        await addon.writeText({text: 'c'});
        assert.deepEqual(addon.written, ['a', 'b', 'c', 'c'])
    });
});
