import FileListPortlet from './FileListPortlet.mjs';

/**
 * @summary Start page portlet "Files modified in the past 7 days" (ExtJS GO.files.RecentFilesGrid, files/file/recent):
 * grouped by day, newest first.
 *
 * @class GO.files.view.RecentFilesPortlet
 * @extends GO.files.view.FileListPortlet
 */
class RecentFilesPortlet extends FileListPortlet {
    static config = {
        /**
         * @member {String} className='GO.files.view.RecentFilesPortlet'
         * @protected
         */
        className : 'GO.files.view.RecentFilesPortlet',
        url       : 'files/file/recent',
        // shortcut: the first 50 rows (ExtJS paged by max_rows_list); a "more" row if users miss older ones
        params    : {limit: 50},
        groupField: 'weekday'
    }
}

export default Neo.setupClass(RecentFilesPortlet);
