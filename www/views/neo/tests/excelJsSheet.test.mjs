// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep excelJsSheet
// src/main/excelJsSheet.mjs, the formatted xlsx preview of GO.main.addon.ExcelJs, on stand-in ExcelJS worksheets
import assert from 'node:assert/strict';
import {applyTint, colorOf, columnName, formatNumber, formatText, renderSheet, usedBox, visibleSheets} from '../src/main/excelJsSheet.mjs';

/**
 * A stand-in for an ExcelJS worksheet with what the renderer reads.
 * @param {Object} cells {'row:col': {value, style, numFmt, result}}
 * @param {Object} [options] {merges: {'1:1': [bottom, right]}, hiddenRows, hiddenCols}
 */
function worksheet(cells, {merges = {}, hiddenRows = [], hiddenCols = []} = {}) {
    const rows = new Map(), _merges = {};

    for (const [key, cell] of Object.entries(cells)) {
        const [r, c] = key.split(':').map(Number);

        Object.assign(cell, {row: r, col: c, address: columnName(c) + r});
        rows.has(r) || rows.set(r, []);
        rows.get(r).push(c)
    }

    for (const [key, [bottom, right]] of Object.entries(merges)) {
        const [top, left] = key.split(':').map(Number),
              master      = cells[key];

        _merges[master.address] = {top, left, bottom, right};

        for (let r = top; r <= bottom; r++) {
            for (let c = left; c <= right; c++) {
                const cell = cells[r + ':' + c] ??= {row: r, col: c};

                // as ExcelJS: every cell of a merge holds the master's value
                Object.assign(cell, {isMerged: true, master, value: master.value});
                rows.has(r) || rows.set(r, []);
                rows.get(r).includes(c) || rows.get(r).push(c)
            }
        }
    }

    return {
        properties: {},
        views     : [],
        _merges,
        findRow  : r => rows.has(r) || hiddenRows.includes(r) ? {hidden: hiddenRows.includes(r)} : undefined,
        findCell : (r, c) => cells[r + ':' + c],
        getColumn: c => ({hidden: hiddenCols.includes(c)}),
        eachRow(options, fn) {
            [...rows.keys()].sort((a, b) => a - b).forEach(r => fn({
                eachCell: (o, f) => rows.get(r).sort((a, b) => a - b).forEach(c => {
                    const cell = cells[r + ':' + c];

                    cell.value != null && cell.value !== '' && f(cell, c)
                })
            }, r))
        }
    }
}

const render = (cells, options) => renderSheet({}, worksheet(cells, options), 'go-xl-1');

describe('excelJsSheet (formatted xlsx preview)', () => {
    it('escapes text, links only http(s) and mailto, drops unsafe font names and colours', () => {
        const {html} = render({
            '1:1': {value: '<img src=x onerror=alert(1)>'},
            '1:2': {value: {text: 'bad', hyperlink: 'javascript:alert(1)'}},
            '1:3': {value: {text: 'ok', hyperlink: 'https://example.com/?a="b"'}},
            '1:4': {value: 'f', style: {font: {name: 'x"}</style><script>', color: {argb: 'red;x'}}}},
            '1:5': {value: {richText: [{text: '<b>', font: {bold: true}}]}}
        });

        assert.ok(!html.includes('<img') && html.includes('&lt;img src=x onerror=alert(1)&gt;'));
        assert.ok(!html.includes('javascript:') && html.includes('>bad<'));
        assert.ok(html.includes('<a href="https://example.com/?a=&quot;b&quot;" target="_blank" rel="noopener noreferrer">ok</a>'));
        assert.ok(html.includes('font-family:"xstylescript",Calibri') && !html.includes('<script>'));
        assert.ok(!html.includes('red;x'));
        assert.match(html, /<span class="go-xl-s\d+">&lt;b&gt;<\/span>/);
    });

    it('scopes the generated classes to the element id; one class per distinct style', () => {
        const {html} = render({'1:1': {value: 1, style: {font: {bold: true}}}, '1:2': {value: 2, style: {font: {bold: true}}}});

        assert.match(html, /^<style>#go-xl-1 \.go-xl-s0\{font-weight:bold;text-align:right\}<\/style>/);
        assert.equal(html.match(/class="go-xl-s0"/g).length, 2);
    });

    it('shows a cached formula result of 0 or FALSE, booleans and errors', () => {
        const {html} = render({
            '1:1': {value: {formula: 'A2-A2'}, result: 0},
            '1:2': {value: {formula: 'A2>1'}, result: false},
            '1:3': {value: {error: '#DIV/0!'}}
        });

        assert.match(html, /<td class="go-xl-s\d+">0<\/td>/);
        assert.ok(html.includes('>FALSE</td>') && html.includes('>#DIV/0!</td>'));
    });

    it('draws a merge once from its top-left cell, with the right border of its edge cell', () => {
        const cells = {
                  '1:1': {value: 'merged'},
                  '1:2': {value: null, style: {border: {right: {style: 'thin', color: {argb: 'FF00FF00'}}}}},
                  '3:1': {value: 'below'}
              },
              {html} = render(cells, {merges: {'1:1': [2, 2]}});

        assert.match(html, /<td rowspan="2" colspan="2" class="go-xl-s\d+">merged<\/td>/);
        assert.ok(html.includes('border-right:1px solid #00FF00'));
        assert.equal(html.match(/merged/g).length, 1);
        // row 2 is fully covered by the merge: only its row header
        assert.match(html, /<th>2<\/th><\/tr>/);
    });

    it('leaves out hidden rows and columns; a value from a file key like "constructor" is ignored', () => {
        const {html} = render({
            '1:1': {value: 'a'}, '1:2': {value: 'hidden column'}, '2:1': {value: 'hidden row'},
            '3:1': {value: 'c', style: {alignment: {vertical: 'constructor', horizontal: '__proto__'}}}
        }, {hiddenRows: [2], hiddenCols: [2]});

        assert.ok(!html.includes('hidden') && html.includes('>c</td>'));
        assert.ok(!html.includes('<th>B</th>') && !html.includes('<th>2</th>'));
    });

    it('lets text run on into empty neighbours, not into a filled cell', () => {
        const {html} = render({'1:1': {value: 'long text'}, '1:3': {value: 'x'}});

        // two default columns of 64px each
        assert.ok(html.includes('<div class="go-xl-run" style="width:128px">long text</div>'));
    });

    it('caps rows and columns from A1 unless the data starts far away; empty sheet', () => {
        const cells = {};

        for (let r = 1; r <= 12; r++) {
            cells[r + ':1'] = {value: r}
        }

        cells['1:30'] = {value: 'far right'};

        assert.deepEqual(usedBox(worksheet(cells), 10, 5), {top: 1, bottom: 10, left: 1, right: 5, rowsCut: true, columnsCut: true});
        assert.deepEqual(usedBox(worksheet({'50:20': {value: 1}}), 10, 5), {top: 50, bottom: 50, left: 20, right: 20, rowsCut: false, columnsCut: false});
        assert.equal(usedBox(worksheet({}), 10, 5), null);
        assert.deepEqual(render({}), {html: '', rowsCut: false, columnsCut: false});
    });

    it('formats text and numbers like Excel', () => {
        assert.equal(formatText('abc', '"Name: "@'), 'Name: abc');
        assert.equal(formatText('abc', '0;-0;0;'), '');
        assert.equal(formatText('abc', '0.00'), 'abc');

        const SSF = {format: (fmt, v) => {
            if (/[^\\]\.y/.test(fmt)) {
                throw new Error('bad second format')
            }

            return fmt + '|' + v
        }};

        assert.equal(formatNumber(3, '0.0', {SSF}), '0.0|3');
        // a bare dot in a date format is escaped on the second attempt
        assert.equal(formatNumber(new Date(Date.UTC(2026, 0, 1)), 'dd.mm.yyyy', {SSF}), 'dd\\.mm\\.yyyy|46023');
        assert.equal(formatNumber(1.5, '0.0', {}), '1.5');
        assert.equal(formatNumber(new Date(Date.UTC(2026, 0, 1)), null, {}), '2026-01-01');
    });

    it('colours: argb, theme with tint, indexed; tabs of the visible sheets', () => {
        const ctx = {theme: ['FFFFFF', '000000']};

        assert.equal(colorOf({argb: 'FF1A2B3C'}, ctx), '1A2B3C');
        assert.equal(colorOf({theme: 1, tint: 0.5}, ctx), applyTint('000000', 0.5));
        assert.equal(applyTint('000000', 0.5), '808080');
        assert.equal(colorOf({indexed: 2}, ctx), 'FF0000');
        assert.equal(colorOf({argb: 'nope'}, ctx), null);

        const a = {state: 'visible'}, b = {state: 'hidden'}, c = {state: 'visible'};

        assert.deepEqual(visibleSheets({worksheets: [a, b, c], views: [{activeTab: 2}]}), {sheets: [a, c], active: 1});
        assert.deepEqual(visibleSheets({worksheets: [a, b], views: [{activeTab: 1}]}), {sheets: [a], active: 0});
        assert.equal(columnName(28), 'AB');
    });
});
