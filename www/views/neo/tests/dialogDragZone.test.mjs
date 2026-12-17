// Run from www/views/neo: ../../node_modules/.bin/mocha tests/dialogDragZone.test.mjs
// GO.view.DialogDragZone: a dialog with "Open in new window" dragged out of the page becomes a browser window
// that follows the pointer; dragged back it returns into the page; a blocked popup stops at the edge.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: DialogDragZone} = await import('../src/view/DialogDragZone.mjs'),
      {default: DragZone}       = await import('../node_modules/neo.mjs/src/draggable/DragZone.mjs');

const page = {left: 0, top: 0, right: 1000, bottom: 800},
      rect = {left: 100, top: 100, width: 400, height: 300},
      tick = () => new Promise(r => setTimeout(r, 0));

describe('GO.view.DialogDragZone', () => {
    let saved, calls, zone, owner, popOut;

    beforeEach(() => {
        saved = {
            dragStart: DragZone.prototype.dragStart,
            dragMove : DragZone.prototype.dragMove,
            dragEnd  : DragZone.prototype.dragEnd,
            configs  : DragZone.prototype.getMainThreadConfigs,
            addon    : Neo.main.addon
        };
        calls = [];
        DragZone.prototype.dragStart = async () => {};
        DragZone.prototype.dragMove  = () => {};
        DragZone.prototype.dragEnd   = () => {};
        DragZone.prototype.getMainThreadConfigs = () => ({id: 'proxy'});
        Neo.main.addon = {DragDrop: {
            setConfigs     : cfg => calls.push(['setConfigs', cfg]),
            startWindowDrag: async cfg => calls.push(['startWindowDrag', cfg])
        }};

        popOut = async () => 'popup-1';
        owner  = {
            style       : {},
            canPopOut   : () => true,
            popOut      : pos => (calls.push(['popOut', pos]), popOut()),
            cancelPopOut: () => (calls.push(['cancelPopOut']), true)
        };
        // the zone's own logic only: neo's DragZone parts are stubbed above
        // own data properties: the class's config setters need a constructed instance
        zone = Object.create(DialogDragZone.prototype);
        Object.entries({owner, windowId: 'w1', gesture: null, boundaryContainerRect: page, dragProxy: {style: {}},
            getDragElementRect: () => rect}).forEach(([key, value]) =>
            Object.defineProperty(zone, key, {value, writable: true, enumerable: true, configurable: true}))
    });

    afterEach(() => {
        Object.assign(DragZone.prototype, {dragStart: saved.dragStart, dragMove: saved.dragMove, dragEnd: saved.dragEnd,
            getMainThreadConfigs: saved.configs});
        Neo.main.addon = saved.addon
    });

    // the header grabbed 10px right and below the dialog's corner
    const start = () => zone.dragStart({gestureId: 'g1', clientX: rect.left + 10, clientY: rect.top + 10}),
          move  = (x, y) => zone.dragMove({clientX: x + 10, clientY: y + 10});

    it('coverage(): the part of the dialog in the page; returning counts what fits into the page', () => {
        assert.equal(DialogDragZone.coverage(page, 100, 100, rect), 1);
        assert.equal(DialogDragZone.coverage(page, 800, 100, rect), 0.5, 'half out on the right');
        assert.equal(DialogDragZone.coverage(page, 1200, 100, rect), 0);
        assert.equal(DialogDragZone.coverage(page, 0, 0, {width: 2000, height: 800}), 0.5, 'larger than the page');
        assert.equal(DialogDragZone.coverage(page, 0, 0, {width: 2000, height: 800}, true), 1, 'returning: it covers the page');
        assert.equal(DialogDragZone.coverage(page, 0, 0, {width: 0, height: 0}), 0)
    });

    it('lets the proxy past the page edge only for a dialog that can pop out, with the grab point', async () => {
        await start();
        assert.deepEqual(zone.getMainThreadConfigs(), {id: 'proxy', allowOverdrag: true, dragProxyRect: rect, gestureId: 'g1', offsetX: 10, offsetY: 10});

        owner.canPopOut = () => false;
        await start();
        assert.deepEqual(zone.getMainThreadConfigs(), {id: 'proxy'})
    });

    it('dragged out past half: opens the window where the dialog is and lets it follow the pointer', async () => {
        await start();
        move(500, 100);
        move(700, 100);
        assert.deepEqual(calls, [], 'still more than half inside');

        move(850, 120);
        assert.deepEqual(calls[0], ['popOut', {x: 850, y: 120, width: 400, height: 300}]);
        assert.equal(zone.dragProxy.style.opacity, 0, 'nothing stays behind in the page');
        assert.equal(owner.style.opacity, 0);
        assert.equal(zone.poppedOut, true, 'opening');

        await tick();
        assert.deepEqual(calls[1], ['startWindowDrag', {gestureId: 'g1', popupHeight: 300, popupName: 'popup-1', popupWidth: 400, windowId: 'w1'}]);
        assert.equal(zone.poppedOut, true);

        // dragged further out: no second window
        move(950, 120);
        assert.equal(calls.filter(c => c[0] === 'popOut').length, 1)
    });

    it('moving back in while still out (a jitter) or not moving does not pop out', async () => {
        await start();
        move(900, 100);
        await tick();
        calls.length = 0;
        zone.gesture.popupName = null; // as if it had not popped
        move(900, 100);
        move(880, 100);
        assert.deepEqual(calls, [], 'the same place, then moving in')
    });

    it('a blocked popup: the dialog stops at the page edge and can no longer pop out', async () => {
        popOut = async () => null;
        await start();
        move(900, 700);
        await tick();

        assert.deepEqual(calls.at(-1), ['setConfigs', {allowOverdrag: false, gestureId: 'g1', windowId: 'w1'}]);
        assert.deepEqual(zone.dragProxy.style, {opacity: 1, left: '600px', top: '500px'}, 'clamped inside the page');
        assert.equal(owner.style.opacity, 0.7, 'as during any header drag');
        assert.equal(zone.gesture.canPopOut, false);

        move(1000, 700);
        assert.equal(calls.filter(c => c[0] === 'popOut').length, 1)
    });

    it('a failing popOut() counts as blocked', async () => {
        const error = console.error;

        console.error = () => {};
        popOut = async () => { throw new Error('no window') };

        try {
            await start();
            move(900, 100);
            await tick();
            assert.equal(zone.gesture.canPopOut, false);
            assert.equal(calls.some(c => c[0] === 'startWindowDrag'), false)
        } finally {
            console.error = error
        }
    });

    it('released while the window opens: it stays where it opened, no window drag', async () => {
        let resolve;

        popOut = () => new Promise(r => resolve = r);
        await start();
        move(900, 100);
        zone.dragEnd({});
        assert.equal(zone.gesture, null);
        resolve('popup-1');
        await tick();
        assert.equal(calls.some(c => c[0] === 'startWindowDrag'), false)
    });

    it('dragged back over 60% of the page during the drag: the window closes and the proxy follows in the page', async () => {
        await start();
        move(900, 100);
        await tick();
        calls.length = 0;

        move(800, 100);
        assert.deepEqual(calls, [], '50 %: not yet');

        move(600, 150);
        assert.deepEqual(calls, [['cancelPopOut'], ['setConfigs', {gestureId: 'g1', isWindowDragging: false, windowId: 'w1'}]]);
        assert.equal(zone.poppedOut, false);
        assert.deepEqual(zone.dragProxy.style, {opacity: 1, left: '600px', top: '150px'});
        assert.equal(owner.style.opacity, 0.7);

        // out again: a new window
        move(900, 150);
        assert.equal(calls.at(-1)[0], 'popOut')
    });

    it('a window that already adopted the dialog is not taken back during the drag', async () => {
        owner.cancelPopOut = () => (calls.push(['cancelPopOut']), false);
        await start();
        move(900, 100);
        await tick();
        move(500, 100);
        assert.deepEqual(calls.at(-1), ['cancelPopOut']);
        assert.equal(zone.poppedOut, true)
    });
});
