import Container    from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar      from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button       from '../../../../../../../views/neo/src/button/Button.mjs';
import SearchButton from '../../../../../../../views/neo/src/toolbar/SearchButton.mjs';
import GridPanel         from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import MultiSelectToolbar from '../../../../../../../views/neo/src/grid/MultiSelectToolbar.mjs';
import MenuList     from '../../../../../../../views/neo/src/menu/List.mjs';
import {destroyEntities} from '../../../../../../../views/neo/src/data/destroyEntities.mjs';
import {t} from './util.mjs';

/**
 * @summary A card of the domain detail with the domain's mailboxes or aliases (GOUI
 * DomainDetail createMailboxesTab / createAliasTab): title, search, add, the grid
 * (MailboxTable, AliasTable) with a ⋮ menu per row (edit, delete), several rows
 * deleted at once (MultiSelectToolbar).
 *
 * Events: add {}, edit {record}
 */
class DomainGridCard extends Container {
    static config = {
        className: 'GO.community.maildomains.view.DomainGridCard',
        baseCls  : ['go-md-grid-card', 'go-card', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * @member {String} title=''
         */
        title: '',
        /**
         * The grid class, e.g. GO.community.maildomains.view.MailboxTable (its store, columns and ⋮ column)
         * @member {GO.grid.GridPanel|null} grid=null
         */
        grid: null,
        /**
         * (record) => text for the delete question
         * @member {Function} recordTitle
         */
        recordTitle: record => record.id
    }

    /**
     * @member {String|null} domainId=null
     */
    domainId = null

    /**
     * @summary Builds the toolbar and the grid of the card.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype : 'container',
            flex  : 'none',
            cls   : ['go-mstb-host'],
            items : [{
                module: Toolbar,
                cls   : ['go-border-bottom'],
                items : [{
                    ntype: 'component',
                    tag  : 'h3',
                    cls  : ['go-toolbar-heading'],
                    text : me.title
                }, '->', {
                    module   : SearchButton,
                    listeners: {search: ({text}) => me.onSearch(text)}
                }, {
                    module   : Button,
                    icon     : 'add',
                    ui       : 'primary',
                    reference: 'addButton',
                    text     : t('Add'),
                    disabled : true,
                    handler  : () => me.fire('add', {})
                }]
            }, {
                module   : MultiSelectToolbar,
                reference: 'multiSelectToolbar',
                gridRef  : 'grid',
                items    : [{
                    module : Button,
                    icon   : 'delete',
                    tooltip: t('Delete'),
                    handler: () => me.deleteRecords(me.getReference('grid').getSelectedRecords())
                }]
            }]
        }, {
            module   : me.grid,
            reference: 'grid',
            cls      : ['go-md-grid'],
            flex     : 'none',
            height   : GridPanel.CHROME_HEIGHT // sized to the rows on load
        }, {
            ntype    : 'component',
            reference: 'empty',
            cls      : ['go-empty'],
            flex     : 'none',
            hidden   : true,
            text     : t('No items to display')
        }]
    }

    /**
     * @summary Sizes the grid to its rows on load, opens the dialog on a double click and the ⋮ menu on its cell.
     */
    onConstructed() {
        super.onConstructed();

        let me    = this,
            grid  = me.getReference('grid'),
            store = grid.store;


        store.on({load: me.onStoreLoad, loadMore: me.onStoreLoad, scope: me});

        grid.on({
            rowDoubleClick: ({record}) => record && me.fire('edit', {record}),
            cellClick     : ({data, dataField, record}) => {
                dataField === 'rowMenu' && record && me.showRowMenu(record, data.currentTarget)
            }
        })
    }

    /**
     * Shows the records of a domain, null: none
     * @param {String|null} domainId
     */
    setDomain(domainId) {
        let me    = this,
            store = me.getReference('grid').store;

        me.getReference('addButton').disabled = !domainId;

        if (me.domainId === domainId) {
            return
        }

        me.domainId = domainId;
        me.getReference('grid').view.selectionModel.clear?.();

        if (domainId) {
            store.setFilter({domainId}).catch(() => {}) // loadError shows it
        } else {
            store.jmapFilter = {};
            store.isLoaded   = false;
            store.data       = []
        }
    }

    /**
     * Reloads the rows (after a dialog saved: push may not be running)
     */
    reload() {
        this.domainId && this.getReference('grid').store.load({keepCount: true}).catch(() => {}) // loadError shows it
    }

    onSearch(text) {
        this.domainId && this.getReference('grid').store.setFilter({text: text || undefined}).catch(() => {})
    }

    /**
     * @summary Fits the grid to its rows; none: "No items to display" below the header.
     * @protected
     */
    onStoreLoad() {
        let me    = this,
            grid  = me.getReference('grid'),
            count = grid.store.count;

        // empty: just the header, "No items to display" below it
        grid.fitToRows(count);
        me.getReference('empty').hidden = count > 0
    }

    /**
     * @param {Object} record
     * @param {String} target DOM id of the cell
     */
    showRowMenu(record, target) {
        let me = this;

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target,
            items   : [{
                text   : t('Edit'),
                icon   : 'edit',
                handler: () => me.fire('edit', {record})
            }, {
                text   : t('Delete'),
                icon   : 'delete',
                handler: () => me.deleteRecords([record])
            }]
        })
    }

    /**
     * @summary Deletes the records; also when the server refuses some (destroyEntities() lists them) the grid
     * drops its selection and reloads.
     * @param {Object[]} records
     */
    async deleteRecords(records) {
        let me = this;

        // the question and the refused list name a record by recordTitle
        if (!await destroyEntities(me, me.getReference('grid').store.entity, records.map(record => ({id: record.id, title: me.recordTitle(record)})), {displayField: 'title'}) || me.isDestroyed) {
            return
        }

        me.getReference('grid').view.selectionModel.clear?.();
        me.getReference('grid').store.load().catch(() => {}) // loadError shows it
    }
}

export default Neo.setupClass(DomainGridCard);
