// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Chips}      = await import('../src/form/Chips.mjs'),
      {default: ChipsField} = await import('../src/form/ChipsField.mjs'),
      {default: MenuList}   = await import('../src/menu/List.mjs'),
      {default: client}     = await import('../src/jmap/Client.mjs');

const TAGS = [{id: 1, name: 'Urgent', color: 'FF0000'}, {id: 2, name: 'Urgent later', color: 'ffff00'}];

describe('ChipsField coloured chips', () => {
    it('normalizes hex colours and drops anything else', () => {
        assert.equal(ChipsField.normalizeColor('FF0000'), '#FF0000');
        assert.equal(ChipsField.normalizeColor('#abc'), '#abc');
        assert.equal(ChipsField.normalizeColor('red; background: url(x)'), null);
        assert.equal(ChipsField.normalizeColor(null), null);
    });

    it('takes {text, color} from chipRenderer: white text on dark, black on light', async () => {
        const field = Neo.create(ChipsField, {appName: 'test', chipRenderer: v => ({text: 'T' + v, color: v === 1 ? '000080' : 'ffff00'})});

        field.value = [1, 2];
        await field.resolveTexts();

        assert.equal(field.chipTexts.get('1'), 'T1');
        assert.deepEqual(field.chipStyle(1), {backgroundColor: '#000080', color: '#fff'});
        assert.deepEqual(field.chipStyle(2), {backgroundColor: '#ffff00', color: '#000'});
        assert.ok(field.createChips()[0].cls.includes('go-chip-colored'));
    });

    it('keeps a plain string renderer uncoloured', async () => {
        const field = Neo.create(ChipsField, {appName: 'test', chipRenderer: v => 'T' + v});

        field.value = [1];
        await field.resolveTexts();

        assert.equal(field.chipStyle(1), null);
        assert.ok(!field.createChips()[0].cls.includes('go-chip-colored'));
    });
});

describe('ChipsField chipsBelow', () => {
    const chipsIn = nodes => (nodes || []).filter(n => n.cls?.includes('go-chip'));

    it('lists the chips below the box with a delete button by default (GO 26)', () => {
        const field = Neo.create(ChipsField, {appName: 'test', value: ['a', 'b']});

        assert.equal(chipsIn(field.boxNode.cn).length, 0);
        assert.equal(chipsIn(field.chipsNode.cn).length, 2);
        assert.equal(field.chipsNode.removeDom, false);
        assert.equal(field.chipsNode.cn[0].cn[1].cn[0].text, 'delete');
        // right below the box, above the hint
        assert.equal(field.vdom.cn.indexOf(field.chipsNode), 2);
        assert.ok(field.hintNode.cls.includes('go-field-hint'));

        field.reset([]);
        assert.equal(field.chipsNode.removeDom, true);
    });

    it('keeps the chips inside the box with chipsBelow: false', () => {
        const field = Neo.create(ChipsField, {appName: 'test', chipsBelow: false, value: ['a']});

        assert.equal(chipsIn(field.boxNode.cn).length, 1);
        assert.ok(!field.vdom.cn.some(node => node.cls?.includes('go-chips-list')));
    });
});

describe('Chips colorField and createNew', () => {
    const {queryGet, get} = client,
          showAt          = MenuList.showAt;
    let shown, created;

    beforeEach(() => {
        shown   = null;
        created = [];
        client.queryGet = async (entity, {filter, limit}) => {
            const text = filter.conditions?.[1]?.text?.toLowerCase() || '';
            return {list: TAGS.filter(r => r.name.toLowerCase().includes(text)).slice(0, limit)}
        };
        client.get = async (entity, ids) => ids.map(id => TAGS.find(r => String(r.id) === id) || {id, name: 'New ' + id, color: '00ff00'});
        MenuList.showAt = config => (shown = config, {isDestroyed: false, destroy() {}});
    });
    afterEach(() => { Object.assign(client, {queryGet, get}); MenuList.showAt = showAt });

    const chips = (config = {}) => Neo.create(Chips, {appName: 'test', entity: 'Tag', colorField: 'color', ...config}),
          createNew = async text => { created.push(text); return 99 };

    it('colours chips picked from the menu without another Entity/get', async () => {
        const field = chips();

        await field.showMenu();
        client.get = async () => { throw new Error('no get expected') };
        shown.items[0].handler();
        await field.resolveTexts();

        assert.deepEqual(field.value, [1]);
        assert.deepEqual(field.chipStyle(1), {backgroundColor: '#FF0000', color: '#fff'});
    });

    it('leaves the chosen entities out of the menu (GO 26), they come back when removed', async () => {
        const field = chips({limit: 1});

        field.value = [1];
        await field.showMenu();
        assert.deepEqual(shown.items.map(i => i.text), ['Urgent later']);

        field.value = [1, 2];
        await field.showMenu();
        assert.deepEqual(shown.items.map(i => i.text), ['No items to display']);

        field.value = [];
        await field.showMenu();
        assert.deepEqual(shown.items.map(i => i.text), ['Urgent']);

        // chosen meanwhile (an Enter finishing while the menu opened): a click adds no second chip
        field.value = [1];
        shown.items[0].handler();
        assert.deepEqual(field.value, [1]);
    });

    it('shows "Not found or no access!" for an id Entity/get does not return, and keeps the id', async () => {
        const field = chips();

        client.get = async () => [];
        field.value = [7];
        await field.resolveTexts();

        assert.equal(field.chipTexts.get('7'), 'Not found or no access!');
        assert.deepEqual(field.value, [7]);
    });

    it('offers "Create" first for any text, also when entries match', async () => {
        const field = chips({createNew});

        field.inputText = 'Urgent';
        await field.showMenu();

        assert.deepEqual(shown.items.map(i => i.text), ["Create 'Urgent'", 'Urgent', 'Urgent later']);
    });

    it('offers no "Create" without createNew or without text', async () => {
        let field = chips();
        field.inputText = 'Urg';
        await field.showMenu();
        assert.ok(!shown.items.some(i => i.text.startsWith('Create')));

        field = chips({createNew});
        await field.showMenu();
        assert.ok(!shown.items.some(i => i.text.startsWith('Create')));
    });

    it('offers only "Create" when nothing matches', async () => {
        const field = chips({createNew});

        field.inputText = 'Fresh';
        await field.showMenu();

        assert.deepEqual(shown.items.map(i => i.text), ["Create 'Fresh'"]);
    });

    it('creates from the menu entry and adds the chip with its colour', async () => {
        const field = chips({createNew});

        field.inputText = 'Fresh';
        await field.showMenu();
        await field.createFromMenu('Fresh');
        await field.resolveTexts();

        assert.deepEqual(created, ['Fresh']);
        assert.deepEqual(field.value, [99]);
        assert.equal(field.inputText, '');
        assert.equal(field.chipTexts.get('99'), 'New 99');
        assert.equal(field.chipColors.get('99'), '#00ff00');
    });

    it('Enter takes the entry of exactly that name, else creates', async () => {
        const field = chips({createNew});

        assert.equal(await field.textInputToValue('urgent'), 1);
        assert.equal(await field.textInputToValue('Urg'), 99);
        assert.deepEqual(created, ['Urg']);
    });

    it('Enter without createNew still takes the first match', async () => {
        assert.equal(await chips().textInputToValue('Urg'), 1);
    });

    it('reads the host values when it creates, and adds nothing when it fails', async () => {
        const host  = {companyId: 1},
              seen  = [],
              field = chips({createNew: async () => { seen.push(host.companyId); throw new Error('denied') }}),
              error = console.error;

        host.companyId = 7;
        console.error = () => {};
        try {
            assert.equal(await field.textInputToValue('Fresh'), null);
        } finally {
            console.error = error
        }
        assert.deepEqual(seen, [7]);
        assert.deepEqual(field.value, []);
    });

    it('creates a text once when Enter and the menu entry run together', async () => {
        let release;
        const field = chips({createNew: text => { created.push(text); return new Promise(r => release = r) }});

        const enter = field.textInputToValue('Fresh'),
              menu  = field.createFromMenu('fresh');

        await new Promise(r => setTimeout(r));
        release(99);
        assert.equal(await enter, 99);
        await menu;
        assert.equal(created.length, 1);
        assert.deepEqual(field.value, [99]);
    });

    it('creates nothing when the field is reset during the lookup', async () => {
        const field = chips({createNew}),
              query = client.queryGet;
        let answer;

        client.queryGet = () => new Promise(r => answer = r);
        const pending = field.textInputToValue('Fresh');
        await new Promise(r => setTimeout(r));
        field.reset([]);
        answer(await query('Tag', {filter: {conditions: [{}, {text: 'Fresh'}]}}));

        assert.equal(await pending, null);
        assert.deepEqual(created, []);
    });

    it('asks for colorField also with explicit properties', () => {
        assert.deepEqual(chips({properties: ['id', 'name', 'addressBookId']}).getProperties(), ['id', 'name', 'addressBookId', 'color']);
        assert.deepEqual(chips({colorField: null}).getProperties(), ['id', 'name']);
    });
});

describe('ChipsField.addTexts()', () => {
    it('calls textInputToValue on the field', async () => {
        const field = Neo.create(ChipsField, {appName: 'test', textInputToValue(text) { return this.id && text.toUpperCase() }});

        await field.addTexts(['a']);
        assert.deepEqual(field.value, ['A']);
    });
});

describe('ChipsField.flush()', () => {
    it('turns the typed text into a chip and waits for the conversion', async () => {
        let release;
        const field = Neo.create(ChipsField, {appName: 'test', textInputToValue: text => new Promise(r => release = () => r(text.toUpperCase()))});

        field.inputText = 'tag';
        const flushed = field.flush();

        await new Promise(r => setTimeout(r));
        assert.deepEqual(field.value, []);
        release();
        await flushed;
        assert.deepEqual(field.value, ['TAG']);
        assert.equal(field.inputText, '');
        assert.equal(field.pendingAdds.size, 0);
    });

    it('leaves the text of a read-only field alone', async () => {
        const field = Neo.create(ChipsField, {appName: 'test', readOnly: true});

        field.inputText = 'tag';
        await field.flush();
        assert.deepEqual(field.value, []);
    });
});

describe('ChipsField.flush() after a reset', () => {
    it('does not wait for a conversion the reset dropped', async () => {
        const field = Neo.create(ChipsField, {appName: 'test', textInputToValue: () => new Promise(() => {})});

        field.addTexts(['stalled']);
        field.reset([]);
        await field.flush();
        assert.deepEqual(field.value, []);
    });
});
