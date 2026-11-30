// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Fieldset}  = await import('../src/form/fieldset.mjs'),
      {fieldset}           = await import('../src/form/fieldset.mjs'),
      {default: Container} = await import('../node_modules/neo.mjs/src/container/Base.mjs');

// not destroyed: destroying a container needs Neo.get(), which the test setup lacks
const create = (module, config) => Neo.create(module, {appName: 'test', windowId: 1, ...config});

const toggleOf = set => set.getReference('legend').vdom.cn[0];

describe('GO.form.Fieldset', () => {
    it('fieldset() builds a plain legend before the items', () => {
        const set    = create(Container, {items: [fieldset('Password', [{ntype: 'component', reference: 'f'}])]}).items[0],
              legend = set.getReference('legend');

        assert.ok(set instanceof Fieldset);
        assert.equal(set.items[0], legend);
        assert.equal(legend.vdom.text, 'Password');
        assert.deepEqual(legend.vdom.cn, []);
        assert.ok(!set.cls.includes('go-collapsible'));
    });

    it('makes the legend a toggle button with aria-expanded when collapsible', () => {
        const set = create(Fieldset, {title: 'Group', collapsible: true, collapsed: true, items: [{ntype: 'component'}]});

        assert.equal(toggleOf(set).tag, 'button');
        assert.equal(toggleOf(set)['aria-expanded'], 'false');
        assert.ok(set.cls.includes('go-collapsed'));

        const button = toggleOf(set);
        set.onLegendClick({});
        assert.equal(set.collapsed, false);
        assert.equal(toggleOf(set), button, 'same button node: a new one would drop the keyboard focus');
        assert.equal(toggleOf(set)['aria-expanded'], 'true');
        assert.ok(!set.cls.includes('go-collapsed'));
    });

    it('unfolds when it stops being collapsible, names an untitled toggle', () => {
        const set = create(Fieldset, {collapsible: true, collapsed: true});

        assert.ok(toggleOf(set)['aria-label']);
        set.collapsible = false;
        assert.equal(set.collapsed, false);
        assert.ok(!set.cls.includes('go-collapsed'));
        assert.ok(set.getReference('legend').cls.includes('go-fieldset-legend-empty'));
    });

    it('shows a title set after construction', () => {
        const set = create(Fieldset, {collapsible: true});

        set.title = 'Signing';
        assert.equal(toggleOf(set).cn[1].text, 'Signing');

        set.collapsible = false;
        assert.equal(set.getReference('legend').vdom.text, 'Signing');
    });

    it('toggleAll() folds all unless all are folded, then unfolds all', () => {
        const box  = create(Container, {items: [
                  fieldset('A', [], {collapsible: true}),
                  {ntype: 'container', items: [fieldset('B', [], {collapsible: true, collapsed: true})]},
                  fieldset('Plain', [])
              ]}),
              sets = () => [box.items[0], box.items[1].items[0]].map(s => s.collapsed);

        assert.equal(Fieldset.toggleAll(box), true);
        assert.deepEqual(sets(), [true, true]);
        assert.equal(box.items[2].collapsed, false);

        assert.equal(Fieldset.toggleAll(box), false);
        assert.deepEqual(sets(), [false, false]);

        assert.equal(Fieldset.toggleAll(create(Container, {items: [fieldset('Plain', [])]})), null);
    });
});
