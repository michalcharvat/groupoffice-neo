import Container    from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import BoolCheckBox from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import TasklistCombo from '../form/TasklistCombo.mjs';
import LocalCombo   from '../../../../../../../views/neo/src/form/LocalCombo.mjs';
import {groupByOptions} from '../boardGroups.mjs';
import {fieldset}   from '../../../../../../../views/neo/src/form/fieldset.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'tasks');

/**
 * Tasks card of My account (GOUI tasks SettingsPanel): the user's tasksSettings,
 * saved with the User
 */
class SettingsPanel extends Container {
    static config = {
        className: 'GO.community.tasks.SettingsPanel',
        baseCls  : ['go-tasks-settings', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        items    : [fieldset(t('Display options for lists'), [{
            module   : TasklistCombo,
            name     : 'tasksSettings.defaultTasklistId',
            labelText: t('Default list'),
            width    : null
        }, {
            module    : BoolCheckBox,
            name      : 'tasksSettings.rememberLastItems',
            valueLabel: t('Remember last selected tasklist')
        }, {
            module    : BoolCheckBox,
            name      : 'tasksSettings.defaultDate',
            valueLabel: t('Set today for start and due date when creating new tasks')
        }]), fieldset(t('Board'), [{
            // neo only: in its own table (neo_tasks_user_settings)
            module       : LocalCombo,
            name         : 'neoTasksSettings.boardGroupBy',
            labelText    : t('Group by'),
            labelPosition: 'inline',
            displayField : 'name',
            valueField   : 'id',
            store        : {keyProperty: 'id', data: groupByOptions(t)},
            width        : null
        }])]
    }
}

export default Neo.setupClass(SettingsPanel);
