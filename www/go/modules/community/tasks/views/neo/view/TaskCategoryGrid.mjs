import CheckList     from '../../../../../../../views/neo/src/list/CheckList.mjs';
import JmapStore     from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import TaskListModel from '../model/TaskList.mjs';

/**
 * @summary The categories in the west panel (ExtJS go.modules.community.tasks.CategoriesGrid, GOUI TaskCategoryGrid):
 * a GO.list.CheckList of the TaskCategories by name; the checked ones filter the tasks.
 *
 * The host scopes the store (global, own and the checked lists' categories), loads it and passes the `rowMenu`.
 *
 *     {module: TaskCategoryGrid, reference: 'categoryList', flex: 'none', rowMenu: record => this.getCategoryMenu(record)}
 *
 * @class GO.community.tasks.view.TaskCategoryGrid
 * @extends GO.list.CheckList
 */
class TaskCategoryGrid extends CheckList {
    static config = {
        /**
         * @member {String} className='GO.community.tasks.view.TaskCategoryGrid'
         * @protected
         */
        className   : 'GO.community.tasks.view.TaskCategoryGrid',
        displayField: 'name'
    }

    /**
     * @summary The categories store, unless the host passes its own.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            store: {
                module    : JmapStore,
                entity    : 'TaskCategory',
                model     : TaskListModel,
                jmapSort  : [{property: 'name', isAscending: true}],
                properties: ['id', 'name', 'ownerId', 'tasklistId']
            },
            ...config
        })
    }
}

export default Neo.setupClass(TaskCategoryGrid);
