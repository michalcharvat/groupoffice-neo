import FormContainer from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/Container.mjs';
import EmailField    from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Email.mjs';
import Toolbar       from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button        from '../../../../../../../views/neo/src/button/Button.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import '../../../../../../../views/neo/src/PasswordPrompt.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import Window, {headerTools} from '../../../../../../../views/neo/src/Window.mjs';

const t = translator('community', 'marketplace');

/**
 * @summary Logs in to an existing marketplace account (classic LoginWindow.js): e-mail and password, then
 * `MarketplaceRepository/login` mints a new API token for the repository URL and fires `token` {token}, which the
 * repository dialog puts into its token field. An unverified account offers to send the verification e-mail again.
 *
 *     Neo.create(LoginWindow, {appName, windowId, url}).on('token', ({token}) => tokenField.value = token)
 *
 * @class GO.community.marketplace.view.LoginWindow
 * @extends GO.Window
 */
class LoginWindow extends Window {
    static config = {
        className   : 'GO.community.marketplace.view.LoginWindow',
        modal       : true,
        headerConfig: headerTools('close'),
        title       : t('Log in'),
        wrapperStyle: {width: 'min(460px, 100vw)'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}},
        /**
         * Repository URL the account belongs to
         * @member {String} url=''
         */
        url: ''
    }

    /**
     * @summary The e-mail and password fields and the buttons.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.items = [{
            module   : FormContainer,
            reference: 'form',
            cls      : ['go-pad'],
            flex     : 'none',
            keys     : {Enter: () => me.onOk()},
            items    : [{
                module       : EmailField,
                name         : 'email',
                reference    : 'email',
                labelText    : t('E-mail'),
                labelPosition: 'inline',
                autoComplete : 'username',
                required     : true
            }, {
                // the password as typed: neo trims a text field's value
                module       : Neo.ns('GO.PasswordPromptField'),
                name         : 'password',
                reference    : 'password',
                labelText    : t('Password'),
                labelPosition: 'inline',
                autoComplete : 'current-password',
                required     : true
            }]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : [{
                module : Button,
                icon   : 'email',
                text   : t('Resend verification e-mail'),
                handler: () => me.onResend()
            }, '->', {
                module : Button,
                ui     : 'primary',
                text   : t('Log in'),
                handler: () => me.onOk()
            }]
        }]
    }

    /**
     * @summary Logs in and hands the new token to the opener; an unverified account offers the verification e-mail.
     */
    async onOk() {
        const me   = this,
              form = me.getReference('form');

        if (me.isLoading) {
            return
        }

        me.isLoading = t('Please wait...');   // before the first await: a second click must not pass

        if (!await form.validate()) {
            me.isDestroyed || (me.isLoading = false);
            return
        }

        const password = me.getReference('password'),
              params   = {url: me.url, email: me.getReference('email').value, password: password.typedValue ?? password.value};

        try {
            const response = await client.call('MarketplaceRepository/login', params);

            if (me.isDestroyed) {
                return
            }

            me.isLoading = false;

            if (response.verifyRequired) {
                const yes = await ConfirmDialog.ask({
                    appName : me.appName,
                    windowId: me.windowId,
                    title   : t('Verify your e-mail'),
                    message : t("Your account isn't verified yet. Resend the verification e-mail?")
                });

                yes && !me.isDestroyed && me.onResend();
                return
            }

            response.token && me.fire('token', {token: response.token});
            me.close()
        } catch (e) {
            if (!me.isDestroyed) {
                me.isLoading = false;
                notifyError(me, e.message ? e : new Error(t('Invalid login credentials')))
            }
        }
    }

    /**
     * @summary Sends the verification e-mail again; the answer never tells whether the account exists.
     */
    async onResend() {
        const me    = this,
              email = me.getReference('email').value;

        if (!email) {
            notifyError(me, new Error(t('Enter your e-mail address first.')));
            return
        }

        me.isLoading = t('Please wait...');

        try {
            await client.call('MarketplaceRepository/resendVerification', {url: me.url, email});

            if (!me.isDestroyed) {
                me.isLoading = false;
                ConfirmDialog.alert({
                    appName : me.appName,
                    windowId: me.windowId,
                    title   : t('Verify your e-mail'),
                    message : t('If an account exists for that e-mail, a new verification link is on its way.')
                })
            }
        } catch (e) {
            if (!me.isDestroyed) {
                me.isLoading = false;
                notifyError(me, e.message ? e : new Error(t('Could not send the e-mail.')))
            }
        }
    }
}

export default Neo.setupClass(LoginWindow);
