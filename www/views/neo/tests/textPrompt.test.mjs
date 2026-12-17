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

    describe('answers', () => {
        const create = Neo.create;
        let prompt;

        beforeEach(() => Neo.create = (...args) => (prompt = create.apply(Neo, args)));
        afterEach(() => Neo.create = create);

        const button = text => {
            const b = prompt.down({ntype: 'button', text});
            return () => b.handler.call(b)
        };

        it('Ok answers the trimmed text, Enter too; Cancel answers null', async () => {
            let answer = TextPrompt.ask({appName: 'test', label: 'Name', value: 'old'});

            prompt.getReference('text').value = '  new name ';
            button('Ok')();
            assert.equal(await answer, 'new name');

            answer = TextPrompt.ask({appName: 'test', value: 'x'});
            prompt.getReference('form').keys.Enter();
            assert.equal(await answer, 'x');

            answer = TextPrompt.ask({appName: 'test', value: 'kept'});
            button('Cancel')();
            assert.equal(await answer, null)
        });

        it('empty: "This field is required" and the prompt stays, unless allowEmpty; a validator\'s message keeps it open', async () => {
            let closed = false,
                answer = TextPrompt.ask({appName: 'test', value: '   '});

            answer.then(() => closed = true);
            button('Ok')();
            await new Promise(r => setTimeout(r, 10));
            assert.equal(prompt.getReference('error').text, 'This field is required');
            assert.equal(closed, false);
            button('Cancel')();
            await answer;

            answer = TextPrompt.ask({appName: 'test', allowEmpty: true});
            button('Ok')();
            assert.equal(await answer, '');

            answer = TextPrompt.ask({appName: 'test', value: 'a/b', validator: v => v.includes('/') ? 'No slashes' : null});
            button('Ok')();
            assert.equal(prompt.getReference('error').text, 'No slashes');
            prompt.getReference('text').value = 'ab';
            button('Ok')();
            assert.equal(await answer, 'ab')
        });
    });
});
