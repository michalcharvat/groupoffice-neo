import GridPanel    from '../../../../../views/neo/src/grid/GridPanel.mjs';
import {escapeHtml, fileSize} from '../../../../../views/neo/src/Format.mjs';
import {t as coreT, translator} from '../../../../../views/neo/src/Translate.mjs';
import {decodeEntities, isFolder} from '../util.mjs';
import {dateRenderer, nameRenderer} from './FilesGrid.mjs';

const t = translator('legacy', 'files');

/**
 * Columns of the files portlet grids, by dataField: a subclass lists the ones its classic grid had
 * @member {Object} COLUMNS
 */
export const COLUMNS = {
    // icon and name (classic: the file type icon, the lock)
    name   : {dataField: 'name', text: coreT('Name'), renderer: nameRenderer},
    path   : {dataField: 'path', text: t('Path'), renderer: ({record}) => nameRenderer({record: {...record, name: record.path}})},
    type   : {dataField: 'type', text: coreT('Type'), width: 100, hidden: true, renderer: ({value}) => escapeHtml(decodeEntities(value))},
    size   : {dataField: 'size', text: coreT('Size'), width: 100, hidden: true, cellAlign: 'right',
        renderer: ({record, value}) => isFolder(record) || value === '-' ? '' : escapeHtml(fileSize(+value || 0))},
    mtime  : {dataField: 'mtime', text: coreT('Modified at'), width: 170, renderer: dateRenderer},
    expires: {dataField: 'content_expire_date', text: t('Content expires at'), width: 130, renderer: dateRenderer}
};

/** fields of the legacy file lists */
export const FIELDS = ['type_id', 'id', 'name', 'type', 'size', 'mtime', 'extension', 'path', 'acl_id', 'readonly',
    'locked_user_id', 'content_expire_date', 'weekday'].map(name => ({name, ...name === 'id' || name === 'type_id' ? {type: 'String'} : {}}));

/**
 * @summary Base of the files start page portlets (classic GO.files.RecentFilesGrid, PortletExpiredFilesGrid,
 * PortletFolderBrowserGrid, all GO.grid.GridPanel): a grid of a legacy files list sized to its rows, more rows load on
 * scroll (classic paging). A double click opens the file or folder in the file browser (classic `#file/<id>` /
 * `#folder/<id>`). A subclass sets the columns and the store.
 *
 * @class GO.legacy.files.view.FileListPortlet
 * @extends GO.grid.GridPanel
 */
class FileListPortlet extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.FileListPortlet'
         * @protected
         */
        className: 'GO.legacy.files.view.FileListPortlet',
        autoExpandColumn: 'name'
    }

    /**
     * @summary The defaults of the portlet grids: sized to the rows, the empty text in one row.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            cls       : ['go-files-portlet'],
            autoHeight: true,
            emptyRow  : true,
            emptyText : coreT('No items to display'),
            notifyLoadError: true,
            ...config
        })
    }

    /**
     * @summary Opens a row on a double click, loads.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.on('rowDoubleClick', ({record}) => me.openRecord(record));
        me.refresh()
    }

    /**
     * @summary Loads the list again.
     * @returns {Promise<void>}
     */
    refresh() {
        return this.store.load().catch(() => {})
    }

    /**
     * @summary Opens a file or folder in the file browser.
     * @param {Object|null} record
     */
    openRecord(record) {
        record && Neo.Main.setRoute({value: `files/${isFolder(record) ? 'folder' : 'file'}/${record.id}`, windowId: this.windowId})
    }
}

export default Neo.setupClass(FileListPortlet);
