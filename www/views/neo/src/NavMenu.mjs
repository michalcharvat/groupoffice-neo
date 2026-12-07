import TextList     from './list/TextList.mjs';
import {escapeHtml} from './Format.mjs';

/**
 * @summary go.NavMenu: a single-select list of views for the west panel of a module, a
 * Material icon, the name and an optional badge per item (e.g. "All contacts", "Starred").
 *
 * Records: {id, name, icon, color, badge}. `color` is a hue (blue, orange, green, purple, red)
 * for the icon, `badge` a count shown on the right (ExtJS store field badge, TextList's go-list-badge). ExtJS takes the
 * view from `inputValue`; here it is the record id, and the `selectionChange` event of
 * its `selectionModel` replaces ExtJS selectionchange.
 *
 *     {
 *         module: NavMenu,
 *         store : {keyProperty: 'id', data: [{id: 'all', name: t('All'), icon: 'select_all', color: 'blue'}]}
 *     }
 *
 * A GO.list.TextList: `emptyText` etc. work as there.
 * @class GO.NavMenu
 * @extends GO.list.TextList
 */
class NavMenu extends TextList {
    static config = {
        className    : 'GO.NavMenu',
        baseCls      : ['go-nav-menu', 'neo-list'],
        useInternalId: false,
        displayField : 'name'
    }

    /**
     * @summary Icon, name and badge of an item.
     * @param {Object} record
     * @returns {Object[]}
     */
    createItemContent(record) {
        const badge = record.badge;

        return [
            {tag: 'i', cls: ['go-icon', 'go-nav-icon', record.color ? 'go-nav-' + record.color : ''].filter(Boolean), text: record.icon || ''},
            {tag: 'span', cls: ['go-nav-text'], html: escapeHtml(String(record.name ?? ''))},
            badge ? {tag: 'span', cls: ['go-list-badge'], text: String(badge)} : null
        ].filter(Boolean)
    }
}

export default Neo.setupClass(NavMenu);
