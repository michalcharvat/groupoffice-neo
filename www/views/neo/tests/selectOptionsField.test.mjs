// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.customfields.SelectOptionsField: options in a GO.tree.TreePanel with a toolbar of GO.button.Button
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: SelectOptionsField} = await import('../src/customfields/SelectOptionsField.mjs'),
      {default: TreePanel}          = await import('../src/tree/TreePanel.mjs'),
      {default: Button}             = await import('../src/button/Button.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('GO.customfields.SelectOptionsField', () => {
    let importAddon;

    // the tree's drag and drop loads WS/DragDrop in the main thread
    before(() => {importAddon = Neo.Main.importAddon; Neo.Main.importAddon = async () => {}});
    after(() => Neo.Main.importAddon = importAddon);

    const value = [
        {id: 1, text: 'A', enabled: true, foregroundColor: 'ff0000', children: [{id: 3, text: 'A1', enabled: false, children: []}]},
        {id: 2, text: 'B', enabled: true, children: []}
    ];

    function field(config = {}) {
        return Neo.create(SelectOptionsField, {appName: 'test', windowId: 1, value: structuredClone(value), ...config})
    }

    const texts = options => options.map(o => [o.text, ...o.children?.length ? [texts(o.children)] : []]);

    it('shows the options as tree nodes: checked when enabled, coloured, children nested', async () => {
        const f = field();
        await tick();

        assert.ok(f.tree instanceof TreePanel);
        assert.equal(f.tree.parentId, f.id);
        const [a, b] = f.tree.roots;
        assert.equal(a.text, 'A');
        assert.equal(a.check, true);
        assert.deepEqual(a.labelStyle, {color: '#ff0000'});
        assert.equal(a.children[0].check, false);
        assert.equal(a.children[0].muted, true);
        assert.equal(b.text, 'B');
        f.destroy()
    });

    it('the toolbar buttons are GO.button.Button, those of the selected option disabled without one', async () => {
        const f = field();
        await tick();

        const button = action => Neo.getComponent(f.id + '__' + action);

        assert.ok(button('add') instanceof Button && button('delete') instanceof Button);
        assert.equal(button('add').disabled, false);
        assert.equal(button('edit').disabled, true);

        f.tree.selectNode(f.tree.roots[0].id);
        f.syncButtons();
        assert.equal(button('edit').disabled, false);
        assert.equal(button('up').disabled, true, 'the first option');
        assert.equal(button('down').disabled, false);
        f.destroy()
    });

    it('moves, deletes, toggles and drops options in the value', async () => {
        const f = field(),
              key = text => String(SelectOptionsField.findIn(f.value, f.value.flatMap(o => [o, ...o.children]).find(o => o.text === text).key).option.key);
        await tick();

        await f.runAction('down', f.find(Number(key('A'))));
        assert.deepEqual(texts(f.value), [['B'], ['A', [['A1']]]]);

        f.onCheckChange({id: key('A1')}, true);
        assert.equal(f.getSubmitValue()[1].children[0].enabled, true);

        f.onDrop({dragNode: {id: key('A1')}, node: {id: key('B')}, position: 'on'});
        assert.deepEqual(texts(f.value), [['B', [['A1']]], ['A']]);

        f.onDrop({dragNode: {id: key('A')}, node: {id: key('B')}, position: 'before'});
        assert.deepEqual(texts(f.value), [['A'], ['B', [['A1']]]]);

        f.onDrop({dragNode: {id: key('A1')}, node: null, position: 'on'});
        assert.deepEqual(texts(f.value), [['A'], ['B'], ['A1']]);

        await f.runAction('delete', f.find(Number(key('B'))));
        assert.deepEqual(texts(f.value), [['A'], ['A1']]);
        f.destroy()
    });

    it('flat (MultiSelect): no checkboxes, no children, no child button', async () => {
        const f = field({flat: true});
        await tick();

        assert.equal(f.tree.roots[0].check, undefined);
        assert.deepEqual(f.tree.roots[0].children, []);
        assert.equal(Neo.getComponent(f.id + '__child'), null);
        f.destroy()
    })
});
