// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {columnsHtml} = await import('../src/customfields/DetailFieldsets.mjs');

describe('custom field detail columns (GOUI DetailFieldset.addInColumns())', () => {
    const rows = ['a', 'b', 'c', 'd', 'e'];

    it('keeps one list for one column or none set', () => {
        assert.equal(columnsHtml(rows, 1), 'abcde');
        assert.equal(columnsHtml(rows, undefined), 'abcde');
        assert.equal(columnsHtml(['a'], 3), 'a');
    });

    it('splits the rows into columns, the first one takes the remainder', () => {
        assert.equal(columnsHtml(rows, 2),
            '<div class="go-cf-detail-columns"><div class="go-cf-detail-column">abc</div><div class="go-cf-detail-column">de</div></div>');
        assert.equal(columnsHtml(rows, 3),
            '<div class="go-cf-detail-columns"><div class="go-cf-detail-column">abc</div><div class="go-cf-detail-column">d</div><div class="go-cf-detail-column">e</div></div>');
    });

    it('makes no empty columns when there are fewer rows than columns', () => {
        assert.equal(columnsHtml(['a', 'b'], 4).match(/go-cf-detail-column"/g).length, 2);
    });
});
