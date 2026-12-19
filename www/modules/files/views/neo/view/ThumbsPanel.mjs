import NeoArray    from '../../../../../views/neo/node_modules/neo.mjs/src/util/Array.mjs';
import ListModel   from '../../../../../views/neo/src/list/ListModel.mjs';
import TextList    from '../../../../../views/neo/src/list/TextList.mjs';
import {escapeHtml, userFormat} from '../../../../../views/neo/src/Format.mjs';
import {parseYmd, userNow} from '../../../../../views/neo/src/DateUtil.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import client      from '../../../../../views/neo/src/jmap/Client.mjs';
import {decodeEntities, fileIcon, isFolder, userDateToYmd} from '../util.mjs';

const t = translator('legacy', 'files');

/**
 * @summary Selection of the thumbnails (ExtJS DataView multiSelect): a click selects only that tile, ctrl/⌘ + click
 * toggles one, shift + click selects the range from the tile clicked last. `selectionChange` carries every selected
 * record, as GO.grid.RowSelectionModel's does.
 * @class GO.legacy.files.view.ThumbsSelectionModel
 * @extends GO.list.ListModel
 */
class ThumbsSelectionModel extends ListModel {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.ThumbsSelectionModel'
         * @protected
         */
        className   : 'GO.legacy.files.view.ThumbsSelectionModel',
        singleSelect: false
    }

    /**
     * The tile clicked last (shift + click range start)
     * @member {Object|null} anchor=null
     */
    anchor = null

    /**
     * @summary Selects the clicked tile, toggles it with ctrl/⌘, a range with shift.
     * @param {Object} data delegated DOM click
     * @protected
     */
    onListClick(data) {
        let me      = this,
            {view}  = me,
            {store} = view,
            record  = store.get(view.getItemRecordId(data.currentTarget));

        if (!record || view.disableSelection) {
            return
        }

        const selected = view.getSelectedRecords(),
              from     = me.anchor ? store.indexOf(me.anchor) : -1;
        let next;

        if (data.shiftKey && from > -1) {
            const to = store.indexOf(record);
            next = store.items.slice(Math.min(from, to), Math.max(from, to) + 1)
        } else if (data.ctrlKey || data.metaKey) {
            next = selected.includes(record) ? selected.filter(r => r !== record) : [...selected, record];
            me.anchor = record
        } else {
            next = [record];
            me.anchor = record
        }

        me.setRecords(next)
    }

    /**
     * @summary Selects exactly these records; `silent` fires no selectionChange (as selectRow() of a grid).
     * @param {Object[]} records
     * @param {Boolean} [silent=false]
     */
    setRecords(records, silent=false) {
        let me     = this,
            {view} = me,
            ids    = records.map(record => me.getSelectionItemId(record));

        if (Neo.isEqual([...me.items].sort(), [...ids].sort())) {
            return
        }

        // not deselectAll(): it fires selectionChange without records even when silent
        me.items.forEach(id => me.deannotateItem(view.getVdomChild(me.getItemVdomId(id))));
        me.items.splice(0);
        ids.forEach(id => me.annotateItem(view.getVdomChild(id)));
        NeoArray.add(me.items, ids);
        view.update();

        silent || me.fire('selectionChange', {records: view.getSelectedRecords(), selection: me.items})
    }

    /**
     * @summary Clears the selection (as GO.grid.RowSelectionModel clear()).
     * @param {Boolean} [silent=false]
     */
    clear(silent=false) {
        this.anchor = null;
        this.setRecords([], silent)
    }
}

Neo.setupClass(ThumbsSelectionModel);

/**
 * @param {String} value content expiry date in the user's date format (legacy list)
 * @returns {Boolean} whether that day has come (ExtJS GO.files.isContentExpired())
 */
function isContentExpired(value) {
    const date = value && parseYmd(userDateToYmd(value, userFormat.dateFormat));
    return !!date && userNow() >= date
}

/**
 * @summary The thumbnails view of a folder (ExtJS GO.files.ThumbsPanel): a tile per item of the file grid's store
 * with its thumbnail (`thumb_url`), name, lock and expired content. Selects like the grid (ctrl / shift + click);
 * folder tiles carry `go-drop-folder` (drop targets of enableDragDrop()). Fires `itemDoubleClick` {record} and
 * `deleteKey` {records, ctrlKey} as GO.grid.GridPanel's `rowDoubleClick` / `deleteKey`; the host does the rest.
 *
 *     {module: ThumbsPanel, reference: 'thumbs', store: grid.store, hidden: true}
 *
 * @class GO.legacy.files.view.ThumbsPanel
 * @extends GO.list.TextList
 */
class ThumbsPanel extends TextList {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.ThumbsPanel'
         * @protected
         */
        className: 'GO.legacy.files.view.ThumbsPanel',
        /**
         * @member {String[]} cls=['go-files-thumbs']
         */
        cls: ['go-files-thumbs'],
        /**
         * The file grid owns the store
         * @member {Boolean} autoDestroyStore=false
         */
        autoDestroyStore: false,
        /**
         * @member {Boolean} showMore=true
         */
        showMore: true,
        /**
         * @member {String} emptyText=t('No items found')
         */
        emptyText: t('No items found'),
        /**
         * @member {Object} selectionModel={module: ThumbsSelectionModel}
         */
        selectionModel: {module: ThumbsSelectionModel}
    }

    /**
     * @summary The tile's classes: folders are drop targets.
     * @param {Object} record
     * @param {Number} index
     * @param {Number} [poolIndex]
     * @returns {Object|null} vdom of the tile
     */
    createItem(record, index, poolIndex) {
        const item = super.createItem(record, index, poolIndex);

        if (item) {
            item.cls.push('go-files-thumb');
            isFolder(record) && item.cls.push('go-drop-folder');
            item.title = decodeEntities(record.name)
        }

        return item
    }

    /**
     * @summary Thumbnail (an icon when there is none), lock badge and the name.
     * @param {Object} record
     * @returns {String} HTML
     */
    createItemContent(record) {
        const name    = escapeHtml(decodeEntities(record.name)),
              image   = record.thumb_url
                  // the legacy list answers "index.php?r=core/thumb…", relative to GroupOffice, not to neo's page
                  ? `<img src="${escapeHtml(/^([a-z]+:|\/)/i.test(record.thumb_url) ? record.thumb_url : client.baseUrl + record.thumb_url)}" alt="" loading="lazy" draggable="false">`
                  : `<i class="go-icon">${fileIcon(record)}</i>`,
              locked  = record.locked_user_id > 0
                  ? `<i class="go-icon go-danger go-files-thumb-locked" title="${escapeHtml(t('Locked'))}">lock</i>` : '',
              expired = isContentExpired(record.content_expire_date) ? ' go-danger' : '';

        return `<div class="go-files-thumb-image">${image}${locked}</div><span class="go-files-thumb-name${expired}">${name}</span>`
    }

    /**
     * @summary Double click and the Delete key.
     */
    onConstructed() {
        super.onConstructed();

        const me = this;

        me.addDomListeners([{
            dblclick: data => {
                const record = me.store?.get(me.getItemRecordId(data.currentTarget));
                record && me.fire('itemDoubleClick', {record})
            },
            delegate: '.neo-list-item',
            scope   : me
        }, {
            keydown: me.onThumbsKeyDown,
            scope  : me
        }])
    }

    /**
     * @summary Delete / ctrl+Backspace → `deleteKey` with the selection, as GO.grid.GridPanel.
     * @param {Object} data neo DOM event
     * @protected
     */
    onThumbsKeyDown(data) {
        const isDelete = data.key === 'Delete' || (data.key === 'Backspace' && (data.ctrlKey || data.metaKey)),
              records  = isDelete ? this.getSelectedRecords() : [];

        records.length && this.fire('deleteKey', {records, ctrlKey: data.key === 'Delete' && !!(data.ctrlKey || data.metaKey)})
    }

    /**
     * @summary Selects these records without `selectionChange` (as selectRow() of a grid).
     * @param {Object[]} records
     */
    selectRecords(records) {
        // the next shift + click starts here
        this.selectionModel.anchor = records.at(-1) ?? null;
        this.selectionModel.setRecords(records, true)
    }
}

export default Neo.setupClass(ThumbsPanel);
