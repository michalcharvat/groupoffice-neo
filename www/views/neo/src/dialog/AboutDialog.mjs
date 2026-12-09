import TextField       from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import {fieldset}      from '../form/fieldset.mjs';
import client          from '../jmap/Client.mjs';
import {sanitizeHtml}  from '../Format.mjs';
import {notifyError}   from '../Notify.mjs';
import {t}             from '../Translate.mjs';
import Window, {headerTools} from '../Window.mjs';

/**
 * @summary About GroupOffice (GO.dialog.AboutDialog): version, copyright and, for administrators,
 * the disk usage of the instance. Loads the legacy action `core/about` (CoreController::actionAbout()).
 *
 *     Neo.create(AboutDialog, {appName, windowId})
 * @class GO.dialog.AboutDialog
 * @extends GO.Window
 */
class AboutDialog extends Window {
    static config = {
        className   : 'GO.dialog.AboutDialog',
        cls         : ['go-about-dialog'],
        headerConfig: headerTools('close'),
        modal       : false,
        resizable   : false,
        title       : t('About GroupOffice'),
        wrapperStyle: {maxHeight: '90vh', width: 'min(480px, 100vw)'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        }
    }

    /**
     * @summary Builds the logo, the text and the hidden usage fields, then loads them.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        // the usage values as read-only fields, like the classic PlainFields
        const usageField = (reference, labelText) => ({
            module       : TextField,
            reference,
            labelText,
            labelPosition: 'inline',
            readOnly     : true,
            clearable    : false
        });

        me.items = [{
            ntype : 'container',
            cls   : ['go-about-body', 'go-fieldsets-divided'],
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [fieldset('', [{
                ntype: 'component',
                cls  : ['go-about-logo'],
                flex : 'none'
            }, {
                ntype    : 'component',
                cls      : ['go-about-text'],
                flex     : 'none',
                reference: 'about'
            }]), fieldset(t('This instance is using'), [
                usageField('users', t('Users')),
                usageField('files', t('Files')),
                usageField('database', t('Database')),
                usageField('mailbox', t('E-mail')),
                usageField('total', t('Total')),
                usageField('date', t('Date'))
            ], {reference: 'usage', hidden: true})]
        }];

        me.load()
    }

    /**
     * @summary Fills the dialog from `core/about`.
     * @protected
     */
    async load() {
        let me = this;

        try {
            const {data} = await client.legacy('core/about');

            if (me.isDestroyed) {
                return
            }

            // server HTML: a translation, the version and the newest release tag from GitHub (unescaped)
            me.getReference('about').html = sanitizeHtml(data.about);

            if (data.has_usage) {
                me.getReference('usage').hidden = false;

                for (const [reference, key] of [['users', 'users'], ['files', 'file_storage_usage'], ['database', 'database_usage'],
                    ['mailbox', 'mailbox_usage'], ['total', 'total_usage'], ['date', 'date']]) {
                    me.getReference(reference).value = String(data[key] ?? '')
                }
            }
        } catch (e) {
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(AboutDialog);
