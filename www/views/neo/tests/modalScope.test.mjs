// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const NAMES = ['document', 'window', 'getComputedStyle', 'MutationObserver'];

describe('src/main/ModalScope.mjs: what is painted above a modal dialog stays usable', () => {
    let DomAccess, ModalScope, before, doc, scope, mask, useDomIds;

    const add = (id, zIndex, data={}) => {
              const node = doc.createElement('div');
              node.id = id;
              Object.assign(node.style, {position: 'absolute', zIndex});
              Object.assign(node.dataset, data);
              doc.body.append(node);
              // jsdom has no inert property
              node.inert = false;
              return node
          },
          open = id => scope.sync({id, mask, modal: true});

    beforeEach(async () => {
        const {window} = new JSDOM('<body></body>');
        before = Object.fromEntries(NAMES.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
        NAMES.forEach(name => Object.defineProperty(globalThis, name, {
            configurable: true, writable: true,
            value: name === 'window' ? window : name === 'getComputedStyle' ? window.getComputedStyle.bind(window) : window[name]
        }));
        // the other tests' stub of the remote makes room for the real class
        const stub = Neo.main.DomAccess;
        delete Neo.main.DomAccess;
        ({default: DomAccess}  = await import('../node_modules/neo.mjs/src/main/DomAccess.mjs'));
        ({default: ModalScope} = await import('../src/main/ModalScope.mjs'));
        Neo.main.DomAccess = stub;
        useDomIds = Neo.config.useDomIds;
        Neo.config.useDomIds = true;
        doc   = window.document;
        DomAccess._modalMask = null;
        mask  = DomAccess.modalMask;
        scope = Neo.create(ModalScope)
    });
    afterEach(() => {
        scope.destroy();
        DomAccess._modalMask = null;
        Neo.config.useDomIds = useDomIds;
        NAMES.forEach(name => before[name] ? Object.defineProperty(globalThis, name, before[name]) : delete globalThis[name])
    });

    it('neo uses it', () => {
        assert.equal(DomAccess.modalScopeConfig.module, ModalScope)
    });

    it('a menu and a later window above the dialog are usable, the page and an earlier window are not', () => {
        const page = add('page', 'auto'), earlier = add('earlier', '1000');
        add('dialog', '1000');
        const menu = add('menu', '1100'), later = add('later', '1000');
        open('dialog');
        assert.deepEqual([page, earlier, menu, later].map(n => n.inert), [true, true, false, false])
    });

    it('a second modal dialog takes over: the window below it is blocked, a menu above it is not', () => {
        add('dialog', '1000');
        const later = add('later', '1000');
        open('dialog');
        const second = add('second', '1000'), menu = add('menu', '1100');
        open('second');
        assert.deepEqual([later, second, menu].map(n => n.inert), [true, false, false]);
        scope.sync({id: 'second', mask, modal: false});
        assert.equal(later.inert, false, 'back above the first dialog')
    });

    it('leaves an owner neo has set', () => {
        add('dialog', '1000');
        const picker = add('picker', '1100', {neoDialogOwner: 'other'});
        open('dialog');
        assert.equal(picker.dataset.neoDialogOwner, 'other')
    });

    it('a window that goes behind the dialog again is blocked', () => {
        const dialog = add('dialog', '1000'), later = add('later', '1000');
        open('dialog');
        assert.equal(later.inert, false);
        doc.body.append(dialog);
        scope.refresh();
        assert.equal(later.inert, true);
        assert.equal(later.dataset.neoDialogOwner, undefined)
    });

    it('a hidden node above the dialog is usable once it is shown', () => {
        add('dialog', '1000');
        const frame = add('frame', '1200');
        frame.style.display = 'none';
        open('dialog');
        assert.equal(frame.inert, false)
    });

    it('an owner neo sets later on an adopted node is kept', () => {
        add('dialog', '1000');
        const menu = add('menu', '1100');
        open('dialog');
        menu.dataset.neoDialogOwner = 'other';
        add('second', '1000');
        open('second');
        assert.equal(menu.dataset.neoDialogOwner, 'other');
        assert.equal(menu.inert, true)
    });

    it('settles: a refresh without a change touches no owner', async () => {
        add('dialog', '1000');
        add('menu', '1100');
        open('dialog');
        let runs = 0;
        const {refresh} = scope;
        scope.refresh = function() {runs++; refresh.call(this)};
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.ok(runs < 3, `${runs} refreshes`)
    });
});
