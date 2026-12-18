import JsonStore    from '../../../../../views/neo/src/data/JsonStore.mjs';
import FileListPortlet, {COLUMNS, FIELDS} from './FileListPortlet.mjs';

/**
 * @summary Start page portlet "Expired files" (classic GO.files.PortletExpiredFilesGrid, files/file/expiredList):
 * readable files whose content expiry date has passed, with that date; type, size and modification time can be shown.
 *
 * @class GO.legacy.files.view.ExpiredFilesPortlet
 * @extends GO.legacy.files.view.FileListPortlet
 */
class ExpiredFilesPortlet extends FileListPortlet {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.ExpiredFilesPortlet'
         * @protected
         */
        className: 'GO.legacy.files.view.ExpiredFilesPortlet'
    }

    /**
     * @summary Columns and store of the expired files.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            stateId: 'portlet-expired-files',
            // the server sorts them itself
            columns: [COLUMNS.name, COLUMNS.type, COLUMNS.size, {...COLUMNS.mtime, hidden: true}, COLUMNS.expires].map(column => ({...column, sortable: false})),
            store  : {
                module     : JsonStore,
                url        : 'files/file/expiredList',
                keyProperty: 'id',
                model      : {fields: FIELDS}
            },
            ...config
        })
    }
}

export default Neo.setupClass(ExpiredFilesPortlet);
