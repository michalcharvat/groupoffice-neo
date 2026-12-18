// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const types = await import('../src/filter/filterTypes.mjs'),
      {default: TextField} = await import('../node_modules/neo.mjs/src/form/field/Text.mjs'),
      {default: FieldSet, SUBCONDITIONS} = await import('../src/filter/FieldSet.mjs');

const {filterType, parseStringValue, buildStringValue, parseNumberValue, parseDateValue, buildDateValue, scopedFilter, variableField} = types;

const FILTERS = [
    {name: 'text',   title: 'Query', type: 'string'},
    {name: 'name',   title: 'Name',  type: 'string', multiple: true},
    {name: 'age',    title: 'Age',   type: 'number'},
    {name: 'dueAt',  title: 'Due',   type: 'date'},
    {name: 'status', title: 'Status', type: 'select', options: [{value: 1, title: 'Open'}, {value: 2, title: 'Done'}]}
];

/** Builds the value editor of a filter and reads it back */
function editor(name, value) {
    const def = FILTERS.find(f => f.name === name);
    return {def, comp: Neo.create(filterType(def).field(def, value))}
}

const setPart = (comp, part, value) => comp.items.find(i => i.goPart === part).value = value;

// another test file stubs Neo.getComponent: up() and the change listeners need the real one;
// the date picker's selection model needs a mounted view (see smallFields.test.mjs)
describe('filter dialog', () => {
    let getComponent, register;
    const dateModel = () => Neo.selection.DateSelectorModel.prototype;

    before(() => {
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        register = dateModel().register;
        dateModel().register = function() {}
    });
    after(() => {
        Neo.getComponent = getComponent;
        dateModel().register = register
    });

    describe('filter value editors', () => {
        it('parses and builds string operators', () => {
            assert.deepEqual(parseStringValue('%ab%'), {op: 'contains', text: 'ab'});
            assert.deepEqual(parseStringValue('ab%'), {op: 'startswith', text: 'ab'});
            assert.deepEqual(parseStringValue('%ab'), {op: 'endswith', text: 'ab'});
            assert.deepEqual(parseStringValue('ab'), {op: 'equals', text: 'ab'});
            assert.deepEqual(parseStringValue('%'), {op: 'endswith', text: ''});
            assert.equal(buildStringValue('startswith', 'ab'), 'ab%');
            assert.equal(buildStringValue('equals', 'ab'), 'ab')
        });

        it('the text filter has no operator, a wildcard string filter has one', () => {
            assert.equal(filterType(FILTERS[0]).field(FILTERS[0], 'x').module.prototype.className, 'Neo.form.field.Text');
            const {comp} = editor('name', ['%a%']);
            assert.equal(comp.items[0].goPart, 'op');
            comp.destroy()
        });

        it('wildcards: false opts a string filter out of %…%', () => {
            const exact = {name: 'project', title: 'Project', type: 'string', wildcards: false};

            assert.equal(types.usesWildcards(exact), false);
            assert.equal(types.usesWildcards(FILTERS[1]), true);
            assert.equal(types.usesWildcards(FILTERS[0]), false);
            assert.equal(types.usesWildcards({...FILTERS[0], wildcards: true}), true);
            // the plain text editor (no operator), the value as typed
            assert.equal(filterType(exact).field(exact, 'x').module.prototype.className, 'Neo.form.field.Text');
            assert.deepEqual(types.variableCondition(exact, ['GroupOffice']), {project: 'GroupOffice'})
        });

        it('keeps an unchanged string value and builds a changed one with the operator', () => {
            const {def, comp} = editor('name', ['a, b%']);
            assert.deepEqual(filterType(def).read(def, comp), ['a, b%']);

            setPart(comp, 'op', 'endswith');
            setPart(comp, 'value', 'x, y');
            assert.deepEqual(filterType(def).read(def, comp), ['%x', '%y']);
            comp.destroy()
        });

        it('keeps an unchanged "%" and refuses a list of mixed operators', () => {
            const {def, comp} = editor('name', ['%']);
            assert.deepEqual(filterType(def).read(def, comp), ['%']);
            comp.destroy();

            assert.equal(filterType(def).accepts(['Al%', '%son'], def), false);
            assert.equal(filterType(def).accepts(['a,b', 'c'], def), false);
            assert.equal(filterType(def).accepts(['Al%', 'Bo%'], def), true)
        });

        it('parses number operators and builds them', () => {
            assert.deepEqual(parseNumberValue('>= 10'), {op: '>=', number: 10});
            assert.deepEqual(parseNumberValue(5), {op: '=', number: 5});
            assert.equal(parseNumberValue('10..20'), null);
            assert.equal(filterType(FILTERS[2]).accepts('10..20'), false);

            const {def, comp} = editor('age', '> 3');
            setPart(comp, 'op', '<=');
            assert.equal(filterType(def).read(def, comp), '<= 3');
            setPart(comp, 'op', '=');
            assert.equal(filterType(def).read(def, comp), 3);
            comp.destroy()
        });

        it('parses date operators and builds them', () => {
            assert.deepEqual(parseDateValue('< 5 days'), {op: 'before', number: 5, period: 'days'});
            assert.deepEqual(parseDateValue('> -1 months'), {op: 'after', number: -1, period: 'months'});
            assert.deepEqual(parseDateValue('< 2026-01-01'), {op: 'beforedate', date: '2026-01-01'});
            assert.deepEqual(parseDateValue('2026-01-01'), {op: 'equals', date: '2026-01-01'});
            assert.deepEqual(parseDateValue(null), {op: 'empty'});
            assert.equal(parseDateValue('2026-01-01..2026-02-01'), null);
            assert.equal(buildDateValue('after', {number: 2, period: 'years'}), '> 2 years');
            assert.equal(buildDateValue('afterdate', {date: '2026-03-01'}), '> 2026-03-01');
            assert.equal(buildDateValue('empty', {}), null);
            assert.equal(buildDateValue('before', {number: null, period: 'days'}), undefined)
        });

        it('shows the date fields of the operator', () => {
            const {def, comp} = editor('dueAt', '< 2026-01-01'),
                  hidden      = () => comp.items.filter(i => i.hidden).map(i => i.goPart);

            assert.deepEqual(hidden(), ['number', 'period']);
            setPart(comp, 'op', 'after');
            assert.deepEqual(hidden(), ['date']);
            setPart(comp, 'number', 7);
            assert.equal(filterType(def).read(def, comp), '> 7 days');
            setPart(comp, 'op', 'empty');
            assert.equal(filterType(def).read(def, comp), null);
            comp.destroy()
        });
    });

    describe('GO.filter.FieldSet', () => {
        it('edits the operator, keeps conditions it cannot show and sub groups', () => {
            const sub   = {operator: 'OR', conditions: [{age: 1}, {age: 2}]},
                  multi = {gender: 'M', isOrganization: false};

            let fs = Neo.create(FieldSet, {filters: FILTERS, value: {operator: 'NOT', conditions: [{status: 2}, sub, multi, {unknown: 1}]}});

            assert.equal(fs.getReference('rows').items.length, 2);
            assert.equal(fs.getReference('rows').items[1].items[1].goFilter, SUBCONDITIONS);
            assert.deepEqual(fs.getValue(), {operator: 'NOT', conditions: [{status: 2}, sub, multi, {unknown: 1}]});

            fs.getReference('operator').value = 'OR';
            assert.equal(fs.getValue().operator, 'OR');
            fs.destroy();

            // GO takes the operator in any case
            fs = Neo.create(FieldSet, {filters: FILTERS, value: {operator: 'not', conditions: [{status: 2}]}});
            assert.equal(fs.getValue().operator, 'NOT');
            fs.destroy()
        });

        it('leaves out an empty sub group and describes a group', () => {
            const fs = Neo.create(FieldSet, {filters: FILTERS, value: {operator: 'AND', conditions: [{status: 1}]}});

            fs.addCondition(SUBCONDITIONS);
            assert.deepEqual(fs.getValue(), {operator: 'AND', conditions: [{status: 1}]});
            assert.equal(fs.describe({operator: 'OR', conditions: [{age: '> 3'}, {operator: 'AND', conditions: [{name: '%a%'}]}]}),
                'At least one: Age: > 3; (All: Name: %a%)');
            fs.destroy()
        });

        it("the FieldSet's RadioGroup does not take the dialog's `error` reference", async () => {
            // FilterDialog showError() writes to getReference('error'): the button bar's, not the radio group's
            const {default: Container} = await import('../node_modules/neo.mjs/src/container/Base.mjs'),
                  dialog = Neo.create(Container, {items: [
                      {module: FieldSet, filters: FILTERS},
                      {ntype: 'component', reference: 'error', cls: ['go-form-error']}
                  ]});

            assert.deepEqual(dialog.getReference('error').cls, ['go-form-error']);
            dialog.destroy()
        });
    });

    describe('entity filter', () => {
        it('the combo takes queryArgs and displayRenderer', () => {
            const label = g => g.path,
                  def   = {name: 'groupId', type: 'entity', entity: 'AmdEquipmentGroup', queryArgs: {viewType: 'combo'}, displayRenderer: label, properties: ['id', 'path']},
                  cfg   = filterType(def).field(def, 3);

            assert.equal(cfg.module.prototype.className, 'GO.form.ComboBox');
            assert.deepEqual(cfg.queryArgs, {viewType: 'combo'});
            assert.equal(cfg.displayRenderer, label);
            assert.deepEqual(cfg.properties, ['id', 'path']);
            assert.equal(cfg.value, 3);

            const plain = filterType({type: 'entity', entity: 'NoteBook'}).field({type: 'entity', entity: 'NoteBook'}, [4]);
            assert.equal(plain.queryArgs, null);
            assert.equal(plain.displayRenderer, null);
            assert.equal(plain.displayField, 'name');
            assert.equal(plain.value, 4);
            // properties without a renderer: the combo still fetches whole entities, as before
            const withProps = {type: 'entity', entity: 'Contact', properties: ['id', 'addressBookId']};
            assert.equal(filterType(withProps).field(withProps, 1).properties, null);
        });

        it('a picker replaces the combo and is read as one value', () => {
            let args;
            const def = {name: 'groupId', type: 'entity', entity: 'AmdEquipmentGroup', jmapFilter: {a: 1},
                         picker: (d, a) => { args = a; return {module: TextField} }},
                  type = filterType(def),
                  comp = Neo.create(type.field(def, 7));

            assert.deepEqual(args, {multiple: false, jmapFilter: {a: 1}});
            assert.equal(type.read(def, comp), 7);
            comp.value = '9';
            assert.equal(type.read(def, comp), '9');
            comp.destroy()
        });
    });

    describe('input fields', () => {
        it('a date input field is one range', () => {
            assert.equal(variableField({name: 'dueAt', type: 'date'}).goSingle, true)
        });

        it('a number input field has an operator and a number (go.filter.variabletypes.number)', () => {
            const def     = {name: 'age', title: 'Age', type: 'number'},
                  field   = variableField(def),
                  changes = [],
                  comp    = Neo.create(field.goEditor('>= 5', v => changes.push(v))),
                  [op, n] = comp.items;

            assert.equal(field.goSingle, true);
            assert.deepEqual(op.options.map(o => o.text), ['=', '>', '>=', '<', '<=']);
            assert.equal(op.value, '>=');
            assert.equal(n.value, 5);
            assert.equal(n.labelText, 'Age');

            n.value = 7;
            n.fireUserChangeEvent(7, 5);
            assert.equal(changes.at(-1), '>= 7');
            op.userChange('=');
            assert.equal(changes.at(-1), 7);
            n.value = null;
            n.fireUserChangeEvent(null, 7);
            assert.equal(changes.at(-1), null);
            comp.destroy();

            // a Number custom field's decimals (customFieldFilter()): 1.2345 stays 1.2345
            const precise = Neo.create(variableField({...def, decimals: 4}).goEditor(null, () => {}));
            assert.equal(precise.items[1].decimals, 4);
            precise.destroy()
        });

        it('limits a scoped entity filter by the scope', () => {
            const def = {name: 'component', type: 'entity', entity: 'AmdPmsComponent', jmapFilter: {active: true}, scopeFilter: 'vesselId'};

            assert.deepEqual(scopedFilter(def, {vesselId: 5}), {active: true, vesselId: 5});
            assert.deepEqual(scopedFilter(def, {}), {active: true});
            assert.deepEqual(variableField(def, {vesselId: 5}).jmapFilter, {active: true, vesselId: 5});
            assert.deepEqual(scopedFilter({...def, scopeFilter: undefined}, {vesselId: 5}), {active: true});

            const group = {operator: 'OR', conditions: [{a: 1}, {b: 2}]};
            assert.deepEqual(scopedFilter({...def, jmapFilter: group}, {vesselId: 5}),
                {operator: 'AND', conditions: [group, {vesselId: 5}]})
        });

        it('an entity input field takes queryArgs, displayRenderer and a picker', () => {
            const label = g => g.path,
                  def   = {name: 'groupId', type: 'entity', entity: 'AmdEquipmentGroup', queryArgs: {viewType: 'combo'}, displayRenderer: label, properties: ['id', 'path'], scopeFilter: 'vesselId'},
                  field = variableField(def, {});

            assert.equal(field.module.prototype.className, 'GO.form.Chips');
            assert.deepEqual(field.queryArgs, {viewType: 'combo'});
            assert.equal(field.displayRenderer, label);
            assert.deepEqual(field.properties, ['id', 'path']);

            let args;
            const picker = variableField({...def, picker: (d, a) => { args = a; return {module: 'Tree', goPicked: d.name} }}, {vesselId: 5});
            assert.deepEqual(picker, {module: 'Tree', goPicked: 'groupId'});
            assert.deepEqual(args, {multiple: true, jmapFilter: {vesselId: 5}});
        });

        it('a plain entity input field is unchanged', () => {
            const field = variableField({name: 'noteBookId', type: 'entity', entity: 'NoteBook'});
            assert.equal(field.queryArgs, null);
            assert.equal(field.displayRenderer, null);
            assert.equal(field.displayField, 'name');
        });
    });
});
