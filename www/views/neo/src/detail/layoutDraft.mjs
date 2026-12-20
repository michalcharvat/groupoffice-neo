import {orderKeys, OWN_CARD, resolveFields} from '../ViewLayout.mjs';

/**
 * @summary The draft of GO.detail.LayoutWindow: pure functions over a layout (GO.ViewLayout format v2). Each returns a
 * new layout and changes only the keys it moves: the draft is a clone of the stored layout, not of the resolved one,
 * so placements of fields the editing user can't see (a module they lack) survive a save.
 *
 * `defaults` is {cardKey: {columns, fields}} of the detail's field cards (GO.detail.PropertyList `fields`, own cards),
 * `cardKeys` the field cards in the draft's order.
 *
 *     let draft = removeField(layout, 'IBAN');                       // to "Removed"
 *     draft = placeField(draft, defaults, 'IBAN', 'companyCard', {before: 'BIC'});
 *     draft = setSpan(draft, defaults, 'companyCard', 'IBAN', 12);
 * @module GO.detail.layoutDraft
 */

/**
 * Widths the editor offers: span of the 12-column grid => label
 * @type {Array<[Number, String]>}
 */
export const WIDTHS = [[12, 'Full width'], [9, '3/4'], [8, '2/3'], [6, '1/2'], [4, '1/3'], [3, '1/4']];

/**
 * Most keys of a layout list (`hiddenFields`), as the server's ViewLayout::MAX_KEYS
 * @type {Number}
 */
export const MAX_KEYS = 200;

/**
 * Most own cards of a layout, as the server's ViewLayout::MAX_OWN_CARDS
 * @type {Number}
 */
export const MAX_OWN_CARDS = 20;

/**
 * Most entries of `cards`, as the server's ViewLayout::MAX_CARDS
 * @type {Number}
 */
export const MAX_CARDS = 100;

/**
 * Longest title of an own card, in characters, as the server's ViewLayout::MAX_TITLE
 * @type {Number}
 */
export const MAX_TITLE = 100;

const keyOf = entry => typeof entry === 'string' ? entry : entry.key;

/**
 * @summary The fields a card shows in the editor, removed ones left out; unknown keys (a module the user lacks) stay.
 * @param {Object} layout
 * @param {Object} defaults
 * @param {String} cardKey
 * @returns {{key: String, span: Number, rowStart: Boolean}[]}
 */
export function canvasFields(layout, defaults, cardKey) {
    return resolveFields(cardKey, layout, {defaults}).filter(field => !field.hidden)
}

/**
 * @summary The stored entries a card would have if its field list were stored now: the resolved keys, removed and
 * unknown ones included, each as stored (with its span) or as a plain key (a default keeps its default span).
 * @param {Object} layout
 * @param {Object} defaults
 * @param {String} cardKey
 * @returns {Array<String|Object>}
 */
function entries(layout, defaults, cardKey) {
    const stored = layout.cards?.[cardKey]?.fields || [];

    return resolveFields(cardKey, layout, {defaults, editing: true})
        .map(({key}) => stored.find(entry => keyOf(entry) === key) ?? key)
}

/**
 * @summary The card a field is placed in (removed ones too), null when it is in none.
 * @param {Object} layout
 * @param {Object} defaults
 * @param {String[]} cardKeys
 * @param {String} key
 * @returns {String|null}
 */
export function cardOf(layout, defaults, cardKeys, key) {
    return cardKeys.find(cardKey => resolveFields(cardKey, layout, {defaults, editing: true}).some(f => f.key === key)) ?? null
}

/**
 * @summary Removes a field from view: it goes to `hiddenFields` ("Removed") and keeps its place for a restore.
 * @param {Object} layout
 * @param {String} key
 * @returns {Object}
 */
export function removeField(layout, key) {
    const draft = structuredClone(layout),
          list  = draft.hiddenFields || [];

    list.includes(key) || (draft.hiddenFields = [...list, key]);
    return draft
}

/**
 * @summary Shows a removed field again where it was placed (a v1 keyed cell: in its own card).
 * @param {Object} layout
 * @param {String} key
 * @returns {Object}
 */
export function restoreField(layout, key) {
    const draft = structuredClone(layout);

    draft.hiddenFields = (draft.hiddenFields || []).filter(k => k !== key);
    draft.hiddenFields.length || delete draft.hiddenFields;
    return draft
}

/**
 * @summary Places a field in a card, before or after another of its fields or at the end, and shows it. The field
 * leaves the card it was in; it keeps its own width.
 * @param {Object} layout
 * @param {Object} defaults
 * @param {String} key
 * @param {String} cardKey
 * @param {{before?: String, after?: String}} [at={}] none: at the end
 * @returns {Object}
 */
export function placeField(layout, defaults, key, cardKey, {before, after} = {}) {
    let draft = restoreField(layout, key);

    const cards   = draft.cards ||= {},
          // its own width and row start go along: stored, else its default card's
          moved   = Object.values(cards).flatMap(card => card?.fields || []).find(entry => keyOf(entry) === key)
              ?? Object.values(defaults).flatMap(card => card?.fields || []).find(entry => typeof entry === 'object' && entry.key === key)
              ?? key,
          target  = entries(draft, defaults, cardKey).filter(entry => keyOf(entry) !== key),
          anchor  = before ?? after,
          index   = anchor === undefined ? -1 : target.findIndex(entry => keyOf(entry) === anchor);

    // out of every stored card list: a key is placed once
    Object.values(cards).forEach(card => card?.fields && (card.fields = card.fields.filter(entry => keyOf(entry) !== key)));

    target.splice(index < 0 ? target.length : index + (after !== undefined ? 1 : 0), 0, moved);
    cards[cardKey] = {...cards[cardKey], fields: target};
    return draft
}

/**
 * @summary Moves a field one place earlier (-1) or later (1) among the shown fields of its card; past the first or
 * last place into the previous or next field card (at its end, or its start).
 * @param {Object} layout
 * @param {Object} defaults
 * @param {String[]} cardKeys
 * @param {String} key
 * @param {Number} delta -1 or 1
 * @returns {{layout: Object, cardKey: String, index: Number}|null} null: it can't move
 */
export function moveFieldBy(layout, defaults, cardKeys, key, delta) {
    const cardKey = cardOf(layout, defaults, cardKeys, key);

    if (!cardKey) {
        return null
    }

    const keys  = canvasFields(layout, defaults, cardKey).map(f => f.key),
          index = keys.indexOf(key),
          to    = index + delta;

    if (to >= 0 && to < keys.length) {
        return {layout: placeField(layout, defaults, key, cardKey, delta < 0 ? {before: keys[to]} : {after: keys[to]}), cardKey, index: to}
    }

    const next = cardKeys[cardKeys.indexOf(cardKey) + delta];

    if (!next) {
        return null
    }

    const first = canvasFields(layout, defaults, next)[0]?.key,
          moved = placeField(layout, defaults, key, next, delta > 0 && first ? {before: first} : {});

    return {layout: moved, cardKey: next, index: delta > 0 ? 0 : canvasFields(moved, defaults, next).length - 1}
}

/**
 * @summary Sets the width of a field in its card, the span of the 12-column grid; null: the card's default.
 * @param {Object} layout
 * @param {Object} defaults
 * @param {String} cardKey
 * @param {String} key
 * @param {Number|null} span
 * @returns {Object}
 */
export function setSpan(layout, defaults, cardKey, key, span) {
    const draft  = structuredClone(layout),
          fields = entries(draft, defaults, cardKey).map(entry => {
              if (keyOf(entry) !== key) {
                  return entry
              }

              const {rowStart} = typeof entry === 'object' ? entry : {};

              return span || rowStart ? {key, ...(span ? {span} : {}), ...(rowStart ? {rowStart} : {})} : key
          });

    draft.cards = {...draft.cards, [cardKey]: {...draft.cards?.[cardKey], fields}};
    return draft
}

/**
 * @summary The number of columns of a field card, 1-4.
 * @param {Object} layout
 * @param {Object} defaults
 * @param {String} cardKey
 * @returns {Number}
 */
export function columnsOf(layout, defaults, cardKey) {
    return layout.cards?.[cardKey]?.columns || defaults[cardKey]?.columns || 2
}

/**
 * @summary Sets the columns of a field card (1-4), the default width of its fields; fields with their own width keep
 * it.
 * @param {Object} layout
 * @param {String} cardKey
 * @param {Number} columns
 * @returns {Object}
 */
export function setColumns(layout, cardKey, columns) {
    const draft = structuredClone(layout);

    draft.cards = {...draft.cards, [cardKey]: {...draft.cards?.[cardKey], columns: Math.min(4, Math.max(1, columns))}};
    return draft
}

/**
 * @summary Shows or hides a card (or another module's card).
 * @param {Object} layout
 * @param {String} key
 * @returns {Object}
 */
export function toggleCard(layout, key) {
    const draft = structuredClone(layout),
          list  = draft.hidden || [];

    draft.hidden = list.includes(key) ? list.filter(k => k !== key) : [...list, key];
    return draft
}

/**
 * @summary Moves a card before or after another one.
 * @param {Object} layout
 * @param {String[]} keys the cards of the detail (default order)
 * @param {String} key
 * @param {String} targetKey
 * @param {String} position 'before' or 'after'
 * @returns {Object|null} null: it doesn't move
 */
export function moveCard(layout, keys, key, targetKey, position) {
    const order = orderKeys(keys, layout.order).filter(k => k !== key),
          index = order.indexOf(targetKey),
          saved = layout.order || [];

    if (key === targetKey || index < 0 || !keys.includes(key)) {
        return null
    }

    order.splice(index + (position === 'after' ? 1 : 0), 0, key);

    // cards this detail doesn't have now (a module the editing user lacks) keep their place after the card before them
    saved.forEach((k, i) => {
        if (!keys.includes(k)) {
            const before = saved.slice(0, i).reverse().find(p => order.includes(p));
            order.splice(before ? order.indexOf(before) + 1 : 0, 0, k)
        }
    });

    return {...structuredClone(layout), order}
}

/**
 * @summary Moves a card one place up (-1) or down (1).
 * @param {Object} layout
 * @param {String[]} keys
 * @param {String} key
 * @param {Number} delta
 * @returns {Object|null} null: it can't move
 */
export function moveCardBy(layout, keys, key, delta) {
    const order  = orderKeys(keys, layout.order),
          target = order[order.indexOf(key) + delta];

    return target ? moveCard(layout, keys, key, target, delta < 0 ? 'before' : 'after') : null
}

/**
 * @summary The own cards of a layout (`cards` keys `own-<n>`).
 * @param {Object} layout
 * @returns {String[]}
 */
export function ownCards(layout) {
    return Object.keys(layout.cards || {}).filter(key => OWN_CARD.test(key))
}

/**
 * @summary Why a title can't be an own card's: empty, too long or with control characters (as the server checks it).
 * @param {String} title trimmed
 * @returns {String|null} the English message, null: valid
 */
export function titleError(title) {
    return !title ? 'This field is required'
        : [...title].length > MAX_TITLE ? 'The title is too long'
        : /\p{Cc}/u.test(title) ? 'The title contains invalid characters' : null
}

/**
 * @summary The key a new own card gets: the lowest `own-<n>` no list of the layout names; null when the server's
 * limits (own cards, cards, keys in `order`) leave no room for one.
 * @param {Object} layout
 * @returns {String|null}
 */
export function newOwnCardKey(layout) {
    const used = new Set([...Object.keys(layout.cards || {}), ...layout.order || [], ...layout.hidden || []]),
          n    = Array.from({length: 999}, (_, i) => i + 1).find(i => !used.has(`own-${i}`));

    return ownCards(layout).length < MAX_OWN_CARDS && Object.keys(layout.cards || {}).length < MAX_CARDS
        && (layout.order || []).length < MAX_KEYS && n ? `own-${n}` : null
}

/**
 * @summary Adds an empty own card with 2 columns at the end of the cards: the lowest unused key `own-<n>`.
 * @param {Object} layout
 * @param {String} title plain text
 * @returns {{layout: Object, key: String}|null} null: no room (newOwnCardKey())
 */
export function addOwnCard(layout, title) {
    const key = newOwnCardKey(layout);

    if (!key) {
        return null
    }

    const draft = structuredClone(layout);

    draft.cards = {...draft.cards, [key]: {title, columns: 2, fields: []}};
    // after the stored order: cards the order doesn't name follow their predecessor, so this stays last
    draft.order = [...draft.order || [], key];
    return {layout: draft, key}
}

/**
 * @summary Renames an own card.
 * @param {Object} layout
 * @param {String} key
 * @param {String} title plain text
 * @returns {Object}
 */
export function renameOwnCard(layout, key, title) {
    const draft = structuredClone(layout);

    draft.cards[key] = {...draft.cards[key], title};
    return draft
}

/**
 * @summary Deletes an own card: its card entry and its `order` entry; all its stored fields (also those the editing
 * user can't use) go to `hiddenFields` ("Removed").
 * @param {Object} layout
 * @param {String} key
 * @returns {Object|null} null: `hiddenFields` would exceed MAX_KEYS
 */
export function deleteOwnCard(layout, key) {
    const draft  = structuredClone(layout),
          list   = draft.hiddenFields || [],
          fields = (draft.cards?.[key]?.fields || []).map(keyOf).filter(field => !list.includes(field)),
          hidden = [...list, ...new Set(fields)];

    if (hidden.length > MAX_KEYS) {
        return null
    }

    delete draft.cards?.[key];
    draft.order = (draft.order || []).filter(k => k !== key);
    hidden.length && (draft.hiddenFields = hidden);
    return draft
}
