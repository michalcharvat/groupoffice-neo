import ComboBox     from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'tasks');

/**
 * @summary Pick the group of a task list (ExtJS go.modules.community.tasks.TaskListGroupingCombo, GOUI
 * TasklistGroupCombo): the TaskListGroupings by name.
 *
 *     {module: TaskListGroupingCombo, flex: 'none'}
 *
 * @class GO.community.tasks.form.TaskListGroupingCombo
 * @extends GO.form.ComboBox
 */
class TaskListGroupingCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.tasks.form.TaskListGroupingCombo'
         * @protected
         */
        className    : 'GO.community.tasks.form.TaskListGroupingCombo',
        entity       : 'TaskListGrouping',
        name         : 'groupingId',
        labelText    : t('Group'),
        labelPosition: 'inline',
        displayField : 'name',
        properties   : ['id', 'name'],
        jmapSort     : [{property: 'name', isAscending: true}],
        // classic allowNew: a typed name becomes a grouping (the server's default role is list, as this dialog's)
        allowNew     : true
    }
}

export default Neo.setupClass(TaskListGroupingCombo);
