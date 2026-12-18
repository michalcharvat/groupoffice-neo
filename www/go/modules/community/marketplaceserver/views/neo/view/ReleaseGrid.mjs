import Button       from '../../../../../../../views/neo/src/button/Button.mjs';
import {escapeHtml} from '../../../../../../../views/neo/src/Format.mjs';
import EntityList   from '../../../../../../../views/neo/src/grid/EntityList.mjs';
import GridPanel    from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import {flagHtml}   from '../marketplaceserverRules.mjs';
import {ReleaseModel} from '../model/models.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary The Releases tab (classic ReleaseGrid): one row per module and branch (the latest build) until "Latest
 * version only" is switched off ("Show all versions"), newest first, search, Add (GO.community.marketplaceserver.view.ReleaseDialog,
 * published now), double click / row ⋮ Edit, Delete and "Release new version" (a new release with the row's module and
 * branch). Loads when the main view asks (load()).
 * @class GO.community.marketplaceserver.view.ReleaseGrid
 * @extends GO.grid.EntityList
 */
class ReleaseGrid extends EntityList {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.ReleaseGrid'
         * @protected
         */
        className: 'GO.community.marketplaceserver.view.ReleaseGrid',
        mayAdd   : true
    }

    /**
     * @summary The latest toggle, the grid and its store.
     * @param {Object} config
     */
    construct(config) {
        const me = this;

        super.construct({
            ...config,
            toolbar  : {batchEdit: false},
            tbarStart: [{
                module      : Button,
                reference   : 'latestToggle',
                text        : t('Latest version only'),
                enableToggle: true,
                pressed     : true,
                handler     : () => me.setLatest(me.getReference('latestToggle').pressed)
            }],
            grid: {
                stateId           : 'community-marketplaceserver-release-grid',
                navigateOnRowClick: false,
                autoExpandColumn  : 'moduleName',
                emptyIcon         : 'store',
                emptyText         : t('No releases yet. Upload a module package to publish a version.'),
                entityActions     : {
                    dialog      : () => import('./ReleaseDialog.mjs'),
                    displayField: 'version',
                    rowMenuItems: (record, {edit, delete: del}) => [{
                        text   : t('Release new version'),
                        icon   : 'add',
                        handler: () => me.getGrid().openDialog({values: {productId: record.productId, goVersion: record.goVersion}})
                    }, edit, {separator: true}, del]
                },
                store: {
                    entity    : 'MarketplaceServerRelease',
                    model     : ReleaseModel,
                    properties: ['id', 'productId', 'moduleName', 'version', 'goVersion', 'publishedAt', 'active',
                        'permissionLevel'],
                    relations : ['product'],
                    jmapFilter: {latest: true},
                    jmapSort  : [{property: 'publishedAt', isAscending: false}]
                },
                columns: [{
                    dataField: 'moduleName',
                    text     : t('Module'),
                    width    : 200,
                    renderer : ({value, record}) => escapeHtml(record.product?.title || value || '')
                }, {
                    dataField: 'version',
                    text     : t('Version'),
                    width    : 110,
                    renderer : ({value}) => escapeHtml(value)
                }, {
                    dataField: 'goVersion',
                    text     : t('Group-Office branch'),
                    width    : 130,
                    renderer : ({value}) => escapeHtml(value)
                }, {
                    dataField: 'publishedAt',
                    text     : t('Published at'),
                    width    : 140,
                    type     : 'datecolumn'
                }, {
                    dataField: 'active',
                    text     : t('Active'),
                    width    : 70,
                    cellAlign: 'center',
                    sortable : false,
                    renderer : ({value}) => flagHtml(value)
                }, GridPanel.rowMenuColumn()]
            }
        })
    }

    /**
     * @summary The latest build per module and branch only, or every version; the button names the state.
     * @param {Boolean} latest
     */
    setLatest(latest) {
        const me = this;

        me.getReference('latestToggle').text = latest ? t('Latest version only') : t('Show all versions');
        me.getGrid().store.setFilter({latest})
    }

    /**
     * @summary Loads the rows (the main view calls it when the tab opens).
     * @returns {Promise<*>}
     */
    load() {
        return this.getGrid().store.load()
    }
}

export default Neo.setupClass(ReleaseGrid);
