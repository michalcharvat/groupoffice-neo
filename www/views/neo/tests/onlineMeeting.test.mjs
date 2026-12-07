// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: EventDialog} = await import('../../../go/modules/community/calendar/views/neo/view/EventDialog.mjs');

/**
 * EventDialog#addOnlineMeeting() on a stand-in dialog: the location field and the description field
 */
async function addMeeting(description) {
    const desc     = {name: 'description', value: description},
          location = {userChange() {}, renderControl() {}},
          dialog   = {getReference: () => location, form: {getFields: async () => [desc]}};

    await EventDialog.prototype.addOnlineMeeting.call(dialog, {create: async () => 'https://meet/room', joinText: () => 'Join'});
    return {description: desc.value, location: location.inputText}
}

const block = '--------------------------------\nJoin:\n\nhttps://meet/room\n--------------------------------\n\n';

describe('calendar EventDialog online meeting (jitsimeet)', () => {
    it('an empty description gets the join text without blank lines before it (GOUI)', async () => {
        assert.deepEqual(await addMeeting(''), {description: block, location: 'https://meet/room'});
        assert.equal((await addMeeting(null)).description, block)
    });

    it('existing text keeps two line breaks before the join text', async () => {
        assert.equal((await addMeeting('Agenda')).description, 'Agenda\n\n' + block)
    });
});
