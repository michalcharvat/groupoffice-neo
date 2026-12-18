import LocalCombo        from '../../../../../../../views/neo/src/form/LocalCombo.mjs';
import {translator}      from '../../../../../../../views/neo/src/Translate.mjs';
import {priorityOptions} from '../util.mjs';

const t = translator('community', 'tasks');

/**
 * @summary Pick the priority of a task (GOUI PriorityCombo; ExtJS TaskDialog had it inline):
 * low (9), normal (0), high (1).
 *
 *     {module: PriorityCombo, flex: 1}
 *
 * @class GO.community.tasks.form.PriorityCombo
 * @extends GO.form.LocalCombo
 */
class PriorityCombo extends LocalCombo {
    static config = {
        /**
         * @member {String} className='GO.community.tasks.form.PriorityCombo'
         * @protected
         */
        className    : 'GO.community.tasks.form.PriorityCombo',
        name         : 'priority',
        labelText    : t('Priority'),
        labelPosition: 'inline',
        displayField : 'name',
        valueField   : 'id'
    }

    /**
     * @summary The options, translated when the combo is created.
     * @param {Object} config
     */
    construct(config) {
        super.construct({store: {keyProperty: 'id', data: priorityOptions()}, ...config})
    }
}

export default Neo.setupClass(PriorityCombo);
