import JsonStore    from '../../../../../views/neo/src/data/JsonStore.mjs';
import {escapeHtml} from '../../../../../views/neo/src/Format.mjs';
import FileListPortlet, {COLUMNS, FIELDS} from './FileListPortlet.mjs';

/**
 * @summary Start page portlet "Files modified in the past 7 days" (classic GO.files.RecentFilesGrid,
 * files/file/recent): path, name and modification time, grouped by day (the server's "weekday"), newest first.
 *
 * @class GO.legacy.files.view.RecentFilesPortlet
 * @extends GO.legacy.files.view.FileListPortlet
 */
class RecentFilesPortlet extends FileListPortlet {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.RecentFilesPortlet'
         * @protected
         */
        className       : 'GO.legacy.files.view.RecentFilesPortlet',
        autoExpandColumn: 'path'
    }

    /**
     * @summary Columns, the day groups and the store of the recent files.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            stateId      : 'portlet-recent-files',
            columns      : [{...COLUMNS.path, sortable: false}, {...COLUMNS.name, width: 180, sortable: false}, {...COLUMNS.mtime, sortable: false}],
            // classic GroupingView by weekday, the column hidden
            groupBy      : 'weekday',
            groupRenderer: ({value}) => escapeHtml(value),
            store        : {
                module     : JsonStore,
                url        : 'files/file/recent',
                keyProperty: 'id',
                // the server sends them newest first; the sorter only marks the groups
                sorters    : [{property: 'weekday', direction: 'ASC'}],
                model      : {fields: FIELDS}
            },
            ...config
        })
    }
}

export default Neo.setupClass(RecentFilesPortlet);
