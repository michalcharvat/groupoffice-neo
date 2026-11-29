import Container     from '../../node_modules/neo.mjs/src/container/Base.mjs';
import FormContainer from '../../node_modules/neo.mjs/src/form/Container.mjs';
import TextField     from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import TabContainer  from '../../node_modules/neo.mjs/src/tab/Container.mjs';
import Toolbar       from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {LEVEL_MANAGE} from '../Acl.mjs';
import Button        from '../button/Button.mjs';
import client        from '../jmap/Client.mjs';
import SharePanel    from '../permissions/SharePanel.mjs';
import Window        from '../Window.mjs';
import FieldSet      from './FieldSet.mjs';
import {customFieldFilters} from './filterTypes.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary Create or edit a saved filter (core EntityFilter, type "fixed"), the neo version of
 * go.filter.FilterDialog: a name and its conditions (GO.filter.FieldSet: all, at least one or
 * none must match, sub groups), and a Permissions card (SharePanel) to share the filter.
 *
 * Filter definitions come from the module (GOUI modules.register({entities: [{filters}]})):
 * [{name, title, type, multiple}], see filterTypes.mjs for the types and their editors.
 * The custom fields of the entity are added as filters.
 *
 * A Window, not a GO.form.Dialog: the conditions are no form field. GO.filter.VariableFilterDialog
 * extends it with createGeneralItems() and getRecordValues().
 */
class FilterDialog extends Window {
    static config = {
        className: 'GO.filter.FilterDialog',
        cls      : ['go-filter-dialog'],
        modal    : true,
        resizable: true,
        title    : t('Filter'),
        // no animateTarget: position explicitly, .neo-floating parks it off-screen
        wrapperStyle: {left: 'calc(50vw - 360px)', top: '8vh', width: '720px', height: '600px', maxHeight: '84vh'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * JMAP entity the filter is for, e.g. "Note"
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * EntityFilter type a new filter gets
         * @member {String} filterType='fixed'
         */
        filterType: 'fixed',
        /**
         * Filter definitions of the entity
         * @member {Object[]} filters=[]
         */
        filters: [],
        /**
         * EntityFilter record when editing: {id, name, filter, permissionLevel}
         * @member {Object|null} record=null
         */
        record: null
    }

    /**
     * @summary Builds the General and Permissions cards and the button bar.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.title = me.record ? t('Edit filter') : t('New filter');

        me.items = [{
            module   : FormContainer,
            reference: 'form',
            flex     : 1,
            layout   : {ntype: 'vbox', align: 'stretch'},
            items    : [{
                module             : TabContainer,
                cls                : ['go-form-cards'],
                flex               : 1,
                removeInactiveCards: false,
                items              : [{
                    module   : Container,
                    reference: 'generalTab',
                    cls      : ['go-form-card'],
                    header   : {text: t('General')},
                    layout   : {ntype: 'vbox', align: 'stretch'},
                    style    : {padding: '16px', gap: '12px', overflow: 'auto'},
                    items    : me.createGeneralItems()
                }, {
                    module: Container,
                    cls   : ['go-form-card'],
                    header: {text: t('Permissions')},
                    layout: {ntype: 'vbox', align: 'stretch'},
                    // read-only until the ACL has loaded
                    items : [{module: SharePanel, reference: 'sharePanel', readOnly: true, flex: 1}]
                }]
            }]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : [{
                ntype    : 'component',
                cls      : ['go-form-error'],
                reference: 'error',
                flex     : 1
            }, {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.close()
            }, {
                module   : Button,
                ui       : 'primary',
                reference: 'saveButton',
                // a save before the conditions and the ACL are there would drop them
                disabled : true,
                text     : t('Save'),
                handler  : () => me.onSave()
            }]
        }]
    }

    /**
     * @summary Starts loading the conditions and the ACL.
     */
    onConstructed() {
        super.onConstructed();
        this.load()
    }

    /**
     * @summary Fields of the General card; the conditions are added once the filters are known.
     * @returns {Object[]}
     * @protected
     */
    createGeneralItems() {
        return [{
            module       : TextField,
            reference    : 'name',
            name         : 'name',
            labelText    : t('Name'),
            labelPosition: 'inline',
            flex         : 'none',
            required     : true,
            value        : this.record?.name || ''
        }]
    }

    /**
     * @summary Loads the conditions and the ACL, then enables Save.
     * @protected
     */
    async load() {
        let me = this;

        await Promise.all([me.loadConditions(), me.loadShare()]);

        me.isDestroyed || (me.getReference('saveButton').disabled = false)
    }

    /**
     * @summary Adds the custom field filters of the entity, then the conditions.
     * @protected
     */
    async loadConditions() {
        let me = this;

        try {
            const custom = await customFieldFilters(me.entity),
                  known  = new Set(me.filters.map(f => f.name.toLowerCase()));

            me.filters = [...me.filters, ...custom.filter(f => !known.has(f.name.toLowerCase()))]
        } catch (e) {
            // without the custom fields their conditions are kept unchanged
            me.isDestroyed || me.showError(e.message)
        }

        if (!me.isDestroyed) {
            me.getReference('generalTab').add({
                module   : FieldSet,
                reference: 'fieldSet',
                flex     : 'none',
                filters  : me.filters,
                value    : me.record?.filter || null
            })
        }
    }

    /**
     * @summary Loads the ACL of the filter into the Permissions card.
     * The ACL of the filter, the default ACL for a new one. Changing it needs manage permission.
     * @protected
     */
    async loadShare() {
        let me    = this,
            panel = me.getReference('sharePanel'),
            id    = me.record?.id || null;

        try {
            if (id) {
                const [entity] = await client.get('EntityFilter', [id], ['id', 'acl']);
                me.isDestroyed || panel.reset(entity?.acl || null)
            }

            if (!me.isDestroyed) {
                await panel.setEntity('EntityFilter', id);
                me.isDestroyed || (panel.readOnly = !!id && (me.record.permissionLevel || 0) < LEVEL_MANAGE)
            }
        } catch (e) {
            // the filter itself can still be saved, its ACL stays as it is
            me.isDestroyed || me.showError(e.message)
        }
    }

    /**
     * @summary Shows an error in the button bar.
     * @param {String} text
     * @protected
     */
    showError(text) {
        this.getReference('error').text = text
    }

    /**
     * @summary The EntityFilter properties to save.
     * @returns {Object|null} null when there is nothing to save (the error is shown)
     * @protected
     */
    getRecordValues() {
        let me    = this,
            group = me.getReference('fieldSet').getValue();

        if (!group.conditions.length) {
            me.showError(t('Add at least one condition.'));
            return null
        }

        return {name: me.getReference('name').value, filter: group}
    }

    /**
     * @summary Saves the filter and its changed ACL, then closes.
     */
    async onSave() {
        let me     = this,
            button = me.getReference('saveButton'),
            panel  = me.getReference('sharePanel');

        if (button.disabled || !await me.getReference('form').validate()) {
            return
        }

        const record = me.getRecordValues();

        if (!record) {
            return
        }

        // a new filter gets the default ACL on the server when acl is not sent
        panel.isDirty && !panel.readOnly && (record.acl = panel.getSubmitValue());

        button.disabled = true;
        me.showError('');

        try {
            await client.set('EntityFilter', me.record
                ? {update: {[me.record.id]: record}}
                : {create: {new: {...record, entity: me.entity, type: me.filterType}}});

            // closed while saving: nothing left to update
            if (!me.isDestroyed) {
                me.fire('saved', {});
                me.close()
            }
        } catch (e) {
            me.isDestroyed || me.showError(e.message)
        } finally {
            me.isDestroyed || (button.disabled = false)
        }
    }
}

export default Neo.setupClass(FilterDialog);
