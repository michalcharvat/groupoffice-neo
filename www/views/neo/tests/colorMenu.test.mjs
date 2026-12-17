// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ColorMenu} = await import('../src/menu/ColorMenu.mjs');

// the value a caller hands in (a field's "RRGGBB", a computed style "rgb(...)") becomes the "#RRGGBB" the menu marks
describe('GO.menu.ColorMenu toHex', () => {
    it('upper-cases "#rrggbb" and adds the missing "#"', () => {
        assert.equal(ColorMenu.toHex('#1e88e5'), '#1E88E5');
        assert.equal(ColorMenu.toHex(' 1e88e5 '), '#1E88E5')
    });

    it('converts a computed style "rgb(r, g, b)"', () => {
        assert.equal(ColorMenu.toHex('rgb(30, 136, 229)'), '#1E88E5');
        assert.equal(ColorMenu.toHex('rgb(0,0,0)'), '#000000')
    });

    it('anything else is "Auto" (\'\')', () => {
        for (const value of [null, undefined, '', 'red', '#12345', 'rgba(1, 2, 3, 0.5)', 'rgb(256, 0, 0)']) {
            assert.equal(ColorMenu.toHex(value), '', String(value))
        }
    });
});
