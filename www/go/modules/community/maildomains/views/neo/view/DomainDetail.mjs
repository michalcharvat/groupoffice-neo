import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import Button      from '../../../../../../../views/neo/src/button/Button.mjs';
import Card        from '../../../../../../../views/neo/src/detail/Card.mjs';
import {cellsHtml, nameHeaderHtml} from '../../../../../../../views/neo/src/detail/cells.mjs';
import Panel       from '../../../../../../../views/neo/src/detail/Panel.mjs';
import PropertyList from '../../../../../../../views/neo/src/detail/PropertyList.mjs';
import client      from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notify, notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import AliasDialog    from './AliasDialog.mjs';
import AliasTable     from './AliasTable.mjs';
import DnsSettingsPanel from './DnsSettingsPanel.mjs';
import DomainDialog   from './DomainDialog.mjs';
import DomainGridCard from './DomainGridCard.mjs';
import MailboxDialog  from './MailboxDialog.mjs';
import MailboxExportDialog from './MailboxExportDialog.mjs';
import MailboxTable   from './MailboxTable.mjs';
import {domainStatusHtml, loadPrincipalNames, principalName, quotaRenderer, t, usageRenderer} from './util.mjs';

/**
 * @summary Right pane: the selected domain on GO.detail.Panel (GOUI DomainDetail): owner and quota, the DNS
 * records with a DNS check, the mailboxes and the aliases. Toolbar: edit, ⋮ (export mailboxes, print, delete).
 * No links (GOUI has none); cards other modules register for MailDomain show below the aliases.
 *
 * Events: change {} (the domain was changed here), deleted {record} (GO.detail.Panel, the domain was deleted)
 * @class GO.community.maildomains.view.DomainDetail
 * @extends GO.detail.Panel
 */
class DomainDetail extends Panel {
    static config = {
        className : 'GO.community.maildomains.view.DomainDetail',
        entityName: 'MailDomain',
        hasLinks  : false,
        // quota sums, DNS state and DKIM keys change with the domain, its mailboxes and aliases
        watch     : ['MailDomain', 'MailBox', 'MailAlias']
    }

    /**
     * @summary GOUI order: the domain, DNS settings, mailboxes, aliases.
     * @returns {Object[]}
     */
    createBody() {
        let me = this;

        return [{
            module   : PropertyList,
            reference: 'header',
            header   : false
        }, {
            module   : Card,
            reference: 'dnsCard',
            title    : t('DNS Settings'),
            hidden   : true,
            tools    : [{
                module   : Button,
                icon     : 'refresh',
                reference: 'checkDnsButton',
                tooltip  : t('Check DNS'),
                disabled : true,
                handler  : () => me.onCheckDns()
            }],
            items    : [{module: DnsSettingsPanel, reference: 'dns'}]
        }, {
            module     : DomainGridCard,
            reference  : 'mailboxes',
            hidden     : true,
            title      : t('Mailboxes'),
            grid       : MailboxTable,
            recordTitle: record => record.username
        }, {
            module     : DomainGridCard,
            reference  : 'aliases',
            hidden     : true,
            title      : t('Aliases'),
            grid       : AliasTable,
            recordTitle: record => record.address
        }]
    }

    /**
     * @summary GOUI ⋮: Export above the standard items.
     * @returns {Object[]}
     */
    createMoreMenu() {
        return [{id: 'export', text: t('Export'), icon: 'import_export', handler: () => this.onExport()}, ...super.createMoreMenu()]
    }

    /**
     * @summary Wires the mailbox and alias cards and the DNS panel.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.getReference('mailboxes').on({
            add : ()         => me.openMailboxDialog(null),
            edit: ({record}) => me.openMailboxDialog(record.id)
        });

        me.getReference('aliases').on({
            add : ()         => me.openAliasDialog(null),
            edit: ({record}) => me.openAliasDialog(record.id)
        });

        me.getReference('dns').on('change', () => me.onChanged())
    }

    /**
     * @summary Makes the detail the dialog's owner: the dialog closes with the detail.
     * @param {GO.Window} dialog
     * @returns {GO.Window}
     */
    trackDialog(dialog) {
        return dialog.registerOwner(this)
    }

    /**
     * The domain was changed here (edit, DKIM, DNS check): reload it and tell the list
     * (its status column), which may not get a push
     * @returns {Promise<Object|null>}
     */
    onChanged() {
        this.fire('change', {});
        return this.reload()
    }

    /**
     * @summary Shows the domain, null: hides the cards.
     * @param {Object|null} domain
     */
    renderRecord(domain) {
        let me       = this,
            writable = (domain?.permissionLevel || 0) >= LEVEL_WRITE;

        me.getReference('checkDnsButton').disabled = !writable;
        me.getReference('dns').setDomain(domain, writable);
        me.getReference('mailboxes').setDomain(domain?.id || null);
        me.getReference('aliases').setDomain(domain?.id || null);
        ['dnsCard', 'mailboxes', 'aliases'].forEach(ref => me.getReference(ref).hidden = !domain);

        me.renderHeader();

        // the owner's name may not be known yet
        domain && loadPrincipalNames([domain.userId]).then(loaded => loaded && !me.isDestroyed && me.record === domain && me.renderHeader())
    }

    /**
     * @summary GOUI: status, domain, description; owner and quotas
     */
    renderHeader() {
        const domain = this.record;

        this.getReference('header').setHtml(domain ? nameHeaderHtml({
            avatar  : domainStatusHtml(domain),
            title   : domain.domain,
            subtitle: domain.description || null
        }) + cellsHtml([
            ['s4 pad', t('User'), principalName(domain.userId) || t('Not found')],
            ['s4 pad', t('Quota'), quotaRenderer({value: domain.totalQuota})],
            ['s4 pad', t('Used quota'), usageRenderer({value: domain.sumUsedQuota})]
        ]) : '')
    }

    /**
     * @summary Title of a print and the delete question: the domain name.
     * @param {Object} domain
     * @returns {String}
     */
    getTitle(domain) {
        return domain.domain || ''
    }

    /**
     * @summary Opens the domain dialog; a save reloads the detail.
     */
    onEdit() {
        let me = this;

        if (!me.record) {
            return
        }

        me.trackDialog(Neo.create(DomainDialog, {appName: me.appName, windowId: me.windowId, entityId: me.record.id}))
            .on('save', () => me.onChanged())
    }

    /**
     * @summary Asks the server to check the DNS records of the domain.
     */
    async onCheckDns() {
        let me     = this,
            button = me.getReference('checkDnsButton'),
            card   = me.getReference('dnsCard');

        if (!me.record || button.disabled) {
            return
        }

        button.disabled = true;
        card.isLoading  = t('Loading...');

        try {
            await client.set('MailDomain', {update: {[me.record.id]: {checkDNS: true}}});
            me.isDestroyed || notify(me, t('DNS check completed'));
            await me.onChanged()
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        } finally {
            if (!me.isDestroyed) {
                card.isLoading  = false;
                button.disabled = !me.record || (me.record.permissionLevel || 0) < LEVEL_WRITE
            }
        }
    }

    /**
     * @summary Opens the mailbox export dialog.
     */
    onExport() {
        let me = this;

        me.record && me.trackDialog(Neo.create(MailboxExportDialog, {appName: me.appName, windowId: me.windowId, domain: me.record}))
    }

    /**
     * @summary No host deletes: confirm and delete here (GO.detail.Panel deleteRecord(), fires deleted).
     */
    onDelete() {
        this.deleteRecord()
    }

    /**
     * @summary Opens the mailbox dialog of the domain.
     * @param {String|null} id null: new mailbox with the domain's default quota
     */
    openMailboxDialog(id) {
        let me = this;

        me.record && me.trackDialog(Neo.create(MailboxDialog, {
            appName : me.appName,
            windowId: me.windowId,
            domain  : me.record.domain,
            entityId: id,
            values  : {domainId: me.record.id, quota: me.record.defaultQuota || 0, active: true, autoExpunge: me.record.defaultAutoExpunge ?? '30d', fts: !!me.record.defaultFts}
        })).on('save', () => me.isDestroyed || me.getReference('mailboxes').reload())
    }

    /**
     * @summary Opens the alias dialog of the domain.
     * @param {String|null} id
     */
    openAliasDialog(id) {
        let me = this;

        me.record && me.trackDialog(Neo.create(AliasDialog, {
            appName : me.appName,
            windowId: me.windowId,
            domain  : me.record.domain,
            entityId: id,
            values  : {domainId: me.record.id, recipients: [], active: true}
        })).on('save', () => me.isDestroyed || me.getReference('aliases').reload())
    }
}

export default Neo.setupClass(DomainDetail);
