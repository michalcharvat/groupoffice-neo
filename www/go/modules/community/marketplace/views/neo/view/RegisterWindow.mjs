import FormContainer from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/Container.mjs';
import EmailField    from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Email.mjs';
import TextField     from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import Toolbar       from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button        from '../../../../../../../views/neo/src/button/Button.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import '../../../../../../../views/neo/src/PasswordPrompt.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import Window, {headerTools} from '../../../../../../../views/neo/src/Window.mjs';

const t = translator('community', 'marketplace');

/** shortest password the marketplace server accepts (classic minLength) */
const MIN_PASSWORD = 10;

/**
 * @summary Registers a marketplace account (classic RegisterWindow.js): name, e-mail, password and company go to
 * `MarketplaceRepository/register` for the repository URL. No token comes back by design (it would tell whether the
 * account existed): the user verifies the e-mail and then logs in, which fills the repository dialog's token.
 *
 *     Neo.create(RegisterWindow, {appName, windowId, url})
 *
 * @class GO.marketplace.view.RegisterWindow
 * @extends GO.Window
 */
class RegisterWindow extends Window {
    static config = {
        className   : 'GO.marketplace.view.RegisterWindow',
        modal       : true,
        headerConfig: headerTools('close'),
        title       : t('Register account'),
        wrapperStyle: {width: 'min(460px, 100vw)'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}},
        /**
         * Repository URL to register at
         * @member {String} url=''
         */
        url: ''
    }

    /**
     * @summary The account fields and the button.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me     = this,
              inline = {labelPosition: 'inline'};

        me.items = [{
            module   : FormContainer,
            reference: 'form',
            cls      : ['go-pad'],
            flex     : 'none',
            keys     : {Enter: () => me.onOk()},
            items    : [
                {module: TextField,  name: 'name',  reference: 'name',  labelText: t('Name'),   required: true, ...inline},
                {module: EmailField, name: 'email', reference: 'email', labelText: t('E-mail'), required: true, autoComplete: 'username', ...inline},
                {
                    // the password as typed: neo trims a text field's value
                    module      : Neo.ns('GO.PasswordPromptField'),
                    name        : 'password',
                    reference   : 'password',
                    labelText   : t('Password'),
                    autoComplete: 'new-password',
                    required    : true,
                    minLength   : MIN_PASSWORD,
                    ...inline
                },
                {module: TextField, name: 'companyName', reference: 'companyName', labelText: t('Company'), ...inline}
            ]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {
                module : Button,
                ui     : 'primary',
                text   : t('Register account'),
                handler: () => me.onOk()
            }]
        }]
    }

    /**
     * @summary Registers the account and tells the user to verify the e-mail.
     */
    async onOk() {
        const me   = this,
              form = me.getReference('form'),
              ref  = name => me.getReference(name);

        if (me.isLoading || !await form.validate()) {
            return
        }

        const password = ref('password');

        me.isLoading = t('Please wait...');

        try {
            await client.call('MarketplaceRepository/register', {
                url        : me.url,
                email      : ref('email').value,
                name       : ref('name').value,
                password   : password.typedValue ?? password.value,
                companyName: ref('companyName').value || ''
            });

            if (me.isDestroyed) {
                return
            }

            me.isLoading = false;
            await ConfirmDialog.alert({
                appName : me.appName,
                windowId: me.windowId,
                title   : t('Register account'),
                message : t('Check your e-mail to verify your account, then sign in to connect this repository.')
            });
            me.isDestroyed || me.close()
        } catch (e) {
            if (!me.isDestroyed) {
                me.isLoading = false;
                notifyError(me, e.message ? e : new Error(t('Registration failed')))
            }
        }
    }
}

export default Neo.setupClass(RegisterWindow);
