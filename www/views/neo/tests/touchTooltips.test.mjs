// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert          from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import * as sass       from 'sass';

const components = fileURLToPath(new URL('../resources/scss/go/shared/_components.scss', import.meta.url));

// a tap fires mouseenter and focus: on a device without hover neither neo's tooltip nor htmlTooltips() may show
describe('hover tooltips on a touch screen', () => {
    const css = sass.compile(components).css;

    it('are hidden where the device has no hover and a coarse pointer', () => {
        const rule = css.match(/@media \(hover: none\) and \(pointer: coarse\)\s*\{\s*([^{]+)\{([^}]*)\}\s*\}/);

        assert.ok(rule, 'no (hover: none) and (pointer: coarse) rule');
        assert.deepEqual(rule[1].split(',').map(s => s.trim()).sort(), ['.go-html-tooltip', '.neo-tooltip']);
        assert.match(rule[2], /display:\s*none\s*!important/)
    });

    it('are hidden nowhere else (a desktop and a touch laptop keep them)', () => {
        const hiding = css.match(/\.(?:neo|go-html)-tooltip[^{}]*\{[^}]*display:\s*none/g) || [];

        // the one rule above, which lists both selectors in one block
        assert.equal(hiding.length, 1)
    });
});
