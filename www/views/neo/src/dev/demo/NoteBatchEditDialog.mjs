import JmapComboBox    from '../../form/ComboBox.mjs';
import BatchEditDialog from '../../form/BatchEditDialog.mjs';

/**
 * @summary Dev demo: GO.form.BatchEditDialog with module fields of the Note, above its custom fields.
 *
 * Shows the subclass hooks: createFormItems() adds the name, the note book and a fixed-value row
 * ("Clear the content" saves ''), recordProperties loads the note books of the selection and
 * restrictRows() hides the note book while the notes are in several note books.
 * @class GO.dev.demo.NoteBatchEditDialog
 * @extends GO.form.BatchEditDialog
 */
class NoteBatchEditDialog extends BatchEditDialog {
    static config = {
        /**
         * @member {String} className='GO.dev.demo.NoteBatchEditDialog'
         * @protected
         */
        className       : 'GO.dev.demo.NoteBatchEditDialog',
        entity          : 'Note',
        recordProperties: ['noteBookId']
    }

    /**
     * @summary Module fields make the dialog available without custom fields.
     * @returns {Promise<Boolean>}
     */
    static async isAvailable() {
        return true
    }

    /**
     * @summary Name, note book and "Clear the content" of the notes.
     * @returns {Object[]}
     * @protected
     */
    createFormItems() {
        return [
            {ntype: 'component', tag: 'h4', cls: ['go-cf-legend'], flex: 'none', text: 'Note'},
            {ntype: 'textfield', name: 'name', labelText: 'Name'},
            {module: JmapComboBox, name: 'noteBookId', entity: 'NoteBook', labelText: 'Notebook', jmapFilter: {permissionLevel: 30}},
            {ntype: 'component', name: 'content', batchLabel: 'Clear the content', batchValue: '', text: 'Empties the text of every note'}
        ]
    }

    /**
     * @summary Hides the note book while the selected notes are in several note books.
     * @param {Object[]} rows
     * @param {Object[]} records
     * @protected
     */
    restrictRows(rows, records) {
        const noteBooks = new Set(records.map(r => r.noteBookId));

        noteBooks.size > 1 && (rows.find(r => r.name === 'noteBookId').container.hidden = true)
    }
}

export default Neo.setupClass(NoteBatchEditDialog);
