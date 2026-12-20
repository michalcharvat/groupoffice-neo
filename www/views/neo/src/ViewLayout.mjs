import client         from './jmap/Client.mjs';
import ModuleRegistry from './ModuleRegistry.mjs';

/**
 * @summary Layouts of neo views set for everyone (Odoo Studio-like): which cards of a detail are hidden, their order,
 * which keyed fields are hidden and (v2, `cards`) the fields, widths and columns of field cards and own cards. The session brings them (core/Webclient/getState `viewLayouts`, table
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
 * @returns {{order?: String[], hidden?: String[], hiddenFields?: String[], cards?: Object}}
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
 * @param {Object} layout {order, hidden, hiddenFields, cards}
 * @returns {Promise<Object>} the stored layout, {} for the default
 */
export async function saveLayout(viewKey, layout) {
    // a `cards` object has no length: a layout of only card settings is not empty
    const empty = !['order', 'hidden', 'hiddenFields'].some(list => layout?.[list]?.length) && !Object.keys(layout?.cards || {}).length,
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

/**
 * An own card of a layout (a card an admin added): `own-1` … `own-999`
 * @type {RegExp}
 */
export const OWN_CARD = /^own-[1-9][0-9]{0,2}$/;

/**
 * @summary A field of a card as an object: a key string or {key, span, rowStart}.
 * @param {String|Object} field
 * @returns {{key: String, span?: Number, rowStart?: Boolean}}
 */
const fieldEntry = field => typeof field === 'string' ? {key: field} : field;

/**
 * @summary The fields a field card shows by a layout (format v2, `cards`), in order, with their spans of the 12-column
 * grid. A card's stored `fields` win over its default ones; a field placed in another card leaves its default card;
 * a default field the layout mentions nowhere (a module added it later) goes after the default field before it. Keys
 * that are unknown or in `hiddenFields` are left out (while editing, hidden ones stay with `hidden: true`). The span:
 * the stored one, else the card default's, else 12 / columns.
 *
 *     resolveFields('companyCard', {cards: {companyCard: {columns: 3}}}, {defaults: {companyCard: {columns: 2, fields: ['IBAN']}}})
 *     // [{key: 'IBAN', span: 4, rowStart: false, hidden: false}]
 * @param {String} cardKey
 * @param {Object} [layout={}] {hiddenFields, cards}
 * @param {Object} [context] {defaults: {cardKey: {columns, fields}} of the detail's field cards, known: key => Boolean
 *     (declared for the entity), editing: keep hidden fields}
 * @returns {{key: String, span: Number, rowStart: Boolean, hidden: Boolean}[]}
 */
export function resolveFields(cardKey, layout = {}, {defaults = {}, known = () => true, editing = false} = {}) {
    const cards        = layout.cards || {},
          stored       = cards[cardKey] || {},
          base         = defaults[cardKey] || {},
          defaultsList = (base.fields || []).map(fieldEntry),
          hiddenFields = layout.hiddenFields || [],
          placed       = new Set(Object.values(cards).flatMap(card => (card?.fields || []).map(f => fieldEntry(f).key)));
    let fields;

    if (stored.fields) {
        // the stored sequence as it is (fields moved in, own cards); new default fields after their predecessor
        fields = stored.fields.map(fieldEntry);
        defaultsList.forEach((field, i) => {
            if (!placed.has(field.key) && !hiddenFields.includes(field.key)) {
                const before = defaultsList.slice(0, i).reverse().find(d => fields.some(f => f.key === d.key));
                fields.splice(before ? fields.findIndex(f => f.key === before.key) + 1 : 0, 0, field)
            }
        })
    } else {
        // a field moved to another card is not reclaimed by its default card
        fields = defaultsList.filter(field => !placed.has(field.key))
    }

    const columns = stored.columns || base.columns || 2,
          own     = new Map(defaultsList.map(field => [field.key, field]));

    return fields
        .filter((field, i) => known(field.key) && fields.findIndex(f => f.key === field.key) === i
            && (editing || !hiddenFields.includes(field.key)))
        .map(field => ({
            key     : field.key,
            span    : field.span || own.get(field.key)?.span || 12 / columns,
            rowStart: !!(field.rowStart || own.get(field.key)?.rowStart),
            hidden  : hiddenFields.includes(field.key)
        }))
}
