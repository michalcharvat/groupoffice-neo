import ComboBox       from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {LEVEL_CREATE} from '../../../../../../../views/neo/src/Acl.mjs';
import {translator}   from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'tasks');

/**
 * @summary Pick a task list (ExtJS go.modules.community.tasks.TasklistCombo): the lists (role "list",
 * not boards) the user may add tasks to, by name.
 *
 * Pass another `jmapFilter` for a picker that needs other lists.
 *
 *     {module: TasklistCombo, required: true}
 *     {module: TasklistCombo, name: 'tasksSettings.defaultTasklistId', labelText: t('Default list')}
 *
 * @class GO.community.tasks.form.TasklistCombo
 * @extends GO.form.ComboBox
 */
class TasklistCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.tasks.form.TasklistCombo'
         * @protected
         */
        className    : 'GO.community.tasks.form.TasklistCombo',
        selectOnFocus: true,
        entity       : 'TaskList',
        name         : 'tasklistId',
        labelText    : t('List'),
        labelPosition: 'inline',
        displayField : 'name',
        properties   : ['id', 'name'],
        jmapFilter   : {role: 'list', permissionLevel: LEVEL_CREATE},
        jmapSort     : [{property: 'name', isAscending: true}]
    }
}

export default Neo.setupClass(TasklistCombo);
