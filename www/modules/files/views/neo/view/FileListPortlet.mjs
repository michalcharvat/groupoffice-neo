import Component    from '../../../../../views/neo/node_modules/neo.mjs/src/component/Base.mjs';
import {escapeHtml} from '../../../../../views/neo/src/Format.mjs';
import client       from '../../../../../views/neo/src/jmap/Client.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import {decodeEntities, fileIcon, isFolder} from '../util.mjs';

const t = translator('legacy', 'files');

/**
 * @summary Base of the files start page portlets: rows of a legacy files list (`go-portlet-list`), grouped by
 * `groupField` when set; a click opens the file or folder in the file browser (ExtJS: double click,
 * `#file/<id>` / `#folder/<id>`). A subclass sets `url` and `params`, or overrides fetchRows().
 *
 * @class GO.files.view.FileListPortlet
 * @extends Neo.component.Base
 */
class FileListPortlet extends Component {
    static config = {
        /**
         * @member {String} className='GO.files.view.FileListPortlet'
         * @protected
         */
        className: 'GO.files.view.FileListPortlet',
        cls      : ['go-portlet-list', 'go-files-portlet'],
        html     : '',
        /**
         * Legacy list route, e.g. 'files/file/recent'
         * @member {String|null} url=null
         */
        url: null,
        /**
         * Parameters of the list request
         * @member {Object} params={}
         */
        params: {},
        /**
         * Field whose value starts a group heading (e.g. the weekday)
         * @member {String|null} groupField=null
         */
        groupField: null,
        /**
         * Field shown at the right of a row
         * @member {String} metaField='mtime'
         */
        metaField: 'mtime'
    }

    /**
     * Rows shown, by index
     * @member {Object[]} records=[]
     */
    records = []
    /**
     * Counts refresh() calls: an older answer never replaces a newer one
     * @member {Number} request=0
     */
    request = 0

    /**
     * @summary Listens to clicks and loads the rows.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.addDomListeners([{click: me.onClick, scope: me}]);
        me.refresh()
    }

    /**
     * @summary The rows of the list.
     * @returns {Promise<Object[]>}
     */
    async fetchRows() {
        return (await client.legacy(this.url, this.params)).results || []
    }

    /**
     * @summary Loads and shows the rows.
     * @returns {Promise<void>}
     */
    async refresh() {
        let me      = this,
            request = ++me.request;

        try {
            const rows = await me.fetchRows();

            if (!me.isDestroyed && request === me.request) {
                me.records = rows;
                me.html    = me.renderRows(rows)
            }
        } catch (e) {
            !me.isDestroyed && request === me.request && (me.html = `<div class="go-empty">${escapeHtml(e.message)}</div>`)
        }
    }

    /**
     * @summary HTML of the rows, a group heading where `groupField` changes.
     * @param {Object[]} rows
     * @returns {String}
     */
    renderRows(rows) {
        let me    = this,
            group = null;

        if (!rows.length) {
            return `<div class="go-empty">${escapeHtml(t('No items to display'))}</div>`
        }

        return rows.map((row, i) => {
            const value   = me.groupField && row[me.groupField],
                  heading = me.groupField && value !== group ? `<div class="go-portlet-group">${escapeHtml(group = value)}</div>` : '',
                  path    = decodeEntities(row.path || ''),
                  meta    = row[me.metaField];

            return `${heading}<div class="go-portlet-row" data-index="${i}">
                <i class="go-icon go-portlet-icon">${fileIcon(row)}</i>
                <span class="go-portlet-text"><b>${escapeHtml(decodeEntities(row.name || ''))}</b>${path ? `<small>${escapeHtml(path)}</small>` : ''}</span>
                ${meta ? `<span class="go-portlet-meta">${escapeHtml(meta)}</span>` : ''}
            </div>`
        }).join('')
    }

    /**
     * @summary Opens the clicked file or folder in the file browser.
     * @param {Object} data neo DOM event
     */
    onClick({path}) {
        let me     = this,
            index  = path.find(n => n.cls?.includes('go-portlet-row'))?.data?.index,
            record = index !== undefined && me.records[Number(index)];

        record && Neo.Main.setRoute({value: `files/${isFolder(record) ? 'folder' : 'file'}/${record.id}`, windowId: me.windowId})
    }
}

export default Neo.setupClass(FileListPortlet);
