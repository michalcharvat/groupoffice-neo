// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GOUI form details of the core member diff (docs/neo-core-member-diff.md, GOUI): ChipsField keyboard chip
// selection, Ctrl/Cmd+Enter saves from the HTML editor, the field icon trigger, RadioGroup type 'button'.
// Ctrl/Cmd+Enter in isSubmitEnter(): tests/submitOnEnter.test.mjs. Browser: e2e/formGouiDetails.spec.mjs.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ChipsField}                = await import('../src/form/ChipsField.mjs'),
      {default: HtmlEditor}                = await import('../src/form/HtmlEditor.mjs'),
      {default: MarkdownField}             = await import('../src/form/MarkdownField.mjs'),
      {default: Chips}                     = await import('../src/form/Chips.mjs'),
      {default: Dialog}                    = await import('../src/form/Dialog.mjs'),
      {default: RadioGroup}                = await import('../src/form/RadioGroup.mjs'),
      {icon, IconTrigger}                  = await import('../src/form/AffixTrigger.mjs');

describe('ChipsField keyboard chip selection (GOUI ChipsField)', () => {
    const selected = field => field.createChips().map(chip => chip.cls.includes('go-chip-selected'));

    it('ArrowLeft selects the last chip, then the one before; ArrowRight goes back to the input', () => {
        const field = Neo.create(ChipsField, {appName: 'test', value: ['a', 'b', 'c']});

        field.onKeyDown({key: 'ArrowLeft'});
        assert.deepEqual(selected(field), [false, false, true]);
        field.onKeyDown({key: 'ArrowLeft'});
        assert.equal(field.selectedIndex, 1);
        // the first chip stays selected
        field.onKeyDown({key: 'ArrowLeft'});
        field.onKeyDown({key: 'ArrowLeft'});
        assert.equal(field.selectedIndex, 0);
        field.onKeyDown({key: 'ArrowRight'});
        field.onKeyDown({key: 'ArrowRight'});
        assert.equal(field.selectedIndex, 2);
        field.onKeyDown({key: 'ArrowRight'});
        assert.equal(field.selectedIndex, -1);
        assert.deepEqual(selected(field), [false, false, false]);
        field.destroy()
    });

    it('Delete and Backspace remove the selected chip and select the next one', () => {
        const field = Neo.create(ChipsField, {appName: 'test', value: ['a', 'b', 'c']});

        field.onKeyDown({key: 'ArrowLeft'});
        field.onKeyDown({key: 'ArrowLeft'});
        field.onKeyDown({key: 'Delete'});
        assert.deepEqual(field.value, ['a', 'c']);
        assert.equal(field.selectedIndex, 1);
        field.onKeyDown({key: 'Backspace'});
        assert.deepEqual(field.value, ['a']);
        // past the last chip: none selected
        assert.equal(field.selectedIndex, -1);
        // nothing selected: Backspace removes the last chip as before
        field.onKeyDown({key: 'Backspace'});
        assert.deepEqual(field.value, []);
        field.destroy()
    });

    it('keeps the arrow keys for the caret while text is typed, another key ends the selection', () => {
        const field = Neo.create(ChipsField, {appName: 'test', value: ['a', 'b']});

        field.inputText = 'x';
        field.onKeyDown({key: 'ArrowLeft'});
        assert.equal(field.selectedIndex, -1);

        field.inputText = '';
        field.onKeyDown({key: 'ArrowLeft'});
        assert.equal(field.selectedIndex, 1);
        field.onKeyDown({key: 'y'});
        assert.equal(field.selectedIndex, -1);
        assert.deepEqual(field.value, ['a', 'b']);
        field.destroy()
    });

    it('a value from outside drops the selection; read-only fields do not select', () => {
        const field = Neo.create(ChipsField, {appName: 'test', value: ['a', 'b']});

        field.onKeyDown({key: 'ArrowLeft'});
        field.value = ['c'];
        assert.equal(field.selectedIndex, -1);

        field.readOnly = true;
        field.onKeyDown({key: 'ArrowLeft'});
        assert.equal(field.selectedIndex, -1);
        field.destroy()
    });

    it('announces the selected chip in a status region (the focus stays in the input)', async () => {
        const field = Neo.create(ChipsField, {appName: 'test', value: ['a', 'b'], chipRenderer: v => 'T' + v}),
              live  = () => field.boxNode.cn.find(node => node.cls?.includes('go-chips-live'));

        await field.resolveTexts();
        assert.equal(live().role, 'status');
        assert.equal(live().text, '');
        field.onKeyDown({key: 'ArrowLeft'});
        assert.equal(live().text, 'Tb');
        field.onKeyDown({key: 'Escape'});
        assert.equal(live().text, '');
        field.destroy()
    });

    it('Chips: ArrowDown opens the menu and ends the chip selection', () => {
        const field = Neo.create(Chips, {appName: 'test', value: [1, 2]});

        field.showMenu = () => {};
        field.onKeyDown({key: 'ArrowLeft'});
        assert.equal(field.selectedIndex, 1);
        field.onKeyDown({key: 'ArrowDown'});
        assert.equal(field.selectedIndex, -1);
        field.destroy()
    });

    it('lets Ctrl/Cmd+Enter submit the form, keeps plain Enter', () => {
        const field = Neo.create(ChipsField, {appName: 'test'});

        assert.equal(field.ownsEnterKey({key: 'Enter'}), true);
        assert.equal(field.ownsEnterKey({key: 'Enter', ctrlKey: true}), false);
        assert.equal(field.ownsEnterKey({key: 'Enter', metaKey: true}), false);
        field.destroy()
    });
});

describe('HtmlEditor Ctrl/Cmd+Enter saves its form dialog (GOUI Form)', () => {
    it('marks GO.form.Dialog as the form dialog the editor looks for', () => {
        assert.equal(Dialog.prototype.isFormDialog, true);
    });

    it('a Markdown text area leaves Ctrl/Cmd+Enter to the form, plain Enter adds a line', () => {
        assert.equal(MarkdownField.prototype.ownsEnterKey({key: 'Enter'}), true);
        assert.equal(MarkdownField.prototype.ownsEnterKey({key: 'Enter', ctrlKey: true}), false);
        assert.equal(MarkdownField.prototype.ownsEnterKey({key: 'Enter', metaKey: true}), false);
        // the HTML editor saves through its own ctrlenter
        assert.equal(HtmlEditor.prototype.ownsEnterKey({key: 'Enter', ctrlKey: true}), true);
    });

    it('fires ctrlenter and submits the dialog it is in', async () => {
        const field       = Neo.create(HtmlEditor, {appName: 'test', value: '<p>a</p>', windowId: 'w1'}),
              importAddon = Neo.Main.importAddon,
              events      = [];

        let submits = 0,
            asked   = null;

        Neo.Main.importAddon = async () => {};
        Object.defineProperty(field, 'addon', {value: {createInstance: async () => {}, setReadOnly: async () => {}, destroyInstance: async () => '<p>a</p>'}});

        try {
            field.mounted = true;
            await new Promise(resolve => setTimeout(resolve, 0));

            field.on('ctrlenter', () => events.push('ctrlenter'));
            field.up = config => {asked = config; return {submit: () => submits++}};

            field.onHtmlCtrlEnter({id: field.id});
            assert.deepEqual(events, ['ctrlenter']);
            assert.deepEqual(asked, {isFormDialog: true});
            assert.equal(submits, 1);

            // outside a dialog only the event
            field.up = () => null;
            field.onHtmlCtrlEnter({id: field.id});
            assert.equal(events.length, 2);

            // another editor's message, or a read-only editor: nothing
            field.up = () => ({submit: () => submits++});
            field.onHtmlCtrlEnter({id: 'other'});
            field.readOnly = true;
            field.onHtmlCtrlEnter({id: field.id});
            assert.equal(submits, 1);
            assert.equal(events.length, 2)
        } finally {
            Neo.Main.importAddon = importAddon;
            field.mounted = false;
            field.destroy()
        }
    });
});

describe('field icon (GOUI Field icon)', () => {
    it('icon() is a decorative Material icon trigger at the start of the box', () => {
        const config = icon('search');

        assert.equal(config.module, IconTrigger);
        assert.equal(config.text, 'search');

        const trigger = Neo.create(IconTrigger, {appName: 'test', text: 'search'});

        assert.equal(trigger.align, 'start');
        assert.equal(trigger.type, 'icon');
        assert.equal(trigger.vdom.tag, 'i');
        assert.equal(trigger.vdom['aria-hidden'], 'true');
        assert.ok(trigger.cls.includes('go-icon'));
        assert.ok(trigger.cls.includes('go-field-icon'));
        trigger.destroy()
    });
});

describe('RadioGroup type (GOUI RadioField type)', () => {
    const optionsOf = group => group.items.find(item => item.cls?.includes('go-radiogroup-options'));

    it("type 'button' shows the options as segments, the default stays radio buttons", () => {
        const buttons = Neo.create(RadioGroup, {appName: 'test', name: 'freeBusyStatus', type: 'button',
                  options: [{label: 'Busy', value: 'busy'}, {label: 'Free', value: 'free'}]}),
              boxes   = Neo.create(RadioGroup, {appName: 'test', name: 'r', options: [{label: 'A', value: 'a'}]});

        assert.ok(optionsOf(buttons).cls.includes('go-segments'));
        assert.equal(boxes.type, 'box');
        assert.ok(!optionsOf(boxes).cls.includes('go-segments'));

        // still one form value
        buttons.applyValue('free', true);
        assert.equal(buttons.getSubmitValue(), 'free');

        buttons.destroy();
        boxes.destroy()
    });
});
