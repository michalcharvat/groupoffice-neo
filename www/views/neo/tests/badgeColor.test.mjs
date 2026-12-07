// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import SelectionModel from '../node_modules/neo.mjs/src/selection/Model.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {default: badges}         = await import('../src/Badges.mjs'),
      {default: MenuList}       = await import('../src/menu/List.mjs'),
      {default: AppLauncher}    = await import('../src/view/AppLauncher.mjs');

// all nodes of a vdom tree
const nodes = vdom => [vdom, ...(vdom?.cn || []).flatMap(nodes)];

describe('badge colour (classic GO.mainLayout.setNotification() color)', () => {
    before(() => {
        ModuleRegistry.register({package: 'bctest', name: 'orange', badge: {count: async () => 1, color: 'orange'}});
        ModuleRegistry.register({package: 'bctest', name: 'plain', badge: {count: async () => 1}})
    });
    after(() => ['orange', 'plain'].forEach(name => ModuleRegistry.unregister(name)));

    it('takes the module\'s badge.color, null without one', () => {
        assert.equal(badges.color('orange'), 'orange');
        assert.equal(badges.color('plain'), null);
        assert.equal(badges.color('unknown'), null)
    });

    it('sets --go-badge-color on a coloured main menu item badge only', () => {
        const menu = Neo.create(MenuList, {appName: 'test', selectionModel: {module: SelectionModel}, items: [
            {text: 'Orange', badge: '3', badgeColor: 'orange'},
            {text: 'Plain', badge: '2'}
        ]});

        try {
            const badgeOf = index => [].concat(menu.createItemContent(menu.store.getAt(index), index)).find(n => n?.cls?.includes('go-menu-badge'));

            assert.deepEqual(badgeOf(0).style, {'--go-badge-color': 'orange'});
            assert.equal(badgeOf(1).style, undefined)
        } finally {
            menu.destroy()
        }
    });

    it('sets --go-badge-color on a coloured app launcher tile badge only', () => {
        // the main thread's remote: no main thread here
        const ns       = Neo.ns('Neo.main', true),
              old      = ns.DomEvents;
        ns.DomEvents   = {registerPreventDefaultKeys: () => {}, unregisterPreventDefaultKeys: () => {}};
        const launcher = Neo.create(AppLauncher, {appName: 'test'});

        try {
            launcher.setApps([
                {name: 'orange', title: 'Orange', icon: 'apps', badge: '3', badgeColor: 'orange'},
                {name: 'plain', title: 'Plain', icon: 'apps', badge: '2'}
            ]);

            const badgesOf = nodes(launcher.getReference('grid').vdom).filter(n => n?.cls?.includes('go-app-launcher-badge'));

            assert.equal(badgesOf.length, 2);
            assert.deepEqual(badgesOf.map(n => n.style?.['--go-badge-color'] || null).sort(), ['orange', null].sort())
        } finally {
            launcher.destroy();
            old ? (ns.DomEvents = old) : delete ns.DomEvents
        }
    });
});
