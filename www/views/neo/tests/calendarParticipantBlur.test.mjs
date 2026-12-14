// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar ParticipantField blur"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ParticipantField} = await import('../../../go/modules/community/calendar/views/neo/view/field/ParticipantField.mjs');

describe('calendar ParticipantField blur', () => {
    let field;

    beforeEach(() => {
        field = Neo.create(ParticipantField, {appName: 'test'});
        field.renderControl = () => {}
    });

    afterEach(() => field.destroy());

    it('adds a typed e-mail address when the field loses focus', () => {
        field.inputText = ' jane@example.com ';
        field.onFocusOut({});
        assert.ok(field.participants['jane@example.com']);
        assert.equal(field.inputText, '');
    });

    it('drops typed text that is no e-mail address', () => {
        field.inputText = 'jane';
        field.onFocusOut({});
        assert.deepEqual(Object.keys(field.participants), []);
        assert.equal(field.inputText, '');
    });
});
