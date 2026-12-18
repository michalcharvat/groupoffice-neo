import Toolbar      from '../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button       from '../../../../../views/neo/src/button/Button.mjs';
import SplitButton from '../../../../../views/neo/src/button/SplitButton.mjs';
import SearchButton from '../../../../../views/neo/src/toolbar/SearchButton.mjs';
import TableTitle   from '../../../../../views/neo/src/component/TableTitle.mjs';
import {selectRow}  from '../../../../../views/neo/src/grid/selectRow.mjs';
import client       from '../../../../../views/neo/src/jmap/Client.mjs';
import {escapeHtml, fileSize} from '../../../../../views/neo/src/Format.mjs';
import {notifyError} from '../../../../../views/neo/src/Notify.mjs';
import UploadButton from '../../../../../views/neo/src/component/UploadButton.mjs';
import {enableDragDrop} from '../../../../../views/neo/src/component/dragDrop.mjs';
import uploader     from '../../../../../views/neo/src/jmap/Uploader.mjs';
import MenuList     from '../../../../../views/neo/src/menu/List.mjs';
import ConfirmDialog from '../../../../../views/neo/src/view/ConfirmDialog.mjs';
import TextPrompt   from '../../../../../views/neo/src/view/TextPrompt.mjs';
import WaitDialog   from '../../../../../views/neo/src/WaitDialog.mjs';
import {download}   from '../../../../../views/neo/src/download.mjs';
import ModulePanel from '../../../../../views/neo/src/modules/ModulePanel.mjs';
import {fmt, translator} from '../../../../../views/neo/src/Translate.mjs';
import {decodeEntities, fileIcon, isFolder, isValidName, splitFileName} from '../util.mjs';
import FileDetail   from './FileDetail.mjs';
import OverwriteDialog from '../../../../../views/neo/src/view/OverwriteDialog.mjs';
import {downloadUrl, openFile, openUrl, openWith, submitFile} from '../fileHandlers.mjs';
import FilePropertiesDialog   from './FilePropertiesDialog.mjs';
import FolderPropertiesDialog from './FolderPropertiesDialog.mjs';
import {showComposer} from '../../../../../views/neo/src/Mail.mjs';
import ModuleRegistry from '../../../../../views/neo/src/ModuleRegistry.mjs';
import DownloadLinkDialog from './DownloadLinkDialog.mjs';
import SelectFilesDialog  from './SelectFilesDialog.mjs';
import BookmarksGrid from './BookmarksGrid.mjs';
import ThumbsPanel from './ThumbsPanel.mjs';
import FolderStore from '../data/FolderStore.mjs';
import FilesGrid, {fileTile} from './FilesGrid.mjs';
import TrashGrid    from './TrashGrid.mjs';
import TreePanel    from './TreePanel.mjs';

const t = translator('legacy', 'files');

/** Files that "Decompress" extracts (ExtJS ContextMenu, files/folder/decompress) */
const ARCHIVE_EXTENSIONS = ['zip', 'tar', 'tgz', 'gz'];

/** ExtJS GO.permissionLevels */
/**
 * "<count> items" of the table title; a key per form, languages like Czech need another word
 * order
 * @param {Number} count
 * @returns {String}
 */
const itemCount = count => count === 1 ? t('1 item') : fmt(t('{count} items'), {count});

export const LEVEL_READ = 10, LEVEL_CREATE = 20, LEVEL_WRITE = 30, LEVEL_DELETE = 40, LEVEL_MANAGE = 50;

/** files/folder/paste calls one after the other (pasteInto()) */
let pasteQueue = Promise.resolve();

/**
 * Cut or copied items, shared by all file browsers of the App worker (ExtJS
 * GO.files.pasteSelections): {mode: 'cut'|'copy', typeIds: ['d:1', 'f:2']}
 */
const clipboard = {mode: null, typeIds: []};

/**
 * @summary Files main panel (ExtJS GO.files.FileBrowser): folder tree | folder contents | detail.
 *
 * Talks to the legacy files controllers (files/folder/tree, files/folder/list, …); records
 * of the grid are keyed by type_id ("d:<id>" folder, "f:<id>" file).
 *
 * Routes: "#files/folder/<id>", "#files/file/<id>" (the file's folder, file selected).
 *
 * With `rootFolderId` (FileBrowserWindow, ExtJS FileBrowser.setRootID()) the tree starts at that folder, there are
 * no favorites and "up" stops there; without `moduleName` it never changes the page route.
 */
class Main extends ModulePanel {
    static config = {
        className: 'GO.legacy.files.view.Main',
        cls      : ['go-files'],
        stateName: 'files',
        /**
         * Route prefix, set by the shell (GO.view.MainView)
         * @member {String|null} moduleName=null
         */
        moduleName: null,
        /**
         * Folder the browser cannot leave upwards (an entity's folder), null for the user's roots
         * @member {Number|String|null} rootFolderId=null
         */
        rootFolderId: null
    }

    /**
     * Shown folder: a folder id, "shared" or "trash"
     * @member {String|null} folderId=null
     */
    folderId = null
    /**
     * Record to select once the folder has loaded (type_id)
     * @member {String|null} pendingTypeId=null
     */
    pendingTypeId = null
    /**
     * Counts folder changes: a route answered late does not undo a newer navigation
     * @member {Number} navigation=0
     */
    navigation = 0
    /**
     * Counts buildNewMenu() calls: an older template list never replaces a newer one
     * @member {Number} newMenuRequest=0
     */
    newMenuRequest = 0
    /**
     * Counts setRoot() calls: an older one whose tree answers late does not open its folder
     * @member {Number} rootRequest=0
     */
    rootRequest = 0
    /**
     * @summary The west panel of the module: toolbar and folder tree.
     */
    createWest() {
        return {
            ntype : 'container',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [this.westTitleBar(t('Files')), {
                ntype : 'container',
                cls   : ['go-scroll'],
                flex  : 1,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{
                    module      : TreePanel,
                    reference   : 'tree',
                    rootFolderId: this.rootFolderId,
                    flex        : 'none'
                }, ...this.rootFolderId ? [] : [{
                    // heading of the favorites, hidden while there are none
                    module   : Toolbar,
                    flex     : 'none',
                    reference: 'favoritesHeader',
                    hidden   : true,
                    items    : [{
                        ntype: 'component',
                        tag  : 'h4',
                        cls  : ['go-toolbar-heading'],
                        text : t('Favorites')
                    }]
                }, {
                    module   : BookmarksGrid,
                    reference: 'favorites',
                    flex     : 'none'
                }]]
            }, {
                ntype    : 'component',
                reference: 'quota',
                cls      : ['go-files-quota'],
                flex     : 'none',
                hidden   : true,
                html     : ''
            }]
        }
    }

    /**
     * @summary The center: the file grid and the trash grid (created hidden).
     * @returns {Object}
     */
    createCenter() {
        return {
            ntype : 'container',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                ntype : 'container',
                flex  : 'none',
                cls   : ['go-mstb-host'],
                reference: 'toolbarHost',
                items : [{
                    module   : Toolbar,
                    reference: 'centerToolbar',
                    cls      : ['go-bg-mid', 'go-border-bottom'],
                    items    : [this.showWestButton(), {
                        module   : Button,
                        icon     : 'arrow_upward',
                        reference: 'upButton',
                        tooltip  : t('Up'),
                        disabled : true,
                        handler  : 'up.onUp'
                    }, {
                        module   : TableTitle,
                        reference: 'tableTitle',
                        title    : t('Files')
                    }, '->', {
                        module   : SearchButton,
                        reference: 'searchButton',
                        listeners: {search: ({text}) => this.onSearch(text)}
                    }, {
                        module    : UploadButton,
                        reference : 'uploadButton',
                        ui        : 'ghost',
                        buttonText: '',
                        icon      : 'upload_file',
                        tooltip   : t('Upload'),
                        listeners : {files: ({files}) => this.upload(files, this.folderId)}
                    }, {
                        module    : UploadButton,
                        reference : 'uploadFolderButton',
                        directory : true,
                        ui        : 'ghost',
                        buttonText: '',
                        icon      : 'drive_folder_upload',
                        tooltip   : t('Upload folder'),
                        listeners : {files: ({files}) => this.upload(files, this.folderId)}
                    }, {
                        module   : Button,
                        icon     : 'restore_from_trash',
                        reference: 'restoreButton',
                        tooltip  : t('Restore'),
                        hidden   : true,
                        handler  : 'up.onRestore'
                    }, {
                        module   : Button,
                        icon     : 'delete_forever',
                        reference: 'deleteForeverButton',
                        tooltip  : t('Delete permanently'),
                        hidden   : true,
                        handler  : 'up.onDeleteFromTrash'
                    }, {
                        // ExtJS "New" menu: folder, the file templates, "Manage templates" (buildNewMenu())
                        module   : SplitButton,
                        icon     : 'add',
                        reference: 'newFolderButton',
                        tooltip  : t('New'),
                        menu     : [{text: t('Folder'), icon: 'create_new_folder', handler: () => this.onNewFolder()}]
                    }, {
                        // ExtJS thumbsToggle: per folder (files/folderPreference)
                        module      : Button,
                        icon        : 'view_comfy',
                        reference   : 'thumbsButton',
                        tooltip     : t('Thumbnails'),
                        enableToggle: true,
                        handler     : 'up.onThumbsToggle'
                    }, {
                        module   : Button,
                        icon     : 'more_vert',
                        reference: 'moreButton',
                        tooltip  : t('More'),
                        handler  : 'up.onMoreButton'
                    }]
                }]
            }, {
                module   : FilesGrid,
                reference: 'grid',
                store    : this.folderStore ??= Neo.create(FolderStore),
                flex     : 1,
                phoneList: {tile: fileTile}
            }, {
                // ExtJS GO.files.ThumbsPanel over the same store
                module   : ThumbsPanel,
                reference: 'thumbs',
                store    : this.folderStore,
                flex     : 1,
                hidden   : true
            }, {
                // ExtJS GO.files.TrashGrid (folder "trash")
                module   : TrashGrid,
                reference: 'trashGrid',
                flex     : 1,
                hidden   : true
            }]
        }
    }

    createEast() {
        return {
            module   : FileDetail,
            reference: 'detail',
            // panel() replaces the class's own cls with the item's one (+ go-east)
            cls      : ['go-files-detail']
        }
    }

    /**
     * @summary Makes the module the dialog's owner: closing the module closes it.
     * @param {GO.Window} dialog
     * @returns {GO.Window}
     */
    trackDialog(dialog) {
        return dialog.registerOwner(this)
    }

    /**
     * @summary Wires tree, grid, trash, detail, menus, drag and drop, favorites and the "New" menu; lists the home folder.
     */
    onConstructed() {
        super.onConstructed();

        let me     = this,
            tree   = me.getReference('tree'),
            grid   = me.getReference('grid'),
            store  = grid.store,
            detail = me.getReference('detail');

        tree.on('itemClick', ({record}) => record && me.openFolder(record.id, {fromTree: true}));
        tree.on('load', () => {
            me.resolveHomeFolder();
            me.syncTreeSelection()
        });

        // ExtJS FilesGrid: Delete moves the selection to the trash, ctrl + Delete deletes it
        const onDeleteKey = ({records, ctrlKey}) => me.mayDelete(records) && (ctrlKey ? me.deleteRecords(records) : me.moveToTrash(records)),
              thumbs      = me.getReference('thumbs');

        // only the shown view drives the detail: the other one is cleared while switching
        grid.view.selectionModel.on('selectionChange', event => me.thumbsShown || me.onSelectionChange(event));
        grid.on('rowDoubleClick', ({record}) => record && me.onOpenRecord(record));
        grid.on('deleteKey', onDeleteKey);
        thumbs.selectionModel.on('selectionChange', event => me.thumbsShown && me.onSelectionChange(event));
        // a tap on the only selected tile shows it again (phone, after "close"), as rowClick of the grid
        thumbs.addDomListeners({click: data => {
            const record = thumbs.store.get(thumbs.getItemRecordId(data.currentTarget)),
                  selected = thumbs.getSelectedRecords();
            record && selected.length === 1 && selected[0] === record && me.activatePanel('east')
        }, delegate: '.neo-list-item', scope: me});
        thumbs.on('itemDoubleClick', ({record}) => me.onOpenRecord(record));
        thumbs.on('deleteKey', onDeleteKey);
        // a click on the selected row shows it again (phone, after "close")
        grid.on('rowClick', ({record}) => {
            const sm = grid.view.selectionModel;
            record && sm.selectedRows.length === 1 && sm.isSelectedRow(record.type_id) && me.activatePanel('east')
        });
        // the phone list has no double click: a tap on a folder opens it, on a file shows the file again
        grid.on('phoneTap', ({record}) => record && (isFolder(record) ? me.openFolder(record.id) : me.activatePanel('east')));

        store.on('meta', me.onFolderMeta, me);
        store.on('load', me.onFolderLoad, me);
        store.on('loadError', ({error}) => me.showError(error));

        detail.getReference('toolbar').insert(0, me.showCenterButton());
        detail.on('action', event => me.onDetailAction(event));
        // the detail's ⋮ is the item menu of its row
        detail.menuItems = (record, target) => me.itemMenuItems([record], target);

        const trashGrid = me.getReference('trashGrid');
        trashGrid.store.on('load', () => me.onTrashLoad());
        trashGrid.store.on('loadError', ({error}) => me.showError(error));
        trashGrid.view.selectionModel.on('selectionChange', () => me.updateButtons());
        // ExtJS TrashGrid (GO.grid.GridPanel): Delete deletes the selection permanently
        trashGrid.on('deleteKey', ({records}) => me.deleteFromTrash(records));

        me.initContextMenus();
        me.initDragDrop();
        me.rootFolderId || me.initFavorites();
        me.buildNewMenu();

        // the home folder, like ExtJS (folder_id '' lists it)
        // no route: a deep link (route()) waits for it and must not be replaced by the home folder
        // a route waits for the root folder (routeReady)
        me.routeReady = me.initialLoad = me.openFolder(me.rootFolderId ?? '', {setRoute: false})
    }

    /**
     * @summary Roots the browser at another folder (a reused FileBrowserWindow) and opens `folderId` below it.
     * @param {Number|String} rootFolderId
     * @param {Number|String} [folderId=rootFolderId]
     * @returns {Promise<void>}
     */
    async setRoot(rootFolderId, folderId=rootFolderId) {
        let me      = this,
            tree    = me.getReference('tree'),
            request = ++me.rootRequest;

        me.rootFolderId   = tree.rootFolderId = rootFolderId;
        tree.expandFolderId = String(folderId);

        try {
            await tree.reload()
        } finally {
            tree.expandFolderId = null
        }

        // a newer setRoot() owns the browser now
        me.isDestroyed || request !== me.rootRequest || await me.openFolder(folderId, {setRoute: false})
    }

    /**
     * The home folder is listed as folder_id '': its id is the tree's first root (whichever
     * of the list and the tree answers last sets it)
     */
    resolveHomeFolder() {
        let me   = this,
            home = me.getReference('tree').roots[0];

        if (me.folderId === '' && home && /^\d+$/.test(home.id) && me.getReference('grid').store.isLoaded) {
            me.folderId = home.id;
            me.getReference('grid').store.folderId = home.id;
            me.updateButtons();
            me.updateEmptyText()
        }
    }

    /**
     * Selects the shown folder in the tree when it is a node there
     */
    syncTreeSelection() {
        let me   = this,
            tree = me.getReference('tree'),
            record = me.folderId !== null && tree.store.get(String(me.folderId));

        if (record) {
            tree.selectionModel.select(record)
        } else {
            tree.selectionModel.deselectAll?.()
        }
    }

    /**
     * @summary Shows a folder
     * @param {String|Number} folderId folder id, "shared", "trash" or '' (home folder)
     * @param {Object} [opts]
     * @param {Boolean} [opts.fromTree] clicked in the tree
     * @param {String} [opts.select] type_id to select once loaded
     * @param {Boolean} [opts.setRoute=true] put the folder in the URL
     * @returns {Promise<void>}
     */
    async openFolder(folderId, {fromTree=false, select=null, setRoute=true}={}) {
        let me    = this,
            grid  = me.getReference('grid'),
            store = grid.store,
            trash = String(folderId) === 'trash';

        me.navigation++;
        me.pendingTypeId = select;
        me.folderId      = String(folderId);
        // another folder lists its own items: the search bar closes (it covered the trash's Restore button)
        me.getReference('searchButton').clearSearch();
        me.clearSelection();
        me.getReference('detail').setRecord(null);
        // the parent is the shown folder's: up waits for its meta (it went to the previous folder's parent)
        me.getReference('upButton').disabled = true;

        // ExtJS: the trash is a grid of its own (card 2) with Restore / Delete permanently
        me.getReference('trashGrid').hidden = !trash;
        me.updateCenter();
        me.updateButtons();

        try {
            trash
                ? await me.getReference('trashGrid').store.loadFolder('trash')
                : await store.loadFolder(me.folderId)
        } catch (e) {
            return // loadError shows it
        }

        if (me.isDestroyed) {
            return
        }

        // home folder ('') answers with its id
        !fromTree && me.syncTreeSelection();
        me.activatePanel('center');

        setRoute && me.moduleName && /^\d+$/.test(me.folderId) && !select &&
            Neo.Main.setRoute({value: `${me.moduleName}/folder/${me.folderId}`, windowId: me.windowId})
    }

    /**
     * @summary Folder data of a list response: title, up button, quota
     * @param {Object} meta
     */
    onFolderMeta({meta}) {
        if (this.folderId === 'trash') {
            return // a folder answered after the trash was opened
        }

        let me    = this,
            store = me.getReference('grid').store,
            path  = decodeEntities(meta.path || ''),
            name  = me.folderId === 'shared' ? t('Shared') : me.folderId === 'trash' ? t('Trash') : (path.split('/').pop() || t('Files')),
            node  = me.getReference('tree').getNode(me.folderId);

        me.resolveHomeFolder();
        me.setThumbs(String(meta.thumbs) === '1');

        me.getReference('tableTitle').set({
            title   : store.query ? fmt(t('Search results in {folder}'), {folder: node?.text || name}) : (node?.text || name),
            subtitle: store.query ? '' : path
        });

        // ExtJS: no "up" at the top of the tree or above a share
        const topLevel = me.getReference('tree').roots.some(r => r.id === String(me.folderId)) || String(me.folderId) === String(me.rootFolderId);
        me.getReference('upButton').disabled = !meta.parent_id || topLevel || !/^\d+$/.test(String(me.folderId)) || !!store.query;

        me.updateQuota(meta);
        me.updateButtons();
        me.updateEmptyText()
    }

    /**
     * @summary Empty state of the folder grid (ExtJS FilesGrid emptyText): desktop files dropped on the
     * grid upload into the folder, so a folder the user may add to says so; a search result
     * or a folder without that permission ("Shared" too) shows "No items found" like
     * ExtJS FilesDetailPanel. Set before the rows: the meta event precedes load.
     */
    updateEmptyText() {
        let me       = this,
            mayDrop  = /^\d+$/.test(String(me.folderId)) && me.folderLevel() >= LEVEL_CREATE;

        const empty = {
            emptyText: mayDrop ? t('Drop files here') : t('No items found'),
            emptyIcon: mayDrop ? 'upload_file' : 'article'
        };

        me.getReference('grid').set(empty);
        me.getReference('thumbs').set(empty)
    }

    /**
     * @summary Selects the pending or shown item once the folder is listed and shows the item count.
     */
    onFolderLoad() {
        let me    = this,
            grid  = me.getReference('grid'),
            store = grid.store,
            id    = me.pendingTypeId;

        if (me.isDestroyed || me.folderId === 'trash') {
            return
        }

        const total = store.totalCount || 0;
        me.getReference('tableTitle').subtitle = (store.query ? '' : decodeEntities(store.meta.path || '') + ' · ') + itemCount(total);

        me.pendingTypeId = null;

        const shown = me.getReference('detail').fileRecord?.type_id,
              record = (id || shown) && store.get(id || shown);

        if (record) {
            // a next page keeps the selection
            me.getSelected().includes(record) || me.selectItem(record.type_id);
            me.getReference('detail').setRecord(record);
            id && me.activatePanel('east')
        } else if (shown) {
            me.getReference('detail').setRecord(null)
        }
    }

    /**
     * Quota bar below the tree (ExtJS FileBrowser quota ProgressBar), MB
     * @param {Object} meta
     */
    updateQuota({disk_usage: usage, disk_quota: quota}) {
        let me    = this,
            el    = me.getReference('quota');

        if (!quota || usage === undefined) {
            el.hidden = true;
            return
        }

        const ratio = Math.min(1, usage / quota),
              state = ratio > .99 ? 'go-error' : ratio > .75 ? 'go-warning' : '';

        el.hidden = false;
        el.html = `<div class="go-files-quota-text">${escapeHtml(fmt(t('{usage} of {quota} used'), {
            usage: fileSize(usage * 1024 * 1024), quota: fileSize(quota * 1024 * 1024)}))}</div>
            <div class="go-files-quota-bar ${state}"><span style="width:${Math.round(ratio * 100)}%"></span></div>`
    }

    onSelectionChange({records}) {
        if (records.length > 1) {
            return
        }

        let me     = this,
            record = records[0] || null,
            grid   = me.getReference('grid');

        // a folder tapped in the phone list opens (phoneTap) instead of showing its detail
        if (record && grid.isPhone && !me.thumbsShown && isFolder(record)) {
            return
        }

        me.getReference('detail').setRecord(record);
        record && me.activatePanel('east');

        record && me.moduleName && !isFolder(record) &&
            Neo.Main.setRoute({value: `${me.moduleName}/file/${record.id}`, windowId: me.windowId})
    }

    /**
     * Double click: a folder opens, a file opens with its handler
     * @param {Object} record
     */
    onOpenRecord(record) {
        if (isFolder(record)) {
            this.openFolder(record.id)
        } else {
            this.openFile(record)
        }
    }

    /**
     * Opens a file with the user's default handler (inline, image viewer, WOPI, …)
     * @param {Object} record
     */
    openFile(record) {
        openFile({id: record.id, name: decodeEntities(record.name)}, this)
    }

    downloadFile(record) {
        openUrl(this, downloadUrl(record, false))
    }

    /**
     * ExtJS "Open with": all handlers of the file
     * @param {Object} record
     * @param {String} target DOM id
     */
    async openWith(record, target) {
        let me = this;

        try {
            await openWith({id: record.id, name: decodeEntities(record.name)}, me, target)
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * @summary Runs a toolbar action of the detail (open, download, properties).
     */
    onDetailAction({action, record}) {
        let me = this;

        switch (action) {
            case 'open':
                me.openFile(record);
                break
            case 'download':
                me.downloadFile(record);
                break
            case 'properties':
                me.openProperties(record);
                break
        }
    }

    onUp() {
        const parentId = this.getReference('grid').store.meta.parent_id;
        parentId && this.openFolder(parentId)
    }

    onSearch(text) {
        let me    = this,
            store = me.getReference('grid').store;

        // ExtJS: search the files below the shown folder
        store.query = text || '';
        store.load().catch(() => {})
    }

    /**
     * @summary "#files/folder/<id>" opens the folder, "#files/file/<id>" shows the file in its folder (ModuleRegistry
     * `routes`); route() waits for the root folder first (`routeReady`).
     * @param {String} id
     * @param {String} entity 'Folder' or 'File'
     */
    async showRecord(id, entity) {
        let me = this;

        if (entity === 'Folder') {
            if (me.folderId !== id) {
                me.revealFolder(id);
                await me.openFolder(id)
            }
            return
        }

        const typeId = 'f:' + id,
              store  = me.getReference('grid').store;

        if (store.get(typeId)) {
            me.selectItem(typeId);
            me.getReference('detail').setRecord(store.get(typeId));
            me.activatePanel('east');
            return
        }

        try {
            const navigation = me.navigation,
                  {data}     = await client.legacy('files/file/display', {id});

            if (!me.isDestroyed && data?.folder_id && navigation === me.navigation) {
                me.revealFolder(String(data.folder_id));
                await me.openFolder(data.folder_id, {select: typeId});

                // not on the first page of its folder: show it anyway
                if (!me.isDestroyed && !store.get(typeId) && String(me.folderId) === String(data.folder_id)) {
                    me.getReference('detail').setRecord({...data, id, type_id: typeId});
                    me.activatePanel('east')
                }
            }
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * Reloads the tree with the folder's ancestors expanded (server side expand_folder_id)
     * @param {String} folderId
     */
    revealFolder(folderId) {
        this.getReference('tree').reveal(folderId).catch(e => this.showError(e))
    }


    /**
     * Permission level of the shown folder (0 while searching, like ExtJS setWritePermission())
     * @returns {Number}
     */
    folderLevel() {
        const store = this.getReference('grid').store;
        return store.query ? 0 : (+store.meta.permission_level || 0)
    }

    /**
     * @summary Enables the toolbar for the shown folder and selection (ExtJS setWritePermission()).
     */
    updateButtons() {
        let me    = this,
            trash = me.folderId === 'trash',
            level = me.folderLevel(),
            real  = /^\d+$/.test(String(me.folderId));

        me.getReference('uploadButton').hidden       = trash;
        me.getReference('uploadButton').disabled     = !real || level < LEVEL_CREATE;
        me.getReference('uploadFolderButton').hidden   = trash;
        me.getReference('uploadFolderButton').disabled = !real || level < LEVEL_CREATE;
        me.getReference('newFolderButton').hidden    = trash;
        me.getReference('newFolderButton').disabled  = !real || level < LEVEL_CREATE;
        me.getReference('moreButton').hidden         = trash;
        me.getReference('searchButton').hidden       = trash;
        me.getReference('restoreButton').hidden      = !trash;
        me.getReference('deleteForeverButton').hidden = !trash;

        if (trash) {
            const none = !me.getReference('trashGrid').getSelectedRecords().length;
            me.getReference('restoreButton').disabled       = none;
            me.getReference('deleteForeverButton').disabled = none
        }
    }

    onTrashLoad() {
        let me    = this,
            store = me.getReference('trashGrid').store;

        if (me.isDestroyed || me.folderId !== 'trash') {
            return
        }

        me.getReference('tableTitle').set({
            title   : t('Trash'),
            subtitle: itemCount(store.totalCount || 0)
        });
        me.getReference('upButton').disabled = true;
        me.updateButtons()
    }

    /**
     * @summary The selection of the shown view (grid or thumbnails).
     * @returns {Object[]} selected records
     */
    getSelected() {
        return this.getReference(this.thumbsShown ? 'thumbs' : 'grid').getSelectedRecords()
    }

    /**
     * Whether the folder shows thumbnails (ExtJS thumbsToggle)
     * @member {Boolean} thumbsShown=false
     */
    thumbsShown = false

    /**
     * @summary Selects an item of the shown folder in the shown view, without `selectionChange` (as selectRow()).
     * @param {String} typeId "d:<id>" or "f:<id>"
     */
    selectItem(typeId) {
        let me     = this,
            grid   = me.getReference('grid'),
            record = grid.store.get(typeId);

        if (me.thumbsShown) {
            record && me.getReference('thumbs').selectRecords([record])
        } else {
            selectRow(grid, typeId)
        }
    }

    /**
     * @summary Clears the selection of the grid and the thumbnails.
     */
    clearSelection() {
        this.getReference('grid').view.selectionModel.clear?.();
        this.getReference('thumbs').selectionModel.clear(true)
    }

    /**
     * @summary Shows the grid or the thumbnails (none in the trash), keeping the item shown in the detail selected.
     * @param {Boolean} on
     */
    setThumbs(on) {
        let me = this;

        if (me.thumbsShown === on) {
            return
        }

        const records = me.getSelected();

        me.thumbsShown = on;
        me.clearSelection();
        me.updateCenter();

        if (on) {
            me.getReference('thumbs').selectRecords(records)
        } else if (records.length) {
            const sm = me.getReference('grid').view.selectionModel;
            records.length === 1 ? selectRow(me.getReference('grid'), records[0].type_id) : sm.setSelection(records.map(r => r.type_id))
        }
    }

    /**
     * @summary Hides the views the shown folder doesn't use and presses the thumbnails button.
     */
    updateCenter() {
        let me    = this,
            trash = me.folderId === 'trash',
            button = me.getReference('thumbsButton');

        me.getReference('grid').hidden   = trash || me.thumbsShown;
        me.getReference('thumbs').hidden = trash || !me.thumbsShown;
        button.hidden  = trash;
        button.pressed = me.thumbsShown
    }

    /**
     * @summary The thumbnails button: switches the view (with its selection) and stores it for the folder
     * (files/folderPreference/submit).
     * @param {Object} data button event
     */
    async onThumbsToggle({component}) {
        let me    = this,
            on    = !!component.pressed,
            params = {folder_id: me.folderId, thumbs: on ? '1' : '0'};

        me.setThumbs(on);

        if (!/^\d+$/.test(String(me.folderId))) {
            return
        }

        // one after the other: a quick second toggle must be the one stored
        me.thumbsSaved = (me.thumbsSaved || Promise.resolve())
            .then(() => client.legacy('files/folderPreference/submit', params))
            .catch(e => me.showError(e));

        await me.thumbsSaved
    }

    /**
     * @summary Right click on a row or a tree node: the ExtJS GO.files.FilesContextMenu
     */
    initContextMenus() {
        let me   = this,
            grid = me.getReference('grid'),
            tree = me.getReference('tree');

        Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-files-grid'], windowId: me.windowId});
        Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-files-tree'], windowId: me.windowId});
        Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-files-thumbs'], windowId: me.windowId});

        grid.addDomListeners({contextmenu: data => me.onGridContextMenu(data), scope: me});
        tree.addDomListeners({contextmenu: data => me.onTreeContextMenu(data), scope: me});
        me.getReference('thumbs').addDomListeners({contextmenu: data => me.onThumbsContextMenu(data), scope: me});
        // the trash grid has the class go-files-grid too
        me.getReference('trashGrid').addDomListeners({contextmenu: data => me.onTrashContextMenu(data), scope: me})
    }

    /**
     * Right click on a trash row: Restore / Delete permanently of the selection or that row
     * @param {Object} data neo DOM event
     */
    onTrashContextMenu(data) {
        let me     = this,
            grid   = me.getReference('trashGrid'),
            row    = data.path.find(node => node.cls?.includes('neo-grid-row') && node.data?.recordId),
            record = row && grid.store.get(row.data.recordId);

        if (!record) {
            return
        }

        const selected = grid.getSelectedRecords(),
              records  = selected.includes(record) ? selected : [record];

        selected.includes(record) || selectRow(grid, record.id);

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : data.path[0]?.id || row.id,
            items   : [{
                text   : t('Restore'),
                icon   : 'restore_from_trash',
                handler: () => me.restoreRecords(records)
            }, {
                text   : t('Delete permanently'),
                icon   : 'delete_forever',
                handler: () => me.deleteFromTrash(records)
            }]
        })
    }

    /**
     * @summary Right click on a row: the menu of the selection or that row.
     */
    onGridContextMenu(data) {
        let me     = this,
            grid   = me.getReference('grid'),
            row    = data.path.find(node => node.cls?.includes('neo-grid-row') && node.data?.recordId),
            record = row && grid.store.get(row.data.recordId);

        if (!record) {
            return
        }

        me.showRecordMenu(record, data.path[0]?.id || row.id)
    }

    /**
     * @summary Right click on a tile: the menu of the selection or that tile, as on a grid row
     * @param {Object} data neo DOM event
     */
    onThumbsContextMenu(data) {
        let me     = this,
            thumbs = me.getReference('thumbs'),
            item   = data.path.find(node => node.cls?.includes('neo-list-item')),
            record = item && thumbs.store.get(thumbs.getItemRecordId(item.id));

        record && me.showRecordMenu(record, data.path[0]?.id || item.id)
    }

    /**
     * @summary The item menu of the selection when the record is in it, else of the record (then selected).
     * @param {Object} record
     * @param {String} target DOM id the menu aligns to
     */
    showRecordMenu(record, target) {
        let me       = this,
            selected = me.getSelected(),
            records  = selected.includes(record) ? selected : [record];

        if (!selected.includes(record)) {
            me.selectItem(record.type_id);
            me.getReference('detail').setRecord(record)
        }

        me.showItemMenu(records, target)
    }

    onTreeContextMenu(data) {
        let me   = this,
            tree = me.getReference('tree'),
            item = data.path.find(node => node.cls?.includes('neo-list-item')),
            id   = item && tree.getItemRecordId(item.id),
            node = id !== undefined && id !== null && tree.getNode(id);

        if (!node || !/^\d+$/.test(node.id)) {
            return
        }

        const record = {type_id: 'd:' + node.id, id: node.id, name: node.text, extension: 'folder', readonly: node.readonly};

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : data.path[0]?.id || item.id,
            items   : [{
                text   : t('New folder'),
                icon   : 'create_new_folder',
                handler: () => me.newFolder(node.id)
            }, {
                text    : t('Paste'),
                icon    : 'content_paste',
                disabled: !clipboard.typeIds.length,
                handler : () => me.paste(node.id)
            }, ...me.rootFolderId ? [] : [{
                text   : t('Add to favorites'),
                icon   : 'star',
                handler: () => me.getReference('favorites').add(node.id)
            }], {
                text   : t('Properties'),
                icon   : 'info',
                handler: () => me.openProperties(record)
            }, {separator: true}, ...me.editItems([record], {tree: true})]
        })
    }

    /**
     * The level on the rows of the grid: the shown folder's (ExtJS setWritePermission()); a
     * search result: unknown, the server checks
     * @returns {Number}
     */
    rowLevel() {
        return this.getReference('grid').store.query ? LEVEL_MANAGE : this.folderLevel()
    }

    /**
     * May the rows be trashed or deleted (the menu's "Move to Trash" / "Delete permanently")
     * @param {Object[]} records rows of the grid
     * @returns {Boolean}
     */
    mayDelete(records) {
        return records.length > 0 && this.rowLevel() >= LEVEL_DELETE && !records.some(r => isFolder(r) && +r.readonly)
    }

    /**
     * Rename, cut, copy, trash, delete of items
     * @param {Object[]} records
     * @param {Object} [opts]
     * @param {Boolean} [opts.tree] a tree node (no cut / copy)
     * @returns {Object[]} menu items
     */
    editItems(records, {tree=false}={}) {
        let me     = this,
            single = records.length === 1 ? records[0] : null,
            system = records.some(r => isFolder(r) && +r.readonly),
            // rows of the shown folder: its level (ExtJS setWritePermission()); a tree node or a
            // search result: unknown, the server checks
            level  = tree ? LEVEL_MANAGE : me.rowLevel(),
            write  = level >= LEVEL_WRITE,
            del    = level >= LEVEL_DELETE;

        return [{
            text    : t('Rename'),
            icon    : 'drive_file_rename_outline',
            disabled: !single || system || !write,
            handler : () => me.rename(single)
        }, ...(tree ? [] : [{
            text    : t('Cut'),
            icon    : 'content_cut',
            disabled: !del,
            handler : () => me.setClipboard('cut', records)
        }, {
            text   : t('Copy'),
            icon   : 'content_copy',
            handler: () => me.setClipboard('copy', records)
        }]), {separator: true}, {
            text    : t('Move to Trash'),
            icon    : 'delete',
            disabled: system || !del,
            handler : () => me.moveToTrash(records)
        }, {
            text    : t('Delete permanently'),
            icon    : 'delete_forever',
            disabled: system || !del,
            handler : () => me.deleteRecords(records)
        }]
    }

    /**
     * @summary The menu of grid rows (ExtJS GO.files.FilesContextMenu): open, lock, properties, e-mail, edit, archive items.
     * @param {Object[]} records
     * @param {String} target DOM id to align the menu to
     */
    showItemMenu(records, target) {
        let me = this;

        MenuList.showAt({appName: me.appName, windowId: me.windowId, target, items: me.itemMenuItems(records, target)})
    }

    /**
     * @summary Items of the menu of rows (showItemMenu(), the detail's ⋮).
     * @param {Object[]} records rows of the grid
     * @param {String} target DOM id the menu opens at ("Open with" opens its list there)
     * @returns {Object[]}
     */
    itemMenuItems(records, target) {
        let me     = this,
            single = records.length === 1 ? records[0] : null,
            folder = single && isFolder(single),
            items  = [];

        if (single && !folder) {
            const lockedByOther = single.locked_user_id > 0;

            items.push({text: t('Open'), icon: 'open_in_new', handler: () => me.openFile(single)},
                       {text: t('Open with'), icon: 'apps', handler: () => me.openWith(single, target)},
                       {text: t('Download'), icon: 'download', handler: () => me.downloadFile(single)},
                       {separator: true},
                       lockedByOther
                           ? {text: t('Unlock'), icon: 'lock_open', disabled: !single.unlock_allowed, handler: () => me.setLocked(single, false)}
                           : {text: t('Lock'), icon: 'lock', handler: () => me.setLocked(single, true)});
        } else if (folder) {
            items.push({text: t('Open'), icon: 'folder_open', handler: () => me.openFolder(single.id)});
            me.rootFolderId || items.push({text: t('Add to favorites'), icon: 'star', handler: () => me.getReference('favorites').add(single.id)});

            clipboard.typeIds.length && items.push({text: t('Paste'), icon: 'content_paste', handler: () => me.paste(single.id)})
        }

        // items of other modules for one file (ModuleRegistry fileMenuItems, e.g. "Edit with Syncfusion")
        if (single && !folder && me.folderId !== 'trash') {
            const file   = {id: single.id, name: decodeEntities(single.name)},
                  extra  = ModuleRegistry.getConfigs('fileMenuItems').flatMap(fn => fn({file, component: me}) || []);

            extra.length && items.push({separator: true}, ...extra)
        }

        single && items.push({text: t('Properties'), icon: 'info', handler: () => me.openProperties(single)});

        const email = me.emailItems(records);
        email.length && items.push({separator: true}, ...email);

        items.length && items.push({separator: true});
        items.push(...me.editItems(records), ...me.archiveItems(records));

        return items
    }

    /**
     * @summary Compress / Decompress and "Download selected" (as one zip) of the rows (ExtJS ContextMenu): an archive
     * file decompresses, other rows compress into the shown folder; neither in a search (ExtJS "Can't do this when in
     * search mode") or the trash.
     * @param {Object[]} records rows of the grid
     * @returns {Object[]} menu items
     */
    archiveItems(records) {
        let me      = this,
            single  = records.length === 1 ? records[0] : null,
            search  = !!me.getReference('grid').store.query,
            archive = single && !isFolder(single) && ARCHIVE_EXTENSIONS.includes(String(single.extension).toLowerCase());

        if (!records.length || me.folderId === 'trash') {
            return []
        }

        return [{separator: true}, archive ? {
            text    : t('Decompress'),
            icon    : 'unarchive',
            disabled: search || me.folderLevel() < LEVEL_WRITE,
            handler : () => me.decompress(single)
        } : {
            text    : t('Compress'),
            icon    : 'archive',
            disabled: search || me.folderLevel() < LEVEL_WRITE,
            handler : () => me.compress(records)
        }, {
            // the server zips relative to the first row's folder: rows of several folders (a search) would not fit
            text    : t('Download selected'),
            icon    : 'cloud_download',
            disabled: new Set(records.map(r => String(r.path).replace(/\/[^/]*$/, ''))).size > 1,
            handler : () => me.downloadSelected(records)
        }]
    }

    /**
     * @summary Asks for a name (ExtJS CompressDialog: "Enter a name").
     * @param {String} title
     * @returns {Promise<String|null>} the name without ".zip", null when cancelled
     */
    askArchiveName(title) {
        return TextPrompt.ask({
            appName  : this.appName,
            windowId : this.windowId,
            title,
            label    : t('Enter a name'),
            validator: value => isValidName(value) ? null : t('Invalid file or folder name')
        })
    }

    /**
     * @summary Zips the rows into "<name>.zip" in the shown folder (files/folder/compress, write permission on it).
     * @param {Object[]} records list rows; their `path` as listed, like ExtJS
     * @returns {Promise<void>}
     */
    async compress(records) {
        let me       = this,
            folderId = me.folderId,
            name     = await me.askArchiveName(t('Compress'));

        if (!name || me.isDestroyed) {
            return
        }

        await me.runArchiveCall(t('Compress'), () => client.legacy('files/folder/compress', {
            compress_sources     : JSON.stringify(records.map(r => r.path)),
            working_folder_id    : folderId,
            destination_folder_id: folderId,
            archive_name         : name,
            utf8                 : '0'
        }, {timeout: 300000}))
    }

    /**
     * @summary Extracts an archive into the shown folder (files/folder/decompress: zip, tar, tgz, gz).
     * @param {Object} record list row of the archive
     * @returns {Promise<void>}
     */
    async decompress(record) {
        let me = this;

        await me.runArchiveCall(t('Decompress'), () => client.legacy('files/folder/decompress', {
            decompress_sources: JSON.stringify([record.path]),
            working_folder_id : me.folderId
        }, {timeout: 300000}))
    }

    /**
     * @summary Runs a compress / decompress call in a wait dialog (ExtJS masked the browser) and reloads the folder.
     * @param {String} title
     * @param {Function} call returns the request's promise
     * @returns {Promise<void>}
     */
    async runArchiveCall(title, call) {
        let me = this;

        try {
            await WaitDialog.run({appName: me.appName, windowId: me.windowId, title, text: t('Processing...'), icon: 'archive', successText: null}, call)
        } catch (e) {
            // the wait dialog shows the error
            return
        }

        me.isDestroyed || me.refresh()
    }

    /**
     * @summary Zips the rows on the server and downloads the zip (files/folder/compressAndDownload; read permission
     * per row, limit zip_max_file_size).
     * @param {Object[]} records list rows
     * @returns {Promise<void>}
     */
    async downloadSelected(records) {
        let me   = this,
            name = await me.askArchiveName(t('Download selected'));

        if (!name || me.isDestroyed) {
            return
        }

        let result;

        try {
            result = await WaitDialog.run({appName: me.appName, windowId: me.windowId, title: t('Download selected'), text: t('Processing...'), icon: 'cloud_download', successText: null},
                () => client.legacy('files/folder/compressAndDownload', {sources: JSON.stringify(records.map(r => r.path)), archive_name: name, utf8: '0'}, {timeout: 300000}))
        } catch (e) {
            return
        }

        if (!result?.archive) {
            me.showError(new Error(t('No archive was built')));
            return
        }

        download(me.windowId, client.legacyUrl('core/downloadTempFile', {path: result.archive})).catch(e => me.showError(e))
    }

    /**
     * "Email files" and "Email download link" (ExtJS ContextMenu share menu) when the user has
     * the e-mail composer. Trash rows are no files of a folder.
     * @param {Object[]} records
     * @returns {Object[]} menu items
     */
    emailItems(records) {
        let me    = this,
            files = records.filter(r => !isFolder(r));

        if (!records.length || me.folderId === 'trash' || !ModuleRegistry.getConfigs('showComposer').length) {
            return []
        }

        return [{
            text   : t('Email files'),
            icon   : 'attach_email',
            handler: () => me.emailFiles(records)
        }, {
            // links exist for files only (ExtJS hides it for folders)
            text    : t('Email download link'),
            icon    : 'link',
            disabled: files.length !== records.length,
            handler : () => me.emailDownloadLink(files)
        }]
    }

    /**
     * Opens the composer with the files attached (ExtJS FileBrowser.emailFiles(),
     * GO.email.emailFiles()). For a folder the user picks its files first (ExtJS
     * GO.email.openFolderTree()). The composer sends them as attachments "from file storage":
     * email/message/send reads them again and checks read permission.
     * @param {Object[]} records list records
     * @returns {Promise<void>}
     */
    async emailFiles(records) {
        let me    = this,
            open  = ModuleRegistry.getConfigs('showComposer')[0],
            owner = {appName: me.appName, windowId: me.windowId},
            files = [];

        if (!open) {
            return
        }

        for (const record of records) {
            if (isFolder(record)) {
                const picked = await SelectFilesDialog.ask({...owner, folderId: record.id});

                if (picked === null || me.isDestroyed) {
                    return
                }

                // raw tree paths: email/message/send decodes tmp_file (html_entity_decode)
                files.push(...picked.map(f => ({...f, path: escapeHtml(f.path)})))
            } else {
                // list paths come HTML encoded and are sent as they are, like ExtJS; a search
                // result's name has the path below the searched folder
                files.push({name: decodeEntities(record.path || record.name || '').split('/').pop(), path: record.path || '', size: record.size})
            }
        }

        if (!files.length) {
            return
        }

        try {
            await open({
                ...owner,
                afterLoad: composer => {
                    const field = composer.getReference('attachmentsField');

                    field.value = [...field.value || [], ...files.map(f => ({
                        name             : f.name,
                        tmp_file         : f.path,
                        size             : f.size,
                        from_file_storage: true,
                        attachment       : true
                    }))]
                }
            })
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * Asks when the links expire and opens the composer with them (ExtJS ExpireDateDialog with
     * emailDownloadLink: files/file/emailDownloadLink, which needs read permission per file)
     * @param {Object[]} files list records of files
     * @returns {Promise<void>}
     */
    async emailDownloadLink(files) {
        let me    = this,
            owner = {appName: me.appName, windowId: me.windowId};

        if (!files.length) {
            return
        }

        const link = await DownloadLinkDialog.ask(owner);

        if (!link || me.isDestroyed) {
            return
        }

        await showComposer({
            ...owner,
            loadUrl   : 'files/file/emailDownloadLink',
            loadParams: {ids: JSON.stringify(files.map(f => Number(f.id))), ...link}
        })
    }

    /**
     * The toolbar's ⋮: cut / copy / paste / trash of the selection, refresh
     * @param {Object} data button event
     */
    onMoreButton(data) {
        let me       = this,
            records  = me.getSelected(),
            level    = me.folderLevel(),
            none     = !records.length;

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : data.component.id,
            items   : [{
                text    : t('Cut'),
                icon    : 'content_cut',
                disabled: none || level < LEVEL_DELETE,
                handler : () => me.setClipboard('cut', records)
            }, {
                text    : t('Copy'),
                icon    : 'content_copy',
                disabled: none,
                handler : () => me.setClipboard('copy', records)
            }, {
                text    : t('Paste'),
                icon    : 'content_paste',
                disabled: !clipboard.typeIds.length || level < LEVEL_WRITE,
                handler : () => me.paste(me.folderId)
            }, {separator: true}, {
                text    : t('Move to Trash'),
                icon    : 'delete',
                disabled: none || level < LEVEL_DELETE,
                handler : () => me.moveToTrash(records)
            }, {separator: true}, {
                // ExtJS refresh(true): sync the folder with the file system
                text   : t('Refresh'),
                icon   : 'refresh',
                handler: () => me.refresh(true)
            }]
        })
    }

    /**
     * @summary Drag and drop (ExtJS ddGroup "FilesDD"): rows onto folder rows or tree nodes move them,
     * ctrl / alt copies; desktop files onto the grid or a folder upload there
     */
    initDragDrop() {
        let me   = this,
            grid = me.getReference('grid'),
            tree = me.getReference('tree');

        // folder rows are drop targets
        const getRowClass = grid.body.getRowClass.bind(grid.body);
        grid.body.getRowClass = (record, rowIndex) => {
            const cls = getRowClass(record, rowIndex);
            return isFolder(record) ? [...cls, 'go-drop-folder'] : cls
        };

        enableDragDrop(grid, {
            drag  : '.neo-grid-row',
            drop  : '.go-drop-folder',
            group : 'files',
            files : true,
            onDrop: event => me.onDrop(event, () => {
                const record = event.targetRecordId && grid.store.get(event.targetRecordId);
                return record && isFolder(record) ? String(record.id) : me.folderId
            })
        }).catch(e => console.error('Files drag and drop', e));

        // ExtJS ThumbsDragZone / ThumbsDropZone: tiles onto folder tiles
        const thumbs = me.getReference('thumbs');

        enableDragDrop(thumbs, {
            drag  : '.neo-list-item',
            drop  : '.go-drop-folder',
            group : 'files',
            files : true,
            onDrop: event => me.onDrop(event, () => {
                const record = event.targetId && thumbs.store.get(thumbs.getItemRecordId(event.targetId));
                return record && isFolder(record) ? String(record.id) : me.folderId
            })
        }).catch(e => console.error('Files drag and drop', e));

        enableDragDrop(tree, {
            drag  : '.neo-list-item',
            drop  : '.neo-list-item',
            group : 'files',
            files : true,
            onDrop: event => me.onDrop(event, () => {
                const id = tree.getItemRecordId(event.targetId);
                return id === undefined || id === null ? null : String(id)
            })
        }).catch(e => console.error('Files drag and drop', e))
    }

    /**
     * @param {Object} event goDrop of WS/DragDrop
     * @param {Function} destination () => folder id, "trash" or null
     */
    async onDrop(event, destination) {
        let me     = this,
            destId = destination();

        if (!destId || destId === 'shared') {
            return
        }

        if (event.files?.length) {
            destId === 'trash' || me.upload(event.files, destId);
            return
        }

        const typeIds = me.draggedTypeIds(event.source);

        if (!typeIds.length || typeIds.includes('d:' + destId)) {
            return
        }

        if (destId === 'trash') {
            me.moveToTrash(typeIds.map(typeId => ({type_id: typeId, name: ''})));
            return
        }

        // go.User.confirmOnMove
        if (!event.copy && client.user?.confirmOnMove) {
            const ok = await ConfirmDialog.ask({appName: me.appName, windowId: me.windowId,
                message: fmt(t('Are you sure you want to move {count} items?'), {count: typeIds.length})});

            if (!ok) {
                return
            }
        }

        me.pasteInto(destId, typeIds, event.copy ? 'copy' : 'cut')
    }

    /**
     * @summary The dragged items: the selection when a selected row or tile was dragged.
     * @param {Object} source {rootId, itemId, recordId} of WS/DragDrop
     * @returns {String[]} type ids
     */
    draggedTypeIds(source) {
        let me   = this,
            grid = me.getReference('grid'),
            tree = me.getReference('tree');

        if (!source) {
            return []
        }

        if (source.rootId === tree.id) {
            const id = tree.getItemRecordId(source.itemId);
            return /^\d+$/.test(String(id)) && tree.getNode(id)?.draggable ? ['d:' + id] : []
        }

        const thumbs   = me.getReference('thumbs'),
              record   = source.rootId === thumbs.id
                  ? thumbs.store.get(thumbs.getItemRecordId(source.itemId))
                  : source.recordId && grid.store.get(source.recordId),
              selected = me.getSelected();

        if (!record) {
            return []
        }

        return (selected.includes(record) ? selected : [record]).map(r => r.type_id)
    }

    /**
     * Reloads the folder (and the tree: folders may have been added, renamed or moved)
     * @param {Boolean} [sync=false] sync the folder with the file system first
     */
    async refresh(sync=false) {
        let me   = this,
            grid = me.folderId === 'trash' ? me.getReference('trashGrid') : me.getReference('grid');

        try {
            await Promise.all([
                grid.store.load({keepCount: true, params: sync ? {} : {skip_fs_sync: 1}}),
                me.getReference('tree').reload()
            ])
        } catch (e) {
            // loadError shows a store error
            e && !grid.store.isLoading && me.showError(e)
        }
    }


    /**
     * File or folder properties
     * @param {Object} record
     */
    async openProperties(record) {
        let me = this;

        try {
            const dialog = await (isFolder(record)
                ? FolderPropertiesDialog.open({appName: me.appName, windowId: me.windowId, folderId: record.id})
                : FilePropertiesDialog.open({appName: me.appName, windowId: me.windowId, fileId: record.id}));

            if (me.isDestroyed) {
                dialog.close();
                return
            }

            me.trackDialog(dialog);
            dialog.on('save', () => {
                if (!me.isDestroyed) {
                    me.refresh();
                    me.getReference('detail').refresh()
                }
            })
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * Lock / unlock a file (files/file/submit locked_user_id, ExtJS ContextMenu)
     * @param {Object} record
     * @param {Boolean} locked
     */
    async setLocked(record, locked) {
        let me = this;

        try {
            await submitFile({id: record.id, locked_user_id: locked ? client.user.id : 0});
            await me.refresh();
            me.getReference('detail').refresh()
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * Favorites below the tree (files/bookmark/store): a click opens the folder, a right
     * click removes it
     */
    initFavorites() {
        let me   = this,
            list = me.getReference('favorites');

        list.on('itemClick', ({record}) => record && me.openFolder(record.folder_id));
        list.on('loaded', ({count}) => {me.getReference('favoritesHeader').hidden = !count})
    }

    /**
     * Header "+" menu
     */
    async onQuickAdd() {
        await this.initialLoad;
        this.isDestroyed || this.onNewFolder()
    }

    /**
     * @summary The toolbar's "New" menu (ExtJS FileBrowser.buildNewMenu()): Folder, a file from each readable
     * template (files/template/store), "Manage templates" for module managers.
     * @returns {Promise<void>}
     */
    async buildNewMenu() {
        let me      = this,
            request = ++me.newMenuRequest,
            items   = [{text: t('Folder'), icon: 'create_new_folder', handler: () => me.onNewFolder()}],
            templates = [];

        try {
            templates = (await client.legacy('files/template/store', {limit: 0})).results || []
        } catch (e) {
            // the menu keeps "Folder"
            console.error('files/template/store', e)
        }

        // a newer build (after a template change) wins
        if (me.isDestroyed || request !== me.newMenuRequest) {
            return
        }

        templates.length && items.push({separator: true}, ...templates.map(template => ({
            text   : decodeEntities(template.name),
            icon   : fileIcon(template),
            handler: () => me.newFileFromTemplate(template)
        })));

        ModuleRegistry.isAvailable('legacy', 'files', 'mayManage') && items.push({separator: true}, {
            text   : t('Manage templates'),
            icon   : 'filter_none',
            handler: () => me.openTemplates()
        });

        me.getReference('newFolderButton').menu = items
    }

    /**
     * @summary Opens "Manage templates"; a change rebuilds the "New" menu.
     */
    openTemplates() {
        let me = this;

        import('./TemplatesWindow.mjs').then(({default: TemplatesWindow}) => {
            if (!me.isDestroyed) {
                me.trackDialog(Neo.create(TemplatesWindow, {appName: me.appName, windowId: me.windowId}))
                    .on('change', () => me.isDestroyed || me.buildNewMenu())
            }
        }).catch(e => me.showError(e))
    }

    /**
     * @summary Asks for a name and creates a file from a template in the shown folder (files/template/createFile),
     * then opens it like ExtJS.
     * @param {Object} template store row {id, name, extension}
     * @returns {Promise<void>}
     */
    async newFileFromTemplate(template) {
        let me       = this,
            folderId = me.folderId;

        if (!/^\d+$/.test(String(folderId))) {
            return
        }

        const filename = await TextPrompt.ask({
            appName  : me.appName,
            windowId : me.windowId,
            title    : t('Enter a name'),
            label    : t('Please enter a name'),
            validator: value => isValidName(value) ? null : t('Invalid file or folder name')
        });

        if (!filename || me.isDestroyed) {
            return
        }

        try {
            const {id} = await client.legacy('files/template/createFile', {template_id: template.id, folder_id: folderId, filename});

            if (me.isDestroyed) {
                return
            }

            await me.refresh();

            if (id && !me.isDestroyed) {
                String(folderId) === String(me.folderId) && me.selectItem('f:' + id);
                openFile({id, name: filename + (template.extension ? '.' + template.extension : '')}, me)
            }
        } catch (e) {
            me.showError(e)
        }
    }

    onNewFolder() {
        /^\d+$/.test(String(this.folderId)) && this.newFolder(this.folderId)
    }

    /**
     * @summary ExtJS NewFolderDialog
     * @param {String} parentId
     */
    async newFolder(parentId) {
        let me   = this;

        const name = await TextPrompt.ask({
            appName  : me.appName,
            windowId : me.windowId,
            title    : t('New folder'),
            label    : t('Name'),
            value    : t('New folder'),
            validator: value => isValidName(value) ? null : t('Invalid file or folder name')
        });

        if (!name || me.isDestroyed) {
            return
        }

        try {
            const response = await client.legacy('files/folder/submit', {parent_id: parentId, name});

            await me.refresh();

            // the new folder is selected when it is in the shown folder
            response.id && String(parentId) === String(me.folderId) && me.selectItem('d:' + response.id)
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * @param {Object} record list record or tree folder
     */
    async rename(record) {
        let me     = this,
            folder = isFolder(record),
            old    = decodeEntities(record.name);

        const name = await TextPrompt.ask({
            appName  : me.appName,
            windowId : me.windowId,
            title    : t('Rename'),
            label    : t('Name'),
            value    : old,
            select   : folder ? 'all' : 'name',
            validator: value => isValidName(value) ? null : t('Invalid file or folder name')
        });

        if (!name || name === old || me.isDestroyed) {
            return
        }

        try {
            if (folder) {
                await client.legacy('files/folder/submit', {id: record.id, name})
            } else {
                // file/submit joins name and extension
                await submitFile({id: record.id, ...splitFileName(name)})
            }

            await me.refresh();
            me.getReference('detail').refresh()
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * @param {String} mode 'cut' or 'copy'
     * @param {Object[]} records
     */
    setClipboard(mode, records) {
        clipboard.mode    = mode;
        clipboard.typeIds = records.map(r => r.type_id)
    }

    /**
     * Pastes the clipboard into a folder
     * @param {String} destId
     */
    async paste(destId) {
        if (!clipboard.typeIds.length) {
            return
        }

        const {mode, typeIds} = clipboard;

        // cut items move once
        mode === 'cut' && (clipboard.typeIds = []);

        await this.pasteInto(destId, typeIds, mode)
    }

    /**
     * files/folder/paste with the overwrite question (the server keeps the queue in the session)
     * @param {String} destId
     * @param {String[]} typeIds
     * @param {String} mode 'cut' or 'copy'
     */
    pasteInto(destId, typeIds, mode) {
        // one paste at a time in all windows: the server's overwrite queue is per session
        const run = pasteQueue.then(() => this.runPaste(destId, typeIds, mode));
        pasteQueue = run.catch(() => {});
        return run
    }

    async runPaste(destId, typeIds, mode) {
        let me        = this,
            overwrite = 'ask';

        if (me.isDestroyed) {
            return
        }

        try {
            for (;;) {
                // ExtJS masks "Saving..." while the server pastes, not while the overwrite question is open
                me.isLoading = t('Saving...');

                const response = await client.legacy('files/folder/paste', {
                    ids                  : JSON.stringify(typeIds),
                    destination_folder_id: destId,
                    paste_mode           : mode,
                    id                   : me.folderId,
                    overwrite
                });

                me.isDestroyed || (me.isLoading = false);

                if (!response.fileExists) {
                    break
                }

                overwrite = await OverwriteDialog.ask({appName: me.appName, windowId: me.windowId, file: decodeEntities(response.fileExists)});

                if (!overwrite || me.isDestroyed) {
                    break
                }
            }
        } catch (e) {
            me.showError(e)
        } finally {
            me.isDestroyed || (me.isLoading = false)
        }

        me.isDestroyed || me.refresh()
    }

    /**
     * Moves items to the trash (ExtJS: list reload with trash_keys)
     * @param {Object[]} records
     */
    async moveToTrash(records) {
        await this.deleteWith('trash_keys', records, t('Are you sure you want to move the selected items to the trash?'))
    }

    /**
     * Deletes items permanently (ExtJS ctrl + Delete: delete_keys)
     * @param {Object[]} records
     */
    async deleteRecords(records) {
        await this.deleteWith('delete_keys', records, t('Are you sure you want to permanently delete the selected items?'))
    }

    /**
     * @summary Trashes or deletes the items after a confirmation (list reload with the keys).
     * @param {String} key 'trash_keys' or 'delete_keys'
     * @param {Object[]} records
     * @param {String} question
     */
    async deleteWith(key, records, question) {
        let me    = this,
            store = me.getReference('grid').store;

        if (!records.length) {
            return
        }

        const confirmed = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : records.length === 1 && records[0].name
                ? fmt(t("Are you sure you want to delete '{item}'?"), {item: decodeEntities(records[0].name)})
                : question
        });

        if (!confirmed || me.isDestroyed) {
            return
        }

        try {
            await store.load({keepCount: true, params: {[key]: JSON.stringify(records.map(r => r.type_id)), skip_fs_sync: 1}});

            store.meta.deleteSuccess === false && me.showError(new Error(store.meta.deleteFeedback || t('Delete failed')));

            me.clearSelection();
            me.getReference('detail').setRecord(null);
            // deleted folders leave the tree
            records.some(isFolder) && me.getReference('tree').reload().catch(e => me.showError(e))
        } catch (e) {
            // loadError shows it
        }
    }

    onRestore() {
        return this.restoreRecords(this.getReference('trashGrid').getSelectedRecords())
    }

    onDeleteFromTrash() {
        return this.deleteFromTrash(this.getReference('trashGrid').getSelectedRecords())
    }

    /**
     * Puts trash items back in their folders
     * @param {Object[]} records rows of the trash grid
     */
    async restoreRecords(records) {
        let me   = this,
            grid = me.getReference('trashGrid');

        if (!records.length) {
            return
        }

        try {
            await client.legacy('files/folder/restore', {ids: records.map(r => r.id).join(',')});
            grid.view.selectionModel.clear?.();
            await me.refresh()
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * Deletes trash items permanently, after a confirmation
     * @param {Object[]} records rows of the trash grid
     */
    async deleteFromTrash(records) {
        let me   = this,
            grid = me.getReference('trashGrid');

        if (!records.length) {
            return
        }

        const confirmed = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : t('Are you sure you want to permanently delete the selected items?')
        });

        if (!confirmed || me.isDestroyed) {
            return
        }

        try {
            await client.legacy('files/folder/deleteFromTrash', {ids: records.map(r => r.id).join(',')});
            grid.view.selectionModel.clear?.();
            await grid.store.load({keepCount: true})
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * @summary Uploads files into a folder: JMAP blobs (progress in the UploadPanel), then
     * files/folder/processUploadQueue one blob at a time, so an overwrite answer applies to
     * that file only ("Yes to all" / "No to all" to the rest). Files of a folder upload are
     * stored in their subfolders, which the server creates.
     * @param {File[]} files
     * @param {String} destId
     */
    async upload(files, destId) {
        let me = this;

        if (!files?.length || !/^\d+$/.test(String(destId))) {
            return
        }

        const blobs = await uploader.uploadMany(files, {component: me});

        if (!blobs.length || me.isDestroyed) {
            return
        }

        try {
            await OverwriteDialog.storeInFolder(blobs, destId, me)
        } catch (e) {
            me.showError(e)
        } finally {
            me.isDestroyed || me.refresh()
        }
    }

    showError(error) {
        notifyError(this, error)
    }
}

export default Neo.setupClass(Main);
