import Component    from '../../node_modules/neo.mjs/src/component/Base.mjs';
import {escapeHtml} from '../Format.mjs';

const ADDON = 'WS/BottomAnchor';

/**
 * @summary A bottom-anchored message list: newest row at the bottom, older rows loaded when the user scrolls to the
 * top, live rows appended with stick-to-bottom.
 *
 * Rows are plain view data (`{id, ...}`, oldest first), not store records; `rowRenderer(row, previous)` returns the
 * HTML of a row (escape user data). `previous` is the row above it, for grouping and date separators: when older
 * rows are prepended, the old first row is rendered again with its new previous row. Row ids are unique: rows
 * whose id is already in the list are dropped, which also covers an older page that repeats the oldest rows
 * (a strict `createdAt <` query on a shared timestamp: ask for `<=` and let the list drop the repeats).
 *
 * - setRows(rows, {scrollToId, hasMoreOlder}): replaces the rows (a channel switch), then shows the bottom or the
 *   row `scrollToId` (the "New" separator).
 * - Load older: scrolled within `loadOlderThreshold` px of the top, `loadOlder(oldestRow)` is called once at a
 *   time; the rows it resolves to are prepended with the scroll position kept. Nothing new (an empty page) ends
 *   it (`hasMoreOlder` false).
 * - appendRows(rows, {forceBottom}): live rows; the list follows them only when the user was at the bottom
 *   (`bottomThreshold` px); `forceBottom` (the user's own row) always scrolls down.
 * - scrollToRow(id).
 * - rowClick: one delegated listener; `target` is the innermost element with `data-*` attributes between the
 *   clicked node and the row (a link, chip or button in the row html), else the row.
 *
 *     {module: MessageList, rowRenderer: (row, prev) => `<b>${escapeHtml(row.author)}</b> ${escapeHtml(row.text)}`,
 *      loadOlder: oldest => loadPage({before: oldest.createdAt}),
 *      listeners: {rowClick: ({row, target}) => target.data.action === 'pin' && pin(row.id)}}
 *
 * The scroll position is kept by the main thread addon GO.main.addon.BottomAnchor, in the frame of the change:
 * a worker-side measure and restore would paint a frame at the wrong offset. No virtualisation: every loaded row
 * stays in the DOM (as the classic chat). The classic chat MessageView is the model.
 * @class GO.list.MessageList
 * @extends Neo.component.Base
 * @see GO.main.addon.BottomAnchor
 */
class MessageList extends Component {
    static config = {
        /**
         * @member {String} className='GO.list.MessageList'
         * @protected
         */
        className: 'GO.list.MessageList',
        /**
         * @member {String} ntype='go-message-list'
         * @protected
         */
        ntype: 'go-message-list',
        baseCls: ['go-message-list'],
        /**
         * HTML of a row: (row, previous) => String; previous is the row above, null for the first
         * @member {Function|null} rowRenderer=null
         */
        rowRenderer: null,
        /**
         * Loads the page before the oldest row: oldestRow => Promise<Object[]> (oldest first), null for none
         * @member {Function|null} loadOlder=null
         */
        loadOlder: null,
        /**
         * Whether loadOlder may still find older rows; setRows() sets it, an empty page clears it
         * @member {Boolean} hasMoreOlder=true
         */
        hasMoreOlder: true,
        /**
         * px from the top that start loadOlder
         * @member {Number} loadOlderThreshold=100
         */
        loadOlderThreshold: 100,
        /**
         * px from the bottom that still count as "at the bottom" for appended rows
         * @member {Number} bottomThreshold=150
         */
        bottomThreshold: 150,
        // a chat log: screen readers announce appended rows; focusable so the keyboard scrolls it
        vdom: {role: 'log', tabIndex: 0, cn: [{cls: ['go-message-list-body'], cn: []}]}
    }

    /**
     * The rows, oldest first
     * @member {Object[]} rows=[]
     */
    rows = []

    /**
     * Rows by String(id)
     * @member {Map} rowMap=new Map()
     * @protected
     */
    rowMap = new Map()

    /**
     * A loadOlder call is running
     * @member {Boolean} loadingOlder=false
     * @protected
     */
    loadingOlder = false

    /**
     * Counts setRows() calls: a loadOlder result for earlier rows is dropped
     * @member {Number} rowsVersion=0
     * @protected
     */
    rowsVersion = 0

    /**
     * Row to scroll to once the list is mounted, null for the bottom
     * @member {Number|String|null} scrollTarget=null
     * @protected
     */
    scrollTarget = null

    /**
     * Resolves to true once the addon anchors the mounted list, null while unmounted
     * @member {Promise<Boolean>|null} anchorReady=null
     * @protected
     */
    anchorReady = null

    /**
     * Counts mounts and unmounts: a registration of an earlier mount is dropped
     * @member {Number} mountGeneration=0
     * @protected
     */
    mountGeneration = 0

    /**
     * @summary Gives the body its id and listens for row clicks and scrolling.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.vdom.cn[0].id = me.id + '__body';
        me.addDomListeners([
            {click : me.onRowClick,  scope: me},
            {scroll: me.onListScroll, scope: me}
        ])
    }

    /**
     * @summary Anchors the list in the main thread when it is mounted.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        let me = this;

        me.mountGeneration++;

        if (value) {
            me.anchorReady = me.registerAnchor()
        } else if (oldValue) {
            me.unregisterAnchor()
        }
    }

    /**
     * @summary Stops the addon anchoring this list (unmounted or destroyed; a container may destroy it unmounting).
     * @protected
     */
    unregisterAnchor() {
        let me = this;

        if (me.anchorReady) {
            me.anchorReady = null;
            Neo.ns('GO.main.addon.BottomAnchor')?.unregister?.({id: me.id, windowId: me.windowId})
        }
    }

    /**
     * @summary Unregisters from the addon, which would keep the scroller element and its observer.
     */
    destroy(...args) {
        this.unregisterAnchor();
        super.destroy(...args)
    }

    /**
     * @summary Loads the addon and registers the list; then shows the row of a setRows() made before mounting.
     * @returns {Promise<Boolean>} false when the list was unmounted meanwhile
     * @protected
     */
    async registerAnchor() {
        let me         = this,
            {windowId} = me,
            generation = me.mountGeneration,
            stale      = () => me.isDestroyed || generation !== me.mountGeneration || me.windowId !== windowId;

        await Neo.Main.importAddon({name: ADDON, windowId});

        if (stale()) {
            return false
        }

        // mounted is set before the element may be in the DOM
        await me.promiseUpdate();

        if (stale()) {
            return false
        }

        const registered = await Neo.ns('GO.main.addon.BottomAnchor').register({
            id: me.id, bodyId: me.vdom.cn[0].id, threshold: me.bottomThreshold, windowId
        });

        if (registered && me.scrollTarget !== null) {
            const id = me.scrollTarget;

            me.scrollTarget = null;
            Neo.ns('GO.main.addon.BottomAnchor').scrollToElement({id: me.id, targetId: me.getRowDomId(id), windowId})
        }

        return registered
    }

    /**
     * @summary Calls a method of GO.main.addon.BottomAnchor for this list once it is anchored.
     * @param {String} method
     * @param {Object} [args={}]
     * @param {Promise<Boolean>|null} [ready=this.anchorReady] the registration the call is meant for
     * @returns {Promise<*>} false while the list is not anchored
     * @protected
     */
    async callAnchor(method, args={}, ready=this.anchorReady) {
        let me = this;

        // a call made for an earlier mount
        if (!ready || !await ready || ready !== me.anchorReady) {
            return false
        }

        return Neo.ns('GO.main.addon.BottomAnchor')[method]({id: me.id, windowId: me.windowId, ...args})
    }

    /**
     * @summary The DOM id of the row element.
     * @param {Number|String} id row id
     * @returns {String}
     */
    getRowDomId(id) {
        return `${this.id}__row-${id}`
    }

    /**
     * @summary The HTML of a row: rowRenderer, else its escaped `text`.
     * @param {Object} row
     * @param {Object|null} previous the row above
     * @returns {String}
     * @protected
     */
    renderRow(row, previous) {
        return this.rowRenderer ? this.rowRenderer(row, previous) : escapeHtml(String(row.text ?? ''))
    }

    /**
     * @summary The vdom of a row.
     * @param {Object} row
     * @param {Object|null} previous
     * @returns {Object}
     * @protected
     */
    createRowNode(row, previous) {
        return {id: this.getRowDomId(row.id), cls: ['go-message-list-row'], data: {row: String(row.id)}, html: this.renderRow(row, previous)}
    }

    /**
     * @summary The rows whose id is not in the list yet, each id once.
     * @param {Object[]} rows
     * @returns {Object[]}
     * @protected
     */
    newRows(rows) {
        const seen = new Set();

        return (rows || []).filter(row => {
            const key = String(row.id);

            if (seen.has(key) || this.rowMap.has(key)) {
                return false
            }

            seen.add(key);
            return true
        })
    }

    /**
     * @summary Adds rows to the bookkeeping and returns their vdom, each rendered with the row before it.
     * @param {Object[]} rows
     * @param {Object|null} previous the row above the first one
     * @returns {Object[]}
     * @protected
     */
    addRows(rows, previous) {
        return rows.map(row => {
            const node = this.createRowNode(row, previous);

            this.rowMap.set(String(row.id), row);
            previous = row;
            return node
        })
    }

    /**
     * @summary Replaces the rows (a channel switch) and shows the bottom, or the row scrollToId.
     * @param {Object[]} rows oldest first
     * @param {Object} [options]
     * @param {Number|String|null} [options.scrollToId=null] row to show at the top (the "New" separator)
     * @param {Boolean} [options.hasMoreOlder=true] false when these are all rows (total <= page size)
     * @returns {Promise<void>}
     */
    async setRows(rows, {scrollToId=null, hasMoreOlder=true}={}) {
        let me      = this,
            version = ++me.rowsVersion;

        me.loadingOlder = false;
        me.hasMoreOlder = hasMoreOlder;
        me.scrollTarget = null;
        // the old rows are gone for loadOlder and appends right away
        me.rows         = [];
        me.rowMap.clear();

        // before the rows reach the DOM: the addon then sticks to the bottom in the frame they are painted
        scrollToId === null && await me.callAnchor('scrollToBottom');

        if (version !== me.rowsVersion) {
            return
        }

        me.rows = me.newRows(rows);
        me.vdom.cn[0].cn = me.addRows(me.rows, null);

        await me.promiseUpdate();

        scrollToId !== null && await me.scrollToRow(scrollToId)
    }

    /**
     * @summary Prepends older rows (oldest first) and keeps the rows in view where they are.
     * @param {Object[]} rows
     * @returns {Promise<Number>} the number of rows added
     */
    async prependRows(rows) {
        let me      = this,
            version = me.rowsVersion;

        if (!me.newRows(rows).length) {
            return 0
        }

        // the addon must know before the rows reach the DOM
        await me.callAnchor('keepPosition');

        // rows may have arrived while waiting
        const fresh = me.newRows(rows);

        if (version !== me.rowsVersion || me.isDestroyed || !fresh.length) {
            // a kept position would be applied to an unrelated resize
            me.callAnchor('keepPosition', {keep: false});
            return 0
        }

        const body  = me.vdom.cn[0],
              first = me.rows[0];

        // the old first row has a row above it now (grouping, date separator)
        first && (body.cn[0].html = me.renderRow(first, fresh.at(-1)));

        body.cn.unshift(...me.addRows(fresh, null));
        me.rows.unshift(...fresh);

        await me.promiseUpdate();
        return fresh.length
    }

    /**
     * @summary Appends live rows; the list follows them when the user was at the bottom, or always with forceBottom.
     * @param {Object[]} rows oldest first
     * @param {Object} [options]
     * @param {Boolean} [options.forceBottom=false] scroll down anyway (the user's own row)
     * @returns {Promise<Number>} the number of rows added
     */
    async appendRows(rows, {forceBottom=false}={}) {
        let me      = this,
            version = me.rowsVersion;

        forceBottom && await me.callAnchor('scrollToBottom');

        const fresh = me.newRows(rows);

        // a channel switch while waiting: the rows belong to the old one
        if (version !== me.rowsVersion || me.isDestroyed || !fresh.length) {
            return 0
        }

        me.vdom.cn[0].cn.push(...me.addRows(fresh, me.rows.at(-1) || null));
        me.rows.push(...fresh);

        await me.promiseUpdate();
        return fresh.length
    }

    /**
     * @summary Scrolls the row to the top of the list (the "New" separator); before mounting, once mounted.
     * @param {Number|String} id
     * @returns {Promise<Boolean>} false when the row is not in the list or the list is not mounted
     */
    async scrollToRow(id) {
        let me = this;

        if (!me.rowMap.has(String(id))) {
            return false
        }

        if (!me.anchorReady) {
            me.scrollTarget = id;
            return false
        }

        return me.callAnchor('scrollToElement', {targetId: me.getRowDomId(id)})
    }

    /**
     * @summary Calls loadOlder for the page before the oldest row and prepends it; an empty page ends loading.
     * @returns {Promise<Number>} the number of rows added
     */
    async loadOlderRows() {
        let me      = this,
            version = me.rowsVersion;

        if (!me.loadOlder || !me.hasMoreOlder || me.loadingOlder || !me.rows.length) {
            return 0
        }

        me.loadingOlder = true;

        try {
            const rows = await me.loadOlder(me.rows[0]);

            if (me.isDestroyed || version !== me.rowsVersion) {
                return 0
            }

            const added = await me.prependRows(rows);

            // nothing new (also a page of repeats only): asking again would return the same
            version === me.rowsVersion && !added && (me.hasMoreOlder = false);
            return added
        } finally {
            version === me.rowsVersion && (me.loadingOlder = false)
        }
    }

    /**
     * @summary Near the top: load older rows.
     * @param {Object} data neo scroll event
     * @protected
     */
    onListScroll(data) {
        let me = this;

        // scroll events of scrolling elements inside the rows arrive here as well
        if (data.target?.id === me.id && data.scrollTop < me.loadOlderThreshold) {
            me.loadOlderRows().catch(e => console.error(e))
        }
    }

    /**
     * @summary Fires rowClick with the row and the innermost data-* element of the click.
     * @param {Object} data neo click event
     * @protected
     */
    onRowClick(data) {
        let me    = this,
            path  = data.path || [],
            index = path.findIndex(node => node.data?.row !== undefined && node.id === me.getRowDomId(node.data.row)),
            row   = index < 0 ? null : me.rowMap.get(path[index].data.row);

        if (row) {
            const target = path.slice(0, index + 1).find(node => node.data && Object.keys(node.data).length);

            /**
             * @event rowClick
             * @param {Object} data
             * @param {GO.list.MessageList} data.component
             * @param {Object} data.row     the row's view data
             * @param {Object} data.target  path entry ({data, cls, tagName, ...}) of the innermost data-* element, else the row
             * @param {Object} data.event   the neo click event
             */
            me.fire('rowClick', {component: me, row, target, event: data})
        }
    }
}

export default Neo.setupClass(MessageList);
