// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "Button clicks"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Button}  = await import('../src/button/Button.mjs');
const {default: Toolbar} = await import('../node_modules/neo.mjs/src/toolbar/Base.mjs');
const {default: Component}      = await import('../node_modules/neo.mjs/src/component/Base.mjs');
const {default: CollapseButton} = await import('../src/button/CollapseButton.mjs');

describe('GO.button.Button clicks (GOUI parity)', () => {
    it('runs the handler once per double click, every click with allowFastClick, keyboard clicks always', () => {
        let count = 0;
        const b = Neo.create(Button, {handler: () => count++});

        b.onClick({detail: 1});
        b.onClick({detail: 2});
        assert.equal(count, 1, 'the second click of a double click runs nothing');
        b.onClick({detail: 0});
        assert.equal(count, 2, 'a keyboard click (detail 0) runs it');

        b.allowFastClick = true;
        b.onClick({detail: 2});
        assert.equal(count, 3);
        b.destroy()
    });

    it('a toggle button does not flip on the second click of a double click', () => {
        const b = Neo.create(Button, {enableToggle: true, handler() {}});

        b.onClick({detail: 1});
        b.onClick({detail: 2});
        assert.equal(b.pressed, true);
        b.destroy()
    });

    it('a CollapseButton collapses once per double click', async () => {
        const target = Neo.create(Component, {}),
              button = Neo.create(CollapseButton, {target: () => target});

        await new Promise(resolve => setTimeout(resolve, 0));
        button.onClick({detail: 1});
        button.onClick({detail: 2});
        assert.equal(target.hidden, true);
        button.destroy();
        target.destroy()
    });

    it('with a sibling menu open, entering a menu button closes it and opens its own', async () => {
        const bar = Neo.create(Toolbar, {items: [
                  {module: Button, text: 'A', menu: [{text: 'a'}]},
                  {module: Button, text: 'B', menu: [{text: 'b'}]},
                  {module: Button, text: 'C'}
              ]}),
              [a, b, c] = bar.items;
        let opened = 0;

        b.toggleMenu = () => opened++;

        // nothing open: no menu opens on hover
        await b.onMenuMouseEnter();
        assert.equal(opened, 0);

        a.menuList = {hidden: false};
        c.onMenuMouseEnter();
        assert.equal(a.menuList.hidden, false, 'a button without a menu leaves it open');

        const focus = Neo.main.DomAccess.focus;
        Neo.main.DomAccess.focus = async () => {};
        try {
            await b.onMenuMouseEnter()
        } finally {
            Neo.main.DomAccess.focus = focus
        }
        assert.equal(a.menuList.hidden, true);
        assert.equal(opened, 1);
        a.menuList = null;
        bar.destroy()
    });
});
