import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import TextField from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Button    from '../button/Button.mjs';
import client    from '../jmap/Client.mjs';
import EntityGrid from '../links/EntityGrid.mjs';
import {detailViewLoader} from '../links/LinkDetailWindow.mjs';
import {openEntity} from '../links/links.mjs';
import {escapeHtml, smartDateTime} from '../Format.mjs';
import {t} from '../Translate.mjs';
import {searchesWhileTyping} from '../form/searchWhileTyping.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';

/**
 * @summary Header search over the core Search entity
 *
 * Named after ExtJS go.search.SearchField; unlike it, the results panel (go.search.Panel) is part of this class:
 * the link types on its left (GO.links.EntityGrid, none checked: all) narrow the server's results.
 *
 * GO's header search (go.search.SearchField in the ExtJS shell): a field over the whole
 * top bar, results of the core "Search" entity in a panel below it. It searches while typing
 * from 3 characters, and on Enter for any text (an empty field lists the latest changes).
 *
 * Rows of entities whose module the user cannot access are left out (classic go.Entities, here
 * ModuleRegistry.isEntityAvailable()): the server checks the rows' ACL only.
 *
 * A result opens through `resolveRoute(entity, entityId)` (set by the shell): a hash
 * for entities that have a neo module, null for the rest (shown, not clickable).
 *
 * `extraResults(text)` (set by the shell, from main view extensions) may add results of its own,
 * shown above the server's: Promise<[{entity, name, description, route}]>; `entity` is the label
 * on the left, `route` the hash a click opens.
 *
 * Keys (ExtJS go.search.SearchField and go.search.Panel): Enter searches, Escape closes the search, ArrowDown
 * moves the focus into the results; there ↑ ↓ move the cursor row (↑ on the first row goes back to the field),
 * Enter or Space opens it, Escape goes back to the field.
 */
class SearchField extends Container {
    static config = {
        className: 'GO.search.SearchField',
        baseCls  : ['go-search-field', 'neo-container'],
        hidden   : true,
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * @member {Function|null} resolveRoute=null
         */
        resolveRoute: null,
        /**
         * (text) => Promise<Object[]> results of the main view's extensions, see above
         * @member {Function|null} extraResults=null
         */
        extraResults: null,
        items: [{
            ntype : 'container',
            cls   : ['go-search-field-bar'],
            flex  : 'none',
            layout: {ntype: 'hbox', align: 'center', pack: 'center'},
            items : [{
                // GO: a translucent box in the middle of the header, × inside it
                ntype : 'container',
                cls   : ['go-search-field-box'],
                layout: {ntype: 'hbox', align: 'center'},
                items : [{
                    module         : TextField,
                    reference      : 'field',
                    flex           : 1,
                    hideLabel      : true,
                    clearable      : false,
                    placeholderText: t('Search...'),
                    autoComplete   : false,
                    keys           : {
                        Enter : (data, field) => field.up({className: 'GO.search.SearchField'}).onSearch(field.value, true),
                        Escape: (data, field) => field.up({className: 'GO.search.SearchField'}).close(),
                        Down  : (data, field) => field.up({className: 'GO.search.SearchField'}).focusResults()
                    }
                }, {
                    module   : Button,
                    icon     : 'close',
                    reference: 'closeButton',
                    tooltip  : t('Close search'),
                    flex     : 'none'
                }]
            }]
        }, {
            ntype    : 'container',
            reference: 'resultsPanel',
            cls      : ['go-search-field-panel'],
            hidden   : true,
            layout   : {ntype: 'hbox', align: 'stretch'},
            items    : [{
                module   : EntityGrid,
                reference: 'entityGrid',
                cls      : ['go-search-field-types'],
                flex     : 'none'
            }, {
                ntype    : 'component',
                reference: 'results',
                cls      : ['go-search-field-results'],
                flex     : 1,
                // keyboard opening (ExtJS go.search.Panel): focusResults(), onResultKeyDown()
                vdom     : {tabIndex: 0, role: 'listbox', 'aria-label': t('Search')},
                html     : ''
            }]
        }]
    }

    /**
     * Latest result records, by index of the rendered rows
     * @member {Object[]} records=[]
     */
    records = []
    /**
     * Index of the keyboard cursor row in `records`, -1: none
     * @member {Number} cursor=-1
     */
    cursor = -1

    /**
     * @summary Wires the field, the close button, the type list and the result clicks.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.getReference('closeButton').handler = () => me.close();
        me.getReference('field').on('change', ({value}) => me.onSearch(value));
        me.getReference('entityGrid').on('entitiesChange', () => me.onSearch(me.getReference('field').value, true));

        me.getReference('results').addDomListeners([{
            click  : me.onResultClick,
            keydown: me.onResultKeyDown,
            scope  : me
        }])
    }

    /**
     * @summary Drops the keys focusResults() took from the browser.
     */
    destroy(...args) {
        let me = this;

        Neo.main.DomEvents?.unregisterPreventDefaultKeys?.({id: me.getReference('results')?.id, windowId: me.windowId})?.catch?.(() => {});
        super.destroy(...args)
    }

    /**
     * @summary ArrowDown in the field: the focus moves to the results, the first row becomes the cursor.
     */
    focusResults() {
        let me = this;

        if (!me.records.length) {
            return
        }

        const {id} = me.getReference('results');

        // the browser would scroll the list on these keys as well
        Neo.main.DomEvents.registerPreventDefaultKeys({id, keys: [' ', 'ArrowDown', 'ArrowUp'], windowId: me.windowId}).catch(() => {});
        me.moveCursor(Math.max(me.cursor, 0));
        Neo.main.DomAccess.focus({id, windowId: me.windowId}).catch(() => {})
    }

    /**
     * @summary Marks the cursor row and scrolls it into view.
     * @param {Number} index
     */
    moveCursor(index) {
        let me      = this,
            results = me.getReference('results');

        me.cursor = index;
        me.renderRows();
        // screen readers announce the cursor row of the focused list
        results.vdom['aria-activedescendant'] = `${me.id}__row-${index}`;
        results.update();
        Neo.main.DomAccess.scrollIntoView({id: `${me.id}__row-${index}`, behavior: 'auto', block: 'nearest', delay: 0, windowId: me.windowId}).catch(() => {})
    }

    /**
     * @summary Keys in the results: ↑ ↓ move the cursor (↑ on the first row goes back to the field), Enter or Space
     * opens the cursor row, Escape goes back to the field.
     * @param {Object} data neo DOM event
     */
    onResultKeyDown({key}) {
        let me = this;

        // an empty list ("No items found", an error) reached by Tab
        if (!me.records.length) {
            (key === 'ArrowUp' || key === 'Escape') && me.getReference('field').focus();
            return
        }

        if (key === 'ArrowDown') {
            me.moveCursor(Math.min(me.cursor + 1, me.records.length - 1))
        } else if (key === 'ArrowUp' && me.cursor > 0) {
            me.moveCursor(me.cursor - 1)
        } else if (key === 'ArrowUp' || key === 'Escape') {
            me.getReference('field').focus()
        } else if (key === ' ' || key === 'Enter') {
            me.openRecord(me.records[me.cursor])
        }
    }

    open() {
        let me      = this,
            field   = me.getReference('field'),
            showing = me.hidden;

        // cancels the hiding of a close() still on its way
        me.closing = null;
        me.hidden  = false;
        // focus once the field is in the DOM (a fixed delay lost it while a module opened on a busy worker); when
        // hidden, a hide already sent unmounts it once more and the show mounts it again, so its next mount focuses too
        field.mounted && field.focus();
        field.un('mounted', me.focusField, me);
        showing && field.on('mounted', me.focusField, me, {once: true})
    }

    /**
     * @summary Focuses the field of the open search, as it mounts after open()
     * @protected
     */
    focusField() {
        this.isDestroyed || this.hidden || this.getReference('field').focus()
    }

    close() {
        let me = this;

        // drops a search in flight: setting an empty field again fires no change
        me.searchGeneration = (me.searchGeneration || 0) + 1;
        me.getReference('field').un('mounted', me.focusField, me);
        me.showResults(null);
        // hidden only once the empty value reached the DOM: a delta of an unmounted input is lost, the next open showed the old text
        me.getReference('field').value = '';
        const closing = me.closing = {};

        // an open() meanwhile keeps it open
        me.getReference('field').promiseUpdate().catch(() => {}).finally(() => me.isDestroyed || me.closing !== closing || (me.hidden = true))
    }

    /**
     * @summary Searches 250ms after typing from 3 characters, right away on Enter for any text
     * @param {String|null} text
     * @param {Boolean} [now=false] Enter: no debounce, also an empty or short text
     */
    async onSearch(text, now = false) {
        let me         = this,
            generation = me.searchGeneration = (me.searchGeneration || 0) + 1;

        text = String(text || '').trim();

        const entities = me.getReference('entityGrid').getEntities();

        // typing fewer than 3 characters only clears the results
        if (!now && (!text || !searchesWhileTyping(text))) {
            me.showResults(null);
            return
        }

        if (!now) {
            await me.timeout(250);

            if (generation !== me.searchGeneration) {
                return
            }
        }

        // the extensions' results never hold up or break the server's; they have no link type, a type filter drops them
        const extra = Promise.resolve(text && !entities.length && me.extraResults?.(text)).catch(e => {
            console.warn('GlobalSearch: extraResults', e);
            return []
        });

        try {
            const [{list}, own] = await Promise.all([client.queryGet('Search', {
                filter    : {...text ? {text} : {}, ...entities.length ? {entities} : {}},
                sort      : [{property: 'modifiedAt', isAscending: false}],
                // more than shown: rows of modules without access are left out below
                limit     : 50,
                properties: ['id', 'name', 'description', 'entity', 'entityId', 'modifiedAt']
            }), extra]);

            generation === me.searchGeneration && !me.isDestroyed && me.showResults([...own || [], ...list.filter(r => ModuleRegistry.isEntityAvailable(r.entity)).slice(0, 20)])
        } catch (e) {
            generation === me.searchGeneration && !me.isDestroyed && me.showResults(null, e.message)
        }
    }

    /**
     * @summary Shows the results, an error, or hides the panel (list null).
     * @param {Object[]|null} list
     * @param {String} [error]
     */
    showResults(list, error) {
        let me      = this,
            results = me.getReference('results'),
            panel   = me.getReference('resultsPanel');

        me.records = list || [];
        me.cursor  = -1;
        // no cursor row any more
        delete results.vdom['aria-activedescendant'];

        if (!list && !error) {
            panel.hidden = true;
            return
        }

        panel.hidden = false;

        if (error) {
            results.html = `<div class="go-empty">${escapeHtml(error)}</div>`;
            return
        }

        if (!list.length) {
            results.html = `<div class="go-empty">${escapeHtml(t('No items found'))}</div>`;
            return
        }

        me.renderRows()
    }

    /**
     * @summary Renders the rows of `records`, the cursor row marked.
     * @protected
     */
    renderRows() {
        let me = this;

        me.getReference('results').html = me.records.map((r, i) => {
            // an entity without a module tab (a Comment) opens its module's detail view in a window
            const route = me.routeOf(r) || (detailViewLoader(r.entity) ? true : null);

            return `<div id="${me.id}__row-${i}" role="option" class="go-search-result${route ? '' : ' go-disabled'}${i === me.cursor ? ' go-cursor' : ''}" data-index="${i}" title="${route ? '' : escapeHtml(t('Open it in the classic UI'))}">
                <span class="go-search-entity">${escapeHtml(r.entity)}</span>
                <span class="go-search-text"><b>${escapeHtml(r.name)}</b><small>${escapeHtml(r.description || '')}</small></span>
                <span class="go-search-date">${r.modifiedAt ? smartDateTime(r.modifiedAt) : ''}</span>
            </div>`
        }).join('')
    }

    /**
     * @param {Object} record a result
     * @returns {String|null} the hash it opens
     * @protected
     */
    routeOf(record) {
        return record.route ?? this.resolveRoute?.(record.entity, record.entityId) ?? null
    }

    /**
     * @summary Opens the clicked result by its route, or its module's detail view in a window (a Comment).
     * @param {Object} data neo click event
     */
    onResultClick({path}) {
        // neo passes a node's dataset as `data`
        const index = path.find(n => n.cls?.includes('go-search-result'))?.data?.index;

        this.openRecord(this.records[Number(index)])
    }

    /**
     * @summary Opens a result by its route, or its module's detail view in a window; nothing for a disabled one.
     * @param {Object|undefined} record
     */
    openRecord(record) {
        let me = this;

        const route = record && me.routeOf(record);

        if (route) {
            me.close();
            Neo.Main.setRoute({value: route, windowId: me.windowId})
        } else if (record && detailViewLoader(record.entity)) {
            me.close();
            openEntity(me, record.entity, record.entityId)
        }
    }
}

export default Neo.setupClass(SearchField);
