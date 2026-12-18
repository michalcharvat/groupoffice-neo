import LocalCombo        from '../../../../../../../views/neo/src/form/LocalCombo.mjs';
import {translator}      from '../../../../../../../views/neo/src/Translate.mjs';
import {progressOptions} from '../util.mjs';

const t = translator('community', 'tasks');

/**
 * @summary Pick the progress of a task (ExtJS go.modules.community.tasks.ProgressCombo, GOUI ProgressCombo):
 * completed, failed, in progress, needs action, cancelled.
 *
 *     {module: ProgressCombo, flex: 1}
 *
 * @class GO.community.tasks.form.ProgressCombo
 * @extends GO.form.LocalCombo
 */
class ProgressCombo extends LocalCombo {
    static config = {
        /**
         * @member {String} className='GO.community.tasks.form.ProgressCombo'
         * @protected
         */
        className    : 'GO.community.tasks.form.ProgressCombo',
        name         : 'progress',
        labelText    : t('Progress'),
        labelPosition: 'inline',
        displayField : 'name',
        valueField   : 'id'
    }

    /**
     * @summary The options, translated when the combo is created.
     * @param {Object} config
     */
    construct(config) {
        super.construct({store: {keyProperty: 'id', data: progressOptions()}, ...config})
    }
}

export default Neo.setupClass(ProgressCombo);
