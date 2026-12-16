import FileListPortlet from './FileListPortlet.mjs';

/**
 * @summary Start page portlet "Expired files" (ExtJS GO.files.PortletExpiredFilesGrid, files/file/expiredList): readable
 * files whose content expiry date has passed, with that date.
 *
 * @class GO.files.view.ExpiredFilesPortlet
 * @extends GO.files.view.FileListPortlet
 */
class ExpiredFilesPortlet extends FileListPortlet {
    static config = {
        /**
         * @member {String} className='GO.files.view.ExpiredFilesPortlet'
         * @protected
         */
        className: 'GO.files.view.ExpiredFilesPortlet',
        url      : 'files/file/expiredList',
        metaField: 'content_expire_date'
    }
}

export default Neo.setupClass(ExpiredFilesPortlet);
