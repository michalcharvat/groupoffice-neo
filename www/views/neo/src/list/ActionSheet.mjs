import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';
import MenuList  from '../menu/List.mjs';

/**
 * @summary A phone's menu: the items slide up from the bottom edge over a dimmed screen. A tap outside, Escape or
 * a tap on an item (after its handler) closes it.
 *
 * Items are GO.menu.List items (`text`, `icon`, `disabled`, `handler`, `{separator: true}`), so a module swaps
 * `MenuList.showAt()` for `ActionSheet.show()` and drops the `target`:
 *
 *     ActionSheet.show({appName: me.appName, windowId: me.windowId, items: [
 *         {text: t('Edit'), icon: 'edit', handler: () => me.edit(record)},
 *         {separator: true},
 *         {text: t('Delete'), icon: 'delete', disabled: !canDelete, handler: () => me.delete(record)}
 *     ]})
 *
 * It is a floating root menu (role menu, arrow keys, Escape): the focus moves into it and back to where it was
 * when it closes. The mask is a separate floating component under it that swallows the closing tap.
 * @class GO.list.ActionSheet
 * @extends GO.menu.List
 * @see GO.dev.demo.MobileList
 */
class ActionSheet extends MenuList {
    static config = {
        /**
         * @member {String} className='GO.list.ActionSheet'
         * @protected
         */
        className: 'GO.list.ActionSheet',
        /**
         * @member {String[]} cls=['go-menu','go-action-sheet']
         */
        cls: ['go-menu', 'go-action-sheet']
    }

    /**
     * The dimming mask shown with the sheet
     * @member {Neo.component.Base|null} mask=null
     */
    mask = null

    /**
     * Closed by Escape or an item: the mask goes at once, so a dialog the handler opens is not under it
     * @member {Boolean} closesAtOnce=false
     */
    closesAtOnce = false

    /**
     * @summary Takes the mask away with the sheet. A close by a tap outside keeps it a moment longer, so the tap that
     * closed the sheet lands on it and not on the row below.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        const me     = this,
              {mask} = me;

        if (!value && oldValue && mask) {
            me.mask = null;
            me.closesAtOnce ? ActionSheet.dropMask(mask) : setTimeout(() => ActionSheet.dropMask(mask), 300)
        }
    }

    /**
     * @summary Drops a mask that is still shown (destroyed while open).
     * @param {...*} args
     */
    destroy(...args) {
        this.mask && ActionSheet.dropMask(this.mask);
        this.mask = null;
        super.destroy(...args)
    }

    /**
     * @param {Object} data
     * @protected
     */
    onKeyDownEscape(data) {
        this.closesAtOnce = true;
        super.onKeyDownEscape(data)
    }

    /**
     * @param {Object} node
     * @param {Object} data
     * @protected
     */
    onItemClick(node, data) {
        const record = this.store.get(this.getItemRecordId(node.id));

        // a disabled item or a separator keeps the sheet open
        record && !record.separator && !record[this.disabledField] && (this.closesAtOnce = true);
        super.onItemClick(node, data)
    }

    /**
     * @summary Destroys the mask with its DOM: neo leaves the DOM of a shown floating component on destroy(), and a
     * mount still in flight would insert it after destroy(true) (as GO.menu.List destroy()).
     * @param {Neo.component.Base} mask
     */
    static dropMask(mask) {
        if (mask.isDestroyed) return;

        const {mountFlight, vdom, windowId} = mask;

        if (mask.mounted) {
            mask.destroy(true)
        } else {
            mountFlight?.then(() => Neo.applyDeltas(windowId, {action: 'removeNode', id: vdom.id}), Neo.emptyFn);
            mask.destroy()
        }
    }

    /**
     * @summary Shows an action sheet that destroys itself once it closes.
     * @param {Object} config appName, windowId, items; any other GO.menu.List config
     * @returns {GO.list.ActionSheet}
     */
    static show(config) {
        const {appName, windowId} = config,
              mask  = Neo.create(Component, {appName, windowId, cls: ['go-action-sheet-mask'], floating: true, focusOnMount: false, hidden: true, style: {zIndex: 1099}}),
              sheet = Neo.create(this, {floating: true, hidden: true, zIndex: 1100, ...config});

        mask.hidden = false;
        sheet.mask = mask;
        sheet.destroyOnUnmount = true;
        sheet.hidden = false;
        return sheet
    }
}

export default Neo.setupClass(ActionSheet);
