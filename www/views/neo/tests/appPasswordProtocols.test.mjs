// Run from www/views/neo: ../../node_modules/.bin/mocha tests/appPasswordProtocols.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: AppPasswordDialog} = await import('../src/usersettings/AppPasswordDialog.mjs');

/**
 * Runs onBeforeSave() of a new app password with the given protocol checkboxes
 */
function save(scopes) {
    const me    = {error: null, showError(text) {this.error = text}},
          event = {data: {label: 'Phone', scopes}, isNew: true, cancel: false};

    AppPasswordDialog.prototype.onBeforeSave.call(me, event);
    return {event, error: me.error}
}

describe('GO.usersettings.AppPasswordDialog protocols', () => {
    it('refuses a new app password without a protocol', () => {
        const {event, error} = save({dav: false, activesync: false});

        assert.equal(event.cancel, true);
        assert.equal(error, 'Select at least one item');
        assert.deepEqual(event.data.scopes, [])
    });

    it('refuses a new app password without the scopes field values', () => {
        assert.equal(save(undefined).event.cancel, true)
    });

    it('saves with one protocol as scopes [{protocol}]', () => {
        const {event, error} = save({dav: false, activesync: true});

        assert.equal(event.cancel, false);
        assert.equal(error, null);
        assert.deepEqual(event.data.scopes, [{protocol: 'activesync'}])
    })
});
