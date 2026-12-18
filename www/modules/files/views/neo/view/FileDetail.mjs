import Button       from '../../../../../views/neo/src/button/Button.mjs';
import {cellsHtml} from '../../../../../views/neo/src/detail/cells.mjs';
import Panel        from '../../../../../views/neo/src/detail/Panel.mjs';
import PropertyList from '../../../../../views/neo/src/detail/PropertyList.mjs';
import client       from '../../../../../views/neo/src/jmap/Client.mjs';
import {escapeHtml, fileSize} from '../../../../../views/neo/src/Format.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import {decodeEntities as decode, fileIcon, isFolder} from '../util.mjs';

const t = translator('legacy', 'files');

/**
 * @summary East panel of the file browser on GO.detail.Panel: the selected file (ExtJS GO.files.FilePanel,
 * `files/file/display`) or folder (GO.files.FolderPanel, `files/folder/display`).
 *
 * Below the properties the cards of GO.DisplayPanel, for the legacy entities `File` and `Folder`: custom fields
 * (values from the display response, the entities have no JMAP get), comments, links and history. Virtual folders
 * of the tree (shared, address book roots: no numeric id) get none of them.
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
        return [{module: PropertyList, reference: 'card', header: false}]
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
     * @summary Shows the file or folder, null: empties the card.
     * @param {Object|null} data
     */
    renderRecord(data) {
        let me     = this,
            folder = data && isFolder(data),
            card   = me.getReference('card');

        me.getReference('openButton').hidden     = !data || folder;
        me.getReference('downloadButton').hidden = !data || folder;

        if (!data) {
            card.setHtml('');
            return
        }

        const thumb = !folder && data.thumbnail_url
            ? `<img class="go-files-thumb" src="${escapeHtml(data.thumbnail_url)}" alt="">`
            : `<i class="go-icon go-files-detail-icon">${fileIcon(data)}</i>`;

        const locked = data.locked_user_name || (data.locked_user_id > 0 ? t('Yes') : '');

        const lines = folder ? [
            [t('Location'), decode(data.path)],
            [t('URL'), data.url ? {html: `<a href="${escapeHtml(data.url)}" target="_blank" rel="noopener">${escapeHtml(data.url)}</a>`} : ''],
            [t('Type'), data.type],
            [t('Comment'), data.comment],
            // ExtJS FolderPanel's CreateModifyPanel
            [t('Created at'), data.ctime],
            [t('Created by'), decode(data.username)],
            [t('Modified at'), data.mtime],
            [t('Modified by'), decode(data.musername)]
        ] : [
            [t('Location'), decode(data.path)],
            [t('Type'), data.type],
            [t('Size'), typeof data.size === 'number' || /^\d+$/.test(String(data.size ?? '')) ? fileSize(+data.size) : data.size],
            [t('Created at'), data.ctime],
            [t('Created by'), decode(data.username)],
            [t('Modified at'), data.mtime],
            [t('Modified by'), decode(data.musername)],
            [t('Locked by'), locked],
            [t('Content expires at'), data.content_expire_date],
            [t('Download link'), data.download_link ? {html: `<a href="${escapeHtml(data.download_link)}" target="_blank" rel="noopener">${escapeHtml(data.download_link)}</a>`} : '']
        ];

        // the preview over the name, as before (no small avatar: thumbnails are pictures of the file)
        card.setHtml(`<div class="go-files-detail-head s12">${thumb}<h3>${escapeHtml(data.name)}</h3>` +
            (data.error ? `<p class="go-form-error">${escapeHtml(data.error)}</p>` : '') + '</div>' +
            cellsHtml(lines.filter(([, value]) => value !== null && value !== undefined && value !== '')
                .map(([label, value]) => ['s12 pad', label, value])))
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
