// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: AttachmentsField} = await import('../src/form/AttachmentsField.mjs');

describe('GO.form.AttachmentsField addButtons', () => {
    it('renders a button per entry after "Attach files" and fires addButtonClick with its action', () => {
        const field  = Neo.create(AttachmentsField, {appName: 'test', addButtons: [{action: 'folder', text: 'From folder', icon: 'folder'}]}),
              fired  = [],
              button = field.vdom.cn[3];

        assert.equal(button.tag, 'button');
        assert.equal(button['data-action'], 'folder');
        assert.equal(button.cn[1].text, 'From folder');
        // the error node stays last: validate() writes to it
        assert.ok(field.vdom.cn.at(-1).cls.includes('go-attachmentsfield-error'));

        field.on('addButtonClick', ({action}) => fired.push(action));
        field.onAddButtonClick({path: [{data: {}}, {data: {action: 'folder'}}]});
        field.disabled = true;
        field.onAddButtonClick({path: [{data: {action: 'folder'}}]});
        assert.deepEqual(fired, ['folder']);

        field.required = true;
        assert.equal(field.validate(false), false);
        assert.ok(field.vdom.cn.at(-1).text);
        field.destroy()
    });

    it('has no extra buttons by default', () => {
        const field = Neo.create(AttachmentsField, {appName: 'test'});

        assert.equal(field.vdom.cn.length, 4);
        field.destroy()
    });
});
