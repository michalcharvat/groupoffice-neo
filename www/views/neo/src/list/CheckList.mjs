import ListModel from './ListModel.mjs';
import {escapeHtml, isLightColor} from '../Format.mjs';
import TextList    from './TextList.mjs';
import MenuList    from '../menu/List.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary GOUI table with a checkbox select column, a name and a row menu column, without
 * headers and row lines (e.g. the notebooks in the notes module's west panel).
 * A click on a row's name selects only that row, as GOUI's RowSelect; a click on its box, with Ctrl/Cmd or Shift,
 * or Enter toggles it. `clickToAdd: true` (GOUI's name) toggles on any click (the link types, a list of filter options).
 *
 *     {module: CheckList, displayField: 'name', rowMenu: record => [{text: 'Edit', icon: 'edit', handler}]}
 *
 * `secondaryField` shows a second value in secondary text after the name (classic second column), e.g.
 * `{displayField: 'name', secondaryField: 'isoName'}`.
 *
 * GOUI checkbox({color}) rows, e.g. the calendars: `colorField` colours each box (hex without '#', a white tick,
 * black on a light colour), `iconField` shows a Material icon after the name (a webcal calendar's 'web'),
 * `iconBefore: true` before it (the classic sf/dashboard board list).
 * `checkOnClick: false`: only the check box checks; a click on the rest of the row fires neo's `itemClick
 * {record}` alone, and `activeId` highlights one row apart from the checks (the calendar new events go to):
 *
 *     {module: CheckList, colorField: 'color', checkOnClick: false, rowMenu,
 *      listeners: {selectionChange: ..., itemClick: ({record}) => list.activeId = record.id}}
 *
 * `leadIcon` shows that icon in place of every check box: a list of rows to open, with `activeId` the open one
 * (the calendar's saved views); `checkOnClick: false` with it, so a click checks nothing.
 *
 * A list over rows the owner keeps (store `data`) sets the checks with `setCheckedIds(ids)` after the data and
 * listens to `check {record, checked}`, which fires only for a row the user checked or unchecked.
 * @class GO.list.CheckList
 * @extends GO.list.TextList
 */
class CheckList extends TextList {
    static config = {
        className    : 'GO.list.CheckList',
        baseCls      : ['go-check-list', 'neo-list'],
        useInternalId: false,
        /**
         * Items of the row menu (GO.menu.List) for a record, null for none
         * @member {Function|null} rowMenu=null
         */
        rowMenu: null,
        /**
         * Field shown in secondary text after the name, null for none
         * @member {String|null} secondaryField=null
         */
        secondaryField: null,
        /**
         * Field with the hex colour (without '#') of a row's check box, null for the theme's
         * @member {String|null} colorField=null
         */
        colorField: null,
        /**
         * Field with a Material icon shown after the name, null for none
         * @member {String|null} iconField=null
         */
        iconField: null,
        /**
         * True: the iconField icon stands before the name instead of after it
         * @member {Boolean} iconBefore=false
         */
        iconBefore: false,
        /**
         * Material icon in place of every check box, null for check boxes
         * @member {String|null} leadIcon=null
         */
        leadIcon: null,
        /**
         * False: only a click on the check box checks the row
         * @member {Boolean} checkOnClick_=true
         * @reactive
         */
        checkOnClick_: true,
        /**
         * True: a click on the name toggles the row as the box does; false: it selects only that row
         * @member {Boolean} clickToAdd=false
         */
        clickToAdd: false,
        /**
         * Id of the row highlighted apart from the checks (go-active), null for none
         * @member {String|null} activeId_=null
         * @reactive
         */
        activeId_: null,
        selectionModel: {
            module       : ListModel,
            singleSelect : false,
            toggleOnClick: true
        }
    }

    /**
     * @summary A check box (or the lead icon), the item's HTML (TextList: itemRenderer or the escaped text), the
     * icon, the secondary value and the row menu.
     * @param {Object} record
     * @returns {Object[]}
     */
    createItemContent(record) {
        let me        = this,
            secondary = me.secondaryField && record[me.secondaryField],
            color     = me.colorField && record[me.colorField],
            icon      = me.iconField && record[me.iconField],
            content   = [
                me.leadIcon ? {tag: 'i', cls: ['go-icon', 'go-check-list-lead'], text: me.leadIcon}
                    : {tag: 'span', cls: ['go-check', ...color ? ['go-check-color', ...isLightColor(color) ? ['go-dark-tick'] : []] : []],
                        style: color ? {color: '#' + color} : undefined, 'aria-hidden': true},
                {tag: 'span', cls: ['go-check-list-text'], html: super.createItemContent(record)}
            ];

        icon && content.splice(me.iconBefore ? 1 : 2, 0, {tag: 'i', cls: ['go-icon', 'go-check-list-icon'], text: icon});

        (secondary || secondary === 0) && content.push(
            {tag: 'span', cls: ['go-check-list-secondary'], html: escapeHtml(String(secondary))});

        if (me.rowMenu) {
            content.push({tag: 'i', cls: ['go-icon', 'go-row-menu'], text: 'more_vert', title: t('More options')})
        }

        return content
    }

    /**
     * @summary Marks the `activeId` row.
     * @param {Object} record
     * @param {Number} index
     * @param {Number} poolIndex
     * @returns {Object|null}
     */
    createItem(record, index, poolIndex=index) {
        const item = super.createItem(record, index, poolIndex);

        item && this.activeId !== null && String(this.getRecordId(record)) === String(this.activeId) && item.cls.push('go-active');

        return item
    }

    /**
     * @summary A checked row is highlighted only while a click on it checks it (go-check-box-only).
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetCheckOnClick(value, oldValue) {
        this.toggleCls('go-check-box-only', !value)
    }

    /**
     * @summary Highlights the new active row.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetActiveId(value, oldValue) {
        oldValue !== undefined && this.store?.getCount?.() && this.createItems()
    }

    /**
     * @summary Clicks on the row menu icon do not toggle the row, with `checkOnClick: false` only a click on the box does.
     * @param {Object[]} path
     * @returns {Number|undefined}
     */
    getInteractiveItemIndex(path) {
        if (path.some(node => node.cls?.includes('go-row-menu')) || (!this.checkOnClick && !path.some(node => node.cls?.includes('go-check')))) {
            return undefined
        }

        return super.getInteractiveItemIndex(path)
    }

    /**
     * @summary A plain click on the name of a row selects only that row (GOUI RowSelect without clickToAdd).
     * @param {Object} data The delegated DOM click
     * @returns {Boolean}
     */
    isSelectOnlyClick(data) {
        // detail 0: Enter (neo's Navigator clicks the row) toggles, the box takes no focus. shortcut: Shift toggles,
        // GOUI's range select is not ported
        return !this.clickToAdd && !this.selectionModel.singleSelect && !data.ctrlKey && !data.metaKey && !data.shiftKey &&
            data.detail !== 0 && !data.path?.some(node => node.cls?.includes('go-check'))
    }

    /**
     * @summary Opens the row menu from its icon, else neo's click (itemClick).
     * @param {Object} data
     */
    onClick(data) {
        let me   = this,
            icon = data.path.find(node => node.cls?.includes('go-row-menu'));

        if (icon && me.rowMenu) {
            const itemNode = data.path.find(node => node.cls?.includes(me.itemCls)),
                  record   = itemNode && me.store.get(me.getItemRecordId(itemNode.id)),
                  items    = record && me.rowMenu(record);

            items?.length && MenuList.showAt({
                appName : me.appName,
                windowId: me.windowId,
                // GOUI: the menu's top right at the icon's bottom right
                target  : icon.id || itemNode.id,
                items
            });
            return
        }

        // checkOnClick false: a click on the box only checks, the row's own click (itemClick) is the rest of it
        if (!me.checkOnClick && data.path.some(node => node.cls?.includes('go-check'))) {
            return
        }

        super.onClick(data)
    }

    /**
     * @summary Fires `check` for the rows the user checked or unchecked.
     */
    onConstructed() {
        super.onConstructed();

        this.selectionModel.on('selectionChange', data => this.onCheckChange(data))
    }

    /**
     * @summary Turns a selection change the user made into `check {record, checked}` per row that changed.
     * @protected
     */
    onCheckChange() {
        let me     = this,
            before = me.lastCheckedIds || new Set(),
            now    = new Set(me.getCheckedIds());

        me.lastCheckedIds = now;

        if (me.settingChecks) {
            return
        }

        me.store.items.forEach(record => {
            const id = String(me.getRecordId(record));
            before.has(id) !== now.has(id) && me.fire('check', {record, checked: now.has(id)})
        })
    }

    /**
     * @summary Checks these rows and unchecks the others, without `check` events.
     * @param {Array<String|Number>} ids record ids
     */
    setCheckedIds(ids) {
        let me      = this,
            model   = me.selectionModel,
            wanted  = new Set(ids.map(String)),
            records = me.store.items.filter(record => wanted.has(String(me.getRecordId(record))));

        me.settingChecks = true;

        try {
            model.deselectAll?.();
            records.length && model.select(records)
        } finally {
            me.settingChecks  = false;
            me.lastCheckedIds = new Set(me.getCheckedIds())
        }
    }

    /**
     * @returns {String[]} ids of the checked records
     */
    getCheckedIds() {
        return this.selectionModel.getSelection().map(itemId => String(this.getItemRecordId(itemId)))
    }
}

export default Neo.setupClass(CheckList);
