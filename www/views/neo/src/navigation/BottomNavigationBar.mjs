import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Item      from './BottomNavigationBarItem.mjs';
import {t}       from '../Translate.mjs';

/**
 * @summary Phone navigation bar at the bottom: a row of GO.navigation.BottomNavigationBarItem (icon over label,
 * count badge), the active one highlighted.
 *
 * Flutter's BottomNavigationBar (GOUI and ExtJS have none). It only shows and reports: a tap fires `select`
 * {index, item} and the owner of the bar decides what opens and sets `activeIndex` (Flutter `currentIndex`).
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
    /** afterSetItems() is replacing the items (removeAll() sets `items` too) */
    #replacing = false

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
         * Index of the item shown as active (Flutter `currentIndex`), -1 none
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
     * @summary A new `items` array after construction (the user's modules changed) replaces the items: neo would
     * only store the configs, without creating or rendering them.
     * @param {Object[]} value
     * @param {Object[]} oldValue
     */
    afterSetItems(value, oldValue) {
        let me = this;

        // insert() and removeAll() set `items` too, with instances only (neo clones the array on every set)
        if (me.isConstructed && !me.#replacing && Array.isArray(oldValue) && value?.some(item => Neo.typeOf(item) !== 'NeoInstance')) {
            me.#replacing = true;
            me._items     = oldValue; // removeAll() destroys the old instances

            try {
                me.removeAll(true, true);
                me.add(value || [])
            } finally {
                me.#replacing = false
            }

            me.syncActive()
        }
    }

    /**
     * @summary Keeps `activeIndex` on the item at that index after an insert.
     * @param {...*} args
     * @returns {Neo.component.Base|Neo.component.Base[]}
     */
    insert(...args) {
        const result = super.insert(...args);
        this.syncActive();
        return result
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
        this.syncActive()
    }

    /**
     * @summary Keeps `activeIndex` on the item at that index after a removal.
     * @param {...*} args
     * @returns {Neo.component.Base|null}
     */
    removeAt(...args) {
        const result = super.removeAt(...args);
        this.syncActive();
        return result
    }

    /**
     * @summary Keeps `activeIndex` on the item at that index after a swap (moveTo() swaps too).
     * @param {Number|String} item1id
     * @param {Number|String} item2id
     */
    switchItems(item1id, item2id) {
        super.switchItems(item1id, item2id);
        this.syncActive()
    }

    /**
     * @summary Sets `active` on the item at `activeIndex` only.
     * @protected
     */
    syncActive() {
        Array.isArray(this.items) && this.items.forEach((item, index) => item.active !== undefined && (item.active = index === this.activeIndex))
    }
}

export default Neo.setupClass(BottomNavigationBar);
