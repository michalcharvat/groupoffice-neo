// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.systemsettings.ModuleTiles: the temporary neo chip (docs/neo-switch.md)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModuleTiles} = await import('../src/systemsettings/ModuleTiles.mjs');

describe('ModuleTiles', () => {
    let tiles;
    before(() => tiles = Neo.create(ModuleTiles, {appName: 'test', windowId: 1}));
    after(() => tiles.destroy());

    const chips = record => tiles.createTile({name: 'notes', package: 'community', status: 'beta', ...record}).cn[0].cn;

    it('shows a neo chip next to the status chip only for a module with a neo UI', () => {
        const withNeo = chips({neo: true});
        assert.equal(withNeo.length, 2);
        assert.ok(withNeo[0].cls.includes('go-module-tile-status'));
        assert.deepEqual(withNeo[1], {tag: 'span', cls: ['go-tag', 'go-module-tile-neo'], text: 'neo'});

        assert.equal(chips({neo: false}).length, 1);
        assert.equal(chips({}).length, 1)
    })
});
