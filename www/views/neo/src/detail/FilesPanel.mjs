import Button       from '../button/Button.mjs';
import UploadButton from '../component/UploadButton.mjs';
import {enableDragDrop} from '../component/dragDrop.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import client       from '../jmap/Client.mjs';
import {notifyError} from '../Notify.mjs';
import {LEVEL_DELETE, LEVEL_WRITE} from '../Acl.mjs';
import {confirmDelete} from '../data/destroyEntities.mjs';
import MenuList     from '../menu/List.mjs';
import uploader     from '../jmap/Uploader.mjs';
import {decodeEntities, escapeHtml, formatUserDateTime, smartDateTime} from '../Format.mjs';
import OverwriteDialog from '../view/OverwriteDialog.mjs';
import Card         from './Card.mjs';
import {fmt, t} from '../Translate.mjs';

/**
 * @param {Object} file row of files/folder/list
 * @returns {Boolean} it is a folder: by type_id ("d:5"), a file may have the extension "folder"
 */
const isFolder = file => file.type_id ? String(file.type_id).startsWith('d:') : file.extension === 'folder';

/**
 * @summary "Files" of an entity (legacy files module, go.modules.files.FilesDetailPanel): the
 * files in the entity's folder and an upload button. Goes through the legacy controllers
 * (files/folder/list, checkModelFolder, processUploadQueue) like the classic UI; uploads
 * are JMAP blobs first.
 *
 * Needs the record's `filesFolderId`; a folder is created on the first upload. Files can be
 * dropped from the desktop. With the files module's neo UI a file opens with the user's
 * handler (ModuleRegistry `openFile`), a folder and "Browse files" open the Files module.
 * A name collision asks Yes / Yes to all / No / No to all (OverwriteDialog.storeInFolder()).
 *
 * The ⋮ after each file and a right click open its menu (ExtJS go.modules.files.FileContextMenu): Open,
 * Download (files only), Properties (ModuleRegistry `openFileProperties`) and Delete (delete permission on
 * the listed folder; files/file/delete or files/folder/delete). Without the files module's neo UI: Download only.
 *
 * The host restricts the card with `canUpload` / `canBrowse` (record => Boolean; also on the
 * drop path) and calls updateAccess() when what they read changes without a reload:
 *
 *     getCard(name) {   // in a GO.detail.Panel subclass
 *         return name === 'files' ? {...super.getCard(name), canUpload: r => r.permissionLevel >= 30} : super.getCard(name)
 *     }
 *
 * In a form dialog the host calls setEntity(entityName, id, record) once the entity is saved;
 * until then the upload button is disabled.
 *
 * `fileActions` puts icon buttons after each file, before the ⋮ (the name `menu` is taken by it) (a preview next to the download); a click fires
 * `fileAction` with the action's name and the file's row of files/folder/list:
 *
 *     {module: FilesPanel, fileActions: [{name: 'preview', icon: 'visibility', title: t('Preview'),
 *         hidden: file => file.extension === 'folder'}],
 *      listeners: {fileAction: ({action, file}) => action === 'preview' && showPreview(file)}}
 */
class FilesPanel extends Card {
    static config = {
        className: 'GO.detail.FilesPanel',
        cls      : ['go-files-panel'],
        title    : t('Files'),
        stateId  : 'files-detail',
        capability: 'go:legacy:files',
        /**
         * record => Boolean: the user may upload (button and drop); null: always
         * @member {Function|null} canUpload=null
         */
        canUpload: null,
        /**
         * record => Boolean: "Browse files" is shown; null: always (with the files module)
         * @member {Function|null} canBrowse=null
         */
        canBrowse: null,
        /**
         * Icon buttons after each file [{name, icon, title, hidden: file => Boolean}]; a click fires `fileAction`
         * {action, file}
         * @member {Object[]|null} fileActions=null
         */
        fileActions: null
    }

    /**
     * Rows of the shown files (files/folder/list results)
     * @member {Object[]} files=[]
     */
    files = []

    /**
     * The user's level on the listed folder (files/folder/list permission_level), for the rows' Delete
     * @member {Number} level=0
     */
    level = 0

    /**
     * Uploads running
     * @member {Number} uploads=0
     */
    uploads = 0

    /**
     * The list shows the empty text (drop zone or "No items found")
     * @member {Boolean} empty=false
     */
    empty = false

    /**
     * Folder of the shown entity, null when it has none yet
     * @member {String|Number|null} folderId=null
     */
    folderId = null

    createBody() {
        return [{
            ntype    : 'component',
            reference: 'list',
            cls      : ['go-files'],
            html     : ''
        }, {
            ntype : 'container',
            // controls are left out of print (src/print.mjs)
            cls   : ['go-detail-card-buttons', 'go-print-hide'],
            layout: {ntype: 'hbox', align: 'center'},
            items : [{
                // ExtJS DetailFileBrowserButton (iconCls ""), before Upload as classic
                module   : Button,
                ui       : 'secondary',
                reference: 'browseButton',
                text     : t('Browse files'),
                hidden   : true,
                handler  : () => this.openFolder()
            }, {
                module   : UploadButton,
                reference: 'uploadButton',
                listeners: {files: ({files}) => this.upload(files)}
            }, {
                ntype    : 'component',
                reference: 'error',
                cls      : ['go-form-error'],
                flex     : 1
            }]
        }]
    }

    /**
     * @summary Wires clicks on the list and the desktop drop, and sets the buttons for "no entity yet".
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        // a dialog may show the card before it has an entity: upload disabled
        me.updateAccess();

        me.getReference('list').addDomListeners([
            {click: me.onListClick, delegate: '.go-file', scope: me},
            {click: me.onFileActionClick, delegate: '.go-file-action', scope: me},
            {contextmenu: me.onFileContextMenu, delegate: '.go-file-row', scope: me}
        ]);

        // the right click shows the file menu, not the browser's
        Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-file-row'], windowId: me.windowId});

        // ExtJS FilesDetailPanel: files dropped on the panel are uploaded (upload() checks canUpload)
        enableDragDrop(me, {files: true, onDrop: ({files}) => files?.length && me.upload(files)})
            .catch(e => console.error('FilesPanel drag and drop', e))
    }

    /**
     * The files module's neo UI, when the user has it
     * @returns {Object|null}
     */
    get filesModule() {
        return ModuleRegistry.getAvailable().find(m => m.name === 'files') || null
    }

    /**
     * @summary The host's canUpload for the shown entity; false without one.
     * @returns {Boolean}
     */
    mayUpload() {
        const {current} = this;
        return !!current && (!this.canUpload || !!this.canUpload(current.record))
    }

    /**
     * @summary The host's canBrowse for the shown entity: false without the files module, and without a
     * folder unless the user may write and upload (openFolder() creates one; classic disabled browsing then).
     * @returns {Boolean}
     */
    mayBrowse() {
        const {current} = this,
              record    = current?.record;

        return !!current && !!this.filesModule && (!this.canBrowse || !!this.canBrowse(record))
            && (!!this.folderId || ((record?.permissionLevel ?? LEVEL_WRITE) >= LEVEL_WRITE && this.mayUpload()))
    }

    /**
     * @summary Shows or hides the upload and browse buttons and the drop zone from canUpload /
     * canBrowse; the host calls it when what they read changes (e.g. a status in a dialog).
     */
    updateAccess() {
        let me     = this,
            upload = me.mayUpload(),
            button = me.getReference('uploadButton');

        // without an entity (a new one in a dialog) the button stays, disabled
        button.hidden   = !!me.current && !upload;
        button.disabled = !upload || me.uploads > 0;
        me.getReference('browseButton').hidden = !me.mayBrowse();
        // the detail's toolbar Files button follows (GO.detail.Panel)
        me.fire('accessChange', {mayBrowse: me.mayBrowse()});

        me.empty && me.renderEmpty()
    }

    /**
     * @summary The drop zone when the user may upload, "No items found" otherwise.
     * @protected
     */
    renderEmpty() {
        this.empty = true;

        this.getReference('list').html = this.mayUpload()
            ? `<div class="go-dropzone go-print-hide">${escapeHtml(t('Drop files here'))}</div>`
            : `<div class="go-empty">${escapeHtml(t('No items found'))}</div>`
    }

    /**
     * Opens the entity's folder, or `folderId` below it, in a file browser window rooted at the entity's folder
     * (ModuleRegistry `openFolder`, ExtJS GO.files.openFolder()); in the Files module when no module registers one
     * @param {String|Number} [folderId] default: the entity's folder
     */
    browse(folderId=this.folderId) {
        let me   = this,
            open = ModuleRegistry.getConfigs('openFolder')[0];

        if (!folderId || !me.mayBrowse()) {
            return
        }

        open
            ? Promise.resolve(open({appName: me.appName, windowId: me.windowId, rootId: me.folderId || folderId, folderId}))
                .catch(e => me.isDestroyed || notifyError(me, e))
            : Neo.Main.setRoute({value: `files/folder/${folderId}`, windowId: me.windowId})
    }

    /**
     * @summary Opens the entity's folder in Files like the classic GO.files.DetailFileBrowserButton: asks
     * files/folder/checkModelFolder every time (it creates a missing folder and repairs a moved one) and
     * browses the folder it returns; for a toolbar "Files" button.
     * @returns {Promise<void>}
     */
    async openFolder() {
        let me        = this,
            {current} = me;

        if (!me.mayBrowse()) {
            return
        }

        // ExtJS FilesDetailPanel: GO.request maskEl, "Loading..."
        me.isLoading = t('Loading...');

        try {
            const {files_folder_id} = await client.legacy('files/folder/checkModelFolder', {
                mustExist: 1,
                model    : current.entity,
                id       : current.entityId
            });

            current.record && (current.record.filesFolderId = files_folder_id);

            if (me.current === current) {
                me.folderId = files_folder_id;
                me.updateAccess();
                me.browse()
            }
        } catch (e) {
            // the card may be collapsed or show another entity by now: a notification, for this entity only
            me.isDestroyed || me.current !== current || notifyError(me, e)
        } finally {
            me.isDestroyed || (me.isLoading = false)
        }
    }

    onListClick(data) {
        let me   = this,
            item = data.path.find(node => node.cls?.includes('go-file')),
            id   = item?.data?.fileId,
            open = ModuleRegistry.getConfigs('openFile')[0];

        if (!id) {
            return
        }

        if (item.data.folder === 'true') {
            me.browse(id)
        } else if (open) {
            open({id, name: item.data.name || ''}, me)
        }
    }

    /**
     * @summary The row of files/folder/list a DOM element of the list stands for.
     * @param {Object} node a path node with data-file-id and data-folder
     * @returns {Object|undefined}
     */
    fileOf(node) {
        // by id and kind, not by position: the list may have reloaded since the click (a folder and a file may share an id)
        return node && this.files.find(f => String(f.id) === String(node.data?.fileId)
            && String(isFolder(f)) === String(node.data?.folder))
    }

    /**
     * @summary A button of `fileActions`: fires `fileAction` {action, file}; the ⋮ opens the file menu.
     * @param {Object} data the DOM event
     */
    onFileActionClick(data) {
        const button = data.path.find(node => node.cls?.includes('go-file-action')),
              file   = this.fileOf(button);

        if (file) {
            button.data.action === 'menu' ? this.showFileMenu(file, button.id) : this.fire('fileAction', {action: button.data.action, file})
        }
    }

    /**
     * @summary Right click on a file: its menu.
     * @param {Object} data the DOM event
     */
    onFileContextMenu(data) {
        // the file link or one of its buttons
        const item = data.path.find(node => node.data?.fileId !== undefined),
              file = this.fileOf(item);

        file && this.showFileMenu(file, item.id)
    }

    /**
     * @summary The menu of a file (ExtJS go.modules.files.FileContextMenu): Open, Download, Properties, Delete.
     * @param {Object} file row of files/folder/list
     * @param {String} target DOM id to align the menu to
     */
    showFileMenu(file, target) {
        const me     = this,
              folder = isFolder(file),
              // without the files module's neo UI only Download, as classic without legacy files
              files  = !!me.filesModule,
              props  = files && ModuleRegistry.getConfigs('openFileProperties')[0],
              del    = files && me.level >= LEVEL_DELETE && !(folder && +file.readonly),
              items  = files ? [{text: t('Open'), icon: 'open_in_new', handler: () => me.openFile(file)}] : [];

        folder || items.push({text: t('Download'), icon: 'download', handler: () => me.download(file)});
        props && items.push({text: t('Properties'), icon: 'info', handler: () => me.openProperties(file, props)});
        del && items.push({separator: true}, {text: t('Delete'), icon: 'delete', handler: () => me.deleteFile(file)});

        if (!items.length) {
            return
        }

        MenuList.showAt({appName: me.appName, windowId: me.windowId, target, items})
    }

    /**
     * @summary Opens a file with the user's handler (ModuleRegistry `openFile`), a folder in Files.
     * @param {Object} file row of files/folder/list
     */
    openFile(file) {
        const open = ModuleRegistry.getConfigs('openFile')[0];

        if (isFolder(file)) {
            this.browse(file.id)
        } else {
            open?.({id: file.id, name: decodeEntities(file.name || '')}, this)
        }
    }

    /**
     * @summary Downloads a file (files/file/download in a new window).
     * @param {Object} file row of files/folder/list
     */
    download(file) {
        Neo.Main.windowOpen({url: client.legacyUrl('files/file/download', {id: file.id, inline: 0}), windowName: '_blank', windowId: this.windowId})
    }

    /**
     * @summary The files module's properties dialog of a file or folder; the list reloads on its save.
     * @param {Object} file row of files/folder/list
     * @param {Function} open ModuleRegistry `openFileProperties`
     * @returns {Promise<void>}
     */
    async openProperties(file, open) {
        const me = this;

        try {
            const dialog = await open({id: file.id, folder: isFolder(file)}, me);
            dialog?.on('save', () => me.isDestroyed || me.reload())
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Asks and deletes a file or folder (files/file/delete, files/folder/delete), then reloads.
     * @param {Object} file row of files/folder/list
     * @returns {Promise<void>}
     */
    async deleteFile(file) {
        const me = this;

        if (!await confirmDelete(me, [{name: decodeEntities(file.name || '')}]) || me.isDestroyed) {
            return
        }

        try {
            await client.legacy(isFolder(file) ? 'files/folder/delete' : 'files/file/delete', {id: file.id})
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }

        me.isDestroyed || me.reload()
    }

    /**
     * @summary Lists the entity's folder (files/folder/list); buttons follow the new entity right away.
     * @param {String} entity
     * @param {String} entityId
     * @param {Object|null} record
     * @returns {Promise<Object>}
     */
    async loadData(entity, entityId, record) {
        this.folderId = record?.filesFolderId || null;
        // the previous entity's buttons and empty text must not stay while this loads (or fails)
        this.updateAccess();

        if (!this.folderId) {
            return {results: []}
        }

        return client.legacy('files/folder/list', {folder_id: this.folderId, limit: 50})
    }

    /**
     * @summary Whether the record names another files folder than the one listed (GO.detail.Panel reloads the card then).
     * @param {Object} record
     * @returns {Boolean}
     */
    folderChanged(record) {
        return (record?.filesFolderId || null) !== this.folderId
    }

    /**
     * @summary Renders the files, or the empty text, and the buttons.
     * @param {Object} data files/folder/list response
     */
    showData({results=[], permission_level}) {
        let me = this;

        me.getReference('error').text = '';

        // with the files module a click opens the file with the user's handler (onListClick)
        const handled = !!ModuleRegistry.getConfigs('openFile').length,
              files   = !!me.filesModule;

        me.empty = !results.length;
        me.files = results;
        me.level = +permission_level || 0;

        me.getReference('list').html = results.map((f, i) => {
            const folder = isFolder(f),
                  id     = escapeHtml(me.id),
                  href   = folder || handled ? null : client.legacyUrl('files/file/download', {id: f.id, inline: 1});

            // the ⋮ of the file menu comes last, hidden in print; a folder has no menu without the files module's neo UI
            const actions = [...(me.fileActions || []),
                {name: 'menu', icon: 'more_vert', title: t('More options'), cls: ' go-print-hide', hidden: () => folder && !files}
            ].filter(a => !a.hidden?.(f)).map((a, j) =>
                `<button type="button" id="${id}__action-${i}-${j}" class="go-file-action go-plain-button${a.cls || ''}" data-action="${escapeHtml(a.name)}" data-file-id="${escapeHtml(f.id)}" data-folder="${folder}" title="${escapeHtml(a.title || '')}" aria-label="${escapeHtml(a.title || a.name)}"><i class="go-icon">${escapeHtml(a.icon)}</i></button>`).join('');

            return '<div class="go-file-row">' + `<a id="${id}__file-${i}" class="go-file" data-file-id="${escapeHtml(f.id)}" data-folder="${folder}" data-name="${escapeHtml(f.name)}" ${href ? `href="${escapeHtml(href)}" target="_blank" rel="noopener"` : 'role="button" tabindex="0"'}>
                <i class="go-icon">${folder ? 'folder' : 'description'}</i>
                <span class="go-file-text"><span>${escapeHtml(f.name)}</span>
                <small title="${escapeHtml(formatUserDateTime(f.mtime))}">${escapeHtml(fmt(t('{name} at {date}'), {name: f.musername || '', date: isNaN(Date.parse(f.mtime)) ? (f.mtime || '') : smartDateTime(f.mtime)}))}</small></span>
            </a>` + actions + '</div>'
        }).join('');

        // the empty text follows canUpload
        me.updateAccess()
    }

    /**
     * @summary No entity: empty list, upload disabled.
     */
    clearData() {
        this.folderId = null;
        this.empty    = false;
        this.files    = [];
        this.level    = 0;
        this.getReference('list').html  = '';
        this.getReference('error').text = '';
        this.updateAccess()
    }

    /**
     * @summary Shows an error below the list.
     * @param {Error|String} e
     */
    showError(e) {
        this.getReference('error').text = e.message || String(e)
    }

    /**
     * @summary Uploads files into the entity's folder (created on the first upload), asking on a
     * name collision. Does nothing when the host's canUpload refuses.
     * @param {File[]} files
     */
    async upload(files) {
        let me      = this,
            current = me.current;

        if (!files.length || !me.mayUpload()) {
            return
        }

        me.uploads++;
        me.updateAccess();
        me.getReference('error').text = t('Uploading...');

        // the destination is fixed now: another note may be selected while this uploads
        let folderId = me.folderId;

        try {
            if (!folderId) {
                const {files_folder_id} = await client.legacy('files/folder/checkModelFolder', {
                    mustExist: 1,
                    model    : current.entity,
                    id       : current.entityId
                });

                folderId = files_folder_id;
                current.record && (current.record.filesFolderId = files_folder_id);
                me.current === current && (me.folderId = files_folder_id)
            }

            // failed uploads are reported, the others are stored
            const blobs = await uploader.uploadMany(files, {component: me});

            // a question is only asked (and its answer used) while this entity is shown and may upload
            blobs.length && await OverwriteDialog.storeInFolder(blobs, folderId, me, () => me.current === current && me.mayUpload());

            // with no blobs the uploader reported the failures
            me.current === current && (me.getReference('error').text = '')
        } catch (e) {
            me.isDestroyed || me.current !== current || me.showError(e)
        } finally {
            if (!me.isDestroyed) {
                me.uploads--;
                me.updateAccess();
                // also after a failure: some files may be stored
                me.current === current && me.reload()
            }
        }
    }
}

export default Neo.setupClass(FilesPanel);
