import ComboBox       from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {LEVEL_CREATE} from '../../../../../../../views/neo/src/Acl.mjs';
import {translator}   from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'notes');

/**
 * @summary Pick a NoteBook (GOUI NoteBookCombo): the books the user may add notes to, by name.
 *
 * Adding a note needs create permission on its book (EntityController::canCreate()), so that is the
 * default filter; pass another `jmapFilter` for a picker that needs other books, e.g. NoteDialog for an existing
 * note: moving it needs write permission on both books.
 *
 *     {module: NoteBookCombo, required: true}
 *     {module: NoteBookCombo, name: 'notesSettings.defaultNoteBookId', labelText: t('Default note book')}
 *
 * @class GO.community.notes.form.NoteBookCombo
 * @extends GO.form.ComboBox
 */
class NoteBookCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.notes.form.NoteBookCombo'
         * @protected
         */
        className    : 'GO.community.notes.form.NoteBookCombo',
        entity       : 'NoteBook',
        name         : 'noteBookId',
        labelText    : t('Notebook'),
        labelPosition: 'inline',
        displayField : 'name',
        properties   : ['id', 'name'],
        jmapFilter   : {permissionLevel: LEVEL_CREATE},
        jmapSort     : [{property: 'name', isAscending: true}]
    }
}

export default Neo.setupClass(NoteBookCombo);
