import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import client       from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {escapeHtml} from '../../../../../../../views/neo/src/Format.mjs';
import LinkGridCard from '../../../../../../../views/neo/src/links/LinkGridCard.mjs';
import {confirmUnlink, openEntity} from '../../../../../../../views/neo/src/links/links.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import {fetchTaskNames} from '../util.mjs';
import TaskGrid, {COLUMNS, taskStore} from './TaskGrid.mjs';

const t = translator('community', 'tasks');

// classic TaskGrid defaults (6.8/26 TaskLinkDetail extends it); the list is the group header (hideGroupedColumn)
const HIDDEN = ['progress', 'tasklistId', 'categories'];

/**
 * @summary "Incomplete tasks" or "Completed tasks" in another item's detail (ExtJS TaskLinkDetail extends TaskGrid):
 * the tasks linked to the item in the TaskGrid, a header per list, the title over its description. Hidden while there
 * are none. "Add" creates a new linked task (linkWindow.mjs); a click opens the task, its ⋮ edits, unlinks or opens
 * it, the check completes it. See linkDetailCards.mjs and ModuleRegistry `linkDetailCards`.
 * @class GO.community.tasks.TaskLinkCard
 * @extends GO.links.LinkGridCard
 */
class TaskLinkCard extends LinkGridCard {
    static config = {
        /**
         * @member {String} className='GO.community.tasks.TaskLinkCard'
         * @protected
         */
        className: 'GO.community.tasks.TaskLinkCard',
        cls      : ['go-link-detail', 'go-link-grid-card', 'go-tasks-link-card'],
        watch    : ['Link', 'Task'],
        /**
         * Completed (true) or incomplete (false) tasks
         * @member {Boolean} complete=false
         */
        complete : false,
        onAdd    : (card, current) => import('../linkWindow.mjs')
            // the item it was asked for, also when the detail moved on meanwhile
            .then(({default: openLinkedTask}) => card.isDestroyed || openLinkedTask({appName: card.appName, windowId: card.windowId, ...current}))
    }

    /**
     * @summary The TaskGrid with the classic link detail columns, its own column state.
     * @returns {Object}
     */
    gridConfig() {
        return {
            module     : TaskGrid,
            stateId    : 'tasks-link-grid',
            hideHeaders: false,
            // the title over its description
            rowLines   : 2,
            columns    : COLUMNS.map(column => {
                if (column.dataField === 'title') {
                    return {...column, renderer: ({record}) => TaskLinkCard.titleHtml(record)}
                }

                return HIDDEN.includes(column.dataField) ? {...column, hidden: true} : column
            }),
            // every list the user can read, any role: the generic Links card leaves out all tasks
            store      : {...taskStore(), jmapFilter: {}}
        }
    }

    /**
     * @summary ExtJS TaskLinkDetail title renderer: the title in the task's colour over its description.
     * @param {Object} task
     * @returns {String} HTML
     */
    static titleHtml(task) {
        const title = escapeHtml(task.title || ''),
              color = /^[0-9a-f]{6}$/i.test(task.color || '') ? ` style="color:#${task.color}"` : '';

        return `<div class="go-avatar-cell-text"><div${color}>${title}</div>${task.description ? `<small>${escapeHtml(task.description)}</small>` : ''}</div>`
    }

/**
     * @summary The check column completes or reopens a task.
     */
    onConstructed() {
        const result = super.onConstructed();

        let me   = this,
            grid = me.getReference('grid');

        grid.on('cellClick', ({dataField, record}) => dataField === 'complete' && record && grid.toggleComplete(record));

        return result
    }

/**
     * @summary Tasks linked to the shown item, complete or not, of every list the user can read.
     */
    linkFilter({entity, entityId}) {
        return {link: {entity, id: entityId}, complete: this.complete, tasklistId: 'any'}
    }

    /**
     * @summary Rows arrived: names of lists, users and categories, then the rows render again.
     */
    onStoreLoad() {
        super.onStoreLoad();

        let me   = this,
            grid = me.getReference('grid');

        fetchTaskNames(grid.store.items).then(loaded => loaded && !me.isDestroyed && grid.refreshRows()).catch(() => {})
    }

/**
     * @summary "Edit" needs write permission on the task.
     */
    mayEdit(task) {
        return (task.permissionLevel || 0) >= LEVEL_WRITE
    }

    /**
     * @summary Task dialog; the detail stays (ExtJS: redirectOnSave = false)
     * @param {Object} task
     */
    async editRecord(task) {
        const {default: TaskDialog} = await import('./TaskDialog.mjs');

        this.isDestroyed || Neo.create(TaskDialog, {appName: this.appName, windowId: this.windowId, entityId: task.id, redirectOnSave: false})
    }

    /**
     * @summary Asks, then deletes the link between the shown item and the task
     * @param {Object} task
     */
    async unlinkRecord(task) {
        let me = this,
            {entity, entityId} = me.current || {};

        if (!entity) {
            return
        }

        const {list} = await client.queryGet('Link', {
            filter    : {entity, entityId, entities: [{name: 'Task'}]},
            properties: ['id', 'toEntity', 'toId']
        });

        const link = list.find(l => String(l.toId) === String(task.id));

        // also without a push (SSE down) the row goes
        link && await confirmUnlink(me, {link, to: {name: task.title}}) && !me.isDestroyed && me.reload()
    }

/**
     * @summary Opens the task in the tasks module.
     */
    openRecord(task) {
        openEntity(this, 'Task', task.id)
    }
}

export default Neo.setupClass(TaskLinkCard);
