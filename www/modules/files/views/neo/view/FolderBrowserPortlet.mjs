import EmptyState   from '../../../../../views/neo/src/component/EmptyState.mjs';
import TabContainer from '../../../../../views/neo/node_modules/neo.mjs/src/tab/Container.mjs';
import client       from '../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../views/neo/src/Notify.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import FolderStore  from '../data/FolderStore.mjs';
import {decodeEntities, isFolder} from '../util.mjs';
import FileListPortlet, {COLUMNS} from './FileListPortlet.mjs';

const t = translator('legacy', 'files');

/**
 * @summary Start page portlet "Show folder" (classic portlet-folder-browser: a GO.files.FolderbrowserTabPanel with a
 * GO.files.PortletFolderBrowserGrid per subfolder): a tab per subfolder of the chosen folder (settings
 * {folderId, folderPath}, chosen in the header's Settings), each with the subfolder's contents (files/folder/list),
 * loaded when its tab is shown.
 *
 * @class GO.legacy.files.view.FolderBrowserPortlet
 * @extends Neo.tab.Container
 */
class FolderBrowserPortlet extends TabContainer {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.FolderBrowserPortlet'
         * @protected
         */
        className: 'GO.legacy.files.view.FolderBrowserPortlet',
        cls      : ['go-files-folder-portlet'],
        items    : [],
        /**
         * The instance's settings {folderId, folderPath}; the start page sets new ones after Settings
         * @member {Object|null} settings_=null
         * @reactive
         */
        settings_: null
    }

    /**
     * Counts refresh() calls: an older answer never replaces the tabs of a newer one
     * @member {Number} request=0
     */
    request = 0

    /**
     * @summary Reads the tabs again for another folder.
     * @param {Object|null} value
     * @param {Object|null} oldValue
     */
    afterSetSettings(value, oldValue) {
        // the first value comes with the config, onConstructed() loads
        oldValue && this.refresh()
    }

    /**
     * @summary Loads a subfolder when its tab is shown, then the tabs.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.on('activeIndexChange', () => me.loadActive());
        me.refresh()
    }

    /**
     * @summary A tab per subfolder of the chosen folder (the tabs of before replaced), the first one shown.
     * @returns {Promise<void>}
     */
    async refresh() {
        let me       = this,
            request  = ++me.request,
            folderId = me.settings?.folderId,
            tabs     = [];

        try {
            if (folderId) {
                // shortcut: the first page (100) of subfolders, like the classic tab list; more if users miss tabs
                const {results = []} = await client.legacy('files/folder/list', {folder_id: folderId});

                tabs = results.filter(isFolder)
            }
        } catch (e) {
            me.isDestroyed || request !== me.request || notifyError(me, e)
        }

        if (me.isDestroyed || request !== me.request) {
            return
        }

        // a new card at the same index is only shown by a change of activeIndex
        me.activeIndex = null;

        while (me.getCount()) {
            me.removeAt(0, true, true)
        }

        me.add(tabs.length ? tabs.map(folder => ({
            module : FileListPortlet,
            stateId: 'portlet-folder-browser-grid',
            header : {text: decodeEntities(folder.name)},
            columns: [COLUMNS.name, COLUMNS.type, COLUMNS.size, COLUMNS.mtime],
            // loaded by loadActive() when the tab is shown
            store  : {module: FolderStore},
            folderId: folder.id
        })) : [{
            module: EmptyState,
            header: {text: t('Folder')},
            icon  : 'folder',
            text  : folderId ? t('No items to display') : t('Choose a folder in the settings')
        }]);

        // activeIndexChange loads it
        me.activeIndex = 0
    }

    /**
     * @summary Loads the contents of the shown subfolder.
     */
    loadActive() {
        const grid = this.getActiveCard();

        grid?.folderId && grid.store.loadFolder(grid.folderId).catch(() => {})
    }
}

export default Neo.setupClass(FolderBrowserPortlet);
