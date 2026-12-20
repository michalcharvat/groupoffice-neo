import {escapeHtml}    from '../../../../../../../views/neo/src/Format.mjs';
import RecurrenceField from '../../../../../../../views/neo/src/form/RecurrenceField.mjs';
import {translator}    from '../../../../../../../views/neo/src/Translate.mjs';
import {userNow}       from '../../../../../../../views/neo/src/DateUtil.mjs';
import {categories, formatDuration, formatTaskDate, principalHtml, principals, progressBarHtml, taskLists, toDate} from '../util.mjs';

const t = translator('community', 'tasks');

/** multi-line text, escaped */
const text = value => value ? {html: escapeHtml(value).replace(/\n/g, '<br>')} : '';

/**
 * @summary The fields of the task detail (ModuleRegistry `detailFields` Task), placed by TaskDetail's card (lines look)
 * and the layout. The names of the list, the user and the categories come from the module's caches (util.mjs), loaded
 * after the task: TaskDetail renders the fields again then.
 * @module GO.community.tasks.view.taskFields
 */
export default [{
    key  : 'start',
    label: () => t('Start at'),
    value: task => formatTaskDate(task.start)
}, {
    key  : 'due',
    label: () => t('Due at'),
    value: task => formatTaskDate(task.due)
}, {
    key  : 'tasklistId',
    label: () => t('List'),
    value: task => taskLists.get(task.tasklistId)?.name
}, {
    key  : 'responsibleUserId',
    label: () => t('Responsible'),
    value: task => {
        const html = principalHtml(principals.get(task.responsibleUserId));
        return html && {html}
    }
}, {
    key  : 'estimatedDuration',
    label: () => t('Estimated duration'),
    value: task => formatDuration(task.estimatedDuration)
}, {
    key  : 'recurrenceRule',
    label: () => t('Recurrence'),
    value: task => task.recurrenceRule ? RecurrenceField.toText(task.recurrenceRule, toDate(task.start) || userNow()) : ''
}, {
    key  : 'percentComplete',
    label: () => t('Percent complete'),
    // block: the bar is a <div>, a cell in a card of cells must be one too (the lines ignore it)
    value: task => ({html: progressBarHtml(task.percentComplete) + `<span>${task.percentComplete || 0}%</span>`, block: true})
}, {
    key  : 'description',
    label: () => t('Description'),
    value: task => text(task.description)
}, {
    key  : 'location',
    label: () => t('Location'),
    value: task => text(task.location)
}, {
    key  : 'categories',
    label: () => t('Categories'),
    value: task => {
        const names = (task.categories || []).map(id => categories.get(id)?.name).filter(Boolean);
        return names.length ? {html: names.map(name => `<span class="go-tasks-category">${escapeHtml(name)}</span>`).join('')} : ''
    }
}];
