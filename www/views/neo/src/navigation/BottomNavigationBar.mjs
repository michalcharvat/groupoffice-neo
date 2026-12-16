import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Item      from './BottomNavigationBarItem.mjs';
import {t}       from '../Translate.mjs';

/**
 * @summary Phone navigation bar at the bottom: a row of GO.navigation.BottomNavigationBarItem (icon over label,
 * count badge), the active one highlighted.
 *
 * Flutter's BottomNavigationBar (GOUI and ExtJS have none). It only shows and reports: a tap fires `select`
 * {index, item} and the owner of the bar decides what opens and sets `activeIndex` (Flutter `currentIndex`). The
 * index stays on its position when items change (a new `items` array included): the owner sets it again then, and
 * an index past the items becomes -1 (nothing marked).
 *
 *     {
 *         module     : BottomNavigationBar,
 *         activeIndex: 0,
 *         items      : [{icon: 'dashboard', text: t('Dashboard')}, {icon: 'task_alt', text: t('Tasks'), badge: 3}],
 *         listeners  : {select({index}) {this.activeIndex = index; showPage(index)}}
 *     }
 *
 * Phone rules it carries itself: the bar keeps clear of the home indicator (`env(safe-area-inset-bottom)`, needs
 * `viewport-fit=cover`), and it hides while the on-screen keyboard is open (main-thread addon `WS/VisualViewport`
 * sets `go-keyboard-open` on the page).
 * @class GO.navigation.BottomNavigationBar
 * @extends Neo.container.Base
 * @see GO.dev.demo.BottomNavigationBar
 */
class BottomNavigationBar extends Container {
    /** item changes running: neo's own item methods set `items` too, and insert() of an array calls insert() per item */
    #changing = 0
    /** the items exist (onConstructed() created them): before, `items` holds configs */
    #ready = false

    static config = {
        /**
         * @member {String} className='GO.navigation.BottomNavigationBar'
         * @protected
         */
        className: 'GO.navigation.BottomNavigationBar',
        /**
         * @member {String} ntype='go-bottom-navigation-bar'
         * @protected
         */
        ntype: 'go-bottom-navigation-bar',
        cls: ['go-bottom-nav'],
        flex: 'none',
        itemDefaults: {module: Item, flex: 1},
        layout: {ntype: 'hbox', align: 'stretch'},
        /**
         * Index of the item shown as active (Flutter `currentIndex`), -1 none. An index, not an item: after changing
         * the items the owner sets it again; one past the items becomes -1.
         * @member {Number} activeIndex_=0
         * @reactive
         */
        activeIndex_: 0,
        /**
         * Accessible name of the `<nav>` landmark
         * @member {String|null} ariaLabel_=null
         * @reactive
         */
        ariaLabel_: null,
        _vdom: {tag: 'nav', cn: []}
    }

    /**
     * @summary Marks the item at `activeIndex` active, the others not.
     * @param {Number} value
     * @param {Number} oldValue
     */
    afterSetActiveIndex(value, oldValue) {
        this.syncActive()
    }

    /**
     * @summary Names the `<nav>` landmark, "Navigation" by default.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetAriaLabel(value, oldValue) {
        this.changeVdomRootKey('aria-label', value || t('Navigation'))
    }

    /**
     * @summary Loads the keyboard watcher of the window the bar is shown in.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        const {windowId} = this;

        value && windowId && Neo.Main?.importAddon({name: 'WS/VisualViewport', windowId}).catch(() => {})
    }

    /**
     * @summary A new `items` array after construction (the user's modules changed) becomes the items: neo alone would
     * only store it. Instances in it are kept and moved to their place, configs are created, the other items destroyed.
     * @param {Object[]} value
     * @param {Object[]} oldValue
     */
    afterSetItems(value, oldValue) {
        let me = this;

        // neo's own item methods set `items` too: they all run in changeItems()
        if (!me.#ready || me.#changing || !Array.isArray(oldValue)) {
            return
        }

        const next = value || [];

        me._items = oldValue; // the items as they are rendered

        me.changeItems(() => {
            oldValue.filter(item => !next.includes(item)).forEach(item => me.remove(item, true, true));

            next.forEach((item, index) => {
                const at = me.items.indexOf(item);

                if (at < 0) {
                    me.insert(index, item)
                } else if (at !== index) {
                    me.moveTo(at, index)
                }
            })
        });

        me.update() // the removals were silent
    }

    /**
     * @summary Keeps `activeIndex` on the item at that index after an insert.
     * @param {...*} args
     * @returns {Neo.component.Base|Neo.component.Base[]}
     */
    insert(...args) {
        return this.changeItems(() => super.insert(...args))
    }

    /**
     * @summary Fires `select` {index, item} for a tapped item; `activeIndex` stays for the owner to set.
     * @param {GO.navigation.BottomNavigationBarItem} item
     * @protected
     */
    onItemClick(item) {
        this.fire('select', {index: this.items.indexOf(item), item})
    }

    /**
     * @summary Marks the active item once the items exist.
     */
    onConstructed() {
        super.onConstructed();
        // the default label: afterSetAriaLabel() does not run for the null default
        this.ariaLabel || this.afterSetAriaLabel(null);
        this.#ready = true;
        this.syncActive()
    }

    /**
     * @summary Marks nothing once all items are gone (`activeIndex` -1).
     * @param {...*} args
     */
    removeAll(...args) {
        this.changeItems(() => super.removeAll(...args))
    }

    /**
     * @summary Marks the item once its replacement is in, not in between (an index past the items becomes -1).
     * @param {...*} args
     */
    replaceAt(...args) {
        this.changeItems(() => super.replaceAt(...args))
    }

    /**
     * @summary Keeps `activeIndex` on the item at that index after a removal.
     * @param {...*} args
     * @returns {Neo.component.Base|null}
     */
    removeAt(...args) {
        return this.changeItems(() => super.removeAt(...args))
    }

    /**
     * @summary Keeps `activeIndex` on the item at that index after a swap (moveTo() swaps too).
     * @param {Number|String} item1id
     * @param {Number|String} item2id
     */
    switchItems(item1id, item2id) {
        this.changeItems(() => super.switchItems(item1id, item2id))
    }

    /**
     * @summary Runs an item change and marks the active item once the outermost change is done.
     * @param {Function} fn
     * @returns {*} what fn returns
     * @protected
     */
    changeItems(fn) {
        let me = this;

        me.#changing++;

        try {
            return fn()
        } finally {
            --me.#changing === 0 && me.syncActive()
        }
    }

    /**
     * @summary Sets `active` on the item at `activeIndex` only; an index past the items becomes -1, so an item
     * inserted there later is not active by accident.
     * @protected
     */
    syncActive() {
        let me      = this,
            {items} = me;

        if (!me.#ready) {
            return
        }

        if (me.activeIndex >= items.length || me.activeIndex < -1) {
            me.activeIndex = -1; // runs syncActive() again
            return
        }

        // a lazy item (`module: () => import()`) stays a config until it loads
        items.forEach((item, index) => Neo.typeOf(item) === 'NeoInstance' && item.active !== undefined && (item.active = index === me.activeIndex))
    }
}

export default Neo.setupClass(BottomNavigationBar);
