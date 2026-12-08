// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// src/form/textFieldHook.mjs: every text field (and subclass) goes to the modules' onTextField hook, decorate: false opts out.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');
await import('../src/form/textFieldHook.mjs');
const {default: TextField}   = await import('../node_modules/neo.mjs/src/form/field/Text.mjs'),
      {default: TextArea}    = await import('../node_modules/neo.mjs/src/form/field/TextArea.mjs'),
      {default: CheckBox}    = await import('../node_modules/neo.mjs/src/form/field/CheckBox.mjs');

describe('GO text field hook (onTextField)', () => {
    let seen;

    before(() => {
        // a broken available() of another module stops neither the hook nor the field
        ModuleRegistry.register({package: 'tfhtest', name: 'broken', available: () => {
            throw new Error('broken available()')
        }, onTextField: () => seen.push('broken')});
        ModuleRegistry.register({package: 'tfhtest', name: 'decorator', onTextField: field => {
            // the subclass's onConstructed() chain is done (asserted outside: callHook() catches errors)
            field.constructedAtHook = field.isConstructed;
            seen.push(field);
            field.hookedBy = 'decorator'
        }});
        // capability the user lacks: its hook never runs
        ModuleRegistry.register({package: 'tfhtest', name: 'nocap', capability: 'go:tfhtest:nocap', onTextField: () => seen.push('nocap')})
    });
    after(() => ['broken', 'decorator', 'nocap'].forEach(name => ModuleRegistry.unregister(name)));
    beforeEach(() => seen = []);

    it('passes each constructed text field, subclasses included, fully configured', () => {
        const text   = Neo.create(TextField, {labelText: 'Name', name: 'name'}),
              area   = Neo.create(TextArea, {name: 'notes'});

        assert.deepEqual(seen, [text, area]);
        assert.equal(text.hookedBy, 'decorator');
        assert.equal(text.constructedAtHook, true);
        assert.equal(area.constructedAtHook, true);
        assert.equal(seen[0].name, 'name');
        text.destroy();
        area.destroy()
    });

    it('leaves out a field configured decorate: false and non-text fields', () => {
        const text  = Neo.create(TextField, {decorate: false}),
              check = Neo.create(CheckBox, {});

        assert.deepEqual(seen, []);
        assert.equal(text.hookedBy, undefined);
        text.destroy();
        check.destroy()
    })
});
