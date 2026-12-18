import {LEVEL_READ, LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import JmapStore     from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import CheckList     from '../../../../../../../views/neo/src/list/CheckList.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import NoteBookModel from '../model/NoteBook.mjs';

const t = translator('community', 'notes');

/**
 * @summary The note books of the notes module's west panel (ExtJS go.modules.community.notes.NoteBookGrid, GOUI
 * NoteBookGrid): a checklist of the books the user can read, by name; the checked books filter the notes.
 *
 * Notes can't be dropped on a book the user may not write in. The host adds the row menu and loads the store.
 *
 *     {module: NoteBookGrid, reference: 'noteBookList', rowMenu: record => this.getNoteBookMenu(record)}
 *
 * @class GO.community.notes.view.NoteBookGrid
 * @extends GO.list.CheckList
 */
class NoteBookGrid extends CheckList {
    static config = {
        /**
         * @member {String} className='GO.community.notes.view.NoteBookGrid'
         * @protected
         */
        className   : 'GO.community.notes.view.NoteBookGrid',
        displayField: 'name',
        // GOUI NoteBookGrid: a Table with the default empty state
        emptyText   : t('No items found'),
        // notes can't be moved into it (Main onNoteBookDrop())
        noDrop      : record => record.permissionLevel < LEVEL_WRITE,
        store       : {
            module    : JmapStore,
            entity    : 'NoteBook',
            model     : NoteBookModel,
            // GOUI: note books the user can read (not all he can see as admin)
            jmapFilter: {permissionLevel: LEVEL_READ},
            jmapSort  : [{property: 'name', isAscending: true}]
        }
    }
}

export default Neo.setupClass(NoteBookGrid);
