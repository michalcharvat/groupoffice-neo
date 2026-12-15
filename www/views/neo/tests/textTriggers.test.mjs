// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// src/form/textTriggers.mjs: triggers change after construction, on a text area and a type-ahead combo too.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

await import('../src/form/textTriggers.mjs');
const {default: TextField}  = await import('../node_modules/neo.mjs/src/form/field/Text.mjs'),
      {default: TextArea}   = await import('../node_modules/neo.mjs/src/form/field/TextArea.mjs'),
      {default: ComboBox}   = await import('../node_modules/neo.mjs/src/form/field/ComboBox.mjs'),
      {default: Trigger}    = await import('../node_modules/neo.mjs/src/form/field/trigger/Base.mjs'),
      {default: Clear}      = await import('../node_modules/neo.mjs/src/form/field/trigger/Clear.mjs');

class MicTrigger extends Trigger {
    static config = {className: 'Test.textTriggers.Mic', type: 'testMic', weight: 40}
}
Neo.setupClass(MicTrigger);

class StartTrigger extends Trigger {
    static config = {className: 'Test.textTriggers.Start', type: 'testStart', align: 'start'}
}
Neo.setupClass(StartTrigger);

const box  = field => field.vdom.cn[2],
      // what the box shows, in order: trigger types (Text.getTriggerId(): <field id>-trigger-<type>) and the input's tag
      shows = field => box(field).cn.map(child => child.componentId ? child.componentId.split('-trigger-')[1]
          : (child.flag === 'neo-real-input' ? child.tag : child.cls?.[0]));

describe('GO text field triggers (textTriggers)', () => {
    it('a text area takes triggers after construction: the wrapper holds the textarea once, no cyclic vdom', () => {
        const area = Neo.create(TextArea, {name: 'notes'});

        assert.equal(box(area).tag, 'textarea');
        area.triggers = [...area.triggers || [], MicTrigger];

        assert.equal(box(area).id, area.getInputWrapperId());
        assert.deepEqual(shows(area), ['textarea', 'testMic']);
        assert.doesNotThrow(() => JSON.stringify(area.vdom));
        assert.equal(area.getInputEl().cn, undefined);

        area.triggers = [...area.triggers, StartTrigger];
        assert.deepEqual(shows(area), ['testStart', 'textarea', 'testMic']);

        // no triggers: the bare textarea again, with the wrapper's width
        area.triggers = [];
        assert.equal(box(area).tag, 'textarea');
        assert.equal(area.getTrigger('testMic'), null);
        area.destroy()
    });

    it('a text area configured with triggers keeps them when more are added', () => {
        const area = Neo.create(TextArea, {triggers: [MicTrigger]});

        assert.deepEqual(shows(area), ['textarea', 'testMic']);
        area.triggers = [...area.triggers, Clear];
        assert.deepEqual(shows(area), ['textarea', 'testMic', 'clear']);
        assert.doesNotThrow(() => JSON.stringify(area.vdom));
        area.destroy()
    });

    it('removes several triggers at once', () => {
        const text = Neo.create(TextField, {triggers: [StartTrigger, MicTrigger, Clear]});

        assert.doesNotThrow(() => text.triggers = []);
        assert.equal(box(text).tag, 'input');
        assert.equal(text.getTrigger('testMic'), null);
        text.destroy()
    });

    it('a type-ahead combo keeps the hint around its input when a trigger is added', () => {
        const combo = Neo.create(ComboBox, {typeAhead: true, store: {model: {fields: [{name: 'id'}, {name: 'name'}]}, data: []}}),
              hint  = () => box(combo).cn.find(child => child.cls?.includes('neo-input-field-wrapper'));

        assert.ok(hint(), 'hint before');
        combo.triggers = [...combo.triggers, MicTrigger];
        assert.ok(hint(), 'hint after');
        assert.equal(hint().cn[1].flag, 'neo-real-input');
        assert.ok(combo.getTrigger('testMic'));
        assert.ok(combo.getTrigger('picker'));
        combo.destroy()
    });

    it('show() / hide() of a trigger set its hidden (its style), as set({hidden}) runs show() on a hidden one', () => {
        const text = Neo.create(TextField, {triggers: [MicTrigger]}),
              mic  = text.getTrigger('testMic');

        mic.set({hidden: true});
        assert.equal(mic.style.display, 'none');
        assert.equal(mic.vdom.removeDom, undefined);
        mic.set({hidden: false});
        assert.equal(mic.hidden, false);
        assert.equal(mic.style.display, 'inherit');
        mic.hide();
        assert.equal(mic.hidden, true);
        assert.equal(mic.vdom.removeDom, undefined);
        text.destroy()
    });

    it('leaves the triggers\' vnodes to the render (no updateTriggerVnodes())', async () => {
        const text = Neo.create(TextField, {});
        let called = false;

        text.updateTriggerVnodes = () => called = true;
        text.triggers = [MicTrigger];
        await text.timeout(20);
        assert.equal(called, false);
        assert.deepEqual(shows(text), ['input', 'testMic']);
        text.destroy()
    })
});
