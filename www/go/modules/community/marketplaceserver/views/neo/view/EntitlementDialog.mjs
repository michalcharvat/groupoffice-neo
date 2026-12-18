import TextField     from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import DateField     from '../../../../../../../views/neo/src/form/DateField.mjs';
import Dialog        from '../../../../../../../views/neo/src/form/Dialog.mjs';
import {fieldset}    from '../../../../../../../views/neo/src/form/fieldset.mjs';
import SelectField   from '../../../../../../../views/neo/src/form/SelectField.mjs';
import {hint}        from '../../../../../../../views/neo/src/systemsettings/fields.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import {customerName} from '../marketplaceserverRules.mjs';
import ProductCombo  from '../form/ProductCombo.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary Grant a product to a customer (classic EntitlementDialog): the customer comes from the context (the
 * Entitlements tab's picked customer in `values.customerId`, the loaded grant on edit), no picker. Product, expires at
 * (empty: never), instance binding (seats or one pinned hostname) and the bound hostname. Titled "Entitlement:
 * <customer>" (`customerLabel` for a new grant, read for a loaded one).
 * @class GO.community.marketplaceserver.view.EntitlementDialog
 * @extends GO.form.Dialog
 */
class EntitlementDialog extends Dialog {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.EntitlementDialog'
         * @protected
         */
        className   : 'GO.community.marketplaceserver.view.EntitlementDialog',
        entityName  : 'MarketplaceServerEntitlement',
        title       : t('Entitlement'),
        properties  : ['id', 'customerId', 'productId', 'expiresAt', 'bindingMode', 'boundHostname'],
        wrapperStyle: {height: '60vh', left: 'calc(50vw - 400px)', top: '20vh', width: '800px'},
        /**
         * Name of the picked customer (a new grant)
         * @member {String|null} customerLabel=null
         */
        customerLabel: null
    }

    /**
     * @summary A new grant binds by seats (classic field default).
     * @param {Object} config
     */
    construct(config) {
        config.entityId || (config = {...config, values: {bindingMode: 'seats', ...config.values}});
        super.construct(config)
    }

    /**
     * @summary The grant fields.
     * @returns {Object[]}
     */
    createFormItems() {
        const none = {flex: 'none', labelPosition: 'inline'};

        return [fieldset(null, [
            {module: ProductCombo, ...none, required: true},
            {module: DateField, ...none, name: 'expiresAt', labelText: t('Expires at'), placeholderText: t('Never')},
            {
                module   : SelectField,
                ...none,
                name     : 'bindingMode',
                labelText: t('Instance binding'),
                required : true,
                options  : [
                    {value: 'seats', text: t('Seats (customer instance limit)')},
                    {value: 'hostname', text: t('Hostname (pinned to one host)')}
                ]
            },
            {module: TextField, ...none, name: 'boundHostname', labelText: t('Bound hostname'),
                placeholderText: t('Pinned automatically on first use')},
            hint(t("Hostname mode licenses the module only on this host (pinned on the first license check; clear it to re-pin to a new host). Seats mode ignores this and uses the customer's instance limit."))
        ])]
    }

    /**
     * @summary "Entitlement: <customer>": the given name, or the loaded grant's customer read from the server.
     * @returns {Promise<void>}
     */
    async onReady() {
        super.onReady();

        const me         = this,
              customerId = me.form.entityData?.customerId;

        if (me.customerLabel) {
            me.title = t('Entitlement') + ': ' + me.customerLabel;
            return
        }

        if (!customerId) {
            return
        }

        try {
            const [customer] = await client.get('MarketplaceServerCustomer', [String(customerId)], ['id', 'userId', 'companyName', 'displayName']);
            me.isDestroyed || !customer || (me.title = t('Entitlement') + ': ' + customerName(customer))
        } catch (e) {
            // the plain title stays
        }
    }
}

export default Neo.setupClass(EntitlementDialog);
