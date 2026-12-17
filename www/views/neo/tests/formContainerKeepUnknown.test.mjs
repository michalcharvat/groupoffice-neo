// Run from www/views/neo: ../../node_modules/.bin/mocha tests/formContainerKeepUnknown.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ContainerField} = await import('../src/form/FormContainer.mjs'),
      {default: Form}           = await import('../node_modules/neo.mjs/src/form/Container.mjs'),
      {default: TextField}      = await import('../node_modules/neo.mjs/src/form/field/Text.mjs');

const create = (config = {}) => Neo.create(ContainerField, {
    appName: 'test',
    name   : 'alert',
    items  : [{module: TextField, name: 'trigger'}, {module: TextField, name: 'geo.lat'}],
    ...config
});

describe('GO.form.FormContainer keepUnknownValues', () => {
    it('a property without a field survives load + save (no data loss)', async () => {
        const form = Neo.create(Form, {appName: 'test', items: [{module: ContainerField, name: 'alert', items: [
            {module: TextField, name: 'trigger'}
        ]}]});

        await form.setValues({alert: {id: 7, acknowledged: '2026-12-17', trigger: 'start'}});
        (await form.getField('alert')).getChildFields()[0].value = 'due';

        const values = await form.getSubmitValues();
        assert.deepEqual(values.alert, {id: 7, acknowledged: '2026-12-17', trigger: 'due'});
        form.destroy()
    });

    it('keeps nested unknown properties next to a dotted child field', () => {
        const field = create();

        field.reset({trigger: 'a', geo: {lat: 1, lng: 2}, id: 3});
        field.getChildFields()[1].value = '5';
        assert.deepEqual(field.getSubmitValue(), {trigger: 'a', geo: {lat: '5', lng: 2}, id: 3});
        field.destroy()
    });

    it('does not change the set object and forgets it on a new value', () => {
        const field = create(),
              set   = {trigger: 'a', id: 3};

        field.value = set;
        field.getChildFields()[0].value = 'b';
        assert.deepEqual(set, {trigger: 'a', id: 3});
        field.value = {trigger: 'c'};
        assert.equal(Object.hasOwn(field.getSubmitValue(), 'id'), false);
        field.reset(null);
        assert.deepEqual(Object.keys(field.getSubmitValue()).sort(), ['geo', 'trigger']);
        field.destroy()
    });

    it('a dotted child writes over a kept value that is no object', () => {
        const field = create();

        field.reset({trigger: 'a', geo: 'old'});
        field.getChildFields()[1].value = '5';
        assert.deepEqual(field.getSubmitValue(), {trigger: 'a', geo: {lat: '5'}});
        field.reset({trigger: 'a', geo: [1]});
        assert.deepEqual(field.getSubmitValue(), {trigger: 'a', geo: {lat: null}});
        field.destroy()
    });

    it('is dirty when a set value changes only a kept property', () => {
        const field = create();

        field.reset({trigger: 'a', id: 1});
        assert.equal(field.isDirty, false);
        field.value = {trigger: 'a', id: 2};
        assert.equal(field.isDirty, true);
        field.value = {trigger: 'a', id: 1};
        assert.equal(field.isDirty, false);
        field.destroy()
    });

    it('keepUnknownValues: false gives only the child fields', () => {
        const field = create({keepUnknownValues: false});

        field.reset({trigger: 'a', id: 3});
        assert.deepEqual(field.getSubmitValue(), {trigger: 'a', geo: {lat: null}});
        field.destroy()
    });
});
