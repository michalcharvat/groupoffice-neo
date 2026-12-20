// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});
// neo's DomEvents listens on the document and the window when it is created; the window only for that
const bootWindow = new JSDOM('').window,
      hadWindow  = 'window' in globalThis;
globalThis.document ??= bootWindow.document;
hadWindow || (globalThis.window = bootWindow);

const {default: DomEvents, idOf, unshadowed} = await import('../src/main/DomEvents.mjs');

hadWindow || delete globalThis.window;

describe('src/main/DomEvents.mjs: a form with fields named like its properties', () => {
    let dom, form, input, useDomIds, formClass, sent, sendMessageToApp;

    beforeEach(() => {
        dom = new JSDOM(`<body><form id="row-1" data-neo-id="neo-row-1" class="go-row">
            <input id="field-1" name="id"><input name="getAttribute"><input name="dataset">
            <input name="style"><input name="hidden"><input name="tagName"></form></body>`);
        form  = dom.window.document.getElementById('row-1');
        input = dom.window.document.getElementById('field-1');
        // browsers expose a form's named fields as its properties; jsdom does not, so as own properties
        for (const field of form.elements) {
            Object.defineProperty(form, field.name, {value: field, configurable: true})
        }
        formClass = globalThis.HTMLFormElement;
        globalThis.HTMLFormElement = dom.window.HTMLFormElement;
        useDomIds = Neo.config.useDomIds;
        sent = [];
        sendMessageToApp = DomEvents.sendMessageToApp;
        DomEvents.sendMessageToApp = data => sent.push(structuredClone(data))
    });
    afterEach(() => {
        globalThis.HTMLFormElement = formClass;
        Neo.config.useDomIds = useDomIds;
        DomEvents.sendMessageToApp = sendMessageToApp
    });

    it('the plain form properties are the fields (why the override exists)', () => {
        assert.equal(form.id, input);
        assert.equal(typeof form.getAttribute, 'object')
    });

    it('getTargetData() of the form has its string id, tag and classes', () => {
        Neo.config.useDomIds = true;
        const data = DomEvents.getTargetData(form);

        assert.equal(data.id, 'row-1');
        assert.equal(data.tagName, 'form');
        assert.deepEqual(data.cls, ['go-row']);
        assert.equal(data.data.neoId, 'neo-row-1');
        assert.equal(data.hidden, false);
        assert.doesNotThrow(() => structuredClone(data))
    });

    it('an event inside the form carries the form id in its path and can be posted', () => {
        Neo.config.useDomIds = true;
        let data;
        input.addEventListener('click', e => data = DomEvents.getEventData(e));
        input.dispatchEvent(new dom.window.MouseEvent('click', {bubbles: true}));

        assert.equal(data.target.id, 'field-1');
        assert.ok(data.path.some(node => node.id === 'row-1'));
        assert.doesNotThrow(() => structuredClone(data))
    });

    it('a local listener (domEventListener) on the form posts the form id', () => {
        Neo.config.useDomIds = true;
        const worker = Neo.worker;
        Neo.worker = {Manager: {sendMessage: (dest, data) => sent.push(structuredClone(data))}};
        try {
            form.addEventListener('click', e => DomEvents.domEventListener(e));
            form.dispatchEvent(new dom.window.MouseEvent('click', {bubbles: true}))
        } finally {
            Neo.worker = worker
        }

        assert.equal(sent.length, 1);
        assert.equal(sent[0].data.id, 'row-1');
        assert.equal(sent[0].data.target.id, 'row-1')
    });

    it('idOf() reads the DOM id or data-neo-id past shadowing fields', () => {
        Neo.config.useDomIds = true;
        assert.equal(idOf(form), 'row-1');
        assert.equal(idOf(input), 'field-1');
        Neo.config.useDomIds = false;
        assert.equal(idOf(form), 'neo-row-1')
    });

    it('getPathFromElement() and getSelectionPath() walk up past fields named parentNode and id', () => {
        Neo.config.useDomIds = true;
        Object.defineProperty(form, 'parentNode', {value: input, configurable: true});
        input.id = 'field__1';

        const path = DomEvents.getPathFromElement(input);
        assert.equal(path[1], form);
        assert.equal(path.at(-1), dom.window.document);
        assert.deepEqual(DomEvents.getSelectionPath([], input).map(node => node.id).slice(-2), ['row-1', 'field__1'])
    });

    it('a mouseenter from the form posts the form id; other events keep their identity', () => {
        Neo.config.useDomIds = true;
        let seen;
        const event = new dom.window.MouseEvent('mouseenter'),
              plain = new dom.window.MouseEvent('mouseleave'),
              getMouseEventData = DomEvents.getMouseEventData;
        Object.defineProperty(event, 'fromElement', {value: form, configurable: true});
        DomEvents.getMouseEventData = e => (seen = e, {});
        // the pointer moved before the enter: an enter of a still pointer waits (hoverGate.mjs)
        bootWindow.document.dispatchEvent(new bootWindow.MouseEvent('mousemove', {clientX: 1}));
        try {
            DomEvents.onMouseEnter(event);
            DomEvents.onMouseLeave(plain);
            assert.equal(seen, plain)
        } finally {
            DomEvents.getMouseEventData = getMouseEventData
        }
        assert.equal(sent[0].fromElementId, 'row-1')
    });

    it('unshadowed() leaves other nodes alone and does not wrap a view twice', () => {
        const view = unshadowed(form);

        assert.equal(unshadowed(input), input);
        assert.equal(unshadowed(view), view);
        assert.equal(unshadowed(view).id, 'row-1')
    })
});
