import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';

/**
 * @summary A menu that holds components instead of items (ExtJS menu with a grid or form in it, Ext.menu.Menu
 * `items: [component]`): a floating panel aligned to a button, closed like GO.menu.List by focus leaving it, a
 * mousedown outside it and Escape.
 *
 * As a button's `menu` (the button toggles it; neo builds it with the button as align target):
 *
 *     {module: Button, text: t('E-mails'), menu: {module: ComponentMenu, items: [{module: LinkedMailGrid, ...}]}}
 *
 * Or from code, destroyed once it closes:
 *
 *     ComponentMenu.showAt({appName, windowId, target: button.id, items: [{module: GridPanel, ...}]})
 *
 * Give the content a size (`style: {width, height}` on the menu or its item): a grid has none of its own. A picker
 * that a field inside opens belongs to the menu, its field is in the menu's parent chain, so using it keeps the menu
 * open.
 * @class GO.menu.ComponentMenu
 * @extends Neo.container.Base
 */
class ComponentMenu extends Container {
    static config = {
        className: 'GO.menu.ComponentMenu',
        cls      : ['go-component-menu'],
        floating : true,
        hidden   : true
    }

    /**
     * Body-level mousedown listener while the menu is shown
     * @member {Object|null} bodyPointerListener=null
     */
    bodyPointerListener = null
    /**
     * Set by showAt(): destroy the menu once it closes
     * @member {Boolean} destroyOnClose=false
     */
    destroyOnClose = false
    /**
     * When the pointer last went down on the toggle button (ms): the focus then moves to the button, and its click
     * closes the menu
     * @member {Number} toggleDownAt=0
     */
    toggleDownAt = 0

    /**
     * @summary Escape inside the menu closes it. The root is focusable (tabIndex -1) for content without a focusable
     * node, so that Escape still reaches it.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.vdom.tabIndex = -1;
        // a listener returning false stops the others of the menu
        me.addDomListeners({keydown: data => {data.key === 'Escape' && me.close()}, scope: me})
    }

    /**
     * @summary Follows the outside mousedown while shown, and destroys a showAt() menu once it closed.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        let me = this;

        if (oldValue === undefined) {
            return
        }

        me.syncOutsidePointerListener(value);

        // the removal of the DOM comes first
        !value && me.destroyOnClose && setTimeout(() => me.isDestroyed || me.destroy(), 0)
    }

    /**
     * @summary Hides the menu: focus returns to where it came from (the button).
     */
    close() {
        this.hidden || (this.hidden = true)
    }

    /**
     * @summary Removes the body listener with the menu.
     * @param {...*} args
     */
    destroy(...args) {
        this.syncOutsidePointerListener(false);
        super.destroy(...args)
    }

    /**
     * @summary The DOM id of the button that toggles the menu (a button's `menu`), null for a showAt() menu: a click on
     * its target closes it and the target's handler opens a new one.
     * @returns {String|null}
     * @protected
     */
    getToggleTarget() {
        return this.destroyOnClose ? null : this.align?.target || null
    }

    /**
     * @summary Whether a DOM event path runs through the menu or one of its components (a field's picker as well).
     * @param {Object[]} [path]
     * @returns {Boolean}
     * @protected
     */
    isInside(path) {
        const ids = path?.map(node => node?.id).filter(Boolean) || [];

        return Neo.manager.Component.getParentPath(ids).includes(this.id)
    }

    /**
     * @summary Whether a DOM event path runs through the button that toggles the menu (getToggleTarget()).
     * @param {Object[]} [path]
     * @returns {Boolean}
     * @protected
     */
    isTogglePath(path) {
        const target = this.getToggleTarget();

        return !!target && !!path?.some(node => node?.id === target)
    }

    /**
     * @summary A mousedown outside the menu closes it; one on its toggle button leaves that to the button's click.
     * @param {Object} data
     * @protected
     */
    onBodyMouseDown(data) {
        let me = this;

        if (me.isTogglePath(data.path)) {
            me.toggleDownAt = Date.now()
        } else if (me.mounted && !me.isInside(data.path)) {
            me.close()
        }
    }

    /**
     * @summary Focus leaving the menu closes it, except to its button under the pointer, whose click toggles it.
     * @param {Object} data
     * @protected
     */
    onFocusLeave(data) {
        super.onFocusLeave(data);

        let me        = this,
            {oldPath} = data,
            related   = data.relatedTarget && [data.relatedTarget];

        // `oldPath` is the DOM event's path: where the focus went for a focusin, where it was for a focusout, whose
        // `relatedTarget` is then where it went. A focusout paired late (neo's focusin gap) is a move inside the menu.
        if (!me.mounted || (me.isInside(oldPath) && me.isInside(related))) {
            return
        }

        // a keyboard move to the button closes it: no later leave would
        if ((me.isTogglePath(oldPath) || me.isTogglePath(related)) && Date.now() - me.toggleDownAt < 1000) {
            return
        }

        me.close()
    }

    /**
     * @summary Listens to mousedown at the body while the menu is shown: dialogs lie outside the app's main view.
     * @param {Boolean} attach
     * @protected
     */
    syncOutsidePointerListener(attach) {
        let me = this;

        if (attach && !me.bodyPointerListener) {
            me.bodyPointerListener = {mousedown: me.onBodyMouseDown, scope: me, vnodeId: 'document.body'};
            me.addDomListeners(me.bodyPointerListener)
        } else if (!attach && me.bodyPointerListener) {
            me.removeDomListeners(me.bodyPointerListener);
            me.bodyPointerListener = null
        }
    }

    /**
     * @summary Shows a menu below a DOM element; it destroys itself once it closes.
     * @param {Object} config appName, windowId, target (DOM id), items, optional align
     * @returns {GO.menu.ComponentMenu}
     */
    static showAt({target, align, ...config}) {
        const menu = Neo.create(this, {
            align : {edgeAlign: 't100-b100', target, ...align},
            hidden: true,
            ...config
        });

        menu.destroyOnClose = true;
        menu.hidden = false;
        return menu
    }
}

export default Neo.setupClass(ComponentMenu);
