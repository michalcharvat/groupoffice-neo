import GridPanel   from '../../../../../views/neo/src/grid/GridPanel.mjs';
import {escapeHtml, formatUserDateTime, smartDateTime} from '../../../../../views/neo/src/Format.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import FolderStore from '../data/FolderStore.mjs';
import {decodeEntities, fileIcon} from '../util.mjs';

const t = translator('legacy', 'files');

/**
 * @summary The trash (ExtJS GO.files.TrashGrid, folder "trash"): deleted folders and files, newest first, keyed by
 * their trash id; the host loads it.
 *
 *     {module: TrashGrid, reference: 'trashGrid', flex: 1, hidden: true}
 *
 * @class GO.legacy.files.view.TrashGrid
 * @extends GO.grid.GridPanel
 */
class TrashGrid extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.TrashGrid'
         * @protected
         */
        className: 'GO.legacy.files.view.TrashGrid',
        stateId  : 'files-trash-grid',
        columns  : [{
            // fixed widths: the grid is created hidden, a flex column would get none
            dataField: 'name',
            text     : t('Name'),
            width    : 280,
            hideable : false,
            renderer : ({record}) => `<i class="go-icon go-files-icon">${record.entity === 'd' ? 'folder' : fileIcon({extension: String(record.name).split('.').pop()})}</i><span class="go-files-name">${escapeHtml(decodeEntities(record.name))}</span>`
        }, {
            dataField: 'fullPath',
            text     : t('Location'),
            width    : 240,
            renderer : ({value}) => escapeHtml(decodeEntities(value))
        }, {
            dataField: 'deletedByUser',
            text     : t('Deleted by'),
            width    : 160,
            renderer : ({value}) => escapeHtml(value || '')
        }, {
            dataField: 'deletedAt',
            text     : t('Deleted at'),
            width    : 150,
            cellAlign: 'right',
            renderer : ({value}) => value ? `<span title="${escapeHtml(formatUserDateTime(value))}">${escapeHtml(smartDateTime(value))}</span>` : ''
        }]
    }

    /**
     * @summary The grid's defaults: GO.grid.GridPanel reads multiSelect, autoExpandColumn and the store from the
     * instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            cls        : ['go-files-grid'],
            multiSelect: true,
            // created hidden: a column filling the rest would get no width
            autoExpandColumn: false,
            store      : {module: FolderStore, keyProperty: 'id', defaultSort: {property: 'deletedAt', direction: 'DESC'}},
            ...config
        })
    }
}

export default Neo.setupClass(TrashGrid);
