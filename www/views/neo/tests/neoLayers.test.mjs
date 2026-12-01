// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert          from 'node:assert/strict';
import fs              from 'node:fs';
import {LAYER_ORDER}   from '../node_modules/neo.mjs/buildScripts/util/themeCssLayers.mjs';

describe('neo cascade layers (Neo.php CSS_LAYERS)', () => {
    it('Neo.php declares neo.mjs\'s layer order, so its imported sheets land in the right layer', () => {
        const php    = fs.readFileSync(new URL('../../../go/core/webclient/Neo.php', import.meta.url), 'utf8'),
              layers = php.match(/CSS_LAYERS = \[([^\]]+)\]/)[1].match(/'([^']+)'/g).map(s => s.slice(1, -1));

        assert.deepEqual(layers, [...LAYER_ORDER])
    })
});
