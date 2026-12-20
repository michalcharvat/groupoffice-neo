import ComboBox from '../../node_modules/neo.mjs/src/form/field/ComboBox.mjs';
import TextList, {comboListConfig} from '../list/TextList.mjs';
import clearCombo from './clearCombo.mjs';

/**
 * @summary ComboBox over fixed options [{id, name}] whose value is the option id.
 *
 * The API may send the id as number or string ("1" / 1): match it loosely to the option. An id 0 is a value.
 * The options are text: the drop-down is a GO.list.TextList (neo's List renders them as HTML).
 */
class LocalCombo extends ComboBox {
    static config = {
        className: 'GO.form.LocalCombo',
        /**
         * Options of the drop-down list, a GO.list.TextList unless it names another module
         * @member {Object} listConfig={module: TextList}
         */
        listConfig: {module: TextList}
    }

    /**
     * A listConfig without its own list class keeps GO.list.TextList (escaped text)
     * @param {Object|null} value
     * @param {Object|null} oldValue
     * @returns {Object}
     */
    beforeSetListConfig(value, oldValue) {
        return super.beforeSetListConfig(comboListConfig(value), oldValue)
    }

    /**
     * @summary The drop-down, its rows' text under the field's (Picker.scss): neo pads an inline-label input wider
     * @returns {Neo.list.Base}
     * @protected
     */
    createPickerComponent() {
        const list = super.createPickerComponent();

        list.toggleCls('go-picker-label-outside', this.labelPosition !== 'inline');
        return list
    }

    beforeSetValue(value, oldValue) {
        if (value !== null && value !== undefined && typeof value !== 'object') {
            // eslint-disable-next-line eqeqeq
            const record = this.store?.items?.find(r => r[this.valueField] == value);
            record && (value = record)
        }

        return super.beforeSetValue(value, oldValue)
    }

    /**
     * neo.mjs Text.reset() turns '' into the empty value: an option with the id '' ("None" of an encryption) is a
     * value, so a loaded '' shows that option
     * @param {*} [value=null]
     */
    reset(value = null) {
        const record = value === '' && this.store?.items?.find(r => r[this.valueField] === '');

        super.reset(record || value);
        // neo set the dirty class against the record, before the baseline became its submit value (null)
        record && this.toggleCls('neo-is-dirty', this.isDirty)
    }

    /**
     * @see clearCombo()
     */
    clear() {
        clearCombo(this, () => super.clear())
    }

    /**
     * neo returns `value[valueField] || emptyValue`: an option id 0 (e.g. Task priority
     * "Normal") would be submitted as null
     * @returns {*}
     */
    getSubmitValue() {
        const id = this.value?.[this.valueField];
        return id === undefined || id === null || id === '' ? this.emptyValue : id
    }
}

export default Neo.setupClass(LocalCombo);
