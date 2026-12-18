import CoreTreePanel from '../../../../../views/neo/src/tree/TreePanel.mjs';
import client        from '../../../../../views/neo/src/jmap/Client.mjs';
import {t}           from '../../../../../views/neo/src/Translate.mjs';
import {withMask}    from '../../../../../views/neo/src/util/withMask.mjs';
import {toTreeNode}  from '../util.mjs';

/**
 * @summary The files folder tree (ExtJS GO.files.TreePanel; with `showFiles` GO.files.TreeFilePanel): nodes of the
 * legacy tree controller (files/folder/tree), loaded on demand.
 *
 *     {module: TreePanel, reference: 'tree'}                                  // Main west
 *     {module: TreePanel, showFiles: true, rootFolderId: 12}                  // SelectFilesDialog: checkable files
 *     {module: TreePanel, hideTrash: true}                                    // SelectFolderDialog
 *
 * @class GO.legacy.files.view.TreePanel
 * @extends GO.tree.TreePanel
 */
class TreePanel extends CoreTreePanel {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.TreePanel'
         * @protected
         */
        className  : 'GO.legacy.files.view.TreePanel',
        cls        : ['go-files-tree'],
        defaultIcon: 'folder',
        /**
         * List the files of a folder too, with a check box (ExtJS TreeFilePanel)
         * @member {Boolean} showFiles=false
         */
        showFiles: false,
        /**
         * Folder whose children are the root nodes, null for the user's roots (home, shared, trash)
         * @member {Number|String|null} rootFolderId=null
         */
        rootFolderId: null,
        /**
         * Leave out the trash (a picker: nothing can be saved there)
         * @member {Boolean} hideTrash=false
         */
        hideTrash: false
    }

    /**
     * Folder whose ancestors the next reload expands (reveal())
     * @member {String|null} expandFolderId=null
     */
    expandFolderId = null

    /**
     * @summary Loads the nodes from the legacy tree controller unless the instance passes its own nodeProvider.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);
        this.nodeProvider ??= node => this.loadNodes(node)
    }

    /**
     * Child nodes of `node`, the root nodes for null
     * @param {Object|null} node
     * @returns {Promise<Object[]>}
     */
    async loadNodes(node) {
        let me     = this,
            params = {node: node ? node.id : 'root'};

        me.showFiles && (params.showFiles = 1);

        if (!node) {
            me.rootFolderId !== null && me.rootFolderId !== undefined && (params.root_folder_id = me.rootFolderId);
            me.expandFolderId && (params.expand_folder_id = me.expandFolderId)
        }

        // ExtJS: the loader masks the tree
        const nodes = await withMask(me, t('Loading...'), () => client.legacy('files/folder/tree', params));

        return (Array.isArray(nodes) ? nodes : []).filter(n => !me.hideTrash || n.id !== 'trash').map(toTreeNode)
    }

    /**
     * Reloads the tree with the folder's ancestors expanded (server side expand_folder_id); nothing when the folder is
     * a loaded node already
     * @param {String} folderId
     * @returns {Promise<void>}
     */
    async reveal(folderId) {
        let me = this;

        if (me.getNode(folderId)) {
            return
        }

        me.expandFolderId = folderId;

        try {
            await me.reload()
        } finally {
            me.expandFolderId = null
        }
    }
}

export default Neo.setupClass(TreePanel);
