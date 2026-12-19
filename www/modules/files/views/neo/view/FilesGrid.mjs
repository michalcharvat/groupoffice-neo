import ColumnRenderers from '../../../../../views/neo/src/grid/ColumnRenderers.mjs';
import GridPanel   from '../../../../../views/neo/src/grid/GridPanel.mjs';
import {escapeHtml, fileSize} from '../../../../../views/neo/src/Format.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import FolderStore from '../data/FolderStore.mjs';
import {decodeEntities, fileIcon, isFolder} from '../util.mjs';

const t = translator('legacy', 'files');

// the legacy list sends dates formatted in the user's format
export const dateRenderer = ({value}) => escapeHtml(value || '');

/**
 * @summary A name cell: the file type icon before the name (core ColumnRenderers.iconText)
 * @param {String} icon Material Symbols name
 * @param {String} name HTML encoded name, as the legacy store answers it
 * @returns {String} HTML
 */
export const iconNameHtml = (icon, name) => ColumnRenderers.iconText({value: decodeEntities(name), column: {icon}});

/**
 * @param {Object} record
 * @returns {String} HTML of the name column: icon, name, lock
 */
export const nameRenderer = ({record}) => {
    const locked = record.locked_user_id > 0 ? `<i class="go-icon go-danger" title="${escapeHtml(t('Locked'))}">lock</i>` : '';

    return iconNameHtml(fileIcon(record), record.name) + locked
};

/**
 * @summary A folder or file as a row of the phone list: its icon, the name (a lock when locked), the size of a file,
 * the modified date (GO.grid.GridPanel `phoneList.tile`)
 * @param {Object} record
 * @returns {Object} GO.list.ListTile slots
 */
export const fileTile = record => ({
    leading     : fileIcon(record),
    title       : decodeEntities(record.name),
    subtitle    : isFolder(record) || record.size === '-' ? '' : fileSize(+record.size || 0),
    subtitleIcon: record.locked_user_id > 0 ? 'lock' : null,
    // the legacy list sends dates formatted in the user's format
    trailing    : record.mtime || ''
});

/**
 * @summary The contents of a folder (ExtJS GO.files.FilesGrid): folders and files of the legacy list
 * (files/folder/list), keyed by type_id; the host sets the store's folder and loads it.
 *
 *     {module: FilesGrid, reference: 'grid', flex: 1}
 *
 * @class GO.legacy.files.view.FilesGrid
 * @extends GO.grid.GridPanel
 */
class FilesGrid extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.FilesGrid'
         * @protected
         */
        className: 'GO.legacy.files.view.FilesGrid',
        stateId  : 'files-grid',
        columns  : [{
            dataField: 'name',
            text     : t('Name'),
            flex     : 1,
            hideable : false,
            renderer : nameRenderer
        }, {
            dataField: 'path',
            text     : t('Location'),
            width    : 240,
            hidden   : true,
            renderer : ({value}) => escapeHtml(decodeEntities(value))
        }, {
            dataField: 'type',
            text     : t('Type'),
            width    : 160,
            hidden   : true,
            renderer : ({value}) => escapeHtml(decodeEntities(value))
        }, {
            dataField: 'size',
            text     : t('Size'),
            width    : 100,
            cellAlign: 'right',
            renderer : ({record, value}) => isFolder(record) || value === '-' ? '' : escapeHtml(fileSize(+value || 0))
        }, {
            dataField: 'username',
            text     : t('Created by'),
            width    : 160,
            hidden   : true,
            renderer : ({value}) => escapeHtml(value || '')
        }, {
            dataField: 'musername',
            text     : t('Modified by'),
            width    : 160,
            hidden   : true,
            renderer : ({value}) => escapeHtml(value || '')
        }, {
            dataField: 'ctime',
            text     : t('Created at'),
            width    : 150,
            cellAlign: 'right',
            hidden   : true,
            renderer : dateRenderer
        }, {
            dataField: 'mtime',
            text     : t('Modified at'),
            width    : 150,
            cellAlign: 'right',
            renderer : dateRenderer
        }, {
            dataField: 'id',
            text     : t('ID'),
            width    : 80,
            hidden   : true
        }]
    }

    /**
     * @summary The grid's defaults: GO.grid.GridPanel reads multiSelect and the store from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            cls        : ['go-files-grid'],
            multiSelect: true,
            store      : {module: FolderStore},
            ...config
        })
    }
}

export default Neo.setupClass(FilesGrid);
