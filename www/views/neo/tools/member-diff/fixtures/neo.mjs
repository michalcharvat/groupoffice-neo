// Fixture for coreMemberDiff.mjs: one neo class and the exports of its file.
import Panel from '../../../node_modules/neo.mjs/src/container/Panel.mjs';
import client from '../../src/jmap/Client.mjs';
import {t} from '../../src/Translate.mjs';

class NoteDetail extends Panel {
    static config = {
        className: 'GO.fixture.NoteDetail',
        entity_  : 'Note',
        title    : null,
        keys     : {Enter: 'onEnter'}
    }

    #state = null;
    count = 0;

    afterSetEntity(value) {}

    async reload() {
        await client.set('Note', {update: {}});
        this.fire('saved', {});
        t('Delete');
    }
}

export const formats = {date: v => v, number: 1};
export function noteTitle(note) { return note.name; }
export default Neo.setupClass(NoteDetail);
