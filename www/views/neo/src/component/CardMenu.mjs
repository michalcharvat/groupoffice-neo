import Container        from '../../node_modules/neo.mjs/src/container/Base.mjs';
import ComponentManager from '../../node_modules/neo.mjs/src/manager/Component.mjs';

/**
 * @summary Buttons that select a card of a card layout elsewhere (GOUI CardMenu, detached).
 *
 * The neo tab container keeps its own header; this menu sits in any toolbar and switches a card container
 * referenced by `cards`. Each button item has a `value`; setting the menu's `value` presses that button
 * and shows its card: `cardMap[value]` or the button's index. A value without a button (a calendar span
 * no button stands for) presses none and still shows its mapped card. A button without its own handler
 * sets the value on click; the menu fires `change` after a value change.
 *
 *     {module: CardMenu, reference: 'viewButtons', cards: 'cards', cardMap: {day: 0, week: 0, month: 1},
 *      items: [{module: Button, value: 'day', text: t('Day')}, {module: Button, value: 'month', text: t('Month')}]}
 *     // later, e.g. on a route
 *     me.getReference('viewButtons').value = 'month'
 *
 * A `value` in the config presses its button once built and shows its card when the card container exists by
 * then (a sibling built later keeps its own `activeIndex` until the next value).
 * @class GO.component.CardMenu
 * @extends Neo.container.Base
 */
class CardMenu extends Container {
    static config = {
        className: 'GO.component.CardMenu',
        baseCls  : ['go-card-menu', 'neo-container'],
        layout   : {ntype: 'hbox'},
        /**
         * The card container: its reference (looked up from the menu's ancestors) or the component
         * @member {String|Neo.container.Base|null} cards=null
         */
        cards: null,
        /**
         * value → card index; a value without an entry shows the card of its button's index
         * @member {Object|null} cardMap=null
         */
        cardMap: null,
        /**
         * The selected view, see the class summary
         * @member {*} value_=null
         */
        value_: null
    }

    /**
     * @summary Gives every button without a handler one that selects its value.
     * @protected
     */
    createItems() {
        let me = this;

        // a constructed button keeps its handler: spreading it would build a second one
        me._items = (me._items || []).map(item => item.handler || item.value === undefined || item.isConstructed ? item : {
            ...item,
            handler: () => me.value = item.value
        });

        super.createItems()
    }

    /**
     * @summary The card container `cards` names.
     * @returns {Neo.container.Base|null}
     */
    getCards() {
        const {cards} = this;

        if (typeof cards !== 'string') {
            return cards || null
        }

        // the nearest ancestor that holds it
        for (const parent of ComponentManager.getParents(this)) {
            const found = parent.getReference(cards);

            if (found) {
                return found
            }
        }

        return null
    }

    /**
     * @summary Applies a `value` from the config once the buttons exist.
     */
    onConstructed() {
        super.onConstructed();

        this.value != null && this.sync()
    }

    /**
     * @summary Presses the button of the value and shows its card.
     * @protected
     */
    sync() {
        let me = this;

        const index  = me.items.findIndex(item => item.value === me.value),
              card   = me.cardMap?.[me.value] ?? index,
              target = me.getCards();

        me.items.forEach(item => item.value !== undefined && (item.pressed = item.value === me.value));
        target && card >= 0 && (target.layout.activeIndex = card)
    }

    /**
     * Triggered after the value config got changed
     * @param {*} value
     * @param {*} oldValue
     * @protected
     */
    afterSetValue(value, oldValue) {
        let me = this;

        // during construction the items are still configs: onConstructed() applies the value
        if (!me.isConstructed) {
            return
        }

        me.sync();
        me.fire('change', {value, oldValue})
    }
}

export default Neo.setupClass(CardMenu);
