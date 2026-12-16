import {escapeHtml} from '../../../../../views/neo/src/Format.mjs';
import client       from '../../../../../views/neo/src/jmap/Client.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import {decodeEntities, isFolder} from '../util.mjs';
import FileListPortlet from './FileListPortlet.mjs';

const t = translator('legacy', 'files');

/**
 * @summary Start page portlet "Show folder" (ExtJS portlet-folder-browser with FolderbrowserTabPanel and
 * PortletFolderBrowserGrid): a tab per subfolder of the chosen folder (settings {folderId, folderPath}, chosen in the
 * header's Settings), below the active tab the subfolder's contents (files/folder/list).
 *
 * @class GO.files.view.FolderBrowserPortlet
 * @extends GO.files.view.FileListPortlet
 */
class FolderBrowserPortlet extends FileListPortlet {
    static config = {
        /**
         * @member {String} className='GO.files.view.FolderBrowserPortlet'
         * @protected
         */
        className: 'GO.files.view.FolderBrowserPortlet',
        cls      : ['go-portlet-list', 'go-files-portlet', 'go-files-folder-portlet'],
        /**
         * The instance's settings {folderId, folderPath}; the start page sets new ones after Settings
         * @member {Object|null} settings_=null
         * @reactive
         */
        settings_: null
    }

    /**
     * Subfolders of the chosen folder: the tabs
     * @member {Object[]} tabs=[]
     */
    tabs = []
    /**
     * Index of the active tab
     * @member {Number} activeTab=0
     */
    activeTab = 0
    /**
     * Folder the tabs were read for
     * @member {String|null} tabsFolderId=null
     */
    tabsFolderId = null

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
     * @summary The subfolders of the chosen folder (once per folder), then the rows of the active one.
     * @returns {Promise<Object[]>}
     */
    async fetchRows() {
        let me       = this,
            request  = me.request,
            folderId = me.settings?.folderId;

        if (!folderId) {
            me.tabs = [];
            return []
        }

        if (String(folderId) !== me.tabsFolderId) {
            // shortcut: one page (max_rows_list) of subfolders and of their contents, like ExtJS' tab list; paging if users miss rows
            const {results = []} = await client.legacy('files/folder/list', {folder_id: folderId});

            // a newer refresh (another folder picked) owns the tabs
            if (me.isDestroyed || request !== me.request) {
                return []
            }

            me.tabs         = results.filter(isFolder);
            me.activeTab    = 0;
            me.tabsFolderId = String(folderId)
        }

        const tab = me.tabs[me.activeTab];

        return tab ? (await client.legacy('files/folder/list', {folder_id: tab.id})).results || [] : []
    }

    /**
     * @summary The tab strip above the rows.
     * @param {Object[]} rows
     * @returns {String}
     */
    renderRows(rows) {
        let me = this;

        if (!me.settings?.folderId) {
            return `<div class="go-empty">${escapeHtml(t('Choose a folder in the settings'))}</div>`
        }

        if (!me.tabs.length) {
            return `<div class="go-empty">${escapeHtml(t('No items to display'))}</div>`
        }

        const tabs = me.tabs.map((tab, i) => `<button type="button" class="go-files-portlet-tab${i === me.activeTab ? ' go-active' : ''}" data-tab="${i}">${escapeHtml(decodeEntities(tab.name))}</button>`).join('');

        return `<div class="go-files-portlet-tabs" role="tablist">${tabs}</div>${super.renderRows(rows)}`
    }

    /**
     * @summary A tab click shows that subfolder; a row click opens the item.
     * @param {Object} data neo DOM event
     */
    onClick(data) {
        let me  = this,
            tab = data.path.find(n => n.cls?.includes('go-files-portlet-tab'))?.data?.tab;

        if (tab === undefined) {
            super.onClick(data)
        } else if (Number(tab) !== me.activeTab) {
            me.activeTab = Number(tab);
            me.refresh()
        }
    }
}

export default Neo.setupClass(FolderBrowserPortlet);
