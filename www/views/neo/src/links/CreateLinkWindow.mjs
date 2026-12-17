import TextField from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Toolbar   from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button    from '../button/Button.mjs';
import client    from '../jmap/Client.mjs';
import {escapeHtml, smartDateTime} from '../Format.mjs';
import {notifyError} from '../Notify.mjs';
import {fmt, t} from '../Translate.mjs';
import Window    from '../Window.mjs';
import {byteLength} from './EditLinkDialog.mjs';
import EntityGrid from './EntityGrid.mjs';
import {linkType} from './linkTypes.mjs';
import {searchesWhileTyping} from '../form/searchWhileTyping.mjs';
import {icon}    from '../form/AffixTrigger.mjs';

/** Sort choices of the results (ExtJS go.links.LinkGrid sortable columns): property, label and first direction */
const SORTS = [
    {property: 'name', text: 'Name', isAscending: true},
    {property: 'entityId', text: 'ID', isAscending: true},
    {property: 'modifiedAt', text: 'Modified at', isAscending: false}
];

/**
 * @summary Dialog that picks Search records to link
 *
 * Pick items to link, like GOUI SelectSearchWindow / SelectSearchPanel and ExtJS go.links.CreateLinkWindow:
 * a search over the core `Search` entity, the link types on the left (GO.links.EntityGrid, none checked: all),
 * click rows to select (or ArrowDown from the search field, then ↑ ↓ and Space; Enter adds in singleSelect), "Add" fires `select` {records, description} and closes. It searches while typing from
 * 3 characters or when the field is emptied, and on Enter for any text. The sort button orders the results by
 * name, id or modification date (newest first by default); choosing the current order again reverses it.
 *
 * `showDescription` adds the "Optional description" field of the new links; `singleSelect` keeps one
 * selected row (a click replaces it, a double click adds it right away). `supportsFiles` offers only items
 * with a files folder, plus files and folders (ExtJS: e-mail "Save to item").
 *
 * @class GO.links.CreateLinkWindow
 * @extends GO.Window
 */
class CreateLinkWindow extends Window {
    static config = {
        className: 'GO.links.CreateLinkWindow',
        cls      : ['go-select-search-dialog'],
        modal    : true,
        resizable: true,
        title    : t('Add link'),
        wrapperStyle: {height: '70vh', width: 'min(840px, 96vw)'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * The description field of the new links (passed as `description` with `select`)
         * @member {Boolean} showDescription=false
         */
        showDescription: false,
        /**
         * One selected row at a time
         * @member {Boolean} singleSelect=false
         */
        singleSelect: false,
        /**
         * Only items with a files folder, plus files and folders (GO.links.EntityGrid supportsFiles)
         * @member {Boolean} supportsFiles=false
         */
        supportsFiles: false,
        /**
         * Item that gets the links, excluded from the results: {entity, entityId}
         * @member {Object|null} exclude=null
         */
        exclude: null
    }

    /**
     * Shown Search records
     * @member {Object[]} records=[]
     */
    records = []

    /**
     * Selected Search records by id (kept across searches)
     * @member {Map} selected
     */
    selected = new Map()

    /**
     * Index of the keyboard cursor row in `records`, -1: none
     * @member {Number} cursor=-1
     */
    cursor = -1

    /**
     * Sort of the results: {property, isAscending}
     * @member {Object} sort
     */
    sort = {property: 'modifiedAt', isAscending: false}

    /**
     * Search `entities` filter of the checked link types, empty: all
     * @member {Object[]} entities=[]
     */
    entities = []

    /**
     * @summary Builds the type list, the search toolbar, the results, the description field and the buttons.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype : 'container',
            flex  : 1,
            layout: {ntype: 'hbox', align: 'stretch'},
            items : [{
                module   : EntityGrid,
                reference: 'entityGrid',
                cls      : ['go-select-search-types'],
                flex     : 'none',
                supportsFiles: me.supportsFiles,
                listeners: {entitiesChange: ({entities}) => {
                    me.entities = entities;
                    me.search(me.getReference('searchField').value, true)
                }}
            }, {
                ntype : 'container',
                flex  : 1,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{
                    module: Toolbar,
                    cls   : ['go-border-bottom'],
                    flex  : 'none',
                    items : [{
                        module         : TextField,
                        reference      : 'searchField',
                        flex           : 1,
                        hideLabel      : true,
                        autoComplete   : false,
                        placeholderText: t('Search') + '...',
                        // GOUI SelectSearchPanel: search icon in the field
                        triggers       : [icon('search')],
                        keys           : {Enter: (data, field) => me.search(field.value, true), Down: () => me.focusResults()}
                    }, {
                        module   : Button,
                        reference: 'sortButton',
                        icon     : 'sort',
                        tooltip  : t('Sort'),
                        menu     : SORTS.map(sort => ({text: t(sort.text), handler: () => me.setSort(sort)}))
                    }]
                }, {
                    ntype    : 'component',
                    reference: 'results',
                    cls      : ['go-select-search-results'],
                    flex     : 1,
                    // keyboard pick (GOUI SelectSearchPanel table): focusResults(), onResultKeyDown()
                    vdom     : {tabIndex: 0, role: 'listbox', 'aria-label': t('Search'), 'aria-multiselectable': !me.singleSelect},
                    html     : ''
                }, {
                    module         : TextField,
                    reference      : 'descriptionField',
                    cls            : ['go-select-search-description'],
                    flex           : 'none',
                    hidden         : !me.showDescription,
                    hideLabel      : true,
                    maxLength      : 190,
                    placeholderText: t('Optional description')
                }]
            }]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : [{
                ntype    : 'component',
                reference: 'status',
                cls      : ['go-select-search-status'],
                flex     : 1
            }, {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.close()
            }, {
                module   : Button,
                ui       : 'primary',
                reference: 'addButton',
                text     : t('Add'),
                disabled : true,
                handler  : () => me.onAdd()
            }]
        }]
    }

    /**
     * @summary Wires the search, the result clicks and the sort button and lists the latest changes.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        // a short text drops the pending search of the longer one
        me.getReference('searchField').on('change', ({value}) => searchesWhileTyping(value) ? me.search(value) : me.searchGeneration++);

        me.getReference('results').addDomListeners({
            click   : me.onResultClick,
            dblclick: me.onResultDoubleClick,
            keydown : me.onResultKeyDown,
            scope   : me
        });

        me.updateSortButton();

        me.search('');
        me.timeout(50).then(() => me.getReference('searchField').focus())
    }

    /**
     * @summary Loads the Search records for the text, debounced while typing
     * @param {String|null} text
     * @param {Boolean} [now=false] Enter: no debounce
     */
    async search(text, now = false) {
        let me         = this,
            generation = me.searchGeneration = (me.searchGeneration || 0) + 1;

        text = String(text || '').trim();

        // debounce typing
        text && !now && await me.timeout(250);

        if (me.isDestroyed || generation !== me.searchGeneration) {
            return
        }

        let {entities} = me;

        if (me.supportsFiles && !entities.length) {
            // none checked = every listed type (ExtJS), not every type
            const grid = me.getReference('entityGrid');

            await grid.typesLoaded;

            if (me.isDestroyed || generation !== me.searchGeneration) {
                return
            }

            if (grid.typesError) {
                me.records = [];
                me.getReference('results').html = `<div class="go-empty">${escapeHtml(grid.typesError.message || String(grid.typesError))}</div>`;
                return
            }

            entities = grid.getEntities(true);

            if (!entities.length) {
                me.records = [];
                me.renderResults();
                return
            }
        }

        try {
            const {list} = await client.queryGet('Search', {
                filter    : {...text ? {text} : {}, ...entities.length ? {entities} : {}},
                sort      : [{...me.sort}],
                limit     : 40,
                properties: ['id', 'name', 'description', 'entity', 'entityId', 'filter', 'modifiedAt']
            });

            if (me.isDestroyed || generation !== me.searchGeneration) {
                return
            }

            const {exclude} = me;

            me.cursor  = -1;
            me.records = list.filter(r => !(exclude && r.entity === exclude.entity && String(r.entityId) === String(exclude.entityId)));
            me.renderResults()
        } catch (e) {
            if (!me.isDestroyed && generation === me.searchGeneration) {
                me.records = [];
                me.getReference('results').html = `<div class="go-empty">${escapeHtml(e.message || String(e))}</div>`
            }
        }
    }

    renderResults() {
        let me = this;

        me.getReference('results').html = me.records.length
            ? me.records.map((r, i) => {
                const type = linkType(r.entity, r.filter);

                return `<div class="go-select-search-row${me.selected.has(r.id) ? ' go-selected' : ''}${i === me.cursor ? ' go-cursor' : ''}" id="${me.id}__row-${i}" role="option" aria-selected="${me.selected.has(r.id)}" data-index="${i}">
                    <i class="go-icon go-select-search-check">${me.selected.has(r.id) ? 'check_box' : 'check_box_outline_blank'}</i>
                    <i class="go-icon" title="${escapeHtml(type.title)}">${escapeHtml(type.icon)}</i>
                    <span class="go-link-text"><b>${escapeHtml(r.name)}</b>${r.description ? `<small>${escapeHtml(r.description)}</small>` : ''}</span>
                    <span class="go-link-date">${escapeHtml(smartDateTime(r.modifiedAt))}</span>
                </div>`
            }).join('')
            : `<div class="go-empty">${escapeHtml(t('No items found'))}</div>`;

        me.getReference('addButton').disabled = !me.selected.size;
        me.getReference('status').text = me.selected.size ? `${me.selected.size} ${t('selected')}` : ''
    }

    /**
     * @summary Orders the results by a SORTS entry; the current one again reverses the order.
     * @param {Object} sort SORTS entry
     */
    setSort({property, isAscending}) {
        let me = this;

        me.sort = {property, isAscending: me.sort.property === property ? !me.sort.isAscending : isAscending};
        me.updateSortButton();
        me.search(me.getReference('searchField').value, true)
    }

    /**
     * @summary Shows the sort order on the sort button.
     */
    updateSortButton() {
        let me   = this,
            sort = SORTS.find(s => s.property === me.sort.property);

        me.getReference('sortButton').text = t(sort.text) + (me.sort.isAscending ? ' ↑' : ' ↓')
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
     * @summary GOUI SelectSearchPanel: ArrowDown in the search field moves the focus to the results, the first row
     * becomes the cursor.
     */
    focusResults() {
        let me = this;

        if (!me.records?.length) {
            return
        }

        const {id} = me.getReference('results');

        // the browser would scroll the list on these keys as well
        Neo.main.DomEvents.registerPreventDefaultKeys({id, keys: [' ', 'ArrowDown', 'ArrowUp'], windowId: me.windowId}).catch(() => {});
        me.moveCursor(Math.max(me.cursor, 0));
        Neo.main.DomAccess.focus({id: me.getReference('results').id, windowId: me.windowId}).catch(() => {})
    }

    /**
     * @summary Marks the cursor row and scrolls it into view.
     * @param {Number} index
     */
    moveCursor(index) {
        let me = this;

        const results = me.getReference('results');

        me.cursor = index;
        me.renderResults();
        // screen readers announce the cursor row of the focused list
        results.vdom['aria-activedescendant'] = `${me.id}__row-${index}`;
        results.update?.();
        Neo.main.DomAccess.scrollIntoView({id: `${me.id}__row-${index}`, behavior: 'auto', block: 'nearest', delay: 0, windowId: me.windowId}).catch(() => {})
    }

    /**
     * @summary Keys in the results: ↑ ↓ move the cursor (↑ on the first row goes back to the search field), Space
     * selects or unselects the cursor row, Enter too (singleSelect: adds it, as a double click).
     * @param {Object} data neo DOM event
     */
    onResultKeyDown({key}) {
        let me     = this,
            last   = me.records.length - 1,
            record = me.records[me.cursor];

        if (key === 'ArrowDown') {
            last >= 0 && me.moveCursor(Math.min(me.cursor + 1, last))
        } else if (key === 'ArrowUp') {
            if (me.cursor > 0) {
                me.moveCursor(me.cursor - 1)
            } else {
                me.getReference('searchField').focus()
            }
        } else if ((key === ' ' || key === 'Enter') && record) {
            if (key === 'Enter' && me.singleSelect) {
                me.selected.clear();
                me.selected.set(record.id, record);
                me.onAdd();
                return
            }

            me.toggleRecord(record)
        }
    }

    /**
     * @summary Selects or unselects a row (singleSelect: only that row).
     * @param {Object} record
     */
    toggleRecord(record) {
        let me = this;

        if (me.selected.has(record.id)) {
            me.selected.delete(record.id)
        } else {
            me.singleSelect && me.selected.clear();
            me.selected.set(record.id, record)
        }

        me.renderResults()
    }

    /**
     * @summary The Search record of a clicked row.
     * @param {Object[]} path neo DOM event path
     * @returns {Object|undefined}
     */
    recordAt(path) {
        const index = path.find(node => node.cls?.includes('go-select-search-row'))?.data?.index;

        return this.records[Number(index)]
    }

    /**
     * @summary Selects or unselects the clicked row (singleSelect: only that row).
     * @param {Object} data neo DOM event
     */
    onResultClick({path}) {
        let me     = this,
            record = me.recordAt(path);

        if (record) {
            me.cursor = me.records.indexOf(record);
            me.toggleRecord(record)
        }
    }

    /**
     * @summary singleSelect: a double click adds the row right away.
     * @param {Object} data neo DOM event
     */
    onResultDoubleClick({path}) {
        let me     = this,
            record = me.singleSelect && me.recordAt(path);

        if (record) {
            me.selected.clear();
            me.selected.set(record.id, record);
            me.onAdd()
        }
    }

    /**
     * @summary Fires select {records, description} with the selected rows and closes.
     */
    onAdd() {
        let me          = this,
            description = me.showDescription ? String(me.getReference('descriptionField').value || '').trim() : '';

        if (!me.selected.size) {
            return
        }

        if (byteLength(description) > 190) {
            me.getReference('status').text = fmt(t('The maximum length for this field is {max}'), {max: 190});
            return
        }

        try {
            me.fire('select', {
                records    : [...me.selected.values()],
                description
            })
        } catch (e) {
            notifyError(me, e)
        }

        me.close()
    }
}

export default Neo.setupClass(CreateLinkWindow);
