import List         from '../../node_modules/neo.mjs/src/list/Base.mjs';
import ClassSystemUtil from '../../node_modules/neo.mjs/src/util/ClassSystem.mjs';
import ListModel    from './ListModel.mjs';
import {escapeHtml} from '../Format.mjs';
import GridTrait    from '../grid/GridTrait.mjs';
import {t}          from '../Translate.mjs';

// members of neo's records (data/RecordFactory.mjs): a field of that name would replace them
const RECORD_API = ['constructor', 'get', 'set', 'setSilent', 'setOriginal', 'reset', 'notifyChange', 'isModified', 'isModifiedField', 'isRecord', 'version', 'toJSON'];

/**
 * @summary neo's List with escaped text, group headers, an empty state and GO.grid.GridTrait
 * (Show more, select-all API).
 *
 * neo's List renders displayField as HTML. GO data (note book names etc.) is
 * text: escape it. Use as List; GO.form.ComboBox and GO.form.LocalCombo use it as their drop-down
 * (comboListConfig()), a neo ComboBox needs listConfig: {module: TextList}.
 *
 * Group headers (ExtJS GroupingView, e.g. the task lists by grouping): with `groupField`, a
 * header is rendered above the first item of each run of the same value. Sort the store by that
 * field first. `groupRenderer({value, record})` returns the header's HTML, or null / '' for no
 * header (default: the escaped value, none for an empty value). Headers are not store records:
 * selection, keyboard navigation and clicks skip them (neo-list-header).
 *
 *     {module: CheckList, groupField: 'groupingId', groupRenderer: ({value}) => escapeHtml(name(value))}
 *
 * Empty state (GOUI List emptyStateHtml): with `emptyText`, a list whose store has loaded and
 * holds no records shows `emptyIcon` and the text as a non-interactive item (go-list-empty).
 * Not after a failed load, and not in an animated list before neo's animate plugin is there.
 * Off by default: a TextList is also the drop-down of combo boxes.
 *
 *     {module: CheckList, emptyText: t('No items found')}
 *
 * `displayRenderer(record)` returns the plain text of an item instead of its displayField
 * (GO.form.ComboBox passes its own). `itemRenderer(record)` returns trusted HTML instead (a small
 * registration after a vehicle name, a star icon; also in GO.list.CheckList and so GO.NavGrid's
 * `listConfig`): escape every value it puts in.
 *
 * Badge (ExtJS "badge right", classic invoices Inbox count): with `badgeField`, a count above 0 in
 * that field shows as a red badge at the right of the row (go-list-badge, as GO.NavMenu's).
 *
 *     {module: TextList, displayField: 'name', badgeField: 'unread'}
 *
 * Shared with GO.grid.GridPanel (GO.grid.GridTrait): `showMore` adds a "Show more..." item below the
 * rows while a scrollLoad JmapStore has more (ExtJS showMoreLoader, GO.NavGrid), and the select-all
 * API of GO.grid.SelectAllCheckbox (getSelectedRecords(), selectAllRecords(), clearSelection()).
 */
class TextList extends List {
    static config = {
        className: 'GO.list.TextList',
        /**
         * Store and selection behaviour shared with GO.grid.GridPanel
         * @member {Neo.core.Base[]} mixins=[GridTrait]
         */
        mixins: [GridTrait],
        /**
         * A "Show more..." item below the rows while the store has more to load (JmapStore scrollLoad)
         * @member {Boolean} showMore=false
         */
        showMore: false,
        /**
         * Field whose value starts a new group, null for no headers
         * @member {String|null} groupField=null
         */
        groupField: null,
        /**
         * HTML of a group header: ({value, record}) => String|null
         * @member {Function|null} groupRenderer=null
         */
        groupRenderer: null,
        /**
         * Drop targets of enableDragDrop() (drop: '.neo-list-item'): record => true when the
         * item refuses drops (class go-no-drop: not highlighted while dragging), null for none
         * @member {Function|null} noDrop=null
         */
        noDrop: null,
        /**
         * Text shown when the loaded store has no records, null for none
         * @member {String|null} emptyText_=null
         */
        emptyText_: null,
        /**
         * Material symbol above the emptyText, null for none
         * @member {String|null} emptyIcon_='article'
         */
        emptyIcon_: 'article',
        /**
         * Plain text of an item instead of its displayField: record => String (escaped here)
         * @member {Function|null} displayRenderer=null
         */
        displayRenderer: null,
        /**
         * HTML of an item instead of its escaped text: record => String (trusted markup)
         * @member {Function|null} itemRenderer=null
         */
        itemRenderer: null,
        /**
         * Field of a count shown as a badge at the right of the row when above 0, null for none
         * @member {String|null} badgeField=null
         */
        badgeField: null,
        /**
         * Text the list offers to create, as a "Create new: …" button above the rows (GO.form.ComboBox allowNew);
         * a click fires `createClick`. null for none
         * @member {String|null} createText_=null
         */
        createText_: null
    }

    /**
     * @summary GO.list.ListModel by default: a click inside an item that getInteractiveItemIndex() skips selects nothing
     * @param {Object|Neo.selection.Model|null} value
     * @param {Neo.selection.Model|null} oldValue
     * @returns {Neo.selection.Model|null}
     * @protected
     */
    beforeSetSelectionModel(value, oldValue) {
        oldValue?.destroy();
        return ClassSystemUtil.beforeSetInstance(value, ListModel)
    }

    /**
     * @summary Gives a plain store config a model with the fields the list reads.
     *
     * neo.mjs 13.4 gives a store config without a model an empty Model: its records drop every
     * data field, string keys included (getKey() undefined, createItem() throws). neo's ComboBox
     * adds a default model to a plain store config, List does not: add one with the key, display,
     * group, secondary, colour and icon fields plus the fields of the initial data. Values keep their type. Dotted names
     * become their root field (record.get('a.b') reads into it); the key field is an Integer when
     * every initial id is an integer; names of the record API (get,
     * set, ...) are left out, they would replace its methods. Declare a model for other fields of
     * data loaded later.
     *
     *     {module: CheckList, displayField: 'name', store: {keyProperty: 'id', data: [{id: 'create', name: 'Create'}]}}
     * @param {Object|Neo.data.Store|null} value
     * @param {Neo.data.Store|null} oldValue
     * @returns {Neo.data.Store|null}
     * @protected
     */
    beforeSetStore(value, oldValue) {
        if (Neo.typeOf(value) === 'Object' && !value.model && !value.module && !value.ntype) {
            const {data} = value,
                  items  = Array.isArray(data) ? data : (data && typeof data === 'object' ? [data] : []),
                  names  = new Set();

            // secondaryField, colorField, iconField: GO.list.CheckList
            [value.keyProperty || 'id', this.displayField, this.groupField, this.secondaryField, this.colorField, this.iconField, this.badgeField].forEach(name => {
                typeof name === 'string' && name && names.add(name.split('.')[0])
            });

            // checkedField only when the data has it: declared, it makes neo write the selection into the records
            items.forEach(item => {
                item && typeof item === 'object' && Object.keys(item).forEach(name => names.add(name))
            });

            RECORD_API.forEach(name => names.delete(name));

            // integer ids need an Integer key field: the item ids of the DOM are strings, and
            // store.getCanonicalKey() only turns them back into numbers for an 'int' key type
            // (without it a click finds no record and a CheckList row cannot be checked)
            const key       = value.keyProperty || 'id',
                  intKeys   = items.length > 0 && items.every(item => Number.isInteger(item?.[key]));

            value = {...value, model: {fields: [...names].map(name => name === key && intKeys ? {name, type: 'Integer'} : {name})}}
        }

        return super.beforeSetStore(value, oldValue)
    }

    createItem(record, index, poolIndex=index) {
        const item = super.createItem(record, index, poolIndex);

        item && this.noDrop?.(record) && item.cls.push('go-no-drop');

        return item
    }

    /**
     * @summary The HTML of an item: itemRenderer(record), else the escaped displayRenderer(record) or displayField;
     * with `badgeField` followed by its count
     * @param {Object} record
     * @returns {String} HTML
     */
    createItemContent(record) {
        const me = this;
        let html;

        if (me.itemRenderer) {
            html = String(me.itemRenderer(record) ?? '')
        } else {
            const text = me.displayRenderer ? me.displayRenderer(record) : record[me.displayField];
            html = escapeHtml(String(text ?? ''))
        }

        if (!me.badgeField) {
            return html
        }

        const count = Number(Neo.ns(me.badgeField, false, record)) || 0;

        return `<div class="go-list-row"><span class="go-list-text">${html}</span>`
            + (count > 0 ? `<span class="go-list-badge">${count}</span>` : '') + '</div>'
    }

    /**
     * @param {Object} record first record of a group
     * @returns {String|null} HTML
     * @protected
     */
    renderGroup(record) {
        const value = record[this.groupField];

        if (this.groupRenderer) {
            return this.groupRenderer({value, record})
        }

        return value === null || value === undefined || value === '' ? null : escapeHtml(value)
    }

    /**
     * @summary neo's createItems() plus group headers (groupField), the empty state (emptyText)
     * and "Show more..." (showMore)
     * @param {Boolean} silent=false
     */
    createItems(silent=false) {
        let me = this;

        // neo renders nothing until the animate plugin is there
        if (me.animate && !me.getPlugin('list-animate')) {
            return super.createItems(silent)
        }

        me.groupField ? me.createGroupedItems() : super.createItems(true);
        me.addEmptyItem();
        me.addShowMoreItem();
        me.addCreateItem();

        !silent && me.promiseUpdate().then(() => {
            me.fire('createItems')
        })
    }

    /**
     * The last load of the store failed: no empty state until the next load
     * @member {Boolean} emptyLoadFailed=false
     */
    emptyLoadFailed = false

    /**
     * @summary Binds a new store; neo renders its records only when it has some, so the items of
     * the old store or the empty state would stay
     * @param {Neo.data.Store|null} value
     * @param {Neo.data.Store|null} oldValue
     * @protected
     */
    afterSetStore(value, oldValue) {
        let me = this;

        super.afterSetStore(value, oldValue);

        // a store set later; the first one is bound in onConstructed()
        me.traitListeners && me.bindTraitStore(value);

        oldValue?.un('loadError', me.onEmptyLoadError, me);
        value?.on('loadError', me.onEmptyLoadError, me);

        me.emptyLoadFailed = false;

        // neo's afterSetStore() calls onStoreLoad() when the store has records
        oldValue && value && !(value.getCount() > 0) && me.onStoreLoad()
    }

    /**
     * A failed load leaves the records of the previous one: their empty state is no answer
     * @protected
     */
    onEmptyLoadError() {
        let me = this;

        me.emptyLoadFailed = true;
        me.emptyText && me.store && me.createItems()
    }

    /**
     * @protected
     */
    onStoreLoad(...args) {
        this.emptyLoadFailed = false;
        return super.onStoreLoad(...args)
    }

    /**
     * Triggered after the emptyText config got changed
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetEmptyText(value, oldValue) {
        oldValue !== undefined && this.store && this.createItems()
    }

    /**
     * Triggered after the emptyIcon config got changed
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetEmptyIcon(value, oldValue) {
        oldValue !== undefined && this.store && this.createItems()
    }

    /**
     * Triggered after the createText config got changed
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetCreateText(value, oldValue) {
        oldValue !== undefined && this.store && this.createItems()
    }

    /**
     * @summary The "Create new: …" item (createText) above the rows: a button like "Show more...", not a list item,
     * so selection and arrow keys skip it.
     * @protected
     */
    addCreateItem() {
        const {createText} = this;

        createText && this.getVdomRoot().cn.unshift({
            tag : 'li',
            id  : `${this.id}__create`,
            cls : ['go-list-more', 'go-list-create'],
            role: 'presentation',
            cn  : [{tag: 'button', type: 'button', cls: ['go-list-more-button'], cn: [
                {tag: 'b', text: t('Create new') + ':'},
                {tag: 'span', text: ' ' + createText}
            ]}]
        })
    }

    /**
     * Appends the empty state item to the vdom when the loaded store has no records
     * @protected
     */
    addEmptyItem() {
        let me      = this,
            {store} = me;

        if (!me.emptyText || !store?.isLoaded || store.count > 0 || me.emptyLoadFailed) {
            return
        }

        const content = [{tag: 'p', text: String(me.emptyText)}];

        me.emptyIcon && content.unshift({tag: 'i', cls: ['go-icon'], 'aria-hidden': true, text: String(me.emptyIcon)});

        me.getVdomRoot().cn.push({
            tag : 'li',
            id  : `${me.id}__empty`,
            cls : ['go-list-empty'],
            role: 'presentation',
            cn  : content
        })
    }

    /**
     * Items with a header item above the first item of each group (vdom only, no update)
     * @protected
     */
    /**
     * @summary The "Show more..." item (showMore): a button, so the keyboard reaches it; not a list
     * item, so selection and arrow keys skip it.
     * @protected
     */
    addShowMoreItem() {
        const me   = this,
              show = me.hasMoreRecords();

        me.traitMoreShown = show;

        show && me.getVdomRoot().cn.push({
            tag : 'li',
            id  : `${me.id}__more`,
            cls : ['go-list-more'],
            role: 'presentation',
            cn  : [{tag: 'button', type: 'button', cls: ['go-list-more-button'], text: t('Show more...')}]
        })
    }

    /**
     * @summary Renders the items again when the Show more item comes or goes (GO.grid.GridTrait).
     * @protected
     */
    updateTraitDisplay() {
        const me = this;

        me.showMore && me.hasMoreRecords() !== !!me.traitMoreShown && me.createItems()
    }

    /**
     * @summary A click on "Show more..." loads the next page, one on "Create new: …" fires createClick.
     * @param {Object} data
     */
    onClick(data) {
        if (data.path.some(node => node.cls?.includes('go-list-create'))) {
            this.fire('createClick', {text: this.createText});
            return
        }

        if (data.path.some(node => node.cls?.includes('go-list-more'))) {
            this.showMoreRecords();
            return
        }

        super.onClick(data)
    }

    /**
     * @summary Binds the store to the shared list behaviour (GO.grid.GridTrait).
     */
    onConstructed() {
        super.onConstructed();
        this.initGridTrait()
    }

    /**
     * @summary Removes the store listeners of GO.grid.GridTrait.
     * @param {...*} args
     */
    destroy(...args) {
        this.destroyGridTrait();
        super.destroy(...args)
    }

    /**
     * @summary The selection model, which fires `selectionChange` (GO.grid.GridTrait).
     * @returns {Neo.selection.Model|null}
     */
    getTraitSelectionModel() {
        return this.selectionModel || null
    }

    /**
     * @summary The selected records, in store order.
     * @returns {Object[]}
     */
    getSelectedRecords() {
        const me  = this,
              ids = new Set((me.selectionModel?.getSelection?.() || []).map(itemId => String(me.getItemRecordId(itemId))));

        return (me.store?.items || []).filter(record => ids.has(String(me.getRecordId(record))))
    }

    /**
     * @summary Selects exactly these records (GO.grid.GridTrait).
     * @param {Object[]} records
     * @param {Function} [onSelected] called once they are selected
     */
    selectTraitRecords(records, onSelected) {
        const sm = this.selectionModel;

        if (!sm) {
            return
        }

        sm.deselectAll?.();
        records.length && sm.select(sm.singleSelect ? records.slice(0, 1) : records);
        onSelected?.()
    }

    createGroupedItems() {
        let me       = this,
            vdom     = me.getVdomRoot(),
            previous = Symbol('none');

        vdom.cn = [];

        me.seedCheckedSelection();

        me.store.forEach((record, index) => {
            const value = record[me.groupField] ?? null;

            if (value !== previous) {
                const html = me.renderGroup(record);

                html && vdom.cn.push({
                    tag : 'li',
                    id  : `${me.id}__group-${index}`,
                    cls : ['neo-list-header', 'go-list-group-header'],
                    role: 'presentation',
                    html
                });

                previous = value
            }

            const item = me.createItem(record, index);
            item && vdom.cn.push(item)
        })
    }

    /**
     * Grouped: the vdom index of an item is not its store index, render all items again
     * @param {Object} data
     */
    onStoreRecordChange(data) {
        let me = this;

        // neo replaces item n of the vdom: the "Create new" item above the rows shifts them, render all
        if (!me.groupField && !me.createText) {
            return super.onStoreRecordChange(data)
        }

        // the checked state follows like in neo's List
        const {fields, record} = data;

        if (me.store.indexOf(record) > -1 && me.hasCheckedField(record) && fields?.some(field => field.name === me.checkedField)) {
            const itemId = me.getItemId(me.getRecordId(record));

            if (!me.disableSelection && me.selectionModel) {
                record[me.checkedField] ? me.selectionModel.select(itemId) : me.selectionModel.deselect(itemId)
            }
        }

        me.createItems()
    }
}

const SetupTextList = Neo.setupClass(TextList);

/**
 * listConfig of a GO combo (GO.form.ComboBox, GO.form.LocalCombo): neo's ComboBox creates a neo List
 * (HTML) unless listConfig names a class (Neo.create() goes by className or module, not ntype), so a config
 * without them gets TextList.
 * Callers add options (displayRenderer, groupField, cls ...) and keep the escaping.
 * @param {Object|null} value
 * @returns {Object}
 */
export function comboListConfig(value) {
    return value?.module || value?.className ? value : {...value, module: SetupTextList}
}

export default SetupTextList;
