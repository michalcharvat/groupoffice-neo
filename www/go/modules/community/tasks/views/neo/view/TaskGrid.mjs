import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import client     from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import GridPanel  from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import JmapStore  from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import {escapeHtml, formatUserDateTime, smartDateTime} from '../../../../../../../views/neo/src/Format.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import TaskModel  from '../model/Task.mjs';
import {categories, dateState, formatDuration, formatTaskDate, principalHtml, principals, PROGRESS, progressBarHtml,
        progressHtml, taskLists} from '../util.mjs';

const t = translator('community', 'tasks');

// GOUI loads all tasks (limit 0); scroll loading keeps big lists fast
export const PAGE_SIZE = 50;

const dateTimeRenderer = ({value}) => value ? `<span title="${escapeHtml(formatUserDateTime(value))}">${escapeHtml(smartDateTime(value))}</span>` : '';

const nameRenderer = cache => ({value}) => escapeHtml(cache.get(value)?.name ?? '');

/**
 * GOUI TaskGrid groupByRenderer: "List: <name>" in the list's colour
 * @param {String|null} tasklistId
 * @returns {String} HTML
 */
export function listHeaderHtml(tasklistId) {
    if (tasklistId === null || tasklistId === undefined || tasklistId === '') {
        return escapeHtml(t('List: None'))
    }

    // empty until loadNames() has the list
    const list = taskLists.get(tasklistId);

    if (!list) {
        return ''
    }

    const text = escapeHtml(t('List') + ': ' + (list.name ?? ''));

    return /^[0-9a-f]{6}$/i.test(list.color || '') ? `<span style="color:#${list.color}">${text}</span>` : text
}

/**
 * @summary GOUI TaskGrid "icons" column: priority, repeating, files, alerts, time booked
 * @param {Object} task
 * @returns {String} HTML
 */
export function iconsHtml(task) {
    const icons = [];

    if (task.priority > 0 && task.priority < 5) {
        icons.push(['priority_high', 'go-tasks-orange', t('High')])
    } else if (task.priority > 5) {
        icons.push(['low_priority', 'go-tasks-blue', t('Low')])
    }

    task.recurrenceRule && icons.push(['repeat', '', t('Recurrence')]);
    task.filesFolderId && icons.push(['attachment', '', t('Files')]);
    task.alerts?.length && icons.push(['alarm', '', t('Alerts')]);
    task.timeBooked > 0 && icons.push(['timer', '', t('Time booked')]);

    return icons.map(([icon, cls, title]) => `<i class="go-icon ${cls}" title="${escapeHtml(title)}">${icon}</i>`).join('')
}

/**
 * @summary A task as a row of the phone list: the done state, the title, the progress and % complete (an alarm when it
 * is overdue), the due date; the list as third line (GO.grid.GridPanel `phoneList.tile`).
 * @param {Object} task
 * @param {GO.list.PhoneList} list
 * @returns {Object} GO.list.ListTile slots
 */
export function taskTile(task, list) {
    const percent = task.percentComplete > 0 && task.progress !== 'completed' ? Math.round(task.percentComplete) + '%' : '';

    return {
        leading     : task.progress === 'completed' ? 'check_circle' : 'radio_button_unchecked',
        title       : task.title,
        subtitle    : [task.progress ? t(PROGRESS[task.progress] || task.progress) : '', percent].filter(Boolean).join(' · '),
        subtitleIcon: dateState(task) === 'go-tasks-danger' ? 'alarm' : null,
        body        : list.lines === 3 ? taskLists.get(task.tasklistId)?.name ?? '' : null,
        trailing    : formatTaskDate(task.due)
    }
}

/** GOUI TaskGrid columns; right click on the header shows/hides them */
export const COLUMNS = [{
    dataField: 'complete',
    text     : '',
    width    : 48,
    hideable : false,
    sortable : false,
    renderer : ({record}) => `<span class="go-check${record.progress === 'completed' ? ' go-checked' : ''}" role="checkbox" aria-checked="${record.progress === 'completed'}"></span>`,
    // a phone tile has no check: a swipe right completes or reopens (the grid's cellClick, as the check does)
    goSwipe  : {text: t('Completed'), icon: 'check', disabled: task => task.permissionLevel < LEVEL_WRITE}
}, {
    dataField: 'id',
    text     : t('ID'),
    width    : 80,
    cellAlign: 'right',
    hidden   : true
}, {
    dataField: 'title',
    text     : t('Title'),
    width    : 300,
    hideable : false,
    renderer : ({record}) => /^[0-9a-f]{6}$/i.test(record.color || '')
        ? `<span style="color:#${record.color}">${escapeHtml(record.title)}</span>`
        : escapeHtml(record.title)
}, {
    dataField: 'icons',
    text     : '',
    width    : 80,
    hideable : false,
    sortable : false,
    renderer : ({record}) => iconsHtml(record)
}, {
    dataField: 'start',
    text     : t('Start at'),
    width    : 120,
    cellCls  : ({record}) => dateState(record) === 'go-tasks-success' ? ['go-tasks-success'] : [],
    renderer : ({value}) => escapeHtml(formatTaskDate(value))
}, {
    dataField: 'due',
    text     : t('Due at'),
    width    : 120,
    cellCls  : ({record}) => dateState(record) === 'go-tasks-danger' ? ['go-tasks-danger'] : [],
    renderer : ({value}) => escapeHtml(formatTaskDate(value))
}, {
    dataField: 'responsibleUserId',
    stateKey : 'responsible',
    text     : t('Responsible'),
    width    : 180,
    renderer : ({value}) => principalHtml(principals.get(value)) || '-'
}, {
    dataField: 'percentComplete',
    text     : t('% complete'),
    width    : 120,
    renderer : ({value}) => progressBarHtml(value)
}, {
    dataField: 'progress',
    text     : t('Progress'),
    width    : 130,
    renderer : ({value}) => progressHtml(value)
}, {
    dataField: 'tasklistId',
    stateKey : 'tasklist',
    text     : t('List'),
    width    : 160,
    renderer : nameRenderer(taskLists)
}, {
    dataField: 'categories',
    text     : t('Categories'),
    width    : 160,
    sortable : false,
    renderer : ({value}) => (value || []).map(id => categories.get(id))
        .filter(Boolean).map(c => `<span class="go-tasks-category">${escapeHtml(c.name)}</span>`).join('')
}, {
    // ExtJS TaskGrid: 1 high, 9 low, anything else normal
    dataField: 'priority',
    text     : t('Priority'),
    width    : 100,
    hidden   : true,
    renderer : ({value}) => escapeHtml(value === 1 ? t('High') : (value === 9 ? t('Low') : t('Normal')))
}, {
    dataField: 'location',
    text     : t('Location'),
    width    : 140,
    hidden   : true,
    sortable : false,
    renderer : ({value}) => escapeHtml(value || '')
}, {
    dataField: 'estimatedDuration',
    text     : t('Estimated duration'),
    cellAlign: 'right',
    width    : 100,
    hidden   : true,
    renderer : ({value}) => escapeHtml(formatDuration(value))
}, {
    dataField: 'createdAt',
    text     : t('Created at'),
    cellAlign: 'right',
    width    : 164,
    hidden   : true,
    renderer : dateTimeRenderer
}, {
    dataField: 'modifiedAt',
    text     : t('Modified at'),
    cellAlign: 'right',
    width    : 164,
    hidden   : true,
    renderer : dateTimeRenderer
}, {
    dataField: 'createdBy',
    stateKey : 'creator',
    text     : t('Created by'),
    width    : 160,
    hidden   : true,
    renderer : nameRenderer(principals)
}, {
    dataField: 'modifiedBy',
    stateKey : 'modifier',
    text     : t('Modified by'),
    width    : 160,
    hidden   : true,
    renderer : nameRenderer(principals)
}];

/**
 * @summary The JmapStore config of TaskGrid: tasks of role "list", grouped by list, then by start.
 * @returns {Object}
 */
export function taskStore() {
    return {
        module    : JmapStore,
        entity    : 'Task',
        model     : TaskModel,
        pageSize  : PAGE_SIZE,
        scrollLoad: true,
        // a list rename or a new category shows in the rows
        watch     : ['Task', 'TaskList', 'TaskCategory'],
        // GOUI TaskGrid relations: GO sorts these by name; lists of the same name apart by id (one header each)
        serverSortProperties: {tasklistId: ['tasklist', 'tasklistId'], responsibleUserId: 'responsible', createdBy: 'creator', modifiedBy: 'modifier'},
        // GOUI: grouped by list, then by start
        sorters   : [{property: 'tasklistId', direction: 'ASC'}, {property: 'start', direction: 'ASC'}],
        jmapFilter: {role: 'list'}
    }
}

/**
 * @summary The tasks grid (ExtJS go.modules.community.tasks.TaskGrid, GOUI TaskGrid): a header per list in the list's
 * colour, the complete check, title, icons, dates, responsible, progress, list, categories, a column per custom field;
 * more tasks load on scroll. Names (lists, categories, users) come from the util.mjs caches: the host fills them
 * (fetchTaskNames()) and calls `refreshRows()`.
 *
 * The host filters its JmapStore (lists, schedule, search) and loads it.
 *
 *     {module: TaskGrid, reference: 'grid', flex: 1}
 *
 * @class GO.community.tasks.view.TaskGrid
 * @extends GO.grid.GridPanel
 */
class TaskGrid extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.community.tasks.view.TaskGrid'
         * @protected
         */
        className: 'GO.community.tasks.view.TaskGrid'
    }

    /**
     * @summary The grid's defaults: GO.grid.GridPanel reads groupBy, multiSelect and the store from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            columns        : COLUMNS,
            // GO.grid.GridPanel: store load errors notified
            notifyLoadError: true,
            stateId        : 'tasks-taskGrid',
            // GOUI TaskGrid groupBy "tasklist": a header per list in the list's colour
            groupBy        : 'tasklistId',
            groupRenderer  : ({value}) => listHeaderHtml(value),
            // a column per custom field, hidden ones in the column menu
            customFieldsEntity: 'Task',
            multiSelect    : true,
            store          : taskStore(),
            ...config
        })
    }

    /**
     * @summary The check column: completed ↔ needs action (classic checkColumn change), with write permission.
     * @param {Object} task
     */
    async toggleComplete(task) {
        if (task.permissionLevel < LEVEL_WRITE) {
            return
        }

        const me   = this,
              mask = t('Saving...');

        me.isLoading = mask;

        try {
            await client.set('Task', {update: {[task.id]: {progress: task.progress === 'completed' ? 'needs-action' : 'completed'}}})
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        } finally {
            // a grid load mask may have come meanwhile: only take our own away
            me.isDestroyed || me.isLoading !== mask || (me.isLoading = false)
        }
    }
}

export default Neo.setupClass(TaskGrid);
