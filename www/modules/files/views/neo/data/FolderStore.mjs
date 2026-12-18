import JsonStore from '../../../../../views/neo/src/data/JsonStore.mjs';

/**
 * @summary Store over a legacy files list controller (ExtJS GO.data.JsonStore of the file browser):
 * `files/folder/list` for a folder (records keyed by type_id "d:<id>" / "f:<id>"), the same
 * route with folder_id "trash" for the trash (keyed by id).
 *
 * A GO.data.JsonStore: the response's folder data (permission_level, path, parent_id, thumbs,
 * disk_usage, disk_quota, …) is kept in `meta`. Header sorting reloads from the server; more
 * records load when the grid is scrolled to the end (loadMore()).
 */
class FolderStore extends JsonStore {
    static config = {
        className  : 'GO.legacy.files.data.FolderStore',
        url        : 'files/folder/list',
        keyProperty: 'type_id',
        pageSize   : 100,
        /**
         * @member {String|Number|null} folderId=null "trash", "shared" or a folder id
         */
        folderId: null,
        /**
         * Search text (files below the folder)
         * @member {String} query=''
         */
        query: '',
        /**
         * Sort when no header was clicked
         * @member {Object} defaultSort={property: 'name', direction: 'ASC'}
         */
        defaultSort: {property: 'name', direction: 'ASC'},
        model: {fields: [
            {name: 'type_id',            type: 'String'},
            {name: 'id',                 type: 'String'},
            {name: 'name',               type: 'String'},
            {name: 'type',               type: 'String'},
            {name: 'extension',          type: 'String'},
            {name: 'size'},
            {name: 'mtime',              type: 'String'},
            {name: 'ctime',              type: 'String'},
            {name: 'username',           type: 'String'},
            {name: 'musername',          type: 'String'},
            {name: 'path',               type: 'String'},
            {name: 'thumb_url',          type: 'String'},
            {name: 'acl_id'},
            {name: 'readonly'},
            {name: 'locked'},
            {name: 'locked_user_id'},
            {name: 'unlock_allowed'},
            {name: 'folder_id'},
            {name: 'parent_id'},
            {name: 'permission_level'},
            {name: 'content_expire_date'},
            // trash
            {name: 'entity',             type: 'String'},
            {name: 'fullPath',           type: 'String'},
            {name: 'deletedAt',          type: 'String'},
            {name: 'deletedByUser',      type: 'String'}
        ]}
    }

    /**
     * @summary Whether a folder is set.
     * @returns {Boolean} whether a folder is set
     */
    canLoad() {
        return this.folderId !== null && this.folderId !== undefined
    }

    /**
     * @summary The list parameters with the folder and the search text.
     */
    getParams(start, limit, extra={}) {
        const params = super.getParams(start, limit, {folder_id: this.folderId ?? '', ...extra});

        this.query && (params.query = this.query);
        return params
    }

    /**
     * @param {String|Number} folderId
     * @param {String} [query='']
     * @returns {Promise<Object[]|null>}
     */
    loadFolder(folderId, query='') {
        this.folderId = folderId;
        this.query    = query;
        return this.load()
    }

    /**
     * @summary Appends the next page; the first page synchronized the folder with the file system already
     * @param {Object} [params]
     * @returns {Promise<Object[]|null>}
     */
    loadMore(params) {
        return super.loadMore({skip_fs_sync: 1, ...params})
    }
}

export default Neo.setupClass(FolderStore);
