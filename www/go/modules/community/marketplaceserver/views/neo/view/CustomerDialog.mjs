import NumberField   from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Number.mjs';
import TextArea      from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField     from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import BoolCheckBox  from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import Dialog        from '../../../../../../../views/neo/src/form/Dialog.mjs';
import {fieldset}    from '../../../../../../../views/neo/src/form/fieldset.mjs';
import PrincipalCombo from '../../../../../../../views/neo/src/PrincipalCombo.mjs';
import {hint}        from '../../../../../../../views/neo/src/systemsettings/fields.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary Create / edit a MarketplaceServerCustomer (classic CustomerDialog): the user (any GO user, fixed once
 * saved: delete and create again to move a customer), company, instance seats (0 = unlimited), Stripe customer id,
 * notes and Active (the virtual `enabled`: the linked user's enabled flag, applied on save; new customers start
 * active).
 * @class GO.community.marketplaceserver.view.CustomerDialog
 * @extends GO.form.Dialog
 */
class CustomerDialog extends Dialog {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.CustomerDialog'
         * @protected
         */
        className   : 'GO.community.marketplaceserver.view.CustomerDialog',
        entityName  : 'MarketplaceServerCustomer',
        title       : t('Customer'),
        titleField  : 'companyName',
        properties  : ['id', 'userId', 'companyName', 'maxInstances', 'stripeCustomerId', 'notes', 'enabled'],
        wrapperStyle: {height: '70vh', left: 'calc(50vw - 300px)', top: '15vh', width: '600px'}
    }

    /**
     * @summary A new customer has one instance seat and starts active (classic field defaults).
     * @param {Object} config
     */
    construct(config) {
        config.entityId || (config = {...config, values: {maxInstances: 1, enabled: true, ...config.values}});
        super.construct(config)
    }

    /**
     * @summary The customer fields.
     * @returns {Object[]}
     */
    createFormItems() {
        const none = {flex: 'none', labelPosition: 'inline'};

        return [fieldset(null, [
            {module: PrincipalCombo, ...none, name: 'userId', reference: 'userId', principalEntity: 'User',
                labelText: coreT('User'), required: true},
            {module: TextField, ...none, name: 'companyName', labelText: t('Company')},
            {module: NumberField, ...none, name: 'maxInstances', labelText: t('Instance seats'), minValue: 0,
                maxValue: Number.MAX_SAFE_INTEGER, stepSize: 1, useSpinButtons: false},
            hint(t("Max concurrent instances that may hold seat-mode licenses. 0 = unlimited. Hostname-pinned entitlements don't use seats.")),
            {module: TextField, ...none, name: 'stripeCustomerId', labelText: t('Stripe customer ID')},
            {module: TextArea, ...none, name: 'notes', labelText: t('Notes'), height: 80},
            {module: BoolCheckBox, flex: 'none', name: 'enabled', valueLabel: t('Active')}
        ])]
    }

    /**
     * @summary A saved customer's user can't change (classic disabled the combo).
     */
    onReady() {
        super.onReady();

        const me = this;

        if (me.form.currentId) {
            const combo = me.getReference('userId');

            combo.readOnly = true;
            combo.getTrigger?.('clear') && (combo.getTrigger('clear').hidden = true)
        }
    }
}

export default Neo.setupClass(CustomerDialog);
