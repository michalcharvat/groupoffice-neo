import NeoButton  from '../../node_modules/neo.mjs/src/button/Base.mjs';
import Toolbar    from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button     from '../button/Button.mjs';
import UploadButton from '../component/UploadButton.mjs';
import MenuList   from '../menu/List.mjs';
import {t}        from '../Translate.mjs';

/**
 * Toolbar buttons that don't fit go to a ⋮ menu at the end of the toolbar (classic ExtJS toolbar overflow, GOUI
 * Toolbar overflowMenu): on a phone a module card's actions would run off the screen otherwise.
 *
 * Every plain Neo.toolbar.Base takes part (the toolbars GO builds); neo's own subclasses (tab bars, grid headers,
 * paging) and panel headers don't. `overflowMenu: false` in a toolbar's config leaves it out (a toolbar that is a
 * layout, not a row of actions: GO.view.MainView's top bar and module tabs).
 *
 * - The main-thread addon WS/ToolbarOverflow measures the toolbar and its items while it is mounted, and on every
 *   resize or change sends their widths (`goToolbarOverflow`).
 * - computeOverflow() picks the buttons to move: first the ones left of the spacer ('->'), from the last towards the
 *   first, then the ones right of it from the first on. So the first actions and the actions at the right end (Add)
 *   stay as long as they can. Only buttons move; fields, labels, the search button, a ⋮ button and the leading phone
 *   navigation (go-show-west / go-hide-west sidebar, go-show-center back button) stay.
 * - A moved button gets the class `go-tb-overflowed` (display: none, toolbar/Base.scss) and the ⋮ button shows. Its
 *   menu item runs the button's click; a button with a menu shows that menu below ⋮, a toggle button shows checked.
 * - A toolbar that already has a ⋮ menu (an item with `isOverflowMenu: true`, GO.grid.ListToolbar's) gets no
 *   second one: that menu lists the moved buttons first (overflowMenuItems(); a ⋮ with its own `menu`, GO.detail.Panel's,
 *   gets them through syncOverflowMenu()).
 *
 * Desktop: nothing changes while everything fits.
 */

/**
 * @summary Which toolbar items go to the overflow menu.
 * @param {Object} config
 * @param {Object[]} config.items     the shown items in order: {id, width, grow: true for the spacer (it needs no room),
 *                                    movable: false for an item that has to stay}
 * @param {Number}   config.width     the toolbar's room for its items
 * @param {Number}   [config.gap=0]   space between two items
 * @param {Number}   [config.menuWidth=0] the ⋮ button the menu needs, 0 when it is there anyway
 * @returns {String[]} ids of the items to move, empty when everything fits
 */
export function computeOverflow({items, width, gap = 0, menuWidth = 0}) {
    const sum = list => list.reduce((total, item) => total + item.width, 0) + gap * Math.max(0, list.length - 1);

    if (sum(items) <= width) {
        return []
    }

    const spacer = items.findIndex(item => item.grow),
          start  = items.slice(0, spacer < 0 ? items.length : spacer),
          end    = spacer < 0 ? [] : items.slice(spacer + 1),
          order  = [...start.reverse(), ...end].filter(item => item.movable !== false),
          moved  = [];

    let used = sum(items) + (menuWidth ? menuWidth + gap : 0);

    for (const item of order) {
        if (used <= width) {
            break
        }

        moved.push(item.id);
        used -= item.width + gap
    }

    return moved
}

// windowId: the import of WS/ToolbarOverflow, one per window (a reloaded window imports again)
const imports = new Map();

Neo.currentWorker?.on('disconnect', ({windowId}) => imports.delete(windowId));
const MENU_WIDTH = 48, // the ⋮ button (toolbar button height) until it was measured
      addon      = () => Neo.ns('GO.main.addon.ToolbarOverflow'),
      construct       = Toolbar.prototype.construct,
      afterSetMounted = Toolbar.prototype.afterSetMounted,
      destroy         = Toolbar.prototype.destroy;

/**
 * @summary Whether a toolbar takes part: GO's plain toolbars, not neo's subclasses or panel headers.
 * @param {Neo.toolbar.Base} toolbar
 * @returns {Boolean}
 */
export function takesPart(toolbar) {
    return toolbar.constructor === Toolbar && toolbar.overflowMenu !== false && !toolbar.cls?.includes('neo-header-toolbar')
}

/**
 * @summary Whether an item may go to the menu: a button, but not a ⋮ menu itself, the search button, the phone
 * navigation (go-show-west, go-hide-west, go-show-center: the way back to the list must stay on screen), a link (`url`: the browser
 * follows only a click on the anchor) or a button whose menu is its own class (a StoreMenu loads its items when it
 * opens; the overflow menu can only repeat plain item lists).
 * @param {Neo.component.Base} item
 * @returns {Boolean}
 */
export function movable(item) {
    const {cls, menu} = item;

    return item instanceof NeoButton && !item.isOverflowMenu && item.icon !== 'more_vert' && !item.url &&
        !['go-show-west', 'go-hide-west', 'go-show-center'].some(name => cls?.includes(name)) &&
        item.className !== 'GO.toolbar.SearchButton' && (!menu || Array.isArray(menu) || !menu.module)
}

/**
 * @summary Starts or stops measuring the toolbar.
 * @param {Neo.toolbar.Base} toolbar
 * @param {Boolean} mounted
 */
async function sync(toolbar, mounted) {
    const {id, windowId} = toolbar;

    if (!mounted) {
        addon()?.unregister({id, windowId})?.catch(() => {});
        return
    }

    try {
        imports.has(windowId) || imports.set(windowId, Neo.Main.importAddon({name: 'WS/ToolbarOverflow', windowId})
            .catch(e => {
                // a later toolbar tries again
                imports.delete(windowId);
                throw e
            }));
        await imports.get(windowId);

        // mounted is set before the element may be in the DOM
        for (let attempt = 0; attempt < 5 && toolbar.mounted && !toolbar.isDestroyed; attempt++) {
            if (await addon().register({id, windowId})) {
                return
            }

            await toolbar.timeout(50 * 2 ** attempt)
        }
    } catch (e) {
        // a closed window or a toolbar destroyed meanwhile: nothing to measure
    }
}

/**
 * @summary The ⋮ menu that lists the moved buttons: an item with `isOverflowMenu` that is shown, else the toolbar's own.
 * @param {Neo.toolbar.Base} toolbar
 * @returns {Neo.component.Base|null}
 */
export function menuButton(toolbar) {
    return toolbar.items.find(item => item.isOverflowMenu && !item.hidden && !item.isOwnOverflowMenu) ||
        toolbar.items.find(item => item.isOwnOverflowMenu) || null
}

/**
 * @summary Moves the buttons computeOverflow() picks and shows or hides ⋮.
 * @param {Object} data the goToolbarOverflow event: {id, width, gap, items: [{id, width, grow}]}
 */
function onOverflow(data) {
    const me = this;

    if (data.id !== me.id || me.isDestroyed) {
        return
    }

    const byId   = new Map(me.items.map(item => [item.id, item])),
          other  = me.items.find(item => item.isOverflowMenu && !item.hidden && !item.isOwnOverflowMenu),
          own    = me.items.find(item => item.isOwnOverflowMenu),
          items  = data.items.filter(item => item.id !== own?.id).map(item => ({
              ...item, movable: byId.has(item.id) && movable(byId.get(item.id))
          })),
          ownWidth = data.items.find(item => item.id === own?.id)?.width,
          moved  = new Set(computeOverflow({...data, items, menuWidth: other ? 0 : ownWidth || MENU_WIDTH}));

    me.items.forEach(item => item.cls?.includes('go-tb-overflowed') !== moved.has(item.id) &&
        item.toggleCls('go-tb-overflowed', moved.has(item.id)));

    if (moved.size && !other && !own) {
        me.add({
            module           : Button,
            icon             : 'more_vert',
            cls              : ['go-tb-overflow-button'],
            flex             : 'none',
            isOverflowMenu   : true,
            isOwnOverflowMenu: true,
            tooltip          : t('More options'),
            handler          : () => me.showOverflowMenu()
        })
    } else if (own) {
        own.hidden = !moved.size || !!other
    }
}

/**
 * @summary The menu items of the moved buttons, in toolbar order. GO.grid.ListToolbar puts them above its own.
 * @returns {Object[]}
 */
Toolbar.prototype.overflowMenuItems = function() {
    const me = this;

    return me.items.filter(item => item.cls?.includes('go-tb-overflowed') && !item.hidden).map(button => {
        const tooltip = button.tooltip?.text ?? button.tooltip;

        return {
            // a native title last (amd crew's Add Certificate From File)
            text    : button.text || (typeof tooltip === 'string' ? tooltip : '') || button.ariaLabel || button.vdom?.title || '',
            icon    : button.icon,
            iconCls : button.iconCls,
            disabled: button.disabled,
            ...button.enableToggle ? {checked: !!button.pressed} : {},
            // disabled or hidden while the menu was open: nothing
            handler : () => button.disabled || button.hidden || button.isDestroyed ? null : button.menu
                ? me.showOverflowButtonMenu(button) : button.onClick({component: button, detail: 0, id: button.id}),
            // the menu's own file chooser (GO.menu.List upload item); the files go through the button
            ...button instanceof UploadButton ? {
                upload : {multiple: button.multiple, directory: button.directory, accept: button.accept},
                handler: ({files}) => button.disabled || button.hidden || button.isDestroyed ? null : button.onInputChange({files})
            } : {}
        }
    })
};

/**
 * @summary Shows the moved buttons below ⋮.
 */
Toolbar.prototype.showOverflowMenu = function() {
    const me = this;

    MenuList.showAt({appName: me.appName, windowId: me.windowId, target: menuButton(me)?.id, items: me.overflowMenuItems()})
};

/**
 * @summary Shows the menu of a moved menu button below ⋮ (its own place is not shown). A button with a handler too
 * (GO.button.SplitButton) has its own action first.
 * @param {Neo.button.Base} button
 * @returns {Promise<void>}
 */
Toolbar.prototype.showOverflowButtonMenu = async function(button) {
    const me = this;

    if (button.beforeShowMenu && await button.beforeShowMenu(button) === false) {
        return
    }

    const menu  = liveItems(button, Array.isArray(button.menu) ? button.menu : button.menu?.items || []),
          items = button.handler ? [{
              text   : button.text,
              icon   : button.icon,
              iconCls: button.iconCls,
              handler: () => button.callHandler({component: button, detail: 0, id: button.id})
          }, {separator: true}, ...menu] : menu;

    me.isDestroyed || MenuList.showAt({appName: me.appName, windowId: me.windowId, target: menuButton(me)?.id, items})
};

/**
 * @summary Menu items of a button with the disabled state of its own menu: an item disabled there since
 * (setMenuItemDisabled()) stays disabled.
 * @param {Neo.button.Base} button
 * @param {Object[]} items
 * @returns {Object[]}
 */
function liveItems(button, items) {
    const live = button.menuList?.store;

    return items.map(item => item?.id != null && live?.get(item.id) ? {...item, disabled: !!live.get(item.id).disabled} : item)
}

/**
 * @summary Puts the moved buttons at the top of the own menu of an `isOverflowMenu` button that has a `menu`
 * (GO.detail.Panel's ⋮), and takes those of an earlier opening out. GO.button.Button calls it before the menu opens.
 * @param {Neo.button.Base} button
 */
Toolbar.prototype.syncOverflowMenu = function(button) {
    const list  = button.menuList,
          items = list?.items || [],
          own   = items.filter(item => !item?.isOverflowItem),
          moved = this.overflowMenuItems();

    if (list && (moved.length || own.length !== items.length)) {
        list.items = [...moved.length ? [...moved, {separator: true}].map(item => ({...item, isOverflowItem: true})) : [],
            ...liveItems(button, own)]
    }
};

Toolbar.prototype.construct = function(config) {
    construct.call(this, config);
    takesPart(this) && this.addDomListeners({goToolbarOverflow: onOverflow, scope: this})
};

Toolbar.prototype.afterSetMounted = function(value, oldValue) {
    afterSetMounted.call(this, value, oldValue);
    takesPart(this) && (value || oldValue) && sync(this, value)
};

Toolbar.prototype.destroy = function(...args) {
    this.mounted && takesPart(this) && sync(this, false);
    return destroy.call(this, ...args)
};
