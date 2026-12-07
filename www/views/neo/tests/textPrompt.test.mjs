// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: TextPrompt} = await import('../src/view/TextPrompt.mjs'),
      {default: TextArea}   = await import('../node_modules/neo.mjs/src/form/field/TextArea.mjs'),
      {default: TextField}  = await import('../node_modules/neo.mjs/src/form/field/Text.mjs');

describe('GO.view.TextPrompt', () => {
    it('one line by default, Enter answers', () => {
        const prompt = Neo.create(TextPrompt, {appName: 'test'});

        try {
            const field = prompt.getReference('text');

            assert.ok(field instanceof TextField && !(field instanceof TextArea));
            assert.ok(prompt.getReference('form').keys)
        } finally {
            prompt.destroy()
        }
    });

    it('multiline: a text area, Enter adds a line, the answer keeps its lines', async () => {
        const create = Neo.create;
        let prompt;

        Neo.create = (...args) => (prompt = create.apply(Neo, args));
        const answer = TextPrompt.ask({appName: 'test', multiline: true, label: 'Reason'});
        Neo.create = create;

        const field = prompt.getReference('text');

        assert.ok(field instanceof TextArea);
        assert.ok(!prompt.getReference('form').keys);
        field.value = ' first\nsecond ';
        prompt.onOk();
        assert.equal(await answer, 'first\nsecond')
    });
});
