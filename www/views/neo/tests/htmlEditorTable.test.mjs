// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {readTable, applyTable, resizeElement} from '../src/main/htmlEditorTable.mjs';

describe('HtmlEditor tables and resize (main/htmlEditorTable.mjs)', () => {
    let doc;

    beforeEach(() => {
        doc = new JSDOM('<body></body>').window.document
    });

    const config = (more = {}) => ({rows: 2, columns: 3, caption: '', padding: 2, spacing: 0, align: 'left', borders: true, ...more});

    it('applyTable() builds a new table that readTable() reads back', () => {
        const table = doc.createElement('table');

        applyTable(table, config({caption: ' Totals ', align: 'center'}));

        assert.equal(table.rows.length, 2);
        assert.equal(table.rows[0].cells.length, 3);
        assert.equal(table.rows[1].cells[2].innerHTML, '<br>');
        assert.equal(table.getAttribute('border'), '1');
        assert.equal(table.style.borderCollapse, 'collapse');
        assert.deepEqual(readTable(table),
            {rows: 2, columns: 3, caption: 'Totals', padding: 2, spacing: 0, align: 'center', borders: true})
    });

    it('applyTable() changes rows and columns at the end and keeps the other cells', () => {
        const table = doc.createElement('table');

        applyTable(table, config());
        table.rows[0].cells[0].textContent = 'keep';
        table.rows[1].cells[2].textContent = 'gone';

        applyTable(table, config({rows: 3, columns: 2, spacing: 4, borders: false}));

        assert.equal(table.rows.length, 3);
        assert.ok([...table.rows].every(row => row.cells.length === 2));
        assert.equal(table.rows[0].cells[0].textContent, 'keep');
        assert.ok(!table.textContent.includes('gone'));
        assert.equal(table.getAttribute('border'), '0');
        assert.equal(table.style.borderCollapse, '');
        // left alignment leaves no empty style attributes behind
        assert.equal(table.querySelector('td[style]'), null)
    });

    it('applyTable() clamps numbers and removes an emptied caption', () => {
        const table = doc.createElement('table');

        applyTable(table, config({rows: 999, columns: 'x', caption: 'C', padding: -5}));
        assert.equal(table.rows.length, 100);
        assert.equal(table.rows[0].cells.length, 1);
        assert.equal(table.getAttribute('cellpadding'), '0');

        applyTable(table, config({caption: '  '}));
        assert.equal(table.caption, null)
    });

    it('applyTable() keeps tables above the limits and counts colspan', () => {
        const table = doc.createElement('table');

        table.innerHTML = '<thead><tr><th colspan="2">h</th></tr></thead><tbody><tr>' + '<td>x</td>'.repeat(21) + '</tr></tbody>';
        table.rows[0].cells[0].colSpan = 21;
        assert.equal(readTable(table).columns, 21);

        applyTable(table, {...readTable(table), caption: 'only the caption'});
        assert.equal(table.rows[1].cells.length, 21);
        assert.equal(table.rows[0].cells.length, 1)
    });

    it('readTable() sees legacy CSS borders, applyTable() removes them when unchecked', () => {
        const table = doc.createElement('table');

        table.innerHTML = '<tbody><tr><td style="border: 0.5px solid black">a</td></tr></tbody>';
        table.setAttribute('border', '0');
        assert.equal(readTable(table).borders, true);

        applyTable(table, {...readTable(table), borders: false});
        assert.equal(table.rows[0].cells[0].style.borderStyle, '')
    });

    it('resizeElement() sizes images by attributes with their ratio, tables by style', () => {
        const img   = doc.createElement('img'),
              table = doc.createElement('table');

        img.setAttribute('style', 'width: 500px; height: 250px');
        resizeElement(img, 200.4, .5);
        assert.equal(img.getAttribute('width'), '200');
        assert.equal(img.getAttribute('height'), '100');
        assert.equal(img.hasAttribute('style'), false);

        resizeElement(img, 3, .5);
        assert.equal(img.getAttribute('width'), '16');

        resizeElement(table, 321);
        assert.equal(table.style.width, '321px')
    })
});
