import NeoButton from '../../node_modules/neo.mjs/src/button/Base.mjs';
import NeoArray  from '../../node_modules/neo.mjs/src/util/Array.mjs';
import MenuList  from '../menu/List.mjs';

/**
 * GO button (GOUI btn()): flat by default, Material Symbols icons by name.
 *
 *     {module: Button, icon: 'add', ui: 'primary'}   // GOUI cls "filled primary" (dialogs; the main button of a center grid toolbar is GO.button.SplitButton)
 *     {module: Button, icon: 'search', cls: ['small']} // GOUI cls "small"
 *     {module: Button, icon: 'map', text: t('Map'), enableToggle: true, handler() {showMap(this.pressed)}} // ExtJS enableToggle
 *
 * Looks (go/shared/_components.scss): cls `go-link-button` (a link), `go-round-button` (icon in a circle,
 * text below; with `go-success` / `go-danger` a coloured circle).
 */
class Button extends NeoButton {
    static config = {
        className: 'GO.button.Button',
        /**
         * Material Symbols ligature, e.g. 'add', 'more_vert'. Use iconCls for Font Awesome.
         * @member {String|null} icon_=null
         */
        icon_: null,
        /**
         * 'ghost' = GOUI default (flat), 'primary' = "filled primary", 'secondary' = "outlined"
         * @member {String} ui='ghost'
         */
        ui: 'ghost',
        useRippleEffect: false,
        /**
         * A click toggles `pressed` before the handler runs, shown in the pressed look (ExtJS enableToggle)
         * @member {Boolean} enableToggle=false
         */
        enableToggle: false,
        /**
         * Run the handler on every click of a double click; by default the second click runs nothing
         * (GOUI allowFastClick), so a double-clicked Delete or Add acts once
         * @member {Boolean} allowFastClick=false
         */
        allowFastClick: false
    }

    /**
     * @summary A toggle button starts unpressed (a Boolean, so it renders aria-pressed) with the pressed look.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        if (me.enableToggle) {
            me.pressed === null && (me.pressed = false);
            me.addCls('go-toggle')
        }

        me.addDomListeners({mouseenter: me.onMenuMouseEnter, scope: me})
    }

    /**
     * @summary True for the second (third, ...) click of a double click, which runs no action unless allowFastClick
     * (GOUI ev.detail < 2). Subclasses that act in their own onClick() check it first.
     * @param {Object} data the click event data
     * @returns {Boolean}
     */
    isRepeatClick(data) {
        // detail is the click count: 0 for a keyboard or scripted click, undefined for a held repeat step
        return !this.allowFastClick && data?.detail > 1
    }

    /**
     * @summary The handler runs once per double click, unless allowFastClick.
     * @param {Object} data
     */
    callHandler(data) {
        this.isRepeatClick(data) || super.callHandler(data)
    }

    /**
     * @summary With a sibling's menu open, the pointer on this menu button opens this menu instead (GOUI
     * onMenuMouseEnter): moving along a toolbar of menu buttons switches menus without clicks.
     */
    async onMenuMouseEnter() {
        let me   = this,
            open = me.menu && me.menuList?.hidden !== false &&
                me.parent?.items?.find?.(item => item !== me && item.menuList?.hidden === false);

        if (open) {
            // focus on this button first: the closing menu then hands no focus back to its own button, and Escape
            // in this menu returns here
            await Neo.main.DomAccess.focus({id: me.id, windowId: me.windowId});
            open.menuList && (open.menuList.hidden = true);
            me.toggleMenu()
        }
    }

    /**
     * @summary enableToggle: flips `pressed`, then neo runs the handler.
     * @param {Object} data
     */
    onClick(data) {
        // neo's onClick swallows the click that releases a held repeat; a toggle button has no repeat.
        // The second click of a double click runs no handler (callHandler), so it does not toggle either
        this.enableToggle && !this.isRepeatClick(data) && (this.pressed = !this.pressed);
        super.onClick(data)
    }

    /**
     * Called with the button before its menu opens; it may set a new `menu`. Its Promise holds the menu
     * until it settles, false keeps the menu closed.
     * @member {Function|null} beforeShowMenu=null
     */
    beforeShowMenu = null

    /**
     * The pending beforeShowMenu() result, null: none
     * @member {Promise|null} menuOpening=null
     * @protected
     */
    menuOpening = null

    /**
     * @summary Runs beforeShowMenu() before the menu opens, then toggles it. An `isOverflowMenu` button's menu gets the
     * toolbar's buttons that don't fit first (src/toolbar/overflow.mjs).
     * @returns {Promise<void>}
     */
    async toggleMenu() {
        let me      = this,
            opening = me.menuList?.hidden !== false;

        if (me.beforeShowMenu && opening) {
            // a second click while the hook runs would start it again
            if (me.menuOpening) {
                return
            }

            try {
                if (await (me.menuOpening = me.beforeShowMenu(me)) === false) {
                    return
                }
            } finally {
                me.menuOpening = null
            }
        }

        // a toolbar's ⋮: the buttons that don't fit lead its menu (src/toolbar/overflow.mjs)
        if (opening && me.isOverflowMenu) {
            // the latest list: a menu replaced meanwhile builds a new one, which super.toggleMenu() shows
            for (let ready; ready !== me.menuListReady;) {
                await (ready = me.menuListReady)
            }

            Neo.getComponent(me.parentId)?.syncOverflowMenu?.(me)
        }

        return super.toggleMenu()
    }

    /**
     * Menus are GO.menu.List: items may have an `icon`
     */
    afterSetMenu(value, oldValue) {
        if (Array.isArray(value)) {
            value = {module: MenuList, items: value}
        } else if (value && !value.module) {
            value = {module: MenuList, ...value}
        }

        super.afterSetMenu(value, oldValue)
    }

    /**
     * Enables or disables one item of the menu, e.g. "Delete" by the permission level
     * of the shown entity, without building the menu again
     * @param {String} id the item's `id`
     * @param {Boolean} disabled
     * @returns {Promise<void>}
     */
    async setMenuItemDisabled(id, disabled) {
        await this.menuListReady;

        const record = this.menuList?.store.get(id);

        record && (record.disabled = disabled)
    }

    /**
     * @summary Shows the Material icon in the glyph node, unless iconCls is set.
     * @param {String|null} value
     */
    afterSetIcon(value) {
        setIcon(this)
    }

    /**
     * @summary Font Awesome iconCls wins over the Material icon.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetIconCls(value, oldValue) {
        super.afterSetIconCls(value, oldValue);
        setIcon(this)
    }
}

/**
 * @summary Shows one glyph in a neo button's glyph node: the Font Awesome iconCls when set,
 * else the Material Symbols ligature `icon`, else none (both at once would overlap).
 *
 * Also used by GO.tab.HeaderButton.
 * @param {Neo.button.Base} button
 */
export function setIcon(button) {
    let {icon, iconCls, iconNode} = button,
        material = !!icon && !iconCls;

    NeoArray.toggle(iconNode.cls, 'go-icon', material);

    if (material) {
        iconNode.text = icon
    } else {
        delete iconNode.text
    }

    iconNode.removeDom = !material && !iconCls;
    button.update()
}

export default Neo.setupClass(Button);
