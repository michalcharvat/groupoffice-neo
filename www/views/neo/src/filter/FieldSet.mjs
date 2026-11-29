import ComboBox  from '../../node_modules/neo.mjs/src/form/field/ComboBox.mjs';
import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import TextField from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Toolbar   from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button    from '../button/Button.mjs';
import RadioGroup from '../form/RadioGroup.mjs';
import TextList  from '../list/TextList.mjs';
import {filterType} from './filterTypes.mjs';
import SubConditionsDialog from './types/subconditions.mjs';
import {t} from '../Translate.mjs';

/** Name of the "Sub conditions" choice of the field combo (ExtJS go.filter.Condition) */
export const SUBCONDITIONS = 'subconditions';

/**
 * @summary The conditions of a saved filter: how many must match (all, at least one, none) and a
 * row "<filter> <value>" per condition, a row may be a sub group (ExtJS go.filter.FieldSet with
 * go.filter.Conditions and go.filter.Condition).
 *
 * The value is GO's filter group {operator: 'AND' | 'OR' | 'NOT', conditions}. A sub group row
 * opens GO.filter.SubConditionsDialog, which edits it with a FieldSet of its own. Conditions no
 * editor can show (a condition with more than one filter, an unknown filter, a value its editor
 * doesn't take) are kept as they are and saved back unchanged.
 *
 *     {module: FieldSet, reference: 'conditions', filters, value: record.filter}
 *     fieldSet.getValue()   // {operator, conditions}
 */
class FieldSet extends Container {
    static config = {
        className: 'GO.filter.FieldSet',
        cls      : ['go-filter-fieldset'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        style    : {gap: '12px'},
        /**
         * Filter definitions, custom fields included (see filterTypes.mjs)
         * @member {Object[]} filters=[]
         */
        filters: [],
        /**
         * Initial group {operator, conditions}; null: AND with one empty condition
         * @member {Object|null} value=null
         */
        value: null
    }

    rowCount = 0

    /**
     * Conditions saved back unchanged, see the class description
     * @member {Object[]} keptConditions=[]
     */
    keptConditions = []

    /**
     * @summary Builds the operator choice, the rows container and the add buttons.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module   : RadioGroup,
            reference: 'operator',
            label    : t('How many condition should match?'),
            flex     : 'none',
            options  : [
                {label: t('All'),          value: 'AND'},
                {label: t('At least one'), value: 'OR'},
                {label: t('None'),         value: 'NOT'}
            ],
            // GO takes the operator in any case
            value: String(me.value?.operator || 'AND').toUpperCase()
        }, {
            ntype    : 'container',
            reference: 'rows',
            layout   : {ntype: 'vbox', align: 'stretch'},
            style    : {gap: '8px'},
            flex     : 'none',
            items    : []
        }, {
            module: Toolbar,
            flex  : 'none',
            items : [{
                module : Button,
                icon   : 'add',
                text   : t('Add condition'),
                handler: () => me.addCondition()
            }, '->', {
                module : Button,
                icon   : 'add',
                text   : t('Add sub group'),
                handler: () => me.addSubGroup()
            }]
        }]
    }

    /**
     * @summary Adds a row per condition it can show and keeps the others.
     */
    onConstructed() {
        super.onConstructed();

        let me         = this,
            conditions = me.value?.conditions || [];

        conditions.forEach(condition => {
            const entries       = Object.entries(condition || {}),
                  [name, value] = entries[0] || [],
                  def           = condition?.operator || entries.length !== 1 ? null : me.getDefinition(name);

            if (condition?.operator && Array.isArray(condition.conditions)) {
                me.addCondition(SUBCONDITIONS, condition)
            } else if (def && filterType(def).accepts(value, def)) {
                me.addCondition(def.name, value)
            } else {
                me.keptConditions.push(condition)
            }
        });

        conditions.length || me.addCondition()
    }

    /**
     * @summary The filter definition of a name, case insensitive.
     * @param {String} name
     * @returns {Object|undefined} filter definition
     */
    getDefinition(name) {
        return this.filters.find(f => f.name.toLowerCase() === String(name).toLowerCase())
    }

    /**
     * @summary Text of a group for its row.
     * Text of a group for its row: "All: Name: %Piet%; Age: > 10"
     * @param {Object} group {operator, conditions}
     * @returns {String}
     */
    describe(group) {
        let me    = this,
            parts = (group?.conditions || []).map(c => c?.operator
                ? '(' + me.describe(c) + ')'
                : Object.entries(c || {}).map(([name, v]) => {
                    const title = me.getDefinition(name)?.title || name;
                    return `${title}: ${v === null ? '–' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : v}`
                }).join(', '));

        if (!parts.length) {
            return t('Empty')
        }

        return {AND: t('All'), OR: t('At least one'), NOT: t('None')}[group.operator] + ': ' + parts.join('; ')
    }

    /**
     * @summary Value editor of a condition, a button for a sub group.
     * @param {String} name filter name or SUBCONDITIONS
     * @param {*} [value] saved value, undefined for a new condition
     * @param {Number} id row number
     * @returns {Object}
     * @protected
     */
    createValueField(name, value, id) {
        let me = this;

        if (name === SUBCONDITIONS) {
            const group = value || {operator: 'AND', conditions: []};

            return {
                module  : Button,
                cls     : ['go-filter-subgroup'],
                text    : me.describe(group),
                flex    : 1,
                goFilter: SUBCONDITIONS,
                goGroup : group,
                handler : () => me.editSubGroup(id)
            }
        }

        const def = me.getDefinition(name);

        return {
            labelText    : t('Value'),
            labelPosition: 'inline',
            ...def ? filterType(def).field(def, value) : {module: TextField},
            flex         : 1,
            goFilter     : name
        }
    }

    /**
     * @summary Replaces the value field when another filter is picked.
     * Another filter picked: its editor replaces the value field
     * @param {Neo.container.Base} row
     * @param {Number} id
     * @param {Object|String|null} picked a combo's value is the record when it was picked from the list
     * @protected
     */
    onFieldChange(row, id, picked) {
        const name = typeof picked === 'object' && picked ? picked.name : picked;

        if (name && row.items[1]?.goFilter !== name) {
            row.removeAt(1);
            row.insert(1, this.createValueField(name, undefined, id));
            name === SUBCONDITIONS && this.editSubGroup(id)
        }
    }

    /**
     * @summary Adds a condition row.
     * @param {String} [name] filter name or SUBCONDITIONS
     * @param {*} [value] saved value
     */
    addCondition(name, value) {
        let me  = this,
            id  = ++me.rowCount,
            def = name === SUBCONDITIONS ? {name} : me.getDefinition(name || me.filters[0]?.name);

        me.getReference('rows').add({
            module   : Container,
            reference: 'condition-' + id,
            cls      : ['go-filter-condition'],
            layout   : {ntype: 'hbox', align: 'center'},
            style    : {gap: '8px'},
            items    : [{
                module       : ComboBox,
                labelText    : t('Field'),
                labelPosition: 'inline',
                width        : 200,
                flex         : 'none',
                editable     : false,
                displayField : 'title',
                valueField   : 'name',
                listConfig   : {module: TextList},
                value        : def?.name || null,
                store        : {
                    keyProperty: 'name',
                    data       : [
                        ...me.filters
                            .map(f => ({name: f.name, title: f.title || f.name}))
                            .sort((a, b) => a.title.localeCompare(b.title)),
                        {name: SUBCONDITIONS, title: t('Sub conditions')}
                    ]
                },
                listeners: {change: ({component, value}) => me.onFieldChange(component.up(), id, value)}
            }, me.createValueField(def?.name, value, id), {
                module : Button,
                icon   : 'delete',
                tooltip: t('Remove'),
                flex   : 'none',
                handler: () => me.getReference('rows').remove(me.getReference('condition-' + id))
            }]
        })
    }

    /**
     * @summary Adds a sub group row and opens its dialog (ExtJS "Add sub group").
     */
    addSubGroup() {
        this.addCondition(SUBCONDITIONS);
        this.editSubGroup(this.rowCount)
    }

    /**
     * @summary Opens the dialog of a sub group row.
     * @param {Number} id row number
     * @protected
     */
    editSubGroup(id) {
        let me     = this,
            button = me.getReference('condition-' + id)?.items[1];

        if (button?.goFilter !== SUBCONDITIONS) {
            return
        }

        Neo.create(SubConditionsDialog, {
            appName  : me.appName,
            windowId : me.windowId,
            filters  : me.filters,
            value    : button.goGroup,
            listeners: {
                apply: ({value}) => {
                    if (!button.isDestroyed) {
                        button.goGroup = value;
                        button.text    = me.describe(value)
                    }
                }
            }
        })
    }

    /**
     * @summary The group of the rows and the kept conditions.
     * @returns {Object} {operator, conditions}; empty sub groups and values are left out
     */
    getValue() {
        let me         = this,
            conditions = me.getReference('rows').items.map(row => {
                const field = row.items[1];

                if (field?.goFilter === SUBCONDITIONS) {
                    return field.goGroup?.conditions?.length ? field.goGroup : null
                }

                const def   = me.getDefinition(field?.goFilter),
                      value = def ? filterType(def).read(def, field) : undefined;

                return value === undefined ? null : {[def.name]: value}
            }).filter(Boolean);

        return {
            operator  : me.getReference('operator').getSubmitValue() || 'AND',
            conditions: [...conditions, ...me.keptConditions]
        }
    }
}

export default Neo.setupClass(FieldSet);
