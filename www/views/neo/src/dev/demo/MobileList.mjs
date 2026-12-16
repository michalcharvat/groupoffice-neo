import Buffered     from '../../../node_modules/neo.mjs/src/list/Buffered.mjs';
import Container    from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import EntityList   from '../../grid/EntityList.mjs';
import GridPanel    from '../../grid/GridPanel.mjs';
import SwipeActions from '../../list/plugin/SwipeActions.mjs';
import ListModel    from '../../list/ListModel.mjs';
import SwipeItem    from '../../list/SwipeItem.mjs';
import {escapeHtml} from '../../Format.mjs';

/**
 * @summary A row of the demo list: name and id with the modified date, set from the recycled record.
 * @class GO.dev.demo.MobileListRow
 * @extends GO.list.SwipeItem
 */
class MobileListRow extends SwipeItem {
    static config = {
        className: 'GO.dev.demo.MobileListRow'
    }

    /**
     * @summary Name on top, id and modified date below.
     * @param {Object} front
     * @param {Object|null} record
     */
    paintFront(front, record) {
        front.cn ??= [{tag: 'b'}, {tag: 'br'}, {tag: 'small'}];
        front.cn[0].text = record?.name ?? '';
        front.cn[2].text = record ? `#${record.id} · ${record.modifiedAt ?? ''}` : ''
    }
}
Neo.setupClass(MobileListRow);

/**
 * @summary Dev demo: a mobile list switched at runtime by width. Wider than 576px a GO.grid.EntityList
 * shows the contacts, narrower a Neo.list.Buffered over the same JmapStore; the selection moves along
 * (the viewport's resize). GO.list.plugin.SwipeActions puts Flag and Read on a rightward touch swipe
 * (Flag full-swipes), Delete (confirm first), More and Archive (full swipe) on a leftward one. The actions
 * only log and show a Toast, no data changes (mouse is ignored by the plugin). The log on top shows
 * loads, the switch, clicks and swipes.
 * @class GO.dev.demo.MobileList
 * @extends Neo.container.Base
 */
class MobileListDemo extends Container {
    static config = {
        className : 'GO.dev.demo.MobileList',
        layout    : {ntype: 'vbox', align: 'stretch'},
        mobile_   : null,
        items     : [{
            ntype: 'component', reference: 'log', flex: 'none',
            style: {fontFamily: 'monospace', fontSize: '11px', maxHeight: '90px', overflow: 'auto', padding: '4px 8px'}
        }, {
            ntype    : 'container',
            reference: 'cards',
            flex     : 1,
            layout   : {ntype: 'card', activeIndex: 0},
            items    : [{
                module   : EntityList,
                reference: 'list',
                grid     : {
                    columns: [
                        {dataField: 'name', text: 'Name', flex: 1, renderer: ({value}) => escapeHtml(value ?? '')},
                        {dataField: 'modifiedAt', text: 'Modified', width: 200},
                        GridPanel.rowMenuColumn()
                    ],
                    store: {entity: 'Contact', model: {keyProperty: 'id', fields: [{name: 'id', type: 'String'}, {name: 'name', type: 'String'}, {name: 'modifiedAt', type: 'String'}, {name: 'permissionLevel', type: 'Integer'}]}, properties: ['id', 'name', 'modifiedAt', 'permissionLevel'], sorters: [{property: 'name', direction: 'ASC'}]}
                }
            }, {
                module       : Buffered,
                reference    : 'phoneList',
                cls          : ['go-dev-mobile-list'],
                itemConfig   : {module: MobileListRow},
                itemHeight   : 52,
                autoDestroyStore: false,
                // GO's model: a tap on an open swipe row (getInteractiveItemIndex()) selects nothing
                selectionModel: {module: ListModel},
                plugins      : [{module: SwipeActions}]
            }]
        }]
    }

    /**
     * The widest window that shows the list (GO.util.device PHONE_WIDTH)
     * @member {Number} phoneWidth=576
     */
    phoneWidth = 576

    log(msg) {
        const el = this.getReference('log');
        el && (el.html = `${new Date().toISOString().substring(11, 23)} ${escapeHtml(msg)}<br>` + (el.html || ''));
        console.log('[mobile list]', msg)
    }

    onConstructed() {
        super.onConstructed();

        const me    = this,
              grid  = me.getReference('list').getReference('grid'),
              list  = me.getReference('phoneList'),
              store = grid.store,
              swipe = list.getPlugin('plugin-go-list-swipe-actions');

        // the list made a default Store of its own (autoDestroyStore false): drop it for the shared one
        const ownStore = list.store;
        list.store = store;
        ownStore !== store && ownStore?.destroy();
        store.load().catch(e => me.log('load error ' + e));
        store.on('load', () => me.log(`store load: ${store.getCount()} / total ${store.totalCount}`));
        store.on('loadMore', () => me.log(`store loadMore: ${store.getCount()}`));
        grid.on('navigate', ({record}) => me.log(`grid navigate ${record.id}`));
        list.on('itemClick', ({record}) => me.log(`list itemClick ${record?.id}`));
        // shortcut: scroll load for the list by hand; a real EntityItemList owns this
        list.on('createItems', () => {
            const last = Math.ceil(((list.scrollTop || 0) + (list.viewportHeight || 0)) / list.itemHeight);
            store.scrollLoad && last >= store.getCount() - 5 && store.loadMore?.().catch(() => {})
        });
        // demo handlers: log only; an undoable one offers Undo in its Toast
        const act = (name, undoable) => ({key, record}) => {
            me.log(`${name} ${key} (${record?.name}) - no data changed`);
            return undoable ? {message: `${name}: ${record?.name}`, undo: () => me.log(`undo ${name} ${key}`)} : null
        };
        swipe.leading = [
            {text: 'Flag', icon: 'flag', color: 'var(--c-warning)', fullSwipe: true, handler: act('Flag', true)},
            {text: 'Read', icon: 'mark_email_read', color: '#1565c0', handler: act('Read', false)}
        ];
        swipe.trailing = [
            {text: 'Archive', icon: 'archive', color: 'var(--c-success)', fullSwipe: true, handler: act('Archive', true)},
            {text: 'Delete', icon: 'delete', color: 'var(--c-danger)', confirmText: 'Delete?', handler: act('Delete', false)},
            {text: 'More', icon: 'more_horiz', handler: act('More', false)}
        ];
        me.observeConfig(swipe, 'slotId', slotId => me.log(`swipe slot ${slotId}`));
        // the viewport's resize, not Neo.plugin.Responsive: that one attaches its mounted listener twice
        me.observeConfig(me, 'mounted', mounted => mounted && me.bindViewport())
    }

    /**
     * @summary Follows the window's width: list up to phoneWidth, grid above.
     */
    async bindViewport() {
        const me       = this,
              viewport = me.up({ntype: 'viewport'});

        if (!viewport || me.viewport === viewport) return;

        me.viewport?.un('resize', me.onViewportResize, me);
        me.viewport          = viewport;
        viewport.monitorSize = true;
        viewport.on('resize', me.onViewportResize, me);

        const rect = await viewport.getDomRect();
        rect && !me.isDestroyed && (me.mobile = rect.width <= me.phoneWidth)
    }

    /**
     * @param {Object} data
     */
    onViewportResize({rect}) {
        this.mobile = rect.width <= this.phoneWidth
    }

    destroy(...args) {
        this.viewport?.un('resize', this.onViewportResize, this);
        super.destroy(...args)
    }

    async afterSetMobile(value, oldValue) {
        if (value === null || value === undefined || !this.isConstructed) return;

        const me    = this,
              grid  = me.getReference('list').getReference('grid'),
              list  = me.getReference('phoneList'),
              cards = me.getReference('cards'),
              ids   = value ? grid.getSelectedRecords().map(r => r.id) :
                  (list.selectionModel?.items || []).map(id => list.getItemRecordId(id));

        cards.layout.activeIndex = value ? 1 : 0;
        me.log(`switch -> ${value ? 'list' : 'grid'}, carry selection ${JSON.stringify(ids)}`);

        const record = ids.length ? grid.store.get(ids[0]) : null;

        if (record) {
            // the card mounts after the layout change: select once it is in the DOM
            await me.timeout(50);
            // selectItem() selects and scrolls the record into the mounted range
            me.isDestroyed || (value ? list.selectItem(record) : grid.selectTraitRecords([record]))
        }
    }
}

export default Neo.setupClass(MobileListDemo);
