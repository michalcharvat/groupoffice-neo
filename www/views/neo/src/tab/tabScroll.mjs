import HeaderToolbar from '../../node_modules/neo.mjs/src/tab/header/Toolbar.mjs';

/**
 * Every top tab bar (neo tab.Container) scrolls sideways when its tabs don't fit (tab/Container.scss). The
 * main-thread addon WS/TabScroll, which also handles GO.view.MainView's module tabs, adds:
 *
 * - the pressed tab scrolls into view (a tab picked on a phone, a card opened through a route),
 * - the classes `go-tabs-overflow`, `go-tabs-at-start`, `go-tabs-at-end` on the tab bar: the edges fade where more
 *   tabs are (tab/Container.scss),
 * - a vertical mouse wheel scrolls the tabs sideways.
 *
 * Left and right tab bars (GO.tab.SettingsCards) list their tabs top to bottom and are left alone, and so are bottom
 * ones: they don't scroll.
 * Registered while the tab bar is mounted: neo removes the DOM of an inactive card with its tab containers.
 */
const afterSetMounted = HeaderToolbar.prototype.afterSetMounted,
      destroy         = HeaderToolbar.prototype.destroy,
      addon           = () => Neo.ns('GO.main.addon.TabScroll'),
      imports         = new Map(); // windowId: the import of WS/TabScroll (a reloaded window imports again)

Neo.currentWorker?.on('disconnect', ({windowId}) => imports.delete(windowId));

/**
 * @summary Registers or unregisters the tab bar with WS/TabScroll.
 * @param {Neo.tab.header.Toolbar} bar
 * @param {Boolean} mounted
 */
async function sync(bar, mounted) {
    const {id, windowId} = bar;

    if (!mounted) {
        addon()?.unregister({id, windowId})?.catch(() => {});
        return
    }

    // only top tab bars scroll (tab/Container.scss)
    if (bar.dock !== 'top') {
        return
    }

    try {
        // one import per window: every tab bar would ask again
        imports.has(windowId) || imports.set(windowId, Neo.Main.importAddon({name: 'WS/TabScroll', windowId}).catch(e => {
            // a later tab bar tries again
            imports.delete(windowId);
            throw e
        }));
        await imports.get(windowId);
        // mounted is set before the element may be in the DOM
        await bar.promiseUpdate();

        // the long press opens a module tab's context menu; these tabs have none, it would only eat the tap
        bar.mounted && !bar.isDestroyed && await addon().register({id, ownerId: id, longPress: false, windowId})
    } catch (e) {
        // a closed window or a bar destroyed meanwhile: nothing to scroll
    }
}

HeaderToolbar.prototype.afterSetMounted = function(value, oldValue) {
    afterSetMounted.call(this, value, oldValue);
    (value || oldValue) && sync(this, value)
};

HeaderToolbar.prototype.destroy = function(...args) {
    this.mounted && sync(this, false);
    return destroy.call(this, ...args)
};
