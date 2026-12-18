import GridPanel      from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import JmapStore      from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import {escapeHtml}   from '../../../../../../../views/neo/src/Format.mjs';
import MailAliasModel from '../model/MailAlias.mjs';
import {auditColumns, renderPrincipalNames, rowMenuColumn, t, yesNoRenderer} from './util.mjs';

/**
 * @summary The aliases grid (GOUI AliasTable): address ("*@example.com" for the catch all), recipients, the audit
 * columns, active and a ⋮ column; more rows load on scroll.
 *
 * The host filters its JmapStore (`domainId`, search), loads it and handles the ⋮ cell (`rowMenu`).
 *
 *     {module: AliasTable, reference: 'grid'}
 *
 * @class GO.community.maildomains.view.AliasTable
 * @extends GO.grid.GridPanel
 */
class AliasTable extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.community.maildomains.view.AliasTable'
         * @protected
         */
        className      : 'GO.community.maildomains.view.AliasTable',
        notifyLoadError: true,
        stateId        : 'maildomains-aliases',
        columns        : [{
            dataField: 'id',
            text     : 'ID',
            cellAlign: 'right',
            width    : 80,
            hidden   : true
        }, {
            dataField: 'address',
            text     : t('Address'),
            flex     : 1,
            hideable : false,
            // "@example.com" is the catch all
            renderer : ({value}) => escapeHtml(value?.charAt(0) === '@' ? '*' + value : value)
        }, {
            dataField: 'recipients',
            text     : t('Goto'),
            flex     : 1,
            sortable : false,
            renderer : ({value}) => escapeHtml((value || []).join(', '))
        }, ...auditColumns(false), {
            dataField: 'active',
            text     : t('Active'),
            width    : 100,
            sortable : false,
            renderer : yesNoRenderer
        }, rowMenuColumn()]
    }

    /**
     * @summary Multi selection and the alias store: GO.grid.GridPanel reads both from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            multiSelect: true,
            store      : {
                module    : JmapStore,
                entity    : 'MailAlias',
                model     : MailAliasModel,
                pageSize  : 50,
                scrollLoad: true,
                sorters   : [{property: 'address', direction: 'ASC'}]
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

export default Neo.setupClass(AliasTable);
