import Button    from '../button/Button.mjs';
import JmapStore from '../data/JmapStore.mjs';
import Card      from '../detail/Card.mjs';
import GridPanel from '../grid/GridPanel.mjs';
import MenuList  from '../menu/List.mjs';
import {notifyError} from '../Notify.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary Base of the link cards of a detail view: a GO.detail.Card around a GO.grid.GridPanel of the items
 * linked to the shown entity (ExtJS go.links.DetailPanel and the module grids of linkDetailCards, e.g. TaskLinkDetail
 * extends TaskGrid). Hidden while there are none; the title carries the count of all (ExtJS badge).
 *
 * 5 rows at first and "Show more..." below them (ExtJS `limit: 5`, show-more), a row click opens the item, the ⋮
 * of each row (an actionColumn) shows menuItems(): Edit, Unlink, Open by default. "Add" in the title row with `onAdd`.
 *
 * A subclass names the grid in gridConfig() (columns, store entity and properties, a grid class such as a module's
 * TaskGrid) and the store filter of the shown entity in linkFilter(), and implements the row actions it offers:
 *
 *     class JobLinkCard extends LinkGridCard {
 *         gridConfig() {
 *             return {columns: [{dataField: 'name', text: t('Name')}], store: {entity: 'AmdPmsJob', properties: ['id', 'name']}}
 *         }
 *         linkFilter({entity, entityId}) {return {link: {entity, id: entityId}}}
 *         openRecord(record) {openEntity(this, 'AmdPmsJob', record.id)}
 *     }
 *
 * The grid's store loads the entity of gridConfig().store (a JmapStore, created here when the config has no module);
 * it reloads on changes of the card's `watch` entities. GO.links.DetailPanel is the subclass over the core Link entity.
 * @class GO.links.LinkGridCard
 * @extends GO.detail.Card
 */
class LinkGridCard extends Card {
    static config = {
        /**
         * @member {String} className='GO.links.LinkGridCard'
         * @protected
         */
        className: 'GO.links.LinkGridCard',
        cls      : ['go-link-detail', 'go-link-grid-card'],
        hidden   : true,
        /**
         * Rows of the first load and of each "Show more..." (ExtJS go.links.DetailPanel limit)
         * @member {Number} pageSize=5
         */
        pageSize: 5,
        /**
         * Optional "Add" button: (card, {entity, entityId, record}) => void, e.g. a new linked item (the module's linkWindow)
         * @member {Function|null} onAdd=null
         */
        onAdd: null
    }

    /**
     * Title without the count
     * @member {String} baseTitle=''
     */
    baseTitle = ''

    /**
     * @summary The grid of gridConfig() with paging, row click and the row ⋮.
     * @returns {Object[]}
     */
    createBody() {
        let me                       = this,
            {columns = [], store = {}, ...grid} = me.gridConfig();

        return [{
            module            : GridPanel,
            hideHeaders       : true,
            emptyText         : null,
            ...grid,
            reference         : 'grid',
            hidden            : true,
            autoHeight        : true,
            showMore          : true,
            navigateOnRowClick: true,
            multiSelect       : false,
            store             : {
                module    : JmapStore,
                ...store,
                pageSize  : me.pageSize,
                scrollLoad: true,
                // the card reloads it on the changes of its `watch` entities (Card)
                watch     : []
            },
            columns: [...columns, GridPanel.actionColumn({
                icon     : 'more_vert',
                title    : t('More options'),
                dataField: 'linkMenu',
                handler  : (record, grid, buttonId) => me.showMenu(record, buttonId)
            })]
        }]
    }

    /**
     * @summary The grid: columns, store ({entity, properties, sorters, relations, model}) and other GridPanel
     * configs (a `module` such as a module's grid class, groupBy, rowLines…).
     * @returns {Object}
     */
    gridConfig() {
        return {}
    }

    /**
     * @summary The store filter of the items linked to the shown entity.
     * @param {Object} current {entity, entityId, record}
     * @returns {Object}
     */
    linkFilter(current) {
        return {}
    }

    /**
     * @summary The Add button with `onAdd`.
     * @returns {Object[]} the Add button with `onAdd`
     */
    createTools() {
        let me = this;

        return me.onAdd ? [{
            module : Button,
            icon   : 'add',
            tooltip: t('Add'),
            handler: () => me.current && Promise.resolve(me.onAdd(me, me.current)).catch(e => notifyError(me, e))
        }] : []
    }

/**
     * @summary Wires the store loads and the row click.
     */
    onConstructed() {
        const result = super.onConstructed();

        let me   = this,
            grid = me.getReference('grid');

        me.baseTitle = me.title;

        grid.store.on({
            load     : me.onStoreLoad,
            loadMore : me.onStoreLoad,
            loadError: ({error}) => me.showError(error),
            scope    : me
        });
        grid.on('navigate', ({record}) => me.openRecord(record));

        return result
    }

    /**
     * @summary Card.reload(): the store queries the items linked to the shown entity; the same entity again (a push
     * of a `watch` entity) reloads the rows shown so far.
     */
    reload() {
        let me        = this,
            {current} = me,
            store     = me.getReference('grid')?.store;

        if (!store) {
            return
        }

        if (!current) {
            me.clearData();
            return
        }

        const filter = me.linkFilter(current),
              key    = JSON.stringify(filter);

        if (key === me.filterKey && store.isLoaded) {
            store.load({keepCount: true}).catch(() => {}); // loadError shows it
            return
        }

        // the rows of another item must not stay clickable while the new ones load
        key !== me.filterKey && me.clearData();
        me.filterKey = key;
        store.setFilter('link', filter).catch(() => {})
    }

/**
     * @summary Hides the card and empties the grid.
     */
    clearData() {
        let me   = this,
            grid = me.getReference('grid');

        me.filterKey = null;
        me.hidden    = true;
        grid.hidden  = true;
        // drops a running load and push reloads of the item shown before (JmapStore scope)
        grid.store.emptyScope()
    }

    /**
     * @summary Rows arrived: shown with their count, or the card hides.
     */
    onStoreLoad() {
        let me    = this,
            grid  = me.getReference('grid'),
            store = grid.store,
            count = store.getCount();

        if (me.isDestroyed || !me.current) {
            return
        }

        me.hidden   = !count;
        grid.hidden = !count;
        me.title    = count ? `${me.baseTitle} (${store.totalCount || count})` : me.baseTitle;
        me.fire('linkCount', {count: store.totalCount || count})
    }

/**
     * @summary A failed load is notified.
     */
    showError(e) {
        let me = this;

        console.error(me.className, e);
        // a grid with notifyLoadError (TaskGrid) notifies it itself
        me.isDestroyed || me.getReference('grid').notifyLoadError || notifyError(me, e)
    }

    /**
     * @summary The ⋮ menu of a row.
     * @param {Object} record
     * @param {String} target DOM id the menu aligns to
     */
    showMenu(record, target) {
        let me = this;

        MenuList.showAt({appName: me.appName, windowId: me.windowId, target, items: me.menuItems(record)})
    }

    /**
     * @summary Items of a row's ⋮ (ExtJS initMoreMenu()): Edit, Unlink, Open.
     * @param {Object} record
     * @returns {Object[]} GO.menu.List items
     */
    menuItems(record) {
        let me  = this,
            run = fn => () => Promise.resolve().then(fn).catch(e => me.isDestroyed || notifyError(me, e));

        return [{
            text    : t('Edit'),
            icon    : 'edit',
            disabled: !me.mayEdit(record),
            handler : run(() => me.editRecord(record))
        }, {
            text   : t('Unlink'),
            icon   : 'link_off',
            handler: run(() => me.unlinkRecord(record))
        }, {
            text   : t('Open'),
            icon   : 'open_in_new',
            handler: run(() => me.openRecord(record))
        }]
    }

    /**
     * @summary Whether "Edit" is enabled for a row.
     * @param {Object} record
     * @returns {Boolean} whether "Edit" is enabled
     */
    mayEdit(record) {
        return true
    }

    /**
     * @summary "Edit" of a row
     * @param {Object} record
     * @returns {Promise<void>|void}
     */
    editRecord(record) {}

    /**
     * @summary "Unlink" of a row: asks, then deletes the link to the shown entity
     * @param {Object} record
     * @returns {Promise<void>|void}
     */
    unlinkRecord(record) {}

    /**
     * @summary Row click and "Open"
     * @param {Object} record
     */
    openRecord(record) {}
}

export default Neo.setupClass(LinkGridCard);
