import Store        from '../../../../../views/neo/node_modules/neo.mjs/src/data/Store.mjs';
import GridPanel    from '../../../../../views/neo/src/grid/GridPanel.mjs';
import client       from '../../../../../views/neo/src/jmap/Client.mjs';
import {escapeHtml, fileSize} from '../../../../../views/neo/src/Format.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';

const t = translator('legacy', 'files');

/**
 * @summary Older versions of a file (ExtJS GO.files.VersionsGrid, files/version/store), newest first; a double
 * click downloads one.
 *
 *     {module: VersionsGrid, reference: 'versionsGrid', flex: 1}
 *     versionsGrid.load(fileId).catch(showError)
 *
 * @class GO.legacy.files.view.VersionsGrid
 * @extends GO.grid.GridPanel
 */
class VersionsGrid extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.VersionsGrid'
         * @protected
         */
        className: 'GO.legacy.files.view.VersionsGrid',
        columns  : [{
            dataField: 'version',
            text     : t('Version'),
            width    : 90
        }, {
            dataField: 'user_name',
            text     : t('Owner'),
            flex     : 1,
            renderer : ({value}) => escapeHtml(value || '')
        }, {
            dataField: 'size_bytes',
            text     : t('Size'),
            width    : 100,
            cellAlign: 'right',
            renderer : ({value}) => escapeHtml(fileSize(+value || 0))
        }, {
            dataField: 'mtime',
            text     : t('Modified at'),
            width    : 150,
            cellAlign: 'right',
            renderer : ({value}) => escapeHtml(value || '')
        }]
    }

    /**
     * @summary The grid's defaults: GO.grid.GridPanel reads the store from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            store: {
                module     : Store,
                keyProperty: 'id',
                model      : {fields: ['id', 'version', 'user_name', 'size_bytes', 'mtime'].map(name => ({name}))}
            },
            ...config
        })
    }

    onConstructed() {
        super.onConstructed();

        let me = this;

        me.on('rowDoubleClick', ({record}) => record && Neo.Main.windowOpen({
            url       : client.legacyUrl('files/version/download', {id: record.id}),
            windowName: '_blank',
            windowId  : me.windowId
        }))
    }

    /**
     * Loads the versions of a file
     * @param {Number|String} fileId
     * @returns {Promise<void>}
     */
    async load(fileId) {
        const {results = []} = await client.legacy('files/version/store', {file_id: fileId, sort: 'mtime', dir: 'DESC', limit: 100});

        this.isDestroyed || (this.store.data = results)
    }
}

export default Neo.setupClass(VersionsGrid);
