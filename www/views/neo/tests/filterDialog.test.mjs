// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const types = await import('../src/filter/filterTypes.mjs'),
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
    });

    describe('input fields', () => {
        it('a date input field is one range', () => {
            assert.equal(variableField({name: 'dueAt', type: 'date'}).goSingle, true)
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
    });
});
