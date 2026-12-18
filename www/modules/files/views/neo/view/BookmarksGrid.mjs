import Store        from '../../../../../views/neo/node_modules/neo.mjs/src/data/Store.mjs';
import client       from '../../../../../views/neo/src/jmap/Client.mjs';
import TextList     from '../../../../../views/neo/src/list/TextList.mjs';
import MenuList     from '../../../../../views/neo/src/menu/List.mjs';
import {notifyError} from '../../../../../views/neo/src/Notify.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import {decodeEntities} from '../util.mjs';

const t = translator('legacy', 'files');

/**
 * @summary The user's favorite folders (ExtJS GO.files.BookmarksGrid, legacy files/bookmark/*): a click opens the
 * folder in the host (`itemClick`, record {folder_id, name}), the context menu removes it. Fires `loaded` with
 * {count} after every load, so the host can hide an empty list's heading.
 *
 *     {module: BookmarksGrid, reference: 'favorites'}
 *     favorites.add(folderId)
 *
 * @class GO.legacy.files.view.BookmarksGrid
 * @extends GO.list.TextList
 */
class BookmarksGrid extends TextList {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.BookmarksGrid'
         * @protected
         */
        className   : 'GO.legacy.files.view.BookmarksGrid',
        cls         : ['go-files-favorites'],
        displayField: 'name'
    }

    /**
     * @summary The list's store: one record per favorite folder.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            store: {
                module     : Store,
                keyProperty: 'folder_id',
                model      : {fields: [{name: 'folder_id', type: 'String'}, {name: 'name', type: 'String'}]}
            },
            ...config
        })
    }

    onConstructed() {
        super.onConstructed();

        let me = this;

        Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-files-favorites'], windowId: me.windowId});
        me.addDomListeners({contextmenu: me.onItemContextMenu, scope: me});

        me.load()
    }

    /**
     * @param {Object} data
     */
    onItemContextMenu(data) {
        let me     = this,
            item   = data.path.find(node => node.cls?.includes('neo-list-item')),
            id     = item && me.getItemRecordId(item.id),
            record = id !== undefined && id !== null && me.store.get(String(id));

        record && MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : data.path[0]?.id || item.id,
            items   : [{text: t('Remove favorite'), icon: 'star_border', handler: () => me.remove(record.folder_id)}]
        })
    }

    /**
     * Loads the favorites; an error is shown, not thrown
     * @returns {Promise<void>}
     */
    async load() {
        let me = this;

        try {
            const {results = []} = await client.legacy('files/bookmark/store', {limit: 0});

            if (me.isDestroyed) {
                return
            }

            me.store.data = results.map(r => ({folder_id: String(r.folder_id), name: decodeEntities(r.name)}));
            me.fire('loaded', {count: results.length})
        } catch (e) {
            notifyError(me, e)
        }
    }

    /**
     * @param {String} folderId
     * @returns {Promise<void>}
     */
    async add(folderId) {
        try {
            await client.legacy('files/bookmark/submit', {folder_id: folderId});
            await this.load()
        } catch (e) {
            notifyError(this, e)
        }
    }

    /**
     * @param {String} folderId
     * @returns {Promise<void>}
     */
    async remove(folderId) {
        try {
            await client.legacy('files/bookmark/delete', {folder_id: folderId});
            await this.load()
        } catch (e) {
            notifyError(this, e)
        }
    }
}

export default Neo.setupClass(BookmarksGrid);
