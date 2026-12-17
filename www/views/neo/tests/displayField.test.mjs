// Run from www/views/neo: ../../node_modules/.bin/mocha tests/displayField.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: DisplayField, displayDateField, displayCheckboxField} = await import('../src/form/DisplayField.mjs'),
      {userFormat}                                                    = await import('../src/Format.mjs');

const box = field => field.boxNode.cn;

describe('GO.form.DisplayField (GOUI DisplayField)', () => {
    it('shows the value HTML-encoded by default and hides while empty', () => {
        const field = Neo.create(DisplayField, {name: 'lastError', value: '<b>x</b>'});

        assert.deepEqual(box(field), [{tag: 'span', text: '<b>x</b>'}]);
        assert.equal(field.hidden, false);

        field.value = '';
        assert.deepEqual(box(field), []);
        assert.equal(field.hidden, true);
        field.destroy()
    });

    it('renders through renderer(value, field), as HTML with htmlEncode: false', () => {
        const field = Neo.create(DisplayField, {
            htmlEncode: false,
            value     : true,
            renderer  : (v, f) => `<i class="${f.name}">${v ? 'ok' : 'no'}</i>`,
            name      : 'spf'
        });

        assert.deepEqual(box(field), [{tag: 'span', html: '<i class="spf">ok</i>'}]);
        field.value = false;
        assert.deepEqual(box(field), [{tag: 'span', html: '<i class="spf">no</i>'}]);
        field.destroy()
    });

    it('keeps an empty field visible with hideWhenEmpty: false', () => {
        const field = Neo.create(DisplayField, {hideWhenEmpty: false, value: null});

        assert.equal(field.hidden, false);
        field.destroy()
    });

    it('takes a vdom object from the renderer (GOUI: a Component)', () => {
        const node  = {tag: 'b', text: 'bold'},
              field = Neo.create(DisplayField, {value: 1, renderer: () => node});

        assert.deepEqual(box(field), [node]);
        field.destroy()
    });

    it('shows "Loading..." until a Promise resolves, and drops one overtaken by a newer value', async () => {
        let resolvers = [];
        const field = Neo.create(DisplayField, {
            value   : 'a',
            renderer: v => new Promise(resolve => resolvers.push(() => resolve('got ' + v)))
        });

        assert.deepEqual(box(field), [{tag: 'span', text: 'Loading...'}]);

        field.value = 'b';
        resolvers[1]();
        await Promise.resolve();
        assert.deepEqual(box(field), [{tag: 'span', text: 'got b'}]);

        resolvers[0]();
        await Promise.resolve();
        assert.deepEqual(box(field), [{tag: 'span', text: 'got b'}]);
        field.destroy()
    });

    it('renders only the tag with a tagName other than label: no label, hint or field classes', () => {
        const field = Neo.create(DisplayField, {tagName: 'h3', value: 'Title', labelText: 'Label', hint: 'Hint'});

        assert.equal(field.vdom.tag, 'h3');
        assert.equal(field.cls.includes('go-field'), false);
        assert.equal(field.labelNode.removeDom, true);
        assert.equal(field.hintNode.removeDom, true);
        assert.deepEqual(box(field), [{tag: 'span', text: 'Title'}]);
        field.labelText = 'Other';
        assert.equal(field.labelNode.removeDom, true);
        field.destroy()
    });

    it('encodes an object value with the default renderer instead of taking it as vdom', () => {
        const field = Neo.create(DisplayField, {value: {tag: 'img', html: '<img onerror=x>'}});

        assert.deepEqual(box(field), [{tag: 'span', text: '[object Object]'}]);
        field.destroy()
    });

    it('shows and hides on vdom results too, and shows again when hideWhenEmpty is switched off', () => {
        const field = Neo.create(DisplayField, {value: '', renderer: v => v ? {tag: 'b', text: v} : []});

        assert.equal(field.hidden, true);
        field.value = 'x';
        assert.equal(field.hidden, false);
        field.value = '';
        assert.equal(field.hidden, true);
        field.hideWhenEmpty = false;
        assert.equal(field.hidden, false);
        field.destroy()
    });

    it('shows nothing when the renderer Promise rejects', async () => {
        const error = console.error;
        console.error = () => {};
        try {
            const field = Neo.create(DisplayField, {value: 1, renderer: () => Promise.reject(new Error('x'))});

            await new Promise(resolve => setTimeout(resolve));
            assert.deepEqual(box(field), []);
            assert.equal(field.hidden, true);
            field.destroy()
        } finally { console.error = error }
    });

    it('displayDateField() formats a date, with withTime also the time', () => {
        const saved = {...userFormat};
        Object.assign(userFormat, {dateFormat: 'Y-m-d', timeFormat: 'H:i'});

        try {
            const date     = Neo.create(displayDateField({name: 'd', value: '2026-12-17'})),
                  dateTime = Neo.create(displayDateField({name: 'dt', withTime: true, value: '2026-12-17T08:05:00'}));

            assert.deepEqual(box(date), [{tag: 'span', text: '2026-12-17'}]);
            assert.deepEqual(box(dateTime), [{tag: 'span', text: '2026-12-17 08:05'}]);
            date.destroy();
            dateTime.destroy()
        } finally { Object.assign(userFormat, saved) }
    });

    it('displayCheckboxField() shows a check icon for a truthy value only', () => {
        const field = Neo.create(displayCheckboxField({name: 'c', value: true}));

        assert.deepEqual(box(field), [{tag: 'span', html: '<i class="go-icon">check</i>'}]);
        field.value = false;
        assert.equal(field.hidden, true);
        field.destroy()
    })
});
