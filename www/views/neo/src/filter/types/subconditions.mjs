import FormContainer from '../../../node_modules/neo.mjs/src/form/Container.mjs';
import Toolbar  from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button   from '../../button/Button.mjs';
import Window   from '../../Window.mjs';
import FieldSet from '../FieldSet.mjs';
import {t} from '../../Translate.mjs';

/**
 * @summary Edits a sub group of a saved filter's conditions (ExtJS go.filter.SubConditionsDialog
 * with go.filter.types.subconditions): a GO.filter.FieldSet of its own. Ok fires `apply`
 * {value: {operator, conditions}}; GO.filter.FieldSet shows the group on its row.
 */
class SubConditionsDialog extends Window {
    static config = {
        className: 'GO.filter.SubConditionsDialog',
        cls      : ['go-filter-dialog'],
        modal    : true,
        resizable: true,
        title    : t('Conditions'),
        // no animateTarget: position explicitly, .neo-floating parks it off-screen
        wrapperStyle: {left: 'calc(50vw - 320px)', top: '15vh', width: '640px'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * Filter definitions, custom fields included
         * @member {Object[]} filters=[]
         */
        filters: [],
        /**
         * The group {operator, conditions}
         * @member {Object|null} value=null
         */
        value: null
    }

    /**
     * @summary Builds the conditions and the Ok / Cancel buttons.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module   : FormContainer,
            reference: 'form',
            flex     : 1,
            layout   : {ntype: 'vbox', align: 'stretch'},
            items    : [{
                module   : FieldSet,
                reference: 'fieldSet',
                style    : {padding: '16px', gap: '12px', overflow: 'auto'},
                flex     : 1,
                filters  : me.filters,
                value    : me.value
            }]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.close()
            }, {
                module : Button,
                ui     : 'primary',
                text   : t('Ok'),
                handler: () => me.onOk()
            }]
        }]
    }

    /**
     * @summary Fires `apply` with the group and closes, unless a field is invalid.
     */
    async onOk() {
        let me = this;

        // an invalid value would read as empty and drop its condition
        if (await me.getReference('form').validate() && !me.isDestroyed) {
            me.fire('apply', {value: me.getReference('fieldSet').getValue()});
            me.close()
        }
    }
}

export default Neo.setupClass(SubConditionsDialog);
