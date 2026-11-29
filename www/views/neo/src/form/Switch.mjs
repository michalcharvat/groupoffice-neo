import NeoSwitch    from '../../node_modules/neo.mjs/src/form/field/Switch.mjs';
import BoolCheckBox from './BoolCheckBox.mjs';

const bool = BoolCheckBox.prototype;

/**
 * @summary A switch whose value is the checked state, true / false (ExtJS go.form.Switch `switch`).
 *
 * neo.mjs Switch with the value handling of GO.form.BoolCheckBox: neo's own Switch submits
 * `value` and resets to null, so a loaded boolean would not switch it on.
 *
 *     {module: Switch, name: 'enabled', valueLabel: t('Enabled')}
 * @class GO.form.Switch
 * @extends Neo.form.field.Switch
 */
class Switch extends NeoSwitch {
    static config = {
        /**
         * @member {String} className='GO.form.Switch'
         * @protected
         */
        className     : 'GO.form.Switch',
        /**
         * @member {String} ntype='go-switch'
         * @protected
         */
        ntype         : 'go-switch',
        hideLabel     : true,
        uncheckedValue: false,
        value         : true
    }

    /**
     * @summary Switches on for true, 1 or "1" and takes that as the original state.
     * @param {Boolean|Number|String|null} [value=null]
     */
    reset(value = null) {
        bool.reset.call(this, value)
    }

    /**
     * @summary The checked state.
     * @returns {Boolean}
     */
    getSubmitValue() {
        return bool.getSubmitValue.call(this)
    }

    /**
     * @summary The checked state differs from the last reset().
     */
    get isDirty() {
        return this.checked !== !!this.originalChecked
    }
}

export default Neo.setupClass(Switch);
