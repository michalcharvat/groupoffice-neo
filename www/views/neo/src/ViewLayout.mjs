import client         from './jmap/Client.mjs';
import ModuleRegistry from './ModuleRegistry.mjs';

/**
 * @summary Layouts of neo views set for everyone (Odoo Studio-like): which cards of a detail are hidden, their order
 * and which keyed fields are hidden. The session brings them (core/Webclient/getState `viewLayouts`, table
 * neo_view_layout), keyed by the view's className; admins and managers of the view's module change them
 * (core/Webclient/saveViewLayout). Users can't change them. Presentation only: hidden data still comes from the API.
 *
 *     getLayout('GO.community.addressbook.view.ContactDetail')   // {order: [...], hidden: [...], hiddenFields: [...]}
 *     orderKeys(['a', 'b', 'c'], ['c', 'a'])                     // ['c', 'a', 'b']
 * @module GO.ViewLayout
 */

/**
 * @summary The layout of a view, {} when it has the default one.
 * @param {String} viewKey className of the view
 * @returns {{order?: String[], hidden?: String[], hiddenFields?: String[]}}
 */
export function getLayout(viewKey) {
    return client.session?.viewLayouts?.[viewKey] || {}
}

/**
 * @summary Whether the user may change the layout of a view: an admin, or a user with the manage right on the
 * module of the view (GO.<package>.<module>.*); the server checks the same (ViewLayout::mayEdit()).
 * @param {String} viewKey
 * @returns {Boolean}
 */
export function mayEditLayout(viewKey) {
    const [, pkg, name] = (viewKey || '').split('.');

    return !!client.isAdmin || !!name && ModuleRegistry.isAvailable(pkg, name, 'mayManage')
}

/**
 * @summary Stores the layout of a view for everyone; an empty one restores the default.
 * @param {String} viewKey
 * @param {Object} layout {order, hidden, hiddenFields}
 * @returns {Promise<Object>} the stored layout, {} for the default
 */
export async function saveLayout(viewKey, layout) {
    const empty = !Object.values(layout || {}).some(keys => keys?.length),
          saved = (await client.call('core/Webclient/saveViewLayout', {viewKey, layout: empty ? null : layout})).layout || {},
          all   = client.session.viewLayouts ||= {};

    Object.keys(saved).length ? all[viewKey] = saved : delete all[viewKey];
    return saved
}

/**
 * @summary Keys in the order of a layout. A key the layout does not know (a card added later) goes after the key
 * before it in the default order, so a new card shows up where its view puts it; unknown keys of the layout are
 * dropped.
 * @param {String[]} keys the default order
 * @param {String[]} [order=[]] the layout's order
 * @returns {String[]}
 */
export function orderKeys(keys, order = []) {
    const result = order.filter((key, i) => keys.includes(key) && order.indexOf(key) === i);

    keys.forEach((key, i) => {
        if (!result.includes(key)) {
            const before = keys.slice(0, i).reverse().find(k => result.includes(k));
            result.splice(before ? result.indexOf(before) + 1 : 0, 0, key)
        }
    });

    return result
}
