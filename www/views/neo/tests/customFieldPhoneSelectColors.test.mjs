// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {cellHtml, getType} = await import('../src/customfields/types.mjs'),
      {PHONE_WIDTH}       = await import('../src/util/device.mjs');

// ExtJS customfields/FormFieldSet.js:9-11: one column on a mobile device. A CSS rule, so it holds in a dialog too
// (watchPhone() needs a viewport above the component) and follows a rotated phone.
describe('GO.customfields.FormFieldSet in a phone-wide window', () => {
    it('stacks the columns (go-cf-columns) at the phone width of util/device.mjs', () => {
        const scss  = fs.readFileSync(new URL('../resources/scss/src/apps/go/customfields/FormFieldSet.scss', import.meta.url), 'utf8'),
              media = scss.match(/@media \(max-width: (\d+)px\) \{([^}]*)\}/);

        assert.ok(media, 'a max-width media query');
        assert.equal(Number(media[1]), PHONE_WIDTH);
        assert.match(media[2], /\.go-cf-columns \{/);
        assert.match(media[2], /flex-direction\s*:\s*column;/);
        assert.match(media[2], /align-items\s*:\s*stretch;/)
    });
});

// ExtJS customfields/type/Select.js:28-51 (detail) and :163-182 (column, render mode "cell")
describe('custom field type Select option colours', () => {
    const field = {type: 'Select', databaseName: 'state', name: 'State', dataType: {options: [
        {id: 1, text: 'Plain'},
        {id: 2, text: 'Both', foregroundColor: 'FFFFFF', backgroundColor: 'C62828', renderMode: 'cell'},
        {id: 3, text: 'Fore', foregroundColor: '1565C0', renderMode: 'row'},
        {id: 4, text: 'Bad', foregroundColor: 'red;x:"', backgroundColor: 'url(x)', renderMode: 'cell'},
        {id: 5, text: 'Parent', children: [{id: 6, text: '<b>', backgroundColor: '2E7D32', renderMode: 'cell'}]},
        {id: 7, text: 'Odd', backgroundColor: '12345', renderMode: 'cell'},
        {id: 8, text: 'Gone', backgroundColor: '9E9E9E', renderMode: 'cell', enabled: false}
    ]}};

    const detail = v => getType(field).detailHtml(field, v);

    it('shows the option in its colours in the detail view, a background as a status chip', () => {
        assert.equal(detail(1), 'Plain');
        assert.equal(detail(2), '<div class="go-cf-status" style="color:#FFFFFF;background-color:#C62828;">Both</div>');
        // the detail view ignores the render mode, as ExtJS
        assert.equal(detail(3), '<div style="color:#1565C0;">Fore</div>');
        assert.equal(detail(6), '<div class="go-cf-status" style="background-color:#2E7D32;">Parent &gt; &lt;b&gt;</div>');
        assert.equal(detail(99), null);
        assert.equal(detail(null), null)
    });

    it('takes only hex colours, so an option cannot inject styles or markup', () => {
        assert.equal(detail(4), 'Bad');
        // CSS has no 5 or 7 digit colours: no chip without a colour
        assert.equal(detail(7), 'Odd')
    });

    it('still shows a value saved with an option that was disabled later', () => {
        assert.equal(detail(8), '<div class="go-cf-status" style="background-color:#9E9E9E;">Gone</div>');
        assert.equal(getType({...field, type: 'MultiSelect'}).detailHtml(field, [1, 8]), 'Plain, Gone')
    });

    it('colours a grid cell only in render mode "cell"', () => {
        assert.equal(cellHtml(field, 2), '<div class="go-cf-status" style="color:#FFFFFF;background-color:#C62828;">Both</div>');
        // "row" colours the whole row (rowStyle()), not the cell
        assert.equal(cellHtml(field, 3), 'Fore');
        assert.equal(cellHtml(field, 1), 'Plain');
        assert.equal(cellHtml(field, null), '')
    });
});
