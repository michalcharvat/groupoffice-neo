import GridPanel     from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import JmapStore     from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import {escapeHtml}  from '../../../../../../../views/neo/src/Format.mjs';
import MailBoxModel  from '../model/MailBox.mjs';
import {auditColumns, quotaRenderer, renderPrincipalNames, rowMenuColumn, t, usageRenderer, yesNoRenderer} from './util.mjs';

/**
 * @summary The mailboxes grid (GOUI MailboxTable): user name, description, quota, usage, active, the audit columns
 * and a ⋮ column; more rows load on scroll.
 *
 * The host filters its JmapStore (`domainId`, search), loads it and handles the ⋮ cell (`rowMenu`).
 *
 *     {module: MailboxTable, reference: 'grid'}
 *
 * @class GO.community.maildomains.view.MailboxTable
 * @extends GO.grid.GridPanel
 */
class MailboxTable extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.community.maildomains.view.MailboxTable'
         * @protected
         */
        className      : 'GO.community.maildomains.view.MailboxTable',
        notifyLoadError: true,
        stateId        : 'maildomains-mailboxes',
        columns        : [{
            dataField: 'id',
            text     : 'ID',
            cellAlign: 'right',
            width    : 80,
            hidden   : true
        }, {
            dataField: 'username',
            text     : t('Username'),
            flex     : 1,
            hideable : false,
            renderer : ({value}) => escapeHtml(value)
        }, {
            dataField: 'description',
            text     : t('Description'),
            width    : 200,
            renderer : ({value}) => escapeHtml(value)
        }, {
            dataField: 'quota',
            text     : t('Quota'),
            width    : 120,
            renderer : quotaRenderer
        }, {
            dataField: 'bytes',
            text     : t('Usage'),
            width    : 120,
            sortable : false,
            renderer : usageRenderer
        }, {
            dataField: 'active',
            text     : t('Active'),
            width    : 100,
            sortable : false,
            renderer : yesNoRenderer
        }, ...auditColumns(true), rowMenuColumn()]
    }

    /**
     * @summary Multi selection and the mailbox store: GO.grid.GridPanel reads both from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            multiSelect: true,
            store      : {
                module    : JmapStore,
                entity    : 'MailBox',
                model     : MailBoxModel,
                pageSize  : 50,
                scrollLoad: true,
                sorters   : [{property: 'username', direction: 'ASC'}]
            },
            ...config
        })
    }

    /**
     * @summary Loads the creator / modifier names after each page.
     */
    onConstructed() {
        const result = super.onConstructed(),
              names  = () => renderPrincipalNames(this, ['createdBy', 'modifiedBy']);

        this.store.on({load: names, loadMore: names});
        return result
    }
}

export default Neo.setupClass(MailboxTable);
