// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Fieldset}  = await import('../src/form/fieldset.mjs'),
      {fieldset}           = await import('../src/form/fieldset.mjs'),
      {default: Container} = await import('../node_modules/neo.mjs/src/container/Base.mjs');

const roots  = [],
      create = (module, config) => {
          const cmp = Neo.create(module, {appName: 'test', windowId: 1, ...config});
          roots.push(cmp);
          return cmp
      };

const toggleOf = set => set.legend.vdom.cn[0];

describe('GO.form.Fieldset', () => {
    // leaves no components registered in the Neo manager
    afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

    // another test file stubs Neo.getComponent at import time; destroy() and parent need the real lookup
    let getComponent;
    before(() => {getComponent = Neo.getComponent; Neo.getComponent = id => Neo.manager.Component.get(id)});
    after(() => Neo.getComponent = getComponent);

    it('fieldset() builds a plain legend before the items', () => {
        const set    = create(Container, {items: [fieldset('Password', [{ntype: 'component', reference: 'f'}])]}).items[0],
              legend = set.legend;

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
        assert.ok(set.legend.cls.includes('go-fieldset-legend-empty'));
    });

    it('shows a title set after construction', () => {
        const set = create(Fieldset, {collapsible: true});

        set.title = 'Signing';
        assert.equal(toggleOf(set).cn[1].text, 'Signing');

        set.collapsible = false;
        assert.equal(set.legend.vdom.text, 'Signing');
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

    it('keeps its items when configured with reference: legend', () => {
        const set = create(Container, {items: [fieldset('A', [{ntype: 'component', reference: 'f'}], {reference: 'legend', collapsible: true})]}).items[0];

        set.title = 'B';
        assert.notEqual(set.legend, set);
        assert.equal(set.items.length, 2);
        assert.equal(toggleOf(set).cn[1].text, 'B');
        assert.equal(set.vdom.cn.length, 2, 'the fieldset vdom still holds legend and field');
    });

    it('keeps the state and base classes when cls is replaced', () => {
        const set = create(Fieldset, {collapsible: true, collapsed: true});

        set.cls = ['custom'];
        for (const c of ['custom', 'go-fieldset', 'go-collapsible', 'go-collapsed']) {
            assert.ok(set.cls.includes(c), c);
        }

        set.collapsed = false;
        set.cls = ['other'];
        assert.ok(!set.cls.includes('go-collapsed'));
        assert.ok(!set.cls.includes('custom'));
    });

    it('does not fold a non-collapsible fieldset', () => {
        const set = create(Fieldset, {title: 'Plain'});

        set.toggle();
        assert.equal(set.collapsed, false);
        set.collapsed = true;
        assert.equal(set.collapsed, false);
        assert.ok(!set.cls.includes('go-collapsed'));

        assert.equal(create(Fieldset, {collapsed: true}).collapsed, false, 'config without collapsible');
    });

    it('keeps the legend handle when an itemsCreated listener inserts at index 0', () => {
        const set = create(Fieldset, {title: 'A', collapsible: true, collapsed: true, listeners: {
            itemsCreated() {this.insert(0, {ntype: 'component'})}
        }});

        assert.equal(set.legend.tag, 'h3');
        assert.equal(toggleOf(set).tag, 'button');
    });

    it('keeps its legend through removeAll()', () => {
        const set = create(Fieldset, {title: 'A', collapsible: true, items: [{ntype: 'component'}]}),
              {legend} = set;

        set.removeAll();
        assert.ok(!legend.isDestroyed);
        assert.deepEqual(set.items, [legend]);
        assert.equal(set.vdom.cn.length, 1);

        set.add({ntype: 'component'});
        set.toggle();
        assert.equal(set.collapsed, true);
        assert.equal(set.items[0], legend);
        assert.equal(toggleOf(set).tag, 'button');
        assert.equal(toggleOf(set)['aria-expanded'], 'false');
        assert.equal(set.vdom.cn.length, 2);

        const field = set.items[1],
              fired = [];
        set.on('insert', () => fired.push('insert'));
        set.removeAll(false);
        assert.ok(!field.isDestroyed);
        assert.deepEqual(set.items, [legend]);
        assert.deepEqual(fired, [], 'no insert event for the legend');
        field.destroy();
    });

    it('keeps its legend through removeAt() and remove()', () => {
        const set = create(Fieldset, {title: 'A', collapsible: true, items: [{ntype: 'component'}]}),
              {legend} = set;

        assert.equal(set.removeAt(0), null);
        assert.equal(set.remove(legend), null);
        assert.ok(!legend.isDestroyed);
        assert.equal(set.items[0], legend);

        set.toggle();
        assert.equal(toggleOf(set)['aria-expanded'], 'false');

        set.removeAt(1);
        assert.deepEqual(set.items, [legend]);
    });

    it('toggleAll() skips fieldsets detached by removeAll(false)', () => {
        const box   = create(Container, {items: [fieldset('A', [], {collapsible: true})]}),
              child = box.items[0];

        box.removeAll(false);
        roots.push(child);
        assert.equal(Fieldset.toggleAll(box), null);
        assert.equal(child.collapsed, false);
    });

    it('keeps its legend when removeAll() throws', () => {
        const set = create(Fieldset, {title: 'A', collapsible: true}),
              {legend} = set;

        set.items.push({module: Object});   // an unloaded lazy config: base removeAll() calls destroy() on it
        assert.throws(() => set.removeAll());
        assert.equal(set.items[0], legend);
        assert.equal(toggleOf(set).tag, 'button');
    });
});
