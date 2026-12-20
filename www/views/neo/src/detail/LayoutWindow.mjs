import Container  from '../../node_modules/neo.mjs/src/container/Base.mjs';
import TextField  from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Toolbar    from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button     from '../button/Button.mjs';
import {escapeHtml} from '../Format.mjs';
import MenuList   from '../menu/List.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import {notifyError} from '../Notify.mjs';
import {focusWithoutTooltip} from '../tooltip.mjs';
import {fmt, t}   from '../Translate.mjs';
import ConfirmDialog from '../view/ConfirmDialog.mjs';
import TextPrompt from '../view/TextPrompt.mjs';
import {saveLayout} from '../ViewLayout.mjs';
import Window, {headerTools} from '../Window.mjs';
import {addOwnCard, canvasFields, cardOf, columnsOf, deleteOwnCard, moveCard, moveCardBy, moveFieldBy, newOwnCardKey,
        placeField, removeField, renameOwnCard, restoreField, setColumns, setSpan, titleError, toggleCard,
        WIDTHS} from './layoutDraft.mjs';

/**
 * @summary Names of the standard items of a detail whose card has no title
 * @type {Object<String, String>}
 */
const NAMES = {customFields: 'Custom fields', moduleCards: 'Cards of other modules', links: 'Links'};

/**
 * @summary Drag and drop groups (main thread addon WS/DragDrop): the cards of the canvas, and fields (tiles of the
 * canvas and items of the catalogue). Two groups, so a card dragged over a card body passes on to the card list.
 */
const CARDS_GROUP  = 'go-layout-cards',
      FIELDS_GROUP = 'go-layout-fields';

/**
 * @summary A DOM id part of a key, one per key: other characters (and `_`) as `_<hex>_`.
 * @param {String} key
 * @returns {String}
 */
const safe = key => String(key).replace(/[^A-Za-z0-9-]/g, c => '_' + c.charCodeAt(0).toString(16) + '_');

/**
 * @summary The text of a width: 'Full width' translated, fractions as they are.
 * @param {String} label GO.detail.layoutDraft WIDTHS label
 * @returns {String}
 */
const widthText = label => label.includes('/') ? label : t(label);

/**
 * @summary Editor of the layout of a detail for everyone (⋮ Customize layout, GO.ViewLayout format v2): a canvas of
 * the detail's cards and a catalogue of fields. A field card shows its fields as tiles in the 12-column grid (label,
 * the shown record's value, width, ⋮, remove); other cards are one row of fixed content with show/hide and their v1
 * keyed fields. Fields move by drag and drop, Alt+Arrow keys or the tile's ⋮ menu; a card's `Columns` set the default
 * width of its fields. Removed fields and declared fields not placed wait in the catalogue (Add, or drag them in).
 * `New card` adds an own card (a title, `own-<n>`) that can be renamed and deleted (its fields go to "Removed");
 * default cards can't. The detail previews every change; Save stores it, Reset restores the default, Cancel (or closing) drops the draft.
 * The draft logic is GO.detail.layoutDraft. Desktop only: the detail offers no menu item on a phone.
 *
 *     LayoutWindow.show(detailPanel)
 * @class GO.detail.LayoutWindow
 * @extends GO.Window
 */
class LayoutWindow extends Window {
    static config = {
        /**
         * @member {String} className='GO.detail.LayoutWindow'
         * @protected
         */
        className   : 'GO.detail.LayoutWindow',
        cls         : ['go-layout-window'],
        modal       : true,
        trapFocus   : true,
        title       : t('Customize layout'),
        headerConfig: headerTools('popout', 'maximize', 'close'),
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * The GO.detail.Panel whose layout is edited
         * @member {GO.detail.Panel|null} panel=null
         */
        panel: null
    }

    /**
     * The edited layout {order, hidden, hiddenFields, cards}
     * @member {Object} draft={}
     */
    draft = {}

    /**
     * The stored layout, shown again when the window closes without saving
     * @member {Object} stored={}
     */
    stored = {}

    /**
     * The fields the entity declares (ModuleRegistry loadDetailFields()): key => field
     * @member {Map<String, Object>} catalogue
     */
    catalogue = new Map()

    /**
     * The tile, card or catalogue item that has the focus (a DOM event path node), for Alt+Arrow
     * @member {Object|null} focused=null
     */
    focused = null

    /**
     * The card a field added from the catalogue goes to: the field card focused last
     * @member {String|null} lastCard=null
     */
    lastCard = null

    /**
     * Values of the declared fields for the record the detail shows: key => HTML, null for none
     * @member {Map<String, String|null>} values
     */
    values = new Map()

    /**
     * @summary Builds the canvas, the catalogue with its search, and the Reset / Cancel / Save buttons.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.stored    = me.panel.viewLayout;
        me.draft     = structuredClone(me.stored);
        me.catalogue = me.panel.fieldCatalogue || new Map();

        me.items = [{
            ntype: 'component',
            cls  : ['go-layout-note'],
            flex : 'none',
            html : escapeHtml(t('The layout applies to everyone. It hides data from view only: hidden data is still available through exports and the API.'))
        }, {
            module: Container,
            cls   : ['go-layout-main'],
            flex  : 1,
            layout: {ntype: 'hbox', align: 'stretch'},
            items : [{
                ntype    : 'component',
                reference: 'canvas',
                cls      : ['go-layout-editor'],
                flex     : 1,
                html     : ''
            }, {
                module: Container,
                cls   : ['go-layout-catalogue-panel'],
                flex  : 'none',
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{
                    module         : TextField,
                    reference      : 'search',
                    flex           : 'none',
                    hideLabel      : true,
                    placeholderText: t('Search fields'),
                    listeners      : {change: () => me.render()}
                }, {
                    ntype    : 'component',
                    reference: 'catalogue',
                    cls      : ['go-layout-catalogue-scroller'],
                    flex     : 1,
                    html     : ''
                }]
            }]
        }, {
            ntype    : 'component',
            reference: 'status',
            cls      : ['go-layout-status'],
            flex     : 'none',
            role     : 'status',
            html     : ''
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : [{
                module : Button,
                text   : t('Reset'),
                handler: () => me.change({})
            }, '->', {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.close()
            }, {
                module   : Button,
                reference: 'saveButton',
                ui       : 'primary',
                text     : t('Save'),
                handler  : () => me.onSave()
            }]
        }]
    }

    /**
     * @summary Puts the detail in edit mode, listens to the canvas and the catalogue (once: a popped-out window only
     * loads the drag and drop addon again) and renders them.
     */
    onConstructed() {
        super.onConstructed();

        const me     = this,
              panel  = me.panel,
              status = me.getReference('status');

        status.vdom['aria-live'] = 'polite';
        status.update();

        ['canvas', 'catalogue'].forEach(ref => me.getReference(ref).addDomListeners([
            {click: me.onClick, delegate: '.go-layout-button', scope: me},
            {keydown: me.onKeyDown, scope: me},
            {focusin: me.onFocusIn, scope: me},
            {goDrop: me.onDrop, scope: me},
            {goHotKey: me.onMoveKey, scope: me}
        ]));

        panel.setEditingLayout(true);
        // the opener of a popped-out editor may show another record
        panel.on('showRecord', me.onShowRecord, me);
        me.render();
        me.initWindow(me.windowId);

        const entity = panel.record ? panel.getEntityName(panel.record) : panel.entityName;

        entity && ModuleRegistry.loadDetailFields(entity).then(catalogue => {
            if (!me.isDestroyed) {
                me.catalogue = catalogue;
                me.render()
            }
        })
    }

    /**
     * @summary A popped-out editor (or one returned to the page) needs the drag and drop addon in its new window.
     * @param {String} value
     * @param {String} oldValue
     * @protected
     */
    afterSetWindowId(value, oldValue) {
        super.afterSetWindowId?.(value, oldValue);

        if (oldValue && value) {
            this.unregisterKeys(oldValue);
            this.initWindow(value)
        }
    }

    /**
     * @summary Takes Alt+Arrow of the canvas out of a window's WS/HotKeys (a closed popup: nothing to do).
     * @param {String} windowId
     * @protected
     */
    unregisterKeys(windowId) {
        const canvas = this.getReference('canvas');

        canvas && Promise.resolve(Neo.ns('GO.main.addon.HotKeys')?.unregister({id: canvas.id, windowId})).catch(() => {})
    }

    /**
     * @summary The detail shows another record: its values on the tiles.
     * @param {Object} data {record}
     * @protected
     */
    onShowRecord({record}) {
        record !== this.valuesRecord && this.render()
    }

    /**
     * @summary Loads the main thread addons in a window: drag and drop (WS/DragDrop; the data attributes of the canvas
     * and the catalogue declare the drags and drops) and Alt+Arrow on the canvas (WS/HotKeys, which prevents the
     * browser's own Alt+Arrow, e.g. Back).
     * @param {String} windowId
     * @returns {Promise<void>}
     * @protected
     */
    async initWindow(windowId) {
        const me = this;

        try {
            await Promise.all(['WS/DragDrop', 'WS/HotKeys'].map(name => Neo.Main.importAddon({name, windowId})));
            me.isDestroyed || await Neo.ns('GO.main.addon.HotKeys').register({id: me.getReference('canvas').id, windowId,
                combos: ['Alt+ArrowUp', 'Alt+ArrowDown', 'Alt+ArrowLeft', 'Alt+ArrowRight'], within: true})
        } catch (e) {
            console.error('GO.detail.LayoutWindow: drag and drop or Alt+Arrow', e)
        }
    }

    /**
     * @summary Takes the detail out of edit mode, with the stored layout.
     * @param {...*} args
     */
    destroy(...args) {
        const panel = this.panel;

        this.unregisterKeys(this.windowId);
        panel && !panel.isDestroyed && panel.un('showRecord', this.onShowRecord, this);

        if (panel && !panel.isDestroyed) {
            panel.viewLayout = this.stored;
            panel.setEditingLayout(false)
        }

        super.destroy(...args)
    }

    /**
     * @summary The default fields and columns of the detail's field cards: {cardKey: {columns, fields}}.
     * @returns {Object}
     * @protected
     */
    getDefaults() {
        return Object.fromEntries(this.panel.getReference('scroller').items.filter(item => item.isFieldCard)
            .map(item => [item.layoutKey, {columns: item.columns, fields: item.fields}]))
    }

    /**
     * @summary The cards of the detail in the draft's order: {key, title, field (a field card), children (other
     * modules' cards)}.
     * @returns {Object[]}
     * @protected
     */
    getCards() {
        const scroller = this.panel.getReference('scroller'),
              items    = scroller.items.filter(item => !item.layoutKey?.startsWith('#'));

        return items.map(item => ({
            key     : item.layoutKey,
            title   : item.layoutTitle || item.title || (NAMES[item.layoutKey] ? t(NAMES[item.layoutKey]) : item.layoutKey),
            field   : !!item.isFieldCard,
            lines   : !!item.isFieldCard && item.look === 'lines',
            own     : !!item.ownCard,
            children: item.layoutKey === 'moduleCards'
                ? item.cards.map(card => ({key: card.className, title: card.title || card.className}))
                : []
        }))
    }

    /**
     * @summary The label of a field: declared, registered by a v1 keyed cell, else its key.
     * @param {String} key
     * @returns {String}
     * @protected
     */
    labelOf(key) {
        const label = this.catalogue.get(key)?.label;

        return (typeof label === 'function' ? label() : label) || this.panel.layoutFields.get(key) || key
    }

    /**
     * @summary The values of the declared fields for the record the detail shows, computed once per record.
     * @returns {Promise<Map<String, String|null>>}
     * @protected
     */
    async getValues() {
        const me     = this,
              record = me.panel.record;

        if (me.valuesRecord !== record || me.valuesCatalogue !== me.catalogue) {
            const catalogue = me.catalogue;

            me.valuesRecord    = record;
            me.valuesCatalogue = catalogue;

            const values = new Map(await Promise.all([...catalogue].map(async ([key, field]) => {
                try {
                    const value = record ? await me.panel.fieldValue(field, record) : null;

                    // several values (an array) show side by side
                    return [key, value === null ? null : [].concat(value).map(v => typeof v === 'object' ? ('html' in v ? String(v.html ?? '') : escapeHtml(String(v.email ?? ''))) : escapeHtml(String(v))).join(', ')]
                } catch (e) {
                    return [key, null]
                }
            })));

            // a later record or catalogue took over meanwhile: its values win
            me.valuesRecord === record && me.valuesCatalogue === catalogue && (me.values = values)
        }

        return me.values
    }

    /**
     * @summary Renders the canvas and the catalogue from the draft, then takes the focus to an element.
     * @param {String|null} [focusId=null] DOM id to focus
     * @returns {Promise<void>}
     * @protected
     */
    async render(focusId = null) {
        const me     = this,
              values = await me.getValues();

        if (me.isDestroyed) {
            return
        }

        const canvas    = me.getReference('canvas'),
              catalogue = me.getReference('catalogue');

        canvas.html    = me.canvasHtml(values);
        catalogue.html = me.catalogueHtml();

        if (focusId) {
            await Promise.all([canvas.promiseUpdate(), catalogue.promiseUpdate()]).catch(() => {});
            me.isDestroyed || focusWithoutTooltip(me, {id: focusId})
        }
    }

    /**
     * @summary A button of the editor.
     * @param {String} action data-action
     * @param {Object} data {key, card}
     * @param {String} icon Material Symbols name
     * @param {String} label tooltip and accessible name
     * @param {String} [extra=''] more attributes
     * @returns {String} HTML
     * @protected
     */
    buttonHtml(action, {key = '', card = ''}, icon, label, extra = '') {
        const e  = escapeHtml,
              id = this.buttonId(action, {key, card});

        return `<button type="button" id="${e(id)}" class="go-layout-button" data-action="${action}" data-key="${e(key)}"`
            + ` data-card="${e(card)}" title="${e(label)}" aria-label="${e(label)}"${extra}>`
            + `<i class="go-icon" aria-hidden="true">${icon}</i></button>`
    }

    /**
     * @summary DOM id of a button of the editor.
     * @param {String} action
     * @param {Object} data {key, card}
     * @returns {String}
     * @protected
     */
    buttonId(action, {key = '', card = ''}) {
        return `${this.id}__${action}-${safe(card)}-${safe(key)}`
    }

    /**
     * @summary DOM id of a tile, a card or a catalogue item.
     * @param {String} kind tile, card or item
     * @param {String} key
     * @returns {String}
     * @protected
     */
    domId(kind, key) {
        return `${this.id}__${kind}-${safe(key)}`
    }

    /**
     * @summary The cards: field cards with their tiles, other cards as one row of fixed content.
     * @param {Map<String, String|null>} values
     * @returns {String} HTML
     * @protected
     */
    canvasHtml(values) {
        const me       = this,
              e        = escapeHtml,
              b        = me.buttonHtml.bind(me),
              draft    = me.draft,
              hidden   = draft.hidden || [],
              defaults = me.getDefaults(),
              cards    = me.getCards(),
              v1Fields = [...me.panel.layoutFieldCards].filter(([key]) => !me.catalogue.has(key));

        const cardHtml = ({key, title, field, lines, own, children}, i) => {
            const isHidden = hidden.includes(key),
                  columns  = field && columnsOf(draft, defaults, key),
                  header   = `<header class="go-layout-card-header">`
                      + `<span class="go-layout-handle go-layout-card-handle" title="${e(t('Drag to move'))}"><i class="go-icon" aria-hidden="true">drag_indicator</i></span>`
                      + `<h4>${e(title)}</h4>`
                      // a card of lines has no grid: no columns
                      + (field && !lines ? `<span class="go-layout-columns">${e(t('Columns'))}`
                          + b('columns', {card: key}, 'remove', t('Remove column'), columns <= 1 ? ' disabled' : '')
                          + `<span>${columns}</span>`
                          + b('columns', {card: key, key: '+'}, 'add', t('Add column'), columns >= 4 ? ' disabled' : '')
                          + `</span>` : '')
                      // an own card is never hidden (the server refuses it): it is renamed or deleted
                      + (own ? b('rename', {key}, 'edit', t('Rename')) + b('deletecard', {key}, 'delete', t('Delete'))
                          : b('toggle', {key}, isHidden ? 'visibility_off' : 'visibility', isHidden ? t('Show') : t('Hide'), ` aria-pressed="${!isHidden}"`))
                      + b('up', {key}, 'arrow_upward', t('Move up'), i === 0 ? ' disabled' : '')
                      + b('down', {key}, 'arrow_downward', t('Move down'), i === cards.length - 1 ? ' disabled' : '')
                      + `</header>`;

            let body;

            if (field) {
                const tiles = canvasFields(draft, defaults, key).map(f => me.tileHtml(f, key, values));

                body = `<div class="go-layout-card-body" id="${e(me.domId('body', key))}" role="list" aria-label="${e(title)}"`
                    + ` data-go-drag=".go-layout-tile" data-go-drag-handle=".go-layout-tile-handle" data-go-drop=""`
                    + ` data-go-drop-group="${FIELDS_GROUP}" data-go-drop-pos="between" data-go-drop-horizontal="true"`
                    + ` data-go-drop-accept="${e(JSON.stringify([['.go-layout-tile', '.go-layout-tile, .go-layout-card-end']]))}">`
                    + tiles.join('')
                    + `<div class="go-layout-card-end${tiles.length ? '' : ' go-layout-card-empty'}" id="${e(me.domId('end', key))}" data-record-id="${e(key)}">`
                    + (tiles.length ? '' : e(t('Drop fields here'))) + `</div></div>`
            } else {
                const rows = [
                    ...children.map(child => ({key: child.key, title: child.title, action: 'toggle', off: hidden.includes(child.key)})),
                    ...v1Fields.filter(([, card]) => card === key).map(([fieldKey]) => ({key: fieldKey, title: me.labelOf(fieldKey), action: 'field',
                        off: (draft.hiddenFields || []).includes(fieldKey)}))
                ];

                body = `<p class="go-layout-fixed">${e(t('Fixed content'))}</p>`
                    + (rows.length ? `<ul class="go-layout-list">` + rows.map(row => `<li class="go-layout-row${row.off ? ' go-layout-row-hidden' : ''}">`
                        + `<span>${e(row.title)}</span>`
                        + b(row.action, {key: row.key}, row.off ? 'visibility_off' : 'visibility', row.off ? t('Show') : t('Hide'), ` aria-pressed="${!row.off}"`)
                        + `</li>`).join('') + `</ul>` : '')
            }

            return `<section class="go-layout-card${isHidden ? ' go-layout-card-hidden' : ''}${field ? ' go-layout-field-card' : ''}"`
                + ` id="${e(me.domId('card', key))}" data-record-id="${e(key)}" tabindex="0" aria-label="${e(title)}">`
                + header + body + `</section>`
        };

        // own cards hold declared fields only
        const newCard = me.catalogue.size && newOwnCardKey(draft)
            ? `<button type="button" class="go-layout-button go-layout-new-card" id="${e(me.buttonId('newcard', {}))}" data-action="newcard">`
                + `<i class="go-icon" aria-hidden="true">add</i>${e(t('New card'))}</button>`
            : '';

        return `<div class="go-layout-canvas" id="${e(me.domId('canvas', 'root'))}" data-go-drag=".go-layout-card"`
            + ` data-go-drag-handle=".go-layout-card-handle" data-go-drop=".go-layout-card" data-go-drop-group="${CARDS_GROUP}"`
            + ` data-go-drop-pos="between">${cards.map(cardHtml).join('')}</div>` + newCard
    }

    /**
     * @summary A field on the canvas: handle, label, value (dimmed "-" when empty), width, ⋮ and remove. A field the
     * user doesn't have (a module they lack) shows dimmed without a value; it can still move or go.
     * @param {{key: String, span: Number}} field
     * @param {String} cardKey
     * @param {Map<String, String|null>} values
     * @returns {String} HTML
     * @protected
     */
    tileHtml({key, span, rowStart}, cardKey, values) {
        const me        = this,
              e         = escapeHtml,
              b         = me.buttonHtml.bind(me),
              available = me.catalogue.has(key),
              value     = available ? values.get(key) : null,
              label     = available ? me.labelOf(key) : key,
              // a value without a cell (an icon list, the name header) or a line takes the whole row: no width
              block     = me.catalogue.get(key)?.cell === false || me.isLinesCard(cardKey),
              width     = WIDTHS.find(([s]) => s === span)?.[1] || `${span}/12`;

        return `<div class="go-layout-tile go-layout-span-${block ? 12 : span}${rowStart ? ' go-layout-row-start' : ''}${available ? '' : ' go-layout-tile-unavailable'}"`
            + ` id="${e(me.domId('tile', key))}" data-record-id="${e(key)}" data-card="${e(cardKey)}" role="listitem" tabindex="0"`
            + ` aria-label="${e(label)}">`
            + `<span class="go-layout-handle go-layout-tile-handle" title="${e(t('Drag to move'))}"><i class="go-icon" aria-hidden="true">drag_indicator</i></span>`
            + `<div class="go-layout-tile-text"><span class="go-layout-tile-label">${e(label)}</span>`
            // the detail's styles for the value (name header, icon lists)
            + `<div class="go-layout-tile-value go-detail-scroller" inert>${available ? (value || '<span class="go-layout-empty">-</span>') : e(t('Not available to you'))}</div></div>`
            + (block ? '' : `<button type="button" class="go-layout-button go-layout-width" id="${e(me.domId('width', key))}" data-action="width"`
                + ` data-key="${e(key)}" data-card="${e(cardKey)}" title="${e(t('Width'))}" aria-label="${e(t('Width') + ': ' + widthText(width))}">${e(widthText(width))}</button>`)
            + b('menu', {key, card: cardKey}, 'more_vert', t('More options'))
            + b('remove', {key, card: cardKey}, 'close', t('Remove'))
            + `</div>`
    }

    /**
     * @summary The catalogue: "Removed" fields and declared fields not placed, filtered by the search. The whole list
     * is a drop zone: a tile dropped on it is removed, also when it is empty.
     * @returns {String} HTML
     * @protected
     */
    catalogueHtml() {
        const me       = this,
              e        = escapeHtml,
              b        = me.buttonHtml.bind(me),
              draft    = me.draft,
              defaults = me.getDefaults(),
              // placed: shown on the canvas, or stored in a card this detail doesn't have now (another module's)
              shown    = new Set([...Object.keys(defaults).flatMap(card => canvasFields(draft, defaults, card).map(f => f.key)),
                  ...Object.values(draft.cards || {}).flatMap(card => (card?.fields || []).map(f => typeof f === 'string' ? f : f.key))]),
              query    = String(me.getReference('search')?.value || '').trim().toLowerCase(),
              match    = key => !query || me.labelOf(key).toLowerCase().includes(query),
              removed  = (draft.hiddenFields || []).filter(match),
              fields   = [...me.catalogue.keys()].filter(key => !shown.has(key) && !removed.includes(key) && !(draft.hiddenFields || []).includes(key) && match(key));

        const item = key => {
            const declared = me.catalogue.has(key),
                  label    = me.labelOf(key);

            return declared
                ? `<div class="go-layout-tile go-layout-item" id="${e(me.domId('item', key))}" data-record-id="${e(key)}" tabindex="0" aria-label="${e(label)}">`
                    + `<span class="go-layout-handle go-layout-tile-handle" title="${e(t('Drag to move'))}"><i class="go-icon" aria-hidden="true">drag_indicator</i></span>`
                    + `<span class="go-layout-item-label">${e(label)}</span>`
                    + b('add', {key}, 'add', t('Add'))
                    + b('addto', {key}, 'playlist_add', t('Add to card'))
                    + `</div>`
                // a v1 keyed cell, or a saved key no card shows now: back where it was only
                : `<div class="go-layout-item" id="${e(me.domId('item', key))}" data-record-id="${e(key)}" tabindex="0" aria-label="${e(label)}">`
                    + `<span class="go-layout-item-label">${e(label)}</span>`
                    + b('restore', {key}, 'undo', t('Restore'))
                    + `</div>`
        };

        const group = (title, keys) => keys.length
            ? `<h5 class="go-layout-group">${e(title)}</h5>` + keys.map(item).join('')
            : '';

        const html = group(t('Removed'), removed) + group(t('Fields'), fields);

        return `<div class="go-layout-catalogue" id="${e(me.domId('catalogue', 'root'))}" data-go-drag=".go-layout-tile"`
            + ` data-go-drag-handle=".go-layout-tile-handle" data-go-drop="" data-go-drop-group="${FIELDS_GROUP}"`
            + ` data-go-drop-accept="${e(JSON.stringify([['.go-layout-tile', '.go-layout-catalogue-drop']]))}">`
            + `<div class="go-layout-catalogue-drop" id="${e(me.domId('catalogue', 'drop'))}" aria-label="${e(t('Fields'))}">`
            + (html || `<p class="go-layout-empty-text">${e(query ? t('No fields match') : t('Drop a field here to remove it'))}</p>`)
            + `</div></div>`
    }

    /**
     * @summary The field cards in the draft's order.
     * @returns {String[]}
     * @protected
     */
    fieldCardKeys() {
        return this.getCards().filter(card => card.field).map(card => card.key)
    }

    /**
     * @summary The title of a card.
     * @param {String} key
     * @returns {String}
     * @protected
     */
    titleOf(key) {
        return this.getCards().find(card => card.key === key)?.title || key
    }

    /**
     * @summary Shows a draft in the detail and the editor, focuses an element and announces the change.
     * @param {Object} draft
     * @param {String|null} [focusId=null]
     * @param {String} [message=''] for the aria-live region
     * @protected
     */
    change(draft, focusId = null, message = '') {
        const me = this;

        me.draft = draft;
        me.panel.previewLayout(draft);
        me.render(focusId);
        me.getReference('status').html = escapeHtml(message)
    }

    /**
     * @summary Shows a field's new place: focuses its tile and says where it is ("Birthday: Contact, position 3").
     * @param {Object} draft
     * @param {String} key
     * @protected
     */
    changeField(draft, key) {
        const me       = this,
              defaults = me.getDefaults(),
              card     = cardOf(draft, defaults, me.fieldCardKeys(), key),
              index    = card ? canvasFields(draft, defaults, card).findIndex(f => f.key === key) : -1;

        me.change(draft, index < 0 ? null : me.domId('tile', key), index < 0 ? '' : t('{field}: {card}, position {position}')
            .replace('{field}', me.labelOf(key)).replace('{card}', me.titleOf(card)).replace('{position}', index + 1))
    }

    /**
     * @summary Removes a field from the canvas, to "Removed"; the focus goes to the next tile, or the card.
     * @param {String} key
     * @param {String} cardKey
     * @protected
     */
    removeTile(key, cardKey) {
        const me    = this,
              keys  = canvasFields(me.draft, me.getDefaults(), cardKey).map(f => f.key),
              next  = keys[keys.indexOf(key) + 1] ?? keys[keys.indexOf(key) - 1];

        me.change(removeField(me.draft, key), next ? me.domId('tile', next) : me.domId('card', cardKey),
            t('{field}: removed').replace('{field}', me.labelOf(key)))
    }

    /**
     * @summary Restores a removed v1 keyed cell (or a saved key nobody shows) into its own card; the focus goes to the
     * search, the item is gone.
     * @param {String} key
     * @protected
     */
    restore(key) {
        this.change(restoreField(this.draft, key), this.getReference('search').getInputElId?.() || null,
            t('{field}: restored').replace('{field}', this.labelOf(key)))
    }

    /**
     * @summary Adds a field from the catalogue to the end of a card (default: the field card focused last, else the
     * first).
     * @param {String} key
     * @param {String} [cardKey]
     * @protected
     */
    addField(key, cardKey) {
        const me    = this,
              cards = me.fieldCardKeys(),
              card  = cardKey || (cards.includes(me.lastCard) ? me.lastCard : cards[0]);

        card && me.changeField(placeField(me.draft, me.getDefaults(), key, card), key)
    }

    /**
     * @summary A click on a button of the canvas or the catalogue.
     * @param {Object} event
     * @protected
     */
    onClick(event) {
        const me   = this,
              node = event.path?.find(n => n.cls?.includes('go-layout-button')),
              {action, key, card} = node?.data || {};

        if (!action) {
            return
        }

        const cards = me.getCards().map(c => c.key);
        let draft;

        switch (action) {
            case 'toggle':
                return me.change(toggleCard(me.draft, key), node.id);
            case 'field':
                return me.change((me.draft.hiddenFields || []).includes(key) ? restoreField(me.draft, key) : removeField(me.draft, key), node.id);
            case 'up':
            case 'down': {
                draft = moveCardBy(me.draft, cards, key, action === 'up' ? -1 : 1);

                if (!draft) {
                    return
                }

                const index = draft.order.indexOf(key),
                      // at the top or bottom the button disables: the other one takes the focus
                      edge  = action === 'up' ? index === 0 : index === draft.order.length - 1;

                return me.change(draft, edge ? me.buttonId(action === 'up' ? 'down' : 'up', {key}) : node.id)
            }
            case 'columns': {
                const columns = columnsOf(me.draft, me.getDefaults(), card) + (key === '+' ? 1 : -1),
                      edge    = columns <= 1 || columns >= 4;

                return me.change(setColumns(me.draft, card, columns),
                    edge ? me.buttonId('columns', {card, key: key === '+' ? '' : '+'}) : node.id)
            }
            case 'remove':
                return me.removeTile(key, card);
            case 'restore':
                return me.restore(key);
            case 'add':
                return me.addField(key);
            case 'width':
                return me.showMenu(node.id, me.widthItems(key, card));
            case 'menu':
                return me.showMenu(node.id, me.tileMenuItems(key, card));
            case 'addto':
                return me.showMenu(node.id, me.cardItems(cardKey => me.addField(key, cardKey)));
            case 'newcard':
                return me.newCard();
            case 'rename':
                return me.renameCard(key, node.id);
            case 'deletecard':
                return me.deleteCard(key, node.id)
        }
    }

    /**
     * @summary Asks for the title of an own card (plain text, checked as the server does).
     * @param {String} title the dialog's title
     * @param {String} [value='']
     * @returns {Promise<String|null>} null: cancelled
     * @protected
     */
    askTitle(title, value = '') {
        // closes with the editor
        return TextPrompt.ask({appName: this.appName, windowId: this.windowId, ownerComponent: this, title, label: t('Title'), value,
            validator: text => titleError(text) && t(titleError(text))})
    }

    /**
     * @summary Adds an own card at the end of the canvas, with the title the user gives.
     * @returns {Promise<void>}
     * @protected
     */
    async newCard() {
        const me    = this,
              draft = me.draft,
              title = await me.askTitle(t('New card'));

        // the draft changed meanwhile (Reset, another window's action): the answer is for the old one
        if (title === null || me.isDestroyed || me.draft !== draft) {
            return
        }

        const added = addOwnCard(draft, title);

        added && me.change(added.layout, me.domId('card', added.key), fmt(t('{card}: added'), {card: title}))
    }

    /**
     * @summary Renames an own card.
     * @param {String} key
     * @param {String} focusId the Rename button
     * @returns {Promise<void>}
     * @protected
     */
    async renameCard(key, focusId) {
        const me    = this,
              draft = me.draft,
              title = await me.askTitle(t('Rename'), draft.cards?.[key]?.title || '');

        title !== null && !me.isDestroyed && me.draft === draft && me.change(renameOwnCard(draft, key, title), focusId)
    }

    /**
     * @summary Deletes an own card, after asking when it holds fields; its fields go to "Removed". When "Removed" would
     * get too many keys the draft stays as it is and the user is told.
     * @param {String} key
     * @param {String} focusId the Delete button
     * @returns {Promise<void>}
     * @protected
     */
    async deleteCard(key, focusId) {
        const me     = this,
              owner  = {appName: me.appName, windowId: me.windowId, ownerComponent: me},
              before = me.draft,
              title  = before.cards?.[key]?.title || key,
              draft  = deleteOwnCard(before, key);

        if (!draft) {
            await ConfirmDialog.alert({...owner, title: t('Delete'), message: t('Too many removed fields: add some of them back first, then delete the card.')});
            me.isDestroyed || focusWithoutTooltip(me, {id: focusId});
            return
        }

        if ((before.cards?.[key]?.fields || []).length && !await ConfirmDialog.ask({...owner, title: t('Delete'),
            message: fmt(t("Delete the card '{card}'? Its fields go to Removed."), {card: title})})) {
            me.isDestroyed || focusWithoutTooltip(me, {id: focusId});
            return
        }

        // the draft changed while the question was open: the answer is for the old one
        if (!me.isDestroyed && me.draft === before) {
            const cards = me.getCards().map(card => card.key),
                  index = cards.indexOf(key),
                  next  = cards[index + 1] ?? cards[index - 1];

            me.change(draft, next ? me.domId('card', next) : null, fmt(t('{card}: deleted'), {card: title}))
        }
    }

    /**
     * @summary Shows a menu below a button.
     * @param {String} target DOM id
     * @param {Object[]} items
     * @protected
     */
    showMenu(target, items) {
        MenuList.showAt({appName: this.appName, windowId: this.windowId, target, align: {edgeAlign: 't0-b0'}, items})
    }

    /**
     * @summary Whether a card of the detail is a field card in the lines look (GO.detail.PropertyList `look: 'lines'`).
     * @param {String} cardKey
     * @returns {Boolean}
     * @protected
     */
    isLinesCard(cardKey) {
        const card = this.panel.getReference('scroller').items.find(item => item.layoutKey === cardKey);
        return !!card?.isFieldCard && card.look === 'lines'
    }

    /**
     * @summary Items of the field cards, the handler gets the card's key.
     * @param {Function} handler
     * @param {String} [except] a card not to offer
     * @returns {Object[]}
     * @protected
     */
    cardItems(handler, except) {
        return this.fieldCardKeys().filter(key => key !== except).map(key => ({text: this.titleOf(key), handler: () => handler(key)}))
    }

    /**
     * @summary Items of a field's widths: Card default and the spans.
     * @param {String} key
     * @param {String} cardKey
     * @returns {Object[]}
     * @protected
     */
    widthItems(key, cardKey) {
        const me   = this,
              set  = span => me.changeField(setSpan(me.draft, me.getDefaults(), cardKey, key, span), key),
              span = canvasFields(me.draft, me.getDefaults(), cardKey).find(f => f.key === key)?.span;

        return [
            {text: t('Card default'), handler: () => set(null)},
            ...WIDTHS.map(([s, label]) => ({text: widthText(label), group: 'width', checked: s === span, handler: () => set(s)}))
        ]
    }

    /**
     * @summary The ⋮ menu of a tile: Move earlier, Move later, Move to card, Width, Remove.
     * @param {String} key
     * @param {String} cardKey
     * @returns {Object[]}
     * @protected
     */
    tileMenuItems(key, cardKey) {
        const me   = this,
              move = delta => me.moveTile(key, delta),
              to   = me.cardItems(card => me.changeField(placeField(me.draft, me.getDefaults(), key, card), key), cardKey);

        return [
            {text: t('Move earlier'), icon: 'arrow_back', handler: () => move(-1)},
            {text: t('Move later'), icon: 'arrow_forward', handler: () => move(1)},
            {text: t('Move to card'), icon: 'drive_file_move', disabled: !to.length, items: to},
            ...me.catalogue.get(key)?.cell === false || me.isLinesCard(cardKey) ? [] : [{text: t('Width'), icon: 'width', items: me.widthItems(key, cardKey)}],
            {separator: true},
            {text: t('Remove'), icon: 'close', handler: () => me.removeTile(key, cardKey)}
        ]
    }

    /**
     * @summary Moves a tile one place earlier or later, past the ends into the previous or next field card.
     * @param {String} key
     * @param {Number} delta
     * @protected
     */
    moveTile(key, delta) {
        const me   = this,
              step = moveFieldBy(me.draft, me.getDefaults(), me.fieldCardKeys(), key, delta);

        step && me.changeField(step.layout, key)
    }

    /**
     * @summary Keys on the canvas and in the catalogue: arrows go between tiles, Delete removes a tile, Enter adds a
     * catalogue item (Alt+Arrow: onMoveKey()).
     * @param {Object} event
     * @protected
     */
    onKeyDown(event) {
        const me   = this,
              path = event.path || [],
              // the focused element itself, not a button in it
              node = path[0],
              {key: pressed, altKey} = event,
              data = node?.data || {},
              cls  = node?.cls || [];

        if (cls.includes('go-layout-item')) {
            if (pressed === 'Enter') {
                me.catalogue.has(data.recordId) ? me.addField(data.recordId) : me.restore(data.recordId)
            }
            return
        }

        const arrow = {ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1}[pressed];

        if (altKey) {
            // Alt+Arrow: onMoveKey()
            return
        }

        if (cls.includes('go-layout-tile')) {
            if (pressed === 'Delete') {
                me.removeTile(data.recordId, data.card)
            } else if (arrow) {
                const tiles = me.getCards().filter(c => c.field)
                          .flatMap(c => canvasFields(me.draft, me.getDefaults(), c.key).map(f => f.key)),
                      next  = tiles[tiles.indexOf(data.recordId) + arrow];

                next && focusWithoutTooltip(me, {id: me.domId('tile', next)})
            }
        }
    }

    /**
     * @summary Alt+Arrow (WS/HotKeys) on the canvas: moves the focused tile one place (past the ends into the previous
     * or next field card), or with Up / Down the focused card.
     * @param {Object} event goHotKey {combo}
     * @protected
     */
    onMoveKey({combo}) {
        const me    = this,
              node  = me.focused,
              arrow = combo.split('+').pop(),
              delta = {ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1}[arrow],
              key   = node?.data?.recordId;

        if (!key || !delta) {
            return
        }

        if (node.cls.includes('go-layout-tile')) {
            me.moveTile(key, delta)
        } else if (node.cls.includes('go-layout-card') && (arrow === 'ArrowUp' || arrow === 'ArrowDown')) {
            const draft = moveCardBy(me.draft, me.getCards().map(c => c.key), key, delta);

            draft && me.change(draft, node.id, t('{card}: position {position}').replace('{card}', me.titleOf(key))
                .replace('{position}', draft.order.indexOf(key) + 1))
        }
    }

    /**
     * @summary Remembers the field card focused last (Add puts a field there) and the focused tile or card.
     * @param {Object} event
     * @protected
     */
    onFocusIn(event) {
        const path = event.path || [],
              card = path.find(n => n.cls?.includes('go-layout-field-card'));

        card && (this.lastCard = card.data?.recordId);
        // a button in a tile moves the tile
        this.focused = path.find(n => n.cls?.includes('go-layout-tile') || n.cls?.includes('go-layout-card')) || null
    }

    /**
     * @summary A drop: a tile before or after a tile or at the end of a card, a catalogue item onto the canvas, a tile
     * onto the catalogue (removed), or a card before or after another.
     * @param {Object} event goDrop {targetId, targetRecordId, position, source: {itemId, recordId}}
     * @protected
     */
    onDrop({source, targetRecordId: target, targetId, position}) {
        const me  = this,
              key = source?.recordId;

        if (!key) {
            return
        }

        if (source.itemId.startsWith(me.domId('card', ''))) {
            const draft = moveCard(me.draft, me.getCards().map(c => c.key), key, target, position);

            draft && me.change(draft, me.domId('card', key));
            return
        }

        const fromCanvas = source.itemId.startsWith(me.domId('tile', ''));

        if (targetId === me.domId('catalogue', 'drop')) {
            fromCanvas && me.removeTile(key, cardOf(me.draft, me.getDefaults(), me.fieldCardKeys(), key));
            return
        }

        const defaults = me.getDefaults();

        if (targetId.startsWith(me.domId('end', ''))) {
            me.changeField(placeField(me.draft, defaults, key, target), key)
        } else if (target && target !== key) {
            const card = cardOf(me.draft, defaults, me.fieldCardKeys(), target);

            card && me.changeField(placeField(me.draft, defaults, key, card, position === 'after' ? {after: target} : {before: target}), key)
        }
    }

    /**
     * @summary Stores the draft for everyone and closes the window; on an error it stays open.
     * @returns {Promise<void>}
     * @protected
     */
    async onSave() {
        const me    = this,
              // closing the window during the save destroys me.panel
              panel = me.panel,
              save  = me.getReference('saveButton');

        if (save.disabled) {
            return
        }

        save.disabled = true;

        try {
            const saved = await saveLayout(panel.className, me.draft);

            me.stored = saved;
            // closed while saving: the detail went back to the old layout, show the saved one
            me.isDestroyed ? panel.isDestroyed || panel.previewLayout(saved) : me.close()
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        } finally {
            me.isDestroyed || (save.disabled = false)
        }
    }

    /**
     * @summary Opens the editor for a detail.
     * @param {GO.detail.Panel} panel
     * @returns {GO.detail.LayoutWindow}
     */
    static show(panel) {
        return Neo.create(LayoutWindow, {
            appName     : panel.appName,
            windowId    : panel.windowId,
            panel,
            wrapperStyle: {width: 'min(1100px, 100vw - 32px)', height: 'min(760px, 100vh - 32px)'}
        })
    }
}

export default Neo.setupClass(LayoutWindow);
