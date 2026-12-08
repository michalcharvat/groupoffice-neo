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
                    keys           : {Enter: (data, field) => field.up({className: 'GO.search.SearchField'}).onSearch(field.value, true)}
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
     * @summary Wires the field, the close button, the type list and the result clicks.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.getReference('closeButton').handler = () => me.close();
        me.getReference('field').on('change', ({value}) => me.onSearch(value));
        me.getReference('entityGrid').on('entitiesChange', () => me.onSearch(me.getReference('field').value, true));

        me.getReference('results').addDomListeners([{
            click: me.onResultClick,
            scope: me
        }])
    }

    open() {
        let me = this;

        me.hidden = false;
        // the field has to be in the DOM again; 30 ms was too short on a busy worker
        me.timeout(100).then(() => me.isDestroyed || me.getReference('field').focus())
    }

    close() {
        let me = this;

        me.hidden = true;
        // drops a search in flight: setting an empty field again fires no change
        me.searchGeneration = (me.searchGeneration || 0) + 1;
        me.getReference('field').value = '';
        me.showResults(null)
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
            results.html = '<div class="go-empty">No items found</div>';
            return
        }

        results.html = list.map((r, i) => {
            // an entity without a module tab (a Comment) opens its module's detail view in a window
            const route = me.routeOf(r) || (detailViewLoader(r.entity) ? true : null);

            return `<div class="go-search-result${route ? '' : ' go-disabled'}" data-index="${i}" title="${route ? '' : escapeHtml(t('Open it in the classic UI'))}">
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
        let me    = this,
            // neo passes a node's dataset as `data`
            index = path.find(n => n.cls?.includes('go-search-result'))?.data?.index;

        const record = me.records[Number(index)],
              route  = record && me.routeOf(record);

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
