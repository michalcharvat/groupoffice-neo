import Toolbar      from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import SplitButton  from '../../../../../../../views/neo/src/button/SplitButton.mjs';
import SearchButton from '../../../../../../../views/neo/src/toolbar/SearchButton.mjs';
import BoolCheckBox from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import {selectRow}  from '../../../../../../../views/neo/src/grid/selectRow.mjs';
import client       from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {escapeHtml} from '../../../../../../../views/neo/src/Format.mjs';
import ModulePanel from '../../../../../../../views/neo/src/modules/ModulePanel.mjs';
import DomainDetail from './DomainDetail.mjs';
import DomainDialog from './DomainDialog.mjs';
import DomainTable  from './DomainTable.mjs';
import {t} from './util.mjs';

/**
 * @summary Mail domains main panel (GOUI MainPanel): the domains (with "show inactive", the
 * server's PTR status, search, add) | the selected domain's detail. GOUI uses
 * west + center; here the list is the center and the detail the east panel, the
 * west panel stays hidden. A phone shows the list, then the detail.
 */
class Main extends ModulePanel {
    static config = {
        className: 'GO.community.maildomains.view.Main',
        cls      : ['go-maildomains'],
        // GOUI state ids ("maildomains-…")
        stateName: 'maildomains',
        /**
         * Route prefix, set by the shell (GO.view.MainView)
         * @member {String|null} moduleName=null
         */
        moduleName: null
    }

    /**
     * Open dialogs: closing the module closes them too
     * @member {Set<GO.Window>} dialogs
     */
    dialogs = new Set()

    createWest() {
        return {ntype: 'container', hidden: true}
    }

    /**
     * @summary Builds the center grid of the mail domains.
     */
    createCenter() {
        return {
            ntype : 'container',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                cls   : ['go-bg-mid', 'go-border-bottom'],
                flex  : 'none',
                items : [{
                    module    : BoolCheckBox,
                    reference : 'showInactive',
                    valueLabel: t('Show inactive'),
                    flex      : 'none',
                    listeners : {change: ({value}) => this.onShowInactive(value)}
                }, '->', {
                    ntype    : 'component',
                    reference: 'ptrStatus',
                    cls      : ['go-md-ptr'],
                    flex     : 'none',
                    html     : ''
                }, {
                    module   : SearchButton,
                    listeners: {search: ({text}) => this.onSearch(text)}
                }, {
                    module   : SplitButton,
                    icon     : 'add',
                    text     : t('Add'),
                    reference: 'addButton',
                    handler  : 'up.onAdd'
                }]
            }, {
                module   : DomainTable,
                reference: 'grid',
                flex     : 1,
                // the domain over its description (the table shows only the domain)
                phoneList: {tile: domain => ({leading: 'dns', title: domain.domain, subtitle: domain.description})}
            }]
        }
    }

    createEast() {
        return {
            module   : DomainDetail,
            reference: 'detail'
        }
    }

    destroy(...args) {
        // the grid destroys its MailDomain store
        this.dialogs.forEach(dialog => dialog.isDestroyed || dialog.close());
        super.destroy(...args)
    }

    /**
     * @summary Wires the grid to the detail (selection, route, reload after changes) and loads the domains and the PTR
     * status.
     */
    onConstructed() {
        super.onConstructed();

        let me     = this,
            grid   = me.getReference('grid'),
            store  = grid.store,
            detail = me.getReference('detail');

        me.setWestHidden(true);

        grid.view.selectionModel.on('selectionChange', me.onSelectionChange, me);
        // a click on the selected row shows it again (a phone after "close")
        const showAgain = ({record}) => record && record.id === detail.record?.id && me.activatePanel('east');
        // a tap on the phone list too
        grid.on({rowClick: showAgain, phoneTap: showAgain});
        grid.on('rowDoubleClick', ({record}) => record && me.openDialog(record.id));

        store.on('load', me.onDomainsLoad, me);

        // GOUI createCenter(): back to the list on a phone
        detail.getReference('toolbar').insert(0, me.showCenterButton());
        detail.on('change', () => store.load({keepCount: true}).catch(() => {}));
        detail.on('deleted', () => {
            me.activatePanel('center');
            me.moduleName && Neo.Main.setRoute({value: me.moduleName, windowId: me.windowId});
            store.load().catch(() => {})
        });

        store.load().catch(() => {}); // loadError shows it
        me.checkPtr()
    }

    /**
     * GOUI: the PTR records of the mail server's IPs (MailDomain/checkPtr)
     */
    async checkPtr() {
        let me = this,
            html;

        try {
            const response = await client.call('MailDomain/checkPtr', {}),
                  results  = Array.isArray(response) ? response : Object.values(response || {}),
                  ok       = results.every(rr => rr.status === 'SUCCESS');

            html = ok
                ? `<i class="go-icon go-md-success">check</i> ${escapeHtml(t('PTR OK'))}`
                : `<i class="go-icon go-md-warning">warning</i> ${escapeHtml(t('PTR error'))} (${escapeHtml(results.map(rr => rr.ip).join(' '))})`
        } catch (e) {
            html = `<i class="go-icon go-md-warning" title="${escapeHtml(e.message || String(e))}">warning</i> ${escapeHtml(t('PTR error'))}`
        }

        me.isDestroyed || (me.getReference('ptrStatus').html = html)
    }

    /**
     * @summary The detail loads the domain by id (with its mailboxes and aliases), also for a row of the grid.
     * @param {Object|null} domain
     */
    showInDetail(domain) {
        domain ? this.fetchIntoDetail(domain.id) : this.getReference('detail').load(null)
    }

    /**
     * @summary A domain picked in the grid: loaded in the detail, its route in the address.
     * @param {Object} data
     */
    onSelectionChange({records}) {
        let me     = this,
            domain = records[0] || null;

        if (!domain) {
            return
        }

        me.pendingRecordId = null;
        me.activatePanel('east');
        me.showInDetail(domain);
        me.setRecordRoute(domain.id)
    }

    /**
     * @summary Selects the pending (deep link, new) or the shown domain again once it is in the loaded rows.
     * @protected
     */
    onDomainsLoad() {
        let me = this;

        if (me.isDestroyed) {
            return
        }

        const grid = me.getReference('grid'),
              id   = me.pendingRecordId || me.getReference('detail').record?.id;

        me.pendingRecordId = null;
        id && grid.store.get(id) && selectRow(grid, id)
    }

    onShowInactive(checked) {
        this.getReference('grid').store.setFilter({active: checked ? undefined : true}).catch(() => {})
    }

    onSearch(text) {
        this.getReference('grid').store.setFilter({text: text || undefined}).catch(() => {})
    }

    onAdd() {
        this.openDialog(null)
    }

    /**
     * @summary Opens the domain dialog; a new domain is shown and selected once the grid loads it.
     * @param {String|null} id null: new domain owned by the user
     */
    openDialog(id) {
        let me = this;

        me.dialogs.forEach(d => d.isDestroyed && me.dialogs.delete(d));

        const dialog = Neo.create(DomainDialog, {
            appName : me.appName,
            windowId: me.windowId,
            entityId: id,
            values  : {userId: client.user?.id, active: true, transport: 'virtual', defaultQuota: 0, totalQuota: 0,
                       maxAliases: 0, maxMailboxes: 0, backupMx: false}
        });

        me.dialogs.add(dialog);

        dialog.on('save', ({data, isNew}) => {
            if (me.isDestroyed) {
                return
            }

            if (isNew) {
                me.showRecord(String(data.id));
                me.getReference('grid').store.load().catch(() => {})
            } else {
                me.getReference('detail').onChanged()
            }
        })
    }
}

export default Neo.setupClass(Main);
