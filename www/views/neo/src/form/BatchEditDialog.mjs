import FormContainer from '../../node_modules/neo.mjs/src/form/Container.mjs';
import Toolbar       from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button        from '../button/Button.mjs';
import customFields  from '../customfields/customFields.mjs';
import {createFormItem, getType} from '../customfields/types.mjs';
import {escapeHtml}  from '../Format.mjs';
import client        from '../jmap/Client.mjs';
import {notify, notifyError} from '../Notify.mjs';
import {fmt, t}      from '../Translate.mjs';
import Window        from '../Window.mjs';
import BoolCheckBox  from './BoolCheckBox.mjs';
import EntityPanel from './EntityPanel.mjs';

/**
 * @param {Object} field GO Field entity
 * @returns {Boolean} the type has a form field with a value (not a read-only display or form notes)
 */
function isEditable(field) {
    if (getType(field).noValue) {
        return false
    }

    const config = createFormItem(field);
    return !!config && !config.goReadOnly
}

/**
 * @summary Edits several entities at once (ExtJS go.form.BatchEditDialog): module fields of a
 * subclass first, then the custom fields of the entity, grouped by field set.
 *
 * Every field starts disabled behind a checkbox; only the checked fields are saved, with the same
 * value for every entity (Entity/set update). Entities the user may not change are reported, each
 * distinct refusal once with its count; the others are saved and the dialog stays open.
 *
 *     if (await BatchEditDialog.isAvailable('Contact')) {
 *         Neo.create(BatchEditDialog, {appName, windowId, entity: 'Contact', ids})
 *             .on('save', ({updated}) => ...)
 *     }
 *
 * Extension points of a subclass (e.g. the pms jobs):
 * - `createFormItems(records)`: module fields; every config with a `name` gets the checkbox row,
 *   `batchLabel` names it (default its `labelText`) and `batchValue` saves a fixed value (a
 *   component that only explains, e.g. "Remove from group" saves null). Configs without a name
 *   (headings) are added as they are.
 * - `recordProperties`: properties of the selected entities that the hooks need (Entity/get).
 * - `restrictRows(rows, records)`: hides or restricts rows from the selection before they show.
 * - `static isAvailable()`: a subclass with module fields is available without custom fields.
 *
 * Fires `save` {updated: String[]} after saving, also when some entities failed.
 * @class GO.form.BatchEditDialog
 * @extends GO.Window
 */
class BatchEditDialog extends Window {
    static config = {
        className   : 'GO.form.BatchEditDialog',
        cls         : ['go-batch-edit-dialog'],
        modal       : true,
        resizable   : true,
        title       : t('Batch edit'),
        wrapperStyle: {height: '80vh', width: 'min(640px, 100vw)'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}},
        /**
         * JMAP entity name, e.g. 'Contact'
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * The entities to change
         * @member {String[]} ids=[]
         */
        ids: [],
        /**
         * Properties of the selected entities that createFormItems() and restrictRows() need;
         * loaded with Entity/get before the fields are built, none by default
         * @member {String[]} recordProperties=[]
         */
        recordProperties: []
    }

    /**
     * The selected entities with the recordProperties (empty without them)
     * @member {Object[]} records=[]
     */
    records = []

    /**
     * Rows: {name, container, checkbox, field[, batchValue]} per editable field, module fields first
     * @member {Object[]} rows=[]
     */
    rows = []

    /**
     * @summary Whether the entity has custom fields to batch edit (the ExtJS button is hidden
     * otherwise). A subclass with module fields overrides it.
     * @param {String} entity
     * @returns {Promise<Boolean>}
     */
    static async isAvailable(entity) {
        try {
            await customFields.load()
        } catch (e) {
            return false
        }

        return customFields.getFieldSets(entity).some(fs => customFields.getFields(fs).some(isEditable))
    }

    /**
     * @summary Builds the intro, the empty form and the buttons; the fields follow in onConstructed().
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype: 'component',
            cls  : ['go-batch-edit-intro'],
            flex : 'none',
            text : fmt(t('Check the fields to change in {count} items.'), {count: me.ids.length})
        }, {
            module   : FormContainer,
            reference: 'form',
            cls      : ['go-batch-edit-body'],
            flex     : 1,
            layout   : {ntype: 'vbox', align: 'stretch'},
            items    : []
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.close()
            }, {
                module   : Button,
                reference: 'saveButton',
                disabled : true,
                ui       : 'primary',
                text     : t('Save'),
                handler  : () => me.save()
            }]
        }]
    }

    /**
     * @summary Loads the records and the custom fields, then adds the module fields and the
     * custom fields as checkbox rows and lets restrictRows() adjust them.
     */
    async onConstructed() {
        super.onConstructed();

        let me = this;

        try {
            await me.buildFields()
        } catch (e) {
            me.isDestroyed || notifyError(me, e);
            return
        }

        // Save only once the fields and their restrictions are in place
        me.isDestroyed || (me.getReference('saveButton').disabled = !me.rows.length)
    }

    /**
     * @summary Adds the module fields and the custom fields as checkbox rows and lets
     * restrictRows() adjust them.
     * @returns {Promise<void>}
     * @protected
     */
    async buildFields() {
        const me = this;

        await customFields.load();

        if (me.isDestroyed) {
            return
        }

        me.records = await me.loadRecords();

        if (me.isDestroyed) {
            return
        }

        const moduleItems = await me.createFormItems(me.records);

        if (me.isDestroyed) {
            return
        }

        const items = me.wrapItems(moduleItems || []);

        customFields.getFieldSets(me.entity).forEach(fieldSet => {
            const rows = customFields.getFields(fieldSet)
                .filter(isEditable)
                .map(field => me.createRow(field, createFormItem(field)));

            if (!rows.length) {
                return
            }

            items.push({ntype: 'component', tag: 'h4', cls: ['go-cf-legend'], flex: 'none', text: fieldSet.name});

            fieldSet.description && items.push({
                ntype: 'component',
                cls  : ['go-cf-description'],
                flex : 'none',
                html : escapeHtml(fieldSet.description).replace(/\n/g, '<br>')
            });

            items.push(...rows)
        });

        const form = me.getReference('form');

        form.add(items.length ? items : [{ntype: 'component', cls: ['go-batch-edit-empty'], flex: 'none', text: t('There are no fields to edit')}]);

        // pair every checkbox with its field
        const rows = form.items.filter(item => item.goBatchRow).map(row => ({
            name     : row.goBatchRow.name,
            container: row,
            checkbox : row.items[0],
            field    : row.items[1],
            ...'batchValue' in row.goBatchRow ? {batchValue: row.goBatchRow.batchValue} : {}
        }));

        me.restrictRows(rows, me.records);
        me.rows = rows
    }

    /**
     * @summary Loads the recordProperties of the selected entities (Entity/get).
     * Fails when one is missing: the restrictions need every record that Save changes.
     * @returns {Promise<Object[]>} empty without recordProperties
     * @protected
     */
    async loadRecords() {
        const me = this;

        if (!me.recordProperties.length) {
            return []
        }

        const response = await client.call(me.entity + '/get', {ids: me.ids, properties: ['id', ...me.recordProperties]});

        if (response.notFound?.length) {
            throw new Error(t('Not found') + ': ' + response.notFound.join(', '))
        }

        return response.list || []
    }

    /**
     * @summary Module fields above the custom fields; none by default. Every config with a
     * `name` becomes a checkbox row (`batchLabel`, `batchValue`, see the class), others are
     * added as they are.
     * @param {Object[]} records the selected entities with the recordProperties
     * @returns {Object[]|Promise<Object[]>} form item configs
     * @protected
     */
    createFormItems(records) {
        return []
    }

    /**
     * @summary Hides or restricts rows from the selection before they show; does nothing by
     * default. A hidden row is not saved (`row.container.hidden = true`).
     * @param {Object[]} rows {name, container, checkbox, field[, batchValue]}
     * @param {Object[]} records the selected entities with the recordProperties
     * @protected
     */
    restrictRows(rows, records) {
    }

    /**
     * @summary Wraps the configs from createFormItems() that have a name in checkbox rows.
     * @param {Object[]} configs
     * @returns {Object[]}
     * @protected
     */
    wrapItems(configs) {
        return configs.map(config => {
            if (!config.name) {
                return config
            }

            const {batchLabel, batchValue, ...item} = config;

            return this.createRow({name: batchLabel ?? item.labelText ?? item.name}, item, 'batchValue' in config ? {batchValue} : {})
        })
    }

    /**
     * @summary One row: a checkbox with the field's name, the field (no label) disabled until checked.
     * @param {Object} field GO Field entity, or {name} (the checkbox label) for a module field
     * @param {Object} config form item config (createFormItem)
     * @param {Object} [extra={}] {batchValue}: saved instead of the field's value
     * @returns {Object}
     * @protected
     */
    createRow(field, config, extra={}) {
        return {
            ntype     : 'container',
            cls       : ['go-batch-edit-row'],
            flex      : 'none',
            layout    : {ntype: 'hbox', align: 'start'},
            goBatchRow: {name: config.name, ...extra},
            items     : [{
                module    : BoolCheckBox,
                cls       : ['go-batch-edit-check'],
                flex      : 'none',
                valueLabel: field.name,
                listeners : {change: ({component}) => {
                    const target = component.up().items[1];
                    target.disabled = !component.checked
                }}
            }, {
                ...config,
                labelText: '',
                hideLabel: true,
                disabled : true,
                // empty is a value too: clears the field on every entity
                required : false,
                flex     : 1
            }]
        }
    }

    /**
     * @summary The checked fields, nested like the entity ({customFields: {color: 'red'}})
     * @returns {Object|null} null when a checked field is invalid
     */
    getValues() {
        let values = {},
            valid  = true;

        this.rows.filter(row => row.checkbox.checked && !row.container.hidden).forEach(row => {
            const {field} = row;

            if ('batchValue' in row) {
                EntityPanel.setPath(values, row.name, row.batchValue);
                return
            }

            if (!field.isValid()) {
                valid = false;
                field.validate(false)
            }

            EntityPanel.setPath(values, field.name, EntityPanel.fieldValue(field))
        });

        return valid ? values : null
    }

    /**
     * @summary The refusals of Entity/set as one message: each distinct reason (one line of
     * Client.describeSetError()) once, with the count of entities that share it.
     * @param {Object} notUpdated Entity/set notUpdated {id: SetError}
     * @returns {String} empty when nothing was refused
     */
    static describeRefusals(notUpdated) {
        const errors  = Object.values(notUpdated || {}),
              reasons = new Map();

        if (!errors.length) {
            return ''
        }

        errors.forEach(error => {
            new Set(client.constructor.describeSetError(error).split('\n')).forEach(reason => {
                reasons.set(reason, (reasons.get(reason) || 0) + 1)
            })
        });

        return fmt(t('{count} items were not saved'), {count: errors.length}) + ':\n' +
            [...reasons].map(([reason, count]) => count > 1 ? `${reason} (${count})` : reason).join('\n')
    }

    /**
     * @summary Saves the checked fields on every entity; stays open when some were refused.
     */
    async save() {
        let me     = this,
            button = me.getReference('saveButton'),
            values = me.getValues();

        if (!values) {
            return
        }

        if (!Object.keys(values).length) {
            notify(me, t('Check the fields to change first'));
            return
        }

        button.disabled = true;
        // ExtJS BatchEditDialog: masked "Saving..." while Entity/set runs
        me.isLoading    = t('Saving...');

        try {
            const update   = Object.fromEntries(me.ids.map(id => [id, values])),
                  response = await client.call(me.entity + '/set', {update}),
                  refused  = BatchEditDialog.describeRefusals(response.notUpdated),
                  updated  = Object.keys(response.updated || {});

            refused && notifyError(me, new Error(refused));

            if (me.isDestroyed) {
                return
            }

            updated.length && me.fire('save', {updated});

            refused ? (button.disabled = false) : me.close()
        } catch (e) {
            if (!me.isDestroyed) {
                button.disabled = false;
                notifyError(me, e)
            }
        } finally {
            me.isDestroyed || (me.isLoading = false)
        }
    }
}

export default Neo.setupClass(BatchEditDialog);
