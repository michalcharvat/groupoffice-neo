// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
// neo's own unit-test globals (no browser): setup.mjs first, then the engine
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ImageField} = await import('../src/form/ImageField.mjs');

describe('GO.form.ImageField shape', () => {
    let field;

    const create = config => field = Neo.create(ImageField, {appName: 'test', name: 'photoBlobId', value: 'a/b', ...config}),
          round  = () => field.cls.includes('go-round'),
          params = () => Object.fromEntries(new URL(field.boxNode.cn[0].cn[0].src, 'http://localhost/').searchParams);

    afterEach(() => field.destroy());

    it('a person (the default) is round, its thumbnail a square crop', () => {
        create();
        assert.equal(round(), true);
        assert.deepEqual(params(), {blob: 'a/b', w: '240', h: '240', zc: '1'})
    });

    it('any other icon is a rectangle with the whole image', () => {
        create({placeholderIcon: 'image'});
        assert.equal(round(), false);
        assert.deepEqual(params(), {blob: 'a/b', lw: '480', ph: '240'})
    });

    it('shape and thumbnail follow a changed icon, both ways', () => {
        create();
        field.placeholderIcon = 'business';
        assert.equal(round(), false);
        assert.deepEqual(params(), {blob: 'a/b', lw: '480', ph: '240'});

        field.placeholderIcon = 'person';
        assert.equal(round(), true);
        assert.equal(params().zc, '1')
    });

    it('an empty field shows its icon in either shape', () => {
        create({value: null, placeholderIcon: 'business'});
        assert.equal(field.boxNode.cn[0].cn[0].text, 'business');
        field.placeholderIcon = 'person';
        assert.equal(field.boxNode.cn[0].cn[0].text, 'person')
    })
});
