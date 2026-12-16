import Component    from '../../node_modules/neo.mjs/src/component/Base.mjs';
import SwipeActions from './plugin/SwipeActions.mjs';

/**
 * @summary A row of a Neo.list.Buffered with swipe actions: the record's content on an opaque front
 * that GO.list.plugin.SwipeActions slides aside over the leading and trailing action panels.
 *
 * Use as the list's `itemConfig: {module: MyRow}` and fill the front in `paintFront()`:
 *
 *     paintFront(front, record) {
 *         front.cn ??= [{tag: 'b'}, {tag: 'small'}];
 *         front.cn[0].text = record?.name ?? ''
 *     }
 *
 * Keep the nodes stable and change only texts and styles: a touch gesture stops when the touched
 * node leaves the DOM, so never use `html` or rebuild the front while a row may be swiped.
 * @class GO.list.SwipeItem
 * @extends Neo.component.Base
 * @see GO.list.plugin.SwipeActions
 */
class SwipeItem extends Component {
    static config = {
        /**
         * @member {String} className='GO.list.SwipeItem'
         * @protected
         */
        className: 'GO.list.SwipeItem',
        /**
         * @member {String[]} baseCls=['go-swipe-item']
         * @protected
         */
        baseCls: ['go-swipe-item'],
        /**
         * The record the list bound to this row
         * @member {Object|null} record_=null
         * @reactive
         */
        record_: null,
        /**
         * Swipe state from GO.list.plugin.SwipeActions: {offset, armed, confirming, animate, leading, trailing}
         * @member {Object|null} swipe_=null
         * @reactive
         */
        swipe_: null,
        /**
         * @member {Object} _vdom
         * @protected
         */
        _vdom: {cn: [
            {cls: ['go-swipe-panel', 'go-swipe-leading'], cn: []},
            {cls: ['go-swipe-panel', 'go-swipe-trailing'], cn: []},
            {cls: ['go-swipe-front']}
        ]}
    }

    /**
     * @summary Paints the front for the record the list bound to the row.
     * @param {Object|null} value
     * @protected
     */
    afterSetRecord(value) {
        this.paintFront(this.vdom.cn[2], value);
        this.isConstructed && this.update()
    }

    /**
     * @summary Paints the swipe state GO.list.plugin.SwipeActions handed over.
     * @protected
     */
    afterSetSwipe() {
        this.paintSwipe();
        this.isConstructed && this.update()
    }

    /**
     * @summary Fills the front with the record. Override; keep the nodes stable (see the class docs).
     * @param {Object} front vdom of the front
     * @param {Object|null} record
     */
    paintFront(front, record) {
        front.text = record?.name ?? ''
    }

    /**
     * @summary Moves the front by the offset and sizes the panel it reveals.
     * @protected
     */
    paintSwipe() {
        const {animate=false, offset=0, ...state} = this.swipe || {},
              [leading, trailing, front]           = this.vdom.cn,
              transition                           = animate ? '.25s ease-out' : 'none';

        front.style = {...front.style, transform: offset ? `translateX(${offset}px)` : null, transition: animate ? `transform ${transition}` : null};
        this.paintPanel(leading, 'leading', state, Math.max(offset, 0), transition);
        this.paintPanel(trailing, 'trailing', state, Math.max(-offset, 0), transition)
    }

    /**
     * @summary The buttons of one side share the revealed width; an armed full swipe or a confirming
     * button takes all of it.
     * @param {Object} panel vdom of the panel
     * @param {String} side 'leading' or 'trailing'
     * @param {Object} state swipe state
     * @param {Number} width revealed px
     * @param {String} transition
     * @protected
     */
    paintPanel(panel, side, state, width, transition) {
        const actions = state[side] || [];

        // buttons are built once per action list; afterwards only styles and texts change
        if (panel.cn.length !== actions.length) {
            panel.cn = actions.map((action, index) => ({
                cls : ['go-swipe-action'],
                data: {swipeAction: `${side}:${index}`},
                cn  : [{tag: 'span', cls: ['go-icon']}, {tag: 'span', cls: ['go-swipe-action-text']}]
            }))
        }

        panel.style = {width: `${width}px`, background: SwipeActions.isDisabled(actions[0], this.record) ? null : actions[0]?.color || null, transition: transition === 'none' ? null : `width ${transition}`};

        actions.forEach((action, index) => {
            const button     = panel.cn[index],
                  ref        = `${side}:${index}`,
                  confirming = state.confirming?.startsWith(side + ':'),
                  wide       = confirming ? state.confirming === ref : state.armed && index === 0,
                  narrow     = confirming || (state.armed && index !== 0),
                  disabled   = SwipeActions.isDisabled(action, this.record);

            button.cls = disabled ? ['go-swipe-action', 'go-disabled'] : ['go-swipe-action'];
            button['aria-disabled'] = disabled || null;

            button.style = {
                background: disabled ? null : action.color || null,
                transition: transition === 'none' ? null : `width ${transition}`,
                width     : `${wide ? width : narrow ? 0 : width / actions.length}px`
            };
            const icon = SwipeActions.valueOf(action, 'icon', this.record);

            button.cn[0].text = icon;
            button.cn[0].removeDom = !icon;
            button.cn[1].text = state.confirming === ref ? action.confirmText : SwipeActions.valueOf(action, 'text', this.record)
        })
    }
}

export default Neo.setupClass(SwipeItem);
