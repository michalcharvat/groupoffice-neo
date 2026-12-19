// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Spacing between hbox/vbox items comes from theme-go's go-gap-xs/sm/md/lg classes, and a growing vbox item gets
// min-height: 0 from the theme (or go-shrink): no inline style: {gap: '8px'} or style: {minHeight: 0} in core and core modules.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

const www   = new URL('../../../', import.meta.url).pathname,
      scss  = readFileSync(new URL('../resources/scss/go/shared/_layout.scss', import.meta.url), 'utf8'),
      // an inline gap the classes cover, and an inline min-height: 0
      // [^{}] spans lines, so a style object over several lines is found too
      GAP   = /style\s*:\s*\{[^{}]*\bgap\s*:\s*(['"`])(4|8|12|16)px\1/g,
      MIN_H = /style\s*:\s*\{[^{}]*\bminHeight\s*:\s*(['"`]?)0(px)?\1\s*[,}]/g;

function* files(dir) {
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
        const path = join(dir, entry.name);

        if (entry.isDirectory()) {
            if (entry.name !== 'node_modules' && !entry.name.startsWith('.')) yield* files(path)
        } else if (entry.name.endsWith('.mjs')) {
            yield path
        }
    }
}

// core src and the views/neo of the core modules (go/modules/community/*, modules/*); sf, amd and other packages
// mounted under go/modules have their own sweep
function coreFiles() {
    const roots = [join(www, 'views/neo/src')];

    for (const pkg of ['community']) {
        for (const name of readdirSync(join(www, 'go/modules', pkg), {withFileTypes: true})) {
            name.isDirectory() && roots.push(join(www, 'go/modules', pkg, name.name, 'views/neo'))
        }
    }

    for (const name of readdirSync(join(www, 'modules'), {withFileTypes: true})) {
        name.isDirectory() && roots.push(join(www, 'modules', name.name, 'views/neo'))
    }

    return roots.flatMap(root => {
        try {
            return [...files(root)]
        } catch {
            return [] // a module without a neo view
        }
    })
}

describe('theme-go layout gap and min-height defaults', () => {
    it('defines the four gap classes on px tokens, as strong as an inline style', () => {
        assert.match(scss, /--go-gap-xs: 4px;\s*--go-gap-sm: 8px;\s*--go-gap-md: 12px;\s*--go-gap-lg: 16px;/);
        assert.match(scss, /@each \$size in \(xs, sm, md, lg\)/);
        assert.match(scss, /gap: var\(--go-gap-#\{\$size\}\) !important;/)
    });

    it('gives growing fit items of a vbox min-height: 0 at zero specificity, go-shrink any other item', () => {
        assert.match(scss, /:where\(\.neo-theme-go \.neo-flex-direction-column > \.neo-layout-fit\[style\*="flex: "\]:not\(\[style\*="flex: 0 "\]\)\) \{\s*min-height: 0;/);
        assert.match(scss, /\.neo-theme-go \.go-shrink \{\s*min-height: 0 !important;/)
    });

    it('finds the patterns it guards against', () => {
        const hits = (text, re) => [...text.matchAll(re)].length;

        assert.equal(hits("style : {gap: '8px'}", GAP), 1);
        assert.equal(hits('style: {padding: 0, gap: "16px", overflow: \'auto\'}', GAP), 1);
        assert.equal(hits("style: {\n    padding: 0,\n    gap    : '4px'\n}", GAP), 1);
        assert.equal(hits("style : {minHeight: 0},", MIN_H), 1);
        assert.equal(hits("style : {overflow: 'auto', minHeight: '0px'}", MIN_H), 1);
        assert.equal(hits("style : {gap: '1.6rem'}", GAP), 0);
        assert.equal(hits("style : {minHeight: '24px'}", MIN_H), 0)
    });

    it('core and core modules set no inline gap or min-height: 0 the theme covers', () => {
        const found = [];

        for (const file of coreFiles()) {
            const text = readFileSync(file, 'utf8');

            for (const match of [...text.matchAll(GAP), ...text.matchAll(MIN_H)]) {
                found.push(`${file.slice(www.length)}:${text.slice(0, match.index).split('\n').length}: ${match[0]}`)
            }
        }

        assert.deepEqual(found, [])
    })
});
