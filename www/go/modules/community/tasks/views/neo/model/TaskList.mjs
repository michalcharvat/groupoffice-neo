import Model from '../../../../../../../views/neo/node_modules/neo.mjs/src/data/Model.mjs';

/**
 * TaskList (lists in the west panel) and TaskCategory (categories) share the shape
 * the check lists need
 */
class TaskList extends Model {
    static config = {
        className  : 'GO.community.tasks.model.TaskList',
        keyProperty: 'id',
        fields     : [
            {name: 'id',              type: 'String'},
            {name: 'name',            type: 'String'},
            {name: 'color',           type: 'String'},
            {name: 'aclId',           type: 'Int'},
            {name: 'ownerId',         type: 'String'},
            {name: 'tasklistId',      type: 'String'},
            // TaskListGrouping, null when the list has none
            {name: 'groupingId'},
            // TaskListGroup [{id, name, color, progressChange}]: the board's list columns
            {name: 'groups'},
            {name: 'permissionLevel', type: 'Int'}
        ]
    }
}

export default Neo.setupClass(TaskList);
