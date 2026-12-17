import NeoSwipeActions from '../../../node_modules/neo.mjs/src/list/plugin/SwipeActions.mjs';
import ToastManager    from '../../../node_modules/neo.mjs/src/manager/Toast.mjs';
import {t}             from '../../Translate.mjs';

/**
 * @summary Swipe actions on both sides of a Neo.list.Buffered row: a touch swipe reveals a panel of
 * action buttons, a tap on a button runs it.
 *
 * `leading` actions show on the left under a rightward swipe, `trailing` actions on the right under a
 * leftward swipe. Index 0 of a side sits at the screen edge. Each action:
 *
 *     {text: t('Delete'), icon: 'delete', color: 'var(--c-danger)', confirmText: t('Delete?'),
 *      handler: ({record, key, store, action}) => ({message: t('Deleted'), undo: () => ...})}
 *
 * - `confirmText`: the first tap widens the button over the panel and shows the text, the second runs it.
 * - `fullSwipe: true` (only on index 0, for undoable actions such as archive): swiping past
 *   `fullSwipeRatio` of the row width arms the action, releasing runs it while the row flies out.
 * - A handler that returns `{message, undo}` gets a Toast with an Undo button.
 * - A row the owner's isRecordDisabled(record) disables (GO.list.PhoneList) does not swipe at all.
 * - `disabled: true` or `disabled: record => Boolean`: the button shows dimmed, a tap or full swipe does nothing
 *   (e.g. Edit on a record the user may only read).
 * - `text` and `icon` may be `record => String` too (e.g. Mark as read / unread by the record); a row without a
 *   record (recycled) shows none.
 *
 * Releasing snaps the panel open when at least half is revealed or the finger flicks outward,
 * else closed. A pan on the open row moves it from where it is (back closes it), a tap anywhere
 * else in the list closes it. Touch only (as neo's plugin): a mouse drag selects text.
 *
 * The plugin owns the gesture and the swipe state (`slotId`, `offset`); the row paints it. Rows are
 * GO.list.SwipeItem subclasses (itemConfig), which get the state as their `swipe` config.
 * Neo.list.plugin.SwipeActions supplies the row binding checks (getBinding(), getBoundRecord()), so an
 * action never runs on a recycled row that shows another record by now.
 * @class GO.list.plugin.SwipeActions
 * @extends Neo.list.plugin.SwipeActions
 * @see GO.list.SwipeItem
 * @see GO.dev.demo.MobileList
 */
class SwipeActions extends NeoSwipeActions {
    static config = {
        /**
         * @member {String} className='GO.list.plugin.SwipeActions'
         * @protected
         */
        className: 'GO.list.plugin.SwipeActions',
        /**
         * @member {String} ntype='plugin-go-list-swipe-actions'
         * @protected
         */
        ntype: 'plugin-go-list-swipe-actions',
        /**
         * Width of one revealed action button in px
         * @member {Number} actionWidth=80
         */
        actionWidth: 80,
        /**
         * Part of the row width a swipe must pass to arm a `fullSwipe` action
         * @member {Number} fullSwipeRatio=0.5
         */
        fullSwipeRatio: 0.5,
        /**
         * Swipe actions on the left, revealed by a rightward swipe; index 0 at the edge
         * @member {Object[]} leading=[]
         */
        leading: [],
        /**
         * Horizontal position of the swiped row in px: > 0 shows the leading panel, < 0 the trailing one
         * @member {Number} offset_=0
         * @reactive
         */
        offset_: 0,
        /**
         * Swipe actions on the right, revealed by a leftward swipe; index 0 at the edge
         * @member {Object[]} trailing=[]
         */
        trailing: []
    }

    /**
     * The fullSwipe action is armed: releasing runs it
     * @member {Boolean} armed=false
     */
    armed = false
    /**
     * `side:index` of the action that waits for its confirming tap
     * @member {String|null} confirming=null
     */
    confirming = null

    /** @member {Object|null} #binding row binding of slotId (neo's getBinding()) */
    #binding = null
    /** @member {WeakSet<Object>} #committed bindings whose action ran */
    #committed = new WeakSet()
    /** @member {Object|null} #gesture {gestureId, start} of the pan that moves the row */
    #gesture = null
    /** @member {Object|null} #painted the row that shows the swipe state */
    #painted = null
    /** @member {Number} #raw offset under the finger before the rubber band */
    #raw = 0
    /** @member {Object|null} #restore owner hooks and the tap listener to take back on destroy */
    #restore = null
    /** @member {Number} #width list width in px, measured on mount and on each pan start */
    #width = 0

    /**
     * @summary Adds the tap that runs or closes on top of neo's pan listeners. While a row is open a tap
     * neither fires itemClick nor selects: the list calls both hooks per event, so the plugin wraps them
     * (onTap() acts after all listeners of the event ran, so they all still see the open row).
     */
    onOwnerConstructed() {
        super.onOwnerConstructed();

        const me          = this,
              owner       = me.owner,
              onItemClick = owner.onItemClick,
              getIndex    = owner.getInteractiveItemIndex,
              listeners   = [{click: {fn: me.onTap, scope: me}}];

        owner.onItemClick = (node, data) => !!me.slotId || onItemClick.call(owner, node, data);
        owner.getInteractiveItemIndex = path => me.slotId ? undefined : getIndex.call(owner, path);
        owner.addDomListeners(listeners);
        me.#restore = {getIndex, listeners, onItemClick, wrapped: [owner.onItemClick, owner.getInteractiveItemIndex]};
        me.observeConfig(owner, 'mounted', mounted => mounted && me.measure())
    }

    /**
     * @summary Gives the list its own hooks back when the plugin goes and the list stays.
     * @param {...*} args
     */
    destroy(...args) {
        const {owner} = this,
              restore = this.#restore;

        if (restore && owner && !owner.isDestroying && !owner.isDestroyed) {
            owner.onItemClick === restore.wrapped[0] && (owner.onItemClick = restore.onItemClick);
            owner.getInteractiveItemIndex === restore.wrapped[1] && (owner.getInteractiveItemIndex = restore.getIndex);
            owner.removeDomListeners(restore.listeners)
        }

        this.#restore = null;
        super.destroy(...args)
    }

    /**
     * @summary Measures the list width for the full swipe; a running pan is placed again with it.
     * @protected
     */
    measure() {
        this.owner.getDomRect().then(rect => {
            if (!this.isDestroyed && rect?.width) {
                this.#width = rect.width;
                this.#gesture && this.moveTo(this.#raw)
            }
        }).catch(() => {})
    }

    /**
     * @param {String} side 'leading' or 'trailing'
     * @returns {Object[]}
     */
    actionsOf(side) {
        return (side === 'leading' ? this.leading : this.trailing) || []
    }

    /**
     * @param {Object} action
     * @param {Object|null} record
     * @returns {Boolean} whether the action is disabled for the record
     */
    static isDisabled(action, record) {
        // a predicate without a record (recycled row, removed record) counts as disabled
        return !!(typeof action?.disabled === 'function' ? !record || action.disabled(record) : action?.disabled)
    }

    /**
     * @param {Object} action
     * @param {String} name 'text' or 'icon'
     * @param {Object|null} record
     * @returns {String} the action's text or icon for the record; '' for a function without a record
     */
    static valueOf(action, name, record) {
        const value = action?.[name];

        return (typeof value === 'function' ? record ? value(record) : '' : value) || ''
    }

    /**
     * @param {Number} offset
     * @returns {String|null} the side an offset reveals
     */
    sideOf(offset) {
        return offset > 0 ? 'leading' : offset < 0 ? 'trailing' : null
    }

    /**
     * @summary Takes a horizontal single touch on a row: moves the open row on, or closes it and starts on the touched one.
     * @param {Object} data
     * @protected
     */
    onPanStart(data) {
        const me = this;

        if (data.pointerType !== 'touch' || data.contacts.length !== 1 || Math.abs(data.deltaX) <= Math.abs(data.deltaY)) return;

        const binding = me.getBinding(data);

        const record = me.getBoundRecord(binding);

        // a row the list disables (GO.list.PhoneList: the grid's rowDisabled) does not swipe
        if (!record || me.owner.isRecordDisabled?.(record)) return;

        const same  = me.slotId === binding.id,
              start = same ? me.offset : 0;

        // a new row needs actions in the swiped direction; an open one may always be pushed back
        if (!same && !me.actionsOf(me.sideOf(data.deltaX)).length) return;

        same || me.clearPreview();
        me.#binding    = binding;
        me.#gesture    = {gestureId: data.gestureId, start};
        me.slotId      = binding.id;
        me.confirming  = null;
        me.measure();
        me.moveTo(start + data.deltaX)
    }

    /**
     * @param {Object} data
     * @protected
     */
    onPanMove(data) {
        const me = this;

        if (data.gestureId !== me.#gesture?.gestureId) return;

        if (data.contacts.length !== 1 || !me.getBoundRecord(me.#binding)) {
            me.clearPreview();
            return
        }

        me.moveTo(me.#gesture.start + data.deltaX)
    }

    /**
     * @summary Places the row under the finger: none past a side without actions, a rubber band past the
     * revealed buttons, unless the edge action can be full-swiped. That one arms past `fullSwipeRatio` of the
     * width, but never before the finger is one button past the open panel: the open state stays reachable.
     * @param {Number} offset
     * @protected
     */
    moveTo(offset) {
        this.#raw = offset;

        const me      = this,
              actions = me.actionsOf(me.sideOf(offset)),
              reveal  = actions.length * me.actionWidth,
              travel  = Math.abs(offset);

        if (!actions.length) {
            offset = 0
        } else if (travel > reveal && !actions[0].fullSwipe) {
            offset = Math.sign(offset) * (reveal + (travel - reveal) / 3)
        }

        me.armed = !!(actions[0]?.fullSwipe && !SwipeActions.isDisabled(actions[0], me.getBoundRecord(me.#binding)) && me.#width && travel >= Math.max(me.#width * me.fullSwipeRatio, reveal + me.actionWidth));
        me.offset = offset;
        me.paint(false)
    }

    /**
     * @summary Runs an armed full swipe, else snaps open or closed by position and flick speed.
     * @param {Object} data
     * @protected
     */
    onPanEnd(data) {
        const me = this;

        if (data.gestureId !== me.#gesture?.gestureId) return;

        // the release carries the last movement, which may not have come as a pan:move
        me.moveTo(me.#gesture.start + data.deltaX);
        me.#gesture = null;

        const {offset} = me,
              side     = me.sideOf(offset),
              actions  = me.actionsOf(side),
              reveal   = actions.length * me.actionWidth,
              // px/ms along the opening direction
              outward  = Math.sign(offset) * (data.velocityX || 0);

        if (!side || !me.getBoundRecord(me.#binding)) {
            me.clearPreview()
        } else if (me.armed) {
            me.commit(me.#binding, `${side}:0`, true)
        } else if (outward > 0.3 || (outward > -0.3 && Math.abs(offset) >= reveal / 2)) {
            me.offset = Math.sign(offset) * reveal;
            me.paint(true)
        } else {
            me.clearPreview()
        }
    }

    /**
     * @param {Object} data
     * @protected
     */
    onPanCancel(data) {
        data.gestureId === this.#gesture?.gestureId && this.clearPreview()
    }

    /**
     * @summary With an open row: a tap on one of its buttons runs it (or asks to confirm), any other tap closes the row.
     * @param {Object} data
     * @protected
     */
    onTap(data) {
        const me = this;

        if (!me.slotId || me.#gesture) return;

        const button        = data.path?.find(node => node.data?.swipeAction),
              ref           = button?.data.swipeAction,
              [side, index] = ref?.split(':') || [],
              action        = side && me.actionsOf(side)[index],
              row           = data.path?.find(node => node.id === me.slotId),
              binding       = me.#binding;

        // after the other listeners of this click: they must still see the open row and ignore the tap
        setTimeout(() => {
            if (me.isDestroyed || me.#binding !== binding) return;

            if (!action || !row) {
                me.clearPreview()
            } else if (SwipeActions.isDisabled(action, me.getBoundRecord(binding))) {
                // a dimmed button: the row stays open, the user sees why nothing happens
            } else if (action.confirmText && me.confirming !== ref) {
                me.confirming = ref;
                me.paint(true)
            } else {
                me.commit(binding, ref, false)
            }
        })
    }

    /** @summary Closes the open row once the list has given its slot to another record. */
    checkPreview() {
        this.#binding && !this.getBoundRecord(this.#binding) && this.clearPreview(false)
    }

    /**
     * @summary Closes the open row.
     * @param {Boolean} [animate=true] slide back, or jump (the slot shows another record)
     */
    clearPreview(animate=true) {
        const me = this;

        me.armed      = false;
        me.confirming = null;
        me.#gesture   = null;
        me.offset     = 0;
        me.paint(animate);
        me.#binding = null;
        me.slotId   = null
    }

    /**
     * @summary Runs an action on the record of the binding, once: the row flies out for a full swipe,
     * else closes. Shows the handler's `{message, undo}` as a Toast.
     * @param {Object|null} binding
     * @param {String} ref `side:index` of the action
     * @param {Boolean} [fly=false]
     * @returns {Boolean} whether the action ran
     */
    commit(binding, ref, fly=false) {
        const me            = this,
              record        = me.getBoundRecord(binding),
              [side, index] = String(ref).split(':'),
              action        = me.actionsOf(side)[index];

        if (!record || !action || SwipeActions.isDisabled(action, record) || me.#committed.has(binding)) {
            me.checkPreview();
            return false
        }

        me.#committed.add(binding);

        // the label before the handler changes the record (Mark as read → unread)
        const text = SwipeActions.valueOf(action, 'text', record);

        const run = () => {
            const receipt = action.handler?.({action, key: binding.store.getKey(record), record, store: binding.store});

            typeof receipt?.undo === 'function' && ToastManager.createToast({
                action  : {text: t('Undo'), handler: receipt.undo},
                appName : me.owner.appName,
                msg     : receipt.message || text,
                position: 'bottom-center',
                windowId: me.owner.windowId
            })
        };

        if (fly && me.#width) {
            me.offset = Math.sign(me.offset) * me.#width;
            me.paint(true);
            run();
            // a record that stays (undoable action) slides back in, unless a new swipe took the row meanwhile
            me.timeout(250).then(() => {
                me.#binding === binding && !me.#gesture && me.clearPreview()
            }).catch(() => {})
        } else {
            me.clearPreview();
            run()
        }

        return true
    }

    /**
     * @summary Hands the swipe state to the row of slotId; a row that showed it before is reset.
     * @param {Boolean} animate
     * @protected
     */
    paint(animate) {
        const me    = this,
              owner = me.owner,
              row   = me.slotId ? owner.items?.find((item, index) => owner.getSlotId(index) === me.slotId) : null;

        if (me.#painted && me.#painted !== row && !me.#painted.isDestroyed) {
            me.#painted.swipe = {...me.#painted.swipe, offset: 0, armed: false, confirming: null, animate}
        }

        me.#painted = row || null;
        row && (row.swipe = {
            animate,
            armed     : me.armed,
            confirming: me.confirming,
            leading   : me.leading,
            offset    : me.offset,
            trailing  : me.trailing
        })
    }
}

export default Neo.setupClass(SwipeActions);
