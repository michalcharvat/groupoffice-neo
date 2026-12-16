// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar ParticipantField"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ParticipantField} = await import('../../../go/modules/community/calendar/views/neo/view/field/ParticipantField.mjs');

describe('calendar ParticipantField', () => {
    let field;

    beforeEach(() => {
        field = Neo.create(ParticipantField, {appName: 'test'})
    });

    afterEach(() => field.destroy());

    it('adds a typed e-mail address when the field loses focus', () => {
        field.getReference('input').inputText = ' jane@example.com ';
        field.addTypedText();
        assert.ok(field.participants['jane@example.com']);
        assert.equal(field.getReference('input').inputText, '');
    });

    it('drops typed text that is no e-mail address', () => {
        field.getReference('input').inputText = 'jane';
        field.addTypedText();
        assert.deepEqual(Object.keys(field.participants), []);
        assert.equal(field.getReference('input').inputText, '');
    });

    it('keeps each participant whole: the map in, the same map out; the organizer first', () => {
        const value = {'5': {name: 'Jane', email: 'jane@example.com', roles: {attendee: true}, language: 'nl'}};

        field.value = value;
        assert.deepEqual(field.getSubmitValue(), value);

        field.addOrganiser({id: 1, name: 'Owner', email: 'owner@example.com'});
        assert.deepEqual(Object.keys(field.participants), ['1', '5']);
        assert.equal(field.participants['5'].language, 'nl');

        // the same person under another id is not added twice
        field.addParticipant({id: 'Contact:9', email: 'JANE@example.com'});
        assert.equal(Object.keys(field.participants).length, 2);

        field.value = null;
        assert.equal(field.getSubmitValue(), null)
    });

    it('a booked resource makes the field invalid', () => {
        field.value = {'Calendar:3': {name: 'Room', kind: 'resource', roles: {attendee: true}}};
        assert.equal(field.isValid(), true);
        field.setBusy({'Calendar:3': true});
        assert.equal(field.isValid(), false);
        assert.ok(field.getReference('input').error)
    })
});

const {default: AttachmentsField} = await import('../../../go/modules/community/calendar/views/neo/view/field/AttachmentsField.mjs');

describe('calendar ParticipantField and AttachmentsField values', () => {
    it('a participant change does not change a value read before (the form\'s original values)', () => {
        const field = Neo.create(ParticipantField, {appName: 'test'});

        field.value = {'5': {name: 'Jane', email: 'jane@example.com', roles: {attendee: true}}};
        const before = field.getSubmitValue();
        field.toggleOptional('5');
        assert.equal(before['5'].roles.optional, undefined);
        assert.equal(field.participants['5'].roles.optional, true);
        field.destroy()
    });

    it('flush() adds a typed address at once, also with the focus still in the field', async () => {
        const field = Neo.create(ParticipantField, {appName: 'test'});

        field.containsFocus = true;
        field.getReference('input').inputText = 'jane@example.com';
        await field.flush();
        assert.ok(field.participants['jane@example.com']);
        field.destroy()
    });

    it('links keep their other properties; a changed blob drops the old size and type', () => {
        const links = {a: {blobId: 'b1', title: 'x.pdf', size: 10, contentType: 'application/pdf', rel: 'enclosure'}},
              list  = AttachmentsField.toList(links);

        assert.deepEqual(AttachmentsField.toMap(list), links);

        list[0].blobId = 'b2';
        list[0].name   = 'x.docx';
        assert.deepEqual(AttachmentsField.toMap(list), {a: {blobId: 'b2', title: 'x.docx', rel: 'enclosure'}});
        assert.equal(AttachmentsField.toMap([]), null)
    })
});
