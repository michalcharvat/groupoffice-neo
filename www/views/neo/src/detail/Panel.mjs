import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar   from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {LEVEL_DELETE, LEVEL_WRITE} from '../Acl.mjs';
import Button          from '../button/Button.mjs';
import EmptyState      from '../component/EmptyState.mjs';
import {writeText}     from '../clipboard.mjs';
import activeItem      from '../util/activeItem.mjs';
import {watchPhone}    from '../util/device.mjs';
import DetailFieldsets from '../customfields/DetailFieldsets.mjs';
import {destroyEntities} from '../data/destroyEntities.mjs';
import {download}      from '../download.mjs';
import client          from '../jmap/Client.mjs';
import AddLinkButton    from '../links/AddLinkButton.mjs';
import LinkBrowseButton from '../links/LinkBrowserButton.mjs';
import LinkCards        from '../links/LinkCards.mjs';
import {resolveRoute}  from '../links/linkTypes.mjs';
import {notify, notifyError} from '../Notify.mjs';
import {goUrl}         from '../pdf/PdfViewer.mjs';
import {print}         from '../print.mjs';
import relations       from '../Relations.mjs';
import {t}             from '../Translate.mjs';
import {parseYmd}      from '../DateUtil.mjs';
import {escapeHtml, formatDate, formatNumber, formatUserDateTime, userFormat} from '../Format.mjs';
import {getLayout, mayEditLayout, orderKeys, OWN_CARD, resolveFields} from '../ViewLayout.mjs';
import {cellHtml}      from './cells.mjs';
import CommentsPanel from './CommentsPanel.mjs';
import CreateModifyPanel from './CreateModifyPanel.mjs';
import FilesPanel    from './FilesPanel.mjs';
import HistoryPanel  from './HistoryPanel.mjs';
import ModuleCards   from './ModuleCards.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import PropertyList  from './PropertyList.mjs';
import ScrollToTopButton from './ScrollToTopButton.mjs';

/**
 * The standard cards a detail can add below its own body, in the order of `cards`
 * @type {Object<String, Object>}
 */
/**
 * @summary The registered name of a class's module: GO.<package>.<module>.* (go/modules, by package and folder) or
 * GO.legacy.<module>.* (www/modules).
 * @param {String} className
 * @returns {String}
 */
export function moduleOfClass(className) {
    const [, first, second] = className.split('.');

    return second && ModuleRegistry.getByFolder(first, second)?.name || first
}

/**
 * Formats of a declared field's raw value by its `type` (ModuleRegistry `detailFields`)
 * @type {Object<String, Function>}
 */
const FIELD_FORMATS = {
    date    : v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? formatDate(parseYmd(v), userFormat.dateFormat) : formatUserDateTime(v, null, 'date'),
    datetime: v => formatUserDateTime(v),
    number  : v => formatNumber(v, Number.isInteger(v) ? 0 : 2),
    boolean : v => v ? t('Yes') : t('No')
};

/**
 * @summary The HTML of one of a declared field's values: text escaped, {html} as it is, {email} its address.
 * @param {String|Number|Object} value
 * @returns {String}
 */
const valueHtml = value => typeof value === 'object' ? ('html' in value ? String(value.html ?? '') : escapeHtml(String(value.email ?? '')))
    : escapeHtml(String(value));

/**
 * @summary Whether a declared field's value shows no cell: nothing, '', false or {html: ''}.
 * @param {*} value
 * @returns {Boolean}
 */
const isEmptyValue = value => value == null || value === '' || value === false
    || (typeof value === 'object' && 'html' in value && !value.html);

const CARDS = {
    customFields: {module: DetailFieldsets},
    comments    : {module: CommentsPanel, hidden: true},
    files       : {module: FilesPanel, hidden: true},
    links       : {module: LinkCards},
    history     : {module: HistoryPanel, hidden: true},
    createModify: {module: CreateModifyPanel}
};

/**
 * @summary Right pane of an entity (GOUI DetailPanel, ExtJS go.detail.Panel): a toolbar with Edit,
 * add / browse links and ⋮ (Print, optional Copy link and Download PDF, Delete by permissionLevel), a scrolling
 * column with the subclass's body and the standard cards it asks for, and a "Not found" state.
 *
 * The record comes from the host (`setRecord(record)`, e.g. the grid's selected row, which reloads on
 * push itself) or from `load(id)`, which gets `entityName` by id and loads it again when the server
 * reports a change of a `watch` entity.
 *
 * `relations: ['creator', 'modifier']` puts the related entities on the record before it is shown
 * (GO.Relations, ExtJS go.detail.Panel `relations`), also on one from setRecord(): renderRecord() then
 * gets a copy with them (`record.creator.name`), shown again when a related entity changes.
 *
 *     class NoteDetail extends Panel {
 *         static config = {className: 'GO.community.notes.view.NoteDetail', entityName: 'Note',
 *             cards: ['customFields', 'comments', 'files', 'links', 'history']}
 *         createBody()           {return [{ntype: 'component', reference: 'body'}]}
 *         renderRecord(record)   {this.getReference('body').html = …}
 *     }
 *
 * Subclass hooks: createBody(), createToolbarItems(), createMoreMenu(), loadMoreMenu(), createBottomItems(),
 * fetchRecord(id), getEntityName(record), getCustomFieldValues(record), renderRecord(record), canEdit(record), canDelete(record), getTitle(record), getDownloadUrl(record), getRoute(record).
 * Events: edit {record}, delete {record} (the host confirms and deletes; a detail without a host
 * calls deleteRecord() in onDelete()), deleted {record}.
 * With nothing selected it shows a GO.component.EmptyState of `emptyIcon` and `emptyText`.
 * Below the custom fields card (else below the body) come the cards other modules register for entityName
 * (ModuleRegistry `detailCards`, GO.detail.ModuleCards).
 * The layout set for everyone (GO.ViewLayout, keyed by className; ⋮ Customize layout for admins and managers of the
 * module, GO.detail.LayoutWindow) hides and orders the items of the scroller by their `reference` (`layoutTitle` or
 * `title` names them in the editor), other modules' cards by their className, and the cells of GO.detail.PropertyList
 * setCells() by their `field` key. A hidden standard card does not load. Items without a reference keep their place.
 * Field cards (GO.detail.PropertyList `fields`) and the layout's own cards (`own-<n>`) the panel fills itself after
 * renderRecord() with the fields the entity declares (ModuleRegistry `detailFields`), placed, sized and ordered by
 * the layout (GO.ViewLayout resolveFields(), layout v2 `cards`); see renderFields(). A field's `action` runs on a
 * click or Enter on an element of its value with class `go-field-action` and `data-field="<key>"`, in any card.
 * References: toolbar, editButton, addLinkButton, linkBrowseButton, filesButton (with a files card), moreButton, empty, scroller, notFound,
 * moduleCards, and customFields, comments, files, links, history for the cards in `cards`.
 * @class GO.detail.Panel
 * @extends Neo.container.Base
 */
class Panel extends Container {
    /**
     * ms a load() runs before its "Loading..." mask shows
     * @member {Number} LOAD_MASK_DELAY=300
     */
    static LOAD_MASK_DELAY = 300

    static config = {
        /**
         * @member {String} className='GO.detail.Panel'
         * @protected
         */
        className: 'GO.detail.Panel',
        baseCls  : ['go-detail-panel', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * JMAP entity shown, e.g. 'Note': cards, links and load() use it
         * @member {String|null} entityName=null
         */
        entityName: null,
        /**
         * Properties load() asks for, null: all
         * @member {String[]|null} properties=null
         */
        properties: null,
        /**
         * Standard cards below the body, in this order: 'customFields', 'comments', 'files', 'links', 'history',
         * 'createModify' (created / modified by and at). 'history' is the createModify card for users
         * without the history module. An item config in between puts the entity's own card there (classic
         * ContactDetail: the action date between comments and files); renderRecord() fills it.
         * @member {Array<String|Object>} cards=[]
         */
        cards: [],
        /**
         * Add and browse link buttons in the toolbar
         * @member {Boolean} hasLinks=true
         */
        hasLinks: true,
        /**
         * "Copy link" in the ⋮ menu: copies the URL of the record (getRoute()) to the clipboard
         * @member {Boolean} copyLink=false
         */
        copyLink: false,
        /**
         * A toolbar button that scrolls the detail back to the top, shown while it is scrolled down
         * @member {Boolean} scrollToTop=false
         */
        scrollToTop: false,
        /**
         * Entities whose changes make load() load again, null: [entityName]
         * @member {String[]|null} watch=null
         */
        watch: null,
        /**
         * Relations of entityName to put on the record before it is shown (GO.Relations), e.g. ['creator']
         * @member {Array<String|Object>|null} relations=null
         */
        relations: null,
        /**
         * Material icon shown while there is no record, null: the icon of the module in the className
         * (GO.<module>.…, ModuleRegistry), else 'description'
         * @member {String|null} emptyIcon=null
         */
        emptyIcon: null,
        /**
         * Text shown while there is no record, null: "Select an item to see its details"
         * @member {String|null} emptyText=null
         */
        emptyText: null
    }

    /**
     * Marks detail panels for down({isDetailPanel: true}): Ctrl/Cmd + P calls printDetail() of the shown
     * one (MainView.printActiveModule()). Other details may set it and implement printDetail() too.
     * @member {Boolean} isDetailPanel=true
     */
    isDetailPanel = true

    /**
     * The shown record, null: none
     * @member {Object|null} record=null
     */
    record = null

    /**
     * Id asked for by the last load(), null after setRecord()
     * @member {String|null} requestedId=null
     */
    requestedId = null

    /**
     * Id of a gone record whose leaveGoneRecord() still runs, null: none
     * @member {String|null} leavingId=null
     */
    leavingId = null

    /**
     * The record of the last setRecord() while `relations` resolve onto a copy of it, null: none
     * @member {Object|null} hostRecord=null
     */
    hostRecord = null

    /**
     * The layout shown (GO.ViewLayout getLayout(className), or the draft of the layout editor)
     * @member {Object} viewLayout={}
     */
    viewLayout = {}

    /**
     * True while the layout editor is open: hidden items show dimmed and load
     * @member {Boolean} editingLayout=false
     */
    editingLayout = false

    /**
     * Whether the window is as narrow as a phone: no ⋮ Customize layout then (watchPhone())
     * @member {Boolean|null} phoneLayout=null
     */
    phoneLayout = null

    /**
     * Keyed fields the detail has shown (GO.detail.PropertyList setCells()): key => label, for the layout editor
     * @member {Map<String, String>} layoutFields
     */
    layoutFields = new Map()

    /**
     * Keyed fields of field cards: key => the key of the card they show in, for the layout editor
     * @member {Map<String, String>} layoutFieldCards
     */
    layoutFieldCards = new Map()

    /**
     * The fields declared for the shown record's entity (ModuleRegistry loadDetailFields()), for their actions
     * @member {Map<String, Object>|null} fieldCatalogue=null
     */
    fieldCatalogue = null

    /**
     * @summary Builds the toolbar, the scroller with the body and the cards, and the bottom items.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me    = this,
            // an item config: the entity's own card between the standard ones
            cards = me.cards.map(name => typeof name === 'string' ? {...me.getCard(name), reference: name, flex: 'none'} : {flex: 'none', ...name});

        // other modules' cards (ModuleRegistry `detailCards`) below the custom fields, else below the body
        me.entityName && cards.splice(me.cards.indexOf('customFields') + 1, 0,
            {module: ModuleCards, entityName: me.entityName, reference: 'moduleCards', flex: 'none'});

        me.addCls(['go-detail-no-record', 'go-detail-nothing-selected']);
        me.viewLayout = getLayout(me.className);

        me.items = [{
            module   : Toolbar,
            cls      : ['go-border-bottom'],
            flex     : 'none',
            reference: 'toolbar',
            items    : [...me.createToolbarItems(), ...me.scrollToTop ? [
                {module: ScrollToTopButton, reference: 'scrollToTopButton'}
            ] : [], {
                module   : Button,
                icon     : 'edit',
                reference: 'editButton',
                tooltip  : t('Edit'),
                disabled : true,
                handler  : () => me.onEdit()
            }, ...me.hasLinks ? [
                {module: AddLinkButton, reference: 'addLinkButton', getMenuItems: () => me.getAddMenuItems()},
                {module: LinkBrowseButton, reference: 'linkBrowseButton'}
            ] : [], ...me.cards.includes('files') ? [{
                // ExtJS DetailFileBrowserButton: the entity's folder in Files (created when missing)
                module   : Button,
                icon     : 'folder',
                reference: 'filesButton',
                tooltip  : t('Files'),
                disabled : true,
                handler  : () => me.getReference('files').openFolder()
            }] : [], {
                module   : Button,
                icon     : 'more_vert',
                reference: 'moreButton',
                // toolbar buttons that don't fit go to this menu (src/toolbar/overflow.mjs)
                isOverflowMenu: true,
                tooltip  : t('More'),
                disabled : true
            }]
        }, {
            ntype    : 'component',
            cls      : ['go-empty'],
            flex     : 'none',
            reference: 'notFound',
            hidden   : true,
            text     : t('Not found')
        }, {
            module    : EmptyState,
            cls       : ['go-detail-empty'],
            flex      : 1,
            reference : 'empty',
            icon      : me.emptyIcon,
            moduleName: moduleOfClass(me.className),
            text      : me.emptyText
        }, {
            // GOUI DetailPanel: the entity's own cards, then the standard ones
            ntype    : 'container',
            cls      : ['go-detail-scroller'],
            flex     : 1,
            layout   : {ntype: 'vbox', align: 'stretch'},
            reference: 'scroller',
            items    : me.arrangeItems([
                ...me.createBody().map(item => ({flex: 'none', ...item})),
                ...cards
            ])
        }, ...me.createBottomItems()];

        const watched  = me.watch || (me.entityName ? [me.entityName] : []),
              related  = relations.stores(me.entityName, me.relations),
              followed = [...new Set([...watched, ...related])];

        if (followed.length) {
            client.watch(followed);

            me.removeStateListener = client.on('stateChange', ({changed}) => {
                if (me.requestedId) {
                    changed?.some(e => followed.includes(e)) && me.reload()
                } else if (me.hostRecord && changed?.some(e => related.includes(e))) {
                    // the host reloads its record itself, the related entities are ours
                    me.setRecord(me.hostRecord)
                }
            })
        }
    }

    /**
     * @summary Sets the ⋮ menu.
     */
    onConstructed() {
        super.onConstructed();

        let me   = this,
            more = me.getReference('moreButton');

        more.menu = me.createMoreMenu();

        // ⋮ Customize layout is not offered on a phone; createLayoutMenuItems() is synchronous and reads the flag
        me.stopWatchPhone = watchPhone(me, phone => {
            me.phoneLayout = phone;
            if (me.loadMoreMenu === Panel.prototype.loadMoreMenu) {
                more.menu = me.createMoreMenu();
                me.syncMoreMenu(me.record)
            }
        });

        // as classic: only with the files module
        if (me.cards.includes('files')) {
            const files = me.getReference('files');

            me.getReference('filesButton').hidden = !files.filesModule;
            // one rule for both buttons: FilesPanel.mayBrowse(), also when the host calls updateAccess()
            files.on('accessChange', ({mayBrowse}) => me.getReference('filesButton').disabled = !mayBrowse)
        }

        me.scrollToTop && me.getReference('scrollToTopButton').setScroller(me.getReference('scroller'));
        me.syncOwnCards();
        me.applyViewLayout();

        // one listener for the actions of declared fields, whatever card they are in
        me.getReference('scroller').addDomListeners([
            {click: data => me.onFieldAction(data), delegate: '.go-field-action'},
            // the action elements are role=button: Enter and Space activate them
            {keydown: data => (data.key === 'Enter' || data.key === ' ') && me.onFieldAction(data), delegate: '.go-field-action'}
        ]);

        if (me.loadMoreMenu !== Panel.prototype.loadMoreMenu) {
            more.beforeShowMenu = () => me.rebuildMoreMenu()
        }
    }

    /**
     * @summary Stops following server changes.
     * @param {...*} args
     */
    destroy(...args) {
        this.removeStateListener?.();
        this.stopWatchPhone?.();
        clearTimeout(this.loadMaskTimer);
        super.destroy(...args)
    }

    /**
     * @summary Item configs of the scroller in the order of the layout, each with its `layoutKey`: the reference, or
     * '#<index>' for an item without one (it keeps its place after the item before it).
     * @param {Object[]} items
     * @returns {Object[]}
     * @protected
     */
    arrangeItems(items) {
        const keyed = items.map((item, i) => ({layoutKey: item.reference || '#' + i, ...item}));

        // the default order: a layout without an order (Reset) goes back to it
        this.defaultLayoutKeys = keyed.map(item => item.layoutKey);

        return orderKeys(keyed.map(item => item.layoutKey), this.viewLayout.order).map(key => keyed.find(item => item.layoutKey === key))
    }

    /**
     * @summary Orders and hides the items of the scroller and the module cards by `viewLayout`.
     * @protected
     */
    applyViewLayout() {
        const me       = this,
              scroller = me.getReference('scroller'),
              hidden   = me.viewLayout.hidden || [];

        orderKeys(me.defaultLayoutKeys, me.viewLayout.order).forEach((key, i) => {
            const item = scroller.items.find(it => it.layoutKey === key);

            if (item && scroller.items.indexOf(item) !== i) {
                scroller.remove(item, false);
                scroller.insert(i, item)
            }
        });

        scroller.items.forEach(item => item.toggleCls?.('go-layout-hidden', hidden.includes(item.layoutKey)));
        me.getReference('moduleCards')?.setLayout(hidden, me.editingLayout)
    }

    /**
     * @summary Whether the layout hides an item (a reference, a module card's className or a field key) from view:
     * hidden and not being edited.
     * @param {String} key
     * @param {String} [list='hidden'] 'hiddenFields' for a field
     * @returns {Boolean}
     */
    isLayoutHidden(key, list = 'hidden') {
        return !this.editingLayout && !!this.viewLayout[list]?.includes(key)
    }

    /**
     * @summary Shows a layout (the editor's draft, or the stored one again) and the record in it.
     * @param {Object} layout {order, hidden, hiddenFields}
     */
    previewLayout(layout) {
        const me = this;

        me.viewLayout = layout || {};
        me.syncOwnCards();
        me.applyViewLayout();
        me.record && me.showRecord(me.record)
    }

    /**
     * @summary Starts or ends editing the layout: hidden items show dimmed (CSS `go-layout-editing`) and load.
     * @param {Boolean} editing
     */
    setEditingLayout(editing) {
        this.editingLayout = editing;
        this.toggleCls('go-layout-editing', editing);
        this.previewLayout(this.viewLayout)
    }

    /**
     * @summary Opens the layout editor (⋮ Customize layout).
     * @returns {Promise<void>}
     */
    async editLayout() {
        const {default: LayoutWindow} = await import('./LayoutWindow.mjs');

        this.isDestroyed || LayoutWindow.show(this)
    }

    /**
     * @summary The ⋮ Customize layout item, for users who may change the layout (GO.ViewLayout mayEditLayout()), not on
     * a phone (`phoneLayout`, followed by watchPhone()).
     * @returns {Object[]}
     * @protected
     */
    createLayoutMenuItems() {
        return !this.phoneLayout && mayEditLayout(this.className)
            ? [{id: 'customizeLayout', text: t('Customize layout'), icon: 'dashboard_customize', handler: () => this.editLayout()}]
            : []
    }

    /**
     * @summary Remembers a keyed field the detail shows, for the layout editor.
     * @param {String} key
     * @param {String|Object} label text, or {html} (the key names it then)
     * @param {String|null} [cardKey] the field card it shows in (declared fields)
     */
    registerLayoutField(key, label, cardKey = null) {
        this.layoutFields.set(key, typeof label === 'string' && label ? label : key);
        cardKey && this.layoutFieldCards.set(key, cardKey)
    }

    /**
     * @summary Creates a field card for every own card of the layout (`cards` key `own-<n>`) and destroys those the
     * layout no longer has; a card key of the detail itself is never taken over. Runs before the cards are ordered.
     * @protected
     */
    syncOwnCards() {
        const me       = this,
              scroller = me.getReference('scroller'),
              cards    = me.viewLayout.cards || {},
              keys     = Object.keys(cards).filter(key => OWN_CARD.test(key));

        scroller.items.filter(item => item.ownCard && !keys.includes(item.layoutKey)).forEach(item => scroller.remove(item, true));

        const own = keys.filter(key => {
            let card = scroller.items.find(item => item.layoutKey === key);

            if (card && !card.ownCard) {
                console.warn('own-<n> is reserved for own cards of the layout', me.className, key);
                return false
            }

            card ||= scroller.add({module: PropertyList, layoutKey: key, ownCard: true, flex: 'none', fields: [], columns: 2, look: 'cells'});
            // plain text: the card header shows it as text
            card.title = String(cards[key]?.title || '');
            return true
        });

        me.defaultLayoutKeys = [...(me.defaultLayoutKeys || []).filter(key => !me.ownCardKeys?.includes(key)), ...own];
        me.ownCardKeys = own
    }

    /**
     * @summary Fills the field cards (GO.detail.PropertyList `fields`, own cards) with the fields the record's entity
     * declares (ModuleRegistry `detailFields`), as the layout places them; showRecord() calls it after renderRecord().
     * Another record empties them at once (values and actions); a value may be a promise (a lookup): each card shows
     * when all its values resolved, values of a record or layout no longer shown are dropped. A card without values
     * hides.
     * @param {Object|null} record
     * @returns {Promise<void>}
     * @protected
     */
    async renderFields(record) {
        const me         = this,
              cards      = (me.getReference('scroller')?.items || []).filter(item => item.isFieldCard),
              generation = me.fieldsGeneration = (me.fieldsGeneration || 0) + 1,
              entity     = record ? me.getEntityName(record) : null,
              recordKey  = entity && record.id != null ? entity + ':' + record.id : null;

        if (recordKey !== me.fieldsRecordKey) {
            cards.forEach(card => {
                card.fieldsRecord = null;
                card.setHtml('')
            });
            me.fieldsRecordKey = recordKey
        }

        if (!cards.length || !recordKey) {
            return
        }

        const catalogue = await ModuleRegistry.loadDetailFields(entity),
              defaults  = Object.fromEntries(cards.map(card => [card.layoutKey, {columns: card.columns, fields: card.fields}]));

        if (me.isDestroyed || generation !== me.fieldsGeneration) {
            return
        }

        me.fieldCatalogue = catalogue;

        await Promise.all(cards.map(async card => {
            const lines   = card.look === 'lines',
                  content = await (lines ? me.fieldCardLines : me.fieldCardHtml).call(me, card.layoutKey, record, catalogue, defaults);

            if (!me.isDestroyed && generation === me.fieldsGeneration) {
                // the actions of the card act on the record its values came from (a reload may reorder a list)
                card.fieldsRecord = record;
                lines ? card.setLines(content) : card.setHtml(content)
            }
        }))
    }

    /**
     * @summary The resolved fields of a field card that have a value, in the layout's order, each registered for the
     * layout editor.
     * @param {String} cardKey
     * @param {Object} record
     * @param {Map<String, Object>} catalogue the declared fields
     * @param {Object} defaults {cardKey: {columns, fields}} of the detail's field cards
     * @returns {Promise<Object[]>} {key, field, label, span, rowStart, hidden, value}
     * @protected
     */
    async fieldCardValues(cardKey, record, catalogue, defaults) {
        const me     = this,
              fields = resolveFields(cardKey, me.viewLayout, {defaults, known: key => catalogue.has(key), editing: me.editingLayout});

        const values = await Promise.all(fields.map(async entry => {
            const field = catalogue.get(entry.key),
                  label = typeof field.label === 'function' ? field.label() : field.label || entry.key;

            me.registerLayoutField(entry.key, label, cardKey);

            try {
                const value = await me.fieldValue(field, record);
                return value === null ? null : {...entry, field, label, value}
            } catch (e) {
                console.error('detailFields', entry.key, e);
                return null
            }
        }));

        return values.filter(Boolean)
    }

    /**
     * @summary The cells of a field card: the resolved fields with a value, as grid cells (`s<span> pad`, `go-row-start`,
     * the field's `cls`; its `cellLabel` in place of `label`, none when false) or, for a field with `cell: false`, its value's HTML as it is
     * (an icon list, a name header).
     * @param {String} cardKey
     * @param {Object} record
     * @param {Map<String, Object>} catalogue the declared fields
     * @param {Object} defaults {cardKey: {columns, fields}} of the detail's field cards
     * @returns {Promise<String>} HTML
     * @protected
     */
    async fieldCardHtml(cardKey, record, catalogue, defaults) {
        return (await this.fieldCardValues(cardKey, record, catalogue, defaults)).map(({key, field, label, value, span, rowStart, hidden}) => {
            try {
                if (field.cell === false) {
                    const html = typeof value === 'object' ? String(value.html ?? '') : escapeHtml(value);
                    return hidden ? `<div class="go-layout-hidden">${html}</div>` : html
                }

                const cls = `s${span} pad${rowStart ? ' go-row-start' : ''}${field.cls ? ' ' + field.cls : ''}${hidden ? ' go-layout-hidden' : ''}`;

                // cellLabel: the cell's own label (false: none, {html: '&nbsp;'}: a blank one); `label` still names the field
                const cellLabel = typeof field.cellLabel === 'function' ? field.cellLabel() : field.cellLabel;

                // several values (a field of the lines look moved here): a line each, an {email} as its text
                return cellHtml(cls, cellLabel === false ? null : cellLabel ?? label, Array.isArray(value) ? {html: value.map(valueHtml).join('<br>')} : value)
            } catch (e) {
                // a bad value leaves out its own cell, not the card
                console.error('detailFields', key, e);
                return ''
            }
        }).join('')
    }

    /**
     * @summary The lines of a field card in the lines look (GO.detail.PropertyList `look: 'lines'`), for setLines().
     * A removed field is left out also while the layout is edited (a line has no dimmed look; the editor shows it).
     * @param {String} cardKey
     * @param {Object} record
     * @param {Map<String, Object>} catalogue the declared fields
     * @param {Object} defaults {cardKey: {columns, fields}} of the detail's field cards
     * @returns {Promise<Array[]>} [label, ...values]: a value each, several for an array value
     * @protected
     */
    async fieldCardLines(cardKey, record, catalogue, defaults) {
        return (await this.fieldCardValues(cardKey, record, catalogue, defaults)).filter(v => !v.hidden).map(v => [v.label, ...[].concat(v.value)])
    }

    /**
     * @summary The value of a declared field for a record, formatted by its `type`: text, {html} (trusted) or an array
     * of them (several values: in the lines look one label with each value, GO.component.DescriptionList); null when
     * it shows nothing (show() false, an empty value; '' for an empty value of a `keepEmpty` field). The layout editor
     * shows it on the field's tile.
     * @param {Object} field a declared field (ModuleRegistry `detailFields`)
     * @param {Object} record
     * @returns {Promise<String|Object|Array|null>}
     */
    async fieldValue(field, record) {
        if (field.show && !field.show(record, this)) {
            return null
        }

        const format = FIELD_FORMATS[field.type],
              value  = await field.value?.(record, this),
              // several values (one line, a value each in the lines look); empty ones are left out
              values = Array.isArray(value) ? value.filter(v => field.type === 'boolean' ? v != null : !isEmptyValue(v)) : null;

        if (values ? !values.length : field.type === 'boolean' ? value == null : isEmptyValue(value)) {
            // keepEmpty: the classic template showed the cell with an empty value
            return field.keepEmpty ? '' : null
        }

        const formatted = v => format && !(typeof v === 'object' && 'html' in v) ? format(v) : v;

        return values ? values.map(formatted) : formatted(value)
    }

    /**
     * @summary Disables the ⋮ items the record doesn't allow: Delete, Copy link.
     * @param {Object|null} record
     * @protected
     */
    syncMoreMenu(record) {
        const me   = this,
              more = me.getReference('moreButton');

        more.setMenuItemDisabled('delete', !record || !me.canDelete(record));
        me.copyLink && more.setMenuItemDisabled('copyLink', !record || !me.getRoute(record))
    }

    /**
     * @summary A click, Enter or Space on an action element of a declared field's value (`go-field-action`,
     * `data-field`) runs the field's action(record, node, panel, event).
     * @param {Object} data the DOM event
     * @protected
     */
    onFieldAction(data) {
        const me     = this,
              node   = data.path?.find(n => n.cls?.includes('go-field-action')),
              field  = node && me.fieldCatalogue?.get(node.data?.field),
              card   = me.getReference('scroller').items.find(item => item.isFieldCard && data.path?.some(n => n.id === item.id)),
              record = card?.fieldsRecord;

        field?.action && record && field.action(record, node, me, data)
    }

    /**
     * @summary Config of a standard card; without the history module 'history' is the createModify card.
     * @param {String} name one of `cards`
     * @returns {Object}
     * @protected
     */
    getCard(name) {
        return name === 'history' && !client.hasCapability('go:community:history') ? CARDS.createModify : CARDS[name]
    }

    /**
     * @summary Items the body and the cards add to the "Add link" menu (ExtJS `addMenuItems` of the
     * detail's components), below the new item types: an `addMenuItems` array, or a function of the
     * record returning one, on a direct item of the scroller. Override to add your own.
     * @returns {Object[]} menu items
     */
    getAddMenuItems() {
        let me = this;

        return me.record ? me.getReference('scroller').items.flatMap(item => {
            const items = typeof item.addMenuItems === 'function' ? item.addMenuItems(me.record) : item.addMenuItems;
            return item.hidden || !Array.isArray(items) ? [] : items
        }) : []
    }

    /**
     * @summary Items of the scroller above the standard cards (the entity's own card).
     * @returns {Object[]}
     */
    createBody() {
        return []
    }

    /**
     * @summary Toolbar items left of Edit; '->' pushes the buttons to the right.
     * @returns {Array}
     */
    createToolbarItems() {
        return ['->']
    }

    /**
     * @summary Items of the ⋮ menu: Print, Copy link (with copyLink), Download PDF (when getDownloadUrl() gives one)
     * and Delete (id 'delete', disabled without delete permission). Subclasses add theirs to the result.
     * @returns {Object[]}
     */
    createMoreMenu() {
        let me = this;

        return [
            {id: 'print', text: t('Print'), icon: 'print', handler: () => me.onPrint()},
            ...me.copyLink ? [{id: 'copyLink', text: t('Copy link'), icon: 'link', handler: () => me.onCopyLink()}] : [],
            ...me.getDownloadUrl === Panel.prototype.getDownloadUrl ? [] : [
                {id: 'download', text: t('Download PDF'), icon: 'cloud_download', handler: () => me.onDownload()}
            ],
            ...me.createLayoutMenuItems(),
            {separator: true},
            {id: 'delete', text: t('Delete'), icon: 'delete', handler: () => me.onDelete()}
        ]
    }

    /**
     * @summary Items of the ⋮ menu for the record, asked for each time the menu opens; overriding it makes
     * the menu rebuild on open (a "Loading..." item shows meanwhile). Default: the items as they are.
     * @param {Object} record
     * @param {Object[]} items createMoreMenu()
     * @returns {Promise<Object[]>|Object[]}
     */
    loadMoreMenu(record, items) {
        return items
    }

    /**
     * @summary Shows "Loading...", then the items of loadMoreMenu(); the answer is dropped when the record
     * changed, the menu was closed or opened again meanwhile.
     * @returns {Promise<Boolean>} false: keep the menu closed
     * @protected
     */
    async rebuildMoreMenu() {
        let me         = this,
            more       = me.getReference('moreButton'),
            record     = me.record,
            generation = me.moreMenuGeneration = (me.moreMenuGeneration || 0) + 1,
            stale      = () => me.isDestroyed || generation !== me.moreMenuGeneration || me.record !== record,
            loading, items;

        if (!record) {
            return false
        }

        more.menu = [{id: 'loading', text: t('Loading...'), icon: 'hourglass_empty', disabled: true}];
        await (loading = more.menuListReady);

        if (stale()) {
            return false
        }

        more.menuList.hidden = false;

        try {
            items = await me.loadMoreMenu(record, me.createMoreMenu());

            // a menu of the host's own items (ContactDetail menuItems) gets Customize layout too
            const layoutItems = items && !items.some(item => item.id === 'customizeLayout') ? me.createLayoutMenuItems() : [];
            layoutItems.length && (items = [...items, {separator: true}, ...layoutItems])
        } catch (e) {
            !stale() && notifyError(me, e);
            items = null
        }

        // closed by a click or outside: the loading list is still the button's, now hidden
        if (stale() || !items || more.menuListReady !== loading || more.menuList.hidden) {
            // the loading list must not stay open
            !me.isDestroyed && more.menuListReady === loading && (more.menuList.hidden = true);
            return false
        }

        more.menu = items;
        more.setMenuItemDisabled('delete', !me.canDelete(record));
        me.copyLink && more.setMenuItemDisabled('copyLink', !me.getRoute(record));
        await more.menuListReady;
        return !stale()
    }

    /**
     * @summary Items below the scroller (e.g. a bottom toolbar).
     * @returns {Object[]}
     */
    createBottomItems() {
        return []
    }

    /**
     * @summary Loads and shows a record by id, null: none. A later call (or setRecord()) wins.
     * @param {String|Number|null} id
     * @returns {Promise<Object|null>} the record, null when none, gone or failed
     */
    async load(id) {
        let me         = this,
            generation = me.loadGeneration = (me.loadGeneration || 0) + 1;

        me.requestedId = id != null && id !== '' ? String(id) : null;
        me.hostRecord  = null;

        // the shown record loaded again (a push reload, a grid reload without its row): nothing found means it is gone
        // (also while an earlier load of it is still leaving it: the record is null meanwhile)
        const shown = me.requestedId && (String(me.record?.id) === me.requestedId || me.leavingId === me.requestedId);

        // another record: the shown one must not stay actionable while the new one loads
        if (!me.requestedId || String(me.record?.id) !== me.requestedId) {
            me.showRecord(null)
        }

        if (!me.requestedId) {
            me.hideLoadMask();
            return null
        }

        // as GOUI DetailPanel and the classic DisplayPanel: "Loading..." over the detail, from LOAD_MASK_DELAY ms on
        // (a fast load or a push reload does not flash it), not over another mask ("Deleting...")
        clearTimeout(me.loadMaskTimer);
        me.loadMaskTimer = setTimeout(() => {
            if (!me.isDestroyed && generation === me.loadGeneration && !me.isLoading) {
                me.loadMasked = true;
                me.isLoading  = t('Loading...')
            }
        }, Panel.LOAD_MASK_DELAY);

        try {
            const record = await me.fetchRecord(me.requestedId);

            record && me.relations?.length && await relations.get(me.entityName, [record], me.relations);

            if (me.isDestroyed || generation !== me.loadGeneration) {
                return null
            }

            me.showRecord(record || null, !record);
            !record && shown && await me.leaveGoneRecord(generation);
            return record || null
        } catch (e) {
            !me.isDestroyed && generation === me.loadGeneration && notifyError(me, e);
            return null
        } finally {
            generation === me.loadGeneration && me.hideLoadMask()
        }
    }

    /**
     * @summary Ends the "Loading..." mask of load() (only its own, not another one such as "Deleting...").
     * @protected
     */
    hideLoadMask() {
        const me = this;

        clearTimeout(me.loadMaskTimer);
        me.loadMaskTimer = null;

        // still its own: another operation may have masked meanwhile ("Deleting...")
        if (me.loadMasked) {
            me.loadMasked = false;
            me.isDestroyed || me.isLoading !== t('Loading...') || (me.isLoading = false)
        }
    }

    /**
     * @summary The shown record is gone (destroyed elsewhere, GOUI DetailPanel `destroyed`): the ModulePanel around
     * leaves it as after its own delete (leaveDeletedRecords(): the detail empties, the hash goes back to the module
     * root); when there is none or it declines (the hash is no longer the record's), the detail empties.
     * A deep link to a record that never showed keeps "Not found".
     * @param {Number} generation the load that found it gone
     * @returns {Promise<void>}
     * @protected
     */
    async leaveGoneRecord(generation) {
        const me   = this,
              id   = me.leavingId = me.requestedId,
              host = me.up({isModulePanel: true});

        try {
            const left = host && await host.leaveDeletedRecords(me.entityName, [id]);

            !left && !me.isDestroyed && generation === me.loadGeneration && await me.load(null)
        } finally {
            me.leavingId === id && (me.leavingId = null)
        }
    }

    /**
     * @summary The record of an id for load(): `entityName`/get with `properties`. Override for a record
     * from elsewhere (a legacy controller, e.g. GO.legacy.zpushadmin.view.DeviceDetail).
     * @param {String} id
     * @returns {Promise<Object|null>} null: not found
     */
    async fetchRecord(id) {
        let properties = this.properties;

        // the properties the declared fields need (ModuleRegistry `detailFields` `properties`)
        if (properties) {
            const fields = await ModuleRegistry.loadDetailFields(this.entityName);
            properties = [...new Set([...properties, ...[...fields.values()].flatMap(field => field.properties || [])])]
        }

        const [record] = await client.get(this.entityName, [id], properties || undefined);
        return record || null
    }

    /**
     * @summary Loads the record of the last load() again; a record from setRecord() stays as it is.
     * @returns {Promise<Object|null>}
     */
    reload() {
        return this.requestedId ? this.load(this.requestedId) : Promise.resolve(this.record)
    }

    /**
     * @summary Shows a record the host has (also again after it reloaded), null: none.
     * Cancels a pending load(); push reloads are then the host's.
     * @param {Object|null} record
     */
    setRecord(record) {
        let me         = this,
            generation = me.loadGeneration = (me.loadGeneration || 0) + 1;

        me.requestedId = null;
        me.hostRecord  = record && me.relations?.length ? record : null;
        // a load() it supersedes no longer ends its mask
        me.hideLoadMask();

        if (!me.hostRecord) {
            me.showRecord(record);
            return
        }

        // another record: the shown one must not stay actionable while the relations load
        (!me.record || String(me.record.id) !== String(record.id)) && me.showRecord(null);

        // deep: relations write below paths such as customFields
        const copy = record.isRecord ? record.toJSON() : structuredClone(record);

        relations.get(me.entityName, [copy], me.relations).then(
            () => !me.isDestroyed && generation === me.loadGeneration && me.showRecord(copy),
            e  => !me.isDestroyed && generation === me.loadGeneration && notifyError(me, e)
        )
    }

    /**
     * @summary Points the toolbar and the cards to the record and renders it.
     * @param {Object|null} record
     * @param {Boolean} [notFound=false] show "Not found" instead of nothing
     * @protected
     */
    showRecord(record, notFound = false) {
        let me     = this,
            entity = record ? me.getEntityName(record) : null,
            id     = entity && record.id != null ? String(record.id) : null,
            more   = me.getReference('moreButton');

        // a rebuilt menu holds the items of its record: another record (also of another entity with the same id, files'
        // File and Folder) closes it and drops a pending answer
        const key = r => r ? (me.getEntityName(r) ?? '') + ':' + r.id : '';

        if (me.loadMoreMenu !== Panel.prototype.loadMoreMenu && key(me.record) !== key(record)) {
            me.moreMenuGeneration = (me.moreMenuGeneration || 0) + 1;
            more.menuList && (more.menuList.hidden = true)
        }

        // classic go.detail.Panel: the item the user has open, for AI assistants (buffered). Not on a reload of the same
        // one within activeItem.resendAfter: a push reload of a panel in the background would take the place of the item
        // open in another panel. After the detail emptied, showing it again reports it again.
        record || (me.activeItemKey = null);

        if (record && id && (key(record) !== me.activeItemKey || Date.now() - me.activeItemTime >= activeItem.resendAfter)) {
            const itemKey = me.activeItemKey = key(record);

            me.activeItemTime = Date.now();
            activeItem.set(entity, id, record.name || record.title || record.subject || '')
                // failed: the next showing of this item tries again
                .then(ok => ok || me.activeItemKey !== itemKey || (me.activeItemKey = null))
        }

        me.record = record;

        me.getReference('notFound').hidden = !notFound;
        // CSS shows the empty state and hides the scroller (hidden would remove the DOM of its cards);
        // a record that is loading or gone shows no empty state
        me.toggleCls('go-detail-no-record', !record);
        me.toggleCls('go-detail-nothing-selected', !record && !notFound && !me.requestedId && !me.hostRecord);
        me.getReference('editButton').disabled = !record || !me.canEdit(record);
        more.disabled = !record;
        me.syncMoreMenu(record);

        if (me.hasLinks) {
            me.getReference('addLinkButton').setEntity(entity, id, record);

            const target = me.getReference('linkBrowseButton').target;

            if (target?.entityId !== id || (target?.entity ?? null) !== entity) {
                me.getReference('linkBrowseButton').setEntity(entity, id)
            }
        }

        me.cards.forEach(name => {
            if (typeof name !== 'string') {
                return
            }

            const card = me.getReference(name);

            // a card the layout hides does not load and lets go of its record (its own push reloads would follow it);
            // files does load: the toolbar's folder button follows its access
            if (name !== 'files' && me.isLayoutHidden(name)) {
                card.current && card.setEntity(null, null, null);
                return
            }

            if (name === 'customFields' || card instanceof CreateModifyPanel) {
                // also for the same record: this follows a reload (e.g. after editing)
                name === 'customFields' && (card.editable = !!record && me.canEdit(record));
                card.setEntity(entity, id, name === 'customFields' ? record && me.getCustomFieldValues(record) : record);
                return
            }

            if (name !== 'links') {
                card.hidden = !entity
            }

            // the same record keeps its content while it reloads
            if ((card.current?.entity ?? null) !== entity || String(card.current?.entityId ?? '') !== String(id ?? '')) {
                card.setEntity(entity, id, record)
            } else if (record && card.current) {
                card.current.record = record;
                // access read from the record (canUpload / canBrowse, permissionLevel) may have changed
                card.updateAccess?.();
                // the files card reads a folder the record got since it loaded (checkModelFolder before an upload)
                card.folderChanged?.(record) && card.reload()
            }
        });

        // a hidden group clears its cards like the standard cards above: they don't keep loading the old record
        me.getReference('moduleCards')?.setEntity(...me.isLayoutHidden('moduleCards') ? [null, null, null] : [entity, id, record]);

        me.renderRecord(record);
        // onPrint() waits for it (lookup values)
        me.fieldsReady = me.renderFields(record);
        // a popped-out layout editor shows the values of the record shown now
        me.fire('showRecord', {record})
    }

    /**
     * @summary Entity of the record for the links and the cards: `entityName`; null: the record has none (no links,
     * the cards stay hidden). Override for a detail of several entities (GO.legacy.files.view.FileDetail: File or Folder).
     * @param {Object} record
     * @returns {String|null}
     */
    getEntityName(record) {
        return this.entityName
    }

    /**
     * @summary The record's properties with `customFields` for the custom fields card, null: it gets them itself
     * (JMAP get). Override for an entity without a JMAP get (a legacy display response).
     * @param {Object} record
     * @returns {Object|null}
     */
    getCustomFieldValues(record) {
        return null
    }

    /**
     * @summary Shows the record in the body, null: empties it.
     * @param {Object|null} record
     */
    renderRecord(record) {}

    /**
     * @summary The Edit button is enabled.
     * @param {Object} record
     * @returns {Boolean}
     */
    canEdit(record) {
        return (record.permissionLevel || 0) >= LEVEL_WRITE
    }

    /**
     * @summary ⋮ Delete is enabled.
     * @param {Object} record
     * @returns {Boolean}
     */
    canDelete(record) {
        return (record.permissionLevel || 0) >= LEVEL_DELETE
    }

    /**
     * @summary Title of a print and the delete question.
     * @param {Object} record
     * @returns {String}
     */
    getTitle(record) {
        return record.name || record.title || ''
    }

    /**
     * @summary URL of the record's PDF; overriding it adds ⋮ Download PDF.
     * @param {Object} record
     * @returns {String|null}
     */
    getDownloadUrl(record) {
        return null
    }

    /**
     * @summary Fires edit {record}.
     */
    onEdit() {
        this.record && this.fire('edit', {record: this.record})
    }

    /**
     * @summary Fires delete {record}; the host confirms and deletes.
     */
    onDelete() {
        this.record && this.fire('delete', {record: this.record})
    }

    /**
     * @summary Asks "Confirm delete", destroys the record, empties the detail and fires deleted {record}.
     * For a detail without a host that deletes (override onDelete() to call it).
     * @returns {Promise<Boolean>} true when it was deleted
     */
    async deleteRecord() {
        let me     = this,
            record = me.record,
            result = record && await destroyEntities(me, me.entityName, [{id: record.id, name: me.getTitle(record)}]);

        // refused or left out: destroyEntities() showed why, the detail keeps the record
        if (!result || !result.destroyed.includes(String(record.id)) || me.isDestroyed) {
            return false
        }

        // the detail may show another record by now
        String(me.record?.id) === String(record.id) && me.setRecord(null);
        me.fire('deleted', {record});
        return true
    }

    /**
     * @summary Hash of the record, e.g. "notes/note/5": the route of the module that shows entityName
     * (ModuleRegistry `routes`), null when no client shows it.
     * @param {Object} record
     * @returns {String|null}
     */
    getRoute(record) {
        return resolveRoute(this.entityName, record.id)
    }

    /**
     * @summary Copies the URL of the record to the clipboard and says so. The URL asks for neo
     * (`?webclient=neo`, this page only): the hash is a neo route, the classic client's differ.
     * @returns {Promise<void>}
     */
    async onCopyLink() {
        let me    = this,
            route = me.record && me.getRoute(me.record);

        if (!route) {
            return
        }

        try {
            // shortcut: written after a worker round trip, which older Safari refuses (not the native click);
            // the user then gets the "could not be copied" toast. Upgrade: write in a main thread click listener.
            await writeText(me.windowId, goUrl('?webclient=neo#' + route))
                ? notify(me, t('Link copied to clipboard'))
                : notify(me, t('Sorry, the text could not be copied to the clipboard'))
        } catch (e) {
            notifyError(me, e)
        }
    }

    /**
     * @summary Prints the shown record (Ctrl/Cmd + P).
     * @returns {Boolean} false when no record is shown
     */
    printDetail() {
        return !!this.record && (this.onPrint(), true)
    }

    /**
     * @summary Prints the body with its cards once the field cards of the shown record are filled (renderFields(),
     * lookup values); not when another record is shown meanwhile.
     * @returns {Promise<void>}
     */
    async onPrint() {
        const me     = this,
              record = me.record;

        if (record) {
            const scroller = me.getReference('scroller');

            // a failed lookup still prints the rest
            await me.fieldsReady?.catch(() => null);

            // the print copies the DOM: the cards' content must have reached it (a card shown updates the scroller);
            // an unmounted one would wait for its mount
            await Promise.all([scroller, ...scroller.items.filter(item => item.isFieldCard)
                .flatMap(card => [card.getReference('lines'), card.getReference('html')])]
                .filter(item => item?.mounted).map(item => item.promiseUpdate().catch(() => null)));

            !me.isDestroyed && me.record === record && await print(scroller, {title: me.getTitle(record)})
        }
    }

    /**
     * @summary Downloads the record's PDF.
     */
    onDownload() {
        const url = this.record && this.getDownloadUrl(this.record);

        url && download(this.windowId, url)
    }
}

export default Neo.setupClass(Panel);
