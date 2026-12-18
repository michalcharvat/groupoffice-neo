import PasswordField from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Password.mjs';
import TextField     from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import Button        from '../../../../../../../views/neo/src/button/Button.mjs';
import Notice        from '../../../../../../../views/neo/src/component/Notice.mjs';
import Dialog        from '../../../../../../../views/neo/src/form/Dialog.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notify, notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'marketplace');

/**
 * @summary Adds or edits a marketplace repository (classic RepositoryDialog.js): name (set by the server), URL and the
 * write-only API token (blank keeps the stored one). Register account / Log in open their windows for the entered
 * URL; logging in fills the token. Saving a new repository or a new token first asks
 * `MarketplaceRepository/validate`, so a bad URL or token is reported before the save, and warns when go/modules is
 * not writable. The server pins package, name and signing key on that save itself (Repository::pinServer()).
 *
 *     Neo.create(RepositoryDialog, {appName, windowId});              // new
 *     Neo.create(RepositoryDialog, {appName, windowId, entityId: 3}); // edit
 *
 * @class GO.community.marketplace.view.RepositoryDialog
 * @extends GO.form.Dialog
 */
class RepositoryDialog extends Dialog {
    static config = {
        className   : 'GO.community.marketplace.view.RepositoryDialog',
        entityName  : 'MarketplaceRepository',
        properties  : ['id', 'name', 'url', 'keyMismatch'],
        title       : t('Repository'),
        titleField  : 'name',
        wrapperStyle: {height: 'min(440px, 90vh)', width: 'min(640px, 100vw)'},
        generalItemDefaults: {flex: 'none'}
    }

    /**
     * True while the validate call runs: a second save waits for it
     * @member {Boolean} validating=false
     */
    validating = false

    /**
     * @summary Puts Register account and Log in at the start of the button bar.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        // the button bar is the dialog's second item; its config is not created yet
        me.items[1].items.unshift({
            module : Button,
            icon   : 'person_add',
            text   : t('Register account'),
            handler: () => me.openAccountWindow('RegisterWindow')
        }, {
            module : Button,
            icon   : 'lock_open',
            text   : t('Log in'),
            handler: () => me.openAccountWindow('LoginWindow')
        })
    }

    /**
     * @summary Shows the key-mismatch note of a loaded repository.
     * @returns {*}
     */
    onConstructed() {
        const me     = this,
              result = super.onConstructed();

        me.form.on('load', ({data}) => {
            me.loadedUrl = data?.url || null;
            me.getReference('keyMismatch').hidden = !data?.keyMismatch
        });

        return result
    }

    /**
     * @summary The key-mismatch note, name, URL and token.
     * @returns {Object[]}
     */
    createFormItems() {
        return [{
            module   : Notice,
            reference: 'keyMismatch',
            type     : 'warning',
            hidden   : true,
            text     : t("The repository's signing key changed. Re-confirm it to resume syncing.") + ' ' +
                t('Enter the API token again and save to re-confirm the new key.')
        }, {
            module         : TextField,
            name           : 'name',
            reference      : 'name',
            labelText      : t('Name'),
            labelPosition  : 'inline',
            readOnly       : true,
            clearable      : false,
            placeholderText: t('Determined automatically when validated')
        }, {
            module       : TextField,
            name         : 'url',
            reference    : 'url',
            labelText    : t('Repository URL'),
            labelPosition: 'inline',
            required     : true
        }, {
            module         : PasswordField,
            name           : 'token',
            reference      : 'token',
            labelText      : t('API token'),
            labelPosition  : 'inline',
            autoComplete   : 'off',
            placeholderText: t('Leave blank to keep unchanged')
        }]
    }

    /**
     * @summary Opens the register or login window for the entered URL; a login fills the token field.
     * @param {String} name 'RegisterWindow' or 'LoginWindow'
     * @protected
     */
    async openAccountWindow(name) {
        const me  = this,
              url = me.getReference('url').value;

        if (!url) {
            notifyError(me, new Error(t('Enter the repository URL first.')));
            return
        }

        try {
            const {default: Cls} = await (name === 'LoginWindow' ? import('./LoginWindow.mjs') : import('./RegisterWindow.mjs'));

            if (me.isDestroyed) {
                return
            }

            Neo.create(Cls, {appName: me.appName, windowId: me.windowId, url})
                .on('token', ({token}) => me.isDestroyed || (me.getReference('token').value = token))
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Validates a new repository, a new address or a new token with the server first, then saves.
     * @returns {Promise<Object|false>}
     */
    async submit() {
        const me         = this,
              tokenField = me.getReference('token'),
              token      = tokenField.value || '',
              url        = me.getReference('url').value;

        if (me.validating || !me.formReady || me.getReference('saveButton').disabled) {
            return false
        }

        // the stored token belongs to the old address: never let the server send it to a new one
        if (!me.form.isNew && !token && me.loadedUrl && url !== me.loadedUrl) {
            tokenField.error = t('Enter the API token for the new address.');
            me.onInvalid();
            return false
        }

        if (me.form.isNew || token) {
            me.validating = true;   // before the first await: a second Save must not pass
            me.setSaveDisabled(true);

            if (!await me.form.validate()) {
                if (!me.isDestroyed) {
                    me.validating = false;
                    me.setSaveDisabled(false);
                    me.onInvalid()
                }
                return false
            }

            me.isLoading = t('Please wait...');

            try {
                const response = await client.call('MarketplaceRepository/validate', {url, token});

                if (me.isDestroyed) {
                    return false
                }

                // writable go/modules is only needed to install downloads: warn, don't refuse
                response.writable || notify(me, t("Added, but this server can't auto-install modules: its go/modules folder isn't writable by the web server. Grant write access or install downloads manually."), {title: t('Repository')});
                me.getReference('name').value = response.name
            } catch (e) {
                me.isDestroyed || notifyError(me, e.message ? e : new Error(t('Invalid token or unreachable repository.')));
                me.releaseSubmit();
                return false
            }

            me.isLoading = false;
            me.setSaveDisabled(false);   // super.submit() refuses a disabled Save and disables it again at once

            // still marked as validating while the save runs: a second Save must not validate again
            try {
                return await super.submit()
            } finally {
                me.releaseSubmit()
            }
        }

        return super.submit()
    }

    /**
     * @summary Ends a submit's validation: Save works again.
     * @protected
     */
    releaseSubmit() {
        const me = this;

        if (!me.isDestroyed) {
            me.validating = false;
            me.isLoading  = false;
            me.setSaveDisabled(false)
        }
    }
}

export default Neo.setupClass(RepositoryDialog);
