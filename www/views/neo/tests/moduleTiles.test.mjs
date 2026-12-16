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

    const chips = record => tiles.createTile({name: 'notes', package: 'community', status: 'beta', ...record}).items[0].vdom.cn[0].cn;

    it('shows a neo chip next to the status chip only for a module with a neo UI', () => {
        const withNeo = chips({neo: true});
        assert.equal(withNeo.length, 2);
        assert.ok(withNeo[0].cls.includes('go-module-tile-status'));
        assert.deepEqual(withNeo[1], {tag: 'span', cls: ['go-tag', 'go-module-tile-neo'], text: 'neo'});

        assert.equal(chips({neo: false}).length, 1);
        assert.equal(chips({}).length, 1)
    });

    it('builds the package headings and tile actions from GO.button.Button, disabled while busy', () => {
        const Button = Neo.ns('GO.button.Button'),
              fired  = [],
              record = {id: 1, name: 'notes', package: 'community', localizedPackage: 'Community', enabled: true};

        tiles.on('action', ({action}) => fired.push(action));
        tiles.records = [record, {name: 'tasks', package: 'community', localizedPackage: 'Community'}];

        const heading = tiles.items[0].items[0],
              grid    = tiles.items[1],
              [toggle, , rights, del] = grid.items[0].items[1].items;

        assert.ok(heading instanceof Button && toggle instanceof Button && rights instanceof Button && del instanceof Button);
        assert.equal(heading.vdom['aria-expanded'], 'true');
        assert.equal(toggle.text, 'Disable');
        assert.equal(toggle.ui, 'primary', 'installed: the filled main action');
        assert.equal(grid.items[1].items[1].items[0].text, 'Install');
        assert.equal(grid.items[1].items[1].items[2].disabled, true, 'not installed: no permissions');

        toggle.callHandler({});
        del.callHandler({});
        assert.deepEqual(fired, ['toggle', 'delete']);

        tiles.busy = ['community/notes'];
        assert.ok(toggle.disabled && rights.disabled && del.disabled);
        tiles.busy = [];
        assert.ok(!toggle.disabled && !rights.disabled);

        heading.callHandler({});
        assert.equal(grid.hidden, true, 'the heading collapses its package');
        assert.equal(heading.vdom['aria-expanded'], 'false');
        assert.ok(tiles.collapsedPackages.has('Community'))
    })
});
