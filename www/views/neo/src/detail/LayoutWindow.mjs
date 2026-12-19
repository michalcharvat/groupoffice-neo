import Toolbar    from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button     from '../button/Button.mjs';
import {escapeHtml} from '../Format.mjs';
import {notifyError} from '../Notify.mjs';
import {focusWithoutTooltip} from '../tooltip.mjs';
import {t}        from '../Translate.mjs';
import {orderKeys, saveLayout} from '../ViewLayout.mjs';
import Window, {headerTools} from '../Window.mjs';

/**
 * Names of the standard items of a detail whose card has no title
 * @type {Object<String, String>}
 */
const NAMES = {customFields: 'Custom fields', moduleCards: 'Cards of other modules', links: 'Links'};

/**
 * @summary Editor of the layout of a detail for everyone (⋮ Customize layout, GO.ViewLayout): shows or hides each card
 * of the detail, moves it up or down, and shows or hides each keyed field (GO.detail.PropertyList setCells()). The
 * detail previews every change; Save stores it, Reset restores the default, Cancel (or closing) drops the draft.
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
        headerConfig: headerTools('close'),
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
     * The edited layout {order, hidden, hiddenFields}
     * @member {Object} draft={}
     */
    draft = {}

    /**
     * The stored layout, shown again when the window closes without saving
     * @member {Object} stored={}
     */
    stored = {}

    /**
     * @summary Builds the list and the Reset / Cancel / Save buttons.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.stored = me.panel.viewLayout;
        me.draft  = structuredClone(me.stored);

        me.items = [{
            ntype    : 'component',
            reference: 'list',
            cls      : ['go-layout-editor'],
            flex     : 1,
            html     : ''
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : [{
                module : Button,
                text   : t('Reset'),
                handler: () => me.preview({})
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
     * @summary Puts the detail in edit mode and renders the list.
     */
    onConstructed() {
        super.onConstructed();

        const me = this;

        me.getReference('list').addDomListeners({click: me.onListClick, delegate: '.go-layout-button', scope: me});
        me.panel.setEditingLayout(true);
        me.render()
    }

    /**
     * @summary Takes the detail out of edit mode, with the stored layout.
     * @param {...*} args
     */
    destroy(...args) {
        const panel = this.panel;

        if (panel && !panel.isDestroyed) {
            panel.viewLayout = this.stored;
            panel.setEditingLayout(false)
        }

        super.destroy(...args)
    }

    /**
     * @summary The cards of the detail in the draft's order: {key, title, children} (children: other modules' cards).
     * @returns {Object[]}
     * @protected
     */
    getCards() {
        const scroller = this.panel.getReference('scroller'),
              items    = scroller.items.filter(item => !item.layoutKey?.startsWith('#'));

        return items.map(item => ({
            key     : item.layoutKey,
            title   : item.layoutTitle || item.title || (NAMES[item.layoutKey] ? t(NAMES[item.layoutKey]) : item.layoutKey),
            children: item.layoutKey === 'moduleCards'
                ? item.cards.map(card => ({key: card.className, title: card.title || card.className}))
                : []
        }))
    }

    /**
     * @summary Keyed fields the detail has shown, and those the draft hides: [key, label].
     * @returns {Array[]}
     * @protected
     */
    getFields() {
        const fields = new Map(this.panel.layoutFields);

        (this.draft.hiddenFields || []).forEach(key => fields.has(key) || fields.set(key, key));
        return [...fields]
    }

    /**
     * @summary Renders the list of cards and fields, and takes the focus back to the button that was clicked.
     * @param {String|null} [focusId=null] id of the button to focus
     * @returns {Promise<void>}
     * @protected
     */
    async render(focusId = null) {
        const me     = this,
              e      = escapeHtml,
              list   = me.getReference('list'),
              hidden = me.draft.hidden || [],
              fields = me.getFields(),
              cards  = me.getCards(),
              button = (action, key, icon, label, extra = '') => {
                  const id = `${me.id}__${action}-${key}`.replace(/[^A-Za-z0-9_-]/g, '_');
                  return `<button type="button" id="${e(id)}" class="go-layout-button" data-action="${action}" data-key="${e(key)}"`
                      + ` title="${e(label)}" aria-label="${e(label)}"${extra}><i class="go-icon" aria-hidden="true">${icon}</i></button>`
              },
              toggle = (key, isHidden, list) => button(list === 'hiddenFields' ? 'field' : 'toggle', key,
                  isHidden ? 'visibility_off' : 'visibility', isHidden ? t('Show') : t('Hide'), ` aria-pressed="${!isHidden}"`),
              row    = (title, controls, isHidden, cls = '') =>
                  `<li class="go-layout-row${cls}${isHidden ? ' go-layout-row-hidden' : ''}"><span>${e(title)}</span>${controls}</li>`;

        const cardRows = cards.map(({key, title, children}, i) => row(title,
            toggle(key, hidden.includes(key))
            + button('up', key, 'arrow_upward', t('Move up'), i === 0 ? ' disabled' : '')
            + button('down', key, 'arrow_downward', t('Move down'), i === cards.length - 1 ? ' disabled' : ''),
            hidden.includes(key))
            + children.map(child => row(child.title, toggle(child.key, hidden.includes(child.key)), hidden.includes(child.key), ' go-layout-row-child')).join(''));

        const fieldRows = fields.map(([key, label]) => {
            const isHidden = (me.draft.hiddenFields || []).includes(key);
            return row(label, toggle(key, isHidden, 'hiddenFields'), isHidden)
        });

        list.html = `<p class="go-layout-note">${e(t('The layout applies to everyone. It hides data from view only: hidden data is still available through exports and the API.'))}</p>`
            + `<h4 class="go-detail-heading">${e(t('Cards'))}</h4><ul class="go-layout-list">${cardRows.join('')}</ul>`
            + (fieldRows.length ? `<h4 class="go-detail-heading">${e(t('Fields'))}</h4><ul class="go-layout-list">${fieldRows.join('')}</ul>` : '');

        if (focusId) {
            await list.promiseUpdate().catch(() => {});
            me.isDestroyed || focusWithoutTooltip(me, {id: focusId})
        }
    }

    /**
     * @summary A click on a toggle or a move button changes the draft.
     * @param {Object} event
     * @protected
     */
    onListClick(event) {
        const node = event.path?.find(n => n.cls?.includes('go-layout-button')),
              {action, key} = node?.data || {};

        if (!action || !key) {
            return
        }

        const me    = this,
              draft = structuredClone(me.draft),
              flip  = list => {
                  const keys = draft[list] || [];
                  draft[list] = keys.includes(key) ? keys.filter(k => k !== key) : [...keys, key]
              };

        if (action === 'toggle') {
            flip('hidden')
        } else if (action === 'field') {
            flip('hiddenFields')
        } else {
            const order = orderKeys(me.getCards().map(card => card.key), draft.order),
                  from  = order.indexOf(key),
                  to    = from + (action === 'up' ? -1 : 1);

            if (from < 0 || to < 0 || to >= order.length) {
                return
            }

            order.splice(to, 0, ...order.splice(from, 1));
            draft.order = order
        }

        me.preview(draft, node.id)
    }

    /**
     * @summary Shows a draft in the detail and the list.
     * @param {Object} draft
     * @param {String|null} [focusId=null]
     * @protected
     */
    preview(draft, focusId = null) {
        this.draft = draft;
        this.panel.previewLayout(draft);
        this.render(focusId)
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
            wrapperStyle: {width: 'min(480px, 100vw)', height: 'min(600px, 100vh)'}
        })
    }
}

export default Neo.setupClass(LayoutWindow);
