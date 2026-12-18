import GridPanel       from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import JmapStore       from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import {escapeHtml}    from '../../../../../../../views/neo/src/Format.mjs';
import MailDomainModel from '../model/MailDomain.mjs';
import {dateRenderer, domainStatusHtml, principalRenderer, quotaRenderer, renderPrincipalNames, t, usageRenderer,
        yesNoRenderer} from './util.mjs';

/**
 * @summary The mail domains grid (GOUI DomainTable): domain, owner, quotas, flags, the audit columns and the DNS
 * status; active domains only until the host lifts the `active` filter, more rows load on scroll.
 *
 * The host filters (`active`, search) and loads its JmapStore.
 *
 *     {module: DomainTable, reference: 'grid', flex: 1}
 *
 * @class GO.community.maildomains.view.DomainTable
 * @extends GO.grid.GridPanel
 */
class DomainTable extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.community.maildomains.view.DomainTable'
         * @protected
         */
        className      : 'GO.community.maildomains.view.DomainTable',
        notifyLoadError: true,
        // GOUI DomainTable columns; right click on the header shows/hides them
        stateId: 'maildomains-table',
        columns: [{
            dataField: 'id',
            text     : 'ID',
            cellAlign: 'right',
            width    : 80,
            hidden   : true
        }, {
            dataField: 'domain',
            text     : t('Domain'),
            flex     : 1,
            hideable : false,
            renderer : ({value}) => escapeHtml(value)
        }, {
            dataField: 'userId',
            stateKey : 'owner',
            text     : t('Owner'),
            width    : 200,
            hidden   : true,
            sortable : false,
            renderer : principalRenderer
        }, {
            dataField: 'description',
            text     : t('Description'),
            width    : 200,
            hidden   : true,
            renderer : ({value}) => escapeHtml(value)
        }, {
            dataField: 'totalQuota',
            text     : t('Quota'),
            width    : 100,
            hidden   : true,
            sortable : false,
            renderer : quotaRenderer
        }, {
            dataField: 'sumUsedQuota',
            text     : t('Used quota'),
            width    : 100,
            hidden   : true,
            sortable : false,
            renderer : usageRenderer
        }, {
            dataField: 'sumUsage',
            text     : t('Usage'),
            width    : 100,
            hidden   : true,
            sortable : false,
            renderer : usageRenderer
        }, {
            dataField: 'active',
            text     : t('Active'),
            width    : 100,
            hidden   : true,
            sortable : false,
            renderer : yesNoRenderer
        }, {
            dataField: 'backupMx',
            text     : t('Backup MX'),
            width    : 100,
            hidden   : true,
            sortable : false,
            renderer : yesNoRenderer
        }, {
            dataField: 'createdAt',
            text     : t('Created at'),
            cellAlign: 'right',
            width    : 150,
            hidden   : true,
            renderer : dateRenderer
        }, {
            dataField: 'createdBy',
            stateKey : 'creator',
            text     : t('Created by'),
            width    : 160,
            hidden   : true,
            renderer : principalRenderer
        }, {
            dataField: 'modifiedAt',
            text     : t('Modified at'),
            cellAlign: 'right',
            width    : 150,
            hidden   : true,
            renderer : dateRenderer
        }, {
            dataField: 'modifiedBy',
            stateKey : 'modifier',
            text     : t('Modified by'),
            width    : 160,
            hidden   : true,
            renderer : principalRenderer
        }, {
            // GOUI: the status column is "mxStatus" and shows the overall state
            dataField: 'mxStatus',
            text     : t('Status'),
            cellAlign: 'center',
            width    : 80,
            sortable : false,
            renderer : ({record}) => domainStatusHtml(record)
        }]
    }

    /**
     * @summary The domain store: GO.grid.GridPanel reads it from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            store: {
                module    : JmapStore,
                entity    : 'MailDomain',
                model     : MailDomainModel,
                pageSize  : 40,
                scrollLoad: true,
                // GOUI: inactive domains only with "show inactive"
                jmapFilter: {active: true},
                // GO sorts creator/modifier by name
                serverSortProperties: {createdBy: 'creator', modifiedBy: 'modifier'},
                sorters   : [{property: 'domain', direction: 'ASC'}],
                properties: ['id', 'domain', 'description', 'userId', 'active', 'backupMx', 'mxStatus', 'dmarcStatus',
                             'spfStatus', 'dkim', 'totalQuota', 'sumUsedQuota', 'sumUsage', 'createdAt', 'createdBy',
                             'modifiedAt', 'modifiedBy', 'permissionLevel']
            },
            ...config
        })
    }

    /**
     * @summary Loads the owner / creator / modifier names after each page.
     */
    onConstructed() {
        const result = super.onConstructed(),
              names  = () => renderPrincipalNames(this, ['userId', 'createdBy', 'modifiedBy']);

        this.store.on({load: names, loadMore: names});
        return result
    }
}

export default Neo.setupClass(DomainTable);
