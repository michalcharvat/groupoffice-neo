// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// src/download.mjs: file names of downloadContent()
import assert from 'node:assert/strict';
import {safeFileName} from '../src/download.mjs';

describe('safeFileName (download)', () => {
    it('keeps a plain name', () => {
        assert.equal(safeFileName('Offer 2026.json'), 'Offer 2026.json');
        assert.equal(safeFileName('Šablona – faktura.json'), 'Šablona – faktura.json');
    });

    it('replaces path separators and reserved characters', () => {
        assert.equal(safeFileName('a/b\\c:d*e?f"g<h>i|j.json'), 'a_b_c_d_e_f_g_h_i_j.json');
        assert.equal(safeFileName('line\nbreak\t.json'), 'line_break_.json');
    });

    it('trims spaces and dots, falls back when nothing is left', () => {
        assert.equal(safeFileName('  .hidden. '), 'hidden');
        assert.equal(safeFileName(''), 'download');
        assert.equal(safeFileName(null, 'template.json'), 'template.json');
        assert.equal(safeFileName('...', 'template.json'), 'template.json');
        assert.equal(safeFileName('', 'a/b.json'), 'a_b.json');
        assert.equal(safeFileName('', '...'), 'download');
    });

    it('prefixes Windows device names', () => {
        assert.equal(safeFileName('CON.json'), '_CON.json');
        assert.equal(safeFileName('lpt1'), '_lpt1');
        assert.equal(safeFileName('COM¹.json'), '_COM¹.json');
        assert.equal(safeFileName('console.json'), 'console.json');
    });
});
