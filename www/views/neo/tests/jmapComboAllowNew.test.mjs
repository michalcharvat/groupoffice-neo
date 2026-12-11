// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.form.ComboBox allowNew and minChars, GO.list.TextList createText, selectOnFocus of every text field.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

await import('../src/form/textSelectOnFocus.mjs');
const {default: JmapComboBox} = await import('../src/form/ComboBox.mjs'),
      {default: TextList}     = await import('../src/list/TextList.mjs'),
      {default: TextField}    = await import('../node_modules/neo.mjs/src/form/field/Text.mjs'),
      {default: client}       = await import('../src/jmap/Client.mjs');

describe('GO.form.ComboBox allowNew and minChars', () => {
    const {queryGet, set, get} = client;
    let queries, sets;

    beforeEach(() => {
        queries = [];
        sets    = [];
        client.queryGet = async (entity, {filter}) => {
            queries.push(filter.text);
            return {list: [{id: 1, name: 'Bergen'}, {id: 2, name: 'Bergen North'}].filter(r => r.name.toLowerCase().includes((filter.text || '').toLowerCase())), total: 2}
        };
        client.set = async (entity, args) => {
            sets.push({entity, args});
            return {created: {new: {id: 9}}}
        };
        client.get = async (entity, ids) => ids.map(id => ({id, name: 'Created ' + id}))
    });
    afterEach(() => Object.assign(client, {queryGet, set, get}));

    // a focused field without a DOM picker: records the "Create new" text the list would show
    const combo = config => {
        const field = Neo.create(JmapComboBox, {appName: 'test', name: 'pierId', entity: 'AmdEsbJobsPier', ...config}),
              list  = {createText: null, selectionModel: {select() {}, deselectAll() {}}};

        field.showPicker        = () => {};
        field.addScrollListener = () => {};
        Object.defineProperty(field, 'containsFocus', {value: true});
        Object.defineProperty(field, 'list', {value: list});
        return field
    };

    it('offers "Create new" for text that is no entry, not for an entry\'s text (any case)', async () => {
        const field = combo({allowNew: true});

        await field.doFilter('Oslo');
        assert.equal(field.list.createText, 'Oslo');

        await field.doFilter('bergen');
        assert.equal(field.list.createText, null, 'an exact match needs no new entity');

        await field.doFilter('Berg');
        assert.equal(field.list.createText, 'Berg', 'partial matches still offer it');
        field.destroy()
    });

    it('offers nothing without allowNew, without create permission or read-only', async () => {
        for (const config of [{}, {allowNew: true, mayCreate: false}, {allowNew: true, readOnly: true}]) {
            const field = combo(config);

            await field.doFilter('Oslo');
            assert.equal(field.list.createText, null, JSON.stringify(config));
            field.destroy()
        }
    });

    it('creates the entity with the text and the allowNew values, then selects it', async () => {
        const field = combo({allowNew: {companyId: 5}});

        await field.createFromText('Oslo');
        assert.deepEqual(sets, [{entity: 'AmdEsbJobsPier', args: {create: {new: {companyId: 5, name: 'Oslo'}}}}]);
        assert.equal(field.getSubmitValue(), 9);
        field.destroy()
    });

    it('Enter creates once when the list only offers "Create new", and the dialog does not submit', async () => {
        const field = combo({allowNew: true});

        Object.defineProperty(field, 'pickerIsMounted', {value: true});
        field.hidePicker = () => {};
        await field.doFilter('Oslo');
        assert.equal(field.ownsEnterKey(), true);
        field.onCreateKeyDown({key: 'Enter'});
        assert.equal(field.ownsEnterKey(), true, 'still while creating');
        field.onCreateKeyDown({key: 'Enter'});
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(sets.length, 1, 'a second Enter does not create twice');
        assert.equal(field.getSubmitValue(), 9);
        assert.equal(field.ownsEnterKey(), false);
        field.destroy()
    });

    it('Enter with matching rows is the list\'s: no create, the dialog may submit when closed', async () => {
        const field = combo({allowNew: true});

        Object.defineProperty(field, 'pickerIsMounted', {value: true});
        await field.doFilter('Berg');
        field.onCreateKeyDown({key: 'Enter'});
        assert.equal(sets.length, 0);
        assert.equal(field.ownsEnterKey(), false);
        field.destroy()
    });

    it('typing drops the offer of the old text and a late answer for it', async () => {
        const field = combo({allowNew: true});
        let answer;

        await field.doFilter('Oslo');
        client.queryGet = () => new Promise(resolve => answer = resolve);
        const late = field.doFilter('Osl');
        await new Promise(resolve => setTimeout(resolve, 0));
        field.updateValueFromInputValue('');
        assert.equal(field.list.createText, null);
        answer({list: [], total: 0});
        await late;
        assert.equal(field.list.createText, null, 'the late answer offers nothing');
        field.destroy()
    });

    it('a record picked or text typed while the create runs stays; leaving the field does not count', async () => {
        let answer;

        client.set = () => new Promise(resolve => answer = resolve);

        let field = combo({allowNew: true}), creating = field.createFromText('Oslo');
        field.value = 1;
        field.fire('select', {value: field.value});
        answer({created: {new: {id: 9}}});
        await creating;
        assert.equal(field.getSubmitValue(), 1, 'picked');
        field.destroy();

        field = combo({allowNew: true});
        field.updateValueFromInputValue('Oslo');
        creating = field.createFromText('Oslo');
        field.updateValueFromInputValue('Berlin');
        answer({created: {new: {id: 9}}});
        await creating;
        assert.equal(field.getSubmitValue(), null, 'typed');
        field.destroy();

        field = combo({allowNew: true});
        field.updateValueFromInputValue('Oslo');
        creating = field.createFromText('Oslo');
        field.onFocusLeave({oldPath: []});
        answer({created: {new: {id: 9}}});
        await creating;
        assert.equal(field.getSubmitValue(), 9, 'left the field');
        field.destroy()
    });

    it('Enter with a modifier or confirming an IME composition creates nothing', async () => {
        const field = combo({allowNew: true});

        Object.defineProperty(field, 'pickerIsMounted', {value: true});
        await field.doFilter('Oslo');
        field.onCreateKeyDown({key: 'Enter', shiftKey: true});
        field.onCreateKeyDown({key: 'Enter', keyCode: 229});
        assert.equal(sets.length, 0);
        field.destroy()
    });

    it('opens the createDialog with the typed text instead of saving', async () => {
        let opened = null;
        const field = combo({allowNew: true, createValues: {companyId: 5}, createDialog: async () => ({default: class {
            static isClass = true
        }})});

        field.openCreateDialog = async values => { opened = values };
        await field.createFromText('Oslo');
        assert.deepEqual(opened, {name: 'Oslo'});
        assert.equal(sets.length, 0);
        field.destroy()
    });

    it('a failed create changes nothing', async () => {
        const field = combo({allowNew: true});

        client.set = async () => { throw new Error('denied') };
        await field.createFromText('Oslo');
        assert.equal(field.getSubmitValue(), null);
        field.destroy()
    });

    it('minChars: shorter typed text does not query, the trigger (null) still lists all', async () => {
        const field = combo({minChars: 2});

        await field.doFilter('B');
        assert.deepEqual(queries, []);
        await field.doFilter('Be');
        await field.doFilter(null);
        assert.deepEqual(queries, ['Be', undefined]);

        // a short text's buffered filter arriving after a trigger click leaves the trigger's list alone
        const generation = field.filterGeneration;
        await field.doFilter('B');
        assert.equal(field.filterGeneration, generation);
        field.destroy()
    });
});

describe('GO.list.TextList createText', () => {
    let getComponent;

    // the selection model finds its view through the component manager; another test file stubs it
    beforeEach(() => {
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id)
    });
    afterEach(() => { Neo.getComponent = getComponent });

    it('puts a "Create new" button with the text above the rows', () => {
        const list = Neo.create(TextList, {appName: 'test', displayField: 'name', store: {keyProperty: 'id', data: [{id: 1, name: 'A'}]}});

        list.createText = '<b>Oslo</b>';
        const first = list.getVdomRoot().cn[0];
        assert.ok(first.cls.includes('go-list-create'));
        assert.equal(first.cn[0].cn[1].text, ' <b>Oslo</b>', 'text, not html');

        list.createText = null;
        assert.ok(!list.getVdomRoot().cn[0].cls?.includes('go-list-create'));
        list.destroy()
    });
});

describe('selectOnFocus', () => {
    const focused = config => {
        const field = Neo.create(TextField, {appName: 'test', ...config});
        let selected = false;

        field.selectText = () => { selected = true };
        field.onFocusEnter({path: []});
        field.destroy();
        return selected
    };

    it('selects the text on focus only when set and editable', () => {
        assert.equal(focused({}), false);
        assert.equal(focused({selectOnFocus: true}), true);
        assert.equal(focused({selectOnFocus: true, readOnly: true}), false);
        assert.equal(focused({selectOnFocus: true, disabled: true}), false)
    });
});
