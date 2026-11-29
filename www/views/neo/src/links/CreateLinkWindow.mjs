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
 * click rows to select, "Add" fires `select` {records, description} and closes. It searches while typing from
 * 3 characters or when the field is emptied, and on Enter for any text. The sort button orders the results by
 * name, id or modification date (newest first by default); choosing the current order again reverses it.
 *
 * `showDescription` adds the "Optional description" field of the new links; `singleSelect` keeps one
 * selected row (a click replaces it, a double click adds it right away).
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
        wrapperStyle: {height: '70vh', left: 'max(2vw, calc(50vw - 420px))', top: '12vh', width: 'min(840px, 96vw)'},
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
                        keys           : {Enter: (data, field) => me.search(field.value, true)}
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

        try {
            const {list} = await client.queryGet('Search', {
                filter    : {...text ? {text} : {}, ...me.entities.length ? {entities: me.entities} : {}},
                sort      : [{...me.sort}],
                limit     : 40,
                properties: ['id', 'name', 'description', 'entity', 'entityId', 'filter', 'modifiedAt']
            });

            if (me.isDestroyed || generation !== me.searchGeneration) {
                return
            }

            const {exclude} = me;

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

                return `<div class="go-select-search-row${me.selected.has(r.id) ? ' go-selected' : ''}" data-index="${i}">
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

        if (!record) {
            return
        }

        if (me.selected.has(record.id)) {
            me.selected.delete(record.id)
        } else {
            me.singleSelect && me.selected.clear();
            me.selected.set(record.id, record)
        }

        me.renderResults()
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
