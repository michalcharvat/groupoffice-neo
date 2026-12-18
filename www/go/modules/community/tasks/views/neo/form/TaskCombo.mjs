import ComboBox      from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import TextList      from '../../../../../../../views/neo/src/list/TextList.mjs';
import relations     from '../../../../../../../views/neo/src/Relations.mjs';
import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import {escapeHtml}  from '../../../../../../../views/neo/src/Format.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'tasks');

// ExtJS Module.js entities Task relations: the list groups the tasks by their list's name
relations.register('Task', {tasklist: {store: 'TaskList', fk: 'tasklistId'}});

/**
 * @summary Pick a task (ExtJS go.modules.community.tasks.TaskCombo): the tasks the user may write, by title, grouped
 * by their list (sorted by list name, then title).
 *
 *     {module: TaskCombo}                       // taskId
 *     {module: TaskCombo, name: 'parentTaskId', jmapFilter: {permissionLevel: LEVEL_READ}}
 *
 * @class GO.community.tasks.form.TaskCombo
 * @extends GO.form.ComboBox
 */
class TaskCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.tasks.form.TaskCombo'
         * @protected
         */
        className    : 'GO.community.tasks.form.TaskCombo',
        selectOnFocus: true,
        entity       : 'Task',
        name         : 'taskId',
        labelText    : t('Task'),
        labelPosition: 'inline',
        displayField : 'title',
        properties   : ['id', 'title', 'tasklistId'],
        relations    : ['tasklist'],
        jmapFilter   : {permissionLevel: LEVEL_WRITE},
        // lists of the same name apart by id: one header each (as TaskGrid)
        jmapSort     : [{property: 'tasklist', isAscending: true}, {property: 'tasklistId', isAscending: true}, {property: 'title', isAscending: true}],
        listConfig   : {
            module       : TextList,
            groupField   : 'tasklistId',
            groupRenderer: ({record}) => escapeHtml(record.tasklist?.name ?? '')
        }
    }
}

export default Neo.setupClass(TaskCombo);
