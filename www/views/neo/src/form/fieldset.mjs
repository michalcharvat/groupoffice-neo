import Container        from '../../node_modules/neo.mjs/src/container/Base.mjs';
import NeoArray         from '../../node_modules/neo.mjs/src/util/Array.mjs';
import {t}              from '../Translate.mjs';

/**
 * @summary A titled group of form items (ExtJS Ext.form.FieldSet, GOUI fieldset): legend, then
 * the items stacked. Usually created through fieldset() below.
 *
 * collapsible: true makes the legend a button that folds the items away and back; folded
 * fields stay in the form with their values (neo's Neo.form.Fieldset disables them instead).
 * title can change after construction, e.g. to follow a field: `fieldsetCmp.title = value`.
 *
 * @class GO.form.Fieldset
 * @extends Neo.container.Base
 */
class Fieldset extends Container {
    static config = {
        className: 'GO.form.Fieldset',
        baseCls  : ['go-fieldset', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        flex     : 'none',
        /**
         * Folded: only the legend shows
         * @member {Boolean} collapsed_=false
         * @reactive
         */
        collapsed_: false,
        /**
         * The legend folds and unfolds the items
         * @member {Boolean} collapsible_=false
         * @reactive
         */
        collapsible_: false,
        /**
         * A border around legend and items (classic ExtJS `x-fieldset`), for repeated groups of fields
         * (rows of a FormGroup, steps, notification rules) that need to read as one block each
         * @member {Boolean} framed_=false
         * @reactive
         */
        framed_: false,
        /**
         * Legend text
         * @member {String} title_=''
         * @reactive
         */
        title_: ''
    }

    /**
     * @summary Adds the legend as the first item.
     * @returns {*} neo's result
     */
    createItems() {
        let me = this;

        // a direct handle, no reference (a fieldset with reference 'legend' would find itself), taken
        // before itemsCreated fires: a listener could insert another item at index 0
        me.legend = Neo.ntype({ntype: 'component', tag: 'h3', cls: ['go-fieldset-legend'], appName: me.appName, windowId: me.windowId});
        me._items.unshift(me.legend);

        return super.createItems()
    }

    /**
     * @summary Shows the fold state as a class and on the toggle button.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetCollapsed(value, oldValue) {
        this.cls = [...this.cls];   // beforeSetCls() adds or drops go-collapsed
        this.updateLegend()
    }

    /**
     * @summary Switches the legend between plain text and a toggle button.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetCollapsible(value, oldValue) {
        this.cls = [...this.cls];

        // without a toggle a folded fieldset could never be unfolded
        if (!value && this.collapsed) {
            this.collapsed = false
        } else {
            this.updateLegend()
        }
    }

    /**
     * @summary Shows the frame as a class.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetFramed(value, oldValue) {
        this.cls = [...this.cls]
    }

    /**
     * @summary Keeps the state classes when cls is replaced.
     * @param {String[]} value
     * @param {String[]} oldValue
     * @returns {String[]}
     * @protected
     */
    beforeSetCls(value, oldValue) {
        let cls = super.beforeSetCls(value, oldValue);

        NeoArray[this.collapsed   ? 'add' : 'remove'](cls, 'go-collapsed');
        NeoArray[this.collapsible ? 'add' : 'remove'](cls, 'go-collapsible');
        NeoArray[this.framed      ? 'add' : 'remove'](cls, 'go-fieldset-framed');

        return cls
    }

    /**
     * @summary Folds only a collapsible fieldset: without the toggle it could never be unfolded.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @returns {Boolean}
     * @protected
     */
    beforeSetCollapsed(value, oldValue) {
        // before construction collapsible may not be applied yet, onConstructed() checks again
        return this.isConstructed && !this.collapsible ? false : value
    }

    /**
     * @summary Shows the new title in the legend.
     * @param {String} value
     * @param {String} oldValue
     */
    afterSetTitle(value, oldValue) {
        this.updateLegend()
    }

    /**
     * @summary Applies the configs set before the legend existed and listens for its toggle button.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        // on the legend, not the fieldset: a nested fieldset's toggle must not fold this one
        if (me.collapsed && !me.collapsible) {
            me.collapsed = false
        }

        me.legend.addDomListeners({click: me.onLegendClick, delegate: '.go-fieldset-toggle', scope: me});
        me.updateLegend()
    }

    /**
     * @summary Clears the items but keeps the legend: it belongs to the fieldset, not to its items.
     * @param {Boolean} destroyItems=true
     * @param {Boolean} silent=false
     */
    removeAll(destroyItems=true, silent=false) {
        let me    = this,
            index = me.items.indexOf(me.legend);

        if (index < 0) {
            return super.removeAll(destroyItems, silent)
        }

        // removeAt() keeps the legend in, so take it out by hand
        me.items.splice(index, 1);
        me.getVdomItemsRoot().cn.splice(index, 1);
        try {
            super.removeAll(destroyItems, silent)
        } finally {
            // silent: no insert event for our own legend; the update removeAll() started renders it
            me.insert(0, me.legend, true)
        }
    }

    /**
     * @summary Removes an item, but never the legend: without it a folded fieldset could not be unfolded.
     * @param {Number} index
     * @param {Boolean} destroyItem=true
     * @param {Boolean} silent=false
     * @param {Boolean} keepMounted=false
     * @returns {Neo.component.Base|Object|null}
     */
    removeAt(index, destroyItem=true, silent=false, keepMounted=false) {
        if (this.legend && this.items[index] === this.legend) {
            return null
        }

        return super.removeAt(index, destroyItem, silent, keepMounted)
    }

    /**
     * @summary Folds or unfolds on a click (Enter and Space click a button too).
     * @param {Object} data
     * @protected
     */
    onLegendClick(data) {
        this.toggle()
    }

    /**
     * @summary Folds an unfolded fieldset, unfolds a folded one.
     */
    toggle() {
        this.collapsed = !this.collapsed
    }

    /**
     * @summary Renders the legend: the title, or a button with a chevron and the title when collapsible.
     * @protected
     */
    updateLegend() {
        let me     = this,
            legend = me.legend,   // undefined while constructing
            title  = String(me.title ?? '');

        if (!legend) {
            return
        }

        let {cls} = legend;

        NeoArray[!title && !me.collapsible ? 'add' : 'remove'](cls, 'go-fieldset-legend-empty');
        legend.cls = cls;

        if (me.collapsible) {
            let button = legend.vdom.cn?.[0];

            // the same vdom nodes each time: a new button would lose the keyboard focus
            if (button?.tag !== 'button') {
                button = {tag: 'button', type: 'button', cls: ['go-fieldset-toggle'], cn: [
                    {tag: 'i', cls: ['go-icon'], 'aria-hidden': 'true'},
                    {tag: 'span'}
                ]};
                legend.vdom.cn = [button];
                delete legend.vdom.text
            }

            button['aria-expanded'] = String(!me.collapsed);
            // an accessible name while the title is empty
            button['aria-label']    = title ? null : (me.collapsed ? t('Expand') : t('Collapse'));
            // ExtJS collapsible FieldSet: the tool on the right, ^ while open
            button.cn[0].text       = me.collapsed ? 'expand_more' : 'expand_less';
            button.cn[1].text       = title
        } else {
            legend.vdom.cn   = [];
            legend.vdom.text = title
        }

        legend.update()
    }

    /**
     * @summary Folds every collapsible fieldset inside a container, or unfolds them all when
     * all are folded already (Collapse all of the ExtJS form builder dialog).
     * @param {Neo.component.Base} container
     * @returns {Boolean|null} the new collapsed state, null when there is no collapsible fieldset
     */
    static toggleAll(container) {
        // the current items, not the component manager: it still finds children detached by removeAll(false)
        const sets = [],
              walk = cmp => cmp.items?.forEach(item => {
                  if (item instanceof Neo.component.Base) {
                      item instanceof Fieldset && item.collapsible && sets.push(item);
                      walk(item)
                  }
              });

        walk(container);

        if (!sets.length) {
            return null
        }

        const collapsed = !sets.every(s => s.collapsed);

        sets.forEach(s => s.collapsed = collapsed);

        return collapsed
    }
}

Neo.setupClass(Fieldset);

export default Fieldset;

/**
 * A titled group of form items (GOUI fieldset({legend}), ExtJS FieldSet) as a GO.form.Fieldset
 * config: legend, then the items stacked.
 *
 *     fieldset(t('Password'), [{module: PasswordField, name: 'password'}], {reference: 'passwordSet'})
 *     fieldset(t('Group'), items, {collapsible: true, collapsed: true})
 *     fieldset(t('Step 1'), items, {framed: true})
 *
 * @param {String} legend
 * @param {Object[]} items
 * @param {Object} [config] extra Fieldset config (collapsible, collapsed, reference …)
 * @returns {Object}
 */
export function fieldset(legend, items, config = {}) {
    return {
        module: Fieldset,
        title : legend,
        ...config,
        items
    }
}
