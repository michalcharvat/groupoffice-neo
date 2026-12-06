import BoolCheckBox  from './BoolCheckBox.mjs';
import FormContainer from './FormContainer.mjs';

/**
 * @summary GOUI CheckboxGroup: a legend above a row of checkboxes that look like toggle buttons
 * (GOUI checkbox type "button"), e.g. the weekdays of a recurrence.
 *
 * Without a `name`, every option is a field of its own (BoolCheckBox): the form sees each
 * option name with true / false.
 *
 *     {module: CheckboxGroup, label: t('Days'), options: [
 *         {name: 'mo', label: t('Mon')}, {name: 'tu', label: t('Tue')}, ...
 *     ]}
 *
 * With a `name` the group is one field whose value is the array of the checked options'
 * values (ExtJS go.form.CheckboxGroup, an addScalar relation of ids). A loaded value matches
 * an option as a string; the array keeps the options' own values in their order.
 *
 *     {module: CheckboxGroup, name: 'groups', label: t('Groups'), options: [
 *         {value: 1, label: 'Admins'}, {value: 2, label: 'Everyone'}
 *     ]}
 *
 * An option may carry more checkbox config (disabled, listeners, …). `columns: 3` lines the options up
 * in three equal columns (ExtJS CheckboxGroup columns), `plain: true` shows plain checkboxes instead
 * of toggle buttons (ExtJS look, for longer option texts).
 *
 *     {module: CheckboxGroup, name: 'answers', columns: 2, plain: true, options: [...]}
 * @class GO.form.CheckboxGroup
 * @extends GO.form.FormContainer
 */
class CheckboxGroup extends FormContainer {
    static config = {
        /**
         * @member {String} className='GO.form.CheckboxGroup'
         * @protected
         */
        className: 'GO.form.CheckboxGroup',
        /**
         * @member {String} ntype='go-checkboxgroup'
         * @protected
         */
        ntype    : 'go-checkboxgroup',
        baseCls  : ['go-checkboxgroup', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Legend above the checkboxes
         * @member {String} label_=''
         * @reactive
         */
        label_: '',
        /**
         * Checkbox configs: {name, label, ...}, or {value, label, ...} for a group with a name
         * @member {Object[]} options_=[]
         * @reactive
         */
        options_: [],
        /**
         * Options in this many equal columns, row by row (ExtJS columns); null: side by side, wrapping
         * @member {Number|null} columns_=null
         * @reactive
         */
        columns_: null,
        /**
         * Plain checkboxes (ExtJS look) instead of toggle buttons (GOUI type "button")
         * @member {Boolean} plain=false
         */
        plain: false,
        items: [{
            ntype    : 'component',
            tag      : 'h3',
            reference: 'legend',
            flex     : 'none',
            cls      : ['go-checkboxgroup-legend']
        }, {
            ntype    : 'container',
            reference: 'group',
            flex     : 'none',
            cls      : ['go-checkboxgroup-group'],
            layout   : {ntype: 'hbox', align: 'center', wrap: 'wrap'}
        }]
    }

    /**
     * @summary A group with a name is one form field (an array), without one its options are.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);
        this.isContainerField = !!this.name
    }

    /**
     * @summary Shows the legend, hidden when empty.
     * @param {String} value
     * @protected
     */
    afterSetLabel(value) {
        const legend = this.getReference('legend');

        if (legend) {
            legend.text   = value || '';
            legend.hidden = !value
        }
    }

    /**
     * @summary Lines the options up in equal columns.
     * @param {Number|null} value
     * @protected
     */
    afterSetColumns(value) {
        const group = this.getReference('group');

        if (group) {
            group.toggleCls('go-columns', value > 0);
            group.style = {...group.style, gridTemplateColumns: value > 0 ? `repeat(${parseInt(value, 10)}, minmax(0, 1fr))` : null}
        }
    }

    /**
     * @summary Builds one checkbox per option; in a group with a name they have no name of their own.
     * @param {Object[]} value
     * @protected
     */
    afterSetOptions(value) {
        const group = this.getReference('group'),
              named = !!this.name;

        if (group) {
            group.removeAll();
            group.add((value || []).map(({label, value: optionValue, ...option}) => ({
                module        : BoolCheckBox,
                cls           : [this.plain ? 'go-checkboxgroup-plain-option' : 'go-checkboxgroup-option'],
                flex          : 'none',
                valueLabel    : label ?? '',
                ...option,
                ...(named ? {name: null, optionValue} : {})
            })))
        }
    }

    /**
     * @summary Builds the legend and the options once the references exist, then applies a
     * value set while constructing (GO.form.FormContainer would apply it before the options).
     */
    onConstructed() {
        let me      = this,
            pending = me.pendingValue;

        me.pendingValue = null;
        super.onConstructed();

        me.afterSetLabel(me.label);
        me.afterSetOptions(me.options);
        me.afterSetColumns(me.columns);
        pending && me.applyValue(pending.value, pending.reset)
    }

    /**
     * @summary The option checkboxes, in the order of `options`.
     * @returns {GO.form.BoolCheckBox[]}
     * @protected
     */
    getCheckBoxes() {
        return this.getChildFields().filter(field => field instanceof BoolCheckBox)
    }

    /**
     * @summary The values of the checked options (a group with a name); see GO.form.FormContainer otherwise.
     * @returns {Array|Object}
     */
    getSubmitValue() {
        return this.name ? this.getCheckBoxes().filter(cb => cb.checked).map(cb => cb.optionValue) : super.getSubmitValue()
    }

    /**
     * @summary Checks the options whose value is in the array (compared as strings).
     * @param {Array|null} value
     * @param {Boolean} [reset=false] also as the checkboxes' original state
     * @protected
     */
    applyValue(value, reset = false) {
        let me = this;

        if (!me.name) {
            return super.applyValue(value, reset)
        }

        const keys = new Set((Array.isArray(value) ? value : []).map(String));

        me.suspendChange = true;
        me.getCheckBoxes().forEach(cb => {
            const checked = keys.has(String(cb.optionValue));
            reset ? cb.reset(checked) : (cb.checked = checked)
        });
        me.suspendChange = false
    }

    /**
     * @summary A required group with a name needs a checked option.
     * @returns {Boolean}
     */
    isEmptyAndRequired() {
        return !!(this.name && this.required) && !this.getSubmitValue().length
    }

    /**
     * @summary Valid when a required group with a name has a checked option and every checkbox is valid.
     */
    isValid() {
        return !this.isEmptyAndRequired() && super.isValid()
    }

    /**
     * @summary Validates the checkboxes and, for a required group with a name, a checked option
     * (GO.form.EntityPanel saves through validate(), not isValid()).
     * @param {Boolean} [silent=true]
     * @returns {Boolean}
     */
    validate(silent = true) {
        return super.validate(silent) && !this.isEmptyAndRequired()
    }
}

export default Neo.setupClass(CheckboxGroup);
