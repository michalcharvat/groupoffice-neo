// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep SplitButton
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: SplitButton} = await import('../src/button/SplitButton.mjs');

describe('GO.button.SplitButton', () => {
    const arrow = b => b.getVdomRoot().cn.find(n => n.cls?.includes('go-split-button-arrow'));

    it('is a primary button with the go-split-button class', () => {
        const b = Neo.create(SplitButton, {icon: 'add'});
        assert.equal(b.ui, 'primary');
        assert.ok(b.cls.includes('go-split-button'));
        b.destroy()
    });

    it('shows the arrow only while it has a menu', () => {
        const b = Neo.create(SplitButton, {icon: 'add', menu: [{text: 'One'}]});
        assert.equal(arrow(b).removeDom, false);
        b.menu = null;
        assert.equal(arrow(b).removeDom, true);
        b.menu = [{text: 'Two'}];
        assert.equal(arrow(b).removeDom, false);
        b.destroy()
    });

    it('keeps the index of glyph, text, badge and ripple', () => {
        const b = Neo.create(SplitButton, {icon: 'add', text: 'Add'});
        assert.equal(b.iconNode.text, 'add');
        assert.ok(b.textNode.cls.includes('neo-button-text'));
        assert.ok(b.badgeNode.cls.includes('neo-button-badge'));
        assert.equal(arrow(b).removeDom, true);
        b.destroy()
    });
});
