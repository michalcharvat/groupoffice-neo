import Container    from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import BoolCheckBox from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import LocalCombo   from '../../../../../../../views/neo/src/form/LocalCombo.mjs';
import NoteBookCombo from '../form/NoteBookCombo.mjs';
import {fieldset}   from '../../../../../../../views/neo/src/form/fieldset.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'notes');

/**
 * Notes card of My account (GOUI notes SettingsPanel): the user's notesSettings,
 * saved with the User.
 */
class SettingsPanel extends Container {
    static config = {
        className: 'GO.community.notes.view.SettingsPanel',
        baseCls  : ['go-notes-settings', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        items    : [fieldset(t('Display options for notebooks'), [{
            // new notes go to this book: the combo lists the books the user may add notes to
            module   : NoteBookCombo,
            name     : 'notesSettings.defaultNoteBookId',
            labelText: t('Default note book'),
            width    : null
        }, {
            module    : BoolCheckBox,
            name      : 'notesSettings.rememberLastItems',
            valueLabel: t('Remember last selected note book')
        }, {
            // GOUI: a radio "box"; the editor of new notes, see NoteDialog
            module       : LocalCombo,
            name         : 'notesSettings.defaultType',
            labelText    : t('Default editor for new notes'),
            labelPosition: 'inline',
            width        : null,
            editable     : false,
            clearable    : false,
            displayField : 'name',
            valueField   : 'id',
            store        : {keyProperty: 'id', data: [{id: 'html', name: 'HTML'}, {id: 'markdown', name: 'Markdown'}]}
        }])]
    }
}

export default Neo.setupClass(SettingsPanel);
