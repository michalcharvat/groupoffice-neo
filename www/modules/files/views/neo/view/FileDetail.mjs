import Button       from '../../../../../views/neo/src/button/Button.mjs';
import Panel        from '../../../../../views/neo/src/detail/Panel.mjs';
import PropertyList from '../../../../../views/neo/src/detail/PropertyList.mjs';
import client       from '../../../../../views/neo/src/jmap/Client.mjs';
import ModuleRegistry from '../../../../../views/neo/src/ModuleRegistry.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import {isFolder} from '../util.mjs';

const t = translator('legacy', 'files');

/**
 * @summary East panel of the file browser on GO.detail.Panel: the selected file (ExtJS GO.files.FilePanel,
 * `files/file/display`) or folder (GO.files.FolderPanel, `files/folder/display`).
 *
 * Below the properties the cards of GO.DisplayPanel, for the legacy entities `File` and `Folder`: custom fields
 * (values from the display response, the entities have no JMAP get), comments, links and history. Virtual folders
 * of the tree (shared, address book roots: no numeric id) get none of them.
 *
 * The card is a field card: the panel fills it with the fields of view/fileFields.mjs (ModuleRegistry `detailFields`
 * File and Folder), placed by the layout; a virtual folder, which is no entity, gets the Folder fields here
 * (renderFields()).
 *
 * The host shows a grid record with setRecord(record); the display response completes it. Edit opens the
 * properties, ⋮ shows the host's item menu (`menuItems`).
 *
 * Events: action {action, record, data} for Open, Download and Edit (action 'properties').
 * @class GO.legacy.files.view.FileDetail
 * @extends GO.detail.Panel
 */
class FileDetail extends Panel {
    static config = {
        className: 'GO.legacy.files.view.FileDetail',
        baseCls  : ['go-files-detail', 'go-detail-panel', 'neo-container'],
        cards    : ['customFields', 'comments', 'links', 'history']
    }

    /**
     * Shown grid record ({type_id, id, extension, …}), null for nothing
     * @member {Object|null} fileRecord=null
     */
    fileRecord = null
    /**
     * Response of file/display or folder/display
     * @member {Object|null} fileData=null
     */
    fileData = null
    /**
     * Items of ⋮ for the grid record, set by the host: (record, target DOM id) => Object[]
     * @member {Function|null} menuItems=null
     */
    menuItems = null

    /**
     * @summary Open and Download left of Edit.
     * @returns {Array}
     */
    createToolbarItems() {
        let me = this;

        return ['->', {
            module   : Button,
            icon     : 'open_in_new',
            reference: 'openButton',
            tooltip  : t('Open'),
            hidden   : true,
            handler  : () => me.fireAction('open')
        }, {
            module   : Button,
            icon     : 'download',
            reference: 'downloadButton',
            tooltip  : t('Download'),
            hidden   : true,
            handler  : () => me.fireAction('download')
        }]
    }

    /**
     * @summary The card of the file or folder.
     * @returns {Object[]}
     */
    createBody() {
        return [{module: PropertyList, reference: 'card', header: false, layoutTitle: t('Properties'), columns: 1,
            fields: ['name', 'path', 'url', 'type', 'size', 'comment', 'ctime', 'username', 'mtime', 'musername', 'locked',
                'content_expire_date', 'download_link']}]
    }

    /**
     * @summary Shows a grid record at once, then completed by the display response.
     * @param {Object|null} record a list record of the grid
     * @returns {Promise<void>}
     */
    async setRecord(record) {
        let me = this;

        me.fileRecord = record;
        me.fileData   = null;

        // a grid record keeps its fields in getters, which a spread does not copy
        const plain = record?.isRecord ? record.toJSON() : record;

        // what the list knows, until the server answers
        super.setRecord(plain ? {...plain, size: isFolder(plain) ? null : plain.size} : null);

        if (!record) {
            return
        }

        const generation = me.loadGeneration;

        try {
            const {data} = await client.legacy(isFolder(record) ? 'files/folder/display' : 'files/file/display', {id: record.id});

            if (!me.isDestroyed && generation === me.loadGeneration) {
                me.fileData = data;
                super.setRecord({...plain, ...data})
            }
        } catch (e) {
            !me.isDestroyed && generation === me.loadGeneration && super.setRecord({...plain, error: e.message})
        }
    }

    /**
     * @summary The legacy entity of the record for the links and the cards.
     * @param {Object} record plain list record
     * @returns {String|null} the legacy entity, null for a virtual folder
     */
    getEntityName(record) {
        return /^\d+$/.test(String(record.id)) ? (isFolder(record) ? 'Folder' : 'File') : null
    }

    /**
     * @summary The custom field values come with the display response; none until it answers.
     * @param {Object} record
     * @returns {Object}
     */
    getCustomFieldValues(record) {
        return record.customFields ? record : {customFields: {}}
    }

    /**
     * @summary Properties of a file or a real folder.
     * @param {Object} record
     * @returns {Boolean}
     */
    canEdit(record) {
        return !!this.getEntityName(record)
    }

    /**
     * @summary The host's item menu for ⋮.
     * @param {Object} record
     * @param {Object[]} items
     * @returns {Object[]} the host's item menu
     */
    loadMoreMenu(record, items) {
        let me = this;

        return me.menuItems && me.fileRecord ? me.menuItems(me.fileRecord, me.getReference('moreButton').id) : items
    }

    /**
     * Shows the record again (after a change)
     */
    refresh() {
        this.fileRecord && this.setRecord(this.fileRecord)
    }

    /**
     * @summary The Open and Download buttons of a file; the card fills itself (renderFields()).
     * @param {Object|null} data
     */
    renderRecord(data) {
        let me   = this,
            file = !!data && !isFolder(data);

        me.getReference('openButton').hidden     = !file;
        me.getReference('downloadButton').hidden = !file
    }

    /**
     * @summary The field cards; a virtual folder is no entity, so GO.detail.Panel leaves them empty: they get the
     * Folder fields here, as the layout places them.
     * @param {Object|null} record
     * @returns {Promise<void>}
     * @protected
     */
    async renderFields(record) {
        let me = this;

        await super.renderFields(record);

        if (!record || me.isDestroyed || me.getEntityName(record) || record !== me.record) {
            return
        }

        // the card and own cards: a field the layout moved shows in its card
        const cards     = me.getReference('scroller').items.filter(item => item.isFieldCard),
              defaults  = Object.fromEntries(cards.map(card => [card.layoutKey, {columns: card.columns, fields: card.fields}])),
              catalogue = await ModuleRegistry.loadDetailFields('Folder'),
              html      = await Promise.all(cards.map(card => me.fieldCardHtml(card.layoutKey, record, catalogue, defaults)));

        me.isDestroyed || record !== me.record || cards.forEach((card, i) => card.isDestroyed || card.setHtml(html[i]))
    }

    fireAction(action) {
        this.fileRecord && this.fire('action', {action, record: this.fileRecord, data: this.fileData})
    }

    /**
     * @summary Edit: the properties dialog.
     */
    onEdit() {
        this.fireAction('properties')
    }
}

export default Neo.setupClass(FileDetail);
