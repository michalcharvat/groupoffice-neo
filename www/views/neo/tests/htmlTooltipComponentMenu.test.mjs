// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Tooltips of markup inside a component's html (main thread addon WS/HtmlTooltip), GO.menu.ComponentMenu closing
// rules and the device helpers.
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: HtmlTooltip}   = await import('../src/main/addon/HtmlTooltip.mjs'),
      {default: ComponentMenu} = await import('../src/menu/ComponentMenu.mjs'),
      {isPhone, PHONE_WIDTH}   = await import('../src/util/device.mjs'),
      proto                    = HtmlTooltip.prototype;

/** an addon stand-in on a jsdom document, without the document listeners of construct() */
function fakeAddon(html) {
    const {window} = new JSDOM(`<body>${html}</body>`),
          addon    = {el: null, hiddenAt: 0, hosts: new WeakSet(), target: null, timer: null, hideTimer: null, pendingTarget: null, showDelay: 0,
                      warmWindow: 300, hideDelay: 20};

    ['findTarget', 'hide', 'isInteractive', 'onMouseDown', 'onMouseOver', 'register', 'show', 'showFor'].forEach(name => addon[name] = proto[name]);

    // show() reads the globals of the main thread
    // jsdom has no CSS.escape(); the test ids need no escaping
    Object.assign(globalThis, {CSS: {escape: id => id}, document: window.document, innerHeight: 800, innerWidth: 1200});
    return {addon, doc: window.document}
}

describe('GO.main.addon.HtmlTooltip', () => {
    const GLOBALS = ['CSS', 'document', 'innerHeight', 'innerWidth'];
    let saved;

    before(() => saved = GLOBALS.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
    after(() => saved.forEach(([key, descriptor]) => descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key]));

    it('shows only inside a registered component', () => {
        const {addon, doc} = fakeAddon(
            '<div id="host"><span id="a" data-tooltip="Hi"><b id="b">x</b></span></div><div id="mail"><i id="c" data-tooltip-html="&lt;img&gt;">y</i></div>'
        );

        assert.equal(addon.findTarget(doc.getElementById('b')), null);

        addon.register({id: 'host'});
        assert.equal(addon.findTarget(doc.getElementById('b')), doc.getElementById('a'));
        // HTML a user wrote (a mail) is no registered component
        assert.equal(addon.findTarget(doc.getElementById('c')), null);

        addon.register({id: 'host', enabled: false});
        assert.equal(addon.findTarget(doc.getElementById('b')), null)
    });

    it('a copy of a host id gives nothing: registered is the element, and a doubled id is refused', () => {
        const {addon, doc} = fakeAddon(
            '<div id="host"><span id="a" data-tooltip="Hi">x</span></div><div id="mail"></div>'
        );

        assert.equal(addon.register({id: 'host'}), true);

        // markup a user wrote, added later, copies the host's id
        doc.getElementById('mail').innerHTML = '<div id="host"><i id="c" data-tooltip-html="&lt;img&gt;">y</i></div>';
        assert.equal(addon.findTarget(doc.getElementById('c')), null);
        assert.equal(addon.findTarget(doc.getElementById('a')), doc.getElementById('a'));

        // registering again while two elements carry the id refuses and drops both
        assert.equal(addon.register({id: 'host'}), false);
        assert.equal(addon.findTarget(doc.getElementById('a')), null)
    });

    it('sets data-tooltip as text and data-tooltip-html as HTML, in the theme of the target', () => {
        const {addon, doc} = fakeAddon(
            '<div class="neo-theme-go"><span id="t" data-tooltip="<b>no</b>">t</span><span id="h" data-tooltip-html="<b>yes</b>">h</span></div>'
        );

        addon.target = doc.getElementById('t');
        addon.show();
        assert.equal(addon.el.textContent, '<b>no</b>');
        assert.equal(addon.el.querySelector('b'), null);
        assert.ok(addon.el.classList.contains('neo-theme-go'));
        assert.equal(addon.el.getAttribute('role'), 'tooltip');

        addon.hide();
        assert.equal(addon.el.isConnected, false);

        addon.target = doc.getElementById('h');
        addon.show();
        assert.equal(addon.el.querySelector('b').textContent, 'yes');
        assert.equal(addon.el.textContent, 'yes')
    });

    it('shows nothing for a target that left the document', () => {
        const {addon, doc} = fakeAddon('<span id="t" data-tooltip="Hi">t</span>');

        addon.target = doc.getElementById('t');
        addon.target.remove();
        addon.show();
        assert.equal(addon.el, null)
    });

    it('an interactive tooltip stays while the pointer is on it and keeps a mousedown on its link', async () => {
        const {addon, doc} = fakeAddon(
            '<div id="host"><span id="t" data-tooltip-html="&lt;a href=&quot;#&quot;&gt;go&lt;/a&gt;" data-tooltip-interactive>t</span><i id="o">o</i></div>'
        );

        addon.register({id: 'host'});
        addon.target = doc.getElementById('t');
        addon.show();
        assert.ok(addon.isInteractive());

        const link = addon.el.querySelector('a');

        // the pointer crosses the gap (another element), then reaches the tooltip before hideDelay
        addon.onMouseOver({target: doc.getElementById('o')});
        addon.onMouseOver({target: link});
        addon.onMouseDown({target: link});
        await new Promise(resolve => setTimeout(resolve, 40));
        assert.equal(addon.el.isConnected, true);

        // leaving it hides it after hideDelay, also while the pointer moves on
        addon.onMouseOver({target: doc.getElementById('o')});
        assert.equal(addon.el.isConnected, true);
        await new Promise(resolve => setTimeout(resolve, 12));
        addon.onMouseOver({target: doc.body});
        await new Promise(resolve => setTimeout(resolve, 12));
        assert.equal(addon.el.isConnected, false)
    });

    it('a plain tooltip hides at once and on any mousedown', () => {
        const {addon, doc} = fakeAddon('<div id="host"><span id="t" data-tooltip="Hi">t</span><i id="o">o</i></div>');

        addon.register({id: 'host'});
        addon.target = doc.getElementById('t');
        addon.show();
        assert.equal(addon.isInteractive(), false);
        addon.onMouseOver({target: doc.getElementById('o')});
        assert.equal(addon.el.isConnected, false);

        addon.target = doc.getElementById('t');
        addon.show();
        addon.onMouseDown({target: addon.el});
        assert.equal(addon.el.isConnected, false)
    })
});

describe('GO.menu.ComponentMenu', () => {
    let getComponent;

    // the test setup leaves Neo.getComponent unwired; a component's parent is looked up through it
    before(() => {getComponent = Neo.getComponent; Neo.getComponent = id => Neo.manager.Component.get(id)});
    after(() => Neo.getComponent = getComponent);

    it('counts its components as inside, the button only under the pointer', () => {
        const menu = Neo.create(ComponentMenu, {
            appName: 'test',
            align  : {edgeAlign: 't100-b100', target: 'button-1'},
            items  : [{ntype: 'container', items: [{ntype: 'component', reference: 'inner'}]}]
        });

        const inner = menu.getReference('inner');

        assert.equal(menu.isInside([{id: inner.id}]), true);
        assert.equal(menu.isInside([{id: 'elsewhere'}]), false);
        assert.equal(menu.isInside(undefined), false);
        assert.equal(menu.isTogglePath([{id: 'button-1'}]), true);

        // a late paired focusout of a move between its own fields keeps it
        menu.mounted = true;
        menu.hidden  = false;
        menu.onFocusLeave({oldPath: [{id: inner.id}], relatedTarget: {id: inner.id}});
        assert.equal(menu.hidden, false);

        // the keyboard moving to the button closes it, the pointer going down on it does not
        menu.onFocusLeave({oldPath: [{id: inner.id}], relatedTarget: {id: 'button-1'}});
        assert.equal(menu.hidden, true);

        menu.hidden = false;
        menu.onBodyMouseDown({path: [{id: 'button-1'}]});
        assert.equal(menu.hidden, false);
        menu.onFocusLeave({oldPath: [{id: 'button-1'}], relatedTarget: {id: inner.id}});
        assert.equal(menu.hidden, false)
    });

    it('closes on a mousedown outside only while shown', () => {
        const menu = Neo.create(ComponentMenu, {appName: 'test', items: [{ntype: 'component'}]});

        menu.mounted = true;
        menu.hidden  = false;
        menu.onBodyMouseDown({path: [{id: 'elsewhere'}]});
        assert.equal(menu.hidden, true)
    })
});

describe('device helpers', () => {
    it('isPhone() compares the window width with the phone breakpoint', async () => {
        const original = Neo.Main.getWindowData;

        try {
            Neo.Main.getWindowData = async () => ({innerWidth: PHONE_WIDTH});
            assert.equal(await isPhone('w1'), true);

            Neo.Main.getWindowData = async () => ({innerWidth: PHONE_WIDTH + 1});
            assert.equal(await isPhone('w1'), false)
        } finally {
            Neo.Main.getWindowData = original
        }
    })
});
