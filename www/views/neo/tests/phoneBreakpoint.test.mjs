// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert          from 'node:assert/strict';
import fs              from 'node:fs';
import path            from 'node:path';
import {fileURLToPath} from 'node:url';
import * as sass       from 'sass';
import {PHONE_WIDTH}   from '../src/util/device.mjs';

const scssDir = fileURLToPath(new URL('../resources/scss', import.meta.url)),
      goScss  = path.join(scssDir, 'go/_go.scss');

/** @returns {String[]} every .scss file below dir */
const walk = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.scss') ? [path.join(dir, e.name)] : []);

// docs/neo-phone-breakpoint.md: one phone width for CSS (go.phone) and JS (PHONE_WIDTH)
describe('the phone breakpoint', () => {
    it('go.phone / go.not-phone of _go.scss split at PHONE_WIDTH of util/device.mjs', () => {
        const css = sass.compileString('@use "go";\n@include go.phone { a { b: c } }\n@include go.not-phone { d { e: f } }',
            {loadPaths: [path.dirname(goScss)]}).css;

        assert.match(css, new RegExp(`@media \\(max-width: ${PHONE_WIDTH}px\\)\\s*\\{\\s*a \\{`));
        assert.match(css, new RegExp(`@media \\(width > ${PHONE_WIDTH}px\\)\\s*\\{\\s*d \\{`))
    });

    it('no core SCSS writes its own width media query (min/max-width or range syntax), but the listed exceptions', () => {
        // toolbar/Base.scss undoes neo's own toolbar/Base.css rule, which is at 600px; MainView's 1199px is GOUI's medium
        const allowed = ['go/toolbar/Base.scss:600', 'src/apps/go/MainView.scss:1199'],
              found   = [];

        for (const file of walk(scssDir)) {
            for (const m of fs.readFileSync(file, 'utf8').matchAll(/@media[^{]*?(?:\b(?:max|min)-width\s*:|\bwidth\s*[<>]=?)\s*(\d+(?:\.\d+)?)px/g)) {
                found.push(path.relative(scssDir, file).split(path.sep).join('/') + ':' + m[1])
            }
        }

        assert.deepEqual(found.sort(), allowed.sort())
    });
});
