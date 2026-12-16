import {LEVEL_WRITE}  from '../../../../../../../views/neo/src/Acl.mjs';
import {toYmd, userNow} from '../../../../../../../views/neo/src/DateUtil.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import EntitySelectDialog from '../../../../../../../views/neo/src/form/multiselect/Window.mjs';
import {fetchTaskNames} from '../util.mjs';
import TaskGrid      from './TaskGrid.mjs';

const t = translator('community', 'tasks');

/**
 * @summary Start page portlet "Tasks" (classic go.modules.community.tasks.Portlet, a TaskGrid): the incomplete tasks
 * that have started, of the lists chosen with "Settings" (User.taskPortletTaskLists, else the default list), in the
 * task grid with its columns and list headers, sized to its rows. A click opens the task, the check completes it.
 *
 * @class GO.tasks.view.TasksPortlet
 * @extends GO.tasks.view.TaskGrid
 */
class TasksPortlet extends TaskGrid {
    static config = {
        /**
         * @member {String} className='GO.tasks.view.TasksPortlet'
         * @protected
         */
        className: 'GO.tasks.view.TasksPortlet'
    }

    /**
     * @summary The task grid as the portlet: its own column state, one row selected, sized to its rows.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            cls        : ['go-tasks-portlet'],
            stateId    : 'tasks-portlet',
            multiSelect: false,
            autoHeight : true,
            emptyRow   : true,
            emptyText  : t('No items to display'),
            ...config
        })
    }

    /**
     * @summary Wires the click, the check and the names of the rows, then loads.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.on('rowClick', ({data, record}) => record && data?.path?.every(node => !node.cls?.includes('go-check'))
            && Neo.Main.setRoute({value: 'tasks/task/' + record.id, windowId: me.windowId}));
        me.on('cellClick', ({dataField, record}) => dataField === 'complete' && record && me.toggleComplete(record));
        me.store.on({load: me.loadNames, loadMore: me.loadNames, scope: me});
        // classic beforeload: "started by today" with the day of this load, also of a push reload the next morning
        me.store.on('beforeLoad', () => me.store.jmapFilter.start && (me.store.jmapFilter = {...me.store.jmapFilter, start: '<=' + toYmd(userNow())}));
        me.refresh()
    }

    /**
     * @summary The chosen lists, else the default one (classic: go.User.taskPortletTaskLists).
     * @returns {Promise<String[]>}
     */
    async taskLists() {
        const [user] = await client.get('User', [client.user.id], ['id', 'taskPortletTaskLists', 'tasksSettings']),
              lists  = user?.taskPortletTaskLists || [];

        return lists.length ? lists.map(String) : [user?.tasksSettings?.defaultTasklistId].filter(Boolean).map(String)
    }

    /**
     * @summary Loads the incomplete tasks of the lists that have started by today (the user's day).
     * @returns {Promise<void>}
     */
    async refresh() {
        let me = this;

        try {
            const lists = await me.taskLists();

            if (me.isDestroyed) {
                return
            }

            // no list: nothing to show (an empty tasklistId filter would list every task)
            // start: set again by the beforeLoad listener
            me.store.jmapFilter = {role: 'list', tasklistId: lists.length ? lists : ['0'], complete: false, start: '<=' + toYmd(userNow())};
            await me.store.load()
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Names of the lists, users and categories of the rows, then the rows render again.
     */
    async loadNames() {
        let me = this;

        await fetchTaskNames(me.store.items) && !me.isDestroyed && me.refreshRows()
    }

    /**
     * @summary The check column: completed ↔ needs action (classic checkColumn change), with write permission.
     * @param {Object} task
     */
    async toggleComplete(task) {
        if (task.permissionLevel < LEVEL_WRITE) {
            return
        }

        try {
            await client.set('Task', {update: {[task.id]: {progress: task.progress === 'completed' ? 'needs-action' : 'completed'}}})
        } catch (e) {
            this.isDestroyed || notifyError(this, e)
        }
    }

    /**
     * @summary "Visible lists": User.taskPortletTaskLists
     */
    async openSettings() {
        let me = this;

        try {
            const [user] = await client.get('User', [client.user.id], ['id', 'taskPortletTaskLists']);

            const ids = await EntitySelectDialog.ask({
                appName   : me.appName,
                windowId  : me.windowId,
                title     : t('Visible lists'),
                entity    : 'TaskList',
                jmapFilter: {role: 'list'},
                value     : user?.taskPortletTaskLists || []
            });

            if (ids) {
                await client.set('User', {update: {[client.user.id]: {taskPortletTaskLists: ids.map(Number)}}});
                me.refresh()
            }
        } catch (e) {
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(TasksPortlet);
