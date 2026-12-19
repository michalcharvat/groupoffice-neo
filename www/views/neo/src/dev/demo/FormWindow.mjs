import Button     from '../../button/Button.mjs';
import Container  from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import Dialog from '../../form/Dialog.mjs';
import TextArea   from '../../../node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField  from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import CheckBox   from '../../../node_modules/neo.mjs/src/form/field/CheckBox.mjs';
import FilesPanel from '../../detail/FilesPanel.mjs';
import client     from '../../jmap/Client.mjs';

/**
 * @summary Note form with a content card and a GO.detail.FilesPanel card (shown once the note is
 * saved, upload behind the `canUpload` hook), to try Dialog outside the notes module
 */
class DemoNoteWindow extends Dialog {
    static config = {
        className : 'GO.dev.DemoNoteWindow',
        entityName: 'Note',
        hasLinks  : true,
        properties: ['id', 'name', 'noteBookId', 'content'],
        title     : 'FormWindow demo: Note',
        /**
         * The FilesPanel's canUpload refuses (pms: a report in an end status)
         * @member {Boolean} refuseUpload=false
         */
        refuseUpload: false
    }

    /**
     * @summary Points the files card to the note once it has an id (on load and after the first save).
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me   = this,
            show = async id => {
                const [record] = id ? await client.get('Note', [id], ['id', 'filesFolderId', 'permissionLevel']) : [];
                me.isDestroyed || me.getReference('filesPanel').setEntity(record ? 'Note' : null, record?.id ?? null, record || null)
            };

        me.on('formReady', ({currentId}) => show(currentId).catch(e => console.error('FormWindow demo files', e)));
        me.on('save', ({data}) => show(data?.id).catch(e => console.error('FormWindow demo files', e)))
    }

    createFormItems() {
        return [{
            module: TextField, name: 'name', labelText: 'Name', labelPosition: 'inline', required: true, flex: 'none'
        }, {
            module: TextField, name: 'noteBookId', labelText: 'Note book id', labelPosition: 'inline', required: true, flex: 'none'
        }]
    }

    /**
     * @summary Adds the content card and the files card.
     */
    addCustomFields() {
        this.addCard({
            header: {text: 'Content'},
            items : [{module: TextArea, name: 'content', labelText: 'Content (HTML)', labelPosition: 'inline', flex: 1}]
        });

        this.addCard({
            header: {text: 'Files'},
            items : [{
                module   : FilesPanel,
                reference: 'filesPanel',
                // write permission on the note, unless the demo refuses
                canUpload: record => !this.refuseUpload && record.permissionLevel >= 30
            }]
        })
    }
}

Neo.setupClass(DemoNoteWindow);

class FormWindowDemo extends Container {
    static config = {
        className: 'GO.dev.demo.FormWindow',
        layout   : {ntype: 'vbox', align: 'start'},
        cls      : ['go-gap-md'],
        style    : {padding: '16px'}
    }

    /**
     * @summary Builds the demo buttons that open a GO.form.Dialog.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype: 'component',
            text : 'Opens GO.form.Dialog for a Note (id below, empty = new note in the first writable note book). A new note collects links with the link button and creates them after saving; an existing one shows its links. The Files tab is GO.detail.FilesPanel: upload is disabled until the note is saved, a name collision asks Yes / Yes to all / No / No to all.'
        }, {
            module   : CheckBox,
            reference: 'refuseUpload',
            hideLabel: true,
            valueLabel: 'canUpload refuses (no upload button, no drop zone, a drop is ignored)'
        }, {
            module   : TextField,
            reference: 'noteId',
            labelText: 'Note id',
            width    : 200
        }, {
            module : Button,
            text   : 'Open',
            ui     : 'primary',
            handler: () => me.open().catch(e => console.error('FormWindow demo', e))
        }, {
            ntype    : 'component',
            reference: 'log'
        }]
    }

    /**
     * @summary Opens the demo dialog for the note id entered, or a new note in the first note book.
     */
    async open() {
        let me = this,
            id = me.getReference('noteId').value;

        const values = {};

        if (!id) {
            const {list} = await client.queryGet('NoteBook', {limit: 1, properties: ['id']});
            values.noteBookId = list[0]?.id
        }

        const win = Neo.create(DemoNoteWindow, {appName: me.appName, windowId: me.windowId, entityId: id || null, values,
            refuseUpload: !!me.getReference('refuseUpload').checked});

        win.on('save', ({data, isNew}) => {
            me.getReference('log').text = `saved ${isNew ? 'new' : ''} note ${data.id}: ${data.name}`
        })
    }
}

export default Neo.setupClass(FormWindowDemo);
