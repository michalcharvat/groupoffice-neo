// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: TabScroll} = await import('../src/main/addon/TabScroll.mjs');

const {onMutation, onWheel, showTab, update} = TabScroll.prototype;

/** an element with a classList and a box: left/right relative to the window */
const element = ({cls = [], left = 0, width = 0, next = null, children = []} = {}) => {
    const set = new Set(cls);

    return {
        classList: {contains: c => set.has(c), toggle: (c, on) => on ? set.add(c) : set.delete(c)},
        classes  : set,
        children,
        offsetWidth: width,
        nextElementSibling: next,
        getBoundingClientRect: () => ({left, right: left + width})
    }
};

/** a strip at x 100, 500 px wide, its content `scrollWidth` wide */
const strip = (scrollWidth, scrollLeft = 0) => {
    const el = element({left: 100, width: 500});

    Object.assign(el, {clientWidth: 500, scrollWidth, scrollLeft, scrolled: [], scrollBy: o => el.scrolled.push(o)});
    return el
};

describe('GO.main.addon.TabScroll', () => {
    it('marks the owner while the tabs overflow, and at which end the strip is', () => {
        const owner = element();

        update({el: strip(500), owner});
        assert.deepEqual([...owner.classes].sort(), ['go-tabs-at-end', 'go-tabs-at-start']);

        update({el: strip(1200), owner});
        assert.deepEqual([...owner.classes].sort(), ['go-tabs-at-start', 'go-tabs-overflow']);

        update({el: strip(1200, 300), owner});
        assert.deepEqual([...owner.classes], ['go-tabs-overflow']);

        update({el: strip(1200, 700), owner});
        assert.deepEqual([...owner.classes].sort(), ['go-tabs-at-end', 'go-tabs-overflow'])
    });

    it('counts the room of the shown arrows: tabs that fit without them hide them', () => {
        const arrow = () => element({cls: ['go-tabs-scroll'], width: 40}),
              owner = element({cls: ['go-tabs-overflow'], children: [arrow(), element({width: 500}), arrow()]});

        globalThis.getComputedStyle = () => ({marginLeft: '4px', marginRight: '4px'});

        try {
            // 560 px of tabs in a 500 px strip, 96 px of arrows: they fit in 596
            update({el: strip(560), owner});
            assert.equal(owner.classes.has('go-tabs-overflow'), false);

            // without arrows shown nothing is added
            update({el: strip(560), owner});
            assert.equal(owner.classes.has('go-tabs-overflow'), true)
        } finally {
            delete globalThis.getComputedStyle
        }
    });

    it('scrolls a tab right of the strip into view with its close button, a tab left of it to its start', () => {
        const el    = strip(1200),
              close = element({cls: ['go-module-close'], left: 640, width: 20});

        showTab({el}, element({left: 560, width: 80, next: close}));
        assert.deepEqual(el.scrolled.pop(), {left: 60, behavior: 'smooth'});

        showTab({el}, element({left: 40, width: 80}), 'instant');
        assert.deepEqual(el.scrolled.pop(), {left: -60, behavior: 'instant'});

        // in view: no scroll; a hidden close button does not count
        showTab({el}, element({left: 200, width: 80, next: element({cls: ['go-module-close'], left: 900})}));
        assert.equal(el.scrolled.length, 0);

        // wider than the strip: its start
        showTab({el}, element({left: 300, width: 900}));
        assert.deepEqual(el.scrolled.pop(), {left: 200, behavior: 'smooth'})
    });

    it('scrolls only a tab of the strip that was just pressed', () => {
        const el    = strip(1200),
              owner = element(),
              tab   = element({cls: ['pressed'], left: 700, width: 80}),
              shown = [];

        tab.parentElement = el;

        const addon = {update: () => {}, showTab: (s, t) => shown.push(t)};

        onMutation.call(addon, {el, owner}, [{attributeName: 'class', oldValue: 'neo-button pressed', target: tab}]);
        onMutation.call(addon, {el, owner}, [{attributeName: 'class', oldValue: 'neo-button', target: {...tab, parentElement: {}}}]);
        assert.equal(shown.length, 0);

        onMutation.call(addon, {el, owner}, [{attributeName: 'class', oldValue: 'neo-button', target: tab}]);
        assert.deepEqual(shown, [tab]);

        // a module opened again: its tab comes back with the class
        onMutation.call(addon, {el, owner}, [{type: 'childList', addedNodes: [tab]}]);
        onMutation.call(addon, {el, owner}, [{type: 'childList', addedNodes: [{...tab, classList: element().classList}]}]);
        assert.deepEqual(shown, [tab, tab])
    });

    it('turns a vertical wheel over overflowing tabs into a sideways scroll', () => {
        const wheel = props => ({deltaMode: 0, deltaX: 0, deltaY: 0, ctrlKey: false, prevented: false,
            preventDefault() {this.prevented = true}, ...props});

        const el = strip(1200), e = wheel({deltaY: 120});

        onWheel({el}, e);
        assert.equal(el.scrollLeft, 120);
        assert.equal(e.prevented, true);

        // lines (Firefox)
        onWheel({el}, wheel({deltaY: 3, deltaMode: 1}));
        assert.equal(el.scrollLeft, 168);

        // horizontal, Ctrl (zoom) and tabs that fit: the browser's own
        for (const [s, ev] of [[el, wheel({deltaX: 50, deltaY: 10})], [el, wheel({deltaY: 100, ctrlKey: true})], [strip(500), wheel({deltaY: 100})]]) {
            onWheel({el: s}, ev);
            assert.equal(ev.prevented, false)
        }
    })
});
