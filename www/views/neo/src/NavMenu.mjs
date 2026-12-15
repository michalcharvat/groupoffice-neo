import TextList     from './list/TextList.mjs';
import {escapeHtml} from './Format.mjs';
import {t}          from './Translate.mjs';

/**
 * @summary go.NavMenu: a single-select list of views for the west panel of a module, a
 * Material icon, the name and an optional badge per item (e.g. "All contacts", "Starred").
 *
 * Records: {id, name, icon, color, badge, settings}. `icon` is optional (no icon, no space for it), `color` a hue
 * (blue, orange, green, purple, red) for the icon, `badge` a count shown on the right (ExtJS store field badge,
 * TextList's go-list-badge). `settings: true` adds a gear at the far right, after the badge (classic 6.8 order); a
 * click on it fires `settingsClick` {id} and leaves the selection. ExtJS takes the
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
     * @summary Icon, name, badge and settings gear of an item.
     * @param {Object} record
     * @returns {Object[]}
     */
    createItemContent(record) {
        const badge = record.badge;

        return [
            record.icon ? {tag: 'i', cls: ['go-icon', 'go-nav-icon', record.color ? 'go-nav-' + record.color : ''].filter(Boolean), text: record.icon} : null,
            {tag: 'span', cls: ['go-nav-text'], html: escapeHtml(String(record.name ?? ''))},
            badge ? {tag: 'span', cls: ['go-list-badge'], text: String(badge)} : null,
            record.settings ? {tag: 'i', cls: ['go-icon', 'go-nav-settings'], title: t('Settings'), text: 'settings'} : null
        ].filter(Boolean)
    }

    /**
     * @summary A pointer on a gear lands on no item: the selection model's click delegate then leaves the selection.
     * @param {Object[]} path
     * @returns {Number|undefined}
     */
    getInteractiveItemIndex(path) {
        const index = super.getInteractiveItemIndex(path);

        return path.slice(0, index).some(node => node.cls?.includes('go-nav-settings')) ? undefined : index
    }

    /**
     * @summary A click on a gear fires `settingsClick` {id} and leaves the selection (classic rowmousedown returned
     * false).
     * @param {Object} data
     */
    onClick(data) {
        const me   = this,
              gear = data.path.find(node => node.cls?.includes('go-nav-settings')),
              item = gear && data.path.find(node => node.cls?.includes(me.itemCls));

        if (item) {
            me.fire('settingsClick', {id: String(me.getItemRecordId(item.id))});
            return
        }

        super.onClick(data)
    }
}

export default Neo.setupClass(NavMenu);
