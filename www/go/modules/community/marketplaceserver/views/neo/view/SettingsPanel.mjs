import Container     from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import PasswordField from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Password.mjs';
import Toolbar       from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button        from '../../../../../../../views/neo/src/button/Button.mjs';
import {escapeHtml}  from '../../../../../../../views/neo/src/Format.mjs';
import {fieldset}    from '../../../../../../../views/neo/src/form/fieldset.mjs';
import SelectField   from '../../../../../../../views/neo/src/form/SelectField.mjs';
import {notify, notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import SettingsPanelBase from '../../../../../../../views/neo/src/systemsettings/Panel.mjs';
import {checkField, hint, numberField, textField} from '../../../../../../../views/neo/src/systemsettings/fields.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import {STRIPE_EVENTS} from '../marketplaceserverRules.mjs';
import BranchChips   from '../form/BranchChips.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * Write-only Stripe secrets: field reference → the setting saying it is stored
 * @type {String[][]}
 */
const SECRETS = [['stripeSecretKey', 'stripeSecretConfigured', 'sk_live_…'],
    ['stripeWebhookSecret', 'stripeWebhookConfigured', 'whsec_…']];

/**
 * @summary The Settings tab (classic SettingsPanel, a go.systemsettings.Panel inside the module, not in System
 * settings): package, supported branches, self-registration, seat release days, payment gateway with the Stripe
 * fields and the trusted proxies (used together with $config['trustedProxies']), saved by the tab's own Save. The
 * Stripe secrets are write-only: the server never
 * sends them (only `stripeSecretConfigured` / `stripeWebhookConfigured`), so their fields start empty with a
 * "Configured — leave blank to keep" hint, an empty field keeps the stored secret, and a saved one is cleared again.
 * The Stripe fields (with the webhook URL and the events to subscribe) show only while Stripe is the gateway; the
 * webhook URL comes from the server (`webhookUrl`, built from the configured URL of the installation).
 * @class GO.community.marketplaceserver.view.SettingsPanel
 * @extends GO.systemsettings.Panel
 */
class SettingsPanel extends SettingsPanelBase {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.SettingsPanel'
         * @protected
         */
        className    : 'GO.community.marketplaceserver.view.SettingsPanel',
        modulePackage: 'community',
        moduleName   : 'marketplaceserver'
    }

    /**
     * A save is running
     * @member {Boolean} saving=false
     */
    saving = false

    /**
     * @summary Save on top, the settings below in a scrolling container.
     * @returns {Object[]}
     */
    createFields() {
        const me     = this,
              none   = {flex: 'none'},
              secret = ([name]) => ({
                  module       : PasswordField,
                  ...none,
                  name         : 'settings.' + name,
                  reference    : name,
                  labelPosition: 'inline',
                  labelText    : name === 'stripeSecretKey' ? t('Stripe secret key') : t('Stripe webhook signing secret'),
                  autoComplete : 'new-password'
              });

        return [{
            module: Toolbar,
            flex  : 'none',
            items : [{module: Button, reference: 'saveButton', ui: 'primary', icon: 'save', text: coreT('Save'),
                handler: () => me.onSave()}]
        }, {
            ntype : 'container',
            cls   : ['go-scroll'],
            flex  : 1,
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [
                fieldset(null, [
                    textField('packageName', t('Package'), none),
                    {module: BranchChips, ...none, name: 'settings.supportedGoBranches', labelText: t('Supported Group-Office branches')},
                    hint(t('Comma-separated list, e.g. 6.8,25,26. A module release targets one branch.'))
                ]),
                fieldset(t('Self-registration'), [
                    checkField('registrationEnabled', t('Allow self-registration'), none),
                    hint(t('When enabled, users of the Group-Office marketplace client can create an account on this server.'))
                ]),
                fieldset(t('Licensing'), [
                    numberField('seatActivityDays', t('Seat release after (days)'), {...none, minValue: 1, maxValue: 30,
                        useSpinButtons: false}),
                    hint(t('Days without a check-in after which an instance frees its seat, so staging/migration/failover release seats automatically. Kept short (1–30).'))
                ]),
                fieldset(t('Payments'), [{
                    module       : SelectField,
                    ...none,
                    name         : 'settings.paymentGateway',
                    labelText    : t('Payment gateway'),
                    labelPosition: 'inline',
                    options      : [{value: '', text: t('None (no online purchasing)')}, {value: 'stripe', text: 'Stripe'}],
                    listeners    : {change: ({value}) => me.syncGatewayFields(value)}
                }, {
                    ntype    : 'container',
                    reference: 'stripeFields',
                    ...none,
                    hidden   : true,
                    layout   : {ntype: 'vbox', align: 'stretch'},
                    items    : [...SECRETS.map(secret), {
                        ntype    : 'component',
                        reference: 'webhookHint',
                        flex     : 'none',
                        cls      : ['go-field-hint']
                    }]
                }]),
                fieldset(t('Security'), [
                    textField('trustedProxies', t('Trusted proxy IPs'), none),
                    hint(t('Reverse proxies allowed to set X-Forwarded-For: IP addresses or ranges (10.0.0.0/8), separated by commas. Proxies in $config[\'trustedProxies\'] in config.php are trusted too. Leave empty unless this server is behind a proxy, otherwise the rate limiter uses the direct connection IP.'))
                ])
            ]
        }]
    }

    /**
     * @summary After the load: the gateway's fields and the secrets' hints.
     * @param {Object} module
     * @protected
     */
    async onSettingsLoad(module) {
        await super.onSettingsLoad(module);
        this.syncSecrets(module?.settings)
    }

    /**
     * @summary Shows the Stripe fields while Stripe is the gateway.
     * @param {String|null} gateway
     */
    syncGatewayFields(gateway) {
        const fields = this.getReference('stripeFields');
        fields && (fields.hidden = gateway !== 'stripe')
    }

    /**
     * @summary The secret fields' hints from the stored state: "Configured — leave blank to keep" or an example.
     * @param {Object|null} settings
     */
    syncSecrets(settings) {
        const me = this;

        me.syncGatewayFields(settings?.paymentGateway);
        me.getReference('webhookHint')?.set({
            html: escapeHtml(t('Set the Stripe webhook endpoint to this URL:')) + '<br><code>' +
                escapeHtml(settings?.webhookUrl || '') + '</code><br>' +
                escapeHtml(t('Subscribe it to these events:')) + '<br><code>' +
                STRIPE_EVENTS.map(escapeHtml).join('<br>') + '</code>'
        });
        SECRETS.forEach(([name, flag, example]) => {
            const field = me.getReference(name);
            field && (field.placeholderText = settings?.[flag] ? t('Configured — leave blank to keep') : example)
        })
    }

    /**
     * @summary Save (classic onSave()): validates and saves the changed settings; a refused save is reported (the
     * fields show the server's errors), a saved one says so and the secret fields are empty again with their new hints.
     * @returns {Promise<void>}
     */
    async onSave() {
        const me = this;

        if (me.saving || !me.currentId) {
            return
        }

        me.saving = true;
        me.getReference('saveButton').disabled = true;

        try {
            const saved = await me.validate() && await me.save();

            // core keeps the submitted values: a typed secret must not stay in memory
            SECRETS.forEach(([name]) => delete me.saved[name]);

            if (saved && !me.isDestroyed) {
                me.syncSecrets(me.entityData?.settings);
                notify(me, t('Saved'), {title: t('Marketplace server')})
            }
        } finally {
            if (!me.isDestroyed) {
                me.saving = false;
                me.getReference('saveButton').disabled = false
            }
        }
    }

    /**
     * @summary Loads the settings; a failed load (core answers null after its loaderror) rejects, so the tab loads
     * again when it is opened next.
     * @returns {Promise<Object>}
     */
    async load() {
        const result = await super.load();

        if (result === null && !this.isDestroyed) {
            throw new Error('Settings not loaded')
        }

        return result
    }

    /**
     * @summary Shows a failed load or save (in System settings the dialog does).
     */
    onConstructed() {
        super.onConstructed();

        const me = this;

        me.on({
            loaderror: ({error}) => notifyError(me, error),
            saveerror: ({error}) => notifyError(me, error)
        })
    }
}

export default Neo.setupClass(SettingsPanel);
