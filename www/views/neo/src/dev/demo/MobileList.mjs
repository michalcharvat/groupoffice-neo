import Buffered     from '../../../node_modules/neo.mjs/src/list/Buffered.mjs';
import SwipeActions from '../../../node_modules/neo.mjs/src/list/plugin/SwipeActions.mjs';
import Component    from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Container    from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import EntityList   from '../../grid/EntityList.mjs';
import GridPanel    from '../../grid/GridPanel.mjs';
import {escapeHtml} from '../../Format.mjs';

/**
 * @summary A row of the demo list: name and id with the modified date, set from the recycled record.
 * @class GO.dev.demo.MobileListRow
 * @extends Neo.component.Base
 */
class MobileListRow extends Component {
    static config = {
        className: 'GO.dev.demo.MobileListRow',
        style    : {position: 'relative', height: '100%', overflow: 'hidden', borderBottom: '1px solid var(--fg-line, #ddd)', boxSizing: 'border-box'},
        record_  : null,
        /**
         * Revealed width of the swipe action in px (SwipeActions `distance` of this row's slot)
         * @member {Number} reveal_=0
         */
        reveal_  : 0,
        /**
         * Stable nodes: the swipe gesture stops when the touched node leaves the DOM, so paint() only changes
         * styles and texts, never the html
         * @member {Object} _vdom
         */
        _vdom: {cn: [
            {cls: ['go-dev-swipe-action'], style: {position: 'absolute', inset: 0, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', paddingRight: '16px', background: '#c62828', color: '#fff', fontWeight: 600, visibility: 'hidden'}, text: 'Archive'},
            {style: {position: 'absolute', inset: 0, padding: '6px 12px', background: 'var(--bg-low, #fff)'}, cn: [{tag: 'b'}, {tag: 'br'}, {tag: 'small'}]}
        ]},
    }

    afterSetRecord() {
        this.paint()
    }

    afterSetReveal() {
        this.paint()
    }

    /**
     * @summary The action behind the row and the row's text moved left by `reveal`.
     */
    paint() {
        const {record, reveal, vdom} = this,
              [action, front]        = vdom.cn;

        action.style = {...action.style, visibility: reveal ? 'visible' : 'hidden'};
        front.style  = {...front.style, transform: `translateX(${-reveal}px)`, transition: reveal ? 'none' : 'transform .2s'};
        front.cn[0].text = record?.name ?? '';
        front.cn[2].text = record ? `#${record.id} · ${record.modifiedAt ?? ''}` : '';
        this.isConstructed && this.update()
    }
}
Neo.setupClass(MobileListRow);

/**
 * @summary Dev demo: a mobile list switched at runtime by width. Wider than 576px a GO.grid.EntityList
 * shows the contacts, narrower a Neo.list.Buffered over the same JmapStore; the selection moves along
 * (the viewport's resize). A touch swipe to the left of 80px runs the
 * Neo.list.plugin.SwipeActions action: it only logs and shows a Toast, no data changes (mouse is
 * ignored by the plugin). The log on top shows loads, the switch, clicks and swipes.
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
              swipe = list.getPlugin('plugin-list-swipe-actions');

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
        swipe.action = ({key, record}) => {
            me.log(`swipe action on ${key} (${record?.name}) - no data changed`);
            return {message: `Swiped ${record?.name}`, undo: () => me.log(`undo ${key}`)}
        };
        // closing an open row: SwipeActions only opens (leftward pan), a rightward pan or a tap closes here
        list.addDomListeners([{
            'pan:start': {fn: me.onClosePanStart, scope: me},
            'pan:move' : {fn: me.onClosePanMove, scope: me},
            'pan:end'  : {fn: me.onClosePanEnd, scope: me},
            'pan:cancel': {fn: me.onClosePanCancel, scope: me},
            click      : {fn: me.onListClick, scope: me}
        }]);
        // the viewport's resize, not Neo.plugin.Responsive: that one attaches its mounted listener twice
        me.observeConfig(me, 'mounted', mounted => mounted && me.bindViewport());
        me.observeConfig(swipe, 'slotId', () => me.showReveal());
        me.observeConfig(swipe, 'distance', () => me.showReveal())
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

    /**
     * @summary Moves the row of the swiped slot by the plugin's distance (as neo's examples/list/swipeActions).
     */
    showReveal() {
        const list               = this.getReference('phoneList'),
              {slotId, distance} = list.getPlugin('plugin-list-swipe-actions'),
              row                = slotId && list.items?.find((item, index) => list.getSlotId(index) === slotId);

        if (this.revealRow && this.revealRow !== row && !this.revealRow.isDestroyed) {
            this.revealRow.reveal = 0
        }

        row && (row.reveal = distance || 0);
        this.revealRow = row || null
    }

    /**
     * @summary A rightward pan on the open row starts closing it.
     * @param {Object} data
     */
    onClosePanStart(data) {
        const swipe = this.getReference('phoneList').getPlugin('plugin-list-swipe-actions');

        this.closing = data.pointerType === 'touch' && data.deltaX > Math.abs(data.deltaY) && swipe.slotId && this.revealRow ?
            {gestureId: data.gestureId, start: swipe.distance} : null
    }

    /**
     * @summary The open row follows the finger back.
     * @param {Object} data
     */
    onClosePanMove(data) {
        const {closing, revealRow} = this;

        if (closing?.gestureId === data.gestureId && revealRow && !revealRow.isDestroyed) {
            revealRow.reveal = Math.max(0, Math.min(closing.start, closing.start - data.deltaX))
        }
    }

    /**
     * @summary Closes the row when less than half of the action is left, else opens it fully again.
     * @param {Object} data
     */
    onClosePanEnd(data) {
        const {closing, revealRow} = this,
              swipe                = this.getReference('phoneList').getPlugin('plugin-list-swipe-actions');

        if (closing?.gestureId !== data.gestureId) return;

        this.closing = null;
        revealRow && !revealRow.isDestroyed && revealRow.reveal < swipe.threshold / 2 ? swipe.clearPreview() : revealRow && (revealRow.reveal = swipe.distance)
    }

    /**
     * @summary A cancelled closing gesture opens the row fully again.
     * @param {Object} data
     */
    onClosePanCancel(data) {
        const {closing, revealRow} = this;

        if (closing?.gestureId !== data.gestureId) return;

        this.closing = null;
        revealRow && !revealRow.isDestroyed && (revealRow.reveal = this.getReference('phoneList').getPlugin('plugin-list-swipe-actions').distance)
    }

    /**
     * @summary With an open row: a tap on its action runs it, any other tap closes the row.
     * @param {Object} data
     */
    onListClick(data) {
        const swipe = this.getReference('phoneList').getPlugin('plugin-list-swipe-actions');

        if (!swipe.slotId) return;

        data.path?.some(node => node.cls?.includes('go-dev-swipe-action')) ? swipe.commit(swipe.getBinding(data)) : swipe.clearPreview()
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
