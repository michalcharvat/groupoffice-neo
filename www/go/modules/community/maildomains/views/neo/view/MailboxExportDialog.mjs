import Toolbar      from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button       from '../../../../../../../views/neo/src/button/Button.mjs';
import BoolCheckBox from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import client       from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {escapeHtml} from '../../../../../../../views/neo/src/Format.mjs';
import Window, {headerTools} from '../../../../../../../views/neo/src/Window.mjs';
import {t}          from './util.mjs';

/**
 * @summary CSV export of a domain's mailboxes (GOUI MailboxExportDialog), optionally with new
 * passwords. The server answers with the file; the dialog offers it as a link (a download
 * started after the request would not count as a user action).
 *
 *     Neo.create(MailboxExportDialog, {appName, windowId, domain})  // domain: MailDomain
 */
class MailboxExportDialog extends Window {
    static config = {
        className   : 'GO.community.maildomains.view.MailboxExportDialog',
        cls         : ['go-md-export'],
        modal       : true,
        headerConfig: headerTools('close'),
        resizable   : false,
        wrapperStyle: { maxWidth: '100vw', width: '640px'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * @member {Object|null} domain=null
         */
        domain: null
    }

    construct(config) {
        config.title ??= t('Export domain:') + ' ' + (config.domain?.domain || '');

        super.construct(config);

        let me = this;

        me.items = [{
            ntype : 'container',
            cls   : ['go-md-dialog-form'],
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                ntype: 'component',
                tag  : 'p',
                text : t('If you enable reset passwords then a new password will be generated and exported for each account. Warning! Existing client configuration will need to be updated after this action.')
            }, {
                module    : BoolCheckBox,
                reference : 'resetPasswords',
                valueLabel: t('Reset passwords')
            }, {
                ntype    : 'component',
                reference: 'result',
                cls      : ['go-md-export-result'],
                hidden   : true
            }]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            items : ['->', {
                module : Button,
                text   : t('Close'),
                handler: () => me.close()
            }, {
                module   : Button,
                ui       : 'primary',
                reference: 'exportButton',
                text     : t('Export'),
                handler  : () => me.export()
            }]
        }]
    }

    async export() {
        let me     = this,
            button = me.getReference('exportButton'),
            reset  = me.getReference('resetPasswords').checked;

        if (button.disabled) {
            return
        }

        button.disabled = true;
        me.showResult(`<span class="go-md-muted">${escapeHtml(t('Exporting'))}…</span>`);

        try {
            // all mailboxes of the domain (GOUI: the loaded rows only)
            const {ids} = await client.call('MailBox/query', {filter: {domainId: me.domain.id}}),
                  columns = ['username', 'email', 'name', 'active', ...reset ? ['password'] : []];

            if (!ids.length) {
                throw new Error(t("There's nothing to export"))
            }

            // without `background` the server exports at once and answers with the file (GOUI downloads it)
            const {blob} = await client.call('MailBox/export', {ids, extension: 'csv', columns});

            // a second click would reset the passwords again
            reset && !me.isDestroyed && (me.getReference('resetPasswords').checked = false);

            if (me.isDestroyed) {
                return
            }

            const url = client.apiUrl + 'download.php?blob=' + encodeURIComponent(blob.id);
            me.showResult(`<i class="go-icon">download</i> <a href="${escapeHtml(url)}" download="${escapeHtml(blob.name)}">${escapeHtml(blob.name)}</a>`)
        } catch (e) {
            me.isDestroyed || me.showResult(`<span class="go-md-error">${escapeHtml(e.message || String(e))}</span>`)
        } finally {
            me.isDestroyed || (button.disabled = false)
        }
    }

    /**
     * @param {String} html
     */
    showResult(html) {
        const result = this.getReference('result');

        result.html   = html;
        result.hidden = !html
    }
}

export default Neo.setupClass(MailboxExportDialog);
