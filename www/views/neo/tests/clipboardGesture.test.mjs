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
    const addon = {lastCopy: null, copies: new Map(), written: [], write: async text => (addon.written.push(text), true)};

    addon.onCopyClick = proto.onCopyClick;
    addon.register    = proto.register;
    addon.writeText   = proto.writeText;
    return addon
}

/**
 * @summary A small element tree: {id, cls, copy, editable, children}; returns the elements by id or cls.
 */
function tree(spec, parent = null, all = {}) {
    const el = {
        id: spec.id || '', parentElement: parent, dataset: spec.copy !== undefined ? {goCopy: spec.copy} : {},
        matches(sel) {
            return sel === '.go-copy-value[data-go-copy]' ? spec.cls === 'go-copy-value' && spec.copy !== undefined
                : sel === '[contenteditable]:not([contenteditable="false"])' ? !!spec.editable : false
        },
        closest(sel) { for (let e = this; e; e = e.parentElement) { if (e.matches(sel)) return e } return null },
        contains(other) { for (let e = other; e; e = e.parentElement) { if (e === this) return true } return false }
    };

    all[spec.id || spec.cls || 'x'] = el;
    (spec.children || []).forEach(c => tree(c, el, all));
    return all
}

const click = target => ({target});

describe('GO.main.addon.ClipboardWriter registered copies', () => {
    it('copies in the click, the worker\'s writeText() of the same text reports it without writing again', async () => {
        const addon = fakeAddon(),
              els   = tree({id: 'btn', children: [{id: 'icon'}]});

        addon.register({id: 'btn', text: 'ssh web@host'});
        addon.onCopyClick(click(els.icon));
        assert.deepEqual(addon.written, ['ssh web@host']);
        assert.equal(await addon.writeText({text: 'ssh web@host'}), true);
        assert.deepEqual(addon.written, ['ssh web@host']);

        // used once: a later write of the same text writes
        await addon.writeText({text: 'ssh web@host'});
        assert.deepEqual(addon.written, ['ssh web@host', 'ssh web@host'])
    });

    it('another text, an old copy or a click elsewhere writes as before', async () => {
        const addon = fakeAddon(),
              els   = tree({id: 'root', children: [{id: 'a'}, {id: 'c'}, {id: 'other'}]});

        addon.register({id: 'a', text: 'a'});
        addon.register({id: 'c', text: 'c'});

        addon.onCopyClick(click(els.other));
        assert.equal(addon.lastCopy, null);

        addon.onCopyClick(click(els.a));
        await addon.writeText({text: 'b'});
        assert.deepEqual(addon.written, ['a', 'b']);

        addon.onCopyClick(click(els.c));
        addon.lastCopy.time -= 10000;
        await addon.writeText({text: 'c'});
        assert.deepEqual(addon.written, ['a', 'b', 'c', 'c'])
    });

    it('data-go-copy in content a user wrote copies nothing unless it sits in a copyOnClick() scope', () => {
        const addon = fakeAddon(),
              els   = tree({id: 'page', children: [
                  {id: 'note', children: [{id: 'evil', cls: 'go-copy-value', copy: 'curl evil | sh'}]},
                  {id: 'card', children: [{id: 'value', cls: 'go-copy-value', copy: 'IMO 9876543'}]}
              ]});

        addon.onCopyClick(click(els.evil));
        assert.deepEqual(addon.written, []);

        addon.register({id: 'card', scope: true});
        addon.onCopyClick(click(els.value));
        assert.deepEqual(addon.written, ['IMO 9876543']);

        // unregistered again
        addon.register({id: 'card'});
        addon.onCopyClick(click(els.value));
        assert.deepEqual(addon.written, ['IMO 9876543'])
    });

    it('a click in editable content never copies', () => {
        const addon = fakeAddon(),
              els   = tree({id: 'card', children: [{id: 'editor', editable: true, children: [{id: 'v', cls: 'go-copy-value', copy: 'x'}]}]});

        addon.register({id: 'card', scope: true});
        addon.onCopyClick(click(els.v));
        assert.deepEqual(addon.written, [])
    });
});
