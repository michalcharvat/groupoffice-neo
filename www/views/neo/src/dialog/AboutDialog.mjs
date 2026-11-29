import DescriptionList from '../component/DescriptionList.mjs';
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
        wrapperStyle: {left: 'max(0px, calc(50vw - 240px))', top: '20vh', width: 'min(480px, 100vw)'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        }
    }

    /**
     * @summary Builds the logo, the text and the hidden usage list, then loads them.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype : 'container',
            cls   : ['go-about-body'],
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                ntype: 'component',
                cls  : ['go-about-logo'],
                flex : 'none'
            }, {
                ntype    : 'component',
                cls      : ['go-about-text'],
                flex     : 'none',
                reference: 'about'
            }, {
                ntype    : 'container',
                cls      : ['go-about-usage'],
                flex     : 'none',
                reference: 'usage',
                hidden   : true,
                items    : [{
                    ntype: 'component',
                    tag  : 'h3',
                    text : t('This instance is using')
                }, {
                    module   : DescriptionList,
                    reference: 'usageList'
                }]
            }]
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
                me.getReference('usageList').records = [
                    [t('Users'), data.users],
                    [t('Files'), data.file_storage_usage],
                    [t('Database'), data.database_usage],
                    [t('E-mail'), data.mailbox_usage],
                    [t('Total'), data.total_usage],
                    [t('Date'), data.date]
                ]
            }
        } catch (e) {
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(AboutDialog);
